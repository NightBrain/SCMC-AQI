import LevelsEditor from '@/components/admin/LevelsEditor';
import { OFFICIAL_LEVELS, officialHealth } from '@/lib/config/defaults';
import { findStation, getSiteConfig, publicConfig } from '@/lib/config/store';

export default async function LevelsPage() {
  const cfg = await getSiteConfig();
  const pub = publicConfig(cfg, findStation(cfg)!);
  return (
    <>
      <h1>ระดับ AQI</h1>
      <p className="banner banner-info">
        ค่าเริ่มต้นคือเกณฑ์ดัชนีคุณภาพอากาศทางการของกรมควบคุมมลพิษ (คพ.) ใช้กับทุกสถานี
        แก้แล้วจะเปลี่ยนสี ช่วงค่า ชื่อระดับ และคำอธิบายในกล่องเกณฑ์ AQI (ปุ่ม i) ของหน้าแรกและหน้ารายละเอียด
      </p>
      <LevelsEditor initial={cfg.levels} official={OFFICIAL_LEVELS} initialHealth={cfg.health} officialHealth={officialHealth()} station={pub.station} advice={pub.advice} topics={pub.topics} />
    </>
  );
}
