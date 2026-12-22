import { getDustboyService } from '@/lib/dustboy';

export const dynamic = 'force-dynamic';

// GET /api/dustboy: สถานี DustBoy ทั้งหมดพร้อมค่าล่าสุด (หน้าแผนที่ดึงหลังเปิดหน้า)
// ไม่ได้ตั้ง DUSTBOY_API_KEY = รายการว่าง แผนที่แสดงเฉพาะสถานีในหลังบ้านเหมือนเดิม
export async function GET() {
  const r = await getDustboyService().get();
  const headers: Record<string, string> = { 'Cache-Control': 'no-store' };
  if (r.state === 'error') return Response.json({ status: 'error' }, { status: 502, headers });
  if (r.state === 'ok' && r.stale) headers['X-Air-Stale'] = '1';
  return Response.json({ status: 'success', stations: r.state === 'ok' ? r.stations : [] }, { headers });
}
