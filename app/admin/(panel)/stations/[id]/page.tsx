import Link from 'next/link';
import { notFound } from 'next/navigation';
import AdviceForm from '@/components/admin/AdviceForm';
import StationForm from '@/components/admin/StationForm';
import { sourceKeys } from '@/lib/air-service';
import { getSiteConfig } from '@/lib/config/store';
import { saveStationAdvice, updateStation } from '../../../actions';

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ created?: string }> };

export default async function StationEditPage({ params, searchParams }: Props) {
  const { id } = await params;
  const { created } = await searchParams;
  const cfg = await getSiteConfig();
  const station = cfg.stations.find((s) => String(s.id) === id);
  if (!station || !station.id) notFound();
  const keysSet = { waqi: !!(await sourceKeys.waqi.get()), openaq: !!(await sourceKeys.openaq.get()) };
  const base = station.isDefault ? '' : '/s/' + station.slug;
  return (
    <>
      <p className="crumbs"><Link href="/admin/stations">← สถานีทั้งหมด</Link></p>
      <h1>{station.name}</h1>
      {created ? <p className="form-ok" role="status">เพิ่มสถานีแล้ว เปิดดูได้ที่ <a href={'/s/' + station.slug} target="_blank" rel="noopener">/s/{station.slug}</a></p> : null}
      <p className="hint">
        หน้าเว็บ: <a href={base || '/'} target="_blank" rel="noopener">{base || '/'}</a> และ{' '}
        <a href={base + '/detail'} target="_blank" rel="noopener">{base + '/detail'}</a>
      </p>
      <div className="card">
        <StationForm action={updateStation} station={station} submit="บันทึกข้อมูลสถานี" keysSet={keysSet} />
      </div>

      <h2>คำแนะนำเฉพาะสถานีนี้</h2>
      <p className="hint">ถ้าไม่ตั้ง สถานีนี้จะใช้ <Link href="/admin/advice">คำแนะนำค่ากลาง</Link></p>
      <AdviceForm
        action={saveStationAdvice}
        levels={cfg.levels}
        initial={station.advice ?? cfg.advice}
        topics={cfg.topics}
        station={{ id: station.id, usesDefault: station.advice === null }}
        preview={station.enabled ? { station: { slug: station.slug, name: station.name }, fallback: cfg.advice } : undefined}
      />
      {!station.enabled ? <p className="hint">สถานีนี้ปิดอยู่ จึงไม่มีพรีวิวหน้าเว็บ (เปิดสถานีก่อนเพื่อดูตัวอย่าง)</p> : null}
    </>
  );
}
