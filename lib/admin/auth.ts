// ตัวช่วยฝั่ง server ของหลังบ้าน (ใช้ cookies/headers ของ Next)
import { cookies } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import { adminEnabled, SESSION_COOKIE, verifySessionToken } from './session';

export async function isLoggedIn(): Promise<boolean> {
  const c = await cookies();
  return verifySessionToken(c.get(SESSION_COOKIE)?.value);
}

/** ใช้ต้นทุกหน้าและทุก action ของหลังบ้าน: ปิดหลังบ้าน = 404, ยังไม่ล็อกอิน = ไปหน้าล็อกอิน */
export async function requireAdmin(): Promise<void> {
  if (!adminEnabled()) notFound();
  if (!(await isLoggedIn())) redirect('/admin/login');
}
