import Link from 'next/link';
import { getAirService } from '@/lib/air-service';
import { getAqiLevelIndex } from '@/lib/aqi-levels';
import { OFFICIAL_LEVELS } from '@/lib/config/defaults';
import { getSiteConfig } from '@/lib/config/store';
import type { Station } from '@/lib/config/types';
import StatusTable, { type StatusRow } from '@/components/admin/StatusTable';

type Status = { aqi: number; ts: string; state: 'ok' | 'stale' } | { state: 'error' };

// ข้อมูลล่าสุดของสถานี (ใช้ cache เดียวกับหน้าเว็บ) รอไม่เกิน 3 วินาทีต่อสถานี
async function stationStatus(st: Station): Promise<Status> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const timeout = new Promise<null>((r) => (timer = setTimeout(() => r(null), 3000)));
    const res = await Promise.race([getAirService(st).get(), timeout]);
    if (!res) return { state: 'error' };
    const aqi = Number(res.payload.data.aqi);
    return { aqi, ts: String(res.payload.data.timestamp || ''), state: res.stale ? 'stale' : 'ok' };
  } catch {
    return { state: 'error' };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export default async function AdminHome() {
  const cfg = await getSiteConfig();
  const enabled = cfg.stations.filter((s) => s.enabled);
  const official = JSON.stringify(cfg.levels) === JSON.stringify(OFFICIAL_LEVELS);
  const custom = cfg.stations.filter((s) => s.advice).length;
  const statuses = await Promise.all(enabled.map(stationStatus));
  const rows: StatusRow[] = enabled.map((s, i) => {
    const st = statuses[i];
    const aqi = st.state !== 'error' && Number.isFinite(st.aqi) ? st.aqi : null;
    return {
      id: s.id,
      slug: s.slug,
      name: s.name,
      isDefault: s.isDefault,
      state: st.state,
      aqi,
      level: aqi !== null ? getAqiLevelIndex(aqi, cfg.levels) : null,
      ts: st.state !== 'error' ? st.ts : '',
    };
  });

  return (
    <>
      <h1>ภาพรวม</h1>
      <div className="tiles">
        <Link href="/admin/stations" className="card tile">
          <b>{enabled.length}</b>
          <span>สถานีที่เปิดอยู่ (ทั้งหมด {cfg.stations.length})</span>
        </Link>
        <Link href="/admin/levels" className="card tile">
          <span className="tile-scale">
            {cfg.levels.map((l, i) => (
              <i key={i} style={{ background: l.color }} />
            ))}
          </span>
          <span>{official ? 'ระดับ AQI ตรงกับเกณฑ์ทางการ คพ.' : 'ระดับ AQI ถูกปรับจากเกณฑ์ทางการ'}</span>
        </Link>
        <Link href="/admin/advice" className="card tile">
          <b>{custom}</b>
          <span>สถานีที่ตั้งคำแนะนำของตัวเอง</span>
        </Link>
      </div>

      <h2>สถานะสถานี</h2>
      <StatusTable rows={rows} levels={cfg.levels} />
      <p className="hint">หน้าเว็บจะใช้ค่าที่แก้ภายในราว 1–5 นาที (จอ signage ดึงค่าใหม่ทุกรอบที่ดึงข้อมูล)</p>
    </>
  );
}
