import { describe, expect, test } from 'vitest';
import { AQI_LEVELS } from './aqi-levels';
import { isWhite, outlineFor } from './color';
import { humStatus, tempStatus, LIGHT_TEXT, TIERS, getCompass, getPollutantStatus, getTier, pm10Slot, allZeroSeries } from './tiers';

describe('getTier', () => {
  test('boundaries follow the official AQI levels', () => {
    expect(getTier(25).text).toBe('คุณภาพอากาศดีมาก');
    expect(getTier(26).text).toBe('คุณภาพอากาศดี');
    expect(getTier(100).text).toBe('คุณภาพอากาศปานกลาง');
    expect(getTier(101).text).toBe('คุณภาพอากาศเริ่มมีผลกระทบต่อสุขภาพ');
    expect(getTier(200).text).toBe('คุณภาพอากาศเริ่มมีผลกระทบต่อสุขภาพ');
    expect(getTier(201).text).toBe('คุณภาพอากาศมีผลกระทบต่อสุขภาพ');
  });
  test('NaN / null fall back to the first tier, huge values to the last', () => {
    expect(getTier(NaN)).toBe(TIERS[0]);
    expect(getTier(null)).toBe(TIERS[0]);
    expect(getTier(9999)).toBe(TIERS[4]);
  });
  test('colours and ranges match AQI_LEVELS exactly', () => {
    expect(TIERS.length).toBe(AQI_LEVELS.length);
    TIERS.forEach((t, i) => {
      expect(t.max).toBe(AQI_LEVELS[i].max);
      expect(t.color).toBe(AQI_LEVELS[i].color);
      expect(t.light).toBe(AQI_LEVELS[i].ink);
      expect(t.text).toBe(AQI_LEVELS[i].text);
      expect(isWhite(t.onColor)).toBe(isWhite(AQI_LEVELS[i].textOnColor));
      expect(t.face).toContain('fill="' + AQI_LEVELS[i].color + '"');
      expect(t.face).toContain('stroke="' + outlineFor(t.color) + '" stroke-width="2"');
      expect(t.face).toContain('stroke="' + (t.color === '#FFFF00' ? '#c1bc00' : '#fff') + '" stroke-width="' + (i === 4 ? 4 : 5) + '"');
      expect(LIGHT_TEXT[t.color]).toBe(t.light);
    });
    expect(TIERS[0].advice.slice(0, 2)).toEqual(['ทำได้เต็มที่', 'ไม่ต้องใส่']);
    expect(TIERS.every((t) => t.face.startsWith('<svg'))).toBe(true);
  });
});

describe('getPollutantStatus', () => {
  test('pm25 bands', () => {
    expect(getPollutantStatus('pm25', 15)).toMatchObject({ text: 'ดีมาก', color: '#3BCCFF', pct: 20 });
    expect(getPollutantStatus('pm25', 25).text).toBe('ดี');
    expect(getPollutantStatus('pm25', 37.5).text).toBe('ปานกลาง');
    expect(getPollutantStatus('pm25', 75).text).toBe('เริ่มมีผลกระทบต่อสุขภาพ');
    expect(getPollutantStatus('pm25', 76)).toMatchObject({ text: 'มีผลกระทบต่อสุขภาพ', pct: 90 });
  });
  test('gases follow the 5 PCD bands (Air4Thai table 2)', () => {
    expect(getPollutantStatus('co', 4.4)).toMatchObject({ text: 'ดีมาก', level: 0 });
    expect(getPollutantStatus('co', 4.5)).toMatchObject({ text: 'ดี', level: 1 });
    expect(getPollutantStatus('co', 9)).toMatchObject({ text: 'ปานกลาง', color: '#FFFF00', level: 2 });
    expect(getPollutantStatus('co', 9.1).text).toBe('เริ่มมีผลกระทบต่อสุขภาพ');
    expect(getPollutantStatus('co', 30.1)).toMatchObject({ text: 'มีผลกระทบต่อสุขภาพ', level: 4 });
    expect(getPollutantStatus('o3', 35).level).toBe(0);
    expect(getPollutantStatus('o3', 50).level).toBe(1);
    expect(getPollutantStatus('o3', 70).level).toBe(2);
    expect(getPollutantStatus('o3', 71).level).toBe(3);
    expect(getPollutantStatus('o3', 121).level).toBe(4);
    expect(getPollutantStatus('no2', 60).level).toBe(0);
    expect(getPollutantStatus('no2', 106).level).toBe(1);
    expect(getPollutantStatus('no2', 170).level).toBe(2);
    expect(getPollutantStatus('no2', 340).level).toBe(3);
    expect(getPollutantStatus('no2', 341).level).toBe(4);
    expect(getPollutantStatus('so2', 100).level).toBe(0);
    expect(getPollutantStatus('so2', 200).level).toBe(1);
    expect(getPollutantStatus('so2', 300).level).toBe(2);
    expect(getPollutantStatus('so2', 400).level).toBe(3);
    expect(getPollutantStatus('so2', 401).level).toBe(4);
  });
  test('pm10 bands (PCD 24h)', () => {
    expect(getPollutantStatus('pm10', 50).text).toBe('ดีมาก');
    expect(getPollutantStatus('pm10', 80).text).toBe('ดี');
    expect(getPollutantStatus('pm10', 120).text).toBe('ปานกลาง');
    expect(getPollutantStatus('pm10', 180).text).toBe('เริ่มมีผลกระทบต่อสุขภาพ');
    expect(getPollutantStatus('pm10', 181)).toMatchObject({ text: 'มีผลกระทบต่อสุขภาพ', pct: 90 });
    expect(getPollutantStatus('pm10', '-').text).toBe('-');
  });
  test('missing values ("-", null, NaN) do not crash', () => {
    for (const v of ['-', null, undefined, NaN]) {
      expect(getPollutantStatus('pm25', v)).toEqual({ text: '-', color: '#64748b', pct: 0, level: -1 });
    }
  });
});

describe('getCompass', () => {
  test('names', () => {
    expect(getCompass(0)).toEqual({ name: 'ทิศเหนือ (N)', deg: 0 });
    expect(getCompass(180).name).toBe('ทิศใต้ (S)');
    expect(getCompass(209.46).name).toBe('ต.ต.ใต้ (SW)');
    expect(getCompass(359).name).toBe('ทิศเหนือ (N)');
  });
  test('missing -> calm', () => {
    expect(getCompass('-')).toEqual({ name: 'นิ่ง', deg: 0 });
    expect(getCompass(null).name).toBe('นิ่ง');
    expect(getCompass(NaN).name).toBe('นิ่ง');
  });
});

describe('pm10Slot (PM10 takes the place of a pollutant card that has no value)', () => {
  test('first empty card among o3, co, no2, so2', () => {
    expect(pm10Slot({ pm10: 39, o3: '-', co: '-', no2: '-', so2: '-' })).toBe('o3');
    expect(pm10Slot({ pm10: 39, o3: 29, co: '-', no2: 2, so2: '-' })).toBe('co');
    expect(pm10Slot({ pm10: 39, o3: 29, co: 0.4, no2: 2, so2: null })).toBe('so2');
  });
  test('null when PM10 has no value or every other card has one', () => {
    expect(pm10Slot({ pm10: '-', o3: '-', co: '-', no2: '-', so2: '-' })).toBeNull();
    expect(pm10Slot({ o3: '-' })).toBeNull();
    expect(pm10Slot({ pm10: 39, o3: 29, co: 0.4, no2: 2, so2: 1 })).toBeNull();
    expect(pm10Slot(null)).toBeNull();
  });
  test('zero is a real value, not missing', () => {
    expect(pm10Slot({ pm10: 0, o3: 0, co: 0, no2: 0, so2: 0 })).toBeNull();
    expect(pm10Slot({ pm10: 0, o3: 0, co: 0, no2: 0, so2: '-' })).toBe('so2');
  });
});

describe('allZeroSeries (hide a weather card whose whole 24h series is 0)', () => {
    const hist = (vals: unknown[]) => vals.map((v) => ({ wind_speed: v }));

    test('latest and every history row are 0 -> true', () => {
        expect(allZeroSeries({ wind_speed: 0, history: hist([0, '0', 0]) }, ['wind_speed'])).toBe(true);
    });
    test('one non-zero value anywhere -> false', () => {
        expect(allZeroSeries({ wind_speed: 0, history: hist([0, 0.4, 0]) }, ['wind_speed'])).toBe(false);
        expect(allZeroSeries({ wind_speed: 1.2, history: hist([0, 0]) }, ['wind_speed'])).toBe(false);
    });
    test("missing values ('-', null, '') are ignored; no numbers at all -> false", () => {
        expect(allZeroSeries({ wind_speed: '-', history: hist(['-', 0, null, '']) }, ['wind_speed'])).toBe(true);
        expect(allZeroSeries({ wind_speed: '-', history: hist(['-', null]) }, ['wind_speed'])).toBe(false);
    });
    test('works across alias keys and without history', () => {
        expect(allZeroSeries({ ws: 0 }, ['wind_speed', 'ws'])).toBe(true);
        expect(allZeroSeries({ ws: 0, wind_speed: 2 }, ['wind_speed', 'ws'])).toBe(false);
        expect(allZeroSeries(null, ['wind_speed'])).toBe(false);
    });
    test('constant non-zero pressure stays visible', () => {
        expect(allZeroSeries({ press: 729, history: [{ press: 728 }] }, ['press'])).toBe(false);
    });
});

describe('weather card levels', () => {
  test('temperature bands match the card hint (22 / 33 °C)', () => {
    expect(tempStatus(21.9)).toMatchObject({ text: 'เย็นสบาย', color: '#0284c7' });
    expect(tempStatus(23)).toMatchObject({ text: 'สบายกำลังดี', color: '#16a34a' });
    expect(tempStatus(33)).toMatchObject({ text: 'อุ่น', color: '#FFFF00', ink: '#ca8a04' });
    expect(tempStatus(33.1)).toMatchObject({ text: 'ร้อน', color: '#ea580c' });
    expect(tempStatus(38)).toMatchObject({ text: 'ร้อนจัด', color: '#dc2626' });
  });
  test('humidity bands match the card hint (40 / 75 %)', () => {
    expect(humStatus(25)!.text).toBe('แห้งมาก');
    expect(humStatus(39)!.text).toBe('แห้ง');
    expect(humStatus(66)).toMatchObject({ text: 'กำลังดี', color: '#16a34a' });
    expect(humStatus(76)!.text).toBe('ชุ่มชื้น');
    expect(humStatus(95)!.text).toBe('ชื้นมาก');
  });
  test('no value -> null', () => {
    for (const v of ['-', null, undefined, NaN, '']) {
      expect(tempStatus(v)).toBeNull();
      expect(humStatus(v)).toBeNull();
    }
  });
});
