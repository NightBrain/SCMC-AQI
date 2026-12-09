'use client';
import { startTransition, useActionState, useEffect } from 'react';
import type { ActionState } from '@/app/admin/actions';
import FormStatus from './FormStatus';
import { confirmAction } from './alerts';
import { submitKeepingValues } from './submit';

type Props = {
  action: (prev: ActionState, fd: FormData) => Promise<ActionState>;
  submit: string;
  children?: React.ReactNode;
  className?: string;
  /** ถามยืนยันก่อนส่ง (danger = ปุ่มยืนยันสีแดง) */
  confirm?: string;
  confirmText?: string;
  danger?: boolean;
  variant?: 'primary' | 'secondary' | 'danger';
  /** เรียกเมื่อบันทึกสำเร็จ (เช่น ปิด popup) */
  onDone?: () => void;
  /** ปุ่มยกเลิกข้างปุ่มส่ง (ใช้ใน popup) */
  onCancel?: () => void;
};

// ฟอร์มทั่วไปของหลังบ้าน: ส่งไปที่ Server Action แล้วแสดงผลใต้ปุ่ม
export default function ActionForm({ action, submit, children, className, confirm, confirmText, danger, variant = 'primary', onDone, onCancel }: Props) {
  const [state, formAction, pending] = useActionState(action, {});
  useEffect(() => {
    if (state.ok) onDone?.();
  }, [state]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <form
      className={className}
      onSubmit={(e) => {
        if (!confirm) {
          submitKeepingValues(e, formAction);
          return;
        }
        // กล่องยืนยันเป็น async: เก็บข้อมูลฟอร์มไว้ก่อน แล้วส่งเมื่อกดยืนยัน
        e.preventDefault();
        const form = e.currentTarget;
        const submitter = (e.nativeEvent as SubmitEvent).submitter as HTMLElement | null;
        const fd = new FormData(form, submitter);
        void confirmAction({ title: confirm, confirmText, danger }).then((ok) => {
          if (ok) startTransition(() => formAction(fd));
        });
      }}
    >
      {children}
      <div className="form-foot">
        <button type="submit" className={'btn ' + (variant === 'danger' ? 'btn-danger-solid' : 'btn-' + variant)} disabled={pending}>
          {pending ? 'กำลังบันทึก…' : submit}
        </button>
        {onCancel ? (
          <button type="button" className="btn btn-secondary" onClick={onCancel}>
            ยกเลิก
          </button>
        ) : null}
        <FormStatus state={state} />
      </div>
    </form>
  );
}
