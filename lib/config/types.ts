// ค่าที่ผู้ดูแลแก้ได้จากหลังบ้าน (เก็บใน PostgreSQL) และส่งให้หน้าเว็บผ่าน /api/air

/** ระดับ AQI หนึ่งระดับ (จำนวนระดับตั้งได้ MIN_LEVELS–MAX_LEVELS เรียงตามค่าสูงสุดจากน้อยไปมาก) */
export type LevelConfig = {
  /** รหัสคงที่ของระดับ ใช้จับคู่คำแนะนำเมื่อเพิ่ม/ลบระดับ (ข้อมูลเก่าที่ไม่มีได้ l1, l2, … ตามลำดับ) */
  id: string;
  /** หน้าตาของระดับ 0–4: ยิ้มกว้าง / ยิ้ม / เฉย / เศร้า / ตาไขว้ (0–2 = หน้ายิ้มบนจอ signage) */
  face: number;
  /** ค่า AQI สูงสุดของระดับ (ระดับสุดท้ายใช้เป็นปลายแถบสเกล ค่าที่เกินยังนับเป็นระดับสุดท้าย) */
  max: number;
  /** สีของระดับ (#RRGGBB) */
  color: string;
  /** สีเข้มของระดับ ใช้กับตัวหนังสือบนพื้นขาว */
  ink: string;
  /** สีตัวหนังสือบนพื้นสีของระดับ */
  onColor: string;
  /** ชื่อเต็ม เช่น "คุณภาพอากาศดีมาก" */
  text: string;
  /** ชื่อสั้นบนแถบสเกล เช่น "ดีมาก" */
  label: string;
};

/** คำอธิบายของหนึ่งระดับในกล่องเกณฑ์ AQI (ปุ่ม i): ชื่ออังกฤษ และคำแนะนำด้านสุขภาพของแต่ละกลุ่ม (ข้อละบรรทัด ว่างได้) */
export type LevelHealth = { en: string; all: string[]; gen: string[]; risk: string[] };

/** คำแนะนำของหนึ่งระดับ (แถบใต้การ์ด AQI ในหน้า /detail): รหัสหัวข้อ → ข้อความ */
export type Advice = Record<string, string>;

/** หัวข้อคำแนะนำ (คอลัมน์ในแถบใต้การ์ด AQI) ตั้งได้ MIN_TOPICS–MAX_TOPICS หัวข้อ */
export type AdviceTopic = {
  /** รหัสคงที่ ใช้เป็น key ใน Advice (ค่าเริ่มต้น outdoor / mask / window) */
  id: string;
  title: string;
  /** key ใน TOPIC_ICONS */
  icon: string;
};

export type Station = {
  id: number;
  slug: string;
  name: string;
  sourceUrl: string;
  enabled: boolean;
  isDefault: boolean;
  sort: number;
  /** พิกัดสถานี (ใช้หาสถานีที่ใกล้ผู้ดูที่สุด) null = ไม่ระบุ */
  lat: number | null;
  lng: number | null;
  /** คำแนะนำเฉพาะสถานี (null = ใช้ค่ากลาง) */
  advice: Advice[] | null;
};

export type SiteConfig = {
  levels: LevelConfig[];
  health: LevelHealth[];
  advice: Advice[];
  topics: AdviceTopic[];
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
  /** ไม่มีใน config ที่แคชไว้จากเวอร์ชันก่อน (ใช้หัวข้อเริ่มต้น) */
  topics?: AdviceTopic[];
  /** ไม่มีใน config ที่แคชไว้จากเวอร์ชันก่อน (ใช้ค่าทางการแทน) */
  health?: LevelHealth[];
};

/** จำนวนระดับของเกณฑ์ทางการ (ค่าเริ่มต้น) */
export const LEVEL_COUNT = 5;
export const MIN_LEVELS = 2;
export const MAX_LEVELS = 10;
export const FACE_COUNT = 5;
export const MIN_TOPICS = 1;
export const MAX_TOPICS = 3;
