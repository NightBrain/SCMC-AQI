import { describe, expect, test, vi } from 'vitest';
import { createAirService, isValidPayload } from './air-server';
import { adaptAir4Thai, adaptAir4ThaiHourly, air4thaiHourlyUrl, air4thaiStationId, isAir4Thai, lookupAir4ThaiCoords, normalizeUpstream, pickAir4ThaiCoords, sourceCredit } from './air-sources';

const URL_68T = 'https://air4thai.com/forweb/getStationData.php?stationID=68t';

// ตัวอย่างจริงจาก getStationData.php (ใหม่สุดก่อน, -1 = ไม่มีค่า)
const sample = [
  { DATETIMEDATA: '2026-12-08', AQI: '44', PM25: '22.4', PM10: '39', CO: '-1', O3: '-1', SO2: '-1', NO2: '-1' },
  { DATETIMEDATA: '2026-12-07', AQI: '38', PM25: '20.1', PM10: '35', CO: '0.40', O3: '-1', SO2: '-1', NO2: '-1' },
  { DATETIMEDATA: '2026-12-06', AQI: '-1', PM25: '-1', PM10: '-1', CO: '-1', O3: '-1', SO2: '-1', NO2: '-1' },
];

describe('isAir4Thai', () => {
  test('matches air4thai host only', () => {
    expect(isAir4Thai(URL_68T)).toBe(true);
    expect(isAir4Thai('https://www.air4thai.com/x')).toBe(true);
    expect(isAir4Thai('https://dashboard.acair.cmu.ac.th/api/data')).toBe(false);
    expect(isAir4Thai('https://evil.com/?u=air4thai.com')).toBe(false);
    expect(isAir4Thai('https://notair4thai.com/')).toBe(false);
    expect(isAir4Thai('not a url')).toBe(false);
  });
});

describe('adaptAir4Thai', () => {
  test('uses latest day as current values and keeps only what the source has', () => {
    const p = adaptAir4Thai(sample)!;
    expect(isValidPayload(p)).toBe(true);
    expect(p.data).toMatchObject({
      timestamp: '08/12/2026',
      aqi: 44,
      pm25: 22.4,
      pm10: 39,
      pm25Avg24h: 22.4,
      co: '-',
      o3: '-',
      so2: '-',
      no2: '-',
      temp: '-',
      hum: '-',
      wind_speed: '-',
      press: '-',
    });
  });

  test('history is oldest-first with date-only timestamps and "-" for missing', () => {
    const h = adaptAir4Thai(sample)!.data.history as Array<Record<string, unknown>>;
    expect(h.map((x) => x.timestamp)).toEqual(['06/12/2026', '07/12/2026', '08/12/2026']);
    expect(h[0]).toMatchObject({ aqi: '-', pm25: '-' });
    expect(h[1]).toMatchObject({ aqi: 38, co: 0.4 });
  });

  test('sorts by date even if the source order changes', () => {
    const p = adaptAir4Thai([...sample].reverse())!;
    expect(p.data.timestamp).toBe('08/12/2026');
  });

  test('rejects other shapes', () => {
    expect(adaptAir4Thai({ stations: [] })).toBeNull();
    expect(adaptAir4Thai([])).toBeNull();
    expect(adaptAir4Thai([{ foo: 1 }])).toBeNull();
    expect(adaptAir4Thai(null)).toBeNull();
  });
});

describe('normalizeUpstream', () => {
  test('passes non-air4thai payloads through untouched', () => {
    const j = { status: 'success', data: { aqi: 1 } };
    expect(normalizeUpstream('https://dashboard.acair.cmu.ac.th/api/data', j)).toBe(j);
  });
});

describe('createAirService with an air4thai url', () => {
  test('serves the adapted payload', async () => {
    const fetchFn = vi.fn(async () => new Response(JSON.stringify(sample), { status: 200 }));
    const svc = createAirService({ fetchFn, url: URL_68T });
    const r = await svc.get();
    expect(r?.stale).toBe(false);
    expect(r?.payload.data.aqi).toBe(44);
  });
});

describe('air4thai coordinates', () => {
  const list = { stations: [{ stationID: '68t', lat: '18.567194', long: '99.038639' }, { stationID: 'bad', lat: 'x', long: '1' }] };
  test('station id from url', () => {
    expect(air4thaiStationId(URL_68T)).toBe('68t');
    expect(air4thaiStationId('https://air4thai.com/forweb/getStationData.php')).toBeNull();
    expect(air4thaiStationId('https://air4thai.com/x?stationID=a b;c')).toBeNull();
  });
  test('picks coordinates from the station list', () => {
    expect(pickAir4ThaiCoords(list, '68t')).toEqual({ lat: 18.567194, lng: 99.038639 });
    expect(pickAir4ThaiCoords(list, 'bad')).toBeNull();
    expect(pickAir4ThaiCoords(list, 'zz')).toBeNull();
    expect(pickAir4ThaiCoords(null, '68t')).toBeNull();
  });
  test('lookup skips non-air4thai urls without any request', async () => {
    expect(await lookupAir4ThaiCoords('https://dashboard.acair.cmu.ac.th/api/data')).toBeNull();
  });
});

// ข้อมูลรายชั่วโมงจาก getHistoryData.php (เก่า -> ใหม่) ทุกตัวชี้วัดในคำขอเดียว
const hourly = (n: number, last: Record<string, unknown> = {}) => ({
  result: 'OK',
  stations: [
    {
      stationID: '68t',
      data: Array.from({ length: n }, (_, i) => {
        const h = i + 40 - n; // ชั่วโมงที่ 0..39 นับจาก 2026-12-07 00:00
        const day = h < 24 ? '07' : '08';
        const hh = String(h % 24).padStart(2, '0');
        const base = { DATETIMEDATA: `2026-12-${day} ${hh}:00:00`, PM25: 20, PM10: 40, TEMP: 30, RH: 40, WS: 1, BP: 730, O3: null, CO: null, NO2: null, SO2: null };
        return i === n - 1 ? { ...base, ...last } : base;
      }),
    },
  ],
});

describe('air4thaiHourlyUrl', () => {
  test('asks for 2 days ago..today with every parameter', () => {
    const u = air4thaiHourlyUrl('68t', '2026-12-08');
    expect(u).toContain('getHistoryData.php?stationID=68t');
    expect(u).toContain('param=PM25,PM10,O3,CO,NO2,SO2,WS,TEMP,RH,BP');
    expect(u).toContain('type=hr');
    expect(u).toContain('sdate=2026-12-06');
    expect(u).toContain('edate=2026-12-08');
  });
  test('crosses month boundary', () => {
    expect(air4thaiHourlyUrl('68t', '2026-03-01')).toContain('sdate=2026-02-27');
  });
});

describe('adaptAir4ThaiHourly', () => {
  test('same shape as CMU: latest hour is current, last 24 hours are history, source gaps are "-"', () => {
    const p = adaptAir4ThaiHourly(hourly(40, { PM25: 17.3, TEMP: 32, RH: 28, BP: 729 }))!;
    expect(isValidPayload(p)).toBe(true);
    expect(p.data).toMatchObject({ timestamp: '08/12/2026 15:00:00', pm25: 17.3, pm10: 40, temp: 32, hum: 28, wind_speed: 1, press: 729, o3: '-', co: '-' });
    expect(p.data.history).toHaveLength(24);
    expect((p.data.history as Array<{ timestamp: string }>)[23].timestamp).toBe('08/12/2026 15:00:00');
    expect((p.data.history as Array<{ aqi: string }>)[0].aqi).toBe('-');
  });
  test('pm25Avg24h is the mean of the last 24 hours and AQI follows from it (PCD thresholds)', () => {
    const p = adaptAir4ThaiHourly(hourly(40))!;
    expect(p.data.pm25Avg24h).toBe(20);
    expect((p.data as unknown as Record<string, unknown>).pm25AvgAt).toMatch(/^\d\d:\d\d$/);
    expect(p.data.aqi).toBe(38); // 20 µg/m³ -> ช่วง 15.1–25 -> 26–50 (ตรงกับ AQI ทางการของ air4thai ที่ PM2.5 = 20)
    expect((p.data as unknown as Record<string, unknown>).pm25AvgAt).toBe('07:00');
  });
  test('the 24h average and AQI are held at the 07:00 round all day; hourly values still follow the latest hour', () => {
    // ชั่วโมงหลัง 07:00 ของวันที่ 08 ค่าสูงมาก ต้องไม่กระทบค่าเฉลี่ยรอบ 07:00 แต่ค่ารายชั่วโมงล่าสุดยังเปลี่ยนตาม
    const j = hourly(40, { PM25: 90 });
    const p = adaptAir4ThaiHourly(j)!;
    expect(p.data.pm25).toBe(90);
    expect(p.data.pm25Avg24h).toBe(20);
    expect(p.data.aqi).toBe(38);
  });
  test('without enough hours in the 07:00 round it falls back to the rolling 24h average labelled with the latest hour', () => {
    const p = adaptAir4ThaiHourly(hourly(8, { PM25: 40 }))!;
    expect((p.data as unknown as Record<string, unknown>).pm25AvgAt).toBe('15:00');
  });
  test('if the newest hour has no PM2.5 yet, current values come from the latest hour that does', () => {
    const p = adaptAir4ThaiHourly(hourly(30, { PM25: null, PM10: null, TEMP: null }))!;
    expect(p.data.timestamp).toBe('08/12/2026 14:00:00');
  });
  test('station without weather sensors (sends 0) shows "-" for weather', () => {
    const p = adaptAir4ThaiHourly({ result: 'OK', stations: [{ data: [{ DATETIMEDATA: '2026-12-08 14:00:00', PM25: 35.8, TEMP: 0, RH: 0, WS: 0, BP: 0 }] }] })!;
    expect(p.data).toMatchObject({ pm25: 35.8, temp: '-', hum: '-', wind_speed: '-', press: '-' });
  });
  test('nothing usable = null (caller falls back to the daily endpoint)', () => {
    expect(adaptAir4ThaiHourly({ result: 'OK', stations: [{ data: [] }] })).toBeNull();
    expect(adaptAir4ThaiHourly(null)).toBeNull();
    expect(adaptAir4ThaiHourly({ result: 'OK', stations: [{ data: [{ DATETIMEDATA: '2026-12-08 14:00:00', PM25: null, TEMP: 30 }] }] })).toBeNull();
  });
});

describe('createAirService for air4thai', () => {
  const resp = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
  test('prefers hourly data', async () => {
    const urls: string[] = [];
    const fetchFn = vi.fn(async (u: string) => {
      urls.push(u);
      return resp(hourly(40));
    });
    const r = await createAirService({ url: URL_68T, fetchFn: fetchFn as unknown as typeof fetch }).get();
    expect(urls).toHaveLength(1);
    expect(urls[0]).toContain('getHistoryData.php');
    expect((r!.payload.data.history as unknown[]).length).toBe(24);
  });
  test('falls back to the daily endpoint when hourly is unavailable', async () => {
    const fetchFn = vi.fn(async (u: string) => (u.includes('getHistoryData') ? resp({}, 500) : resp(sample)));
    const r = await createAirService({ url: URL_68T, fetchFn: fetchFn as unknown as typeof fetch }).get();
    expect(fetchFn).toHaveBeenCalledTimes(2);
    expect(r!.payload.data.timestamp).toBe('08/12/2026');
  });
  test('falls back when hourly has no usable rows', async () => {
    const fetchFn = vi.fn(async (u: string) => (u.includes('getHistoryData') ? resp({ result: 'OK', stations: [{ data: [] }] }) : resp(sample)));
    const r = await createAirService({ url: URL_68T, fetchFn: fetchFn as unknown as typeof fetch }).get();
    expect(r!.payload.data.timestamp).toBe('08/12/2026');
  });
});

describe('sourceCredit with upstream detail', () => {
  test('WAQI: names the station and the originating agency, links to the station page', () => {
    const c = sourceCredit('https://api.waqi.info/feed/@A532975/', { station: 'สนามกีฬากลาง', org: 'Chiang Mai Univ CCDC', href: 'https://aqicn.org/station/@A532975' });
    expect(c?.text).toContain('สถานี "สนามกีฬากลาง"');
    expect(c?.text).toContain('Chiang Mai Univ CCDC ผ่าน WAQI');
    expect(c?.href).toBe('https://aqicn.org/station/@A532975');
  });
  test('without detail it falls back to the generic credit', () => {
    expect(sourceCredit('https://api.waqi.info/feed/@A532975/')?.href).toBe('https://waqi.info');
    expect(sourceCredit('https://api.openaq.org/v3/locations/1/latest')?.text).toContain('OpenAQ');
    expect(sourceCredit('https://api.openaq.org/v3/locations/1/latest', { station: 'X', org: 'Y', href: 'https://explore.openaq.org/locations/1' })?.text).toContain('Y ผ่าน OpenAQ');
  });
});
