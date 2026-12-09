import { publicConfig } from '@/lib/config/store';
import { loadMonth } from '@/lib/history/month';

export const dynamic = 'force-dynamic';

// GET /api/history?station=<slug>&month=YYYY-MM (ไม่ระบุสถานี = สถานีหลัก, ไม่ระบุเดือน = เดือนนี้)
// ตอบค่ารายวันของสถานีในเดือนนั้น + config (ระดับ AQI) ให้หน้าเว็บ/ผู้ใช้ API นำไปใช้
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const headers = { 'Cache-Control': 'no-store' };
  let data;
  try {
    data = await loadMonth(q.get('station'), q.get('month'));
  } catch {
    return Response.json({ status: 'error', error: 'history unavailable' }, { status: 503, headers });
  }
  if (!data) return Response.json({ status: 'error', error: 'station not found' }, { status: 404, headers });
  return Response.json(
    { status: 'success', month: data.month, firstDay: data.firstDay, days: data.days, config: publicConfig(data.cfg, data.station) },
    { headers },
  );
}
