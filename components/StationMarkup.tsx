import { notFound } from 'next/navigation';
import { getAirSnapshot } from '@/lib/air-service';
import { AOS_SRC, aosMark, type AosPage } from '@/lib/aos';
import { sourceCredit } from '@/lib/air-sources';
import { findStation, getSiteConfig } from '@/lib/config/store';
import { dustboySlug, getDustboyAir } from '@/lib/dustboy-air';
import { DUSTBOY_CREDIT, SOURCE_LOGOS, sourceKindForLogo } from '@/lib/source-logo';
import { renderStationMarkup } from '@/lib/station-page';
import { isOpenAq, isWaqi } from '@/lib/station-source';

// markup เป็น HTML ดิบ + script ES5 แยก (public/js/*.js) ที่ไม่ขึ้นกับ bundle ของ React/Next
// เพื่อให้จอ signage และเบราว์เซอร์ในแอปรุ่นเก่ายังทำงานได้แม้ bundle ของ Next โหลด/รันไม่ได้
// slug = หน้าของสถานี (/s/<slug>) ไม่ระบุ = สถานีหลัก, dustboy = รหัสสถานี DustBoy (/dustboy/<id>/detail); data-station บอกสคริปต์ว่าดึงข้อมูลสถานีไหน
export default async function StationMarkup({ markup, slug, dustboy, aos }: { markup: string; slug?: string; dustboy?: string; aos: AosPage }) {
  const cfg = await getSiteConfig();
  const air = dustboy && /^\d{1,9}$/.test(dustboy) ? await getDustboyAir(dustboy) : null;
  const station = dustboy ? air?.station : findStation(cfg, slug);
  if (!station) notFound();
  // ชื่อสถานี/หน่วยงานต้นทางจริงอยู่ในข้อมูลที่ดึงมา (รอไม่เกิน 1 วินาที ไม่ได้ = แสดงที่มาแบบทั่วไป)
  const snap = isWaqi(station.sourceUrl) || isOpenAq(station.sourceUrl) ? await getAirSnapshot(station, 1000) : null;
  let html = renderStationMarkup(markup, { levels: cfg.levels, health: cfg.health, topics: cfg.topics, stationName: station.name,
    slug,
    dustboy,
    searchDustboy: !!process.env.DUSTBOY_API_KEY?.trim(),
    credit: dustboy ? { text: DUSTBOY_CREDIT, href: 'https://www.cmuccdc.org' } : sourceCredit(station.sourceUrl, snap?.source),
    // dropdown เลือกสถานี: ส่งเฉพาะสถานีที่เปิดอยู่ (หน้า signage ไม่ใช้ markup ส่วนนี้)
    stations: cfg.stations
      .filter((s) => s.enabled)
      .map((s) => ({ slug: s.slug, name: s.name, lat: s.lat, lng: s.lng, isDefault: s.isDefault, logo: SOURCE_LOGOS[sourceKindForLogo(s.sourceUrl)] })),
    currentSlug: station.slug,
    logo: dustboy ? 'dustboy' : sourceKindForLogo(station.sourceUrl),
  });
  // เครื่อง DustBoy วัดแค่ฝุ่น (บางเครื่องมีอุณหภูมิ/ความชื้น): ซ่อนการ์ดที่ไม่มีทางมีค่าตั้งแต่ต้น (layout-v3.css)
  if (air) html = html.replace('app-wrapper v3', 'app-wrapper v3 is-dustboy' + (air.data.history.some((h) => h.hum !== '-') ? '' : ' no-weather'));
  // AOS โหลดหลังสคริปต์ของหน้า ข้อมูลจึงขึ้นก่อนเสมอ
  const withAos = html.replace('<script src="/js/', () => `<script>${aosMark(aos)}</script>\n    <script src="/js/`) + `<script src="${AOS_SRC}"></script>\n`;
  // สคริปต์ของหน้าแก้ DOM ภายในก่อน React hydrate เสร็จ จึงปิดการเทียบ innerHTML ตอน hydrate
  return (
    <div
      style={{ display: 'contents' }}
      data-station={dustboy ? dustboySlug(dustboy) : (slug ?? '')}
      suppressHydrationWarning
      dangerouslySetInnerHTML={{ __html: withAos }}
    />
  );
}
