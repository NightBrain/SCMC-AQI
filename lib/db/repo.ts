// เก็บค่าตั้งของเว็บใน PostgreSQL (ตาราง stations + app_settings)
// สร้างตารางและใส่ค่าเริ่มต้นเองครั้งแรกที่ใช้ (ไม่ต้องรัน migration แยก)
import { Pool, type PoolClient } from 'pg';
import { DEFAULT_ADVICE_LIST, DEFAULT_STATION, OFFICIAL_LEVELS } from '../config/defaults';
import type { StationInput } from '../config/schema';
import type { ConfigRepo } from '../config/store';
import type { Advice, LevelConfig, Station } from '../config/types';

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS stations (
  id serial PRIMARY KEY,
  slug text NOT NULL UNIQUE,
  name text NOT NULL,
  source_url text NOT NULL,
  enabled boolean NOT NULL DEFAULT true,
  is_default boolean NOT NULL DEFAULT false,
  sort integer NOT NULL DEFAULT 0,
  advice jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS stations_one_default ON stations ((true)) WHERE is_default;
CREATE TABLE IF NOT EXISTS app_settings (
  key text PRIMARY KEY,
  value jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
`;

// เลขล็อกของ pg_advisory_xact_lock กันสอง process สร้างตาราง/ใส่ค่าเริ่มต้นพร้อมกัน
const MIGRATE_LOCK = 734512001;

type Row = {
  id: number;
  slug: string;
  name: string;
  source_url: string;
  enabled: boolean;
  is_default: boolean;
  sort: number;
  advice: Advice[] | null;
};

function toStation(r: Row): Station {
  return {
    id: r.id,
    slug: r.slug,
    name: r.name,
    sourceUrl: r.source_url,
    enabled: r.enabled,
    isDefault: r.is_default,
    sort: r.sort,
    advice: r.advice,
  };
}

/** ข้อผิดพลาดที่แสดงให้ผู้ดูแลเห็นได้ (เช่น slug ซ้ำ) */
export class RepoError extends Error {}

export function createPgRepo(connectionString: string): ConfigRepo {
  // container จำกัด RAM: ใช้ connection น้อย และปิดตัวที่ว่างเร็ว
  const pool = new Pool({
    connectionString,
    max: 3,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 3_000,
    statement_timeout: 5_000,
  });
  pool.on('error', (e) => console.error('[db] pool error:', e.message));

  let ready: Promise<void> | null = null;
  function migrate(): Promise<void> {
    if (!ready) {
      ready = tx(async (c) => {
        await c.query('SELECT pg_advisory_xact_lock($1)', [MIGRATE_LOCK]);
        await c.query(SCHEMA_SQL);
        await c.query(
          `INSERT INTO stations (slug, name, source_url, enabled, is_default, sort)
           SELECT $1, $2, $3, true, true, 0 WHERE NOT EXISTS (SELECT 1 FROM stations)`,
          [DEFAULT_STATION.slug, DEFAULT_STATION.name, DEFAULT_STATION.sourceUrl],
        );
        await c.query(
          `INSERT INTO app_settings (key, value) VALUES ('aqi_levels', $1), ('advice', $2)
           ON CONFLICT (key) DO NOTHING`,
          [JSON.stringify(OFFICIAL_LEVELS), JSON.stringify(DEFAULT_ADVICE_LIST)],
        );
      }).catch((e) => {
        ready = null; // ลองใหม่ครั้งถัดไป
        throw e;
      });
    }
    return ready;
  }

  async function tx<T>(fn: (c: PoolClient) => Promise<T>): Promise<T> {
    const c = await pool.connect();
    try {
      await c.query('BEGIN');
      const out = await fn(c);
      await c.query('COMMIT');
      return out;
    } catch (e) {
      await c.query('ROLLBACK').catch(() => {});
      throw e;
    } finally {
      c.release();
    }
  }

  function friendly(e: unknown): never {
    const code = (e as { code?: string }).code;
    if (code === '23505') throw new RepoError('ชื่อใน URL นี้มีสถานีอื่นใช้แล้ว');
    throw e;
  }

  async function saveSetting(key: string, value: unknown) {
    await migrate();
    await pool.query(
      `INSERT INTO app_settings (key, value, updated_at) VALUES ($1, $2, now())
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
      [key, JSON.stringify(value)],
    );
  }

  return {
    async load() {
      await migrate();
      const settings = await pool.query<{ key: string; value: unknown }>('SELECT key, value FROM app_settings');
      const map: Record<string, unknown> = {};
      for (const r of settings.rows) map[r.key] = r.value;
      const rows = await pool.query<Row>('SELECT * FROM stations ORDER BY sort, id');
      return { levels: map.aqi_levels, advice: map.advice, stations: rows.rows.map(toStation) };
    },

    saveLevels: (levels: LevelConfig[]) => saveSetting('aqi_levels', levels),
    saveAdvice: (advice: Advice[]) => saveSetting('advice', advice),

    async createStation(input: StationInput) {
      await migrate();
      try {
        const r = await pool.query<{ id: number }>(
          `INSERT INTO stations (slug, name, source_url, enabled, sort) VALUES ($1, $2, $3, $4, $5) RETURNING id`,
          [input.slug, input.name, input.sourceUrl, input.enabled, input.sort],
        );
        return r.rows[0].id;
      } catch (e) {
        friendly(e);
      }
    },

    async updateStation(id: number, input: StationInput) {
      await migrate();
      try {
        await tx(async (c) => {
          const r = await c.query<{ is_default: boolean }>('SELECT is_default FROM stations WHERE id = $1 FOR UPDATE', [id]);
          if (!r.rowCount) throw new RepoError('ไม่พบสถานีนี้');
          if (r.rows[0].is_default && !input.enabled) throw new RepoError('ปิดสถานีหลักไม่ได้ ให้ตั้งสถานีอื่นเป็นสถานีหลักก่อน');
          await c.query(
            `UPDATE stations SET slug = $2, name = $3, source_url = $4, enabled = $5, sort = $6, updated_at = now() WHERE id = $1`,
            [id, input.slug, input.name, input.sourceUrl, input.enabled, input.sort],
          );
        });
      } catch (e) {
        friendly(e);
      }
    },

    async setStationAdvice(id: number, advice: Advice[] | null) {
      await migrate();
      const r = await pool.query('UPDATE stations SET advice = $2, updated_at = now() WHERE id = $1', [
        id,
        advice === null ? null : JSON.stringify(advice),
      ]);
      if (!r.rowCount) throw new RepoError('ไม่พบสถานีนี้');
    },

    async setDefaultStation(id: number) {
      await migrate();
      await tx(async (c) => {
        const r = await c.query<{ enabled: boolean }>('SELECT enabled FROM stations WHERE id = $1 FOR UPDATE', [id]);
        if (!r.rowCount) throw new RepoError('ไม่พบสถานีนี้');
        if (!r.rows[0].enabled) throw new RepoError('สถานีที่ปิดอยู่ตั้งเป็นสถานีหลักไม่ได้');
        await c.query('UPDATE stations SET is_default = false, updated_at = now() WHERE is_default AND id <> $1', [id]);
        await c.query('UPDATE stations SET is_default = true, updated_at = now() WHERE id = $1', [id]);
      });
    },
  };
}
