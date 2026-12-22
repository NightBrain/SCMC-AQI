import { describe, expect, it } from 'vitest';
import { OFFICIAL_LEVELS } from '../config/defaults';
import type { Station } from '../config/types';
import { DEFAULT_TOPICS } from '../advice-topics';
import { DEFAULT_ADVICE } from '../tiers';
import { avgNoteFor, buildMarkers, dustboyMarkers, levelCards, matchesStationQuery, stationBase, validCoords } from './markers';

const cfg = { levels: OFFICIAL_LEVELS, advice: DEFAULT_ADVICE, topics: DEFAULT_TOPICS };

const st = (over: Partial<Station>): Station => ({ id: 1, slug: 'a', name: 'A', sourceUrl: 'https://x', enabled: true, isDefault: false, sort: 0, lat: 18.8, lng: 98.9, advice: null, ...over });

describe('validCoords', () => {
  it('พิกัดต้องเป็นตัวเลขในช่วงที่ถูกต้องทั้งคู่', () => {
    expect(validCoords(18.8, 98.9)).toBe(true);
    expect(validCoords(null, 98.9)).toBe(false);
    expect(validCoords(18.8, null)).toBe(false);
    expect(validCoords(91, 0)).toBe(false);
    expect(validCoords(0, 181)).toBe(false);
    expect(validCoords(Number.NaN, 0)).toBe(false);
  });
});

describe('stationBase', () => {
  it('สถานีหลักอยู่ที่ราก ที่เหลืออยู่ที่ /s/<slug>', () => {
    expect(stationBase({ slug: 'cmu', isDefault: true })).toBe('');
    expect(stationBase({ slug: 'a b', isDefault: false })).toBe('/s/a%20b');
  });
});

describe('buildMarkers', () => {
  const reading = (aqi: unknown, extra: object = {}) => ({ aqi, pm25: 12.5, timestamp: '08/12/2026 16:00:00', stale: false, ...extra });

  it('แยกสถานีที่มีพิกัดออกจากที่ไม่มี และผูกค่า/ระดับ AQI', () => {
    const { onMap, noCoords } = buildMarkers([st({ slug: 'a' }), st({ slug: 'b', lat: null, lng: null })], [reading(44), reading(10)], cfg);
    expect(onMap.map((m) => m.slug)).toEqual(['a']);
    expect(noCoords.map((m) => m.slug)).toEqual(['b']);
    expect(onMap[0]).toMatchObject({ aqi: 44, pm25: 12.5, stamp: '08/12/2026 16:00', stale: false });
    expect(onMap[0].level?.text).toBe(OFFICIAL_LEVELS[1].text);
  });

  it('ต้นทางไม่ตอบหรือค่า AQI ไม่ใช่ตัวเลข = ไม่มีค่าและไม่มีระดับ แต่ยังอยู่บนแผนที่', () => {
    const { onMap } = buildMarkers([st({ slug: 'a' }), st({ slug: 'b' }), st({ slug: 'c' })], [null, reading('-'), reading('')], cfg);
    expect(onMap).toHaveLength(3);
    for (const m of onMap) expect(m).toMatchObject({ aqi: null, level: null });
    expect(onMap[0].stamp).toBeNull();
  });

  it('ค่าที่เกินระดับสุดท้ายนับเป็นระดับสุดท้าย และลิงก์ตามสถานี', () => {
    const { onMap } = buildMarkers([st({ slug: 'cmu', isDefault: true }), st({ slug: 'x y' })], [reading(999, { stale: true }), reading(5)], cfg);
    expect(onMap[0].level?.text).toBe(OFFICIAL_LEVELS[OFFICIAL_LEVELS.length - 1].text);
    expect(onMap[0].stale).toBe(true);
    expect(onMap[0].hrefs).toEqual({ home: '/', detail: '/detail', calendar: '/calendar' });
    expect(onMap[1].hrefs).toEqual({ home: '/s/x%20y', detail: '/s/x%20y/detail', calendar: '/s/x%20y/calendar' });
  });
});

describe('การ์ด AQI ของหมุด', () => {
  const reading = (over: object = {}) => ({ aqi: 35, pm25: 17.3, timestamp: '08/12/2026 16:00:00', pm25Avg24h: 16.5, stale: false, ...over });

  it('มีหน้า สี ข้อความระดับ ค่าเฉลี่ย และคำแนะนำตามหัวข้อ', () => {
    const { onMap } = buildMarkers([st({ slug: 'a' })], [reading()], cfg);
    const c = onMap[0].card!;
    expect(c.text).toBe(OFFICIAL_LEVELS[1].text);
    expect(c.color).toBe(OFFICIAL_LEVELS[1].color);
    expect(c.face).toContain('<svg');
    expect(c.pm25Avg).toBe(16.5);
    expect(c.advice).toHaveLength(DEFAULT_TOPICS.length);
    expect(c.advice[0]).toMatchObject({ title: DEFAULT_TOPICS[0].title, text: DEFAULT_ADVICE[1].outdoor });
    expect(c.advice[0].fa).toMatch(/^fa-solid fa-/);
  });

  it('ไม่มีค่าเฉลี่ยให้ใช้ PM2.5 ปัจจุบัน ไม่มี AQI = ไม่มีการ์ด', () => {
    const a = buildMarkers([st({})], [reading({ pm25Avg24h: undefined })], cfg).onMap[0].card!;
    expect(a.pm25Avg).toBe(17.3);
    expect(buildMarkers([st({})], [null], cfg).onMap[0].card).toBeNull();
    expect(buildMarkers([st({})], [reading({ aqi: '-' })], cfg).onMap[0].card).toBeNull();
  });

  it('คำแนะนำเฉพาะสถานีใช้แทนค่ากลาง', () => {
    const custom = DEFAULT_ADVICE.map(() => ({ outdoor: 'X', mask: 'Y', window: 'Z' }));
    const c = buildMarkers([st({ advice: custom })], [reading()], cfg).onMap[0].card!;
    expect(c.advice.map((a) => a.text)).toEqual(['X', 'Y', 'Z']);
  });
});

describe('avgNoteFor', () => {
  it('นับถึงเวลาของข้อมูลล่าสุด (air4thai บอกมา, CMU ใช้ timestamp) รายวันไม่มีเวลา', () => {
    expect(avgNoteFor('08/12/2026 16:00:00', '16:00')).toBe('ค่าเฉลี่ยย้อนหลัง 24 ชม. ณ เวลา 16:00 น.');
    expect(avgNoteFor('08/12/2026', undefined)).toBe('ค่าเฉลี่ยรายวัน (24 ชม.)');
    expect(avgNoteFor('08/12/2026 17:00:00', undefined)).toBe('ค่าเฉลี่ยย้อนหลัง 24 ชม. ณ เวลา 17:00 น.');
    expect(avgNoteFor(undefined, undefined)).toBe('ค่าเฉลี่ยย้อนหลัง 24 ชม.');
    expect(avgNoteFor('09/12/2026 15:00:00', '10:00', true)).toBe('ค่า ณ เวลา 10:00 น. คงไว้ทั้งวัน (แหล่งนี้ไม่มีค่าเฉลี่ย 24 ชม.)');
    expect(avgNoteFor('09/12/2026 10:00:00', undefined, true)).toBe('ค่าปัจจุบัน ณ เวลา 10:00 น. (แหล่งนี้ไม่มีค่าเฉลี่ย 24 ชม.)');
  });
});

describe('station search on the map', () => {
  const one = { name: 'SKSC Station', slug: 'sksc', logo: { src: '/x.png', alt: 'Air4Thai' } };
  it('empty or blank query matches every station', () => {
    expect(matchesStationQuery(one, '')).toBe(true);
    expect(matchesStationQuery(one, '   ')).toBe(true);
  });
  it('matches part of the name, ignoring case and extra spaces', () => {
    expect(matchesStationQuery(one, 'sksc')).toBe(true);
    expect(matchesStationQuery(one, '  SkSc   station ')).toBe(true);
    expect(matchesStationQuery({ ...one, name: 'สถานีลำพูน' }, 'ลำพูน')).toBe(true);
  });
  it('matches the slug and the data source name', () => {
    expect(matchesStationQuery({ ...one, name: 'X' }, 'sks')).toBe(true);
    expect(matchesStationQuery(one, 'air4thai')).toBe(true);
  });
  it('no match', () => {
    expect(matchesStationQuery(one, 'lamphun')).toBe(false);
  });
});

describe('dustboyMarkers', () => {
  const base = { id: '5', name: 'รพ.สต.ทดสอบ', lat: 18.79, lng: 98.95, pm25: 20, avg: true, aqi: 38, stamp: '22/12/2026 08:00' };
  const cards = levelCards(cfg);

  it('ได้ระดับ การ์ด และคำอธิบายค่าเฉลี่ยตามค่าของสถานี', () => {
    const [m] = dustboyMarkers([base], OFFICIAL_LEVELS, cards);
    expect(m).toMatchObject({ slug: 'dustboy:5', aqi: 38, level: { text: OFFICIAL_LEVELS[1].text }, card: { pm25Avg: 20 } });
    expect(m.card?.avgNote).toBe('ค่าเฉลี่ยย้อนหลัง 24 ชม. ณ เวลา 08:00 น.');
  });

  it('ค่ารายชั่วโมงไม่เรียกว่าค่าเฉลี่ย และไม่มีค่า = ไม่มีการ์ด', () => {
    const [hour, none] = dustboyMarkers([{ ...base, avg: false }, { ...base, id: '6', pm25: null, aqi: null }], OFFICIAL_LEVELS, cards);
    expect(hour.card?.avgNote).toContain('ค่าปัจจุบัน ณ เวลา 08:00 น.');
    expect(none).toMatchObject({ aqi: null, level: null, card: null });
  });
});
