// ตรวจค่าที่มาจากหลังบ้าน (ตอนบันทึก) และจากฐานข้อมูล (ตอนอ่าน) โดยไม่พึ่งไลบรารีภายนอก
// ทุกฟังก์ชันคืน { ok: true, value } หรือ { ok: false, errors } (ข้อความภาษาไทยสำหรับแสดงในฟอร์ม)
import { LEVEL_COUNT, type Advice, type LevelConfig } from './types';

export type Result<T> = { ok: true; value: T } | { ok: false; errors: string[] };

const HEX_RE = /^#[0-9a-f]{6}$/i;
const SLUG_RE = /^[a-z0-9]([a-z0-9-]{0,38}[a-z0-9])?$/;
// slug ห้ามชนกับ path ของระบบ
const RESERVED_SLUGS = ['admin', 'api', 'detail', 'js', 's', 'v2', 'static', '_next'];

export const MAX_TEXT = 60;
export const MAX_ADVICE = 40;
export const MAX_NAME = 80;

function str(x: unknown): string {
  return typeof x === 'string' ? x.trim() : '';
}

function text(errors: string[], label: string, raw: unknown, max: number): string {
  const v = str(raw);
  if (!v) errors.push(label + ' ต้องไม่ว่าง');
  else if (v.length > max) errors.push(label + ' ยาวเกิน ' + max + ' ตัวอักษร');
  return v;
}

function color(errors: string[], label: string, raw: unknown): string {
  const v = str(raw);
  if (!HEX_RE.test(v)) errors.push(label + ' ต้องเป็นรหัสสีแบบ #RRGGBB');
  return v.toUpperCase();
}

export function parseLevels(raw: unknown): Result<LevelConfig[]> {
  const errors: string[] = [];
  if (!Array.isArray(raw) || raw.length !== LEVEL_COUNT) {
    return { ok: false, errors: ['ต้องมี ' + LEVEL_COUNT + ' ระดับพอดี'] };
  }
  const out: LevelConfig[] = raw.map((r, i) => {
    const o = (r ?? {}) as Record<string, unknown>;
    const n = 'ระดับที่ ' + (i + 1) + ': ';
    const max = Number(o.max);
    if (!Number.isInteger(max) || max < 1 || max > 9999) errors.push(n + 'ค่าสูงสุดต้องเป็นจำนวนเต็ม 1–9999');
    return {
      max,
      color: color(errors, n + 'สีของระดับ', o.color),
      ink: color(errors, n + 'สีเข้ม', o.ink),
      onColor: color(errors, n + 'สีตัวหนังสือบนสี', o.onColor),
      text: text(errors, n + 'ชื่อเต็ม', o.text, MAX_TEXT),
      label: text(errors, n + 'ชื่อสั้น', o.label, MAX_TEXT),
    };
  });
  for (let i = 1; i < out.length; i++) {
    if (Number.isInteger(out[i].max) && Number.isInteger(out[i - 1].max) && out[i].max <= out[i - 1].max) {
      errors.push('ระดับที่ ' + (i + 1) + ': ค่าสูงสุดต้องมากกว่าระดับก่อนหน้า (' + out[i - 1].max + ')');
    }
  }
  return errors.length ? { ok: false, errors } : { ok: true, value: out };
}

export function parseAdvice(raw: unknown): Result<Advice[]> {
  const errors: string[] = [];
  if (!Array.isArray(raw) || raw.length !== LEVEL_COUNT) {
    return { ok: false, errors: ['ต้องมีคำแนะนำ ' + LEVEL_COUNT + ' ระดับพอดี'] };
  }
  const out = raw.map((r, i) => {
    const o = (r ?? {}) as Record<string, unknown>;
    const n = 'ระดับที่ ' + (i + 1) + ': ';
    return {
      outdoor: text(errors, n + 'กิจกรรมกลางแจ้ง', o.outdoor, MAX_ADVICE),
      mask: text(errors, n + 'หน้ากากอนามัย', o.mask, MAX_ADVICE),
      window: text(errors, n + 'การระบายอากาศ', o.window, MAX_ADVICE),
    };
  });
  return errors.length ? { ok: false, errors } : { ok: true, value: out };
}

export type StationInput = { slug: string; name: string; sourceUrl: string; enabled: boolean; sort: number };

export function parseStation(raw: Record<string, unknown>): Result<StationInput> {
  const errors: string[] = [];
  const slug = str(raw.slug).toLowerCase();
  if (!SLUG_RE.test(slug)) errors.push('ชื่อใน URL ใช้ได้เฉพาะ a-z, 0-9 และ - (ยาว 1–40 ตัว ไม่ขึ้นต้นหรือลงท้ายด้วย -)');
  else if (RESERVED_SLUGS.indexOf(slug) >= 0) errors.push('ชื่อใน URL "' + slug + '" เป็นคำสงวนของระบบ');
  const name = text(errors, 'ชื่อสถานี', raw.name, MAX_NAME);
  const sourceUrl = str(raw.sourceUrl);
  try {
    const u = new URL(sourceUrl);
    if (u.protocol !== 'https:') errors.push('URL ข้อมูลต้องขึ้นต้นด้วย https://');
    if (u.username || u.password) errors.push('URL ข้อมูลห้ามมีชื่อผู้ใช้/รหัสผ่าน');
  } catch {
    errors.push('URL ข้อมูลไม่ถูกต้อง');
  }
  if (sourceUrl.length > 500) errors.push('URL ข้อมูลยาวเกิน 500 ตัวอักษร');
  const sort = Number(raw.sort ?? 0);
  if (!Number.isInteger(sort) || Math.abs(sort) > 9999) errors.push('ลำดับต้องเป็นจำนวนเต็ม');
  const enabled = raw.enabled === true || raw.enabled === 'on' || raw.enabled === 'true';
  return errors.length ? { ok: false, errors } : { ok: true, value: { slug, name, sourceUrl, enabled, sort } };
}
