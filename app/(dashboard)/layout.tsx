import type { Metadata, Viewport } from 'next';
import { Prompt } from 'next/font/google';
import '@fortawesome/fontawesome-free/css/all.min.css';
import JsonLd from '@/components/JsonLd';
import { buildPageMetadata } from '@/lib/metadata';
import '../aqi-modal.css';
import './detail/detail.css';

const prompt = Prompt({
  weight: ['400', '500', '600', '700', '800', '900'],
  subsets: ['thai', 'latin'],
  display: 'swap',
  variable: '--font-prompt',
});

export function generateMetadata(): Promise<Metadata> {
  return buildPageMetadata('/detail', 'รายละเอียดคุณภาพอากาศ PM2.5 AQI อุณหภูมิ | SCMC Air Quality');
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
        <JsonLd path="/detail" type="WebPage" name="รายละเอียดคุณภาพอากาศ SCMC Air Quality" />
        {children}
      </body>
    </html>
  );
}
