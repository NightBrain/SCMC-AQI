// ข้อมูลของกราฟย้อนหลัง 24 ชม. หน้า /detail: ชั่วโมงที่สถานีไม่ส่งค่าเป็น null (กราฟเว้นว่าง ไม่ลากเส้นผ่านและไม่เติมค่าแทน)
export type ChartPoint = { t: string; v: number | null };
export type ChartSeries = { points: ChartPoint[]; daily: boolean };

export var CHART_HOURS = 24;
var HOUR = 60 * 60 * 1000;

function valueOf(raw: unknown): number | null {
  return raw === undefined || raw === null || raw === '' || raw === '-' || isNaN(Number(raw)) ? null : Number(raw);
}

// "dd/mm/yyyy HH:MM" -> ลำดับชั่วโมง (null = ไม่มีเวลา หรือรูปแบบอื่น)
function hourOf(ts: unknown): number | null {
  var m = /^(\d\d)\/(\d\d)\/(\d{4}) (\d\d):\d\d/.exec(String(ts || ''));
  return m ? Date.UTC(+m[3], +m[2] - 1, +m[1], +m[4]) / HOUR : null;
}

// ป้ายถูกใส่ลง SVG ผ่าน innerHTML: รับเฉพาะรูปแบบ HH:MM หรือ dd/mm/yyyy ไม่งั้นใช้ลำดับจุดแทน (กันข้อความแปลกปลอมจากต้นทาง)
function labelOf(ts: unknown, i: number): string {
  var parts = String(ts || '').split(' ');
  if (parts[1] && /^\d\d:\d\d/.test(parts[1])) return parts[1].slice(0, 5);
  return /^\d\d\/\d\d\/\d{4}$/.test(parts[0]) ? parts[0].slice(0, 5) : i + ':00';
}

export function chartSeries(history: Array<Record<string, unknown>>, metric: string): ChartSeries {
  var rows = history || [];
  var hours = rows.map(function (r) { return hourOf(r.timestamp); });
  var hourly = rows.length > 0 && hours.every(function (h, i) {
    return h !== null && (i === 0 || h > (hours[i - 1] as number));
  });
  // ข้อมูลรายวัน (ไม่มีเวลา) หรือเวลาไม่เรียงเป็นรายชั่วโมง: วางตามลำดับที่ได้มา
  if (!hourly) {
    return {
      points: rows.map(function (r, i) { return { t: labelOf(r.timestamp, i), v: valueOf(r[metric]) }; }),
      daily: rows.some(function (r) { return /^\d\d\/\d\d\/\d{4}$/.test(String(r.timestamp || '')); }),
    };
  }
  // แกนเวลาครบ 24 ชม. นับถึงชั่วโมงล่าสุดเสมอ ชั่วโมงที่ไม่มีแถวในข้อมูลเลยก็เว้นว่างไว้ตรงเวลาของมัน
  var last = hours[hours.length - 1] as number;
  var points: ChartPoint[] = [];
  for (var h = last - CHART_HOURS + 1; h <= last; h++) {
    var at = hours.indexOf(h);
    var hh = h % 24;
    points.push(at >= 0
      ? { t: labelOf(rows[at].timestamp, at), v: valueOf(rows[at][metric]) }
      : { t: (hh < 10 ? '0' : '') + hh + ':00', v: null });
  }
  return { points: points, daily: false };
}

// ช่วงที่มีค่าต่อเนื่องกัน [เริ่ม, จบ] แต่ละช่วงวาดเป็นเส้นแยกกัน
export function segments(points: ChartPoint[]): Array<[number, number]> {
  var out: Array<[number, number]> = [];
  for (var i = 0; i < points.length; i++) {
    if (points[i].v === null) continue;
    if (i > 0 && points[i - 1].v !== null) out[out.length - 1][1] = i;
    else out.push([i, i]);
  }
  return out;
}
