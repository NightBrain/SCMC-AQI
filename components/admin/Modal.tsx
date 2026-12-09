'use client';
import { useEffect, useRef } from 'react';

type Props = { open: boolean; onClose: () => void; title: string; children: React.ReactNode; wide?: boolean };

// หน้าต่าง popup ใช้ <dialog> ของเบราว์เซอร์: ล็อกโฟกัสในกล่อง กด Esc ปิดได้ และคืนโฟกัสให้ปุ่มที่เปิด
export default function Modal({ open, onClose, title, children, wide }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      className={'modal' + (wide ? ' modal-wide' : '')}
      aria-labelledby="modal-title"
      onClose={onClose}
      onClick={(e) => {
        // คลิกพื้นหลังนอกกล่อง = ปิด
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-box">
        <div className="modal-head">
          <h2 id="modal-title">{title}</h2>
          <button type="button" className="modal-x" aria-label="ปิด" onClick={onClose}>
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <path d="M6 6l12 12M18 6 6 18" />
            </svg>
          </button>
        </div>
        {open ? children : null}
      </div>
    </dialog>
  );
}
