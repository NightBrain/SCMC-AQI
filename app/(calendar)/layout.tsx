import type { Viewport } from 'next';
import { Prompt } from 'next/font/google';
import '@fortawesome/fontawesome-free/css/all.min.css';
import '../top-nav.css';
import './calendar.css';
// ธีม glass morphism ของหน้าปฏิทิน (เหมือนหน้ารายละเอียด) — ลบบรรทัดนี้เพื่อย้อนกลับ
import './calendar-glass.css';
// ธีมหน้าแผนที่ให้เหมือนหน้ารายละเอียด/ปฏิทิน — ลบบรรทัดนี้เพื่อย้อนกลับ
import './map-glass.css';
// ปุ่มตำแหน่งของฉัน + ตัวการ์ตูนบนหน้าแผนที่
import './map-me.css';
import '../public-ui.css';
import '../nav-glass.css';
import '../aos.css';
import '../station-combo.css';

const prompt = Prompt({
  preload: false,
  weight: ['400', '500', '600', '700'],
  subsets: ['thai', 'latin'],
  display: 'swap',
  variable: '--font-prompt',
});

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export default function CalendarLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="th" className={prompt.variable} suppressHydrationWarning>
      <body suppressHydrationWarning>{children}</body>
    </html>
  );
}
