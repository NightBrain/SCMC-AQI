// ตัวกลางของแผนที่: StationMap คุยกับแผนที่ผ่าน interface นี้ จะเป็น Google Maps หรือ Leaflet (OpenStreetMap) ก็ได้
// หมุด/ตัวการ์ตูน StationMap สร้างเป็น HTML เอง แผนที่แค่วางไว้ที่พิกัด

export const WIDE = 700; // กล่องแผนที่กว้างเท่านี้ขึ้นไป: แผงอยู่ซ้ายของแผนที่ ไม่งั้นอยู่ล่าง
export const ZOOM_IN = 13;
export const LOCATE_ZOOM = 17; // ตำแหน่งของฉัน: ซูมระดับถนน/ซอย เห็นรอบตัวชัด
export const DOT_NUM_ZOOM = 10; // สถานี DustBoy: มุมกว้างเป็นจุดสีเล็ก ซูมถึงระดับนี้จึงขยายและแสดงตัวเลข

export type PinSpec = {
  slug: string;
  name: string;
  lat: number;
  lng: number;
  el: HTMLElement; // หมุด (span.map-pin) ที่ StationMap สร้าง
};

export type EngineOptions = {
  pins: PinSpec[];
  onPin: (slug: string) => void;
};

export interface MapEngine {
  // วางจุดของสถานี DustBoy (หลักร้อยถึงพันจุด) ไว้ใต้หมุดหลัก เรียกครั้งเดียว
  addDots(dots: PinSpec[], onDot: (slug: string) => void): void;
  // เลื่อนกล้องไปที่สถานี (ซูมเข้าถ้ายังอยู่มุมกว้าง) ให้หมุดอยู่กลางพื้นที่ที่ไม่ถูกแผงสถานีบัง
  focus(lat: number, lng: number, animate: boolean): void;
  // วาง/ย้ายตัวการ์ตูนตำแหน่งผู้ใช้ แล้วบินไปที่นั่น
  showMe(lat: number, lng: number, el: HTMLElement, size: [number, number], anchor: [number, number]): void;
  destroy(): void;
}

// จุดศูนย์กลางใหม่ (หน่วยพิกเซลที่ระดับซูมเป้าหมาย): จอกว้าง = เลื่อนไปทางขวาของแผงซ้าย, จอแคบ = เลื่อนขึ้นเหนือ bottom sheet
export function panelOffset(w: number, h: number): [number, number] {
  return w >= WIDE ? [-(Math.min(w * 0.4, 360) / 2 + 8), 0] : [0, h * 0.24];
}

// ขอบที่ถูกหัวเว็บ/แถบด้านล่างลอยบังอยู่ ไม่ให้ประเทศไทยไปซ่อนใต้ของพวกนั้นตอนเปิดหน้า
export function startPadding(w: number) {
  const wide = w >= WIDE;
  return wide ? { top: 96, left: 60, right: 60, bottom: 72 } : { top: 112, left: 36, right: 36, bottom: 130 };
}
