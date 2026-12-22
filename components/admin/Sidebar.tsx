'use client';
import Link from 'next/link';
import Avatar from './Avatar';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { logout } from '@/app/admin/actions';

// ไอคอนเส้นเรียบ ๆ (ไม่โหลด icon font ในหลังบ้าน)
const ICONS: Record<string, React.ReactNode> = {
  home: <path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z" />,
  station: <><circle cx="12" cy="10" r="3" /><path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z" /></>,
  levels: <><rect x="3" y="14" width="4" height="7" rx="1" /><rect x="10" y="9" width="4" height="12" rx="1" /><rect x="17" y="4" width="4" height="17" rx="1" /></>,
  advice: <><path d="M4 5h16v11H8l-4 4z" /><path d="M8 9h8M8 12h5" /></>,
  preview: <><rect x="2" y="4" width="20" height="13" rx="2" /><path d="M8 21h8M12 17v4" /></>,
  external: <><path d="M14 4h6v6M20 4l-9 9" /><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" /></>,
  logout: <><path d="M15 4h4a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-4" /><path d="M10 17l-5-5 5-5M5 12h11" /></>,
  menu: <path d="M4 7h16M4 12h16M4 17h16" />,
  quota: <><path d="M4 18a8 8 0 1 1 16 0" /><path d="M12 18l4-5" /></>,
  users: <><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20a6.5 6.5 0 0 1 13 0" /><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14.5a6.5 6.5 0 0 1 3.5 5.5" /></>,
  collapse: <><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M9 4v16M15.5 10l-2 2 2 2" /></>,
  expand: <><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M9 4v16M13.5 10l2 2-2 2" /></>,
};

function Icon({ name }: { name: string }) {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {ICONS[name]}
    </svg>
  );
}

const NAV = [
  { href: '/admin', label: 'ภาพรวม', icon: 'home', exact: true },
  { href: '/admin/stations', label: 'สถานี', icon: 'station' },
  { href: '/admin/levels', label: 'ระดับ AQI', icon: 'levels' },
  { href: '/admin/advice', label: 'คำแนะนำ', icon: 'advice' },
  { href: '/admin/preview', label: 'ตัวอย่างหน้าเว็บ', icon: 'preview' },
  { href: '/admin/dustboy', label: 'โควตา DustBoy', icon: 'quota' },
  { href: '/admin/users', label: 'ผู้ใช้', icon: 'users' },
];

const COLLAPSE_KEY = 'scmc-admin-sidebar';

// เมนูด้านซ้าย: จอใหญ่ย่อเหลือแต่ไอคอนได้ (จำค่าไว้ในเบราว์เซอร์) จอเล็กซ่อนเป็นลิ้นชัก เปิดด้วยปุ่มเมนูบนแถบหัว
export default function Sidebar({ user }: { user: { name: string; username: string; avatar: string | null } }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  useEffect(() => {
    try {
      setCollapsed(localStorage.getItem(COLLAPSE_KEY) === '1');
    } catch {}
  }, []);
  useEffect(() => {
    document.documentElement.classList.toggle('sidebar-collapsed', collapsed);
  }, [collapsed]);
  function toggleCollapsed() {
    setCollapsed((c) => {
      try {
        localStorage.setItem(COLLAPSE_KEY, c ? '0' : '1');
      } catch {}
      return !c;
    });
  }
  useEffect(() => setOpen(false), [path]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const active = (n: (typeof NAV)[number]) => (n.exact ? path === n.href : path === n.href || path.startsWith(n.href + '/'));
  const current = NAV.find(active);

  return (
    <>
      <div className="topbar">
        <button type="button" className="icon-btn" aria-label="เปิดเมนู" aria-expanded={open} aria-controls="admin-sidebar" onClick={() => setOpen(true)}>
          <Icon name="menu" />
        </button>
        <span>{current ? current.label : 'Air Quality Check by SCMC'}</span>
      </div>
      {open ? <div className="sidebar-scrim" onClick={() => setOpen(false)} aria-hidden="true" /> : null}
      <aside id="admin-sidebar" className={'sidebar' + (open ? ' is-open' : '')}>
        <div className="sidebar-top">
          <Link href="/admin" className="sidebar-brand" title="Air Quality Check by SCMC">
            <img src="/scmc-logo.png" alt="" width={34} height={34} />
            <span className="nav-label">
              <b>Air Quality Check by SCMC</b>
            </span>
          </Link>
          <button
            type="button"
            className="sidebar-toggle"
            onClick={toggleCollapsed}
            aria-pressed={collapsed}
            aria-label={collapsed ? 'ขยายเมนู' : 'ย่อเมนู'}
            title={collapsed ? 'ขยายเมนู' : 'ย่อเมนู'}
          >
            <Icon name={collapsed ? 'expand' : 'collapse'} />
          </button>
        </div>
        <nav aria-label="เมนูหลัก" className="sidebar-nav">
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} className={active(n) ? 'is-active' : ''} aria-current={active(n) ? 'page' : undefined} title={collapsed ? n.label : undefined}>
              <Icon name={n.icon} />
              <span className="nav-label">{n.label}</span>
            </Link>
          ))}
        </nav>
        <div className="sidebar-foot">
          <a href="/" target="_blank" rel="noopener" title={collapsed ? 'เปิดหน้าเว็บจริง' : undefined}>
            <Icon name="external" />
            <span className="nav-label">เปิดหน้าเว็บจริง</span>
          </a>
          <div className="sidebar-user" title={collapsed ? user.name + ' (' + user.username + ')' : undefined}>
            <Avatar name={user.name || user.username} src={user.avatar} />
            <span className="nav-label">
              <b>{user.name}</b>
              <small>{user.username.includes('@') ? user.username : '@' + user.username}</small>
            </span>
          </div>
          <form action={logout}>
            <button type="submit" title={collapsed ? 'ออกจากระบบ' : undefined}>
              <Icon name="logout" />
              <span className="nav-label">ออกจากระบบ</span>
            </button>
          </form>
        </div>
      </aside>
    </>
  );
}
