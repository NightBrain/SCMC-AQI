import { describe, expect, test } from 'vitest';
import { allowLoginAttempt, checkPassword, clientIp, createSessionToken, resetLoginAttempts, SESSION_TTL_MS, verifySessionToken } from './session';

const env = { ADMIN_PASSWORD: 'correct horse', SESSION_SECRET: 'test-secret' } as unknown as NodeJS.ProcessEnv;

describe('admin session', () => {
  test('password check', () => {
    expect(checkPassword('correct horse', env)).toBe(true);
    expect(checkPassword('correct hors', env)).toBe(false);
    expect(checkPassword('', env)).toBe(false);
    expect(checkPassword('x', {} as NodeJS.ProcessEnv)).toBe(false);
  });

  test('token is valid until it expires', () => {
    const t = createSessionToken(1_000, env);
    expect(verifySessionToken(t, 1_000 + SESSION_TTL_MS - 1, env)).toBe(true);
    expect(verifySessionToken(t, 1_000 + SESSION_TTL_MS + 1, env)).toBe(false);
  });

  test('tampered, foreign-secret, malformed and disabled-admin tokens are rejected', () => {
    const t = createSessionToken(1_000, env);
    const [body, sig] = t.split('.');
    const longer = Buffer.from(JSON.stringify({ exp: 9e15 })).toString('base64url');
    expect(verifySessionToken(longer + '.' + sig, 2_000, env)).toBe(false);
    expect(verifySessionToken(body + '.' + sig.slice(0, -2) + 'AA', 2_000, env)).toBe(false);
    expect(verifySessionToken(t, 2_000, { ...env, SESSION_SECRET: 'other' })).toBe(false);
    expect(verifySessionToken('garbage', 2_000, env)).toBe(false);
    expect(verifySessionToken(undefined, 2_000, env)).toBe(false);
    expect(verifySessionToken(t, 2_000, { SESSION_SECRET: 'test-secret' } as unknown as NodeJS.ProcessEnv)).toBe(false);
  });

  test('login attempts are limited to 5 per minute per IP', () => {
    const ip = 'test-ip-' + Math.random();
    for (let i = 0; i < 5; i++) expect(allowLoginAttempt(ip, 0)).toBe(true);
    expect(allowLoginAttempt(ip, 1_000)).toBe(false);
    expect(allowLoginAttempt('another-' + ip, 1_000)).toBe(true);
    expect(allowLoginAttempt(ip, 61_000)).toBe(true);
    resetLoginAttempts(ip);
  });

  test('client IP prefers the first X-Forwarded-For entry', () => {
    const h = (o: Record<string, string>) => ({ get: (k: string) => o[k] ?? null });
    expect(clientIp(h({ 'x-forwarded-for': '1.2.3.4, 10.0.0.1' }))).toBe('1.2.3.4');
    expect(clientIp(h({ 'x-real-ip': '5.6.7.8' }))).toBe('5.6.7.8');
    expect(clientIp(h({}))).toBe('local');
  });
});
