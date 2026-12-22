import type { Metadata } from 'next';
import StationMarkup from '@/components/StationMarkup';
import { MARKUP } from '../../../detail/markup-v3';

export const dynamic = 'force-dynamic';

// ไม่ให้ search engine เก็บ: มีหลายร้อยสถานี (เหมือนปฏิทิน DustBoy)
export const metadata: Metadata = {
  title: 'รายละเอียดคุณภาพอากาศสถานี DustBoy | Air Quality Check by SCMC',
  robots: { index: false, follow: false },
};

// หน้ารายละเอียดของสถานี DustBoy: PM2.5 PM10 อุณหภูมิ ความชื้น และกราฟ 24 ชม. (ไม่รู้จักสถานี = 404)
export default async function DustboyDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <StationMarkup aos="detail" markup={MARKUP} dustboy={id} />;
}
