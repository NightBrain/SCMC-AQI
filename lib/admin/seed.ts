// ผู้ใช้แรกของหลังบ้าน: ถ้าตาราง admin_users ยังว่าง จะสร้างบัญชี admin (รหัสผ่านเริ่มต้น) ให้เอง
// ไม่อ่านรหัสผ่านจาก .env แล้ว เข้าครั้งแรกด้วยรหัสเริ่มต้น แล้วเปลี่ยนในเมนูผู้ใช้
// (มีป้ายเตือนบนหลังบ้านจนกว่าจะเปลี่ยน) ตราบใดที่ยังมีผู้ใช้อย่างน้อย 1 คน จะไม่สร้างซ้ำ
import { hashPassword, verifyPassword } from './password';
import { getUserRepo, type UserRepo } from './users';

export const DEFAULT_ADMIN_USERNAME = 'admin';
export const DEFAULT_ADMIN_PASSWORD = 'scmc2026';
export const DEFAULT_ADMIN_NAME = 'ผู้ดูแลระบบ';

/** สร้างผู้ใช้แรกถ้ายังไม่มีผู้ใช้เลย (คืน true = เพิ่งสร้าง) ถ้าสองตัวสร้างพร้อมกัน ตัวที่แพ้ถือว่าไม่ต้องทำอะไร */
export async function ensureFirstUser(repo: Pick<UserRepo, 'listUsers' | 'createUser'>): Promise<boolean> {
  if ((await repo.listUsers()).length > 0) return false;
  try {
    await repo.createUser({
      username: DEFAULT_ADMIN_USERNAME,
      name: DEFAULT_ADMIN_NAME,
      auth: 'local',
      passwordHash: await hashPassword(DEFAULT_ADMIN_PASSWORD),
    });
  } catch (e) {
    if ((await repo.listUsers()).length > 0) return false;
    throw e;
  }
  return true;
}

const g = globalThis as unknown as { __firstUserDone?: boolean; __firstUserRun?: Promise<void> };

/**
 * เรียกตอน server เริ่มและก่อนตรวจรหัสตอนล็อกอิน: ทำสำเร็จแล้วจะไม่ถามฐานข้อมูลอีกใน process นี้
 * ฐานข้อมูลยังไม่พร้อม = ไม่ throw (ลองใหม่ครั้งถัดไป)
 */
export async function ensureFirstUserOnce(): Promise<void> {
  if (g.__firstUserDone) return;
  const repo = getUserRepo();
  if (!repo) return;
  g.__firstUserRun ??= (async () => {
    try {
      const created = await ensureFirstUser(repo);
      g.__firstUserDone = true;
      if (created) console.log('[admin] สร้างผู้ใช้แรก "' + DEFAULT_ADMIN_USERNAME + '" ด้วยรหัสผ่านเริ่มต้น (ควรเปลี่ยนรหัสในเมนูผู้ใช้)');
    } catch (e) {
      console.error('[admin] สร้างผู้ใช้แรกไม่สำเร็จ (จะลองใหม่):', e instanceof Error ? e.message : e);
    } finally {
      g.__firstUserRun = undefined;
    }
  })();
  await g.__firstUserRun;
}

// ผลตรวจว่า hash นี้คือรหัสเริ่มต้นหรือไม่ (scrypt ช้า จำผลไว้ ไม่ต้องคำนวณทุก request)
const checked = new Map<string, boolean>();

/** ผู้ใช้นี้ยังใช้รหัสผ่านเริ่มต้นอยู่ไหม (ใช้โชว์ป้ายเตือน) ผู้ใช้ที่ปิดการใช้งานแล้วไม่นับ */
export async function usesDefaultPassword(username: string): Promise<boolean> {
  const repo = getUserRepo();
  if (!repo) return false;
  const u = await repo.findUser(username).catch(() => null);
  if (!u?.passwordHash || !u.enabled) return false;
  const hit = checked.get(u.passwordHash);
  if (hit !== undefined) return hit;
  const same = await verifyPassword(DEFAULT_ADMIN_PASSWORD, u.passwordHash);
  if (checked.size > 50) checked.clear();
  checked.set(u.passwordHash, same);
  return same;
}
