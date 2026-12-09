// กติกาผู้ใช้หลังบ้านที่ใช้ได้ทั้งฝั่ง server และ client (ไม่ import ฐานข้อมูล / node:crypto)

export const USERNAME_RE = /^[a-z0-9._-]{3,32}$/;
export const MAX_DISPLAY_NAME = 60;

/** local = ชื่อผู้ใช้ + รหัสผ่าน, cmu = เข้าด้วย CMU Account (username = อีเมล CMU ไม่มีรหัสผ่านในระบบนี้) */
export type AuthKind = 'local' | 'cmu';

export type AdminUser = {
  id: number;
  username: string;
  auth: AuthKind;
  /** ผู้ใช้ CMU: ว่างจนกว่าจะเข้าสู่ระบบครั้งแรก (ดึงชื่อจากบัญชี มช.) */
  name: string;
  /** รูปโปรไฟล์ (data URL) ดึงจากบัญชี CMU ตอนเข้าสู่ระบบ */
  avatar: string | null;
  enabled: boolean;
  createdAt: string;
  lastLoginAt: string | null;
};

export const MIN_PASSWORD = 8;
export const MAX_PASSWORD = 200;

/** โดเมนอีเมลของ CMU Account (ตั้ง CMU_ALLOWED_DOMAIN ได้ ฝั่ง client ใช้ค่าเริ่มต้นแสดงตัวอย่าง) */
export const CMU_DOMAIN = 'cmu.ac.th';
const EMAIL_RE = /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/;

/** ตรวจอีเมล CMU Account (คืนข้อความผิดพลาด หรือ null) */
export function cmuEmailError(email: string, domain = CMU_DOMAIN): string | null {
  if (!EMAIL_RE.test(email) || email.length > 120) return 'อีเมลไม่ถูกต้อง';
  if (!email.endsWith('@' + domain)) return 'ต้องเป็นอีเมล @' + domain;
  return null;
}

/** ชื่อที่ใช้แสดง: ชื่อที่ตั้ง หรือส่วนหน้า @ ของอีเมล (ผู้ใช้ CMU ที่ยังไม่เคยเข้าสู่ระบบ) */
export function displayName(u: { name: string; username: string }): string {
  return u.name.trim() || u.username.split('@')[0];
}

/** ตรวจชื่อผู้ใช้/ชื่อที่แสดง (คืนรายการข้อผิดพลาด) */
export function userInputErrors(input: { username?: string; name: string }): string[] {
  const errors: string[] = [];
  if (input.username !== undefined) {
    if (!USERNAME_RE.test(input.username)) errors.push('ชื่อผู้ใช้ต้องเป็น a-z 0-9 . _ - ยาว 3–32 ตัว (ตัวพิมพ์เล็ก)');
  }
  if (!input.name.trim()) errors.push('ชื่อที่แสดง ต้องไม่ว่าง');
  else if (input.name.trim().length > MAX_DISPLAY_NAME) errors.push('ชื่อที่แสดง ยาวเกิน ' + MAX_DISPLAY_NAME + ' ตัวอักษร');
  return errors;
}
