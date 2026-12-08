import type { Metadata } from 'next';
import StationMarkup from '@/components/StationMarkup';
import { buildPageMetadata } from '@/lib/metadata';
import { MARKUP } from '../../../detail/markup';

export const dynamic = 'force-dynamic';

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  return buildPageMetadata('/s/' + slug + '/detail', 'รายละเอียดคุณภาพอากาศ PM2.5 AQI อุณหภูมิ | SCMC Air Quality', slug);
}

// หน้ารายละเอียดของสถานี /s/<slug>/detail (ไม่มีหรือปิดอยู่ = 404)
export default async function StationDetailPage({ params }: Props) {
  const { slug } = await params;
  return <StationMarkup markup={MARKUP} slug={slug} />;
}
