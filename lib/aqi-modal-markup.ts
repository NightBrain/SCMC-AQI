// กล่องเกณฑ์ AQI (เปิดจากปุ่ม i) ใช้ร่วมกันทั้งหน้าแรก (signage) และหน้ารายละเอียด (/detail)
// markup ของแต่ละหน้ามี <!--AQI_MODAL--> วางไว้ก่อน <script> ของหน้า เพื่อให้สคริปต์หากล่องนี้เจอตอนเริ่มทำงาน
// สี ช่วงค่า และชื่อระดับมาจากค่าตั้ง (หลังบ้าน) ส่วนคำแนะนำด้านสุขภาพเป็นข้อความทางการของ คพ. ตามลำดับระดับ
import { OFFICIAL_LEVELS } from './config/defaults';
import type { LevelConfig } from './config/types';
import { isWhite } from './color';

export const AQI_MODAL_PLACEHOLDER = '<!--AQI_MODAL-->';

const HEAD = "<div class=\"aqi-modal\" id=\"aqi-modal\" hidden><div class=\"aqi-modal-backdrop\" data-close></div><div class=\"aqi-modal-box\" role=\"dialog\" aria-modal=\"true\" aria-labelledby=\"aqi-modal-title\" tabindex=\"-1\"><div class=\"aqi-modal-head\"><span class=\"aqi-modal-icon\"><i class=\"fa-solid fa-lungs\"></i></span><div class=\"aqi-modal-title\"><h2 id=\"aqi-modal-title\">เกณฑ์ดัชนีคุณภาพอากาศ (AQI)</h2><p>ระดับและคำแนะนำด้านสุขภาพของประเทศไทย</p></div><button type=\"button\" class=\"aqi-modal-close\" data-close aria-label=\"ปิด\"><i class=\"fa-solid fa-xmark\"></i></button></div><div class=\"aqi-modal-body\">";
const TAIL = "</div></div></div>";

// ส่วนที่ไม่เปลี่ยนตามค่าตั้ง: ไอคอนหน้า ชื่ออังกฤษ และคำแนะนำของแต่ละระดับ (เรียงจากดีมากไปแย่สุด)
const LEVEL_META: Array<{ icon: string; en: string; body: string }> = [
  { icon: "fa-face-laugh-beam", en: "Very Good", body: "<div class=\"aqi-group aqi-group-all\"><div class=\"aqi-group-title\"><i class=\"fa-solid fa-people-group\"></i>ประชาชนทุกคน</div><ul><li>สามารถดำเนินชีวิตได้ตามปกติ</li></ul></div>" },
  { icon: "fa-face-smile", en: "Good", body: "<div class=\"aqi-group aqi-group-gen\"><div class=\"aqi-group-title\"><i class=\"fa-solid fa-person-walking\"></i>ประชาชนทั่วไป</div><ul><li>สามารถทำกิจกรรมกลางแจ้งได้ตามปกติ</li></ul></div><div class=\"aqi-group aqi-group-risk\"><div class=\"aqi-group-title\"><i class=\"fa-solid fa-heart-pulse\"></i>ประชาชนกลุ่มเสี่ยง</div><ul><li>ควรสังเกตอาการผิดปกติ เช่น ไอบ่อย หายใจลำบาก หายใจถี่ หายใจไม่ออก หายใจมีเสียงวี้ด แน่นหน้าอก เจ็บหน้าอก ใจสั่น คลื่นไส้ เมื่อยล้าผิดปกติ หรือวิงเวียนศีรษะ</li></ul></div>" },
  { icon: "fa-face-meh", en: "Moderate", body: "<div class=\"aqi-group aqi-group-gen\"><div class=\"aqi-group-title\"><i class=\"fa-solid fa-person-walking\"></i>ประชาชนทั่วไป</div><ul><li>ลดระยะเวลาการทำกิจกรรมหรือการออกกำลังกายกลางแจ้งที่ใช้แรงมาก</li></ul></div><div class=\"aqi-group aqi-group-risk\"><div class=\"aqi-group-title\"><i class=\"fa-solid fa-heart-pulse\"></i>ประชาชนกลุ่มเสี่ยง</div><ul><li>ใช้อุปกรณ์ป้องกันตนเอง เช่น หน้ากากป้องกัน PM<sub>2.5</sub> ทุกครั้งที่ออกนอกอาคาร</li><li>ลดระยะเวลาการทำกิจกรรมหรือการออกกำลังกายกลางแจ้งที่ใช้แรงมาก</li><li>หากมีอาการผิดปกติให้รีบปรึกษาแพทย์</li></ul></div>" },
  { icon: "fa-face-frown", en: "Unhealthy", body: "<div class=\"aqi-group aqi-group-gen\"><div class=\"aqi-group-title\"><i class=\"fa-solid fa-person-walking\"></i>ประชาชนทั่วไป</div><ul><li>ใช้อุปกรณ์ป้องกันตนเอง เช่น หน้ากากป้องกัน PM<sub>2.5</sub> ทุกครั้งที่ออกนอกอาคาร</li><li>จำกัดระยะเวลาในการทำกิจกรรมหรือการออกกำลังกายกลางแจ้งที่ใช้แรงมาก</li><li>ควรสังเกตอาการผิดปกติ เช่น ไอ หายใจลำบาก ระคายเคืองตา</li></ul></div><div class=\"aqi-group aqi-group-risk\"><div class=\"aqi-group-title\"><i class=\"fa-solid fa-heart-pulse\"></i>ประชาชนกลุ่มเสี่ยง</div><ul><li>ใช้อุปกรณ์ป้องกันตนเอง เช่น หน้ากากป้องกัน PM<sub>2.5</sub> ทุกครั้งที่ออกนอกอาคาร</li><li>เลี่ยงการทำกิจกรรมหรือการออกกำลังกายกลางแจ้งที่ใช้แรงมาก</li><li>ให้ปฏิบัติตามคำแนะนำของแพทย์ หากมีอาการผิดปกติให้รีบไปพบแพทย์</li></ul></div>" },
  { icon: "fa-face-dizzy", en: "Very Unhealthy", body: "<div class=\"aqi-group aqi-group-all\"><div class=\"aqi-group-title\"><i class=\"fa-solid fa-people-group\"></i>ประชาชนทุกคน</div><ul><li>งดกิจกรรมกลางแจ้ง</li><li>หากมีความจำเป็นต้องทำกิจกรรมกลางแจ้ง ให้ใช้อุปกรณ์ป้องกันตนเองทุกครั้ง เช่น หน้ากากป้องกัน PM<sub>2.5</sub></li><li>หากมีอาการผิดปกติให้รีบไปพบแพทย์</li><li>ผู้ที่มีโรคประจำตัว ควรอยู่ในพื้นที่ปลอดภัยจากมลพิษทางอากาศ เตรียมยาและอุปกรณ์ที่จำเป็นให้พร้อม และปฏิบัติตามคำแนะนำของแพทย์อย่างเคร่งครัด</li></ul></div>" },
];

function esc(t: string): string {
  return t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export function buildAqiModal(levels: LevelConfig[]): string {
  const ranges = levels.map((l, i) => {
    const lo = i === 0 ? 0 : levels[i - 1].max + 1;
    return i === levels.length - 1 ? lo + ' ขึ้นไป' : lo + ' – ' + l.max;
  });
  const style = (l: LevelConfig) => '--lv:' + esc(l.color) + ';--lv-ink:' + (isWhite(l.onColor) ? '#ffffff' : '#0f172a');
  let tabs = '<div class="aqi-tabs" role="tablist" aria-label="ระดับ AQI">';
  let list = '<ol class="aqi-levels">';
  levels.forEach((l, i) => {
    const m = LEVEL_META[Math.min(i, LEVEL_META.length - 1)];
    tabs += '<button type="button" class="aqi-tab" role="tab" data-level="' + i + '" style="' + style(l) + '"><b>' + ranges[i] + '</b><span>' + esc(l.label) + '</span></button>';
    list += '<li class="aqi-level" role="tabpanel" data-max="' + (i === levels.length - 1 ? 99999 : l.max) + '" style="' + style(l) + '">'
      + '<div class="aqi-level-head"><i class="fa-solid ' + m.icon + ' aqi-level-face"></i><div class="aqi-level-name"><b>' + esc(l.label) + '</b><small>' + m.en + '</small></div>'
      + '<span class="aqi-level-now">ระดับปัจจุบัน</span><span class="aqi-level-range">AQI ' + ranges[i] + '</span></div>'
      + '<div class="aqi-level-body">' + m.body + '</div></li>';
  });
  return HEAD + tabs + '</div>' + list + '</ol>' + TAIL;
}

export const AQI_MODAL_MARKUP: string = buildAqiModal(OFFICIAL_LEVELS);

export function withAqiModal(markup: string, levels?: LevelConfig[]): string {
  return markup.replace(AQI_MODAL_PLACEHOLDER, levels ? buildAqiModal(levels) : AQI_MODAL_MARKUP);
}
