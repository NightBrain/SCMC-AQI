'use client';

import { useEffect, useState } from 'react';
import type { HistoryState } from '@/lib/dustboy-history';

const POLL_MS = 4000;
// nginx เก็บหน้านี้ไว้ 5 วินาที โหลดใหม่เร็วกว่านั้นจะได้หน้าเดิมที่ยังไม่มีข้อมูล
const RELOAD_MS = 6000;

// ปฏิทิน DustBoy: สั่งให้ server ดึงข้อมูลย้อนหลังของสถานีนี้ถ้ายังไม่มีหรือเก่า แล้วโหลดหน้าใหม่เมื่อเสร็จ
export default function DustboyHistory({ id, initial, fetched }: { id: string; initial: HistoryState; fetched: boolean }) {
  const [s, setS] = useState<HistoryState>(initial);

  useEffect(() => {
    if (initial.state !== 'needed' && initial.state !== 'loading') return;
    let stop = false;
    let timer: ReturnType<typeof setTimeout>;
    const url = '/api/dustboy/history?id=' + id;
    const step = async (method: 'GET' | 'POST') => {
      try {
        const next = (await (await fetch(url, { method })).json()) as HistoryState;
        if (stop) return;
        if (next.state === 'ready') {
          timer = setTimeout(() => location.reload(), RELOAD_MS);
          return;
        }
        setS(next);
        if (next.state === 'needed') {
          // เว็บถูกเปิดใหม่ระหว่างดึง (เช่น deploy) งานเดิมหายไปแล้ว: สั่งดึงใหม่
          timer = setTimeout(() => step('POST'), POLL_MS);
          return;
        }
        if (next.state !== 'loading') return;
      } catch {
        if (stop) return; // เน็ตหลุดชั่วคราว: ถามใหม่รอบหน้า
      }
      timer = setTimeout(() => step('GET'), POLL_MS);
    };
    void step('POST');
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, [id, initial]);

  if (s.state === 'ready') return null;
  const busy = s.state === 'needed' || s.state === 'loading';
  const text = busy
    ? fetched
      ? 'กำลังเติมข้อมูลล่าสุดจาก CCDC…'
      : 'กำลังดึงข้อมูลย้อนหลัง 5 ปีของสถานีนี้จาก CCDC ครั้งแรกอาจใช้เวลาหลายนาที ปฏิทินจะขึ้นเองเมื่อเสร็จ'
    : s.state === 'quota'
      ? 'โควตาดึงข้อมูลจาก CCDC ของชั่วโมงนี้เต็ม ลองใหม่หลัง ' + clock(s.retryAt) + ' น.'
      : 'ดึงข้อมูลย้อนหลังจาก CCDC ไม่ได้ในขณะนี้ ลองใหม่อีกครั้งในอีก 10 นาที';
  return (
    <p className="cal-dust-state" role="status">
      <i className={'fa-solid ' + (busy ? 'fa-spinner fa-spin' : 'fa-triangle-exclamation')} aria-hidden="true"></i> {text}
      {fetched && !busy ? ' (แสดงข้อมูลเดิมที่มีอยู่)' : ''}
    </p>
  );
}

// เวลาไทย HH:MM (ปัดขึ้นเป็นนาที)
function clock(t: number): string {
  return new Date(Math.ceil(t / 60000) * 60000 + 7 * 3600_000).toISOString().slice(11, 16);
}
