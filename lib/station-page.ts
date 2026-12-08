// ใส่ข้อมูลของสถานีลงใน markup ดิบของหน้า signage / detail ก่อนส่งให้เบราว์เซอร์
// - กล่องเกณฑ์ AQI ตามระดับที่ตั้งในหลังบ้าน
// - ชื่อสถานี (<span id="station-name">)
// - ลิงก์ภายใน: หน้า /s/<slug> ลิงก์ไป /s/<slug>/detail และกลับ /s/<slug> (หน้าสถานีหลักใช้ / และ /detail เหมือนเดิม)
import { withAqiModal } from './aqi-modal-markup';
import type { LevelConfig } from './config/types';

function esc(t: string): string {
  return t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export function renderStationMarkup(
  markup: string,
  opts: { levels: LevelConfig[]; stationName: string; slug?: string },
): string {
  let html = withAqiModal(markup, opts.levels);
  html = html.replace(/(<span id="station-name">)[^<]*(<\/span>)/, (_m, a: string, b: string) => a + esc(opts.stationName) + b);
  if (opts.slug) {
    const base = '/s/' + encodeURIComponent(opts.slug);
    html = html.replace('href="/detail"', 'href="' + base + '/detail"').replace('href="/"', 'href="' + base + '"');
  }
  return html;
}
