import { describe, expect, it } from 'vitest';
import { aqiFromPm25, dailyFromReadings, parseDay, rowsFromAir4ThaiHistory } from './daily';

describe('aqiFromPm25 (เกณฑ์ PM2.5 เฉลี่ย 24 ชม. ของกรมควบคุมมลพิษ)', () => {
  it('ตรงกับค่าที่ CMU คำนวณ', () => {
    expect(aqiFromPm25(16.5)).toBe(29);
    expect(aqiFromPm25(16.7)).toBe(30);
  });
  it('ขอบของแต่ละช่วง', () => {
    expect(aqiFromPm25(0)).toBe(0);
    expect(aqiFromPm25(15)).toBe(25);
    expect(aqiFromPm25(15.1)).toBe(26);
    expect(aqiFromPm25(25)).toBe(50);
    expect(aqiFromPm25(25.1)).toBe(51);
    expect(aqiFromPm25(37.5)).toBe(100);
    expect(aqiFromPm25(37.6)).toBe(101);
    expect(aqiFromPm25(75)).toBe(200);
    expect(aqiFromPm25(75.1)).toBe(201);
  });
  it('ค่าสูงมากยังเป็นตัวเลข ไม่เกิน 500', () => {
    expect(aqiFromPm25(150)!).toBeGreaterThan(201);
    expect(aqiFromPm25(5000)).toBe(500);
  });
  it('ค่าที่ใช้ไม่ได้ = null', () => {
    expect(aqiFromPm25(-1)).toBeNull();
    expect(aqiFromPm25(NaN)).toBeNull();
  });
});

describe('parseDay', () => {
  it('อ่านวันจากเวลาไทยแบบ CMU และแบบวันที่ล้วน', () => {
    expect(parseDay('08/12/2026 15:00:00')).toBe('2026-12-08');
    expect(parseDay('08/12/2026')).toBe('2026-12-08');
  });
  it('รูปแบบอื่น = null', () => {
    expect(parseDay('2026-12-08')).toBeNull();
    expect(parseDay('')).toBeNull();
    expect(parseDay(undefined)).toBeNull();
    expect(parseDay('31/02/2026')).toBeNull();
  });
});

describe('dailyFromReadings', () => {
  it('เฉลี่ยรายชั่วโมงเป็นรายวัน แยกวันตามเวลาไทย และคิด AQI จาก PM2.5 เฉลี่ย', () => {
    const out = dailyFromReadings([
      { timestamp: '08/12/2026 00:00:00', pm25: 16, temp: 20, hum: 40 },
      { timestamp: '08/12/2026 01:00:00', pm25: 17, temp: 22, hum: 50 },
    ]);
    expect(out.map((d) => d.day)).toEqual(['2026-12-08']);
    const d8 = out[0];
    expect(d8.pm25).toBe(16.5);
    expect(d8.temp).toBe(21);
    expect(d8.hum).toBe(45);
    expect(d8.aqi).toBe(29);
    expect(d8.n).toBe(2);
  });
  it('PM2.5 / AQI ของวัน = ค่าเฉลี่ยย้อนหลัง 24 ชม. ณ 07:00 ของวันนั้น (08:00 เมื่อวาน ถึง 07:00) ค่าอื่นเฉลี่ยตามวันปฏิทิน', () => {
    const out = dailyFromReadings([
      { timestamp: '07/12/2026 07:00:00', pm25: 100 },
      { timestamp: '07/12/2026 08:00:00', pm25: 10, temp: 30 },
      { timestamp: '07/12/2026 23:00:00', pm25: 10 },
      { timestamp: '08/12/2026 00:00:00', pm25: 16, temp: 20 },
      { timestamp: '08/12/2026 07:00:00', pm25: 20 },
      { timestamp: '08/12/2026 08:00:00', pm25: 50, temp: 22 },
    ]);
    expect(out.map((d) => d.day)).toEqual(['2026-12-07', '2026-12-08', '2026-12-09']);
    const [d7, d8, d9] = out;
    expect(d7).toMatchObject({ pm25: 100, n: 1, temp: 30 });
    expect(d8).toMatchObject({ pm25: 14, aqi: aqiFromPm25(14), n: 4, temp: 21 });
    expect(d9).toMatchObject({ pm25: 50, n: 1, temp: null });
  });
  it('ข้ามค่าที่ไม่มี (- / ว่าง / ติดลบ) ไม่นับเป็นศูนย์', () => {
    const [d] = dailyFromReadings([
      { timestamp: '08/12/2026 00:00:00', pm25: '-', pm10: 20 },
      { timestamp: '08/12/2026 01:00:00', pm25: 20, pm10: -1 },
      { timestamp: '08/12/2026 02:00:00', pm25: 30, pm10: '' },
    ]);
    expect(d.pm25).toBe(25);
    expect(d.pm10).toBe(20);
    expect(d.n).toBe(2);
  });
  it('ไม่มี PM2.5 เลย = ไม่มี AQI', () => {
    const [d] = dailyFromReadings([{ timestamp: '08/12/2026 00:00:00', temp: 30 }]);
    expect(d.aqi).toBeNull();
    expect(d.pm25).toBeNull();
    expect(d.temp).toBe(30);
  });
  it('ข้อมูลรายวันจาก air4thai ใช้ AQI ทางการของต้นทาง แต่นับเป็นค่าเติมช่องว่าง (ค่าเฉลี่ย ณ 07:00 จากรายชั่วโมงชนะ)', () => {
    const [d] = dailyFromReadings([{ timestamp: '08/12/2026', aqi: 62, pm25: 20, pm10: 40 }]);
    expect(d.aqi).toBe(62);
    expect(d.pm25).toBe(20);
    expect(d.n).toBe(1);
  });
  it('รายวันที่ไม่มี AQI ทางการ คิดจาก PM2.5', () => {
    const [d] = dailyFromReadings([{ timestamp: '08/12/2026', aqi: '-', pm25: 16.5 }]);
    expect(d.aqi).toBe(29);
  });
  it('เวลาเดียวกันซ้ำ นับครั้งเดียว (ตัวหลังชนะ)', () => {
    const [d] = dailyFromReadings([
      { timestamp: '08/12/2026 15:00:00', pm25: 10 },
      { timestamp: '08/12/2026 15:00:00', pm25: 20 },
    ]);
    expect(d.pm25).toBe(20);
    expect(d.n).toBe(1);
  });
  it('แถวที่เวลาอ่านไม่ได้ถูกข้าม และปัดทศนิยม 2 ตำแหน่ง', () => {
    const out = dailyFromReadings([
      { timestamp: 'x', pm25: 5 },
      { timestamp: '08/12/2026 00:00:00', pm25: 10 },
      { timestamp: '08/12/2026 01:00:00', pm25: 10.01 },
      { timestamp: '08/12/2026 02:00:00', pm25: 10.01 },
    ]);
    expect(out).toHaveLength(1);
    expect(out[0].pm25).toBe(10.01);
  });
  it('ไม่มีข้อมูลเลย = array ว่าง', () => {
    expect(dailyFromReadings([])).toEqual([]);
  });
  it('ลมและความกดอากาศ: อ่านจาก wind_speed (หรือ ws ถ้าไม่มี) และ press', () => {
    const [d] = dailyFromReadings([
      { timestamp: '08/12/2026 00:00:00', pm25: 10, wind_speed: 1, press: 878 },
      { timestamp: '08/12/2026 01:00:00', pm25: 10, wind_speed: '-', ws: 3, press: 880 },
    ]);
    expect(d.wind).toBe(2);
    expect(d.press).toBe(879);
  });
});

describe('rowsFromAir4ThaiHistory', () => {
  const sample = {
    result: 'OK',
    stations: [
      {
        stationID: '119t',
        data: [
          { DATETIMEDATA: '2026-12-07 00:00:00', PM25: 21.8, PM10: 40, O3: 17, CO: 0.4, NO2: 3, SO2: 2, WS: 2, TEMP: 26, RH: 99, BP: 757 },
          { DATETIMEDATA: '2026-12-07 01:00:00', PM25: -1, PM10: null },
          { DATETIMEDATA: '2026-12-07 02:00:00', PM25: null },
        ],
      },
    ],
  };
  it('แปลงทุกตัวชี้วัดเป็นแถวรายชั่วโมงแบบเดียวกับ CMU (ข้ามแถวที่ไม่มีค่าเลย)', () => {
    const rows = rowsFromAir4ThaiHistory(sample);
    expect(rows).toEqual([
      { timestamp: '07/12/2026 00:00:00', pm25: 21.8, pm10: 40, o3: 17, co: 0.4, no2: 3, so2: 2, wind_speed: 2, temp: 26, hum: 99, press: 757 },
    ]);
    const [d] = dailyFromReadings(rows);
    expect(d).toMatchObject({ day: '2026-12-07', pm25: 21.8, pm10: 40, wind: 2, press: 757, hum: 99, n: 1 });
  });
  it('สถานีที่ไม่มีเซนเซอร์สภาพอากาศส่ง 0 มาแทน: ไม่นับเป็นค่าจริง (เก็บเฉพาะมลพิษ)', () => {
    const rows = rowsFromAir4ThaiHistory({
      stations: [{ data: [{ DATETIMEDATA: '2026-12-08 14:00:00', PM25: 35.8, PM10: null, TEMP: 0, RH: 0, WS: 0, BP: 0 }] }],
    });
    expect(rows).toEqual([{ timestamp: '08/12/2026 14:00:00', pm25: 35.8 }]);
  });
  it('ความชื้น 0% เป็นไปไม่ได้ จึงไม่นับ แต่ค่าอื่นของแถวยังใช้ (ลม 0 m/s เป็นค่าจริงได้)', () => {
    const rows = rowsFromAir4ThaiHistory({
      stations: [{ data: [{ DATETIMEDATA: '2026-12-08 14:00:00', PM25: 20, TEMP: 30, RH: 0, WS: 0, BP: 730 }] }],
    });
    expect(rows).toEqual([{ timestamp: '08/12/2026 14:00:00', pm25: 20, temp: 30, wind_speed: 0, press: 730 }]);
  });
  it('รูปแบบไม่ตรง = array ว่าง', () => {
    expect(rowsFromAir4ThaiHistory(null)).toEqual([]);
    expect(rowsFromAir4ThaiHistory({ result: 'Fail' })).toEqual([]);
    expect(rowsFromAir4ThaiHistory({ stations: [{ data: 'x' }] })).toEqual([]);
  });
});
