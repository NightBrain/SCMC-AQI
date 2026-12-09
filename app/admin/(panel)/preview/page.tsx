import Link from 'next/link';
import SitePreview from '@/components/admin/SitePreview';
import { getSiteConfig } from '@/lib/config/store';

type Props = { searchParams: Promise<{ station?: string }> };

// ดูหน้าเว็บของแต่ละสถานีตามค่าที่บันทึกแล้ว พร้อมทดลองค่า AQI ทุกระดับ
export default async function PreviewPage({ searchParams }: Props) {
  const { station: slug } = await searchParams;
  const cfg = await getSiteConfig();
  const enabled = cfg.stations.filter((s) => s.enabled);
  const station = enabled.find((s) => s.slug === slug) ?? enabled.find((s) => s.isDefault) ?? enabled[0];
  return (
    <>
      <h1>ตัวอย่างหน้าเว็บ</h1>
      <p className="hint">หน้าเว็บจริงตามค่าที่บันทึกแล้ว กดปุ่มตัวเลขเพื่อดูหน้าตาเมื่อค่า AQI อยู่ในแต่ละระดับ</p>
      {enabled.length > 1 ? (
        <nav className="seg seg-links" aria-label="เลือกสถานี">
          {enabled.map((s) => (
            <Link key={s.slug} href={'/admin/preview?station=' + s.slug} className={s.slug === station?.slug ? 'is-on' : ''}>
              {s.name}
            </Link>
          ))}
        </nav>
      ) : null}
      {station ? (
        <SitePreview key={station.slug} slug={station.slug} config={null} levels={cfg.levels} fitScreen />
      ) : (
        <p className="banner banner-warn">ไม่มีสถานีที่เปิดอยู่</p>
      )}
    </>
  );
}
