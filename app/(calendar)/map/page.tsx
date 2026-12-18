import type { Metadata } from 'next';
import MapView from '@/components/MapView';
import { buildPageMetadata } from '@/lib/metadata';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  return buildPageMetadata('/map', 'แผนที่สถานีตรวจวัดคุณภาพอากาศ PM2.5 AQI | Air Quality Check by SCMC');
}

// แผนที่ทุกสถานีที่เปิดอยู่
export default function MapPage() {
  return <MapView />;
}
