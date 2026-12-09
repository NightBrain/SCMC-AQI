'use client';
import { useEffect, useRef, useState } from 'react';
import type { ActionState } from '@/app/admin/actions';
import ActionForm from './ActionForm';

type Props = {
  action: (prev: ActionState, fd: FormData) => Promise<ActionState>;
};

// ปุ่ม "เข้าสู่ระบบด้วยชื่อผู้ใช้และรหัสผ่าน": กดแล้วกางฟอร์มออก (ปิดได้ด้วยปุ่มเดิม)
export default function PasswordLogin({ action }: Props) {
  const [open, setOpen] = useState(false);
  const userRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (open) userRef.current?.focus();
  }, [open]);
  return (
    <div className={'pw-login' + (open ? ' is-open' : '')}>
      <button type="button" className="btn btn-pw" aria-expanded={open} aria-controls="pw-login-form" onClick={() => setOpen((v) => !v)}>
        <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="8" cy="15" r="4" />
          <path d="m10.8 12.2 8.7-8.7M16 7l3 3M14 9l2 2" />
        </svg>
        เข้าสู่ระบบด้วยชื่อผู้ใช้และรหัสผ่าน
      </button>
      <div id="pw-login-form" className="pw-login-body" hidden={!open}>
        <ActionForm action={action} submit="เข้าสู่ระบบ" className="login-form">
          <label>
            <span>ชื่อผู้ใช้</span>
            <input ref={userRef} type="text" name="username" autoComplete="username" autoCapitalize="none" spellCheck={false} required />
          </label>
          <label>
            <span>รหัสผ่าน</span>
            <input type="password" name="password" autoComplete="current-password" required />
          </label>
        </ActionForm>
      </div>
    </div>
  );
}
