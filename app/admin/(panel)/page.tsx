import Link from 'next/link';
import { getSiteConfig } from '@/lib/config/store';
import { OFFICIAL_LEVELS } from '@/lib/config/defaults';

export default async function AdminHome() {
  const cfg = await getSiteConfig();
  const enabled = cfg.stations.filter((s) => s.enabled);
  const official = JSON.stringify(cfg.levels) === JSON.stringify(OFFICIAL_LEVELS);
  const custom = cfg.stations.filter((s) => s.advice).length;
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
      <p className="hint">หน้าเว็บจะใช้ค่าที่แก้ภายในราว 1–5 นาที (จอ signage ดึงค่าใหม่ทุกรอบที่ดึงข้อมูล)</p>
    </>
  );
}
