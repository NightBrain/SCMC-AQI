// ใส่ข้อมูลของสถานีลงใน markup ดิบของหน้า signage / detail ก่อนส่งให้เบราว์เซอร์
// - กล่องเกณฑ์ AQI ตามระดับที่ตั้งในหลังบ้าน
// - ชื่อสถานี (<span id="station-name">)
// - ลิงก์ภายใน: หน้า /s/<slug> ลิงก์ไป /s/<slug>/detail และกลับ /s/<slug> (หน้าสถานีหลักใช้ / และ /detail เหมือนเดิม)
import { withAqiModal } from './aqi-modal-markup';
import { actionsHtml, DEFAULT_TOPICS, sameTopics } from './advice-topics';
import type { SourceCredit } from './air-sources';
import { DUSTBOY_LOGO, sourceLogoHtml } from './source-logo';
import type { SourceKind } from './station-source';
import type { AdviceTopic, LevelConfig, LevelHealth } from './config/types';

function esc(t: string): string {
  return t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** สถานีใน dropdown เลือกสถานี (หน้ารายละเอียด) */
export type PickerStation = { slug: string; name: string; lat: number | null; lng: number | null; isDefault: boolean; logo?: { src: string; alt: string } };

export function renderStationMarkup(
  markup: string,
  opts: { levels: LevelConfig[]; health?: LevelHealth[]; topics?: AdviceTopic[]; stationName: string; slug?: string; credit?: SourceCredit | null; stations?: PickerStation[]; currentSlug?: string; logo?: SourceKind | 'dustboy';
    /** หน้าของสถานี DustBoy รหัสนี้ */ dustboy?: string;
    /** dropdown ค้นสถานี DustBoy ได้ด้วย */ searchDustboy?: boolean },
): string {
  let html = withAqiModal(markup, opts.levels, opts.health);
  // หัวข้อคำแนะนำที่ไม่ใช่ค่าเริ่มต้น: แทนแถบ 3 ช่องเดิมทั้งก้อน (ค่าเริ่มต้นคง markup เดิมไว้ตรงตัว)
  if (opts.topics && opts.topics.length && !sameTopics(opts.topics, DEFAULT_TOPICS)) {
    const start = html.indexOf('<div class="hero-actions">');
    const end = html.indexOf('<!-- กล่องอธิบายเกณฑ์ AQI', start);
    if (start >= 0 && end > start) html = html.slice(0, start) + actionsHtml(opts.topics) + '\n\n                ' + html.slice(end);
  }
  html = html.replace(/(<span id="station-name">)[^<]*(<\/span>)/, (_m, a: string, b: string) => a + esc(opts.stationName) + b);
  if (opts.slug) {
    const base = '/s/' + encodeURIComponent(opts.slug);
    html = html
      .replace('href="/detail"', 'href="' + base + '/detail"')
      .replace('href="/calendar"', 'href="' + base + '/calendar"')
      .replace('href="/map"', 'href="' + base + '/map"')
      .replace('href="/"', 'href="' + base + '"');
  }
  // สถานี DustBoy มีหน้ารายละเอียดกับปฏิทิน ลิงก์อื่นไปหน้าหลักของระบบ
  if (opts.dustboy) html = html.replace('href="/calendar"', 'href="/dustboy/' + opts.dustboy + '/calendar"');
  if (opts.credit) html = withCredit(html, opts.credit);
  if (opts.stations && (opts.stations.length >= 2 || opts.searchDustboy))
    html = withPicker(html, opts.stations, opts.currentSlug ?? '', opts.dustboy ? { id: opts.dustboy, name: opts.stationName } : null, !!opts.searchDustboy);
  // โลโก้แหล่งข้อมูลหน้าชื่อสถานี (ใส่หลัง dropdown เพื่อให้อยู่ในกรอบที่กดเลือกสถานีได้ด้วย)
  // มีโลโก้แล้วไม่ต้องมีหมุด (โลโก้ทำหน้าที่เป็นสัญลักษณ์หน้าชื่อแทน)
  if (opts.logo)
    html = html
      .replace('<span id="station-name">', sourceLogoHtml(opts.logo) + '<span id="station-name">')
      .replace(/<i class="fa-solid fa-location-dot"[^>]*><\/i>\s*(<img class="station-logo)/, '$1');
  return html;
}

// หน้าที่ดูสถานีของ slug นั้น: สถานีหลักใช้ /detail ส่วนสถานีอื่นใช้ /s/<slug>/detail
function detailUrl(s: PickerStation): string {
  return s.isDefault ? '/detail' : '/s/' + encodeURIComponent(s.slug) + '/detail';
}

// dropdown เลือกสถานี (เฉพาะหน้ารายละเอียด มีหัว .brand-title): select โปร่งใสวางทับชื่อสถานี
// กดที่ชื่อแล้วเปิดตัวเลือกของเครื่อง จึงไม่เปลี่ยนหน้าตาหัวหน้า; สคริปต์ฝั่งหน้าเว็บ (lib/legacy/station-picker.ts) ผูกการเปลี่ยนสถานีและ GPS
// - ย้ายบรรทัดสถานีออกจาก <h1> (h1 เหลือ "Air Quality Check by SCMC") ไม่ให้ข้อความตัวเลือกทั้งหมดไปอยู่ใน h1 ของหน้า
// - ใช้ data-url แทน href กันชนกับการแทนลิงก์ภายในด้านบน
const HEADING_RE = /<h1 class="brand-title">((?:[^<]|<span class="brand-by">[^<]*<\/span>)*)<span class="brand-sub">([\s\S]*?)<\/span><\/h1>/;

function withPicker(html: string, stations: PickerStation[], currentSlug: string, dustboy: { id: string; name: string } | null, search: boolean): string {
  const m = HEADING_RE.exec(html);
  if (!m || m[2].indexOf('<span id="station-name">') < 0) return html;
  const opts = stations
    .map(
      (s) =>
        '<option value="' + esc(s.slug) + '" data-url="' + esc(detailUrl(s)) + '"' +
        (s.lat !== null && s.lng !== null ? ' data-lat="' + s.lat + '" data-lng="' + s.lng + '"' : '') +
        (s.logo ? ' data-logo="' + esc(s.logo.src) + '" data-logo-alt="' + esc(s.logo.alt) + '"' : '') +
        (s.slug === currentSlug ? ' selected' : '') + '>' + esc(s.name) + '</option>',
    )
    .join('') +
    (dustboy ? '<option value="' + esc(currentSlug) + '" data-url="/dustboy/' + dustboy.id + '/detail" data-dustboy="1" selected>' + esc(dustboy.name) + '</option>' : '');
  const picker =
    '<i class="fa-solid fa-chevron-down station-caret" aria-hidden="true"></i>' +
    '<select id="station-select" class="station-select" aria-label="เลือกสถานี" data-current="' + esc(currentSlug) + '"' + (search ? ' data-search="' + DUSTBOY_LOGO.src + '"' : '') + '>' +
    '<option value="auto" data-auto="1">ใกล้ฉันที่สุด (ตามตำแหน่ง GPS)</option>' + opts + '</select>';
  // ไอคอนพินที่นำหน้าชื่อ (ถ้ามี) อยู่ในกรอบเดียวกับชื่อ: ทั้งก้อนกดได้เป็นปุ่มเดียว
  const sub = m[2].replace(/((?:<i\b[^>]*><\/i>\s*)?)(<span id="station-name">[^<]*<\/span>)/, (_x, pin: string, name: string) => '<span class="station-picker">' + pin.trim() + ' ' + name + picker + '</span>');
  const out =
    '<div class="brand-title"><h1 class="brand-h1">' + m[1].trim() + '</h1><div class="brand-sub">' + sub +
    '<span class="station-note" id="station-note" aria-live="polite"></span></div></div>';
  return html.slice(0, m.index) + out + html.slice(m.index + m[0].length);
}

// ที่มาของข้อมูล (เฉพาะสถานีที่ดึงจากหน่วยงานอื่น): หน้า signage วางใต้บรรทัดชื่อสถานี, หน้ารายละเอียดวางท้ายหน้า
function withCredit(html: string, c: SourceCredit): string {
  const tag = '<a href="' + esc(c.href) + '" target="_blank" rel="noopener noreferrer">' + esc(c.text) + '</a>';
  const signageFooter = html.indexOf('class="footer-info"');
  if (signageFooter >= 0) {
    const end = html.indexOf('</div>', signageFooter);
    if (end >= 0) return html.slice(0, end + 6) + '\n        <div class="data-source">' + tag + '</div>' + html.slice(end + 6);
  }
  const main = html.lastIndexOf('</main>');
  if (main >= 0) return html.slice(0, main + 7) + '\n        <p class="data-source">' + tag + '</p>' + html.slice(main + 7);
  return html;
}
