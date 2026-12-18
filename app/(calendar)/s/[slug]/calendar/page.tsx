import type { Metadata } from 'next';
import CalendarView from '@/components/CalendarView';
import { buildPageMetadata } from '@/lib/metadata';

export const dynamic = 'force-dynamic';

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<{ month?: string; metric?: string; day?: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  return buildPageMetadata('/s/' + slug + '/calendar', 'ปฏิทินคุณภาพอากาศ PM2.5 AQI รายวัน | Air Quality Check by SCMC', slug);
}

// ปฏิทินคุณภาพอากาศรายวันของสถานี /s/<slug>/calendar (ไม่มีหรือปิดอยู่ = 404)
export default async function StationCalendarPage({ params, searchParams }: Props) {
  const { slug } = await params;
  const { month, metric, day } = await searchParams;
  return <CalendarView slug={slug} month={month} metric={metric} day={day} />;
}
