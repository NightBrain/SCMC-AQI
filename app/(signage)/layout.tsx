import type { Metadata } from 'next';
import { Prompt } from 'next/font/google';
import JsonLd from '@/components/JsonLd';
import { buildPageMetadata } from '@/lib/metadata';
import '@fortawesome/fontawesome-free/css/all.min.css';
import '../aqi-modal.css';
import './signage.css';
// ธีมให้เข้ากับหน้ารายละเอียด/ปฏิทิน/แผนที่ — ลบบรรทัดนี้เพื่อย้อนกลับ
import './home-glass.css';
// เลย์เอาต์ของโทรศัพท์ — ลบบรรทัดนี้เพื่อย้อนกลับเป็นเลย์เอาต์จอแนวตั้งเดิม
import './home-phone.css';
import '../public-ui.css';
import '../nav-glass.css';
import '../aos.css';

const prompt = Prompt({
  preload: false,
  weight: ['400', '700'],
  subsets: ['thai', 'latin'],
  display: 'swap',
  variable: '--font-prompt',
});

export function generateMetadata(): Promise<Metadata> {
  return buildPageMetadata('/', 'คุณภาพอากาศวันนี้ (AQI) | Air Quality Check by SCMC');
}

export default function SignageLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="th" className={prompt.variable} suppressHydrationWarning>
      {/* ส่วนขยายเบราว์เซอร์ (เช่น ColorZilla) เติม attribute ใน <body> ก่อน React โหลด จึงไม่ต้องเตือน hydration */}
      <body suppressHydrationWarning>
        <JsonLd path="/" type="WebSite" name="Air Quality Check by SCMC" />
        {children}
      </body>
    </html>
  );
}
