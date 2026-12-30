import { notFound } from 'next/navigation';
import PhoneNav from '@/components/PhoneNav';
import StationMap from '@/components/StationMap';
import { AOS_SRC, aosMark } from '@/lib/aos';
import { findStation, getSiteConfig } from '@/lib/config/store';
import { loadReadings } from '@/lib/map/load';
import { buildMarkers, levelCards, stationBase } from '@/lib/map/markers';

// หน้า /map และ /s/<slug>/map: แผนที่ทุกสถานีที่เปิดอยู่ หมุดสีตาม AQI ล่าสุด (slug = เปิดมาที่หมุดของสถานีนั้น)
export default async function MapView({ slug }: { slug?: string }) {
  const cfg = await getSiteConfig();
  const current = slug ? findStation(cfg, slug) : null;
  if (slug && !current) notFound();
  const stations = cfg.stations.filter((s) => s.enabled);
  const readings = await loadReadings(stations);
  const { onMap, noCoords } = buildMarkers(stations, readings, cfg);
  const base = current ? stationBase(current) : '';
  // Google Maps: key ฝั่ง browser (จำกัด HTTP referrer ไว้ที่โดเมนเว็บใน Google Cloud) ไม่ตั้ง = ใช้ OpenStreetMap
  const googleKey = process.env.GOOGLE_MAPS_API_KEY?.trim() || undefined;

  return (
    <main className="cal-page map-page map-glass">
      <header className="cal-head map-head">
        <div className="cal-brand" suppressHydrationWarning>
          <img className="cal-badge" src="/scmc-logo.png" alt="" width="44" height="44" />
          <div className="cal-brand-text">
            <h1 className="cal-brand-title">Air Quality Check <span className="cal-brand-by">by SCMC</span></h1>
            <div className="cal-brand-sub">
              <span className="station-picker">
                <i className="fa-solid fa-map-location-dot" aria-hidden="true"></i>
                <span className="station-name">แผนที่สถานีตรวจวัด</span>
              </span>
            </div>
          </div>
          {/* ปุ่มค้นหาสถานี + ตำแหน่งของฉัน (StationMap วางปุ่มลงช่องนี้) */}
          <div className="map-tools" id="map-tools"></div>
        </div>
        <div className="cal-actions" suppressHydrationWarning>
          <a className="cal-btn" href={base || '/'} aria-label="กลับหน้าแรก" title="กลับหน้าแรก">
            <i className="fa-solid fa-house" aria-hidden="true"></i>
          </a>
          <a className="cal-btn" href={base + '/detail'} aria-label="รายละเอียดคุณภาพอากาศ" title="รายละเอียดคุณภาพอากาศ">
            <i className="fa-solid fa-chart-pie" aria-hidden="true"></i>
          </a>
          <a className="cal-btn" href={base + '/calendar'} aria-label="ปฏิทินคุณภาพอากาศ" title="ปฏิทินคุณภาพอากาศ">
            <i className="fa-solid fa-calendar-days" aria-hidden="true"></i>
          </a>
        </div>
      </header>
      <PhoneNav base={base} page="map" />

      <h2 className="map-sr">แผนที่สถานี</h2>
      <StationMap markers={onMap} noCoords={noCoords} focus={current?.slug} googleKey={googleKey} levels={cfg.levels.map((l) => ({ max: l.max }))} cards={levelCards(cfg)} />

      <ul className="cal-legend map-legend" suppressHydrationWarning aria-label="คำอธิบายสีของหมุด">
        {cfg.levels.map((l) => (
          <li key={l.id}>
            <span className="cal-dot" style={{ background: l.color }} aria-hidden="true"></span>
            {l.label}
          </li>
        ))}
      </ul>
      <p className="map-sr">
        สีของหมุดคือระดับ AQI ล่าสุดของแต่ละสถานี ·{' '}
        {googleKey ? 'พื้นแผนที่ © Google (ผู้ใช้จะโหลดแผนที่จาก Google Maps)' : 'พื้นแผนที่ © OpenStreetMap contributors (ผู้ใช้จะโหลดภาพแผนที่จาก openstreetmap.org)'}
      </p>
      {/* AOS ใส่ data-aos ให้ชิ้นที่มี suppressHydrationWarning ก่อน React เริ่มทำงาน */}
      <script dangerouslySetInnerHTML={{ __html: aosMark('map') }} />
      <script src={AOS_SRC} />
    </main>
  );
}
