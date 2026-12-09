// เนื้อหากล่องเกณฑ์ AQI (ปุ่ม i) แต่ละระดับ: ใช้ทั้งฝั่ง server (สร้าง markup) และสคริปต์หน้าเว็บ (อัปเดตเมื่อหลังบ้านแก้)
// เขียนแบบ ES5 (var / function) เพราะถูก bundle ลงสคริปต์ของจอ signage รุ่นเก่าด้วย
import type { LevelConfig, LevelHealth } from './config/types';
import { isWhite } from './color';

/** คำแนะนำด้านสุขภาพทางการของกรมควบคุมมลพิษ (ค่าเริ่มต้น) เรียงจากดีมากไปแย่สุด */
export var OFFICIAL_HEALTH: LevelHealth[] = [
  { en: 'Very Good', all: ['สามารถดำเนินชีวิตได้ตามปกติ'], gen: [], risk: [] },
  {
    en: 'Good',
    all: [],
    gen: ['สามารถทำกิจกรรมกลางแจ้งได้ตามปกติ'],
    risk: ['ควรสังเกตอาการผิดปกติ เช่น ไอบ่อย หายใจลำบาก หายใจถี่ หายใจไม่ออก หายใจมีเสียงวี้ด แน่นหน้าอก เจ็บหน้าอก ใจสั่น คลื่นไส้ เมื่อยล้าผิดปกติ หรือวิงเวียนศีรษะ'],
  },
  {
    en: 'Moderate',
    all: [],
    gen: ['ลดระยะเวลาการทำกิจกรรมหรือการออกกำลังกายกลางแจ้งที่ใช้แรงมาก'],
    risk: [
      'ใช้อุปกรณ์ป้องกันตนเอง เช่น หน้ากากป้องกัน PM2.5 ทุกครั้งที่ออกนอกอาคาร',
      'ลดระยะเวลาการทำกิจกรรมหรือการออกกำลังกายกลางแจ้งที่ใช้แรงมาก',
      'หากมีอาการผิดปกติให้รีบปรึกษาแพทย์',
    ],
  },
  {
    en: 'Unhealthy',
    all: [],
    gen: [
      'ใช้อุปกรณ์ป้องกันตนเอง เช่น หน้ากากป้องกัน PM2.5 ทุกครั้งที่ออกนอกอาคาร',
      'จำกัดระยะเวลาในการทำกิจกรรมหรือการออกกำลังกายกลางแจ้งที่ใช้แรงมาก',
      'ควรสังเกตอาการผิดปกติ เช่น ไอ หายใจลำบาก ระคายเคืองตา',
    ],
    risk: [
      'ใช้อุปกรณ์ป้องกันตนเอง เช่น หน้ากากป้องกัน PM2.5 ทุกครั้งที่ออกนอกอาคาร',
      'เลี่ยงการทำกิจกรรมหรือการออกกำลังกายกลางแจ้งที่ใช้แรงมาก',
      'ให้ปฏิบัติตามคำแนะนำของแพทย์ หากมีอาการผิดปกติให้รีบไปพบแพทย์',
    ],
  },
  {
    en: 'Very Unhealthy',
    all: [
      'งดกิจกรรมกลางแจ้ง',
      'หากมีความจำเป็นต้องทำกิจกรรมกลางแจ้ง ให้ใช้อุปกรณ์ป้องกันตนเองทุกครั้ง เช่น หน้ากากป้องกัน PM2.5',
      'หากมีอาการผิดปกติให้รีบไปพบแพทย์',
      'ผู้ที่มีโรคประจำตัว ควรอยู่ในพื้นที่ปลอดภัยจากมลพิษทางอากาศ เตรียมยาและอุปกรณ์ที่จำเป็นให้พร้อม และปฏิบัติตามคำแนะนำของแพทย์อย่างเคร่งครัด',
    ],
    gen: [],
    risk: [],
  },
];

/** กลุ่มคนในคำแนะนำ (แสดงตามลำดับนี้ เฉพาะกลุ่มที่มีข้อความ) */
export var HEALTH_GROUPS: Array<{ key: 'all' | 'gen' | 'risk'; title: string; cls: string; icon: string }> = [
  { key: 'all', title: 'ประชาชนทุกคน', cls: 'aqi-group-all', icon: 'fa-people-group' },
  { key: 'gen', title: 'ประชาชนทั่วไป', cls: 'aqi-group-gen', icon: 'fa-person-walking' },
  { key: 'risk', title: 'ประชาชนกลุ่มเสี่ยง', cls: 'aqi-group-risk', icon: 'fa-heart-pulse' },
];

// ไอคอนหน้าตามหน้าตาของระดับ (LevelConfig.face)
var FACE_ICONS = ['fa-face-laugh-beam', 'fa-face-smile', 'fa-face-meh', 'fa-face-frown', 'fa-face-dizzy'];

function esc(t: string): string {
  return String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// ข้อความของผู้ดูแลเป็นข้อความล้วน (escape ทั้งหมด) แล้วค่อยทำ PM2.5 ให้เลขห้อย
function fmt(t: string): string {
  return esc(t).replace(/PM2\.5/g, 'PM<sub>2.5</sub>');
}

/** ช่วงค่าในกล่องเกณฑ์ เช่น "0 – 25", "201 ขึ้นไป" */
export function modalRanges(levels: LevelConfig[]): string[] {
  var out: string[] = [];
  for (var i = 0; i < levels.length; i++) {
    var lo = i === 0 ? 0 : levels[i - 1].max + 1;
    out.push(i === levels.length - 1 ? lo + ' ขึ้นไป' : lo + ' – ' + levels[i].max);
  }
  return out;
}

/** แถบแท็บเลือกระดับ: จำนวนช่องตามจำนวนระดับ (--n ใช้ใน aqi-modal.css) */
export function tabsOpen(n: number): string {
  return '<div class="aqi-tabs" role="tablist" aria-label="ระดับ AQI" style="--n:' + n + '">';
}

export function levelStyle(l: LevelConfig): string {
  return '--lv:' + esc(l.color) + ';--lv-ink:' + (isWhite(l.onColor) ? '#ffffff' : '#0f172a');
}

export function tabInner(l: LevelConfig, range: string): string {
  return '<b>' + range + '</b><span>' + esc(l.label) + '</span>';
}

export function healthBody(h: LevelHealth | undefined): string {
  var html = '';
  if (!h) return html;
  for (var g = 0; g < HEALTH_GROUPS.length; g++) {
    var grp = HEALTH_GROUPS[g];
    var items = h[grp.key] || [];
    if (!items.length) continue;
    html += '<div class="aqi-group ' + grp.cls + '"><div class="aqi-group-title"><i class="fa-solid ' + grp.icon + '"></i>' + grp.title + '</div><ul>';
    for (var k = 0; k < items.length; k++) html += '<li>' + fmt(items[k]) + '</li>';
    html += '</ul></div>';
  }
  return html;
}

export function levelInner(l: LevelConfig, h: LevelHealth | undefined, i: number, range: string): string {
  return '<div class="aqi-level-head"><i class="fa-solid ' + FACE_ICONS[Math.min(Math.max(l.face || 0, 0), FACE_ICONS.length - 1)] + ' aqi-level-face"></i><div class="aqi-level-name"><b>' + esc(l.label) + '</b><small>' + esc(h ? h.en : '') + '</small></div>'
    + '<span class="aqi-level-now">ระดับปัจจุบัน</span><span class="aqi-level-range">AQI ' + range + '</span></div>'
    + '<div class="aqi-level-body">' + healthBody(h) + '</div>';
}

/** data-max ของระดับ (ระดับสุดท้ายรับทุกค่าที่เกิน) */
export function levelMax(levels: LevelConfig[], i: number): number {
  return i === levels.length - 1 ? 99999 : levels[i].max;
}
