// เก็บค่าตั้งของเว็บใน PostgreSQL (ตาราง stations + app_settings)
// สร้างตารางและใส่ค่าเริ่มต้นเองครั้งแรกที่ใช้ (ไม่ต้องรัน migration แยก)
import { Pool, type PoolClient } from 'pg';
import { DEFAULT_ADVICE_LIST, DEFAULT_STATION, OFFICIAL_LEVELS, officialHealth } from '../config/defaults';
import type { StationInput } from '../config/schema';
import type { ConfigRepo } from '../config/store';
import type { Advice, AdviceTopic, LevelConfig, LevelHealth, Station } from '../config/types';
import { MAX_DISPLAY_NAME } from '../admin/user-rules';
import type { AdminUser, UserInput, UserRepo } from '../admin/users';
import { ALL_STATIONS, type DustboyHour } from '../dustboy';
import type { CallKind, CallRepo, CallResult } from '../dustboy-quota';
import { aqiFromPm25, type DayStat } from '../history/daily';
import { KEEP_HOURS, type DustboyRepo } from '../dustboy-history';
import type { HistoryRepo } from '../history/store';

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
CREATE TABLE IF NOT EXISTS admin_users (
  id serial PRIMARY KEY,
  username text NOT NULL UNIQUE,
  name text NOT NULL,
  password_hash text NOT NULL,
  enabled boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_login_at timestamptz
);
-- พิกัดสถานี (ใช้หาสถานีที่ใกล้ผู้ดูที่สุด)
ALTER TABLE stations ADD COLUMN IF NOT EXISTS lat double precision;
ALTER TABLE stations ADD COLUMN IF NOT EXISTS lng double precision;
-- ผู้ใช้ CMU Account ไม่มีรหัสผ่านในระบบนี้ (เพิ่มคอลัมน์ให้ตารางที่สร้างไว้ก่อน)
ALTER TABLE admin_users ADD COLUMN IF NOT EXISTS auth text NOT NULL DEFAULT 'local';
ALTER TABLE admin_users ALTER COLUMN password_hash DROP NOT NULL;
-- รูปโปรไฟล์จากบัญชี CMU (data URL ขนาดเล็ก)
ALTER TABLE admin_users ADD COLUMN IF NOT EXISTS avatar text;
CREATE TABLE IF NOT EXISTS app_settings (
  key text PRIMARY KEY,
  value jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- ค่ารายวันของแต่ละสถานี (วันตามเวลาไทย) n = จำนวนชั่วโมงที่มีข้อมูล ใช้ตัดสินว่าแถวไหนครบกว่า
CREATE TABLE IF NOT EXISTS air_daily (
  station_id integer NOT NULL REFERENCES stations(id) ON DELETE CASCADE,
  day date NOT NULL,
  aqi integer,
  pm25 double precision,
  pm10 double precision,
  o3 double precision,
  co double precision,
  no2 double precision,
  so2 double precision,
  temp double precision,
  hum double precision,
  n integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (station_id, day)
);
-- ลมและความกดอากาศ (เพิ่มภายหลัง)
ALTER TABLE air_daily ADD COLUMN IF NOT EXISTS wind double precision;
ALTER TABLE air_daily ADD COLUMN IF NOT EXISTS press double precision;
-- ค่ารายวันของสถานี DustBoy (station = รหัสสถานีของ CCDC, '*' = จำนวนชั่วโมงที่ระบบเก็บได้ในวันนั้น)
-- last_hour = ชั่วโมงล่าสุดที่เฉลี่ยเข้าไปแล้ว ใช้กันนับชั่วโมงเดิมซ้ำ
CREATE TABLE IF NOT EXISTS dustboy_daily (
  station text NOT NULL,
  day date NOT NULL,
  pm25 double precision,
  n integer NOT NULL,
  last_hour timestamp NOT NULL,
  PRIMARY KEY (station, day)
);
-- ค่ารายชั่วโมงล่าสุดของทุกสถานี DustBoy (กราฟ 24 ชม. หน้ารายละเอียด) เก็บ 48 ชั่วโมง
CREATE TABLE IF NOT EXISTS dustboy_hourly (
  station text NOT NULL,
  hour timestamp NOT NULL,
  pm25 double precision NOT NULL,
  pm10 double precision,
  temp double precision,
  hum double precision,
  PRIMARY KEY (station, hour)
);
-- รายการสถานี DustBoy ล่าสุด และเวลาที่ดึงข้อมูลย้อนหลังของแต่ละสถานี (แยกจาก app_settings ที่ถูกอ่านทั้งตารางบ่อย)
CREATE TABLE IF NOT EXISTS dustboy_cache (
  key text PRIMARY KEY,
  value jsonb NOT NULL
);
-- ทุกครั้งที่เรียก API ของ CCDC (หน้าโควตาในหลังบ้าน) เก็บ 30 วัน
CREATE TABLE IF NOT EXISTS dustboy_calls (
  id serial PRIMARY KEY,
  at timestamptz NOT NULL DEFAULT now(),
  kind text NOT NULL,
  station text,
  result text NOT NULL DEFAULT 'running',
  detail text,
  ms integer
);
CREATE INDEX IF NOT EXISTS dustboy_calls_at ON dustboy_calls (at);
-- เคยเก็บค่า 0 ของสถานีที่ไม่มีเซนเซอร์สภาพอากาศเป็นค่าจริง (ความกดอากาศ 0 hPa เป็นไปไม่ได้): ล้างค่าสภาพอากาศของแถวเหล่านั้น
UPDATE air_daily SET temp = NULL, hum = NULL, wind = NULL, press = NULL WHERE press = 0;
`;

// คอลัมน์ค่ารายวันที่รวมกันเมื่อบันทึกซ้ำ: แถวใหม่ที่ครบกว่า (n มากกว่าหรือเท่า) ชนะ แต่ค่าที่ว่างไม่ลบค่าที่เก็บไว้แล้ว
// (ต้นทางบางตัวไม่ส่งบางค่า หรือค่าหายไปชั่วคราว) ส่วนแถวที่ครบน้อยกว่าเติมได้เฉพาะช่องที่ยังว่าง
const MERGE_COLS = ['aqi', 'pm25', 'pm10', 'o3', 'co', 'no2', 'so2', 'temp', 'hum', 'wind', 'press'];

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
  lat: number | null;
  lng: number | null;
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
    lat: r.lat,
    lng: r.lng,
    advice: r.advice,
  };
}

/** ข้อผิดพลาดที่แสดงให้ผู้ดูแลเห็นได้ (เช่น slug ซ้ำ) */
export class RepoError extends Error {}

type UserRow = { id: number; username: string; name: string; auth: string; enabled: boolean; created_at: Date; last_login_at: Date | null; password_hash: string | null; avatar: string | null };

function toUser(r: UserRow): AdminUser {
  return {
    id: r.id,
    username: r.username,
    auth: r.auth === 'cmu' ? 'cmu' : 'local',
    name: r.name,
    avatar: r.avatar ?? null,
    enabled: r.enabled,
    createdAt: r.created_at.toISOString(),
    lastLoginAt: r.last_login_at ? r.last_login_at.toISOString() : null,
  };
}

export type SettingsRepo = { getSetting(key: string): Promise<unknown>; setSetting(key: string, value: unknown): Promise<void> };

export function createPgRepo(connectionString: string): ConfigRepo & UserRepo & HistoryRepo & SettingsRepo & DustboyRepo & CallRepo {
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
          `INSERT INTO app_settings (key, value) VALUES ('aqi_levels', $1), ('advice', $2), ('aqi_health', $3)
           ON CONFLICT (key) DO NOTHING`,
          [JSON.stringify(OFFICIAL_LEVELS), JSON.stringify(DEFAULT_ADVICE_LIST), JSON.stringify(officialHealth())],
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

  const UPSERT_SQL = `INSERT INTO app_settings (key, value, updated_at) VALUES ($1, $2, now())
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`;

  async function insertHours(rows: DustboyHour[]) {
    const real = rows.filter((x) => x.station !== ALL_STATIONS && x.pm25 !== null);
    if (!real.length) return;
    await pool.query(
      `INSERT INTO dustboy_hourly (station, hour, pm25, pm10, temp, hum)
       SELECT x.station, x.hour, x.pm25, x.pm10, x.temp, x.hum
       FROM jsonb_to_recordset($1::jsonb) AS x(station text, hour timestamp, pm25 double precision, pm10 double precision, temp double precision, hum double precision)
       ON CONFLICT (station, hour) DO NOTHING`,
      [JSON.stringify(real)],
    );
  }

  return {
    async load() {
      await migrate();
      const settings = await pool.query<{ key: string; value: unknown }>('SELECT key, value FROM app_settings');
      const map: Record<string, unknown> = {};
      for (const r of settings.rows) map[r.key] = r.value;
      const rows = await pool.query<Row>('SELECT * FROM stations ORDER BY sort, id');
      return { levels: map.aqi_levels, advice: map.advice, health: map.aqi_health, topics: map.advice_topics, stations: rows.rows.map(toStation) };
    },

    /** ค่าตั้งทั่วไปแบบ key/value (ใช้เก็บค่าเฉลี่ย 24 ชม. รอบ 07:00 ของแต่ละสถานี) */
    async getSetting(key: string) {
      await migrate();
      const r = await pool.query<{ value: unknown }>('SELECT value FROM app_settings WHERE key = $1', [key]);
      return r.rows.length ? r.rows[0].value : null;
    },

    async setSetting(key: string, value: unknown) {
      await migrate();
      await pool.query(UPSERT_SQL, [key, JSON.stringify(value)]);
    },

    async saveLevels(levels: LevelConfig[], health: LevelHealth[], advice: Advice[], stationAdvice: Array<{ id: number; advice: Advice[] }>) {
      await migrate();
      await tx(async (c) => {
        await c.query(UPSERT_SQL, ['aqi_levels', JSON.stringify(levels)]);
        await c.query(UPSERT_SQL, ['aqi_health', JSON.stringify(health)]);
        await c.query(UPSERT_SQL, ['advice', JSON.stringify(advice)]);
        for (const s of stationAdvice) {
          await c.query('UPDATE stations SET advice = $2, updated_at = now() WHERE id = $1', [s.id, JSON.stringify(s.advice)]);
        }
      });
    },
    async saveAdvice(advice: Advice[], topics: AdviceTopic[]) {
      await migrate();
      await tx(async (c) => {
        await c.query(UPSERT_SQL, ['advice_topics', JSON.stringify(topics)]);
        await c.query(UPSERT_SQL, ['advice', JSON.stringify(advice)]);
      });
    },

    async listUsers() {
      await migrate();
      const r = await pool.query<UserRow>('SELECT * FROM admin_users ORDER BY username');
      return r.rows.map(toUser);
    },
    async findUser(username: string) {
      await migrate();
      const r = await pool.query<UserRow>('SELECT * FROM admin_users WHERE username = $1', [username]);
      return r.rows[0] ? { ...toUser(r.rows[0]), passwordHash: r.rows[0].password_hash } : null;
    },
    async createUser(input: UserInput & { passwordHash: string | null }) {
      await migrate();
      try {
        const r = await pool.query<{ id: number }>(
          'INSERT INTO admin_users (username, name, auth, password_hash) VALUES ($1, $2, $3, $4) RETURNING id',
          [input.username, input.name, input.auth, input.passwordHash],
        );
        return r.rows[0].id;
      } catch (e) {
        if ((e as { code?: string }).code === '23505') throw new RepoError(input.auth === 'cmu' ? 'อีเมลนี้มีอยู่ในรายชื่อผู้ใช้แล้ว' : 'ชื่อผู้ใช้นี้มีอยู่แล้ว');
        throw e;
      }
    },
    async updateUser(id: number, patch: { name: string; enabled: boolean }) {
      await migrate();
      await pool.query('UPDATE admin_users SET name = $2, enabled = $3 WHERE id = $1', [id, patch.name, patch.enabled]);
    },
    async setPassword(id: number, passwordHash: string) {
      await migrate();
      await pool.query('UPDATE admin_users SET password_hash = $2 WHERE id = $1', [id, passwordHash]);
    },
    async deleteUser(id: number) {
      await migrate();
      await pool.query('DELETE FROM admin_users WHERE id = $1', [id]);
    },
    async touchLogin(id: number, profile?: { name?: string; avatar?: string | null }) {
      const name = profile?.name?.trim().slice(0, MAX_DISPLAY_NAME) || null;
      const avatar = profile?.avatar;
      await pool.query(
        `UPDATE admin_users SET last_login_at = now(),
           name = COALESCE($2, name),
           avatar = CASE WHEN $3 THEN $4 ELSE avatar END
         WHERE id = $1`,
        [id, name, avatar !== undefined, avatar ?? null],
      );
    },

    async createStation(input: StationInput) {
      await migrate();
      try {
        const r = await pool.query<{ id: number }>(
          `INSERT INTO stations (slug, name, source_url, enabled, sort, lat, lng) VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
          [input.slug, input.name, input.sourceUrl, input.enabled, input.sort, input.lat, input.lng],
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
            `UPDATE stations SET slug = $2, name = $3, source_url = $4, enabled = $5, sort = $6, lat = $7, lng = $8, updated_at = now() WHERE id = $1`,
            [id, input.slug, input.name, input.sourceUrl, input.enabled, input.sort, input.lat, input.lng],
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

    async saveDays(stationId: number, days: DayStat[]) {
      if (!days.length) return;
      await migrate();
      await pool.query(
        `INSERT INTO air_daily (station_id, day, aqi, pm25, pm10, o3, co, no2, so2, temp, hum, wind, press, n, updated_at)
         SELECT $1, x.day, x.aqi, x.pm25, x.pm10, x.o3, x.co, x.no2, x.so2, x.temp, x.hum, x.wind, x.press, x.n, now()
         FROM jsonb_to_recordset($2::jsonb) AS x(day date, aqi integer, pm25 double precision, pm10 double precision,
           o3 double precision, co double precision, no2 double precision, so2 double precision,
           temp double precision, hum double precision, wind double precision, press double precision, n integer)
         ON CONFLICT (station_id, day) DO UPDATE SET
           ${MERGE_COLS.map((c) => `${c} = CASE WHEN EXCLUDED.n >= air_daily.n THEN COALESCE(EXCLUDED.${c}, air_daily.${c}) ELSE COALESCE(air_daily.${c}, EXCLUDED.${c}) END`).join(',\n           ')},
           n = GREATEST(air_daily.n, EXCLUDED.n), updated_at = now()`,
        [stationId, JSON.stringify(days)],
      );
    },

    async listDays(stationId: number, from: string, to: string) {
      await migrate();
      const r = await pool.query<DayStat>(
        `SELECT to_char(day, 'YYYY-MM-DD') AS day, aqi, pm25, pm10, o3, co, no2, so2, temp, hum, wind, press, n
         FROM air_daily WHERE station_id = $1 AND day BETWEEN $2::date AND $3::date ORDER BY day`,
        [stationId, from, to],
      );
      return r.rows;
    },

    async firstDay(stationId: number) {
      await migrate();
      const r = await pool.query<{ d: string | null }>(`SELECT to_char(min(day), 'YYYY-MM-DD') AS d FROM air_daily WHERE station_id = $1`, [stationId]);
      return r.rows[0]?.d ?? null;
    },

    async saveDustboyDays(station: string, days: Array<Pick<DayStat, 'day' | 'pm25' | 'n'>>) {
      await migrate();
      // 5 ปี = ราว 1,800 แถว แบ่งชุดให้แต่ละคำสั่งจบเร็ว
      for (let i = 0; i < days.length; i += 500) {
        await pool.query(
          `INSERT INTO dustboy_daily (station, day, pm25, n, last_hour)
           SELECT $1, x.day, x.pm25, x.n, x.day + time '07:00'
           FROM jsonb_to_recordset($2::jsonb) AS x(day date, pm25 double precision, n integer)
           ON CONFLICT (station, day) DO UPDATE SET pm25 = EXCLUDED.pm25, n = EXCLUDED.n, last_hour = EXCLUDED.last_hour
           WHERE EXCLUDED.n >= dustboy_daily.n`,
          [station, JSON.stringify(days.slice(i, i + 500))],
        );
      }
    },

    async saveDustboyHours(rows: DustboyHour[]) {
      if (!rows.length) return;
      await migrate();
      await pool.query(
        `INSERT INTO dustboy_daily AS d (station, day, pm25, n, last_hour)
         SELECT x.station, x.day, x.pm25, 1, x.hour
         FROM jsonb_to_recordset($1::jsonb) AS x(station text, day date, pm25 double precision, hour timestamp)
         ON CONFLICT (station, day) DO UPDATE SET pm25 = (d.pm25 * d.n + EXCLUDED.pm25) / (d.n + 1), n = d.n + 1, last_hour = EXCLUDED.last_hour
         WHERE d.last_hour < EXCLUDED.last_hour`,
        [JSON.stringify(rows)],
      );
      await insertHours(rows);
      await pool.query(`DELETE FROM dustboy_hourly WHERE hour < (now() AT TIME ZONE 'Asia/Bangkok') - make_interval(hours => $1)`, [KEEP_HOURS]);
    },

    async saveDustboyRecent(rows: DustboyHour[]) {
      await migrate();
      await insertHours(rows);
    },

    async listDustboyHours(station: string, from: string) {
      await migrate();
      const r = await pool.query<DustboyHour>(
        `SELECT station, to_char(hour, 'YYYY-MM-DD HH24:MI') AS hour, '' AS day, pm25, pm10, temp, hum
         FROM dustboy_hourly WHERE station = $1 AND hour >= $2::timestamp ORDER BY hour`,
        [station, from],
      );
      return r.rows;
    },

    async dustboyGap(from: string, to: string) {
      await migrate();
      const r = await pool.query<{ d: string | null }>(
        `SELECT to_char(min(g.day), 'YYYY-MM-DD') AS d
         FROM generate_series($1::date, $2::date, interval '1 day') AS g(day)
         LEFT JOIN dustboy_daily c ON c.station = $3 AND c.day = g.day::date
         WHERE COALESCE(c.n, 0) < 24`,
        [from, to, ALL_STATIONS],
      );
      return r.rows[0]?.d ?? null;
    },

    async listDustboyDays(station: string, from: string, to: string) {
      await migrate();
      const r = await pool.query<{ day: string; pm25: number; n: number }>(
        `SELECT to_char(day, 'YYYY-MM-DD') AS day, round(pm25::numeric, 2)::float8 AS pm25, n
         FROM dustboy_daily WHERE station = $1 AND pm25 IS NOT NULL AND day BETWEEN $2::date AND $3::date ORDER BY day`,
        [station, from, to],
      );
      return r.rows.map((x) => ({ ...x, aqi: aqiFromPm25(x.pm25), pm10: null, o3: null, co: null, no2: null, so2: null, temp: null, hum: null, wind: null, press: null }));
    },

    async firstDustboyDay(station: string, to: string) {
      await migrate();
      const r = await pool.query<{ d: string | null }>(`SELECT to_char(min(day), 'YYYY-MM-DD') AS d FROM dustboy_daily WHERE station = $1 AND pm25 IS NOT NULL AND day <= $2::date`, [station, to]);
      return r.rows[0]?.d ?? null;
    },

    async getDustboyCache(key: string) {
      await migrate();
      const r = await pool.query<{ value: unknown }>('SELECT value FROM dustboy_cache WHERE key = $1', [key]);
      return r.rows[0]?.value ?? null;
    },

    async setDustboyCache(key: string, value: unknown) {
      await migrate();
      await pool.query('INSERT INTO dustboy_cache (key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value', [key, JSON.stringify(value)]);
    },

    async addDustboyCall(kind: CallKind, station: string | null) {
      await migrate();
      await pool.query(`DELETE FROM dustboy_calls WHERE at < now() - interval '30 days'`);
      const r = await pool.query<{ id: number }>('INSERT INTO dustboy_calls (kind, station) VALUES ($1, $2) RETURNING id', [kind, station]);
      return r.rows[0].id;
    },

    async endDustboyCall(id: number, result: CallResult, detail: string | null, ms: number) {
      await pool.query('UPDATE dustboy_calls SET result = $2, detail = $3, ms = $4 WHERE id = $1', [id, result, detail, ms]);
    },

    async listDustboyCalls(sinceMs: number) {
      await migrate();
      const r = await pool.query<{ id: number; at: Date; kind: CallKind; station: string | null; result: CallResult; detail: string | null; ms: number | null }>(
        'SELECT id, at, kind, station, result, detail, ms FROM dustboy_calls WHERE at >= $1 ORDER BY at DESC, id DESC',
        [new Date(sinceMs)],
      );
      return r.rows.map((x) => ({ ...x, at: x.at.getTime() }));
    },

    async isBackfilled(stationId: number) {
      await migrate();
      const r = await pool.query('SELECT 1 FROM app_settings WHERE key = $1', ['history_backfill:v4:' + stationId]);
      return !!r.rowCount;
    },

    async markBackfilled(stationId: number) {
      await migrate();
      await pool.query(UPSERT_SQL, ['history_backfill:v4:' + stationId, JSON.stringify(true)]);
    },

    async deleteStation(id: number) {
      await migrate();
      await tx(async (c) => {
        const r = await c.query<{ slug: string; is_default: boolean }>('SELECT slug, is_default FROM stations WHERE id = $1 FOR UPDATE', [id]);
        if (!r.rowCount) throw new RepoError('ไม่พบสถานีนี้');
        if (r.rows[0].is_default) throw new RepoError('ลบสถานีหลักไม่ได้ ให้ตั้งสถานีอื่นเป็นสถานีหลักก่อน');
        await c.query('DELETE FROM stations WHERE id = $1', [id]);
        // ค่าเฉลี่ย 24 ชม. รอบ 07:00 ที่จำไว้ของสถานีนี้ไม่ต้องเก็บแล้ว
        await c.query('DELETE FROM app_settings WHERE key = ANY($1)', [['avg0700:' + r.rows[0].slug, 'hourly:' + r.rows[0].slug]]);
      });
    },

    async setStationEnabled(id: number, enabled: boolean) {
      await migrate();
      await tx(async (c) => {
        const r = await c.query<{ is_default: boolean }>('SELECT is_default FROM stations WHERE id = $1 FOR UPDATE', [id]);
        if (!r.rowCount) throw new RepoError('ไม่พบสถานีนี้');
        if (r.rows[0].is_default && !enabled) throw new RepoError('ปิดสถานีหลักไม่ได้ ให้ตั้งสถานีอื่นเป็นสถานีหลักก่อน');
        await c.query('UPDATE stations SET enabled = $2, updated_at = now() WHERE id = $1', [id, enabled]);
      });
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
