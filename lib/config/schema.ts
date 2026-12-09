// ตรวจค่าที่มาจากหลังบ้าน (ตอนบันทึก) และจากฐานข้อมูล (ตอนอ่าน) โดยไม่พึ่งไลบรารีภายนอก
// ทุกฟังก์ชันคืน { ok: true, value } หรือ { ok: false, errors } (ข้อความภาษาไทยสำหรับแสดงในฟอร์ม)
import { sourceUrlHasSecret } from '../station-source';
import { DEFAULT_TOPICS, TOPIC_ICONS } from '../advice-topics';
import { FACE_COUNT, MAX_LEVELS, MAX_TOPICS, MIN_LEVELS, MIN_TOPICS, type Advice, type AdviceTopic, type LevelConfig, type LevelHealth } from './types';

export type Result<T> = { ok: true; value: T } | { ok: false; errors: string[] };

const HEX_RE = /^#[0-9a-f]{6}$/i;
const LEVEL_ID_RE = /^[a-z0-9-]{1,24}$/;
const SLUG_RE = /^[a-z0-9]([a-z0-9-]{0,38}[a-z0-9])?$/;
// slug ห้ามชนกับ path ของระบบ
const RESERVED_SLUGS = ['admin', 'api', 'detail', 'js', 's', 'v2', 'static', '_next'];

export const MAX_TEXT = 60;
export const MAX_ADVICE = 40;
export const MAX_NAME = 80;
export const MAX_EN = 40;
export const MAX_HEALTH_ITEM = 300;
export const MAX_HEALTH_ITEMS = 10;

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

/** จำนวนระดับที่ยอมรับ */
export function levelCountError(n: number): string | null {
  return n < MIN_LEVELS || n > MAX_LEVELS ? 'ต้องมี ' + MIN_LEVELS + '–' + MAX_LEVELS + ' ระดับ' : null;
}

export function parseLevels(raw: unknown): Result<LevelConfig[]> {
  const errors: string[] = [];
  if (!Array.isArray(raw)) return { ok: false, errors: ['รูปแบบระดับ AQI ไม่ถูกต้อง'] };
  const countErr = levelCountError(raw.length);
  if (countErr) return { ok: false, errors: [countErr] };
  const seen = new Set<string>();
  const out: LevelConfig[] = raw.map((r, i) => {
    const o = (r ?? {}) as Record<string, unknown>;
    const n = 'ระดับที่ ' + (i + 1) + ': ';
    const max = Number(o.max);
    if (!Number.isInteger(max) || max < 1 || max > 9999) errors.push(n + 'ค่าสูงสุดต้องเป็นจำนวนเต็ม 1–9999');
    // ข้อมูลเก่าไม่มี id / face: ให้ตามลำดับ (l1, l2, … และหน้าตาไล่ตามระดับ)
    let id = str(o.id) || 'l' + (i + 1);
    if (!LEVEL_ID_RE.test(id) || seen.has(id)) id = 'l' + (i + 1) + '-' + i;
    seen.add(id);
    const faceRaw = o.face === undefined || o.face === '' ? Math.min(i, FACE_COUNT - 1) : Number(o.face);
    const face = Number.isInteger(faceRaw) && faceRaw >= 0 && faceRaw < FACE_COUNT ? faceRaw : 0;
    return {
      id,
      face,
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

export const MAX_TOPIC_TITLE = 30;
const TOPIC_ID_RE = /^[a-z0-9-]{1,24}$/;

/** หัวข้อคำแนะนำ 1–3 หัวข้อ: รหัสไม่ซ้ำ ชื่อไม่ว่าง ไอคอนต้องอยู่ในชุดที่มี */
export function parseTopics(raw: unknown): Result<AdviceTopic[]> {
  if (!Array.isArray(raw)) return { ok: false, errors: ['รูปแบบหัวข้อคำแนะนำไม่ถูกต้อง'] };
  if (raw.length < MIN_TOPICS || raw.length > MAX_TOPICS) {
    return { ok: false, errors: ['หัวข้อคำแนะนำต้องมี ' + MIN_TOPICS + '–' + MAX_TOPICS + ' หัวข้อ'] };
  }
  const errors: string[] = [];
  const seen = new Set<string>();
  const out = raw.map((r, i) => {
    const o = (r ?? {}) as Record<string, unknown>;
    const n = 'หัวข้อที่ ' + (i + 1) + ': ';
    const id = str(o.id);
    if (!TOPIC_ID_RE.test(id) || seen.has(id)) errors.push(n + 'รหัสหัวข้อไม่ถูกต้องหรือซ้ำ');
    seen.add(id);
    const icon = str(o.icon);
    if (!Object.prototype.hasOwnProperty.call(TOPIC_ICONS, icon)) errors.push(n + 'ไอคอนไม่ถูกต้อง');
    return { id, title: text(errors, n + 'ชื่อหัวข้อ', o.title, MAX_TOPIC_TITLE), icon };
  });
  return errors.length ? { ok: false, errors } : { ok: true, value: out };
}

/** คำแนะนำต้องมีเท่าจำนวนระดับ (count) และมีข้อความครบทุกหัวข้อ (เก็บเฉพาะหัวข้อที่มี) */
export function parseAdvice(raw: unknown, count: number, topics: AdviceTopic[] = DEFAULT_TOPICS): Result<Advice[]> {
  const errors: string[] = [];
  if (!Array.isArray(raw) || raw.length !== count) {
    return { ok: false, errors: ['ต้องมีคำแนะนำ ' + count + ' ระดับพอดี'] };
  }
  const out = raw.map((r, i) => {
    const o = (r ?? {}) as Record<string, unknown>;
    const n = 'ระดับที่ ' + (i + 1) + ': ';
    const a: Advice = {};
    for (const t of topics) a[t.id] = text(errors, n + t.title, o[t.id], MAX_ADVICE);
    return a;
  });
  return errors.length ? { ok: false, errors } : { ok: true, value: out };
}

const GROUP_LABELS: Record<'all' | 'gen' | 'risk', string> = { all: 'ประชาชนทุกคน', gen: 'ประชาชนทั่วไป', risk: 'ประชาชนกลุ่มเสี่ยง' };

/** แยกข้อความในช่องกรอก (บรรทัดละข้อ) เป็นรายการ ตัดบรรทัดว่างทิ้ง */
export function splitLines(raw: unknown): string[] {
  if (Array.isArray(raw)) return raw.map((x) => str(x)).filter(Boolean);
  return str(raw).split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
}

/** คำอธิบายในกล่องเกณฑ์ AQI: ชื่ออังกฤษ + คำแนะนำ 3 กลุ่ม (ต้องมีอย่างน้อย 1 ข้อต่อระดับ) */
export function parseHealth(raw: unknown, count: number): Result<LevelHealth[]> {
  const errors: string[] = [];
  if (!Array.isArray(raw) || raw.length !== count) {
    return { ok: false, errors: ['ต้องมีคำอธิบาย ' + count + ' ระดับพอดี'] };
  }
  const out = raw.map((r, i) => {
    const o = (r ?? {}) as Record<string, unknown>;
    const n = 'ระดับที่ ' + (i + 1) + ': ';
    const h: LevelHealth = { en: text(errors, n + 'ชื่ออังกฤษ', o.en, MAX_EN), all: [], gen: [], risk: [] };
    for (const key of ['all', 'gen', 'risk'] as const) {
      const items = splitLines(o[key]);
      if (items.length > MAX_HEALTH_ITEMS) errors.push(n + GROUP_LABELS[key] + ' ใส่ได้ไม่เกิน ' + MAX_HEALTH_ITEMS + ' ข้อ');
      if (items.some((x) => x.length > MAX_HEALTH_ITEM)) errors.push(n + GROUP_LABELS[key] + ' แต่ละข้อยาวไม่เกิน ' + MAX_HEALTH_ITEM + ' ตัวอักษร');
      h[key] = items;
    }
    if (!h.all.length && !h.gen.length && !h.risk.length) errors.push(n + 'ต้องมีคำแนะนำอย่างน้อย 1 ข้อ');
    return h;
  });
  return errors.length ? { ok: false, errors } : { ok: true, value: out };
}

export type StationInput = { slug: string; name: string; sourceUrl: string; enabled: boolean; sort: number; lat: number | null; lng: number | null };

// พิกัดเว้นว่างได้ (ทั้งคู่): ไม่ระบุ = ไม่นำสถานีนี้ไปคิดหาสถานีใกล้สุด
function coord(errors: string[], label: string, raw: unknown, limit: number): number | null {
  const v = typeof raw === 'number' ? String(raw) : str(raw);
  if (!v) return null;
  const n = Number(v);
  if (!Number.isFinite(n) || Math.abs(n) > limit) {
    errors.push(label + ' ต้องเป็นตัวเลขระหว่าง -' + limit + ' ถึง ' + limit);
    return null;
  }
  return n;
}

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
    if (sourceUrlHasSecret(sourceUrl)) errors.push('URL ของ WAQI/OpenAQ ห้ามมี token/key ติดมา: ตั้งที่ปุ่ม API key หน้ารายการสถานี');
  } catch {
    errors.push('URL ข้อมูลไม่ถูกต้อง');
  }
  if (sourceUrl.length > 500) errors.push('URL ข้อมูลยาวเกิน 500 ตัวอักษร');
  const sort = Number(raw.sort ?? 0);
  if (!Number.isInteger(sort) || Math.abs(sort) > 9999) errors.push('ลำดับต้องเป็นจำนวนเต็ม');
  const enabled = raw.enabled === true || raw.enabled === 'on' || raw.enabled === 'true';
  const lat = coord(errors, 'ละติจูด', raw.lat, 90);
  const lng = coord(errors, 'ลองจิจูด', raw.lng, 180);
  if ((lat === null) !== (lng === null) && !errors.length) errors.push('ต้องกรอกละติจูดและลองจิจูดคู่กัน (หรือเว้นว่างทั้งคู่)');
  return errors.length ? { ok: false, errors } : { ok: true, value: { slug, name, sourceUrl, enabled, sort, lat, lng } };
}
