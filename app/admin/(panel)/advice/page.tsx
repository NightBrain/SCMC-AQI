import Link from 'next/link';
import AdviceForm from '@/components/admin/AdviceForm';
import { getSiteConfig } from '@/lib/config/store';
import { saveAdvice } from '../../actions';

export default async function AdvicePage() {
  const cfg = await getSiteConfig();
  const custom = cfg.stations.filter((s) => s.advice);
  return (
    <>
      <h1>คำแนะนำค่ากลาง</h1>
      <p className="hint">
        ข้อความในแถบ กิจกรรมกลางแจ้ง / หน้ากากอนามัย / การระบายอากาศ ใต้การ์ด AQI ของหน้ารายละเอียด ใช้กับทุกสถานีที่ไม่ได้ตั้งเอง
      </p>
      <div className="card">
        <AdviceForm action={saveAdvice} levels={cfg.levels} initial={cfg.advice} />
      </div>
      {custom.length ? (
        <>
          <h2>สถานีที่ตั้งคำแนะนำเอง</h2>
          <ul className="link-list">
            {custom.map((s) => (
              <li key={s.id}>
                <Link href={'/admin/stations/' + s.id}>{s.name}</Link>
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </>
  );
}
