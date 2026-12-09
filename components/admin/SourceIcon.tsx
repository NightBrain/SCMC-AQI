import type { SourceKind } from '@/lib/station-source';

// โลโก้จริงของแต่ละแหล่งข้อมูล (ไฟล์ใน public/source-logos): CMU = มหาวิทยาลัยเชียงใหม่, air4thai = กรมควบคุมมลพิษ, IQAir
// ความสูงกำหนดด้วย size ความกว้างตามสัดส่วนของโลโก้ (ไม่มีพื้นหลังรอบโลโก้)
const LOGOS: Record<SourceKind, { src: string; alt: string }> = {
  cmu: { src: '/source-logos/cmu.png', alt: 'CMU' },
  air4thai: { src: '/source-logos/air4thai.png', alt: 'Air4Thai' },
  iqair: { src: '/source-logos/iqair.svg', alt: 'IQAir' },
};

export default function SourceIcon({ kind, size = 18 }: { kind: SourceKind; size?: number }) {
  const l = LOGOS[kind];
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={l.src} alt={l.alt} height={size} className={'source-logo logo-' + kind} style={{ height: size, width: 'auto', maxWidth: size * 4 }} />;
}
