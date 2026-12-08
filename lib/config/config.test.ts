import { afterEach, describe, expect, test } from 'vitest';
import { AQI_LEVELS, levelsFromConfig } from '../aqi-levels';
import { buildTiers, TIERS } from '../tiers';
import { DEFAULT_ADVICE_LIST, OFFICIAL_LEVELS } from './defaults';
import { parseAdvice, parseLevels, parseStation } from './schema';
import { configureStore, findStation, getSiteConfig, invalidateConfig, publicConfig, type ConfigRepo } from './store';
import type { Station } from './types';

function station(over: Partial<Station>): Station {
  return { id: 1, slug: 'cmu', name: 'CMU', sourceUrl: 'https://x.test/a', enabled: true, isDefault: true, sort: 0, advice: null, ...over };
}

function memoryRepo(init: { levels?: unknown; advice?: unknown; stations?: Station[] } = {}) {
  const db = { levels: init.levels ?? OFFICIAL_LEVELS, advice: init.advice ?? DEFAULT_ADVICE_LIST, stations: init.stations ?? [station({})] };
  let loads = 0;
  const repo: ConfigRepo & { loads: () => number; fail: boolean } = {
    fail: false,
    loads: () => loads,
    async load() {
      loads++;
      if (repo.fail) throw new Error('connection refused');
      return { levels: db.levels, advice: db.advice, stations: db.stations };
    },
    async saveLevels(l) { db.levels = l; },
    async saveAdvice(a) { db.advice = a; },
    async createStation() { return 2; },
    async updateStation() {},
    async setStationAdvice() {},
    async setDefaultStation() {},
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
    expect(t[0].mask).toBe('ใส่ก็ได้');
  });
});

describe('schema', () => {
  test('accepts the official levels and default advice', () => {
    expect(parseLevels(OFFICIAL_LEVELS).ok).toBe(true);
    expect(parseAdvice(DEFAULT_ADVICE_LIST).ok).toBe(true);
  });
  test('rejects wrong count, bad colour, non-increasing max and empty text', () => {
    expect(parseLevels(OFFICIAL_LEVELS.slice(0, 4)).ok).toBe(false);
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
    expect(r.ok && r.value[0].color).toBe('#00CCFF');
  });
  test('station slug, url and reserved words', () => {
    expect(parseStation({ slug: 'mae-rim', name: 'แม่ริม', sourceUrl: 'https://a.test/api', enabled: 'on' })).toEqual({
      ok: true,
      value: { slug: 'mae-rim', name: 'แม่ริม', sourceUrl: 'https://a.test/api', enabled: true, sort: 0 },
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
    await repo.saveLevels(levels);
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
