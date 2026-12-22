'use client';
import { useEffect, useState } from 'react';

/** ms -> "24:05" (นาที:วินาที) */
const text = (ms: number) => {
  const s = Math.ceil(ms / 1000);
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
};

// ตัวเลขหนึ่งหลัก: เปลี่ยนเมื่อไรเลขเดิมเลื่อนลงออกไป เลขใหม่เลื่อนตามลงมาจากด้านบน หลักที่ไม่เปลี่ยนอยู่นิ่ง
function Digit({ d }: { d: string }) {
  const [v, setV] = useState<{ cur: string; prev: string | null }>({ cur: d, prev: null });
  if (v.cur !== d) setV({ cur: d, prev: v.cur });
  return (
    <span className="roll">
      <span key={'in' + v.cur} className={v.prev === null ? undefined : 'roll-in'}>{v.cur}</span>
      {v.prev === null ? null : <span key={'out' + v.prev} className="roll-out">{v.prev}</span>}
    </span>
  );
}

type Props = {
  to: number;
  now: number;
  /** ข้อความเมื่อถึงเวลา */
  done: string;
  /** เลื่อนตัวเลขทีละหลัก */
  roll?: boolean;
};

// นับถอยหลังทุกวินาทีถึงเวลา to โดยเทียบกับนาฬิกาของเซิร์ฟเวอร์ (now ตอนสร้างหน้า) เครื่องผู้ดูตั้งเวลาเพี้ยนก็ยังตรง
export default function Countdown({ to, now, done, roll }: Props) {
  const [left, setLeft] = useState(to - now);
  useEffect(() => {
    const end = Date.now() + (to - now);
    const tick = () => setLeft(end - Date.now());
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, [to, now]);
  if (left <= 0) return <span>{done}</span>;
  const s = text(left);
  if (!roll) return <span className="countdown" role="timer">{s} นาที</span>;
  return (
    <span className="countdown countdown-roll" role="timer" aria-label={s + ' นาที'}>
      {/* key นับจากหลักขวาสุด: เหลือน้อยกว่า 10 นาที หลักอื่นยังเป็นตัวเดิม ไม่เลื่อนพร้อมกัน */}
      {[...s].map((c, i) => (c === ':' ? <span key=":">:</span> : <Digit key={s.length - i} d={c} />))}
      <span>&nbsp;นาที</span>
    </span>
  );
}
