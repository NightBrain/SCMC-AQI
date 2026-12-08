import { notFound, redirect } from 'next/navigation';
import ActionForm from '@/components/admin/ActionForm';
import { isLoggedIn } from '@/lib/admin/auth';
import { adminEnabled } from '@/lib/admin/session';
import { login } from '../actions';

export default async function LoginPage() {
  if (!adminEnabled()) notFound();
  if (await isLoggedIn()) redirect('/admin');
  return (
    <main className="login-wrap">
      <div className="card login-card">
        <img src="/scmc-logo.png" alt="" width={48} height={48} />
        <h1>หลังบ้าน SCMC Air Quality</h1>
        <ActionForm action={login} submit="เข้าสู่ระบบ">
          <label>
            <span>รหัสผ่าน</span>
            <input type="password" name="password" autoComplete="current-password" required autoFocus />
          </label>
        </ActionForm>
      </div>
    </main>
  );
}
