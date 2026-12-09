import { notFound } from 'next/navigation';
import { sourceCredit } from '@/lib/air-sources';
import { findStation, getSiteConfig } from '@/lib/config/store';
import { renderStationMarkup } from '@/lib/station-page';

// markup เป็น HTML ดิบ + script ES5 แยก (public/js/*.js) ที่ไม่ขึ้นกับ bundle ของ React/Next
// เพื่อให้จอ signage และเบราว์เซอร์ในแอปรุ่นเก่ายังทำงานได้แม้ bundle ของ Next โหลด/รันไม่ได้
// slug = หน้าของสถานี (/s/<slug>) ไม่ระบุ = สถานีหลัก; data-station บอกสคริปต์ว่าดึงข้อมูลสถานีไหน
export default async function StationMarkup({ markup, slug }: { markup: string; slug?: string }) {
  const cfg = await getSiteConfig();
  const station = findStation(cfg, slug);
  if (!station) notFound();
  const html = renderStationMarkup(markup, { levels: cfg.levels, health: cfg.health, topics: cfg.topics, stationName: station.name,
    slug,
    credit: sourceCredit(station.sourceUrl),
    // dropdown เลือกสถานี: ส่งเฉพาะสถานีที่เปิดอยู่ (หน้า signage ไม่ใช้ markup ส่วนนี้)
    stations: cfg.stations
      .filter((s) => s.enabled)
      .map((s) => ({ slug: s.slug, name: s.name, lat: s.lat, lng: s.lng, isDefault: s.isDefault })),
    currentSlug: station.slug,
  });
  // สคริปต์ของหน้าแก้ DOM ภายในก่อน React hydrate เสร็จ จึงปิดการเทียบ innerHTML ตอน hydrate
  return (
    <div
      style={{ display: 'contents' }}
      data-station={slug ?? ''}
      suppressHydrationWarning
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
