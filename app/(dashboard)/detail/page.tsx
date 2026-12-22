import StationMarkup from '@/components/StationMarkup';
// เลย์เอาต์ใหม่ (v3) — ย้อนกลับ: เปลี่ยนเป็น './markup'
import { MARKUP } from './markup-v3';

// ไม่ให้ cache HTML ยาว (reverse proxy จะเสิร์ฟ HTML เก่าหลัง redeploy / หลังแก้ค่าในหลังบ้าน)
export const dynamic = 'force-dynamic';

// หน้ารายละเอียดของสถานีหลัก
export default function DashboardPage() {
  return <StationMarkup aos="detail" markup={MARKUP} />;
}
