// ตัวช่วยฝั่ง server ของหลังบ้าน (ใช้ cookies/headers ของ Next)
import { cache } from 'react';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { userStamp } from './password';
import { SESSION_COOKIE, verifySessionToken } from './session';
import { displayName, getUserRepo } from './users';

export type CurrentUser = {
  username: string;
  name: string;
  id: number;
  avatar: string | null;
};

/**
 * ผู้ใช้ที่ล็อกอินอยู่ (ตรวจซ้ำกับ DB ทุก request: ผู้ใช้ที่ถูกลบ ถูกปิด หรือเปลี่ยนรหัสแล้ว session เดิมใช้ไม่ได้ทันที)
 * cache ต่อ request เดียว
 */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const c = await cookies();
  const s = verifySessionToken(c.get(SESSION_COOKIE)?.value);
  if (!s) return null;
  const repo = getUserRepo();
  if (!repo) return null;
  try {
    const u = await repo.findUser(s.u);
    if (!u || !u.enabled || userStamp(u.passwordHash) !== s.st) return null;
    return { username: u.username, name: displayName(u), id: u.id, avatar: u.avatar };
  } catch (e) {
    console.error('[admin] ตรวจผู้ใช้ไม่สำเร็จ:', e instanceof Error ? e.message : e);
    return null;
  }
});

export async function isLoggedIn(): Promise<boolean> {
  return (await getCurrentUser()) !== null;
}

/** ใช้ต้นทุกหน้าและทุก action ของหลังบ้าน: ยังไม่ล็อกอิน = ไปหน้าล็อกอิน */
export async function requireAdmin(): Promise<CurrentUser> {
  const u = await getCurrentUser();
  if (!u) redirect('/admin/login');
  return u;
}
