// ค่าเริ่มต้นจากโค้ด: ใช้ตอนสร้างตารางครั้งแรก และใช้แทนเมื่อไม่ได้ตั้ง DB หรือ DB ล่ม
import { AQI_LEVELS, levelsToConfig } from '../aqi-levels';
import { UPSTREAM_URL } from '../air-server';
import { DEFAULT_ADVICE } from '../tiers';
import { OFFICIAL_HEALTH } from '../aqi-modal-content';
import { DEFAULT_TOPICS } from '../advice-topics';
import type { Advice, AdviceTopic, LevelConfig, LevelHealth, SiteConfig, Station } from './types';

export const OFFICIAL_LEVELS: LevelConfig[] = levelsToConfig(AQI_LEVELS);

export function officialHealth(): LevelHealth[] {
  return OFFICIAL_HEALTH.map((h) => ({ en: h.en, all: h.all.slice(), gen: h.gen.slice(), risk: h.risk.slice() }));
}

export const DEFAULT_ADVICE_LIST: Advice[] = DEFAULT_ADVICE.map((a) => ({ ...a }));

export function defaultTopics(): AdviceTopic[] {
  return DEFAULT_TOPICS.map((t) => ({ ...t }));
}

export const DEFAULT_STATION: Station = {
  id: 0,
  slug: 'cmu',
  name: 'CMU AQM Station',
  sourceUrl: UPSTREAM_URL,
  enabled: true,
  isDefault: true,
  sort: 0,
  lat: null,
  lng: null,
  advice: null,
};

export function defaultSiteConfig(error?: string): SiteConfig {
  return {
    levels: OFFICIAL_LEVELS.map((l) => ({ ...l })),
    health: officialHealth(),
    advice: DEFAULT_ADVICE_LIST.map((a) => ({ ...a })),
    topics: defaultTopics(),
    stations: [{ ...DEFAULT_STATION }],
    source: 'default',
    error,
  };
}
