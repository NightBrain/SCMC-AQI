// ค่าเริ่มต้นจากโค้ด: ใช้ตอนสร้างตารางครั้งแรก และใช้แทนเมื่อไม่ได้ตั้ง DB หรือ DB ล่ม
import { AQI_LEVELS, levelsToConfig } from '../aqi-levels';
import { UPSTREAM_URL } from '../air-server';
import { DEFAULT_ADVICE } from '../tiers';
import type { Advice, LevelConfig, SiteConfig, Station } from './types';

export const OFFICIAL_LEVELS: LevelConfig[] = levelsToConfig(AQI_LEVELS);

export const DEFAULT_ADVICE_LIST: Advice[] = DEFAULT_ADVICE.map((a) => ({ ...a }));

export const DEFAULT_STATION: Station = {
  id: 0,
  slug: 'cmu',
  name: 'CMU AQM Station',
  sourceUrl: UPSTREAM_URL,
  enabled: true,
  isDefault: true,
  sort: 0,
  advice: null,
};

export function defaultSiteConfig(error?: string): SiteConfig {
  return {
    levels: OFFICIAL_LEVELS.map((l) => ({ ...l })),
    advice: DEFAULT_ADVICE_LIST.map((a) => ({ ...a })),
    stations: [{ ...DEFAULT_STATION }],
    source: 'default',
    error,
  };
}
