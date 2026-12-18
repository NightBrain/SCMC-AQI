import type { Metadata } from 'next';
import CalendarView from '@/components/CalendarView';
import { buildPageMetadata } from '@/lib/metadata';

export const dynamic = 'force-dynamic';

type Props = { searchParams: Promise<{ month?: string; metric?: string; day?: string }> };

export function generateMetadata(): Promise<Metadata> {
  return buildPageMetadata('/calendar', 'ปฏิทินคุณภาพอากาศ PM2.5 AQI รายวัน | Air Quality Check by SCMC');
}

// ปฏิทินคุณภาพอากาศรายวันของสถานีหลัก (?month=YYYY-MM เลือกเดือน)
export default async function CalendarPage({ searchParams }: Props) {
  const { month, metric, day } = await searchParams;
  return <CalendarView month={month} metric={metric} day={day} />;
}
