import { afterEach, describe, expect, test } from 'vitest';
import { AQI_LEVELS, levelsFromConfig } from '../aqi-levels';
import { buildTiers, TIERS } from '../tiers';
import { DEFAULT_ADVICE_LIST, OFFICIAL_LEVELS, officialHealth } from './defaults';
import { AQI_MODAL_MARKUP, buildAqiModal } from '../aqi-modal-markup';
import { parseAdvice, parseHealth, parseLevels, parseStation, parseTopics, splitLines } from './schema';
import { renderStationMarkup } from '../station-page';
import { MARKUP as DETAIL_MARKUP } from '../../app/(dashboard)/detail/markup';
import { fitLength, realign } from './realign';
import { configureStore, findStation, getSiteConfig, invalidateConfig, publicConfig, type ConfigRepo } from './store';
import type { Station } from './types';

function station(over: Partial<Station>): Station {
  return { id: 1, slug: 'cmu', name: 'CMU', sourceUrl: 'https://x.test/a', enabled: true, isDefault: true, sort: 0, lat: null, lng: null, advice: null, ...over };
}

function memoryRepo(init: { levels?: unknown; advice?: unknown; health?: unknown; topics?: unknown; stations?: Station[] } = {}) {
  const db = { levels: init.levels ?? OFFICIAL_LEVELS, advice: init.advice ?? DEFAULT_ADVICE_LIST, health: init.health, topics: init.topics, stations: init.stations ?? [station({})] };
  let loads = 0;
  const repo: ConfigRepo & { loads: () => number; fail: boolean } = {
    fail: false,
    loads: () => loads,
    async load() {
      loads++;
      if (repo.fail) throw new Error('connection refused');
      return { levels: db.levels, advice: db.advice, health: db.health, topics: db.topics, stations: db.stations };
    },
    async saveLevels(l, h, a) { db.levels = l; db.health = h; db.advice = a; },
    async saveAdvice(a, t) { db.advice = a; db.topics = t; },
    async createStation() { return 2; },
    async updateStation() {},
    async setStationAdvice() {},
    async setStationEnabled() {},
    async setDefaultStation() {},
    async deleteStation() {},
  };
  return repo;
}

afterEach(() => configureStore({ repo: null, now: Date.now }));

describe('defaults', () => {
  test('official levels round-trip to the signage levels unchanged', () => {
    const back = levelsFromConfig(OFFICIAL_LEVELS);
    back.forEach((l, i) => {
      expect(l).toMatchObject({ max: AQI_LEVELS[i].max, color: AQI_LEVELS[i].color, ink: AQI_LEVELS[i].ink, text: AQI_LEVELS[i].text, range: AQI_LEVELS[i].range, type: AQI_LEVELS[i].type });
    });
  });
  test('buildTiers with defaults equals TIERS', () => {
    expect(buildTiers(OFFICIAL_LEVELS, DEFAULT_ADVICE_LIST)).toEqual(TIERS);
  });
  test('buildTiers uses custom colours and advice', () => {
    const levels = OFFICIAL_LEVELS.map((l) => ({ ...l }));
    levels[0].color = '#123456';
    const advice = DEFAULT_ADVICE_LIST.map((a) => ({ ...a }));
    advice[0].mask = 'ใส่ก็ได้';
    const t = buildTiers(levels, advice);
    expect(t[0].face).toContain('fill="#123456"');
    expect(t[0].advice[1]).toBe('ใส่ก็ได้');
  });
});

describe('schema', () => {
  test('accepts the official levels and default advice', () => {
    expect(parseLevels(OFFICIAL_LEVELS).ok).toBe(true);
    expect(parseAdvice(DEFAULT_ADVICE_LIST, 5).ok).toBe(true);
    expect(parseAdvice(DEFAULT_ADVICE_LIST, 4).ok).toBe(false);
  });
  test('rejects wrong count, bad colour, non-increasing max and empty text', () => {
    expect(parseLevels(OFFICIAL_LEVELS.slice(0, 1)).ok).toBe(false);
    expect(parseLevels(Array.from({ length: 11 }, (_, i) => ({ ...OFFICIAL_LEVELS[0], max: (i + 1) * 30 }))).ok).toBe(false);
    const bad = OFFICIAL_LEVELS.map((l) => ({ ...l }));
    bad[1].color = 'red';
    bad[2].max = 40;
    bad[3].text = '  ';
    const r = parseLevels(bad);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.join('\n')).toMatch(/#RRGGBB[\s\S]*ชื่อเต็ม[\s\S]*มากกว่าระดับก่อนหน้า/);
  });
  test('normalises colours to upper case', () => {
    const l = OFFICIAL_LEVELS.map((x) => ({ ...x, color: x.color.toLowerCase() }));
    const r = parseLevels(l);
    expect(r.ok && r.value[0].color).toBe('#3BCCFF');
  });
  test('station coordinates: optional, paired, in range', () => {
    const base = { slug: 'ok', name: 'x', sourceUrl: 'https://a.test' };
    expect(parseStation({ ...base, lat: '18.8', lng: '98.95' })).toMatchObject({ ok: true, value: { lat: 18.8, lng: 98.95 } });
    expect(parseStation({ ...base, lat: ' ', lng: '' })).toMatchObject({ ok: true, value: { lat: null, lng: null } });
    expect(parseStation({ ...base, lat: '18.8' }).ok).toBe(false);
    expect(parseStation({ ...base, lat: '91', lng: '98' }).ok).toBe(false);
    expect(parseStation({ ...base, lat: '18', lng: '181' }).ok).toBe(false);
    expect(parseStation({ ...base, lat: 'abc', lng: '98' }).ok).toBe(false);
  });
  test('station slug, url and reserved words', () => {
    expect(parseStation({ slug: 'mae-rim', name: 'แม่ริม', sourceUrl: 'https://a.test/api', enabled: 'on' })).toEqual({
      ok: true,
      value: { slug: 'mae-rim', name: 'แม่ริม', sourceUrl: 'https://a.test/api', enabled: true, sort: 0, lat: null, lng: null },
    });
    expect(parseStation({ slug: 'admin', name: 'x', sourceUrl: 'https://a.test' }).ok).toBe(false);
    expect(parseStation({ slug: 'Bad Slug', name: 'x', sourceUrl: 'https://a.test' }).ok).toBe(false);
    expect(parseStation({ slug: 'ok', name: 'x', sourceUrl: 'http://a.test' }).ok).toBe(false);
    expect(parseStation({ slug: 'ok', name: 'x', sourceUrl: 'https://u:p@a.test' }).ok).toBe(false);
    expect(parseStation({ slug: 'ok', name: '', sourceUrl: 'https://a.test' }).ok).toBe(false);
  });
});

describe('store', () => {
  test('no database: code defaults with the CMU station', async () => {
    configureStore({ repo: null });
    const cfg = await getSiteConfig();
    expect(cfg.source).toBe('default');
    expect(findStation(cfg)?.slug).toBe('cmu');
    expect(cfg.levels).toEqual(OFFICIAL_LEVELS);
  });

  test('levels saved with the old default names show the new names; names an admin wrote stay as they are', async () => {
    const OLD = ['อากาศดีมาก', 'อากาศดี', 'อากาศปานกลาง', 'เริ่มมีผลกระทบต่อสุขภาพ', 'มีผลกระทบต่อสุขภาพ'];
    const saved = OFFICIAL_LEVELS.map((l, i) => ({ ...l, text: i === 2 ? 'ชื่อที่ผู้ดูแลตั้งเอง' : OLD[i] }));
    configureStore({ repo: memoryRepo({ levels: saved }) });
    const cfg = await getSiteConfig();
    expect(cfg.source).toBe('db');
    expect(cfg.levels.map((l) => l.text)).toEqual([
      'คุณภาพอากาศดีมาก', 'คุณภาพอากาศดี', 'ชื่อที่ผู้ดูแลตั้งเอง', 'คุณภาพอากาศเริ่มมีผลกระทบต่อสุขภาพ', 'คุณภาพอากาศมีผลกระทบต่อสุขภาพ',
    ]);
  });

  test('database down: falls back to defaults and retries after a short time', async () => {
    let t = 0;
    const repo = memoryRepo();
    repo.fail = true;
    configureStore({ repo, now: () => t });
    const cfg = await getSiteConfig();
    expect(cfg.source).toBe('default');
    expect(cfg.error).toMatch(/connection refused/);
    repo.fail = false;
    t = 10_000;
    expect((await getSiteConfig()).source).toBe('default'); // ยังอยู่ในช่วงจำผลล้มเหลว
    t = 20_000;
    expect((await getSiteConfig()).source).toBe('db');
  });

  test('database goes down after a good read: keeps the last good config', async () => {
    let t = 0;
    const rim = station({ id: 2, slug: 'rim', isDefault: false });
    const repo = memoryRepo({ stations: [station({}), rim] });
    configureStore({ repo, now: () => t });
    expect((await getSiteConfig()).source).toBe('db');
    repo.fail = true;
    t = 61_000;
    const cfg = await getSiteConfig();
    expect(cfg.source).toBe('stale');
    expect(findStation(cfg, 'rim')?.slug).toBe('rim');
    expect(cfg.error).toMatch(/connection refused/);
  });

  test('caches for a minute and reloads after invalidate', async () => {
    let t = 0;
    const repo = memoryRepo();
    configureStore({ repo, now: () => t });
    await getSiteConfig();
    await getSiteConfig();
    expect(repo.loads()).toBe(1);
    const levels = OFFICIAL_LEVELS.map((l) => ({ ...l, text: l.text + '!' }));
    await repo.saveLevels(levels, officialHealth(), DEFAULT_ADVICE_LIST, []);
    invalidateConfig();
    expect((await getSiteConfig()).levels[0].text).toBe(OFFICIAL_LEVELS[0].text + '!');
    expect(repo.loads()).toBe(2);
  });

  test('invalid stored values fall back per field', async () => {
    configureStore({ repo: memoryRepo({ levels: [{ max: 'x' }], advice: 'nope', stations: [station({ advice: [{}] as never })] }) });
    const cfg = await getSiteConfig();
    expect(cfg.source).toBe('db');
    expect(cfg.levels).toEqual(OFFICIAL_LEVELS);
    expect(cfg.advice).toEqual(DEFAULT_ADVICE_LIST);
    expect(cfg.stations[0].advice).toBeNull();
    expect(cfg.error).toBeTruthy();
  });

  test('station lookup: disabled stations are hidden, per-station advice wins', async () => {
    const own = DEFAULT_ADVICE_LIST.map((a) => ({ ...a, outdoor: 'เฉพาะสถานี' }));
    configureStore({
      repo: memoryRepo({
        stations: [
          station({ id: 1, slug: 'cmu', isDefault: true }),
          station({ id: 2, slug: 'off', isDefault: false, enabled: false }),
          station({ id: 3, slug: 'rim', isDefault: false, advice: own }),
        ],
      }),
    });
    const cfg = await getSiteConfig();
    expect(findStation(cfg)?.slug).toBe('cmu');
    expect(findStation(cfg, 'off')).toBeNull();
    expect(findStation(cfg, 'nope')).toBeNull();
    const rim = findStation(cfg, 'rim')!;
    expect(publicConfig(cfg, rim).advice[0].outdoor).toBe('เฉพาะสถานี');
    expect(publicConfig(cfg, findStation(cfg)!).advice[0].outdoor).toBe(DEFAULT_ADVICE_LIST[0].outdoor);
    expect(JSON.stringify(publicConfig(cfg, rim))).not.toContain('https://');
  });
});

describe('AQI criteria descriptions (health)', () => {
  test('official descriptions rebuild the original modal markup exactly', async () => {
    const fs = await import('node:fs');
    const before = process.env.MODAL_BEFORE;
    // markup ใหม่เพิ่มแค่ style="--n:5" ที่แถบแท็บ (ให้กริดรองรับจำนวนระดับแปรผัน) นอกนั้นต้องเหมือนเดิมทุกตัวอักษร
    if (before && fs.existsSync(before)) expect(AQI_MODAL_MARKUP.replace(' style="--n:5"', '') + '\n').toBe(fs.readFileSync(before, 'utf8'));
    expect(AQI_MODAL_MARKUP).toContain('PM<sub>2.5</sub>');
    expect(buildAqiModal(OFFICIAL_LEVELS, officialHealth())).toBe(AQI_MODAL_MARKUP);
  });

  test('admin text is escaped and empty groups are hidden', () => {
    const h = officialHealth();
    h[0] = { en: '<b>x</b>', all: [], gen: ['ใส่ <script>alert(1)</script> PM2.5'], risk: [] };
    const html = buildAqiModal(OFFICIAL_LEVELS, h);
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');
    expect(html).toContain('&lt;b&gt;x&lt;/b&gt;');
    const first = html.slice(html.indexOf('<li class="aqi-level"'), html.indexOf('</li></ul></div></div></li>') + 30);
    expect(first).not.toContain('aqi-group-all');
    expect(first).toContain('aqi-group-gen');
  });

  test('parseHealth accepts textarea lines and validates', () => {
    expect(splitLines(' ก \r\n\n ข ')).toEqual(['ก', 'ข']);
    const raw = officialHealth().map((x) => ({ en: x.en, all: x.all.join('\n'), gen: x.gen.join('\n'), risk: x.risk.join('\n') }));
    const ok = parseHealth(raw, 5);
    expect(ok.ok && ok.value).toEqual(officialHealth());
    const bad = raw.map((x) => ({ ...x }));
    bad[1] = { en: '', all: '', gen: '', risk: '' };
    bad[2] = { ...bad[2], gen: 'ก'.repeat(301) };
    const r = parseHealth(bad, 5);
    expect(r.ok).toBe(false);
    expect(!r.ok && r.errors.join(' ')).toMatch(/ระดับที่ 2: ชื่ออังกฤษ ต้องไม่ว่าง.*ระดับที่ 2: ต้องมีคำแนะนำอย่างน้อย 1 ข้อ.*ระดับที่ 3: ประชาชนทั่วไป แต่ละข้อยาวไม่เกิน 300/);
    expect(parseHealth([], 5).ok).toBe(false);
    expect(parseHealth(raw, 6).ok).toBe(false);
  });

  test('missing in DB uses official, saved values are used, invalid falls back with error', async () => {
    configureStore({ repo: memoryRepo() });
    const a = await getSiteConfig();
    expect(a.health).toEqual(officialHealth());
    expect(a.error).toBeUndefined();
    const h = officialHealth();
    h[4].en = 'Hazardous';
    configureStore({ repo: memoryRepo({ health: h }) });
    const b = await getSiteConfig();
    expect(b.health[4].en).toBe('Hazardous');
    expect(publicConfig(b, findStation(b)!).health?.[4].en).toBe('Hazardous');
    configureStore({ repo: memoryRepo({ health: 'nope' }) });
    const c = await getSiteConfig();
    expect(c.health).toEqual(officialHealth());
    expect(c.error).toMatch(/คำอธิบายเกณฑ์ AQI/);
  });
});

describe('variable number of levels', () => {
  function sixLevels() {
    const l = OFFICIAL_LEVELS.map((x) => ({ ...x }));
    // แทรกระดับใหม่ระหว่าง 100 กับ 200
    l.splice(3, 0, { ...l[3], id: 'n1', max: 150, text: 'มีผลมาก', label: 'มีผลมาก', face: 3 });
    return l;
  }

  test('parseLevels accepts 2..10 levels, keeps ids and faces, rejects duplicate ids', () => {
    const r = parseLevels(sixLevels());
    expect(r.ok && r.value.map((x) => x.id)).toEqual(['l1', 'l2', 'l3', 'n1', 'l4', 'l5']);
    expect(r.ok && r.value[3].face).toBe(3);
    const two = parseLevels([OFFICIAL_LEVELS[0], { ...OFFICIAL_LEVELS[4], max: 500 }]);
    expect(two.ok).toBe(true);
    const dup = sixLevels();
    dup[3].id = 'l2';
    const d = parseLevels(dup);
    expect(d.ok && new Set(d.value.map((x) => x.id)).size).toBe(6);
  });

  test('realign keeps data by id, new levels copy the previous one, removed ones drop', () => {
    expect(realign(['a', 'b', 'c'], ['a', 'x', 'c'], [1, 2, 3], (v) => v)).toEqual([1, 1, 3]);
    expect(realign(['a', 'b', 'c'], ['c', 'a'], [1, 2, 3], (v) => v)).toEqual([3, 1]);
    expect(realign(['a'], ['x', 'a'], [7], (v) => v)).toEqual([7, 7]);
    expect(fitLength([1, 2, 3], 2, (v) => v)).toEqual([1, 2]);
    expect(fitLength([1, 2], 4, (v) => v)).toEqual([1, 2, 2, 2]);
  });

  test('six levels flow through config, tiers, public config and modal', async () => {
    const levels = sixLevels();
    const health = officialHealth();
    health.splice(3, 0, { ...health[3], en: 'Very Unhealthy' });
    const advice = DEFAULT_ADVICE_LIST.slice();
    advice.splice(3, 0, { ...advice[3], outdoor: 'งดเด็ดขาด' });
    configureStore({ repo: memoryRepo({ levels, health, advice }) });
    const cfg = await getSiteConfig();
    expect(cfg.error).toBeUndefined();
    expect(cfg.levels).toHaveLength(6);
    const pub = publicConfig(cfg, findStation(cfg)!);
    expect(pub.levels).toHaveLength(6);
    expect(pub.advice[3].outdoor).toBe('งดเด็ดขาด');
    expect(buildTiers(cfg.levels, cfg.advice)).toHaveLength(6);
    const html = buildAqiModal(cfg.levels, cfg.health);
    expect(html).toContain('style="--n:6"');
    expect(html.match(/class="aqi-tab[ "]/g)).toHaveLength(6);
    expect(html).toContain('Very Unhealthy');
    expect(levelsFromConfig(cfg.levels).map((l) => l.max)).toEqual(cfg.levels.map((l) => l.max));
  });

  test('stored advice with the wrong length is fitted, not discarded', async () => {
    configureStore({ repo: memoryRepo({ levels: sixLevels() }) });
    const cfg = await getSiteConfig();
    expect(cfg.levels).toHaveLength(6);
    expect(cfg.advice).toHaveLength(6);
    expect(cfg.health).toHaveLength(6);
  });
});

describe('advice topics (1–3, editable)', () => {
  const two = [
    { id: 'outdoor', title: 'ออกนอกบ้าน', icon: 'walk' },
    { id: 'tnew', title: 'เครื่องฟอกอากาศ', icon: 'fan' },
  ];
  test('parseTopics validates count, ids, titles and icons', () => {
    expect(parseTopics(two).ok).toBe(true);
    expect(parseTopics([]).ok).toBe(false);
    expect(parseTopics([...two, two[0], two[1]].map((t, i) => ({ ...t, id: 'x' + i }))).ok).toBe(false);
    const r = parseTopics([{ id: 'a', title: '', icon: 'nope' }, { id: 'a', title: 'ก', icon: 'run' }]);
    expect(!r.ok && r.errors.join(' ')).toMatch(/ไอคอนไม่ถูกต้อง.*ชื่อหัวข้อ ต้องไม่ว่าง.*ซ้ำ/);
  });

  test('parseAdvice keeps only current topics and requires each', () => {
    const rows = DEFAULT_ADVICE_LIST.map((a) => ({ ...a, tnew: 'เปิด' }));
    const ok = parseAdvice(rows, 5, two);
    expect(ok.ok && ok.value[0]).toEqual({ outdoor: 'ทำได้เต็มที่', tnew: 'เปิด' });
    expect(parseAdvice(DEFAULT_ADVICE_LIST, 5, two).ok).toBe(false);
  });

  test('custom topics flow through config; station advice missing a new topic uses the global text', async () => {
    const advice = DEFAULT_ADVICE_LIST.map((a, i) => ({ outdoor: a.outdoor, tnew: 'ฟอก ' + i }));
    const own = DEFAULT_ADVICE_LIST.map((a) => ({ ...a, outdoor: 'เฉพาะ' }));
    configureStore({ repo: memoryRepo({ topics: two, advice, stations: [station({ advice: own })] }) });
    const cfg = await getSiteConfig();
    expect(cfg.error).toBeUndefined();
    expect(cfg.topics).toEqual(two);
    const pub = publicConfig(cfg, findStation(cfg)!);
    expect(pub.topics).toEqual(two);
    expect(pub.advice[2]).toEqual({ outdoor: 'เฉพาะ', tnew: 'ฟอก 2' });
    expect(buildTiers(cfg.levels, pub.advice, cfg.topics)[2].advice).toEqual(['เฉพาะ', 'ฟอก 2']);
  });

  test('missing topics in DB = default three; save stores both', async () => {
    const repo = memoryRepo();
    configureStore({ repo });
    expect((await getSiteConfig()).topics.map((t) => t.id)).toEqual(['outdoor', 'mask', 'window']);
    await repo.saveAdvice(DEFAULT_ADVICE_LIST.map((a) => ({ outdoor: a.outdoor, tnew: 'x' })), two);
    invalidateConfig();
    expect((await getSiteConfig()).topics).toEqual(two);
  });

  test('detail markup: default topics untouched, custom topics replace the bar (escaped)', () => {
    const base = { levels: OFFICIAL_LEVELS, stationName: 'CMU' };
    const def = renderStationMarkup(DETAIL_MARKUP, { ...base, topics: undefined });
    expect(renderStationMarkup(DETAIL_MARKUP, { ...base, topics: [{ id: 'outdoor', title: 'กิจกรรมกลางแจ้ง', icon: 'run' }, { id: 'mask', title: 'หน้ากากอนามัย', icon: 'mask' }, { id: 'window', title: 'การระบายอากาศ', icon: 'door' }] })).toBe(def);
    const html = renderStationMarkup(DETAIL_MARKUP, { ...base, topics: [two[0], { ...two[1], title: '<b>ฟอก</b>' }] });
    expect(html).toContain('<div class="hero-actions" style="--n:2">');
    expect(html.match(/class="act-right"/g)).toHaveLength(2);
    expect(html).toContain('&lt;b&gt;ฟอก&lt;/b&gt;');
    expect(html).toContain('fa-fan');
    expect(html).not.toContain('id="act-mask"');
    expect(html).toContain('id="metric-modal"');
  });
});
