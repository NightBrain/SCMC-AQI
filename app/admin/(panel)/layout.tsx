import Sidebar from '@/components/admin/Sidebar';
import { requireAdmin } from '@/lib/admin/auth';
import { DEFAULT_ADMIN_USERNAME, usesDefaultPassword } from '@/lib/admin/seed';
import { getSiteConfig } from '@/lib/config/store';

// ทุกหน้าใน (panel) ต้องล็อกอิน: ตรวจที่ layout และตรวจซ้ำในทุก Server Action
export default async function PanelLayout({ children }: { children: React.ReactNode }) {
  const me = await requireAdmin();
  const cfg = await getSiteConfig();
  // เตือนทุกคนที่ล็อกอิน (รวมคนที่เข้าด้วย CMU) ตราบใดที่บัญชีเริ่มต้นยังใช้รหัสเริ่มต้น เพราะใครก็ล็อกอินด้วยรหัสนั้นได้
  const defaultPw = await usesDefaultPassword(DEFAULT_ADMIN_USERNAME);
  const isDefaultUser = me.username === DEFAULT_ADMIN_USERNAME;
  return (
    <div className="panel">
      <Sidebar user={{ name: me.name, username: me.username, avatar: me.avatar }} />
      <div className="panel-body">
        {defaultPw ? (
          <p className="banner banner-warn" role="alert">
            {isDefaultUser ? 'บัญชีนี้' : 'บัญชี ' + DEFAULT_ADMIN_USERNAME} ยังใช้รหัสผ่านเริ่มต้น ควรเปลี่ยนทันที — ไปที่เมนู <a href="/admin/users">ผู้ใช้</a> แล้วเลือกตั้งรหัสผ่านใหม่
          </p>
        ) : null}
        {cfg.source !== 'db' ? (
          <p className="banner banner-warn" role="alert">
            {cfg.error ? cfg.error : 'ยังไม่ได้ตั้งค่าฐานข้อมูล (DATABASE_URL)'} —{' '}
            {cfg.source === 'stale' ? 'หน้าเว็บใช้ค่าล่าสุดที่อ่านได้' : 'หน้าเว็บใช้ค่าเริ่มต้นจากโค้ด'} และบันทึกการแก้ไขไม่ได้
          </p>
        ) : cfg.error ? (
          <p className="banner banner-warn" role="alert">{cfg.error}</p>
        ) : null}
        <main className="panel-main">{children}</main>
      </div>
    </div>
  );
}
