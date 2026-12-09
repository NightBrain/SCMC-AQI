// เก็บรหัสผ่านผู้ใช้หลังบ้านแบบ hash (scrypt + salt สุ่ม) ไม่เก็บรหัสจริง
// รูปแบบ: scrypt$N$r$p$<salt base64url>$<hash base64url>
import { createHash, randomBytes, scrypt as scryptCb, timingSafeEqual, type ScryptOptions } from 'node:crypto';
import { MAX_PASSWORD, MIN_PASSWORD } from './user-rules';

const N = 16384;
const R = 8;
const P = 1;
const KEYLEN = 32;

export { MIN_PASSWORD, MAX_PASSWORD };

function scrypt(pw: string, salt: Buffer, keylen: number, opts: ScryptOptions): Promise<Buffer> {
  return new Promise((resolve, reject) => scryptCb(pw, salt, keylen, opts, (e, key) => (e ? reject(e) : resolve(key))));
}

export async function hashPassword(pw: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await scrypt(pw, salt, KEYLEN, { N, r: R, p: P });
  return ['scrypt', N, R, P, salt.toString('base64url'), key.toString('base64url')].join('$');
}

export async function verifyPassword(pw: string, stored: string): Promise<boolean> {
  const parts = stored.split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
  const [, n, r, p, saltB64, keyB64] = parts;
  const expected = Buffer.from(keyB64, 'base64url');
  try {
    const key = await scrypt(pw, Buffer.from(saltB64, 'base64url'), expected.length, { N: Number(n), r: Number(r), p: Number(p) });
    return key.length === expected.length && timingSafeEqual(key, expected);
  } catch {
    return false;
  }
}

// hash ทิ้งไว้ใช้ตอนไม่พบชื่อผู้ใช้ ให้เวลาตอบเท่ากับกรณีรหัสผิด (ไม่บอกใบ้ว่าชื่อนี้มีอยู่หรือไม่)
let dummy: Promise<string> | null = null;
export async function burnPasswordCheck(pw: string): Promise<void> {
  if (!dummy) dummy = hashPassword('dummy-password-for-timing');
  await verifyPassword(pw, await dummy);
}

/** ตราประจำรหัสผ่านปัจจุบัน ใส่ใน session: เปลี่ยนรหัส = session เดิมใช้ไม่ได้ทันที */
export function passwordStamp(hash: string): string {
  return createHash('sha256').update(hash).digest('base64url').slice(0, 12);
}

/** ตราใน session ของผู้ใช้: ผู้ใช้รหัสผ่าน = ตราประจำรหัส, ผู้ใช้ CMU (ไม่มีรหัส) = 'cmu' */
export function userStamp(hash: string | null): string {
  return hash ? passwordStamp(hash) : 'cmu';
}

/** ตรวจความยาวรหัสผ่านใหม่ (คืนข้อความผิดพลาด หรือ null) */
export function passwordError(pw: string, confirm?: string): string | null {
  if (pw.length < MIN_PASSWORD) return 'รหัสผ่านต้องยาวอย่างน้อย ' + MIN_PASSWORD + ' ตัวอักษร';
  if (pw.length > MAX_PASSWORD) return 'รหัสผ่านยาวเกิน ' + MAX_PASSWORD + ' ตัวอักษร';
  if (confirm !== undefined && pw !== confirm) return 'ยืนยันรหัสผ่านไม่ตรงกัน';
  return null;
}
