'use client';
import { useState } from 'react';
import { clearSourceKey, saveSourceKey } from '@/app/admin/actions';
import { KEY_PROVIDERS, type KeyProvider } from '@/lib/source-keys';
import ActionForm from './ActionForm';
import Modal from './Modal';
import SourceIcon from './SourceIcon';

const HELP: Record<KeyProvider, { href: string; host: string; steps: string; terms: string }> = {
  waqi: {
    href: 'https://aqicn.org/data-platform/token/',
    host: 'aqicn.org/data-platform/token',
    steps: 'กรอกอีเมลและชื่อ ระบบจะส่ง token มาให้ทางอีเมล',
    terms: 'เงื่อนไขของ WAQI: ต้องอ้างอิง WAQI และหน่วยงานเจ้าของสถานี ห้ามนำข้อมูลไปขายต่อหรือเผยแพร่ซ้ำเป็นฐานข้อมูล การใช้ในนามองค์กรควรแจ้งทีม WAQI ก่อน',
  },
  openaq: {
    href: 'https://explore.openaq.org/register',
    host: 'explore.openaq.org/register',
    steps: 'สมัครสมาชิกแล้วคัดลอก API key จากหน้าบัญชี',
    terms: 'key ฟรีเรียกได้ราว 60 ครั้ง/นาที ข้อมูลแต่ละสถานีมีสัญญาอนุญาตของเจ้าของข้อมูลเอง ดูที่หน้าสถานีบน explore.openaq.org',
  },
};

// ปุ่ม + popup ตั้ง key/token ของ WAQI หรือ OpenAQ (ใช้ร่วมกันทุกสถานีของแหล่งนั้น) เก็บในฐานข้อมูล แสดงกลับแค่ 4 ตัวท้าย
export default function SourceKey({ provider, masked }: { provider: KeyProvider; masked: string | null }) {
  const [open, setOpen] = useState(false);
  const { label, what, env } = KEY_PROVIDERS[provider];
  const help = HELP[provider];
  return (
    <>
      <button type="button" className={'btn btn-secondary' + (masked ? '' : ' btn-attn')} onClick={() => setOpen(true)}>
        <span className="badge-ico">
          <SourceIcon kind={provider} size={16} />
        </span>
        {label} key{masked ? ' · ตั้งแล้ว' : ' · ยังไม่ตั้ง'}
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title={what + ' ของ ' + label}>
        <p className="hint">
          ขอ {what} ฟรีได้ที่ <a href={help.href} target="_blank" rel="noopener">{help.host}</a> — {help.steps} ใช้ {what} เดียวกันกับทุกสถานีของ {label}
        </p>
        <p className="hint">{help.terms}</p>
        <p className="hint">{masked ? <>{what}ปัจจุบัน: <code>{masked}</code> (กรอกใหม่เพื่อเปลี่ยน)</> : <>ยังไม่ได้ตั้ง (ถ้าตั้ง {env} ใน environment ระบบจะใช้ค่านั้น)</>}</p>
        <ActionForm action={saveSourceKey} submit={'บันทึก ' + what} onCancel={() => setOpen(false)} onDone={() => setOpen(false)}>
          <input type="hidden" name="provider" value={provider} />
          <label>
            <span>{what}</span>
            <input type="password" name="apiKey" autoComplete="off" spellCheck={false} required minLength={8} maxLength={128} placeholder={'วาง ' + what + ' ที่นี่'} />
          </label>
        </ActionForm>
        {masked ? (
          <ActionForm action={clearSourceKey} submit={'ลบ ' + what} variant="danger" danger confirm={'ลบ ' + what + ' ของ ' + label + '? สถานี ' + label + ' จะดึงข้อมูลไม่ได้จนกว่าจะตั้งใหม่'} confirmText={'ลบ ' + what} onDone={() => setOpen(false)} className="inline-form">
            <input type="hidden" name="provider" value={provider} />
          </ActionForm>
        ) : null}
      </Modal>
    </>
  );
}
