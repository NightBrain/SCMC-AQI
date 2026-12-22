// บันทึกทุกครั้งที่ระบบเรียก API ของ CCDC และสรุปการใช้โควตารายชั่วโมงสำหรับหลังบ้าน
// โควตาเป็นของบัญชี (key) ไม่ใช่ของเครื่อง: ที่นับได้คือเฉพาะที่ระบบนี้เรียกเอง

/** บัญชีทั่วไปของ CCDC เรียกได้กี่ครั้งต่อชั่วโมง */
export const ACCOUNT_PER_HOUR = 10;
/** ค่าล่าสุดของทุกสถานี: ปกติชั่วโมงละครั้ง ลองใหม่ได้อีกครั้ง */
export const STATIONS_PER_HOUR = 2;
/** ข้อมูลย้อนหลังของสถานีที่มีคนเลือก */
export const HISTORY_PER_HOUR = ACCOUNT_PER_HOUR - STATIONS_PER_HOUR;

const HOUR = 3600_000;

export type CallKind = 'stations' | 'data5year' | 'data30day';
/** running = ยังไม่จบ, limit = CCDC ปฏิเสธเพราะโควตาเต็ม */
export type CallResult = 'running' | 'ok' | 'limit' | 'error';
export type DustboyCall = { id: number; at: number; kind: CallKind; station: string | null; result: CallResult; detail: string | null; ms: number | null };

export interface CallRepo {
  addDustboyCall(kind: CallKind, station: string | null): Promise<number>;
  endDustboyCall(id: number, result: CallResult, detail: string | null, ms: number): Promise<void>;
  listDustboyCalls(sinceMs: number): Promise<DustboyCall[]>;
}

export type EndCall = (result: Exclude<CallResult, 'running'>, detail?: string) => Promise<void>;
export type StartCall = (kind: CallKind, station: string | null) => Promise<EndCall>;

/** บันทึกไม่ได้ (ไม่มีฐานข้อมูล/ฐานข้อมูลล่ม) = ดึงข้อมูลต่อตามปกติ */
export function callLogger(repo: () => CallRepo | null): StartCall {
  return async (kind, station) => {
    const t = Date.now();
    const id = await repo()?.addDustboyCall(kind, station).catch(() => null);
    return async (result, detail) => {
      if (id != null) await repo()?.endDustboyCall(id, result, detail ?? null, Date.now() - t).catch(() => {});
    };
  };
}

/** ครั้งที่ CCDC ปฏิเสธไม่นับว่าใช้โควตา */
const counts = (c: Pick<DustboyCall, 'result'>) => c.result !== 'limit';

export type Usage = { stations: number; history: number; used: number; refused: number };
function tally(calls: DustboyCall[]): Usage {
  const used = calls.filter(counts);
  const stations = used.filter((c) => c.kind === 'stations').length;
  return { stations, history: used.length - stations, used: used.length, refused: calls.length - used.length };
}

/** การใช้ใน 60 นาทีล่าสุด */
export const lastHour = (calls: DustboyCall[], now: number): Usage => tally(calls.filter((c) => c.at > now - HOUR && c.at <= now));

/** เวลาที่จะได้โควตาคืน 1 ครั้ง = ครั้งเก่าสุดที่ยังนับอยู่ครบ 60 นาที (null = ยังไม่ได้ใช้เลย) */
export function nextFreeAt(calls: DustboyCall[], now: number): number | null {
  const at = calls.filter((c) => counts(c) && c.at > now - HOUR && c.at <= now).map((c) => c.at);
  return at.length ? Math.min(...at) + HOUR : null;
}

export type HourUsage = Usage & { /** ต้นชั่วโมง (ms) */ from: number; /** 0-23 เวลาไทย */ hour: number };

/** แยกตามชั่วโมงนาฬิกา เก่า -> ใหม่ ช่องสุดท้ายคือชั่วโมงนี้ */
export function byHour(calls: DustboyCall[], now: number, hours = 24): HourUsage[] {
  const cur = Math.floor(now / HOUR) * HOUR;
  return Array.from({ length: hours }, (_, i) => {
    const from = cur - (hours - 1 - i) * HOUR;
    return { from, hour: new Date(from + 7 * HOUR).getUTCHours(), ...tally(calls.filter((c) => c.at >= from && c.at < from + HOUR)) };
  });
}
