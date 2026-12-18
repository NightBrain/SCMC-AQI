import { SOURCE_LOGOS as LOGOS } from '@/lib/source-logo';
import type { SourceKind } from '@/lib/station-source';

// โลโก้จริงของแต่ละแหล่งข้อมูล (ไฟล์ใน public/source-logos): CMU = มหาวิทยาลัยเชียงใหม่, air4thai = กรมควบคุมมลพิษ, WAQI, OpenAQ
// ความสูงกำหนดด้วย size ความกว้างตามสัดส่วนของโลโก้ (ไม่มีพื้นหลังรอบโลโก้)

export default function SourceIcon({ kind, size = 18 }: { kind: SourceKind; size?: number }) {
  const l = LOGOS[kind];
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={l.src} alt={l.alt} height={size} className={'source-logo logo-' + kind} style={{ height: size, width: 'auto', maxWidth: size * 4 }} />;
}
