import Link from 'next/link';
import { requireAdmin } from '@/lib/admin/auth';
import { getSiteConfig } from '@/lib/config/store';
import { logout } from '../actions';

// ทุกหน้าใน (panel) ต้องล็อกอิน: ตรวจที่ layout และตรวจซ้ำในทุก Server Action
export default async function PanelLayout({ children }: { children: React.ReactNode }) {
  await requireAdmin();
  const cfg = await getSiteConfig();
  return (
    <div className="panel">
      <header className="panel-head">
        <Link href="/admin" className="panel-brand">
          <img src="/scmc-logo.png" alt="" width={32} height={32} />
          <span>หลังบ้าน</span>
        </Link>
        <nav aria-label="เมนูหลังบ้าน">
          <Link href="/admin/stations">สถานี</Link>
          <Link href="/admin/levels">ระดับ AQI</Link>
          <Link href="/admin/advice">คำแนะนำ</Link>
          <a href="/" target="_blank" rel="noopener">ดูหน้าเว็บ ↗</a>
        </nav>
        <form action={logout}>
          <button type="submit" className="btn btn-ghost">ออกจากระบบ</button>
        </form>
      </header>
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
  );
}
