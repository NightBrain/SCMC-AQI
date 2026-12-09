'use client';
// กล่องยืนยันและการแจ้งเตือนของหลังบ้าน (SweetAlert2) — โหลดไลบรารีเมื่อใช้ครั้งแรก ไม่เพิ่มขนาดหน้าแรก
import type { SweetAlertIcon } from 'sweetalert2';

async function swal() {
  return (await import('sweetalert2')).default;
}

const BUTTONS = {
  buttonsStyling: false,
  customClass: {
    popup: 'swal-admin',
    confirmButton: 'btn btn-primary',
    cancelButton: 'btn btn-secondary',
    actions: 'swal-admin-actions',
  },
};

/**
 * ถามยืนยันก่อนทำสิ่งที่ย้อนกลับไม่ได้ (ลบ / คืนค่า)
 * danger = ปุ่มยืนยันสีแดง และปุ่มยกเลิกได้โฟกัสก่อน กัน Enter พลาด
 */
export async function confirmAction(opts: { title: string; text?: string; confirmText?: string; danger?: boolean }): Promise<boolean> {
  const Swal = await swal();
  const r = await Swal.fire({
    ...BUTTONS,
    customClass: { ...BUTTONS.customClass, confirmButton: opts.danger ? 'btn btn-danger-solid' : 'btn btn-primary' },
    icon: opts.danger ? 'warning' : 'question',
    title: opts.title,
    text: opts.text,
    showCancelButton: true,
    confirmButtonText: opts.confirmText ?? (opts.danger ? 'ลบ' : 'ยืนยัน'),
    cancelButtonText: 'ยกเลิก',
    reverseButtons: true,
    focusCancel: !!opts.danger,
  });
  return r.isConfirmed;
}

/** แจ้งเตือนมุมขวาบน หายเองใน 3.5 วินาที (ข้อผิดพลาดค้างนานกว่า) */
export async function toast(icon: SweetAlertIcon, title: string, text?: string) {
  const Swal = await swal();
  await Swal.fire({
    toast: true,
    position: 'top-end',
    icon,
    title,
    text,
    showConfirmButton: false,
    showCloseButton: true,
    timer: icon === 'error' ? 7000 : 3500,
    timerProgressBar: true,
    customClass: { popup: 'swal-admin-toast' },
    didOpen: (el) => {
      el.addEventListener('mouseenter', Swal.stopTimer);
      el.addEventListener('mouseleave', Swal.resumeTimer);
    },
  });
}
