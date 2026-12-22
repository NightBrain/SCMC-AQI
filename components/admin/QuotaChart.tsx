import type { HourUsage } from '@/lib/dustboy-quota';

const pad = (n: number) => String(n).padStart(2, '0') + ':00';

// กราฟแท่งซ้อนการใช้โควตาแต่ละชั่วโมง เทียบเส้นเพดาน (ชี้หรือแตะแท่งเพื่อดูตัวเลข ค่าทั้งหมดอยู่ในตารางใต้กราฟ)
export default function QuotaChart({ hours, limit }: { hours: HourUsage[]; limit: number }) {
  const max = Math.max(limit, ...hours.map((h) => h.used)) * 1.15;
  const pct = (n: number) => (n / max) * 100 + '%';
  return (
    <div className="card quota-chart">
      <ul className="quota-legend">
        <li><i className="q-stations" aria-hidden="true" /> ค่าล่าสุดทุกสถานี</li>
        <li><i className="q-history" aria-hidden="true" /> ข้อมูลย้อนหลัง</li>
      </ul>
      <div className="quota-plot">
        {[0, limit / 2].map((n) => (
          <span key={n} className="quota-grid" style={{ bottom: pct(n) }}><em>{n}</em></span>
        ))}
        <span className="quota-limit" style={{ bottom: pct(limit) }}><em>เพดาน {limit} ครั้ง</em></span>
        <ol className="quota-bars">
          {hours.map((h, i) => {
            const range = pad(h.hour) + '–' + pad((h.hour + 1) % 24);
            return (
              <li key={h.from} tabIndex={0} aria-label={`${range} ใช้ ${h.used} จาก ${limit} ครั้ง ค่าล่าสุด ${h.stations} ย้อนหลัง ${h.history} ถูกปฏิเสธ ${h.refused}`}>
                <span className="quota-bar">
                  {h.history ? <i className="q-history" style={{ height: pct(h.history) }} /> : null}
                  {h.stations ? <i className="q-stations" style={{ height: pct(h.stations) }} /> : null}
                </span>
                <span className={'quota-tip' + (i < 5 ? ' is-left' : i > hours.length - 6 ? ' is-right' : '')} aria-hidden="true">
                  <b>{range}</b>
                  <span>ใช้ {h.used} / {limit} ครั้ง</span>
                  <span>ค่าล่าสุด {h.stations} · ย้อนหลัง {h.history}</span>
                  {h.refused ? <span>ถูกปฏิเสธ {h.refused}</span> : null}
                </span>
                {(hours.length - 1 - i) % 4 === 0 ? <time>{pad(h.hour)}</time> : null}
              </li>
            );
          })}
        </ol>
      </div>
    </div>
  );
}
