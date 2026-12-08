import StationMarkup from '@/components/StationMarkup';
import { MARKUP } from './markup';

// ไม่ให้ cache HTML ยาว (reverse proxy จะเสิร์ฟ HTML เก่าหลัง redeploy / หลังแก้ค่าในหลังบ้าน)
export const dynamic = 'force-dynamic';

// หน้ารายละเอียดของสถานีหลัก
export default function DashboardPage() {
  return <StationMarkup markup={MARKUP} />;
}
