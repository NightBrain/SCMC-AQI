'use client';
import { useEffect } from 'react';
import type { ActionState } from '@/app/admin/actions';
import { toast } from './alerts';

// ผลการบันทึก: แจ้งเตือนมุมจอ (SweetAlert2) + ข้อความใต้ปุ่ม (ข้อความสำเร็จสีเขียว หรือรายการข้อผิดพลาดสีแดง)
// ข้อความใต้ปุ่มคงไว้ให้โปรแกรมอ่านหน้าจอ (role=status / alert) และให้ดูซ้ำได้หลังแจ้งเตือนหายไป
export default function FormStatus({ state, toastOnly }: { state: ActionState; toastOnly?: boolean }) {
  useEffect(() => {
    if (state.errors && state.errors.length) {
      void toast('error', state.errors.length > 1 ? 'บันทึกไม่สำเร็จ (' + state.errors.length + ' รายการ)' : 'ทำรายการไม่สำเร็จ', state.errors[0]);
    } else if (state.ok && state.message) {
      void toast('success', state.message);
    }
  }, [state]);
  if (toastOnly) return null;
  if (state.errors && state.errors.length) {
    return (
      <ul className="form-errors" role="alert">
        {state.errors.map((e, i) => (
          <li key={i}>{e}</li>
        ))}
      </ul>
    );
  }
  if (state.ok && state.message) return <p className="form-ok" role="status">{state.message}</p>;
  return null;
}
