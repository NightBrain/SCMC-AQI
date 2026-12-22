// ช่องเลือกสถานีแบบค้นหาได้ ใช้ร่วมกันระหว่างหน้าปฏิทิน (React) กับหน้ารายละเอียด (สคริปต์ ES5)
// วางทับ <select> เดิมในกรอบ .station-picker: สคริปต์รันไม่ได้ = ยังใช้ select ของเครื่องได้
// ใช้ XMLHttpRequest / textContent ตั้งใจ: เบราว์เซอร์ในแอปรุ่นเก่า และชื่อสถานีจากต้นทางไม่ถูกตีความเป็น HTML
import { filterStations } from './station-search';

export type ComboLogo = { src: string; alt: string };
export type ComboItem = { name: string; href: string; logo: ComboLogo | null; /** ไอคอนแทนโลโก้ (class ของ Font Awesome) */ icon?: string };

export type ComboOptions = {
  /** กรอบที่กดเพื่อเปิด (.station-picker) */
  box: HTMLElement;
  select: HTMLSelectElement;
  items: ComboItem[];
  /** href ของสถานีที่แสดงอยู่ */
  current: string;
  /** ลิงก์ของสถานี DustBoy (null = ไม่มีรายการ DustBoy) โหลดรายชื่อเมื่อเปิดครั้งแรก */
  dustboy: { href: (id: string) => string; logo: ComboLogo } | null;
  /** เลือกแล้วทำอะไร (ไม่ระบุ = ไปตามลิงก์) */
  pick?: (item: ComboItem) => void;
};

var MAX_ROWS = 60; // แสดงไม่เกินเท่านี้ ที่เหลือหาด้วยช่องค้นหา

/** คืนฟังก์ชันถอดออก */
export function attachStationCombo(o: ComboOptions): () => void {
  var box = o.box;
  var doc = document;
  var pop: HTMLElement | null = null;
  var input: HTMLInputElement;
  var list: HTMLElement;
  var note: HTMLElement;
  var rows: ComboItem[] = [];
  var active = 0;
  var dust: ComboItem[] = [];
  var dustState: 'none' | 'loading' | 'error' | 'ready' = o.dustboy ? 'none' : 'ready';
  var width = 0;

  function make(tag: string, attrs: Record<string, string>, text?: string): HTMLElement {
    var e = doc.createElement(tag);
    for (var k in attrs) e.setAttribute(k, attrs[k]);
    if (text) e.appendChild(doc.createTextNode(text));
    return e;
  }

  function label() {
    var n = box.querySelector('.station-name, #station-name');
    return 'เลือกสถานี ตอนนี้คือ ' + ((n && n.textContent) || '');
  }

  // ความสูงของจอส่วนที่มองเห็น (ไม่รวมคีย์บอร์ดมือถือ)
  function viewHeight() {
    return window.visualViewport ? window.visualViewport.height : window.innerHeight;
  }

  function place() {
    if (!pop) return;
    var r = box.getBoundingClientRect();
    var w = Math.min(420, window.innerWidth - 16);
    pop.style.top = r.bottom + 8 + 'px';
    pop.style.left = Math.max(8, Math.min(r.left, window.innerWidth - w - 8)) + 'px';
    pop.style.maxHeight = Math.min(448, Math.max(200, viewHeight() - r.bottom - 16)) + 'px';
  }

  function choose(item: ComboItem) {
    if (o.pick) {
      close(true);
      o.pick(item);
    } else location.href = item.href;
  }

  function setActive(i: number, scroll: boolean) {
    active = Math.max(0, Math.min(rows.length - 1, i));
    var links = list.querySelectorAll('a');
    for (var k = 0; k < links.length; k++) links[k].classList.toggle('is-active', k === active);
    if (rows.length) input.setAttribute('aria-activedescendant', 'station-combo-' + active);
    else input.removeAttribute('aria-activedescendant');
    if (scroll && links[active]) links[active].scrollIntoView({ block: 'nearest' });
  }

  function render() {
    if (!pop) return;
    var all = filterStations(o.items.concat(dust), input.value);
    rows = all.slice(0, MAX_ROWS);
    // รายการที่ไม่มีโลโก้ (ใกล้ฉันที่สุด) ไม่ใช่สถานี ไม่นับ
    var total = all.filter(function (x) { return !!x.logo; }).length;
    list.innerHTML = '';
    for (var i = 0; i < rows.length; i++) list.appendChild(row(rows[i], i));
    setActive(0, false);
    list.scrollTop = 0;
    note.textContent =
      dustState === 'loading'
        ? 'กำลังโหลดรายชื่อสถานี DustBoy…'
        : dustState === 'error'
          ? 'โหลดรายชื่อสถานี DustBoy ไม่ได้ ปิดแล้วเปิดใหม่เพื่อลองอีกครั้ง'
          : !all.length
            ? 'ไม่พบสถานีที่ตรงกับ “' + input.value.replace(/^\s+|\s+$/g, '') + '”'
            : all.length > MAX_ROWS
              ? 'แสดงบางส่วนจาก ' + total + ' สถานี พิมพ์เพื่อค้นหา'
              : total + ' สถานี';
  }

  function row(item: ComboItem, i: number): HTMLElement {
    var cur = item.href === o.current;
    var li = make('li', { role: 'presentation' });
    var a = make('a', { id: 'station-combo-' + i, role: 'option', tabindex: '-1', href: item.href, title: item.name, 'aria-selected': cur ? 'true' : 'false' });
    if (cur) a.className = 'is-current';
    a.appendChild(make('span', {}, item.name));
    if (item.logo) a.appendChild(make('img', { src: item.logo.src, alt: item.logo.alt }));
    else if (item.icon) a.appendChild(make('i', { class: item.icon, 'aria-hidden': 'true' }));
    a.addEventListener('click', function (e) {
      if (!o.pick || e.ctrlKey || e.metaKey || e.shiftKey) return; // เปิดแท็บใหม่ได้ตามปกติ
      e.preventDefault();
      choose(item);
    });
    li.appendChild(a);
    return li;
  }

  function loadDust() {
    if (!o.dustboy || dustState === 'loading' || dustState === 'ready') return;
    var d = o.dustboy;
    dustState = 'loading';
    var xhr = new XMLHttpRequest();
    xhr.open('GET', '/api/dustboy', true);
    xhr.timeout = 40000;
    xhr.onreadystatechange = function () {
      if (xhr.readyState !== 4) return;
      try {
        if (xhr.status !== 200) throw new Error('HTTP ' + xhr.status);
        var st = JSON.parse(xhr.responseText).stations as Array<{ id: string; name: string }>;
        dust = st.map(function (s) {
          return { name: s.name, href: d.href(s.id), logo: d.logo };
        });
        dustState = 'ready';
      } catch (e) {
        dustState = 'error';
      }
      render();
    };
    xhr.send();
  }

  function open() {
    if (pop) return;
    width = window.innerWidth;
    pop = make('div', { class: 'station-combo' });
    var search = make('label', { class: 'station-combo-search' });
    search.appendChild(make('i', { class: 'fa-solid fa-magnifying-glass', 'aria-hidden': 'true' }));
    input = make('input', {
      type: 'search', role: 'combobox', 'aria-expanded': 'true', 'aria-controls': 'station-combo-list',
      'aria-label': 'ค้นหาสถานี', placeholder: 'ค้นหาสถานี อำเภอ หรือจังหวัด', autocomplete: 'off',
    }) as HTMLInputElement;
    search.appendChild(input);
    list = make('ul', { id: 'station-combo-list', class: 'station-combo-list', role: 'listbox', 'aria-label': 'สถานี' });
    note = make('p', { class: 'station-combo-note', role: 'status' });
    pop.appendChild(search);
    pop.appendChild(list);
    pop.appendChild(note);
    doc.body.appendChild(pop);
    input.addEventListener('input', render);
    input.addEventListener('keydown', onKey);
    place();
    loadDust();
    render();
    box.setAttribute('aria-expanded', 'true');
    input.focus(); // ในจังหวะเดียวกับที่กด iOS จึงเปิดคีย์บอร์ดให้
    doc.addEventListener('mousedown', onOutside, true);
    doc.addEventListener('touchstart', onOutside, true);
    window.addEventListener('resize', onResize);
    if (window.visualViewport) window.visualViewport.addEventListener('resize', place);
  }

  function close(refocus: boolean) {
    if (!pop) return;
    doc.body.removeChild(pop);
    pop = null;
    box.setAttribute('aria-expanded', 'false');
    doc.removeEventListener('mousedown', onOutside, true);
    doc.removeEventListener('touchstart', onOutside, true);
    window.removeEventListener('resize', onResize);
    if (window.visualViewport) window.visualViewport.removeEventListener('resize', place);
    if (refocus) box.focus();
  }

  function onKey(e: KeyboardEvent) {
    var k = e.key;
    if (k === 'Escape' || k === 'Esc') {
      e.preventDefault();
      close(true);
    } else if (k === 'ArrowDown' || k === 'ArrowUp') {
      e.preventDefault();
      setActive(active + (k === 'ArrowDown' ? 1 : -1), true);
    } else if (k === 'Enter' && rows[active]) {
      e.preventDefault();
      choose(rows[active]);
    } else if (k === 'Tab') close(false);
  }
  // กดนอกกล่องหรือเปลี่ยนความกว้างจอ = ปิด (คีย์บอร์ดมือถือเปลี่ยนแค่ความสูง ไม่ต้องปิด)
  function onOutside(e: Event) {
    var t = e.target as Node;
    if (pop && !pop.contains(t) && !box.contains(t)) close(false);
  }
  function onResize() {
    if (window.innerWidth !== width) close(false);
  }
  function onBoxClick(e: Event) {
    e.preventDefault();
    if (pop) close(true);
    else open();
  }
  function onBoxKey(e: KeyboardEvent) {
    if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowDown') onBoxClick(e);
  }

  o.select.style.display = 'none';
  box.setAttribute('role', 'button');
  box.setAttribute('tabindex', '0');
  box.setAttribute('aria-haspopup', 'listbox');
  box.setAttribute('aria-expanded', 'false');
  box.setAttribute('aria-label', label());
  box.addEventListener('click', onBoxClick);
  box.addEventListener('keydown', onBoxKey);
  return function () {
    close(false);
    box.removeEventListener('click', onBoxClick);
    box.removeEventListener('keydown', onBoxKey);
    o.select.style.display = '';
  };
}
