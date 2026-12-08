// ค่าที่ผู้ดูแลแก้ได้จากหลังบ้าน (เก็บใน PostgreSQL) และส่งให้หน้าเว็บผ่าน /api/air

/** ระดับ AQI หนึ่งระดับ (มี 5 ระดับเสมอ) */
export type LevelConfig = {
  /** ค่า AQI สูงสุดของระดับ (ระดับสุดท้ายใช้เป็นปลายแถบสเกล ค่าที่เกินยังนับเป็นระดับสุดท้าย) */
  max: number;
  /** สีของระดับ (#RRGGBB) */
  color: string;
  /** สีเข้มของระดับ ใช้กับตัวหนังสือบนพื้นขาว */
  ink: string;
  /** สีตัวหนังสือบนพื้นสีของระดับ */
  onColor: string;
  /** ชื่อเต็ม เช่น "อากาศดีมาก" */
  text: string;
  /** ชื่อสั้นบนแถบสเกล เช่น "ดีมาก" */
  label: string;
};

/** คำแนะนำของหนึ่งระดับ (แถบใต้การ์ด AQI ในหน้า /detail) */
export type Advice = { outdoor: string; mask: string; window: string };

export type Station = {
  id: number;
  slug: string;
  name: string;
  sourceUrl: string;
  enabled: boolean;
  isDefault: boolean;
  sort: number;
  /** คำแนะนำเฉพาะสถานี (null = ใช้ค่ากลาง) */
  advice: Advice[] | null;
};

export type SiteConfig = {
  levels: LevelConfig[];
  advice: Advice[];
  stations: Station[];
  /**
   * 'db' = อ่านจากฐานข้อมูลได้
   * 'stale' = DB ล่ม ใช้ค่าล่าสุดที่เคยอ่านได้ (สถานีที่เพิ่มไว้ยังเปิดได้)
   * 'default' = ใช้ค่าในโค้ด (ไม่ได้ตั้ง DB หรือ DB ล่มตั้งแต่เริ่ม process)
   */
  source: 'db' | 'stale' | 'default';
  error?: string;
};

/** ส่วนที่ส่งให้หน้าเว็บ (ไม่มี URL ต้นทางของสถานี) */
export type PublicConfig = {
  station: { slug: string; name: string };
  levels: LevelConfig[];
  advice: Advice[];
};

export const LEVEL_COUNT = 5;
