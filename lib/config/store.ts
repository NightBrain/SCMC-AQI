// อ่านค่าตั้งของเว็บ (ระดับ AQI, คำแนะนำ, สถานี) จากฐานข้อมูล พร้อม cache ในหน่วยความจำ
// หลักการ: หน้าเว็บต้องไม่ล่มเพราะฐานข้อมูล ถ้าไม่ได้ตั้ง DATABASE_URL หรือ DB ล่ม ให้ใช้ค่าเริ่มต้นจากโค้ด
import { createPgRepo } from '../db/repo';
import { defaultSiteConfig, DEFAULT_STATION, upgradeLegacyLevelText } from './defaults';
import { parseAdvice, parseHealth, parseLevels, parseTopics, type StationInput } from './schema';
import { fitLength } from './realign';
import type { Advice, AdviceTopic, LevelConfig, LevelHealth, PublicConfig, SiteConfig, Station } from './types';

export interface ConfigRepo {
  /** health ไม่มี (DB เก่า) = ใช้ค่าทางการ */
  load(): Promise<{ levels: unknown; advice: unknown; health?: unknown; topics?: unknown; stations: Station[] }>;
  /**
   * บันทึกระดับ AQI + คำอธิบายในกล่องเกณฑ์ + คำแนะนำค่ากลาง + คำแนะนำเฉพาะสถานี (ที่จัดให้ตรงกับจำนวนระดับใหม่แล้ว)
   * ในครั้งเดียว เพื่อไม่ให้จำนวนระดับกับคำแนะนำไม่ตรงกัน
   */
  saveLevels(levels: LevelConfig[], health: LevelHealth[], advice: Advice[], stationAdvice: Array<{ id: number; advice: Advice[] }>): Promise<void>;
  /** บันทึกหัวข้อ + คำแนะนำค่ากลางพร้อมกัน (คำแนะนำเฉพาะสถานีที่ไม่มีหัวข้อใหม่ จะใช้ข้อความค่ากลางของหัวข้อนั้น) */
  saveAdvice(advice: Advice[], topics: AdviceTopic[]): Promise<void>;
  createStation(input: StationInput): Promise<number>;
  updateStation(id: number, input: StationInput): Promise<void>;
  setStationAdvice(id: number, advice: Advice[] | null): Promise<void>;
  setStationEnabled(id: number, enabled: boolean): Promise<void>;
  setDefaultStation(id: number): Promise<void>;
  deleteStation(id: number): Promise<void>;
}

const TTL_MS = 60 * 1000;
// อ่าน DB ไม่สำเร็จ: จำผลไว้สั้นกว่า เพื่อให้กลับมาใช้ DB ได้เร็วเมื่อ DB กลับมา แต่ไม่ยิง DB ทุก request
const FAIL_TTL_MS = 15 * 1000;

type State = {
  repo: ConfigRepo | null | undefined;
  cache: { at: number; ttl: number; value: SiteConfig } | null;
  inflight: Promise<SiteConfig> | null;
  /** ค่าล่าสุดที่อ่านจาก DB สำเร็จ ใช้ต่อเมื่อ DB ล่มชั่วคราว */
  lastGood: SiteConfig | null;
  now: () => number;
};

// ผูกกับ globalThis: Next อาจโหลดโมดูลนี้ซ้ำแยกกันระหว่าง route กับ page (แบบเดียวกับ air-service)
const g = globalThis as unknown as { __cfgStore?: State };
function state(): State {
  if (!g.__cfgStore) g.__cfgStore = { repo: undefined, cache: null, inflight: null, lastGood: null, now: Date.now };
  return g.__cfgStore;
}

/** ใช้ในเทสต์: กำหนด repo เอง (null = ไม่มี DB) และนาฬิกา */
export function configureStore(opts: { repo?: ConfigRepo | null; now?: () => number }) {
  const s = state();
  if (opts.repo !== undefined) s.repo = opts.repo;
  if (opts.now) s.now = opts.now;
  s.cache = null;
  s.inflight = null;
  s.lastGood = null;
}

export function getRepo(): ConfigRepo | null {
  const s = state();
  if (s.repo === undefined) {
    if (!process.env.DATABASE_URL) {
      s.repo = null;
    } else {
      s.repo = createPgRepo(process.env.DATABASE_URL);
    }
  }
  return s.repo;
}

/** ล้าง cache ทันที (เรียกหลังหลังบ้านบันทึก) */
export function invalidateConfig() {
  state().cache = null;
}

function fillTopics(own: unknown, global: Advice | undefined, topics: AdviceTopic[]): unknown {
  if (!own || typeof own !== 'object') return own;
  const o = own as Record<string, unknown>;
  const out: Record<string, unknown> = { ...o };
  for (const t of topics) if (typeof o[t.id] !== 'string' || !String(o[t.id]).trim()) out[t.id] = global?.[t.id];
  return out;
}

async function loadFromRepo(repo: ConfigRepo): Promise<SiteConfig> {
  const raw = await repo.load();
  const errors: string[] = [];
  const base = defaultSiteConfig();
  const levels = parseLevels(raw.levels);
  if (!levels.ok) errors.push('ระดับ AQI ในฐานข้อมูลไม่ถูกต้อง ใช้ค่าเริ่มต้นแทน');
  const lv = levels.ok ? upgradeLegacyLevelText(levels.value) : base.levels;
  const n = lv.length;
  // ข้อมูลที่ผูกกับระดับต้องมีเท่าจำนวนระดับ ไม่ตรง/เสีย = ใช้ค่าเริ่มต้น (ปรับความยาวให้ตรง)
  const health = raw.health === undefined ? null : parseHealth(raw.health, n);
  if (health && !health.ok) errors.push('คำอธิบายเกณฑ์ AQI ในฐานข้อมูลไม่ถูกต้อง ใช้ค่าเริ่มต้นแทน');
  const topicsR = raw.topics === undefined ? null : parseTopics(raw.topics);
  if (topicsR && !topicsR.ok) errors.push('หัวข้อคำแนะนำในฐานข้อมูลไม่ถูกต้อง ใช้ค่าเริ่มต้นแทน');
  const topics = topicsR && topicsR.ok ? topicsR.value : base.topics;
  const advice = parseAdvice(raw.advice, n, topics);
  if (!advice.ok) errors.push('คำแนะนำในฐานข้อมูลไม่ถูกต้อง ใช้ค่าเริ่มต้นแทน');
  const globalAdvice = advice.ok ? advice.value : fitLength(base.advice, n, (a) => ({ ...a }));
  const stations = raw.stations.map((st) => {
    // หัวข้อที่เพิ่มทีหลัง สถานียังไม่มีข้อความ: ใช้ข้อความค่ากลางของหัวข้อนั้น
    const filled = Array.isArray(st.advice) ? st.advice.map((a, i) => fillTopics(a, globalAdvice[i], topics)) : st.advice;
    const a = filled === null ? null : parseAdvice(filled, n, topics);
    return { ...st, advice: a && a.ok ? a.value : null };
  });
  const copyHealth = (h: LevelHealth): LevelHealth => ({ en: h.en, all: h.all.slice(), gen: h.gen.slice(), risk: h.risk.slice() });
  return {
    levels: lv,
    health: health && health.ok ? health.value : fitLength(base.health, n, copyHealth),
    advice: globalAdvice,
    topics,
    stations: stations.length ? stations : base.stations,
    source: 'db',
    error: errors.length ? errors.join(' / ') : undefined,
  };
}

export async function getSiteConfig(): Promise<SiteConfig> {
  const s = state();
  if (s.cache && s.now() - s.cache.at < s.cache.ttl) return s.cache.value;
  const repo = getRepo();
  if (!repo) {
    const value = defaultSiteConfig();
    s.cache = { at: s.now(), ttl: TTL_MS, value };
    return value;
  }
  if (!s.inflight) {
    s.inflight = loadFromRepo(repo)
      .then((value) => {
        s.cache = { at: s.now(), ttl: TTL_MS, value };
        s.lastGood = value;
        return value;
      })
      .catch((e: unknown) => {
        const msg = e instanceof Error ? e.message : String(e);
        const error = 'เชื่อมต่อฐานข้อมูลไม่ได้: ' + msg;
        // เคยอ่านได้แล้ว: ใช้ค่าล่าสุดต่อ (หน้า /s/<slug> ยังเปิดได้) ไม่เคย: ใช้ค่าเริ่มต้นจากโค้ด
        console.error('[config] อ่านฐานข้อมูลไม่สำเร็จ ใช้' + (s.lastGood ? 'ค่าล่าสุดที่อ่านได้' : 'ค่าเริ่มต้น') + 'แทน:', msg);
        const value: SiteConfig = s.lastGood ? { ...s.lastGood, source: 'stale', error } : defaultSiteConfig(error);
        s.cache = { at: s.now(), ttl: FAIL_TTL_MS, value };
        return value;
      })
      .finally(() => {
        s.inflight = null;
      });
  }
  return s.inflight;
}

/** สถานีจาก slug (เฉพาะที่เปิดอยู่) หรือสถานีหลักเมื่อไม่ระบุ slug */
export function findStation(cfg: SiteConfig, slug?: string | null): Station | null {
  const enabled = cfg.stations.filter((st) => st.enabled);
  if (slug) return enabled.find((st) => st.slug === slug) ?? null;
  return enabled.find((st) => st.isDefault) ?? enabled[0] ?? { ...DEFAULT_STATION };
}

export function adviceFor(cfg: SiteConfig, station: Station): Advice[] {
  return station.advice ?? cfg.advice;
}

export function publicConfig(cfg: SiteConfig, station: Station): PublicConfig {
  return {
    station: { slug: station.slug, name: station.name },
    levels: cfg.levels,
    advice: adviceFor(cfg, station),
    topics: cfg.topics,
    health: cfg.health,
  };
}
