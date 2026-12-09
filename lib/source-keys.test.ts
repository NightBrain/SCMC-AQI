import { describe, expect, test } from 'vitest';
import { createKeyStore, isKeyProvider, maskKey, validKey } from './source-keys';

const env = (o: Record<string, string>) => o as unknown as NodeJS.ProcessEnv;

describe('source keys', () => {
  test('key store: db value wins, falls back to env, clear works, providers are independent', async () => {
    const mem = new Map<string, unknown>();
    const repo = { getSetting: async (k: string) => mem.get(k) ?? null, setSetting: async (k: string, v: unknown) => void mem.set(k, v) };
    const waqi = createKeyStore(() => repo, 'waqi', env({ WAQI_API_TOKEN: 'envtoken123' }));
    const openaq = createKeyStore(() => repo, 'openaq', env({}));
    expect(await waqi.get()).toBe('envtoken123');
    await waqi.set('  dbtoken1234  ');
    expect(await waqi.get()).toBe('dbtoken1234');
    expect(await openaq.get()).toBeNull();
    await waqi.clear();
    expect(await waqi.get()).toBe('envtoken123');
    expect(await createKeyStore(() => null, 'openaq', env({})).get()).toBeNull();
  });

  test('validKey / maskKey / isKeyProvider', () => {
    expect(validKey('abcdef12-_34')).toBe(true);
    expect(validKey('short')).toBe(false);
    expect(validKey('has space 12345')).toBe(false);
    expect(validKey('a'.repeat(129))).toBe(false);
    expect(maskKey('abcdef123456')).toBe('••••••••3456');
    expect(maskKey('ab')).toBe('••••');
    expect(isKeyProvider('waqi')).toBe(true);
    expect(isKeyProvider('iqair')).toBe(false);
  });
});
