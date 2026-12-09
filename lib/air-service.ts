import { createAirService, UPSTREAM_URL, type AirData } from './air-server';
import type { HeldAvg, HourlyRow } from './air-window';
import { getRepo } from './config/store';
import { createKeyStore, type KeyProvider } from './source-keys';

type Service = ReturnType<typeof createAirService>;
type StationSource = { slug: string; sourceUrl: string };

// service หนึ่งตัวต่อสถานี (key = slug) ทั้ง process: route handler กับหน้าเว็บใช้ cache เดียวกัน
// ผูกกับ globalThis เพราะ Next อาจโหลดโมดูลนี้ซ้ำแยกกันระหว่าง route กับ page
const g = globalThis as unknown as { __airServices?: Map<string, { url: string; svc: Service }> };

// ที่เก็บค่าเฉลี่ย 24 ชม. รอบ 07:00 ของสถานี (ตาราง app_settings) ไม่มีฐานข้อมูล = ไม่คงค่าข้ามการ restart (ยังคงในหน่วยความจำ)
type SettingsRepo = { getSetting(key: string): Promise<unknown>; setSetting(key: string, value: unknown): Promise<void> };
function heldStore(slug: string) {
  const key = 'avg0700:' + slug;
  const repo = (): SettingsRepo | null => {
    const r = getRepo() as unknown as Partial<SettingsRepo> | null;
    return r && typeof r.getSetting === 'function' && typeof r.setSetting === 'function' ? (r as SettingsRepo) : null;
  };
  return {
    async load(): Promise<HeldAvg | null> {
      const v = (await repo()?.getSetting(key)) as Partial<HeldAvg> | null | undefined;
      if (!v || typeof v.day !== 'string' || typeof v.avg !== 'number' || typeof v.n !== 'number') return null;
      return { day: v.day, avg: v.avg, n: v.n, ...(typeof v.at === 'string' ? { at: v.at } : {}), ...(typeof v.src === 'string' ? { src: v.src } : {}) };
    },
    async save(h: HeldAvg): Promise<void> {
      await repo()?.setSetting(key, h);
    },
  };
}

// ค่า PM2.5 รายชั่วโมงที่สะสมเอง (เฉพาะต้นทางที่ไม่มีประวัติ) เก็บ 48 ชม.ล่าสุดต่อสถานี
function hourlyStore(slug: string) {
  const key = 'hourly:' + slug;
  const repo = (): SettingsRepo | null => {
    const r = getRepo() as unknown as Partial<SettingsRepo> | null;
    return r && typeof r.getSetting === 'function' && typeof r.setSetting === 'function' ? (r as SettingsRepo) : null;
  };
  return {
    async load(): Promise<{ src: string; rows: HourlyRow[] } | null> {
      const v = (await repo()?.getSetting(key)) as { src?: unknown; rows?: unknown } | null | undefined;
      if (!v || typeof v.src !== 'string' || !Array.isArray(v.rows)) return null;
      const rows = (v.rows as Array<Partial<HourlyRow>>).filter((r) => typeof r?.timestamp === 'string' && typeof r?.pm25 === 'number') as HourlyRow[];
      return { src: v.src, rows };
    },
    async save(b: { src: string; rows: HourlyRow[] }): Promise<void> {
      await repo()?.setSetting(key, b);
    },
  };
}

export const sourceKeys: Record<KeyProvider, ReturnType<typeof createKeyStore>> = {
  waqi: createKeyStore(() => getRepo(), 'waqi'),
  openaq: createKeyStore(() => getRepo(), 'openaq'),
};

/** ล้าง cache ของทุกสถานี (ใช้หลังเปลี่ยน API key เพื่อให้ดึงใหม่ทันที) */
export function resetAirServices(): void {
  g.__airServices?.clear();
}

const DEFAULT_SOURCE: StationSource = { slug: 'cmu', sourceUrl: UPSTREAM_URL };

export function getAirService(station: StationSource = DEFAULT_SOURCE): Service {
  if (!g.__airServices) g.__airServices = new Map();
  const hit = g.__airServices.get(station.slug);
  // URL ของสถานีถูกแก้ในหลังบ้าน: เริ่ม service ใหม่ (ไม่ใช้ข้อมูลค้างจาก URL เดิม)
  if (hit && hit.url === station.sourceUrl) return hit.svc;
  const svc = createAirService({ url: station.sourceUrl, held: heldStore(station.slug), hourly: hourlyStore(station.slug), apiKey: (p) => sourceKeys[p].get() });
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
