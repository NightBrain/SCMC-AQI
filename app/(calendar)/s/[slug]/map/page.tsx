import type { Metadata } from 'next';
import MapView from '@/components/MapView';
import { buildPageMetadata } from '@/lib/metadata';

export const dynamic = 'force-dynamic';

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  return buildPageMetadata('/s/' + slug + '/map', 'แผนที่สถานีตรวจวัดคุณภาพอากาศ PM2.5 AQI | Air Quality Check by SCMC', slug);
}

// แผนที่ทุกสถานี เปิดมาที่หมุดของสถานีนี้ (ไม่มีหรือปิดอยู่ = 404)
export default async function StationMapPage({ params }: Props) {
  const { slug } = await params;
  return <MapView slug={slug} />;
}
