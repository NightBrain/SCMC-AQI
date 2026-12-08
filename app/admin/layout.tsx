import type { Metadata } from 'next';
import { Prompt } from 'next/font/google';
import './admin.css';

const prompt = Prompt({
  weight: ['400', '500', '600', '700'],
  subsets: ['thai', 'latin'],
  display: 'swap',
  variable: '--font-prompt',
});

// หลังบ้านไม่ให้ search engine เก็บ
export const metadata: Metadata = {
  title: 'หลังบ้าน | SCMC Air Quality',
  robots: { index: false, follow: false },
};

export const dynamic = 'force-dynamic';

export default function AdminRootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="th" className={prompt.variable}>
      <body className="admin">{children}</body>
    </html>
  );
}
