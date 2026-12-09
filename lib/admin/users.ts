// ผู้ใช้หลังบ้าน (เก็บในตาราง admin_users)
// ผู้ใช้แรกถูก seed อัตโนมัติเมื่อตารางว่าง (ดู seed.ts)
import { getRepo } from '../config/store';

export { USERNAME_RE, MAX_DISPLAY_NAME, userInputErrors, displayName, type AdminUser, type AuthKind } from './user-rules';
import type { AdminUser, AuthKind } from './user-rules';

export type UserInput = { username: string; name: string; auth: AuthKind };

export interface UserRepo {
  listUsers(): Promise<AdminUser[]>;
  /** ใช้ตอนล็อกอินและตรวจ session (มี hash) */
  findUser(username: string): Promise<(AdminUser & { passwordHash: string | null }) | null>;
  /** passwordHash = null สำหรับผู้ใช้ CMU */
  createUser(input: UserInput & { passwordHash: string | null }): Promise<number>;
  updateUser(id: number, patch: { name: string; enabled: boolean }): Promise<void>;
  setPassword(id: number, passwordHash: string): Promise<void>;
  deleteUser(id: number): Promise<void>;
  /**
   * บันทึกเวลาเข้าสู่ระบบ ผู้ใช้ CMU ส่ง profile มาด้วย: name ว่าง = คงชื่อเดิม,
   * avatar: undefined = คงรูปเดิม (ดึงไม่สำเร็จ), null = ลบรูป (บัญชีไม่มีรูป)
   */
  touchLogin(id: number, profile?: { name?: string; avatar?: string | null }): Promise<void>;
}

export function getUserRepo(): UserRepo | null {
  const r = getRepo() as unknown as Partial<UserRepo> | null;
  return r && typeof r.findUser === 'function' ? (r as UserRepo) : null;
}

