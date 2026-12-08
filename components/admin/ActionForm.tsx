'use client';
import { useActionState } from 'react';
import type { ActionState } from '@/app/admin/actions';
import FormStatus from './FormStatus';
import { submitKeepingValues } from './submit';

type Props = {
  action: (prev: ActionState, fd: FormData) => Promise<ActionState>;
  submit: string;
  children?: React.ReactNode;
  className?: string;
  /** ถามยืนยันก่อนส่ง */
  confirm?: string;
  variant?: 'primary' | 'secondary';
};

// ฟอร์มทั่วไปของหลังบ้าน: ส่งไปที่ Server Action แล้วแสดงผลใต้ปุ่ม
export default function ActionForm({ action, submit, children, className, confirm, variant = 'primary' }: Props) {
  const [state, formAction, pending] = useActionState(action, {});
  return (
    <form
      className={className}
      onSubmit={(e) => {
        if (confirm && !window.confirm(confirm)) {
          e.preventDefault();
          return;
        }
        submitKeepingValues(e, formAction);
      }}
    >
      {children}
      <div className="form-foot">
        <button type="submit" className={'btn btn-' + variant} disabled={pending}>
          {pending ? 'กำลังบันทึก…' : submit}
        </button>
        <FormStatus state={state} />
      </div>
    </form>
  );
}
