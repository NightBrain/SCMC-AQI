import AutoRefresh from '@/components/admin/AutoRefresh';
import Countdown from '@/components/admin/Countdown';
import QuotaCalls, { type CallRow } from '@/components/admin/QuotaCalls';
import QuotaChart from '@/components/admin/QuotaChart';
import { requireAdmin } from '@/lib/admin/auth';
import { getDustboyService } from '@/lib/dustboy';
import { getDustboyRepo } from '@/lib/dustboy-history';
import { ACCOUNT_PER_HOUR, byHour, HISTORY_PER_HOUR, lastHour, nextFreeAt, STATIONS_PER_HOUR, type DustboyCall } from '@/lib/dustboy-quota';

const HOUR = 3600_000;
const thai = (t: number) => new Date(t + 7 * HOUR).toISOString();
const clock = (t: number) => thai(t).slice(11, 16);

// การใช้โควตา API ของ CCDC (DustBoy) รายชั่วโมง
export default async function DustboyQuotaPage() {
  await requireAdmin();
  const now = Date.now();
  const svc = getDustboyService();
  const status = await svc.status();
  const repo = getDustboyRepo();
  let calls: DustboyCall[] = [];
  let error: string | null = null;
  if (!repo) error = 'ยังไม่ได้ตั้งค่าฐานข้อมูล (DATABASE_URL) จึงไม่มีบันทึกการใช้โควตา';
  else {
    try {
      calls = await repo.listDustboyCalls(Math.floor(now / HOUR) * HOUR - 23 * HOUR);
    } catch (e) {
      console.error('[admin] อ่านการใช้โควตาไม่สำเร็จ:', e instanceof Error ? e.message : e);
      error = 'อ่านการใช้โควตาจากฐานข้อมูลไม่ได้';
    }
  }
  const use = lastHour(calls, now);
  const left = Math.max(0, ACCOUNT_PER_HOUR - use.used);
  const freeAt = nextFreeAt(calls, now);
  const names = new Map<string, string>();
  for (const id of new Set(calls.map((c) => c.station))) if (id) names.set(id, (await svc.find(id))?.name ?? 'สถานี ' + id);
  const rows: CallRow[] = calls.map((c) => ({
    id: c.id,
    time: clock(c.at),
    day: thai(c.at).slice(0, 10).split('-').reverse().join('/'),
    kind: c.kind,
    station: c.station ? names.get(c.station)! : null,
    // แอปถูกปิดกลางคัน: ไม่มีใครมาบันทึกผลแล้ว (คำขอนานสุด 10 นาที)
    result: c.result === 'running' && now - c.at > 11 * 60_000 ? 'error' : c.result,
    detail: c.result === 'running' && now - c.at > 11 * 60_000 ? 'แอปปิดก่อนได้คำตอบ' : c.detail,
    ms: c.ms,
  }));

  return (
    <>
      <AutoRefresh seconds={30} />
      <h1>โควตา DustBoy</h1>
      {error ? <p className="banner banner-warn" role="alert">{error}</p> : null}
      {!status.on ? <p className="banner banner-warn" role="alert">ยังไม่ได้ตั้ง DUSTBOY_API_KEY ใน .env ระบบจึงไม่ดึงข้อมูลจาก CCDC</p> : null}
      {use.refused > 0 ? (
        <p className="banner banner-warn" role="alert">
          CCDC ปฏิเสธ {use.refused} ครั้งใน 60 นาทีล่าสุดเพราะโควตาเต็ม ถ้าที่นี่ใช้ไม่ถึง {ACCOUNT_PER_HOUR} ครั้ง อาจมีที่อื่นใช้ key เดียวกันอยู่
        </p>
      ) : null}

      <div className="tiles">
        <section className="card tile" aria-label="การใช้โควตาใน 60 นาทีล่าสุด">
          <span>ใช้ไปใน 60 นาทีล่าสุด</span>
          <b>
            {use.used} <small className="quota-of">/ {ACCOUNT_PER_HOUR} ครั้ง</small>
          </b>
          <span className="quota-meter" aria-hidden="true">
            {Array.from({ length: ACCOUNT_PER_HOUR }, (_, i) => (
              <i key={i} className={i < use.stations ? 'q-stations' : i < use.used ? 'q-history' : ''} />
            ))}
          </span>
          <small>
            เหลืออีก {left} ครั้ง
            {freeAt ? (
              <>
                {' '}· ได้คืนเพิ่มในอีก <Countdown to={freeAt} now={now} done="ไม่กี่วินาที" />
              </>
            ) : null}
          </small>
        </section>
        <section className="card tile" aria-label="การแบ่งโควตาต่อชั่วโมง">
          <span>แบ่งโควตาต่อชั่วโมง</span>
          <ul className="quota-split">
            <li>
              <i className="q-stations" aria-hidden="true" /> ค่าล่าสุดทุกสถานี
              <b>
                {use.stations} / {STATIONS_PER_HOUR}
              </b>
            </li>
            <li>
              <i className="q-history" aria-hidden="true" /> ข้อมูลย้อนหลัง
              <b>
                {use.history} / {HISTORY_PER_HOUR}
              </b>
            </li>
          </ul>
          <small>ปกติค่าล่าสุดใช้ชั่วโมงละ 1 ครั้ง</small>
        </section>
        <section className="card tile" aria-label="รอบดึงถัดไป">
          <span>ดึงค่าล่าสุดรอบถัดไปในอีก</span>
          <b>{status.on ? <Countdown to={status.nextAt} now={now} done="กำลังดึง…" roll /> : '—'}</b>
          {status.on ? <small>เวลา {clock(status.nextAt)} น.</small> : null}
          <small>{status.at && status.hour ? `ตอนนี้มีค่าของ ${clock(status.hour)} น. (ดึงเมื่อ ${clock(status.at)} น.)` : 'ยังไม่เคยดึงสำเร็จ'}</small>
        </section>
      </div>

      <h2>24 ชั่วโมงล่าสุด</h2>
      <QuotaChart hours={byHour(calls, now)} limit={ACCOUNT_PER_HOUR} />

      <h2>แต่ละครั้งที่เรียก</h2>
      <QuotaCalls rows={rows} />
      <p className="hint">นับเฉพาะที่ระบบนี้เรียก ถ้ามีเครื่องอื่นใช้ key เดียวกันจะไม่เห็นที่นี่ · ครั้งที่ถูกปฏิเสธไม่นับว่าใช้โควตา · หน้านี้อัปเดตเองทุก 30 วินาที</p>
    </>
  );
}
