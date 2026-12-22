import type { Metadata } from 'next';
import StationMarkup from '@/components/StationMarkup';
import { buildPageMetadata } from '@/lib/metadata';
// เลย์เอาต์ใหม่ (v3) — ย้อนกลับ: เปลี่ยนเป็น '../../../detail/markup'
import { MARKUP } from '../../../detail/markup-v3';

export const dynamic = 'force-dynamic';

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  return buildPageMetadata('/s/' + slug + '/detail', 'รายละเอียดคุณภาพอากาศ PM2.5 AQI อุณหภูมิ | Air Quality Check by SCMC', slug);
}

// หน้ารายละเอียดของสถานี /s/<slug>/detail (ไม่มีหรือปิดอยู่ = 404)
export default async function StationDetailPage({ params }: Props) {
  const { slug } = await params;
  return <StationMarkup aos="detail" markup={MARKUP} slug={slug} />;
}
