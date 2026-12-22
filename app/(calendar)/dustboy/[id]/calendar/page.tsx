import type { Metadata } from 'next';
import CalendarView from '@/components/CalendarView';

export const dynamic = 'force-dynamic';

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ month?: string; metric?: string; day?: string }> };

// ไม่ให้ search engine เก็บ: มีหลายร้อยสถานี และข้อมูลจะมีเฉพาะสถานีที่มีคนเลือกดู
export const metadata: Metadata = {
  title: 'ปฏิทินคุณภาพอากาศสถานี DustBoy | Air Quality Check by SCMC',
  robots: { index: false, follow: false },
};

// ปฏิทินรายวันย้อนหลังสูงสุด 5 ปีของสถานี DustBoy (ไม่รู้จักสถานี = 404)
export default async function DustboyCalendarPage({ params, searchParams }: Props) {
  const { id } = await params;
  const { month, metric, day } = await searchParams;
  return <CalendarView dustboy={id} month={month} metric={metric} day={day} />;
}
