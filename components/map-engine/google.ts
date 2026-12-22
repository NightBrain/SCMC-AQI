// แผนที่แบบ Google Maps JavaScript API (ใช้เมื่อตั้ง GOOGLE_MAPS_API_KEY)
// หมุด/ตัวการ์ตูนเป็น HTML เดิมของเรา วางด้วย OverlayView จึงไม่ต้องมี Map ID
import { THAILAND_RINGS } from '@/lib/map/thailand';
import { DOT_NUM_ZOOM, LOCATE_ZOOM, ZOOM_IN, panelOffset, startPadding, type EngineOptions, type MapEngine } from './types';

/* eslint-disable @typescript-eslint/no-explicit-any -- ไม่ลง @types/google.maps ทั้งชุดเพื่อใช้ไม่กี่ตัว */
type G = any;

let loading: Promise<G> | null = null;

// โหลดสคริปต์ Google Maps ครั้งเดียวต่อหน้า (ภาษาไทย / ภูมิภาคไทย)
function loadGoogle(key: string): Promise<G> {
  const w = window as any;
  if (w.google?.maps?.importLibrary) return Promise.resolve(w.google);
  if (loading) return loading;
  loading = new Promise((resolve, reject) => {
    const cb = '__scmcGmapsReady';
    w[cb] = () => resolve(w.google);
    const s = document.createElement('script');
    s.src =
      'https://maps.googleapis.com/maps/api/js?key=' +
      encodeURIComponent(key) +
      '&v=weekly&language=th&region=TH&loading=async&callback=' +
      cb;
    s.async = true;
    s.onerror = () => {
      loading = null;
      reject(new Error('โหลด Google Maps ไม่ได้'));
    };
    document.head.appendChild(s);
  });
  return loading;
}

// วงแหวนหมุนทวน/ตามเข็ม (พื้นที่มีเครื่องหมาย) ใช้กลับทิศรูเจาะให้ตรงข้ามกับกรอบนอก Google จึงเจาะรูให้
function signedArea(ring: { lat: number; lng: number }[]) {
  let a = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) a += (ring[j].lng - ring[i].lng) * (ring[j].lat + ring[i].lat);
  return a;
}

export async function createGoogleMap(box: HTMLElement, key: string, { pins, onPin }: EngineOptions): Promise<MapEngine> {
  const google = await loadGoogle(key);
  const { Map, OverlayView, Polygon } = await google.maps.importLibrary('maps');
  const gm = google.maps;

  // ไม่มีปุ่มบนแผนที่ (เหมือนเดิม): ซูมด้วยล้อเมาส์ / ถ่างนิ้ว / ดับเบิลคลิก
  const map = new Map(box, {
    center: { lat: 13, lng: 101 },
    zoom: 6,
    disableDefaultUI: true,
    gestureHandling: 'greedy',
    clickableIcons: false,
    keyboardShortcuts: true,
    isFractionalZoomEnabled: true, // ให้ซูมระหว่างบินได้ลื่น (ไม่กระโดดทีละขั้น)
  });

  // เน้นเฉพาะประเทศไทย: ชั้นมืดคลุมทั้งโลก เจาะรูเป็นรูปประเทศไทย + เส้นขอบประเทศสีขาว
  const thai = THAILAND_RINGS.map((r) => r.map(([lat, lng]) => ({ lat, lng })));
  // กรอบทั้งโลก: จุดห่างกันไม่เกิน 90° ไม่งั้น Google ลากเส้นอ้อมผิดทาง
  const lngs = [-180, -90, 0, 90, 180];
  const world = [...lngs.map((lng) => ({ lat: 85, lng })), ...[...lngs].reverse().map((lng) => ({ lat: -85, lng }))];
  const outer = Math.sign(signedArea(world));
  const holes = thai.map((r) => (Math.sign(signedArea(r)) === outer ? [...r].reverse() : r));
  new Polygon({ map, paths: [world, ...holes], strokeWeight: 0, fillColor: '#0b1220', fillOpacity: 0.55, clickable: false, geodesic: false });
  new Polygon({ map, paths: thai, strokeColor: '#ffffff', strokeWeight: 2, strokeOpacity: 0.9, fillOpacity: 0, clickable: false });

  // หมุด HTML บนแผนที่: กล่องขนาดเท่าไอคอน วางให้จุดยึด (anchor) ตรงพิกัด
  class HtmlMarker extends OverlayView {
    pos: G;
    box: HTMLDivElement;
    anchor: [number, number];
    constructor(lat: number, lng: number, el: HTMLElement, cls: string, size: [number, number], anchor: [number, number], z: number) {
      super();
      this.pos = new gm.LatLng(lat, lng);
      this.anchor = anchor;
      this.box = document.createElement('div');
      this.box.className = cls;
      Object.assign(this.box.style, { position: 'absolute', width: size[0] + 'px', height: size[1] + 'px', zIndex: String(z) });
      this.box.appendChild(el);
      OverlayView.preventMapHitsAndGesturesFrom(this.box);
    }
    onAdd() {
      this.getPanes().overlayMouseTarget.appendChild(this.box);
    }
    draw() {
      const p = this.getProjection()?.fromLatLngToDivPixel(this.pos);
      if (!p) return;
      this.box.style.left = p.x - this.anchor[0] + 'px';
      this.box.style.top = p.y - this.anchor[1] + 'px';
    }
    onRemove() {
      this.box.remove();
    }
    move(lat: number, lng: number) {
      this.pos = new gm.LatLng(lat, lng);
      this.draw();
    }
  }

  // จุด DustBoy ทั้งหมดอยู่ใน overlay เดียว (overlay ละจุดหนักเกินไปเมื่อมีเป็นพันจุด)
  class DotLayer extends OverlayView {
    box = document.createElement('div');
    items: { pos: G; wrap: HTMLDivElement }[];
    constructor(dots: EngineOptions['pins'], onDot: (slug: string) => void) {
      super();
      Object.assign(this.box.style, { position: 'absolute', left: '0', top: '0', zIndex: '1' });
      this.items = dots.map((d) => {
        const wrap = document.createElement('div');
        wrap.className = 'map-dot-wrap';
        wrap.style.position = 'absolute';
        wrap.title = d.name;
        wrap.appendChild(d.el);
        // ลากแผนที่โดยเริ่มจับบนจุด ไม่ถือว่ากดจุด
        let down = [0, 0];
        wrap.addEventListener('pointerdown', (e) => (down = [e.clientX, e.clientY]));
        wrap.addEventListener('click', (e) => {
          if (Math.hypot(e.clientX - down[0], e.clientY - down[1]) < 6) onDot(d.slug);
        });
        this.box.appendChild(wrap);
        return { pos: new gm.LatLng(d.lat, d.lng), wrap };
      });
      OverlayView.preventMapHitsFrom(this.box);
    }
    onAdd() {
      this.getPanes().overlayMouseTarget.appendChild(this.box);
    }
    draw() {
      const proj = this.getProjection();
      if (!proj) return;
      box.classList.toggle('dots-num', map.getZoom() >= DOT_NUM_ZOOM);
      for (const { pos, wrap } of this.items) {
        const p = proj.fromLatLngToDivPixel(pos);
        if (p) wrap.style.transform = `translate(${p.x}px, ${p.y}px)`;
      }
    }
    onRemove() {
      this.box.remove();
    }
  }

  for (const p of pins) {
    const m = new HtmlMarker(p.lat, p.lng, p.el, 'map-pin-wrap map-pin-g', [40, 40], [20, 20], 10);
    // กดได้ทั้งเมาส์และคีย์บอร์ด (Tab มาที่หมุดแล้ว Enter / Space)
    Object.assign(m.box, { tabIndex: 0, title: p.name });
    m.box.setAttribute('role', 'button');
    m.box.setAttribute('aria-label', p.name);
    m.box.addEventListener('click', () => onPin(p.slug));
    m.box.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        onPin(p.slug);
      }
    });
    m.setMap(map);
  }

  // รอให้แผนที่พร้อม (มี projection) ก่อนคำนวณกล้อง
  await new Promise<void>((res) => gm.event.addListenerOnce(map, 'idle', () => res()));

  const div = map.getDiv() as HTMLElement;
  // เปิดหน้ามาเห็นทั้งประเทศไทย
  const country = new gm.LatLngBounds();
  for (const p of thai.flat()) country.extend(p);
  map.fitBounds(country, startPadding(div.clientWidth));

  // จุดศูนย์กลางที่ระดับซูม z ให้พิกัดนี้ไปอยู่กลางพื้นที่ที่ไม่ถูกแผงบัง
  const centerFor = (lat: number, lng: number, z: number) => {
    const proj = map.getProjection();
    if (!proj) return { lat, lng };
    const scale = 2 ** z;
    const pt = proj.fromLatLngToPoint(new gm.LatLng(lat, lng));
    const [dx, dy] = panelOffset(div.clientWidth, div.clientHeight);
    const c = proj.fromPointToLatLng(new gm.Point(pt.x + dx / scale, pt.y + dy / scale));
    return { lat: c.lat(), lng: c.lng() };
  };

  // บินไปแบบนุ่มนวล (Google ไม่มี flyTo และ panTo ระยะไกลจะกระโดดทันที): สูตรเดียวกับ flyTo ของ Leaflet
  // (van Wijk & Nuij) ซูมออกเล็กน้อยระหว่างทางถ้าไกล แล้วซูมเข้าที่ปลายทาง; ผู้ใช้ลากแผนที่ = หยุดบิน
  let flight = 0;
  const flyTo = (target: { lat: number; lng: number }, targetZoom: number, maxMs = 1200) => {
    cancelAnimationFrame(flight);
    const proj = map.getProjection();
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (!proj || reduce) {
      map.moveCamera({ center: target, zoom: targetZoom });
      return;
    }
    const z0 = map.getZoom();
    const s0 = 2 ** z0;
    const a = proj.fromLatLngToPoint(map.getCenter());
    const b = proj.fromLatLngToPoint(new gm.LatLng(target.lat, target.lng));
    const from = { x: a.x * s0, y: a.y * s0 }; // พิกเซลที่ระดับซูมเริ่มต้น
    const to = { x: b.x * s0, y: b.y * s0 };
    const w0 = Math.max(div.clientWidth, div.clientHeight);
    const w1 = w0 * 2 ** (z0 - targetZoom);
    const u1 = Math.hypot(to.x - from.x, to.y - from.y) || 1;
    const rho = 1.42;
    const rho2 = rho * rho;
    const r = (i: 0 | 1) => {
      const bb = (w1 * w1 - w0 * w0 + (i ? -1 : 1) * rho2 * rho2 * u1 * u1) / (2 * (i ? w1 : w0) * rho2 * u1);
      return Math.log(Math.sqrt(bb * bb + 1) - bb);
    };
    const r0 = r(0);
    const w = (t: number) => w0 * (Math.cosh(r0) / Math.cosh(r0 + rho * t));
    const u = (t: number) => (w0 * (Math.cosh(r0) * Math.tanh(r0 + rho * t) - Math.sinh(r0))) / rho2;
    const S = (r(1) - r0) / rho;
    const ms = Math.min(maxMs, Math.max(450, 1000 * S * 0.8));
    const start = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / ms);
      if (t >= 1 || !Number.isFinite(S)) {
        map.moveCamera({ center: target, zoom: targetZoom });
        return;
      }
      const sv = (1 - Math.pow(1 - t, 1.5)) * S; // ease-out
      const k = u(sv) / u1;
      const px = from.x + (to.x - from.x) * k;
      const py = from.y + (to.y - from.y) * k;
      const c = proj.fromPointToLatLng(new gm.Point(px / s0, py / s0));
      map.moveCamera({ center: c, zoom: z0 + Math.log2(w0 / w(sv)) });
      flight = requestAnimationFrame(step);
    };
    flight = requestAnimationFrame(step);
  };
  gm.event.addListener(map, 'dragstart', () => cancelAnimationFrame(flight));

  let me: InstanceType<typeof HtmlMarker> | null = null;
  return {
    addDots(dots, onDot) {
      new DotLayer(dots, onDot).setMap(map);
    },
    focus(lat, lng, animate) {
      const zoomedIn = map.getZoom() >= ZOOM_IN - 1;
      const z = zoomedIn ? map.getZoom() : ZOOM_IN;
      const center = centerFor(lat, lng, z);
      if (!animate) map.moveCamera({ center, zoom: z });
      else flyTo(center, z, 1000);
    },
    showMe(lat, lng, el, size, anchor) {
      if (!me) {
        me = new HtmlMarker(lat, lng, el, 'map-me-wrap', size, anchor, 1000);
        me.box.title = 'ตำแหน่งของคุณ';
        me.setMap(map);
      } else me.move(lat, lng);
      flyTo({ lat, lng }, Math.max(map.getZoom(), LOCATE_ZOOM), 1600);
    },
    destroy() {
      cancelAnimationFrame(flight);
      gm.event.clearInstanceListeners(map);
      box.innerHTML = '';
      box.removeAttribute('style');
    },
  };
}
