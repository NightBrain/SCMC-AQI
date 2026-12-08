import { startTransition, type FormEvent } from 'react';

// ส่งฟอร์มไปที่ action โดยไม่ให้ React ล้างช่องที่กรอกไว้
// (<form action={...}> ของ React 19 รีเซ็ตฟอร์มหลังส่งทุกครั้ง ทำให้ค่าที่พิมพ์หายเมื่อบันทึกไม่ผ่านหรือกดทดสอบ URL)
export function submitKeepingValues(e: FormEvent<HTMLFormElement>, dispatch: (fd: FormData) => void) {
  e.preventDefault();
  const submitter = (e.nativeEvent as SubmitEvent).submitter as HTMLElement | null;
  const fd = new FormData(e.currentTarget, submitter);
  startTransition(() => dispatch(fd));
}
