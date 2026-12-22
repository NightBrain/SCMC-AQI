import { notFound } from 'next/navigation';
import { getAirSnapshot } from '@/lib/air-service';
import { sourceCredit } from '@/lib/air-sources';
import DustboyHistory from '@/components/DustboyHistory';
import StationCombo from '@/components/StationCombo';
import { DUSTBOY_MONTHS_BACK, monthWeeks, parseMonth, shiftMonth, thaiMonthTitle, THAI_MONTHS, todayThai, MAX_MONTHS_BACK } from '@/lib/history/calendar';
import type { DayStat } from '@/lib/history/daily';
import { availableMetrics, CALENDAR_METRICS, formatValue, legendFor, metricOf, paintFor, parseMetric, type Metric } from '@/lib/history/metrics';
import { loadDustboyMonth, loadMonth } from '@/lib/history/month';
import { DUSTBOY_CREDIT, DUSTBOY_LOGO, SOURCE_LOGOS, sourceKindForLogo } from '@/lib/source-logo';
import { dayTicks, defaultOn, layoutTrend, trendCharts, trendStats, type Box, type TrendChart } from '@/lib/history/trend';

const WEEKDAYS = ['อา', 'จ', 'อ', 'พ', 'พฤ', 'ศ', 'ส'];

// หน้า /calendar, /s/<slug>/calendar และ /dustboy/<id>/calendar (สถานี DustBoy ย้อนหลัง 5 ปี): ปฏิทินรายเดือน แต่ละวันมีสีตามระดับ AQI
// render ฝั่งเซิร์ฟเวอร์ ใช้ React ฝั่งเบราว์เซอร์แค่ช่องค้นหาสถานี (StationCombo) กับการรอข้อมูล DustBoy (DustboyHistory)
// เปลี่ยนสถานี/เดือนเป็นลิงก์ธรรมดา จึงใช้ได้ในเบราว์เซอร์ในแอปรุ่นเก่า
export default async function CalendarView({ slug, dustboy, month: monthParam, metric: metricParam, day: dayParam }: { slug?: string; dustboy?: string; month?: string; metric?: string; day?: string }) {
  const [own, dust] = await Promise.all([dustboy ? null : loadMonth(slug, monthParam), dustboy ? loadDustboyMonth(dustboy, monthParam) : null]).catch(() => ['error', null] as const);
  const data = own ?? dust;
  if (data === null) notFound();
  if (data === 'error') {
    return (
      <main className="cal-page cal-glass">
        <p className="cal-empty">ดึงข้อมูลย้อนหลังไม่ได้ในขณะนี้ ลองใหม่อีกครั้งภายหลัง</p>
      </main>
    );
  }
  const { cfg, month, firstDay, noDb } = data;
  const st = own && own !== 'error' ? own.station : null; // สถานีในหลังบ้าน (null = DustBoy)
  const name = data.station.name;
  const logo = st ? SOURCE_LOGOS[sourceKindForLogo(st.sourceUrl)] : DUSTBOY_LOGO;
  const maxBack = st ? MAX_MONTHS_BACK : DUSTBOY_MONTHS_BACK;
  const today = todayThai();
  const curMonth = today.slice(0, 7);
  // ช่องวันนี้ = ค่าที่หน้าแรกแสดงอยู่ตอนนี้ (ค่าเฉลี่ยย้อนหลัง 24 ชม. ณ 07:00 ที่คงไว้ทั้งวัน) ไม่ใช่ค่าที่ยังสะสมไม่ครบในฐานข้อมูล
  const days = st && month === curMonth ? withToday(data.days, today, await getAirSnapshot(st, 1000)) : data.days;
  const levels = cfg.levels;
  const byDay = new Map(days.map((d) => [d.day, d]));
  const metricKey = parseMetric(metricParam, CALENDAR_METRICS);
  const metric = metricOf(metricKey);
  const chips = availableMetrics(days, CALENDAR_METRICS);
  if (!chips.includes(metricKey)) chips.push(metricKey); // ค่าที่เลือกอยู่แสดงไว้เสมอ แม้เดือนนี้ไม่มีข้อมูล
  const vals = days.map((d) => d[metricKey]).filter((v): v is number => v !== null);
  const ctx = { levels, min: vals.length ? Math.min(...vals) : 0, max: vals.length ? Math.max(...vals) : 0 };
  const avg = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
  const charts = trendCharts(month, days, CALENDAR_METRICS);
  const selDay = dayParam && /^\d{4}-\d\d-\d\d$/.test(dayParam) && dayParam.startsWith(month + '-') && byDay.has(dayParam) ? dayParam : null;

  const base = slug ? '/s/' + encodeURIComponent(slug) : '';
  // ลิงก์ของหน้านี้ (สถานี/เดือน/ค่า/วัน) ค่าเริ่มต้นไม่ใส่ใน query
  const pathOf = (stationSlug?: string) => (stationSlug ? '/s/' + encodeURIComponent(stationSlug) + '/calendar' : '/calendar');
  const here = dustboy ? '/dustboy/' + dustboy + '/calendar' : pathOf(slug);
  const hrefFor = (path: string, m: string, opts: { metric?: string; day?: string | null } = {}) => {
    const q: string[] = [];
    if (m !== curMonth) q.push('month=' + m);
    const mk = opts.metric ?? metricKey;
    if (mk !== 'aqi') q.push('metric=' + mk);
    if (opts.day) q.push('day=' + opts.day);
    return q.length ? path + '?' + q.join('&') : path;
  };
  const stationHref = (s: { slug: string; isDefault: boolean }) => hrefFor(pathOf(s.isDefault ? undefined : s.slug), month);
  const prev = shiftMonth(month, -1);
  const next = shiftMonth(month, 1);
  const canPrev = parseMonth(prev, today, maxBack) === prev;
  const canNext = next <= curMonth;
  const credit = st ? sourceCredit(st.sourceUrl) : { text: DUSTBOY_CREDIT, href: 'https://www.cmuccdc.org' };
  const enabled = cfg.stations.filter((s) => s.enabled);

  return (
    <main className="cal-page cal-glass">
      <header className="cal-head">
        <div className="cal-brand">
          <img className="cal-badge" src="/scmc-logo.png" alt="" width="44" height="44" />
          <div className="cal-brand-text">
            <h1 className="cal-brand-title">Air Quality Check <span className="cal-brand-by">by SCMC</span></h1>
            <div className="cal-brand-sub">
              <StationCombo
                name={name}
                logo={logo}
                current={st ? stationHref(st) : hrefFor(here, month)}
                stations={enabled.map((s) => ({ name: s.name, href: stationHref(s), logo: SOURCE_LOGOS[sourceKindForLogo(s.sourceUrl)] }))}
                dustboyLogo={DUSTBOY_LOGO}
                query={hrefFor('', month)}
              />
            </div>
          </div>
        </div>
        <div className="cal-actions">
          <a className="cal-btn" href={base || '/'} aria-label="กลับหน้าแรก" title="กลับหน้าแรก">
            <i className="fa-solid fa-house" aria-hidden="true"></i>
          </a>
          <a className="cal-btn" href={(dustboy ? '/dustboy/' + dustboy : base) + '/detail'} aria-label="รายละเอียดคุณภาพอากาศ" title="รายละเอียดคุณภาพอากาศ">
            <i className="fa-solid fa-chart-pie" aria-hidden="true"></i>
          </a>
          <a className="cal-btn" href={base + '/map'} aria-label="แผนที่สถานี" title="แผนที่สถานี">
            <i className="fa-solid fa-map-location-dot" aria-hidden="true"></i>
          </a>
        </div>
      </header>
      {/* dropdown ธรรมดา (สถานีก่อน React เริ่มทำงาน และเดือน): ไปที่ลิงก์ที่เลือก (ES5 ไม่ต้องรอ React) */}
      <script dangerouslySetInnerHTML={{ __html: "document.addEventListener('change',function(e){var t=e.target;if(t.id==='cal-station'||t.id==='cal-month-jump')location.href=t.value;},false);" }} />
      <noscript>
        <nav className="cal-noscript" aria-label="เลือกสถานี">
          {enabled.map((s) => (
            <a key={s.slug} href={stationHref(s)}>
              {s.name}
            </a>
          ))}
        </nav>
      </noscript>

      <h2 className="cal-title">
        <i className="fa-solid fa-calendar-days" aria-hidden="true"></i> ปฏิทินคุณภาพอากาศ
      </h2>
      <div className="cal-layout">
      <section className="cal-card" aria-labelledby="cal-month">
        <div className="cal-nav">
          {canPrev ? (
            <a className="cal-step" href={hrefFor(here, prev)} aria-label={'เดือนก่อนหน้า ' + thaiMonthTitle(prev)} rel="prev">
              <i className="fa-solid fa-chevron-left" aria-hidden="true"></i>
            </a>
          ) : (
            <span className="cal-step is-off" aria-hidden="true">
              <i className="fa-solid fa-chevron-left"></i>
            </span>
          )}
          <div className="cal-month-wrap">
            <h2 id="cal-month" className="cal-month">
              {thaiMonthTitle(month)}
              {st ? null : <i className="fa-solid fa-chevron-down station-caret" aria-hidden="true"></i>}
            </h2>
            {/* ย้อนได้ 5 ปี: เลือกเดือนตรง ๆ ไม่ต้องกดย้อนทีละเดือน */}
            {st ? null : (
              <select id="cal-month-jump" className="station-select" aria-label="เลือกเดือน" defaultValue={hrefFor(here, month)}>
                {Array.from({ length: maxBack + 1 }, (_, i) => shiftMonth(curMonth, -i))
                  .filter((m) => m === month || !firstDay || m >= firstDay.slice(0, 7))
                  .map((m) => (
                    <option key={m} value={hrefFor(here, m)}>
                      {thaiMonthTitle(m)}
                    </option>
                  ))}
              </select>
            )}
          </div>
          {canNext ? (
            <a className="cal-step" href={hrefFor(here, next)} aria-label={'เดือนถัดไป ' + thaiMonthTitle(next)} rel="next">
              <i className="fa-solid fa-chevron-right" aria-hidden="true"></i>
            </a>
          ) : (
            <span className="cal-step is-off" aria-hidden="true">
              <i className="fa-solid fa-chevron-right"></i>
            </span>
          )}
        </div>

        <nav className="cal-metrics" aria-label="เลือกค่าที่แสดง">
          {chips.map((k) => {
            const m = metricOf(k);
            return (
              <a key={k} className={'cal-chip' + (k === metricKey ? ' is-current' : '')} href={hrefFor(here, month, { metric: k })} aria-current={k === metricKey ? 'true' : undefined}>
                {m.label}
              </a>
            );
          })}
        </nav>

        <p className="cal-warn">
          <i className="fa-solid fa-circle-info" aria-hidden="true"></i> ค่าของแต่ละวันคือค่าเฉลี่ยย้อนหลัง 24 ชม. ณ เวลา 07:00 น. ของวันนั้น{st ? ' (ช่องวันนี้แสดงค่าเดียวกับหน้าแรก)' : ''}
        </p>
        {dustboy && dust && !noDb ? <DustboyHistory id={dustboy} initial={dust.history} fetched={dust.fetched} /> : null}

        <div className="cal-grid" role="table" aria-label={`${metric.label} รายวัน ${thaiMonthTitle(month)}`}>
          <div className="cal-row cal-weekdays" role="row">
            {WEEKDAYS.map((w) => (
              <span key={w} role="columnheader" className="cal-wd">
                {w}
              </span>
            ))}
          </div>
          {monthWeeks(month).map((week, wi) => (
            <div className="cal-row" role="row" key={wi}>
              {week.map((day, di) => {
                if (!day) return <span key={di} className="cal-cell is-blank" role="cell" aria-hidden="true"></span>;
                const dn = +day.slice(8);
                const stat = byDay.get(day);
                const v = stat ? stat[metricKey] : null;
                const isToday = day === today;
                const paint = stat && v !== null ? paintFor(metric, v, ctx) : null;
                if (stat && v !== null && paint) {
                  const text = `${formatValue(metric, v)}${metric.unit ? ' ' + metric.unit : ''}`;
                  const label = `${dn} ${THAI_MONTHS[+month.slice(5) - 1]} ${metric.label} ${text}${paint.label ? ' ' + paint.label : ''}`;
                  return (
                    <a
                      key={di}
                      role="cell"
                      href={hrefFor(here, month, { day })}
                      className={'cal-cell has-data' + (isToday ? ' is-today' : '') + (day === selDay ? ' is-selected' : '')}
                      style={{ background: paint.background, color: paint.color }}
                      title={label}
                      aria-label={label}
                    >
                      <span className="cal-d">{dn}</span>
                      <b className={'cal-v' + (formatValue(metric, v).length > 4 ? ' is-long' : '')}>{formatValue(metric, v)}</b>
                      {/* หน่วยกำกับค่าในทุกช่อง (PM2.5 = µg/m³, AQI ไม่มีหน่วย จึงกำกับว่า AQI) */}
                      {metric.unit || metric.key === 'aqi' ? <small className="cal-u">{metric.unit || 'AQI'}</small> : null}
                    </a>
                  );
                }
                const future = day > today;
                return (
                  <span key={di} role="cell" className={'cal-cell' + (future ? ' is-future' : ' no-data') + (isToday ? ' is-today' : '')} aria-label={`${dn} ${future ? 'ยังมาไม่ถึง' : 'ไม่มีข้อมูล'}`}>
                    <span className="cal-d">{dn}</span>
                    {future ? null : <b className="cal-v">–</b>}
                  </span>
                );
              })}
            </div>
          ))}
        </div>

        {vals.length > 0 ? (
          <p className="cal-summary">
            มีข้อมูล <b>{vals.length}</b> วัน · {metric.label} เฉลี่ย <b>{formatValue({ ...metric, dec: Math.max(metric.dec, 1) } as Metric, avg!)}</b>
            {metric.unit ? ' ' + metric.unit : ''}
          </p>
        ) : (
          <p className="cal-summary is-empty">
            {noDb
              ? 'ยังไม่ได้เชื่อมต่อฐานข้อมูล จึงยังไม่มีข้อมูลสะสม'
              : !st && !firstDay
                ? 'ยังไม่มีข้อมูลย้อนหลังของสถานีนี้ในระบบ'
                : days.length === 0 && firstDay && firstDay > month + '-31'
                  ? (st ? 'ระบบเริ่มเก็บข้อมูลของสถานีนี้ตั้งแต่ ' : 'ข้อมูลของสถานีนี้เริ่มตั้งแต่ ') + firstDay.split('-').reverse().join('/')
                  : days.length === 0
                    ? 'ยังไม่มีข้อมูลในเดือนนี้'
                    : `สถานีนี้ไม่มีค่า ${metric.label} ในเดือนนี้`}
          </p>
        )}

        {vals.length > 0 ? (
          <ul className="cal-legend" aria-label={'คำอธิบายสี ' + metric.label}>
            {legendFor(metric, ctx).map((l) => (
              <li key={l.label}>
                <span className="cal-dot" style={{ background: l.color }} aria-hidden="true"></span>
                {l.label}
              </li>
            ))}
          </ul>
        ) : null}

        {selDay ? <DayPanel day={selDay} stat={byDay.get(selDay)!} ctx={ctx} closeHref={hrefFor(here, month)} /> : null}
      </section>

      {charts.length > 0 ? <MultiChart charts={charts} month={month} sel={selDay ? +selDay.slice(8) : 0} /> : null}
      </div>

      <p className="cal-note">
        ค่าของแต่ละวันคือค่าเฉลี่ย PM2.5 ย้อนหลัง 24 ชม. ณ เวลา 07:00 น. ของวันนั้น (08:00 ของวันก่อนหน้า ถึง 07:00) · AQI คิดจากค่าเฉลี่ยนั้นตามเกณฑ์กรมควบคุมมลพิษ · ย้อนดูได้สูงสุด {maxBack} เดือน
        {firstDay ? ' · มีข้อมูลตั้งแต่ ' + firstDay.split('-').reverse().join('/') : ''}
        {credit ? (
          <>
            {' '}
            ·{' '}
            <a href={credit.href} target="_blank" rel="noopener noreferrer">
              {credit.text}
            </a>
          </>
        ) : null}
      </p>
    </main>
  );
}

// รายละเอียดของวันที่เลือก: ทุกค่าที่มีของวันนั้น (ลิงก์ธรรมดา ไม่ต้องใช้ JS)
function DayPanel({ day, stat, ctx, closeHref }: { day: string; stat: DayStat; ctx: import('@/lib/history/metrics').PaintCtx; closeHref: string }) {
  const [y, m, d] = day.split('-').map(Number);
  return (
    <section className="cal-day" aria-label={`ค่าทั้งหมดของวันที่ ${d} ${THAI_MONTHS[m - 1]} ${y + 543}`}>
      <div className="cal-day-head">
        <b>
          {d} {THAI_MONTHS[m - 1]} {y + 543}
        </b>
        <a className="cal-day-close" href={closeHref} aria-label="ปิดรายละเอียดของวัน">
          <i className="fa-solid fa-xmark" aria-hidden="true"></i>
        </a>
      </div>
      <ul className="cal-day-grid">
        {CALENDAR_METRICS.map((mt) => {
          const v = stat[mt.key];
          if (v === null) return null;
          const paint = mt.kind === 'weather' ? null : paintFor(mt, v, ctx);
          return (
            <li key={mt.key} className="cal-day-item">
              <span className="cal-day-label">{mt.label}</span>
              <span className="cal-day-val">
                <b>{formatValue(mt, v)}</b>
                {mt.unit ? <small> {mt.unit}</small> : null}
              </span>
              {paint?.label ? (
                <span className="cal-day-tag" style={{ background: paint.background, color: paint.color }}>
                  {paint.label}
                </span>
              ) : null}
            </li>
          );
        })}
      </ul>
      {stat.n < 24 ? <p className="cal-day-note">เฉลี่ยจากข้อมูล {stat.n} จาก 24 ชั่วโมง (ข้อมูลไม่ครบ)</p> : null}
    </section>
  );
}

// ใส่ค่าที่หน้าแรกแสดงอยู่ (AQI + PM2.5 เฉลี่ย 24 ชม. ณ 07:00) ลงช่องวันนี้ ดึงข้อมูลสดไม่ได้ = ใช้ค่าในฐานข้อมูลตามเดิม
function withToday(days: DayStat[], today: string, snap: Awaited<ReturnType<typeof getAirSnapshot>>): DayStat[] {
  if (!snap) return days;
  const num = (v: unknown) => (v === null || v === undefined || v === '' || v === '-' ? NaN : Number(v));
  const aqi = num(snap.aqi);
  // ต้นทางที่ไม่มีค่าเฉลี่ย 24 ชม. หน้าแรกแสดง PM2.5 ปัจจุบันแทน
  const pmSrc = snap.avgNone === true && (snap.pm25Avg24h === undefined || snap.pm25Avg24h === null) ? snap.pm25 : snap.pm25Avg24h;
  const pm = num(pmSrc);
  if (!Number.isFinite(aqi) && !Number.isFinite(pm)) return days;
  const old = days.find((d) => d.day === today);
  const base: DayStat = old ?? { day: today, aqi: null, pm25: null, pm10: null, o3: null, co: null, no2: null, so2: null, temp: null, hum: null, wind: null, press: null, n: 24 };
  const row: DayStat = { ...base, aqi: Number.isFinite(aqi) && aqi >= 0 ? Math.round(aqi) : base.aqi, pm25: Number.isFinite(pm) && pm >= 0 ? Math.round(pm * 100) / 100 : base.pm25, n: 24 };
  return [...days.filter((d) => d.day !== today), row].sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0));
}

const MC_BOX: Box = { width: 480, height: 300, left: 8, right: 8, top: 10, bottom: 6 };

// ES5 ล้วน (ทำงานในเบราว์เซอร์รุ่นเก่า): เปิด/ปิดเส้นจากปุ่มกรอง, ชี้หรือแตะกราฟเพื่อดูค่าจริงของแต่ละวัน
const MC_SCRIPT = `window.addEventListener('load',function(){var D=window.__calMc,svg=document.getElementById('cal-mc-svg');if(!D||!svg)return;
var NS='http://www.w3.org/2000/svg',x=document.getElementById('cal-mc-x'),when=document.getElementById('cal-mc-when'),dg=document.getElementById('cal-mc-dots'),chips=document.querySelectorAll('.cal-mc-chip'),groups=svg.querySelectorAll('.cal-mc-s'),S={},i,s,cur=D.sel;
function cls(el,name,on){var c=(el.getAttribute('class')||'').replace(/\\s*\\bis-off\\b/g,'');el.setAttribute('class',on?c:c+' is-off');}
for(i=0;i<D.series.length;i++){s=D.series[i];S[s.k]=s;}
var ds=dg.querySelectorAll('path');for(i=0;i<ds.length;i++){S[ds[i].getAttribute('data-k')].dot=ds[i];}
for(i=0;i<chips.length;i++){S[chips[i].getAttribute('data-k')].on=chips[i].getAttribute('aria-pressed')==='true';}
function xOf(d){var w=D.w-D.l-D.r;return D.n>1?D.l+(d-1)/(D.n-1)*w:D.l+w/2;}
function show(d){var k,v,el;
for(i=0;i<chips.length;i++){k=chips[i].getAttribute('data-k');s=S[k];el=chips[i].querySelector('.cal-mc-v');
v=d?s.vals[d-1]:null;el.textContent=d?(v===null?'–':v.toFixed(s.dec)):s.avg;
if(d&&s.on&&v!==null){s.dot.setAttribute('d','M'+xOf(d)+' '+(D.t+D.h-(v-s.lo)/((s.hi-s.lo)||1)*D.h)+'h0');s.dot.style.display='';}else{s.dot.style.display='none';}}
when.textContent=d?d+' '+D.month:'ค่าเฉลี่ยทั้งเดือน';
if(d){x.setAttribute('x1',xOf(d));x.setAttribute('x2',xOf(d));x.style.display='';}else{x.style.display='none';}}
function dayAt(cx){var r=svg.getBoundingClientRect(),d=Math.round(((cx-r.left)/r.width*D.w-D.l)/(D.w-D.l-D.r)*(D.n-1))+1;return d<1?1:d>D.n?D.n:d;}
svg.addEventListener('mousemove',function(e){show(dayAt(e.clientX));},false);
svg.addEventListener('mouseleave',function(){show(cur);},false);
svg.addEventListener('touchstart',function(e){show(dayAt(e.touches[0].clientX));},false);
svg.addEventListener('touchmove',function(e){show(dayAt(e.touches[0].clientX));},false);
function toggle(btn){var k=btn.getAttribute('data-k'),on=!S[k].on;S[k].on=on;btn.setAttribute('aria-pressed',on?'true':'false');cls(btn,'',on);
for(var j=0;j<groups.length;j++){if(groups[j].getAttribute('data-k')===k)cls(groups[j],'',on);}show(cur);}
for(i=0;i<chips.length;i++){(function(b){b.onclick=function(){toggle(b);};})(chips[i]);}
});`;

// กราฟรวมหลายเส้นของทั้งเดือน (SVG ที่เซิร์ฟเวอร์วาด) แต่ละเส้นปรับสเกลตามช่วงค่าของตัวเอง กรองเส้นได้จากปุ่ม
function MultiChart({ charts, month, sel }: { charts: TrendChart[]; month: string; sel: number }) {
  const on = defaultOn(charts.map((c) => c.metric.key));
  const n = charts[0].values.length;
  const monthTitle = thaiMonthTitle(month);
  const plotW = MC_BOX.width - MC_BOX.left - MC_BOX.right;
  const plotH = MC_BOX.height - MC_BOX.top - MC_BOX.bottom;
  const baseY = MC_BOX.top + plotH;
  const layouts = charts.map((c) => layoutTrend(c, MC_BOX));
  const xOf = layouts[0].xOf;
  const selX = sel ? xOf(sel) : 0;
  const data = {
    w: MC_BOX.width,
    l: MC_BOX.left,
    r: MC_BOX.right,
    t: MC_BOX.top,
    h: plotH,
    n,
    sel,
    month: monthTitle,
    series: charts.map((c) => ({ k: c.metric.key, dec: c.metric.dec, color: c.color, lo: c.lo, hi: c.hi, vals: c.values, avg: trendStats(c).avg })),
  };
  const json = JSON.stringify(data).replace(/</g, '\\u003c');
  return (
    <section className="cal-card cal-mc" aria-labelledby="cal-mc-title">
      <h2 id="cal-mc-title" className="cal-mc-title">
        <i className="fa-solid fa-chart-line" aria-hidden="true"></i> กราฟรวม {monthTitle}
      </h2>
      <p className="cal-mc-note">เลือกเส้นที่อยากดูจากปุ่มด้านล่าง แต่ละเส้นปรับสเกลตามช่วงค่าของตัวเองในเดือนนี้ (ล่าง = ต่ำสุด, บน = สูงสุด) ชี้หรือแตะที่กราฟเพื่อดูค่าจริงของแต่ละวัน</p>
      <div className="cal-mc-when" id="cal-mc-when" aria-live="polite">
        {sel ? `${sel} ${monthTitle}` : 'ค่าเฉลี่ยทั้งเดือน'}
      </div>
      <div className="cal-mc-chips" role="group" aria-label="เลือกเส้นที่แสดง">
        {charts.map((c) => {
          const k = c.metric.key;
          const isOn = on.includes(k);
          const shown = sel && c.values[sel - 1] !== null ? c.values[sel - 1]!.toFixed(c.metric.dec) : sel ? '–' : trendStats(c).avg;
          return (
            <button key={k} type="button" className={'cal-mc-chip' + (isOn ? '' : ' is-off')} data-k={k} aria-pressed={isOn ? 'true' : 'false'}>
              <svg className="cal-mc-sw" viewBox="0 0 22 8" aria-hidden="true">
                <line x1="2" x2="20" y1="4" y2="4" stroke={c.color} strokeWidth="3" strokeLinecap="round" strokeDasharray={c.dash || undefined} />
              </svg>
              <span className="cal-mc-label">{c.metric.label}</span>
              <b className="cal-mc-v">{shown}</b>
              {c.metric.unit ? <small>{c.metric.unit}</small> : null}
            </button>
          );
        })}
      </div>
      <div className="cal-mc-plot">
        <div className="cal-mc-yaxis" aria-hidden="true">
          <span>สูงสุด</span>
          <b>ระดับค่าเทียบในเดือน</b>
          <span>ต่ำสุด</span>
        </div>
        <svg id="cal-mc-svg" className="cal-mc-svg" viewBox={`0 0 ${MC_BOX.width} ${MC_BOX.height}`} preserveAspectRatio="none" role="img" aria-label={`กราฟรวมรายวัน ${monthTitle}`}>
          {[0, 0.25, 0.5, 0.75, 1].map((f) => (
            <line key={f} x1={MC_BOX.left} x2={MC_BOX.width - MC_BOX.right} y1={baseY - f * plotH} y2={baseY - f * plotH} className={f === 0 ? 'cal-mc-axis' : 'cal-mc-grid'} />
          ))}
          {charts.map((c, i) => {
            const lay = layouts[i];
            return (
              <g key={c.metric.key} className={'cal-mc-s' + (on.includes(c.metric.key) ? '' : ' is-off')} data-k={c.metric.key}>
                {lay.lines.map((d, j) => (
                  <path key={j} d={d} fill="none" stroke={c.color} strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round" strokeDasharray={c.dash || undefined} />
                ))}
                {lay.points.map((p) => (
                  <path key={p.day} d={`M${p.x} ${p.y}h0`} fill="none" stroke={c.color} strokeWidth="5" strokeLinecap="round" />
                ))}
              </g>
            );
          })}
          <line id="cal-mc-x" x1={selX} x2={selX} y1={MC_BOX.top - 4} y2={baseY} className="cal-mc-cross" style={sel ? undefined : { display: 'none' }} />
          <g id="cal-mc-dots">
            {charts.map((c) => {
              const k = c.metric.key;
              const p = sel && c.values[sel - 1] !== null ? layouts[charts.indexOf(c)].points.find((q) => q.day === sel) : undefined;
              return <path key={k} data-k={k} d={p ? `M${p.x} ${p.y}h0` : 'M0 0h0'} fill="none" stroke={c.color} strokeWidth="9" strokeLinecap="round" style={p && on.includes(k) ? undefined : { display: 'none' }} />;
            })}
          </g>
        </svg>
        <div className="cal-mc-ticks" aria-hidden="true">
          {dayTicks(n).map((d) => (
            <span key={d} style={{ left: `${(xOf(d) / MC_BOX.width) * 100}%` }}>
              {d}
            </span>
          ))}
        </div>
        <div className="cal-mc-xtitle" aria-hidden="true">วันที่ ({monthTitle})</div>
      </div>
      <script dangerouslySetInnerHTML={{ __html: `window.__calMc=${json};${MC_SCRIPT}` }} />
    </section>
  );
}
