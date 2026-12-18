import { redirect } from 'next/navigation';
import PasswordLogin from '@/components/admin/PasswordLogin';
import { isLoggedIn } from '@/lib/admin/auth';
import { cmuAllowedDomain, cmuEnabled } from '@/lib/admin/cmu-oauth';
import { getSiteConfig } from '@/lib/config/store';
import { login } from '../actions';

const CMU_ERRORS: Record<string, string> = {
  'cmu-off': 'ยังไม่ได้ตั้งค่าเข้าสู่ระบบด้วย CMU Account',
  'cmu-down': 'ติดต่อระบบ CMU Account ไม่ได้ หรือยืนยันตัวตนไม่สำเร็จ ลองใหม่อีกครั้ง',
  'cmu-state': 'การเข้าสู่ระบบหมดเวลาหรือไม่ถูกต้อง ลองกดเข้าสู่ระบบใหม่',
  'cmu-cancel': 'ยกเลิกการเข้าสู่ระบบด้วย CMU Account',
  'cmu-unknown': 'บัญชี CMU นี้ยังไม่ได้รับสิทธิ์เข้าใช้งาน ติดต่อผู้ดูแลให้เพิ่มในเมนูผู้ใช้',
  'cmu-disabled': 'บัญชีนี้ถูกปิดใช้งาน ติดต่อผู้ดูแล',
  'cmu-domain': 'ใช้ได้เฉพาะบัญชี CMU',
  'cmu-db': 'เชื่อมต่อฐานข้อมูลไม่ได้ ใช้บัญชี admin เข้าสู่ระบบแทนได้',
};

const FEATURES = [
  { icon: 'pin', text: 'เพิ่มและจัดการสถานีวัดคุณภาพอากาศ' },
  { icon: 'bars', text: 'กำหนดระดับและสีของดัชนี AQI' },
  { icon: 'chat', text: 'แก้คำแนะนำสำหรับแต่ละระดับ' },
] as const;

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  if (await isLoggedIn()) redirect('/admin');
  const { error } = await searchParams;
  const cmuError = error ? CMU_ERRORS[error] : undefined;
  const cmu = cmuEnabled();
  // แถบสีตามระดับ AQI ที่ใช้อยู่ (ค่าเริ่มต้น = เกณฑ์ทางการ คพ.)
  const levels = (await getSiteConfig()).levels;

  return (
    <main className="login-wrap">
      <div className="login-shell">
        <aside className="login-hero">
          <div className="login-brand">
            <img src="/scmc-logo.png" alt="" width={44} height={44} />
            <span>Air Quality Check by SCMC</span>
          </div>
          <div className="login-hero-body">
            <h2>ระบบจัดการคุณภาพอากาศ</h2>
            <p>ดูแลสถานีวัด ระดับดัชนี AQI และคำแนะนำที่แสดงบนจอและหน้าเว็บ ได้จากที่เดียว</p>
            <ul className="login-features">
              {FEATURES.map((f) => (
                <li key={f.icon}>
                  <FeatureIcon name={f.icon} />
                  {f.text}
                </li>
              ))}
            </ul>
          </div>
          <div className="login-scale" aria-hidden="true">
            {levels.map((l) => (
              <span key={l.id} style={{ background: l.color }} />
            ))}
          </div>
        </aside>

        <section className="login-panel" aria-labelledby="login-title">
          <h1 id="login-title">เข้าสู่ระบบ</h1>
          <p className="login-sub">สำหรับผู้ดูแลระบบ</p>
          {cmuError ? (
            <p className="form-errors login-alert" role="alert">
              {cmuError}
            </p>
          ) : null}
          {cmu ? (
            <a className="btn btn-cmu" href="/admin/auth/cmu" aria-label="เข้าสู่ระบบด้วย CMU Account">
              <CmuButtonLabel />
            </a>
          ) : (
            <span className="btn btn-cmu is-disabled" role="link" aria-disabled="true" aria-label="เข้าสู่ระบบด้วย CMU Account" title="ยังไม่ได้ตั้งค่าเข้าสู่ระบบด้วย CMU Account">
              <CmuButtonLabel />
            </span>
          )}
          <p className="hint login-note">{cmu ? `ใช้อีเมล @${cmuAllowedDomain()} ที่ผู้ดูแลเพิ่มไว้แล้ว` : 'ยังไม่เปิดใช้งาน'}</p>
          <p className="hint login-or">
            <span>หรือ</span>
          </p>
          <PasswordLogin action={login} />
        </section>
      </div>
    </main>
  );
}

// "Sign in with [CMU] Account" ตามแบบปุ่มมาตรฐาน โลโก้ใช้ไฟล์จริงจาก cmu.ac.th (/cmu-logo.png ครอบเหลือเฉพาะตัวอักษร CMU)
// ไฟล์ต้นฉบับเป็นสีขาว/ทอง ใช้เป็น mask ใน CSS เพื่อให้ปุ่มพื้นสว่างย้อมเป็นสีลาเวนเดอร์ได้ จึงไม่ใช้ <img>
function CmuButtonLabel() {
  return (
    <>
      <span aria-hidden="true">Sign in with</span>
      <span className="cmu-logo" aria-hidden="true" />
      <span aria-hidden="true">Account</span>
    </>
  );
}

function FeatureIcon({ name }: { name: (typeof FEATURES)[number]['icon'] }) {
  const paths = {
    pin: (
      <>
        <path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z" />
        <circle cx="12" cy="9.5" r="2.5" />
      </>
    ),
    bars: <path d="M5 20v-5M10 20V10M15 20v-8M20 20V5" />,
    chat: <path d="M4 5h16v11H9l-5 4z" />,
  };
  return (
    <span className="login-feature-icon">
      <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        {paths[name]}
      </svg>
    </span>
  );
}
