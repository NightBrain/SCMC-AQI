import Link from 'next/link';
import AdviceForm from '@/components/admin/AdviceForm';
import { getSiteConfig } from '@/lib/config/store';
import { saveAdvice } from '../../actions';

export default async function AdvicePage() {
  const cfg = await getSiteConfig();
  const custom = cfg.stations.filter((s) => s.advice);
  // พรีวิวสถานีที่ใช้ค่ากลางอยู่ (ถ้าทุกสถานีตั้งเอง ใช้สถานีหลักและบอกไว้)
  const enabled = cfg.stations.filter((s) => s.enabled);
  const target = enabled.find((s) => s.isDefault && !s.advice) ?? enabled.find((s) => !s.advice) ?? enabled.find((s) => s.isDefault) ?? enabled[0];
  return (
    <>
      <h1>คำแนะนำค่ากลาง</h1>
      <p className="hint">
        ข้อความในแถบใต้การ์ด AQI ของหน้ารายละเอียด ตั้งหัวข้อได้ 1–3 หัวข้อ (ชื่อ ไอคอน) ใช้กับทุกสถานี ข้อความค่ากลางใช้กับสถานีที่ไม่ได้ตั้งเอง
      </p>
      <AdviceForm
        action={saveAdvice}
        levels={cfg.levels}
        initial={cfg.advice}
        topics={cfg.topics}
        editTopics
        preview={target ? {
          station: { slug: target.slug, name: target.name },
          fallback: cfg.advice,
          note: target.advice ? 'ทุกสถานีตั้งคำแนะนำเอง พรีวิวนี้แสดงค่ากลางบน ' + target.name + ' ให้ดูเท่านั้น' : null,
        } : undefined}
      />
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
