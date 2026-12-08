'use server';
// Server Actions ของหลังบ้าน: ทุก action (ยกเว้นล็อกอิน) ตรวจ session ก่อน และตรวจข้อมูลด้วย lib/config/schema
// Next ตรวจ Origin ของ Server Actions ให้แล้ว (กัน CSRF) และ cookie เป็น SameSite=Strict
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { isValidPayload } from '@/lib/air-server';
import { requireAdmin } from '@/lib/admin/auth';
import {
  adminEnabled,
  allowLoginAttempt,
  checkPassword,
  clientIp,
  createSessionToken,
  resetLoginAttempts,
  SESSION_COOKIE,
  SESSION_TTL_MS,
} from '@/lib/admin/session';
import { OFFICIAL_LEVELS } from '@/lib/config/defaults';
import { parseAdvice, parseLevels, parseStation } from '@/lib/config/schema';
import { getRepo, invalidateConfig, type ConfigRepo } from '@/lib/config/store';
import { LEVEL_COUNT } from '@/lib/config/types';
import { RepoError } from '@/lib/db/repo';

export type ActionState = { ok?: boolean; message?: string; errors?: string[] };

async function audit(action: string, detail = '') {
  const ip = clientIp(await headers());
  console.log('[admin] ' + new Date().toISOString() + ' ' + ip + ' ' + action + (detail ? ' ' + detail : ''));
}

// รัน action ที่เขียน DB: ไม่มี DB = แจ้งผู้ดูแล, ข้อผิดพลาดที่อ่านได้ (RepoError) แสดงตรง ๆ, อื่น ๆ แสดงข้อความกลาง
async function withRepo(fn: (repo: ConfigRepo) => Promise<ActionState>): Promise<ActionState> {
  await requireAdmin();
  const repo = getRepo();
  if (!repo) return { ok: false, errors: ['ยังไม่ได้ตั้งค่าฐานข้อมูล (DATABASE_URL) จึงบันทึกไม่ได้'] };
  try {
    const out = await fn(repo);
    invalidateConfig();
    revalidatePath('/admin', 'layout');
    return out;
  } catch (e) {
    if (e instanceof RepoError) return { ok: false, errors: [e.message] };
    console.error('[admin] บันทึกไม่สำเร็จ:', e);
    return { ok: false, errors: ['บันทึกไม่สำเร็จ: เชื่อมต่อฐานข้อมูลไม่ได้หรือเกิดข้อผิดพลาด'] };
  }
}

function field(fd: FormData, name: string): string {
  const v = fd.get(name);
  return typeof v === 'string' ? v : '';
}

// ---------- ล็อกอิน ----------

export async function login(_prev: ActionState, fd: FormData): Promise<ActionState> {
  if (!adminEnabled()) return { ok: false, errors: ['หลังบ้านปิดอยู่'] };
  const ip = clientIp(await headers());
  if (!allowLoginAttempt(ip)) return { ok: false, errors: ['ลองรหัสผิดหลายครั้งเกินไป รอ 1 นาทีแล้วลองใหม่'] };
  if (!checkPassword(field(fd, 'password'))) {
    console.log('[admin] ' + new Date().toISOString() + ' ' + ip + ' login-failed');
    return { ok: false, errors: ['รหัสผ่านไม่ถูกต้อง'] };
  }
  resetLoginAttempts(ip);
  (await cookies()).set(SESSION_COOKIE, createSessionToken(), {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    path: '/admin',
    maxAge: SESSION_TTL_MS / 1000,
  });
  await audit('login');
  redirect('/admin');
}

export async function logout(): Promise<void> {
  (await cookies()).delete({ name: SESSION_COOKIE, path: '/admin' });
  redirect('/admin/login');
}

// ---------- ระดับ AQI ----------

export async function saveLevels(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const raw = Array.from({ length: LEVEL_COUNT }, (_, i) => ({
    max: field(fd, 'max_' + i),
    color: field(fd, 'color_' + i),
    ink: field(fd, 'ink_' + i),
    onColor: field(fd, 'onColor_' + i),
    text: field(fd, 'text_' + i),
    label: field(fd, 'label_' + i),
  }));
  const parsed = parseLevels(raw);
  if (!parsed.ok) return { ok: false, errors: parsed.errors };
  return withRepo(async (repo) => {
    await repo.saveLevels(parsed.value);
    await audit('save-levels', parsed.value.map((l) => l.max + ':' + l.color).join(','));
    return { ok: true, message: 'บันทึกระดับ AQI แล้ว หน้าเว็บจะใช้ค่าใหม่ภายในไม่กี่นาที' };
  });
}

export async function resetLevels(): Promise<ActionState> {
  return withRepo(async (repo) => {
    await repo.saveLevels(OFFICIAL_LEVELS);
    await audit('reset-levels');
    return { ok: true, message: 'คืนค่าเกณฑ์ทางการ คพ. แล้ว' };
  });
}

// ---------- คำแนะนำ ----------

function readAdvice(fd: FormData) {
  return Array.from({ length: LEVEL_COUNT }, (_, i) => ({
    outdoor: field(fd, 'outdoor_' + i),
    mask: field(fd, 'mask_' + i),
    window: field(fd, 'window_' + i),
  }));
}

export async function saveAdvice(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const parsed = parseAdvice(readAdvice(fd));
  if (!parsed.ok) return { ok: false, errors: parsed.errors };
  return withRepo(async (repo) => {
    await repo.saveAdvice(parsed.value);
    await audit('save-advice');
    return { ok: true, message: 'บันทึกคำแนะนำค่ากลางแล้ว' };
  });
}

export async function saveStationAdvice(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const id = Number(field(fd, 'stationId'));
  if (!Number.isInteger(id) || id < 1) return { ok: false, errors: ['ไม่พบสถานีนี้'] };
  if (field(fd, 'useDefault') === 'on') {
    return withRepo(async (repo) => {
      await repo.setStationAdvice(id, null);
      await audit('station-advice-default', 'id=' + id);
      return { ok: true, message: 'สถานีนี้ใช้คำแนะนำค่ากลางแล้ว' };
    });
  }
  const parsed = parseAdvice(readAdvice(fd));
  if (!parsed.ok) return { ok: false, errors: parsed.errors };
  return withRepo(async (repo) => {
    await repo.setStationAdvice(id, parsed.value);
    await audit('station-advice', 'id=' + id);
    return { ok: true, message: 'บันทึกคำแนะนำเฉพาะสถานีแล้ว' };
  });
}

// ---------- สถานี ----------

function readStation(fd: FormData) {
  return parseStation({
    slug: field(fd, 'slug'),
    name: field(fd, 'name'),
    sourceUrl: field(fd, 'sourceUrl'),
    enabled: field(fd, 'enabled'),
    sort: field(fd, 'sort') || '0',
  });
}

export async function createStation(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const parsed = readStation(fd);
  if (!parsed.ok) return { ok: false, errors: parsed.errors };
  let id = 0;
  const out = await withRepo(async (repo) => {
    id = await repo.createStation(parsed.value);
    await audit('create-station', parsed.value.slug + ' ' + parsed.value.sourceUrl);
    return { ok: true };
  });
  if (out.ok) redirect('/admin/stations/' + id + '?created=1');
  return out;
}

export async function updateStation(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const id = Number(field(fd, 'id'));
  if (!Number.isInteger(id) || id < 1) return { ok: false, errors: ['ไม่พบสถานีนี้'] };
  const parsed = readStation(fd);
  if (!parsed.ok) return { ok: false, errors: parsed.errors };
  return withRepo(async (repo) => {
    await repo.updateStation(id, parsed.value);
    await audit('update-station', 'id=' + id + ' ' + parsed.value.slug + ' enabled=' + parsed.value.enabled);
    return { ok: true, message: 'บันทึกข้อมูลสถานีแล้ว' };
  });
}

export async function setDefaultStation(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const id = Number(field(fd, 'id'));
  if (!Number.isInteger(id) || id < 1) return { ok: false, errors: ['ไม่พบสถานีนี้'] };
  return withRepo(async (repo) => {
    await repo.setDefaultStation(id);
    await audit('set-default-station', 'id=' + id);
    return { ok: true, message: 'ตั้งเป็นสถานีหลักแล้ว หน้า / และ /detail จะแสดงสถานีนี้' };
  });
}

/** ดึงข้อมูลจาก URL ที่กรอกจริง ๆ แล้วตรวจว่ารูปแบบเหมือน API ของ CMU (ไม่บันทึกอะไร) */
export async function testStationUrl(_prev: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const url = field(fd, 'sourceUrl').trim();
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return { ok: false, errors: ['URL ไม่ถูกต้อง'] };
  }
  if (u.protocol !== 'https:') return { ok: false, errors: ['URL ต้องขึ้นต้นด้วย https://'] };
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8000);
  try {
    const res = await fetch(u, { signal: ctrl.signal, cache: 'no-store', redirect: 'error' });
    if (!res.ok) return { ok: false, errors: ['ต้นทางตอบ HTTP ' + res.status] };
    const text = await res.text();
    if (text.length > 2_000_000) return { ok: false, errors: ['ข้อมูลใหญ่ผิดปกติ'] };
    const json: unknown = JSON.parse(text);
    if (!isValidPayload(json)) return { ok: false, errors: ['รูปแบบข้อมูลไม่เหมือน API ของ CMU (ต้องมี status: "success" และ data.aqi)'] };
    const d = json.data;
    return { ok: true, message: 'ใช้ได้: AQI ' + d.aqi + ', อุณหภูมิ ' + d.temp + ', เวลา ' + d.timestamp };
  } catch (e) {
    const msg = e instanceof Error && e.name === 'AbortError' ? 'ต้นทางไม่ตอบภายใน 8 วินาที' : 'ดึงข้อมูลไม่ได้หรือไม่ใช่ JSON';
    return { ok: false, errors: [msg] };
  } finally {
    clearTimeout(timer);
  }
}
