import { createAirService, UPSTREAM_URL, type AirData } from './air-server';

type Service = ReturnType<typeof createAirService>;
type StationSource = { slug: string; sourceUrl: string };

// service หนึ่งตัวต่อสถานี (key = slug) ทั้ง process: route handler กับหน้าเว็บใช้ cache เดียวกัน
// ผูกกับ globalThis เพราะ Next อาจโหลดโมดูลนี้ซ้ำแยกกันระหว่าง route กับ page
const g = globalThis as unknown as { __airServices?: Map<string, { url: string; svc: Service }> };

const DEFAULT_SOURCE: StationSource = { slug: 'cmu', sourceUrl: UPSTREAM_URL };

export function getAirService(station: StationSource = DEFAULT_SOURCE): Service {
  if (!g.__airServices) g.__airServices = new Map();
  const hit = g.__airServices.get(station.slug);
  // URL ของสถานีถูกแก้ในหลังบ้าน: เริ่ม service ใหม่ (ไม่ใช้ข้อมูลค้างจาก URL เดิม)
  if (hit && hit.url === station.sourceUrl) return hit.svc;
  const svc = createAirService({ url: station.sourceUrl });
  g.__airServices.set(station.slug, { url: station.sourceUrl, svc });
  return svc;
}

// ข้อมูลล่าสุดสำหรับ metadata: รอไม่เกิน waitMs เพื่อไม่ให้หน้าโหลดช้าตอนต้นทางล่ม (เกินเวลาให้ใช้ข้อความคงที่)
export async function getAirSnapshot(station?: StationSource, waitMs = 1500): Promise<AirData | null> {
  try {
    var timer: ReturnType<typeof setTimeout> | undefined;
    var timeout = new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), waitMs);
    });
    var result = await Promise.race([getAirService(station).get(), timeout]);
    if (timer) clearTimeout(timer);
    return result ? result.payload.data : null;
  } catch {
    return null;
  }
}
