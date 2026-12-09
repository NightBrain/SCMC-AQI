'use server';
// Server Actions ของหลังบ้าน: ทุก action (ยกเว้นล็อกอิน) ตรวจ session ก่อน และตรวจข้อมูลด้วย lib/config/schema
// Next ตรวจ Origin ของ Server Actions ให้แล้ว (กัน CSRF) และ cookie เป็น SameSite=Strict
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { isValidPayload } from '@/lib/air-server';
import { air4thaiFetch, isAir4Thai, lookupAir4ThaiCoords, normalizeUpstream } from '@/lib/air-sources';
import { resetAirServices, sourceKeys } from '@/lib/air-service';
import { adaptOpenAq, OPENAQ_API, openaqCoords, openaqErrorText, openaqSearchUrl, parseOpenAqSearch, parseSensors } from '@/lib/openaq';
import { isKeyProvider, KEY_PROVIDERS, validKey, type KeyProvider } from '@/lib/source-keys';
import type { FoundStation } from '@/lib/source-util';
import { isOpenAq, isWaqi, openaqLocationId, sourceUrlHasSecret } from '@/lib/station-source';
import { adaptWaqi, parseWaqiSearch, waqiCoords, waqiErrorText, withToken } from '@/lib/waqi';
import { getCurrentUser, requireAdmin } from '@/lib/admin/auth';
import { burnPasswordCheck, hashPassword, passwordError, userStamp, verifyPassword } from '@/lib/admin/password';
import { cmuAllowedDomain } from '@/lib/admin/cmu-oauth';
import { cmuEmailError } from '@/lib/admin/user-rules';
import { ensureFirstUserOnce } from '@/lib/admin/seed';
import { getUserRepo, userInputErrors, type UserRepo } from '@/lib/admin/users';
import {
  allowLoginAttempt,
  clientIp,
  createSessionToken,
  resetLoginAttempts,
  SESSION_COOKIE,
  sessionCookieSecure,
  SESSION_TTL_MS,
} from '@/lib/admin/session';
import { OFFICIAL_LEVELS, officialHealth } from '@/lib/config/defaults';
import { parseAdvice, parseHealth, parseLevels, parseStation, parseTopics, type StationInput } from '@/lib/config/schema';
import { getRepo, getSiteConfig, invalidateConfig, type ConfigRepo } from '@/lib/config/store';
import { MAX_LEVELS, MAX_TOPICS, type Advice, type AdviceTopic, type LevelConfig, type LevelHealth } from '@/lib/config/types';
import { realign } from '@/lib/config/realign';
import { RepoError } from '@/lib/db/repo';

export type ActionState = { ok?: boolean; message?: string; errors?: string[] };

async function audit(action: string, detail = '', who?: string) {
  const ip = clientIp(await headers());
  const user = who ?? (await getCurrentUser())?.username ?? '-';
  console.log('[admin] ' + new Date().toISOString() + ' ' + ip + ' ' + user + ' ' + action + (detail ? ' ' + detail : ''));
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
  const ip = clientIp(await headers());
  if (!allowLoginAttempt(ip)) return { ok: false, errors: ['ลองรหัสผิดหลายครั้งเกินไป รอ 1 นาทีแล้วลองใหม่'] };
  const username = field(fd, 'username').trim().toLowerCase();
  const password = field(fd, 'password');
  const failed = (): ActionState => {
    console.log('[admin] ' + new Date().toISOString() + ' ' + ip + ' ' + (username || '-') + ' login-failed');
    return { ok: false, errors: ['ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง'] };
  };
  await ensureFirstUserOnce();
  const repo = getUserRepo();
  let user: Awaited<ReturnType<UserRepo['findUser']>> = null;
  try {
    user = repo && username ? await repo.findUser(username) : null;
  } catch (e) {
    console.error('[admin] ล็อกอิน: อ่านผู้ใช้ไม่สำเร็จ:', e instanceof Error ? e.message : e);
    return { ok: false, errors: ['เชื่อมต่อฐานข้อมูลไม่ได้ ลองใหม่อีกครั้ง'] };
  }
  // ผู้ใช้ CMU ไม่มีรหัสผ่านในระบบนี้ ต้องกดปุ่ม "เข้าสู่ระบบด้วย CMU Account"
  if (!user || !user.passwordHash) {
    await burnPasswordCheck(password);
    return failed();
  }
  if (!(await verifyPassword(password, user.passwordHash))) return failed();
  if (!user.enabled) return { ok: false, errors: ['บัญชีนี้ถูกปิดใช้งาน ติดต่อผู้ดูแล'] };
  const session = { u: user.username, st: userStamp(user.passwordHash) };
  const userId = user.id;
  await repo!.touchLogin(user.id).catch(() => {});
  resetLoginAttempts(ip);
  (await cookies()).set(SESSION_COOKIE, createSessionToken(session), {
    httpOnly: true,
    secure: sessionCookieSecure(await headers()),
    sameSite: 'strict',
    path: '/admin',
    maxAge: SESSION_TTL_MS / 1000,
  });
  await audit('login', 'id=' + userId, session.u);
  redirect('/admin');
}

export async function logout(): Promise<void> {
  (await cookies()).delete({ name: SESSION_COOKIE, path: '/admin' });
  redirect('/admin/login');
}

// ---------- ระดับ AQI ----------

// ค่าปัจจุบันจาก DB (ไม่ใช้ cache) สำหรับจัดคำแนะนำให้ตรงกับระดับชุดใหม่
async function freshConfig() {
  invalidateConfig();
  return getSiteConfig();
}

// บันทึกระดับชุดใหม่ พร้อมจัดคำแนะนำค่ากลางและคำแนะนำเฉพาะสถานีให้ตรงกับระดับที่เพิ่ม/ลบ (จับคู่ด้วย id ของระดับ)
async function storeLevels(repo: ConfigRepo, levels: LevelConfig[], health: LevelHealth[]) {
  const cur = await freshConfig();
  const oldIds = cur.levels.map((l) => l.id);
  const newIds = levels.map((l) => l.id);
  const copy = (a: Advice): Advice => ({ ...a });
  const advice = realign(oldIds, newIds, cur.advice, copy);
  const stationAdvice = cur.stations
    .filter((s) => s.id && s.advice)
    .map((s) => ({ id: s.id, advice: realign(oldIds, newIds, s.advice as Advice[], copy) }));
  await repo.saveLevels(levels, health, advice, stationAdvice);
  return newIds.filter((id) => oldIds.indexOf(id) < 0).length;
}

function levelCount(fd: FormData): number {
  const n = Number(field(fd, 'count'));
  return Number.isInteger(n) && n > 0 && n <= MAX_LEVELS ? n : 0;
}

export async function saveLevels(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const count = levelCount(fd);
  const raw = Array.from({ length: count }, (_, i) => ({
    id: field(fd, 'id_' + i),
    face: field(fd, 'face_' + i),
    max: field(fd, 'max_' + i),
    color: field(fd, 'color_' + i),
    ink: field(fd, 'ink_' + i),
    onColor: field(fd, 'onColor_' + i),
    text: field(fd, 'text_' + i),
    label: field(fd, 'label_' + i),
  }));
  const parsed = parseLevels(raw);
  const health = parseHealth(
    Array.from({ length: count }, (_, i) => ({
      en: field(fd, 'en_' + i),
      all: field(fd, 'all_' + i),
      gen: field(fd, 'gen_' + i),
      risk: field(fd, 'risk_' + i),
    })),
    count,
  );
  if (!parsed.ok || !health.ok) {
    return { ok: false, errors: [...(parsed.ok ? [] : parsed.errors), ...(health.ok ? [] : health.errors)] };
  }
  return withRepo(async (repo) => {
    const added = await storeLevels(repo, parsed.value, health.value);
    await audit('save-levels', parsed.value.map((l) => l.max + ':' + l.color).join(','));
    return {
      ok: true,
      message:
        'บันทึกระดับ AQI แล้ว หน้าเว็บจะใช้ค่าใหม่ภายในไม่กี่นาที' +
        (added ? ' — ระดับใหม่ ' + added + ' ระดับใช้คำแนะนำ (แถบใต้การ์ด AQI) ของระดับก่อนหน้าไปก่อน แก้ได้ที่เมนูคำแนะนำ' : ''),
    };
  });
}

export async function resetLevels(): Promise<ActionState> {
  return withRepo(async (repo) => {
    await storeLevels(repo, OFFICIAL_LEVELS, officialHealth());
    await audit('reset-levels');
    return { ok: true, message: 'คืนค่าเกณฑ์ทางการ คพ. แล้ว' };
  });
}

// ---------- คำแนะนำ ----------

// หัวข้อคำแนะนำจากฟอร์มค่ากลาง (tcount + tid_j / ttitle_j / ticon_j)
function readTopics(fd: FormData) {
  const n = Math.min(Math.max(Math.floor(Number(field(fd, 'tcount'))) || 0, 0), MAX_TOPICS + 1);
  return parseTopics(Array.from({ length: n }, (_, j) => ({ id: field(fd, 'tid_' + j), title: field(fd, 'ttitle_' + j), icon: field(fd, 'ticon_' + j) })));
}

// จำนวนแถวในฟอร์มต้องเท่าจำนวนระดับตอนนี้ (กันกรณีมีคนเพิ่ม/ลบระดับระหว่างที่เปิดฟอร์มค้างไว้)
// ช่องคำแนะนำชื่อ a_<ระดับ>_<รหัสหัวข้อ>
async function readAdvice(fd: FormData, topics?: AdviceTopic[]): Promise<{ ok: true; value: Advice[] } | { ok: false; errors: string[] }> {
  const count = levelCount(fd);
  const cfg = await getSiteConfig();
  if (count !== cfg.levels.length) {
    return { ok: false, errors: ['จำนวนระดับ AQI ถูกเปลี่ยนไปแล้ว กรุณาโหลดหน้านี้ใหม่ก่อนบันทึก'] };
  }
  const tp = topics ?? cfg.topics;
  const rows = Array.from({ length: count }, (_, i) => {
    const row: Advice = {};
    for (const t of tp) row[t.id] = field(fd, 'a_' + i + '_' + t.id);
    return row;
  });
  return parseAdvice(rows, count, tp);
}

export async function saveAdvice(_prev: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const topics = readTopics(fd);
  if (!topics.ok) return { ok: false, errors: topics.errors };
  const parsed = await readAdvice(fd, topics.value);
  if (!parsed.ok) return { ok: false, errors: parsed.errors };
  return withRepo(async (repo) => {
    await repo.saveAdvice(parsed.value, topics.value);
    await audit('save-advice', topics.value.map((t) => t.id + ':' + t.icon).join(','));
    return { ok: true, message: 'บันทึกหัวข้อและคำแนะนำค่ากลางแล้ว' };
  });
}

export async function saveStationAdvice(_prev: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const id = Number(field(fd, 'stationId'));
  if (!Number.isInteger(id) || id < 1) return { ok: false, errors: ['ไม่พบสถานีนี้'] };
  if (field(fd, 'useDefault') === 'on') {
    return withRepo(async (repo) => {
      await repo.setStationAdvice(id, null);
      await audit('station-advice-default', 'id=' + id);
      return { ok: true, message: 'สถานีนี้ใช้คำแนะนำค่ากลางแล้ว' };
    });
  }
  const parsed = await readAdvice(fd);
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
    lat: field(fd, 'lat'),
    lng: field(fd, 'lng'),
  });
}

// สถานี air4thai ที่ไม่ได้กรอกพิกัด: ดึงจากรายชื่อสถานีของ air4thai ให้ (ล้มเหลว = บันทึกต่อโดยไม่มีพิกัด)
async function withCoords(v: StationInput): Promise<StationInput> {
  if (v.lat !== null && v.lng !== null) return v;
  const c = isWaqi(v.sourceUrl) || isOpenAq(v.sourceUrl) ? await lookupKeyedCoords(v.sourceUrl) : await lookupAir4ThaiCoords(v.sourceUrl);
  return c ? { ...v, lat: c.lat, lng: c.lng } : v;
}

/** ลบสถานี (ลบสถานีหลักไม่ได้) คำแนะนำเฉพาะสถานีลบตามไปด้วย */
export async function deleteStation(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const id = Number(field(fd, 'id'));
  if (!Number.isInteger(id) || id < 1) return { ok: false, errors: ['ไม่พบสถานีนี้'] };
  return withRepo(async (repo) => {
    await repo.deleteStation(id);
    resetAirServices();
    await audit('delete-station', 'id=' + id);
    return { ok: true, message: 'ลบสถานีแล้ว' };
  });
}

// พิกัดของสถานี WAQI / OpenAQ (ต้องตั้ง key แล้ว ล้มเหลว = null แล้วบันทึกต่อโดยไม่มีพิกัด)
async function lookupKeyedCoords(sourceUrl: string): Promise<{ lat: number; lng: number } | null> {
  try {
    if (isWaqi(sourceUrl)) {
      const token = await sourceKeys.waqi.get();
      const r = token ? await keyedGet(withToken(sourceUrl, token)) : null;
      return r?.ok ? waqiCoords(r.json) : null;
    }
    const key = await sourceKeys.openaq.get();
    const id = openaqLocationId(sourceUrl);
    const r = key && id ? await keyedGet(`${OPENAQ_API}/v3/locations/${id}`, { 'X-API-Key': key }) : null;
    return r?.ok ? openaqCoords(r.json) : null;
  } catch {
    return null;
  }
}

// GET ไปยัง WAQI/OpenAQ (ห้ามตามการเปลี่ยนเส้นทาง: ไม่ให้ key/token ตามไปยังโฮสต์อื่น) คืนสถานะ + JSON (ไม่ใช่ JSON = json เป็น null)
async function keyedGet(url: string, headers?: Record<string, string>, ms = 8000): Promise<{ ok: boolean; status: number; json: unknown } | null> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    const res = await fetch(url, { signal: ctrl.signal, cache: 'no-store', redirect: 'error', headers: { Accept: 'application/json', ...headers } });
    const text = await res.text();
    if (text.length > 2_000_000) return null;
    let json: unknown = null;
    try {
      json = JSON.parse(text);
    } catch {
      /* ไม่ใช่ JSON */
    }
    return { ok: res.ok, status: res.status, json };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function createStation(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const parsed = readStation(fd);
  if (!parsed.ok) return { ok: false, errors: parsed.errors };
  let id = 0;
  const out = await withRepo(async (repo) => {
    id = await repo.createStation(await withCoords(parsed.value));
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
    await repo.updateStation(id, await withCoords(parsed.value));
    await audit('update-station', 'id=' + id + ' ' + parsed.value.slug + ' enabled=' + parsed.value.enabled);
    return { ok: true, message: 'บันทึกข้อมูลสถานีแล้ว' };
  });
}

/** สวิตช์เปิด/ปิดสถานีในตาราง (ปิด = หน้า /s/<slug> ของสถานีนั้นใช้ไม่ได้ และไม่อยู่ในรายการเลือก/แผนที่) สถานีหลักปิดไม่ได้ */
export async function setStationEnabled(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const id = Number(field(fd, 'id'));
  const v = field(fd, 'enabled');
  if (!Number.isInteger(id) || id < 1 || (v !== 'true' && v !== 'false')) return { ok: false, errors: ['ข้อมูลไม่ถูกต้อง'] };
  const enabled = v === 'true';
  return withRepo(async (repo) => {
    await repo.setStationEnabled(id, enabled);
    await audit('set-station-enabled', 'id=' + id + ' enabled=' + enabled);
    return { ok: true, message: enabled ? 'เปิดสถานีแล้ว' : 'ปิดสถานีแล้ว' };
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

const NO_KEY = (p: KeyProvider) => ({ ok: false, errors: ['ยังไม่ได้ตั้ง ' + KEY_PROVIDERS[p].what + ' ของ ' + KEY_PROVIDERS[p].label + ' (ปุ่ม "' + KEY_PROVIDERS[p].label + ' key" หน้ารายการสถานี)'] }) as ActionState;

function okMessage(d: Record<string, unknown>, note = ''): ActionState {
  const temp = d.temp !== '-' ? ', อุณหภูมิ ' + d.temp : '';
  return { ok: true, message: 'ใช้ได้: AQI ' + d.aqi + ', PM2.5 ' + d.pm25 + note + temp + ', เวลา ' + d.timestamp };
}

// ทดสอบสถานี WAQI ด้วย token ที่ตั้งไว้ (ไม่ส่ง token กลับไปให้เบราว์เซอร์)
async function testWaqi(u: URL): Promise<ActionState> {
  if (sourceUrlHasSecret(u.toString())) return { ok: false, errors: ['URL ของ WAQI ห้ามมี token ติดมา'] };
  const token = await sourceKeys.waqi.get();
  if (!token) return NO_KEY('waqi');
  const r = await keyedGet(withToken(u.toString(), token));
  if (!r) return { ok: false, errors: ['ต้นทางไม่ตอบหรือตอบผิดปกติ'] };
  const fail = waqiErrorText(r.json);
  if (fail) return { ok: false, errors: [fail] };
  if (!r.ok) return { ok: false, errors: ['WAQI ตอบ HTTP ' + r.status] };
  const p = adaptWaqi(r.json);
  if (!p) return { ok: false, errors: ['สถานีนี้ไม่มีค่า PM2.5 ที่ใช้ได้ หรือข้อมูลเก่ากว่า 6 ชั่วโมง (สถานีหยุดส่งข้อมูล) ลองสถานีอื่น'] };
  return okMessage(p.data, ' (ประมาณจากค่า AQI ที่ WAQI ส่งมา)');
}

// ทดสอบสถานี OpenAQ ด้วย key ที่ตั้งไว้
async function testOpenAq(u: URL): Promise<ActionState> {
  if (sourceUrlHasSecret(u.toString())) return { ok: false, errors: ['URL ของ OpenAQ ห้ามมี key ติดมา'] };
  const key = await sourceKeys.openaq.get();
  if (!key) return NO_KEY('openaq');
  const id = openaqLocationId(u.toString());
  if (!id) return { ok: false, errors: ['URL ของ OpenAQ ต้องเป็นแบบ https://api.openaq.org/v3/locations/<รหัสสถานี>/latest'] };
  const h = { 'X-API-Key': key };
  const [latest, loc] = await Promise.all([keyedGet(`${OPENAQ_API}/v3/locations/${id}/latest?limit=100`, h), keyedGet(`${OPENAQ_API}/v3/locations/${id}`, h)]);
  if (!latest || !loc) return { ok: false, errors: ['ต้นทางไม่ตอบหรือตอบผิดปกติ'] };
  const fail = openaqErrorText(latest.status) ?? openaqErrorText(loc.status);
  if (fail) return { ok: false, errors: [fail] };
  const sensors = parseSensors(loc.json);
  const p = sensors ? adaptOpenAq(latest.json, sensors) : null;
  if (!p) return { ok: false, errors: ['สถานีนี้ไม่มีค่า PM2.5 (หน่วย µg/m³) ที่ใช้ได้ หรือข้อมูลเก่ากว่า 6 ชั่วโมง ลองสถานีอื่น'] };
  return okMessage(p.data);
}

/** ดึงข้อมูลจาก URL ที่กรอกจริง ๆ แล้วตรวจว่ารูปแบบเหมือน API ของ CMU (ไม่บันทึกอะไร) */
export async function testStationUrl(_prev: ActionState, fd: FormData): Promise<ActionState> {
  await requireAdmin();
  const url = field(fd, 'sourceUrl').trim();
  if (!url) return { ok: false, errors: ['กรอกข้อมูลแหล่งข้อมูลให้ครบก่อนทดสอบ (URL / รหัสสถานี / เมือง จังหวัด ประเทศ)'] };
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
    if (isWaqi(u.toString())) return await testWaqi(u);
    if (isOpenAq(u.toString())) return await testOpenAq(u);
    // air4thai: ใช้ตัวดึง/ตัวแปลงเดียวกับที่หน้าเว็บใช้จริง (ไม่งั้นทดสอบผ่านแต่หน้าเว็บดึงไม่ได้ หรือกลับกัน)
    const air4thai = isAir4Thai(u.toString());
    const res = air4thai
      ? await air4thaiFetch(u, { signal: ctrl.signal })
      : await fetch(u, { signal: ctrl.signal, cache: 'no-store', redirect: 'error' });
    if (!res.ok) return { ok: false, errors: ['ต้นทางตอบ HTTP ' + res.status] };
    const text = await res.text();
    if (text.length > 2_000_000) return { ok: false, errors: ['ข้อมูลใหญ่ผิดปกติ'] };
    const json = normalizeUpstream(u.toString(), JSON.parse(text));
    if (!isValidPayload(json)) {
      return {
        ok: false,
        errors: [
          air4thai
            ? 'รูปแบบข้อมูลไม่ตรงกับ air4thai: ใช้ URL แบบ https://air4thai.com/forweb/getStationData.php?stationID=<รหัสสถานี>'
            : 'รูปแบบข้อมูลไม่เหมือน API ของ CMU (ต้องมี status: "success" และ data.aqi)',
        ],
      };
    }
    const d = json.data;
    const pm = d.pm25 !== undefined && d.pm25 !== '-' ? ', PM2.5 ' + d.pm25 : '';
    const temp = d.temp !== '-' ? ', อุณหภูมิ ' + d.temp : '';
    return { ok: true, message: 'ใช้ได้: AQI ' + d.aqi + pm + temp + ', เวลา ' + d.timestamp };
  } catch (e) {
    const msg = e instanceof Error && e.name === 'AbortError' ? 'ต้นทางไม่ตอบภายใน 8 วินาที' : 'ดึงข้อมูลไม่ได้หรือไม่ใช่ JSON';
    return { ok: false, errors: [msg] };
  } finally {
    clearTimeout(timer);
  }
}

// ---------- API key / token ของแหล่งข้อมูล (WAQI, OpenAQ) ----------

function providerOf(fd: FormData): KeyProvider | null {
  const p = field(fd, 'provider');
  return isKeyProvider(p) ? p : null;
}

/** บันทึก key/token ของแหล่งข้อมูล (เก็บในฐานข้อมูล ไม่ส่งกลับไปแสดงเต็ม) */
export async function saveSourceKey(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const provider = providerOf(fd);
  if (!provider) return { ok: false, errors: ['ไม่รู้จักแหล่งข้อมูลนี้'] };
  const key = field(fd, 'apiKey').trim();
  const what = KEY_PROVIDERS[provider].what;
  if (!validKey(key)) return { ok: false, errors: [what + ' ไม่ถูกต้อง (ใช้ตัวอักษร ตัวเลข - _ ยาว 8–128 ตัว ไม่มีช่องว่าง)'] };
  return withRepo(async () => {
    await sourceKeys[provider].set(key);
    resetAirServices();
    await audit('set-' + provider + '-key');
    return { ok: true, message: 'บันทึก ' + what + ' แล้ว' };
  });
}

export async function clearSourceKey(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const provider = providerOf(fd);
  if (!provider) return { ok: false, errors: ['ไม่รู้จักแหล่งข้อมูลนี้'] };
  return withRepo(async () => {
    await sourceKeys[provider].clear();
    resetAirServices();
    await audit('clear-' + provider + '-key');
    return { ok: true, message: 'ลบ ' + KEY_PROVIDERS[provider].what + ' แล้ว (ถ้าตั้ง ' + KEY_PROVIDERS[provider].env + ' ใน environment ไว้ ระบบจะใช้ค่านั้นแทน)' };
  });
}

export type SearchResult = { ok: boolean; items: FoundStation[]; error?: string };

/** ค้นสถานีให้เลือกในฟอร์ม: WAQI ค้นด้วยคำ (ชื่อเมือง/สถานี) / OpenAQ ค้นรอบพิกัด (รัศมีสูงสุด 25 กม.) ใช้ key ที่ตั้งไว้ */
export async function searchStations(kind: string, q: string, lat?: string, lng?: string): Promise<SearchResult> {
  await requireAdmin();
  if (kind === 'waqi') {
    const keyword = q.trim().slice(0, 60);
    if (keyword.length < 2) return { ok: false, items: [], error: 'พิมพ์ชื่อเมืองหรือสถานีอย่างน้อย 2 ตัวอักษร' };
    const token = await sourceKeys.waqi.get();
    if (!token) return { ok: false, items: [], error: NO_KEY('waqi').errors![0] };
    const r = await keyedGet(withToken('https://api.waqi.info/search/?keyword=' + encodeURIComponent(keyword), token));
    if (!r) return { ok: false, items: [], error: 'ต้นทางไม่ตอบ ลองใหม่อีกครั้ง' };
    const fail = waqiErrorText(r.json);
    const items = parseWaqiSearch(r.json);
    if (fail || !items) return { ok: false, items: [], error: fail ?? 'รูปแบบผลค้นหาของ WAQI ไม่ตรงที่คาดไว้' };
    return { ok: true, items: items.slice(0, 40) };
  }
  if (kind === 'openaq') {
    const la = Number(lat);
    const ln = Number(lng);
    if (!lat?.trim() || !lng?.trim() || !Number.isFinite(la) || !Number.isFinite(ln) || Math.abs(la) > 90 || Math.abs(ln) > 180) {
      return { ok: false, items: [], error: 'กรอกละติจูดและลองจิจูดของจุดที่จะค้นหาก่อน (ช่องล่างของฟอร์ม) ระบบค้นสถานีในรัศมี 25 กม.' };
    }
    const key = await sourceKeys.openaq.get();
    if (!key) return { ok: false, items: [], error: NO_KEY('openaq').errors![0] };
    const r = await keyedGet(openaqSearchUrl(la, ln), { 'X-API-Key': key });
    if (!r) return { ok: false, items: [], error: 'ต้นทางไม่ตอบ ลองใหม่อีกครั้ง' };
    const fail = openaqErrorText(r.status);
    const items = fail ? null : parseOpenAqSearch(r.json, { lat: la, lng: ln });
    if (fail || !items) return { ok: false, items: [], error: fail ?? 'รูปแบบผลค้นหาของ OpenAQ ไม่ตรงที่คาดไว้' };
    return { ok: true, items: items.slice(0, 40) };
  }
  return { ok: false, items: [], error: 'ไม่รู้จักแหล่งข้อมูลนี้' };
}

// ---------- ผู้ใช้ ----------

// รัน action ของผู้ใช้: ต้องมี DB
async function withUsers(fn: (repo: UserRepo, me: Awaited<ReturnType<typeof requireAdmin>>) => Promise<ActionState>): Promise<ActionState> {
  const me = await requireAdmin();
  const repo = getUserRepo();
  if (!repo) return { ok: false, errors: ['ยังไม่ได้ตั้งค่าฐานข้อมูล (DATABASE_URL) จึงจัดการผู้ใช้ไม่ได้'] };
  try {
    const out = await fn(repo, me);
    revalidatePath('/admin/users');
    return out;
  } catch (e) {
    if (e instanceof RepoError) return { ok: false, errors: [e.message] };
    console.error('[admin] จัดการผู้ใช้ไม่สำเร็จ:', e);
    return { ok: false, errors: ['บันทึกไม่สำเร็จ: เชื่อมต่อฐานข้อมูลไม่ได้หรือเกิดข้อผิดพลาด'] };
  }
}

function userId(fd: FormData): number | null {
  const id = Number(field(fd, 'id'));
  return Number.isInteger(id) && id > 0 ? id : null;
}

export async function createUser(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const username = field(fd, 'username').trim().toLowerCase();
  const name = field(fd, 'name').trim();
  const password = field(fd, 'password');
  const errors = userInputErrors({ username, name });
  const pwErr = passwordError(password, field(fd, 'confirm'));
  if (pwErr) errors.push(pwErr);
  if (errors.length) {
    await requireAdmin();
    return { ok: false, errors };
  }
  return withUsers(async (repo) => {
    const id = await repo.createUser({ username, name, auth: 'local', passwordHash: await hashPassword(password) });
    await audit('create-user', username + ' id=' + id);
    return { ok: true, message: 'เพิ่มผู้ใช้ ' + username + ' แล้ว' };
  });
}

export async function createCmuUser(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const email = field(fd, 'email').trim().toLowerCase();
  const emailErr = cmuEmailError(email, cmuAllowedDomain());
  if (emailErr) {
    await requireAdmin();
    return { ok: false, errors: [emailErr] };
  }
  // ชื่อและรูปดึงจากบัญชี มช. ตอนผู้ใช้เข้าสู่ระบบครั้งแรก
  return withUsers(async (repo) => {
    const id = await repo.createUser({ username: email, name: '', auth: 'cmu', passwordHash: null });
    await audit('create-user-cmu', email + ' id=' + id);
    return { ok: true, message: 'เพิ่ม ' + email + ' แล้ว เข้าสู่ระบบด้วยปุ่ม CMU Account' };
  });
}

export async function updateUser(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const id = userId(fd);
  const name = field(fd, 'name').trim();
  const enabled = field(fd, 'enabled') === 'on';
  return withUsers(async (repo, me) => {
    if (!id) return { ok: false, errors: ['ไม่พบผู้ใช้นี้'] };
    const target = (await repo.listUsers()).find((u) => u.id === id);
    if (!target) return { ok: false, errors: ['ไม่พบผู้ใช้นี้'] };
    // ผู้ใช้ CMU: ชื่อมาจากบัญชี มช. (อัปเดตทุกครั้งที่เข้าสู่ระบบ) แก้ได้เฉพาะสถานะ
    const nextName = target.auth === 'cmu' ? target.name : name;
    if (target.auth !== 'cmu') {
      const errors = userInputErrors({ name });
      if (errors.length) return { ok: false, errors };
    }
    if (me.id === id && !enabled) return { ok: false, errors: ['ปิดใช้งานบัญชีของตัวเองไม่ได้'] };
    await repo.updateUser(id, { name: nextName, enabled });
    await audit('update-user', 'id=' + id + ' enabled=' + enabled);
    return { ok: true, message: 'บันทึกข้อมูลผู้ใช้แล้ว' };
  });
}

export async function resetUserPassword(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const id = userId(fd);
  const password = field(fd, 'password');
  return withUsers(async (repo, me) => {
    if (!id) return { ok: false, errors: ['ไม่พบผู้ใช้นี้'] };
    const err = passwordError(password, field(fd, 'confirm'));
    if (err) return { ok: false, errors: [err] };
    const target = (await repo.listUsers()).find((u) => u.id === id);
    if (!target) return { ok: false, errors: ['ไม่พบผู้ใช้นี้'] };
    if (target.auth === 'cmu') return { ok: false, errors: ['ผู้ใช้ CMU Account เปลี่ยนรหัสผ่านที่ระบบของมหาวิทยาลัย'] };
    await repo.setPassword(id, await hashPassword(password));
    await audit('reset-password', 'id=' + id);
    // เปลี่ยนรหัสของตัวเอง: session เดิมใช้ไม่ได้แล้ว ออกให้ใหม่
    if (me.id === id) {
      const u = await repo.findUser(me.username);
      if (u) {
        (await cookies()).set(SESSION_COOKIE, createSessionToken({ u: u.username, st: userStamp(u.passwordHash) }), {
          httpOnly: true,
          secure: sessionCookieSecure(await headers()),
          sameSite: 'strict',
          path: '/admin',
          maxAge: SESSION_TTL_MS / 1000,
        });
      }
    }
    return { ok: true, message: 'ตั้งรหัสผ่านใหม่แล้ว ผู้ใช้นี้ต้องเข้าสู่ระบบใหม่ด้วยรหัสใหม่' };
  });
}

export async function deleteUser(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const id = userId(fd);
  return withUsers(async (repo, me) => {
    if (!id) return { ok: false, errors: ['ไม่พบผู้ใช้นี้'] };
    if (me.id === id) return { ok: false, errors: ['ลบบัญชีของตัวเองไม่ได้'] };
    await repo.deleteUser(id);
    await audit('delete-user', 'id=' + id);
    return { ok: true, message: 'ลบผู้ใช้แล้ว' };
  });
}
