'use client';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

// โหลดข้อมูลของหน้าใหม่เป็นระยะ (เฉพาะตอนที่แท็บเปิดอยู่)
export default function AutoRefresh({ seconds }: { seconds: number }) {
  const router = useRouter();
  useEffect(() => {
    const t = setInterval(() => {
      if (!document.hidden) router.refresh();
    }, seconds * 1000);
    return () => clearInterval(t);
  }, [router, seconds]);
  return null;
}
