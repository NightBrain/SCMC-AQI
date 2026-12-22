// โลโก้แหล่งข้อมูลของสถานี (ไฟล์ใน public/source-logos) ใช้ร่วมกันระหว่างหน้าเว็บกับหลังบ้าน
// แสดงหน้าชื่อสถานีทุกที่: หัวหน้ารายละเอียด ท้ายหน้าแรก หัวปฏิทิน และรายการ/การ์ดบนแผนที่
import { sourceInfo, type SourceKind } from './station-source';

export const SOURCE_LOGOS: Record<SourceKind, { src: string; alt: string }> = {
  // สถานีแหล่ง CMU (API ของ ACAIR ศูนย์วิชาการด้านมลพิษทางอากาศ มช.) ใช้สัญลักษณ์ ACAIR
  cmu: { src: '/source-logos/acair.png', alt: 'ACAIR' },
  air4thai: { src: '/source-logos/air4thai.png', alt: 'Air4Thai' },
  waqi: { src: '/source-logos/waqi.png', alt: 'WAQI' },
  openaq: { src: '/source-logos/openaq.svg', alt: 'OpenAQ' },
};

export const DUSTBOY_LOGO = { src: '/source-logos/dustboy.png', alt: 'DustBoy' };
/** ข้อความที่มา (เงื่อนไขการใช้ API ของ CCDC) */
export const DUSTBOY_CREDIT = 'ข้อมูลจากเครื่องตรวจวัดคุณภาพอากาศ DustBoy ศูนย์ข้อมูลการเปลี่ยนแปลงสภาพภูมิอากาศ มช. (CCDC CMU)';

/** ชนิดแหล่งข้อมูลจาก URL ต้นทางของสถานี (โดเมน air4thai / WAQI / OpenAQ ที่เหลือ = API รูปแบบ CMU) */
export function sourceKindForLogo(url: string | undefined): SourceKind {
  return url ? sourceInfo(url).kind : 'cmu';
}

/** <img> โลโก้สำหรับ markup ดิบ (ค่าทั้งหมดมาจากตารางด้านบน ไม่ได้มาจากผู้ใช้) */
export function sourceLogoHtml(kind: SourceKind | 'dustboy'): string {
  const l = kind === 'dustboy' ? DUSTBOY_LOGO : SOURCE_LOGOS[kind];
  return '<img class="station-logo logo-' + kind + '" src="' + l.src + '" alt="' + l.alt + '">';
}
