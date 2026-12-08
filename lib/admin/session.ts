// การล็อกอินหลังบ้าน: รหัสผ่านเดียวจาก ADMIN_PASSWORD และ cookie ที่เซ็นด้วย HMAC (SESSION_SECRET)
// ไม่ตั้ง ADMIN_PASSWORD = ปิดหลังบ้านทั้งหมด
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

export const SESSION_COOKIE = 'scmc_admin';
export const SESSION_TTL_MS = 8 * 60 * 60 * 1000;

const g = globalThis as unknown as { __adminSecret?: string; __loginAttempts?: Map<string, { count: number; resetAt: number }> };

export function adminEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return !!env.ADMIN_PASSWORD;
}

// ไม่ตั้ง SESSION_SECRET: สุ่มใหม่ทุกครั้งที่ process เริ่ม (ใช้ได้ แต่ทุกคนต้องล็อกอินใหม่หลัง restart)
function secret(env: NodeJS.ProcessEnv = process.env): string {
  if (env.SESSION_SECRET) return env.SESSION_SECRET;
  if (!g.__adminSecret) {
    g.__adminSecret = randomBytes(32).toString('hex');
    console.warn('[admin] ไม่ได้ตั้ง SESSION_SECRET ใช้ค่าสุ่มชั่วคราว (ต้องล็อกอินใหม่หลัง restart)');
  }
  return g.__adminSecret;
}

function hmac(key: string, data: string): Buffer {
  return createHmac('sha256', key).update(data).digest();
}

/** เทียบรหัสผ่านแบบใช้เวลาเท่ากันเสมอ (เทียบ HMAC ที่ยาวเท่ากัน ไม่รั่วความยาวรหัส) */
export function checkPassword(input: string, env: NodeJS.ProcessEnv = process.env): boolean {
  const expected = env.ADMIN_PASSWORD;
  if (!expected) return false;
  return timingSafeEqual(hmac('pw', input), hmac('pw', expected));
}

const b64 = (b: Buffer | string) => Buffer.from(b).toString('base64url');

export function createSessionToken(now = Date.now(), env: NodeJS.ProcessEnv = process.env): string {
  const body = b64(JSON.stringify({ exp: now + SESSION_TTL_MS }));
  return body + '.' + b64(hmac(secret(env), body));
}

export function verifySessionToken(token: string | undefined, now = Date.now(), env: NodeJS.ProcessEnv = process.env): boolean {
  if (!token || !adminEnabled(env)) return false;
  const [body, sig] = token.split('.');
  if (!body || !sig) return false;
  const expected = hmac(secret(env), body);
  const got = Buffer.from(sig, 'base64url');
  if (got.length !== expected.length || !timingSafeEqual(got, expected)) return false;
  try {
    const { exp } = JSON.parse(Buffer.from(body, 'base64url').toString()) as { exp?: unknown };
    return typeof exp === 'number' && exp > now;
  } catch {
    return false;
  }
}

const MAX_ATTEMPTS = 5;
const WINDOW_MS = 60 * 1000;

/** จำกัดการลองรหัสผิด: ไม่เกิน 5 ครั้งต่อนาทีต่อ IP (คืน true = ยังลองได้) */
export function allowLoginAttempt(ip: string, now = Date.now()): boolean {
  if (!g.__loginAttempts) g.__loginAttempts = new Map();
  const m = g.__loginAttempts;
  // ล้างรายการที่หมดเวลาแล้ว ไม่ให้ Map โตไม่จำกัด
  if (m.size > 1000) for (const [k, v] of m) if (v.resetAt <= now) m.delete(k);
  const cur = m.get(ip);
  if (!cur || cur.resetAt <= now) {
    m.set(ip, { count: 1, resetAt: now + WINDOW_MS });
    return true;
  }
  cur.count++;
  return cur.count <= MAX_ATTEMPTS;
}

export function resetLoginAttempts(ip: string) {
  g.__loginAttempts?.delete(ip);
}

/** IP ของผู้ใช้ (หลัง reverse proxy ใช้ค่าแรกของ X-Forwarded-For) */
export function clientIp(headers: { get(name: string): string | null }): string {
  const xff = headers.get('x-forwarded-for');
  return (xff ? xff.split(',')[0] : headers.get('x-real-ip') || 'local').trim();
}
