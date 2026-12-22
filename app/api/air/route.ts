import { getAirService } from '@/lib/air-service';
import { dustboyIdOf, getDustboyAir } from '@/lib/dustboy-air';
import { findStation, getSiteConfig, publicConfig } from '@/lib/config/store';

export const dynamic = 'force-dynamic';

// GET /api/air?station=<slug> (ไม่ระบุ = สถานีหลัก, dustboy-<id> = สถานี DustBoy)
// ตอบข้อมูลของสถานี + config (ชื่อสถานี, ระดับ AQI, คำแนะนำ) ให้หน้าเว็บใช้แทนค่าที่ bundle ไว้
export async function GET(req: Request) {
  const slug = new URL(req.url).searchParams.get('station');
  const cfg = await getSiteConfig();
  const station = findStation(cfg, slug);
  const dustboy = station ? null : dustboyIdOf(slug);
  const air = dustboy ? await getDustboyAir(dustboy) : null;
  if (air) {
    const headers: Record<string, string> = { 'Cache-Control': 'no-store' };
    if (air.stale) headers['X-Air-Stale'] = '1';
    return Response.json({ status: 'success', data: air.data, config: publicConfig(cfg, air.station) }, { headers });
  }
  if (!station) {
    return Response.json({ status: 'error', error: 'station not found' }, { status: 404, headers: { 'Cache-Control': 'no-store' } });
  }
  const result = await getAirService(station).get();
  if (!result) {
    return Response.json(
      { status: 'error' },
      { status: 502, headers: { 'Cache-Control': 'no-store' } },
    );
  }
  const headers: Record<string, string> = { 'Cache-Control': 'no-store' };
  if (result.stale) headers['X-Air-Stale'] = '1';
  return Response.json({ ...result.payload, config: publicConfig(cfg, station) }, { headers });
}
