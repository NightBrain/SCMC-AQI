import LevelsEditor from '@/components/admin/LevelsEditor';
import { OFFICIAL_LEVELS } from '@/lib/config/defaults';
import { getSiteConfig } from '@/lib/config/store';

export default async function LevelsPage() {
  const cfg = await getSiteConfig();
  return (
    <>
      <h1>ระดับ AQI</h1>
      <p className="banner banner-info">
        ค่าเริ่มต้นคือเกณฑ์ดัชนีคุณภาพอากาศทางการของกรมควบคุมมลพิษ (คพ.) ใช้กับทุกสถานี
        แก้แล้วจะเปลี่ยนสี ช่วงค่า และชื่อระดับในหน้าแรก หน้ารายละเอียด และกล่องเกณฑ์ AQI
      </p>
      <LevelsEditor initial={cfg.levels} official={OFFICIAL_LEVELS} />
    </>
  );
}
