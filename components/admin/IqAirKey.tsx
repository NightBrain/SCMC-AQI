'use client';
import { useState } from 'react';
import { clearIqAirKey, saveIqAirKey } from '@/app/admin/actions';
import ActionForm from './ActionForm';
import Modal from './Modal';
import SourceIcon from './SourceIcon';

// ปุ่ม + popup ตั้ง API key ของ IQAir (ใช้ร่วมกันทุกสถานีที่เลือกแหล่ง IQAir) key เก็บในฐานข้อมูล แสดงกลับแค่ 4 ตัวท้าย
export default function IqAirKey({ masked }: { masked: string | null }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={'btn btn-secondary' + (masked ? '' : ' btn-attn')} onClick={() => setOpen(true)}>
        <span className="badge-ico">
          <SourceIcon kind="iqair" size={16} />
        </span>
        API key IQAir{masked ? ' · ตั้งแล้ว' : ' · ยังไม่ตั้ง'}
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title="API key ของ IQAir">
        <p className="hint">
          ขอ key ฟรี (แผน Community) ได้ที่ <a href="https://www.iqair.com" target="_blank" rel="noopener">iqair.com</a> → สมัครสมาชิก → เมนู API → + New key
          ใช้ key เดียวกันกับทุกสถานีที่เลือกแหล่ง IQAir
        </p>
        <p className="hint">{masked ? <>key ปัจจุบัน: <code>{masked}</code> (กรอกใหม่เพื่อเปลี่ยน)</> : 'ยังไม่ได้ตั้ง key (ถ้าตั้ง IQAIR_API_KEY ใน environment ระบบจะใช้ค่านั้น)'}</p>
        <ActionForm action={saveIqAirKey} submit="บันทึก key" onCancel={() => setOpen(false)} onDone={() => setOpen(false)}>
          <label>
            <span>API key</span>
            <input type="password" name="apiKey" autoComplete="off" spellCheck={false} required minLength={8} maxLength={80} placeholder="วาง key ที่นี่" />
          </label>
        </ActionForm>
        {masked ? (
          <ActionForm action={clearIqAirKey} submit="ลบ key" variant="danger" danger confirm="ลบ API key ของ IQAir? สถานี IQAir จะดึงข้อมูลไม่ได้จนกว่าจะตั้งใหม่" confirmText="ลบ key" onDone={() => setOpen(false)} className="inline-form" />
        ) : null}
      </Modal>
    </>
  );
}
