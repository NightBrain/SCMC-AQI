import type { Metadata } from 'next';
import StationMarkup from '@/components/StationMarkup';
import { buildPageMetadata } from '@/lib/metadata';
import { MARKUP } from '../../markup';

export const dynamic = 'force-dynamic';

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  return buildPageMetadata('/s/' + slug, 'คุณภาพอากาศวันนี้ (AQI) | Air Quality Check by SCMC', slug);
}

// จอ signage ของสถานี /s/<slug> (ไม่มีหรือปิดอยู่ = 404)
export default async function StationSignagePage({ params }: Props) {
  const { slug } = await params;
  return <StationMarkup aos="home" markup={MARKUP} slug={slug} />;
}
