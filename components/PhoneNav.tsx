import { phoneNavItems, type PhoneNavPage } from '@/lib/phone-nav';

// แถบเมนูกระจกล่างจอของโทรศัพท์: ชิ้นเดียวกันทุกหน้า (หน้าตา ตำแหน่ง และขนาดจอที่แสดงอยู่ใน app/nav-glass.css) จอใหญ่ซ่อนไว้
// เป็นลิงก์ธรรมดาจากเซิร์ฟเวอร์ ไม่ต้องรอสคริปต์
// ปุ่มรีเฟรชของหน้ารายละเอียดทำงานจาก lib/legacy/dashboard.ts แถบจึงต้องอยู่ก่อนสคริปต์ของหน้า
export default function PhoneNav({ base, page }: { base: string; page: PhoneNavPage }) {
  return (
    <nav className={`phone-nav on-${page}`} aria-label="เมนูหลัก">
      <div className="phone-nav-bar">
        {phoneNavItems(base, page).map((it) =>
          it.current ? (
            <span key={it.page} className="phone-nav-item is-now" aria-current="page">
              <i className={`fa-solid ${it.icon}`} aria-hidden="true"></i>
              <b>{it.label}</b>
            </span>
          ) : (
            <a key={it.page} className={`phone-nav-item to-${it.page}`} href={it.href} aria-label={it.label} title={it.label}>
              <i className="phone-nav-line" aria-hidden="true"></i>
            </a>
          ),
        )}
      </div>
      {page === 'detail' && (
        <button type="button" className="phone-nav-refresh" id="btn-refresh-phone" aria-label="รีเฟรช" title="รีเฟรช">
          <i className="phone-nav-line" aria-hidden="true"></i>
        </button>
      )}
    </nav>
  );
}
