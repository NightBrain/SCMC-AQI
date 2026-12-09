import UsersTable from '@/components/admin/UsersTable';
import { requireAdmin } from '@/lib/admin/auth';
import { cmuAllowedDomain, cmuEnabled } from '@/lib/admin/cmu-oauth';
import { getUserRepo, type AdminUser } from '@/lib/admin/users';

export default async function UsersPage() {
  const me = await requireAdmin();
  const repo = getUserRepo();
  let users: AdminUser[] = [];
  let error: string | null = null;
  if (!repo) error = 'ยังไม่ได้ตั้งค่าฐานข้อมูล (DATABASE_URL) จึงเพิ่มผู้ใช้ไม่ได้ ใช้ได้เฉพาะบัญชี admin';
  else {
    try {
      users = await repo.listUsers();
    } catch (e) {
      console.error('[admin] อ่านรายชื่อผู้ใช้ไม่สำเร็จ:', e instanceof Error ? e.message : e);
      error = 'อ่านรายชื่อผู้ใช้จากฐานข้อมูลไม่ได้';
    }
  }
  return (
    <>
      {error ? <p className="banner banner-warn" role="alert">{error}</p> : null}
      <UsersTable users={users} meId={me.id} dbReady={!!repo && !error} cmu={{ enabled: cmuEnabled(), domain: cmuAllowedDomain() }} />
    </>
  );
}
