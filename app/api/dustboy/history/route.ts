import { getDustboyHistory } from '@/lib/dustboy-history';

export const dynamic = 'force-dynamic';

const headers = { 'Cache-Control': 'no-store' };

function idOf(req: Request): string | null {
  const id = new URL(req.url).searchParams.get('id') ?? '';
  return /^\d{1,9}$/.test(id) ? id : null;
}

// GET = ดูสถานะข้อมูลย้อนหลังของสถานี DustBoy, POST = เริ่มดึงถ้ายังไม่มีหรือเก่า
// แยกเป็น POST เพื่อไม่ให้บอตที่ไล่เปิดลิงก์ใช้โควตาของ CCDC จนหมด
export async function GET(req: Request) {
  const id = idOf(req);
  if (!id) return Response.json({ state: 'error' }, { status: 400, headers });
  return Response.json(await getDustboyHistory().state(id), { headers });
}

export async function POST(req: Request) {
  const id = idOf(req);
  if (!id) return Response.json({ state: 'error' }, { status: 400, headers });
  return Response.json(await getDustboyHistory().start(id), { headers });
}
