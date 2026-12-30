import type { Metadata, Viewport } from 'next';
import { Prompt } from 'next/font/google';
import '@fortawesome/fontawesome-free/css/all.min.css';
import '../top-nav.css';
import JsonLd from '@/components/JsonLd';
import { buildPageMetadata } from '@/lib/metadata';
import '../aqi-modal.css';
import './detail/detail.css';
// ทดลองไอคอนลายน้ำจาง ๆ ที่ขยับได้ในการ์ดมลพิษ/สภาพอากาศ — ลบบรรทัดนี้เพื่อย้อนกลับ
import './detail/card-watermark.css';
// เลย์เอาต์ใหม่ (v3) ของหน้ารายละเอียด: ทำงานเฉพาะใต้ .v3 (markup-v3.ts) จึงไม่กระทบ markup เดิม
import './detail/layout-v3.css';
// ธีม glass morphism ของเลย์เอาต์ v3 (ทดลอง) — ลบบรรทัดนี้เพื่อย้อนกลับเป็นการ์ดขาวทึบ
import './detail/glass-v3.css';
import '../public-ui.css';
import '../nav-glass.css';
import '../aos.css';
import '../station-combo.css';

const prompt = Prompt({
  preload: false,
  weight: ['400', '500', '600', '700', '800'],
  subsets: ['thai', 'latin'],
  display: 'swap',
  variable: '--font-prompt',
});

export function generateMetadata(): Promise<Metadata> {
  return buildPageMetadata('/detail', 'รายละเอียดคุณภาพอากาศ PM2.5 AQI อุณหภูมิ | Air Quality Check by SCMC');
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="th" className={prompt.variable} suppressHydrationWarning>
      {/* ส่วนขยายเบราว์เซอร์ (เช่น ColorZilla) เติม attribute ใน <body> ก่อน React โหลด จึงไม่ต้องเตือน hydration */}
      <body suppressHydrationWarning>
        <JsonLd path="/detail" type="WebPage" name="รายละเอียดคุณภาพอากาศ Air Quality Check by SCMC" />
        {children}
      </body>
    </html>
  );
}
