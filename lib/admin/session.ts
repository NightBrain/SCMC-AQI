// การล็อกอินหลังบ้าน: cookie ที่เซ็นด้วย HMAC (SESSION_SECRET) เก็บชื่อผู้ใช้ + ตราประจำรหัสผ่าน (st) + เวลาหมดอายุ
// ผู้ใช้ทุกคนอยู่ในตาราง admin_users (ผู้ใช้แรกถูก seed ให้ ดู seed.ts)
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

export const SESSION_COOKIE = 'scmc_admin';
export const SESSION_TTL_MS = 8 * 60 * 60 * 1000;

const g = globalThis as unknown as { __adminSecret?: string; __loginAttempts?: Map<string, { count: number; resetAt: number }> };

// ไม่ตั้ง SESSION_SECRET: สุ่มใหม่ทุกครั้งที่ process เริ่ม (ใช้ได้ แต่ทุกคนต้องล็อกอินใหม่หลัง restart)
function secret(env: NodeJS.ProcessEnv = process.env): string {
  if (env.SESSION_SECRET) return env.SESSION_SECRET;
  if (!g.__adminSecret) {
    g.__adminSecret = randomBytes(32).toString('hex');
    console.warn('[admin] ไม่ได้ตั้ง SESSION_SECRET ใช้ค่าสุ่มชั่วคราว (ต้องล็อกอินใหม่หลัง restart)');
  }
  return g.__adminSecret;
}

/**
 * ใส่ Secure ให้ cookie ล็อกอินเฉพาะเมื่อเข้าเว็บผ่าน https จริง (ดูจาก X-Forwarded-Proto ของ reverse proxy)
 * เบราว์เซอร์ทิ้ง cookie ที่เป็น Secure ถ้าเปิดเว็บผ่าน http: ถ้าตั้ง Secure ตลอด การเข้าผ่าน http://ไอพี:พอร์ต
 * จะล็อกอินผ่านแต่หน้าถัดไปถูกเด้งกลับหน้าล็อกอินทุกครั้ง เข้าผ่าน http ไม่มี proxy = ไม่ Secure (เหมาะกับเครือข่ายภายในเท่านั้น)
 */
export function sessionCookieSecure(headers: { get(name: string): string | null }, env: NodeJS.ProcessEnv = process.env): boolean {
  if (env.NODE_ENV !== 'production') return false;
  return (headers.get('x-forwarded-proto') || '').split(',')[0].trim().toLowerCase() === 'https';
}

function hmac(key: string, data: string): Buffer {
  return createHmac('sha256', key).update(data).digest();
}

const b64 = (b: Buffer | string) => Buffer.from(b).toString('base64url');

/** ข้อมูลใน session: u = ชื่อผู้ใช้, st = ตราประจำรหัสผ่าน (เฉพาะผู้ใช้ใน DB) */
export type SessionData = { u: string; st?: string };

export function createSessionToken(data: SessionData, now = Date.now(), env: NodeJS.ProcessEnv = process.env): string {
  const body = b64(JSON.stringify({ u: data.u, st: data.st, exp: now + SESSION_TTL_MS }));
  return body + '.' + b64(hmac(secret(env), body));
}

/** คืนข้อมูลใน session ถ้าลายเซ็นถูกและยังไม่หมดอายุ (ยังไม่ได้ตรวจว่าผู้ใช้ยังอยู่/เปิดอยู่ — ดู auth.ts) */
export function verifySessionToken(token: string | undefined, now = Date.now(), env: NodeJS.ProcessEnv = process.env): SessionData | null {
  if (!token) return null;
  const [body, sig] = token.split('.');
  if (!body || !sig) return null;
  const expected = hmac(secret(env), body);
  const got = Buffer.from(sig, 'base64url');
  if (got.length !== expected.length || !timingSafeEqual(got, expected)) return null;
  try {
    const { exp, u, st } = JSON.parse(Buffer.from(body, 'base64url').toString()) as { exp?: unknown; u?: unknown; st?: unknown };
    if (typeof exp !== 'number' || exp <= now || typeof u !== 'string' || !u) return null;
    return { u, st: typeof st === 'string' ? st : undefined };
  } catch {
    return null;
  }
}

/** เซ็นค่าสั้น ๆ (เช่น state ของ CMU OAuth ใน cookie) ด้วยกุญแจเดียวกับ session */
export function signValue(value: string, env: NodeJS.ProcessEnv = process.env): string {
  const body = b64(value);
  return body + '.' + b64(hmac(secret(env), 'v:' + body));
}

export function verifySignedValue(signed: string | undefined, env: NodeJS.ProcessEnv = process.env): string | null {
  if (!signed) return null;
  const [body, sig] = signed.split('.');
  if (!body || !sig) return null;
  const expected = hmac(secret(env), 'v:' + body);
  const got = Buffer.from(sig, 'base64url');
  if (got.length !== expected.length || !timingSafeEqual(got, expected)) return null;
  return Buffer.from(body, 'base64url').toString();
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
