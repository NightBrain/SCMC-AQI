import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  output: 'standalone',
  poweredByHeader: false,
  agentRules: false,
  // Jenkins ตรวจ TypeScript แยกในขั้นทดสอบแล้ว จึงไม่ตรวจซ้ำตอน build (ใช้ RAM มากจนเครื่องเล็กค้าง) build แบบอื่นยังตรวจตามปกติ
  typescript: { ignoreBuildErrors: process.env.SKIP_BUILD_TYPECHECK === '1' },
  // ไลบรารี PostgreSQL โหลดจาก node_modules ตรง ๆ (ไม่ bundle) เพราะมี optional dependency ที่ bundler หาไม่เจอ
  serverExternalPackages: ['pg'],
  // ลิงก์/บุ๊กมาร์กเดิมที่ชี้ /v2 ยังใช้ได้
  // หลังบ้านห้ามถูกฝังใน iframe ของเว็บอื่น (กัน clickjacking) ส่วนหน้าเว็บสาธารณะยังฝังได้ (จอ signage บางระบบใช้ iframe)
  async headers() {
    const noFrame = [
      { key: 'X-Frame-Options', value: 'DENY' },
      { key: 'Content-Security-Policy', value: "frame-ancestors 'none'" },
    ];
    return [
      { source: '/admin', headers: noFrame },
      { source: '/admin/:path*', headers: noFrame },
    ];
  },
  // เบราว์เซอร์บางตัวขอ /favicon.ico เองเสมอ (หน้า JSON, หน้า error) ใช้ไฟล์ PNG เดียวกัน
  async rewrites() {
    return [{ source: '/favicon.ico', destination: '/favicon.png' }];
  },
  async redirects() {
    return [{ source: '/v2', destination: '/detail', permanent: true }];
  },
};

export default nextConfig;
