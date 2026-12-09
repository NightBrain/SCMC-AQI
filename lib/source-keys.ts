// API key / token ของแหล่งข้อมูลที่ต้องใช้กุญแจ (WAQI, OpenAQ): ตั้งในหลังบ้านเก็บในฐานข้อมูล (app_settings) ไม่มี = ใช้ค่าจาก environment
export type KeyProvider = 'waqi' | 'openaq';

export const KEY_PROVIDERS: Record<KeyProvider, { setting: string; env: string; label: string; what: string }> = {
  waqi: { setting: 'waqi_api_token', env: 'WAQI_API_TOKEN', label: 'WAQI', what: 'token' },
  openaq: { setting: 'openaq_api_key', env: 'OPENAQ_API_KEY', label: 'OpenAQ', what: 'API key' },
};

export function isKeyProvider(v: unknown): v is KeyProvider {
  return v === 'waqi' || v === 'openaq';
}

type SettingsRepo = { getSetting(key: string): Promise<unknown>; setSetting(key: string, value: unknown): Promise<void> };

export function createKeyStore(getRepo: () => unknown, provider: KeyProvider, env: NodeJS.ProcessEnv = process.env) {
  const { setting, env: envName } = KEY_PROVIDERS[provider];
  const repo = (): SettingsRepo | null => {
    const r = getRepo() as Partial<SettingsRepo> | null;
    return r && typeof r.getSetting === 'function' && typeof r.setSetting === 'function' ? (r as SettingsRepo) : null;
  };
  return {
    async get(): Promise<string | null> {
      try {
        const v = await repo()?.getSetting(setting);
        if (typeof v === 'string' && v.trim()) return v.trim();
      } catch {
        // ฐานข้อมูลใช้ไม่ได้ชั่วคราว: ถอยไปใช้ค่าจาก environment
      }
      return env[envName]?.trim() || null;
    },
    async set(key: string): Promise<void> {
      const r = repo();
      if (!r) throw new Error('no repo');
      await r.setSetting(setting, key.trim());
    },
    async clear(): Promise<void> {
      await repo()?.setSetting(setting, '');
    },
  };
}

/** key ที่ยอมรับ: ตัวอักษร/ตัวเลข/ขีด 8–128 ตัว (กันค่าแปลกปลอมที่จะไปปนใน URL หรือ header) */
export function validKey(k: string): boolean {
  return /^[0-9A-Za-z_-]{8,128}$/.test(k.trim());
}

/** แสดง key แบบปกปิด: เห็นแค่ 4 ตัวท้าย */
export function maskKey(k: string): string {
  return k.length <= 4 ? '••••' : '••••••••' + k.slice(-4);
}
