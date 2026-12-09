// ตรรกะบริสุทธิ์ของหน้า /detail
import { AQI_LEVELS, levelsToConfig } from './aqi-levels';
import { isVeryLight } from './color';
import { DEFAULT_TOPICS } from './advice-topics';
import type { Advice, AdviceTopic, LevelConfig } from './config/types';

export type Tier = {
  max: number;
  light: string;
  color: string;
  onColor: string;
  text: string;
  /** คำแนะนำตามลำดับหัวข้อ (topics) */
  advice: string[];
  face: string;
};

export type PollutantType = 'pm25' | 'pm10' | 'o3' | 'co' | 'no2' | 'so2';
export type PollutantStatus = { text: string; color: string; pct: number };

// tier ของหน้า /detail สร้างจากระดับ AQI + คำแนะนำ (ค่าเริ่มต้น = เกณฑ์ทางการ หรือค่าที่ตั้งในหลังบ้าน)
// color = สีของระดับ, light = สีเข้มของระดับ (ink) ใช้กับตัวหนังสือบนพื้นขาว, onColor = สีตัวหนังสือบนพื้นสีของระดับ
function face(fill: string, feat: string, mouth: string, rim?: string): string {
    return '<svg viewBox="0 0 80 80" width="100%" height="100%"><circle cx="40" cy="40" r="' + (rim ? '37' : '38') + '" fill="' + fill + '"'
        + (rim ? ' stroke="' + rim + '" stroke-width="2.5"' : '') + '/>'
        + mouth.replace(/FEAT/g, feat) + '</svg>';
}
var EYES = '<circle cx="28" cy="32" r="5" fill="FEAT"/><circle cx="52" cy="32" r="5" fill="FEAT"/>';
var EYES_LOW = '<circle cx="28" cy="34" r="5" fill="FEAT"/><circle cx="52" cy="34" r="5" fill="FEAT"/>';
// สีหน้าตามลำดับระดับ: ยิ้มกว้าง / ยิ้ม / เฉย / เศร้า / ตาไขว้
var FACES = [
    EYES + '<path d="M26 48 Q40 64 54 48" stroke="FEAT" stroke-width="5" fill="none" stroke-linecap="round"/>',
    EYES + '<path d="M28 48 Q40 60 52 48" stroke="FEAT" stroke-width="5" fill="none" stroke-linecap="round"/>',
    EYES + '<line x1="30" y1="52" x2="50" y2="52" stroke="FEAT" stroke-width="5" stroke-linecap="round"/>',
    EYES_LOW + '<path d="M28 54 Q40 44 52 54" stroke="FEAT" stroke-width="5" fill="none" stroke-linecap="round"/>',
    '<path d="M22 30 L34 38 M34 30 L22 38" stroke="FEAT" stroke-width="4" stroke-linecap="round"/><path d="M46 30 L58 38 M58 30 L46 38" stroke="FEAT" stroke-width="4" stroke-linecap="round"/><path d="M26 56 Q40 46 54 56" stroke="FEAT" stroke-width="5" fill="none" stroke-linecap="round"/>'
];

// หน้าตาของระดับ (index = LevelConfig.face): สีอ่อนมาก (เช่นเหลือง) ใช้ตา/ปากและขอบสีเข้มของระดับ ให้มองเห็นบนพื้นขาว
export function tierFace(index: number, color: string, ink: string): string {
    var light = isVeryLight(color);
    return face(color, light ? ink : '#fff', FACES[Math.min(Math.max(index, 0), FACES.length - 1)], light ? ink : undefined);
}

// คำแนะนำเริ่มต้น (กิจกรรมกลางแจ้ง / หน้ากาก / การระบายอากาศ) ของแต่ละระดับ
export var DEFAULT_ADVICE: Advice[] = [
    { outdoor: "ทำได้เต็มที่", mask: "ไม่ต้องใส่", window: "เปิดรับลมได้" },
    { outdoor: "ทำได้ปกติ", mask: "ไม่ต้องใส่", window: "เปิดถ่ายเทได้" },
    { outdoor: "ทำได้ปกติ", mask: "กลุ่มเสี่ยงควรมี", window: "เปิดได้พอควร" },
    { outdoor: "ควรลดเวลา", mask: "ควรสวมหน้ากาก", window: "ควรปิดหน้าต่าง" },
    { outdoor: "งดกิจกรรมกลางแจ้ง", mask: "ต้องใส่ N95", window: "ปิดมิดชิด" }
];

export function buildTiers(levels: LevelConfig[], advice: Advice[], topics?: AdviceTopic[]): Tier[] {
    var tp = topics && topics.length ? topics : DEFAULT_TOPICS;
    return levels.map(function (l, i) {
        var a = advice[i] || DEFAULT_ADVICE[Math.min(i, DEFAULT_ADVICE.length - 1)];
        return {
            max: l.max, light: l.ink, color: l.color, onColor: l.onColor, text: l.text,
            advice: tp.map(function (t) { return a[t.id] || ''; }),
            face: tierFace(l.face, l.color, l.ink)
        };
    });
}

export var TIERS: Tier[] = buildTiers(levelsToConfig(AQI_LEVELS), DEFAULT_ADVICE);

// สีข้อความที่เข้มกว่าสำหรับพื้นขาว (สีระดับ → สีเข้มของระดับ)
export var LIGHT_TEXT: Record<string, string> = { '#00CCFF': '#0099CC', '#92D050': '#5A9A1E', '#FFFF00': '#B8A200', '#FFA200': '#E08A00', '#F04646': '#E03030', '#64748b': '#475569' };

export function getTier(val: number | null, tiers?: Tier[]): Tier {
    var list = tiers && tiers.length ? tiers : TIERS;
    if (val === null || isNaN(val)) return list[0];
    for (var i = 0; i < list.length; i++) {
        if (val <= list[i].max) return list[i];
    }
    return list[list.length - 1];
}

export function getPollutantStatus(type: PollutantType, raw: unknown): PollutantStatus {
    if (raw === null || raw === '-' || isNaN(Number(raw))) return { text: "-", color: "#64748b", pct: 0 };
    var val = Number(raw);
    if (type === 'pm25') {
        if (val <= 15) return { text: "ดีมาก", color: "#00CCFF", pct: (val / 15) * 20 };
        if (val <= 25) return { text: "ดี", color: "#92D050", pct: 20 + ((val - 15) / 10) * 20 };
        if (val <= 37.5) return { text: "ปานกลาง", color: "#FFFF00", pct: 40 + ((val - 25) / 12.5) * 20 };
        if (val <= 75) return { text: "เริ่มมีผล", color: "#FFA200", pct: 60 + ((val - 37.5) / 37.5) * 20 };
        return { text: "อันตราย", color: "#F04646", pct: 90 };
    }
    if (type === 'pm10') {
        if (val <= 50) return { text: "ดีมาก", color: "#00CCFF", pct: (val / 50) * 20 };
        if (val <= 80) return { text: "ดี", color: "#92D050", pct: 20 + ((val - 50) / 30) * 20 };
        if (val <= 120) return { text: "ปานกลาง", color: "#FFFF00", pct: 40 + ((val - 80) / 40) * 20 };
        if (val <= 180) return { text: "เริ่มมีผล", color: "#FFA200", pct: 60 + ((val - 120) / 60) * 20 };
        return { text: "อันตราย", color: "#F04646", pct: 90 };
    }
    if (type === 'o3') {
        if (val <= 50) return { text: "ปลอดภัย", color: "#00CCFF", pct: (val / 50) * 35 };
        if (val <= 70) return { text: "ปานกลาง", color: "#FFFF00", pct: 55 };
        return { text: "ระคายเคือง", color: "#FFA200", pct: 85 };
    }
    if (type === 'co') {
        if (val <= 4.4) return { text: "ปลอดภัย", color: "#00CCFF", pct: (val / 4.4) * 35 };
        if (val <= 9.0) return { text: "ปกติ", color: "#92D050", pct: 55 };
        return { text: "ควรระวัง", color: "#FFA200", pct: 85 };
    }
    if (type === 'no2') {
        if (val <= 53) return { text: "ปลอดภัย", color: "#00CCFF", pct: (val / 53) * 35 };
        if (val <= 100) return { text: "ปานกลาง", color: "#FFFF00", pct: 60 };
        return { text: "เริ่มมีผล", color: "#FFA200", pct: 85 };
    }
    if (type === 'so2') {
        if (val <= 35) return { text: "ปลอดภัย", color: "#00CCFF", pct: (val / 35) * 40 };
        if (val <= 75) return { text: "ปานกลาง", color: "#FFFF00", pct: 65 };
        return { text: "เริ่มมีผล", color: "#FFA200", pct: 85 };
    }
    return { text: "ปกติ", color: "#00CCFF", pct: 20 };
}

function hasValue(v: unknown): boolean {
    return v !== undefined && v !== null && v !== '-' && v !== '' && !isNaN(Number(v));
}

// การ์ดมลพิษมี 5 ช่อง: ถ้าสถานีนี้มีค่า PM10 ให้ PM10 ไปอยู่แทนการ์ดแรกที่ไม่มีค่า (o3, co, no2, so2 ตามลำดับ)
// คืนรหัสการ์ดที่ถูกแทน; null = ไม่ต้องแสดง PM10 (ไม่มีค่า PM10 หรือทุกการ์ดมีค่าครบ)
export function pm10Slot(data: Record<string, unknown> | null | undefined): string | null {
    if (!data || !hasValue(data.pm10)) return null;
    var keys = ['o3', 'co', 'no2', 'so2'];
    for (var i = 0; i < keys.length; i++) {
        if (!hasValue(data[keys[i]])) return keys[i];
    }
    return null;
}

// ค่าที่วัดได้ทั้งชุด (ค่าล่าสุด + ประวัติ 24 ชม.) เป็น 0 หมด = เซนเซอร์ไม่ทำงาน/ไม่มีข้อมูลจริง (เช่น ลมนิ่งตลอดทั้งวัน)
// ไม่มีตัวเลขเลย (เป็น '-' ทั้งหมด) ไม่นับ: การ์ดยังแสดง '--' ตามเดิม
export function allZeroSeries(data: Record<string, unknown> | null | undefined, keys: string[]): boolean {
    if (!data) return false;
    var rows: unknown[] = [data];
    if (Array.isArray(data.history)) rows = rows.concat(data.history);
    var seen = false;
    for (var i = 0; i < rows.length; i++) {
        var row = rows[i] as Record<string, unknown> | null;
        if (!row) continue;
        for (var j = 0; j < keys.length; j++) {
            var v = row[keys[j]];
            if (!hasValue(v)) continue;
            seen = true;
            if (Number(v) !== 0) return false;
        }
    }
    return seen;
}

export function getCompass(raw: unknown): { name: string; deg: number } {
    if (raw === null || raw === '-' || isNaN(Number(raw))) return { name: "นิ่ง", deg: 0 };
    var deg = Number(raw);
    var names = ["ทิศเหนือ (N)", "ต.อ.เหนือ (NE)", "ทิศตะวันออก (E)", "ต.อ.ใต้ (SE)", "ทิศใต้ (S)", "ต.ต.ใต้ (SW)", "ทิศตะวันตก (W)", "ต.ต.เหนือ (NW)"];
    return { name: names[Math.round(deg / 45) % 8], deg: deg };
}
