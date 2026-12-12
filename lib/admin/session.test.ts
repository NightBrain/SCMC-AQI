import { describe, expect, test } from 'vitest';
import { hashPassword, passwordError, passwordStamp, verifyPassword } from './password';
import { userInputErrors } from './users';
import { allowLoginAttempt, clientIp, createSessionToken, resetLoginAttempts, SESSION_TTL_MS, sessionCookieSecure, verifySessionToken } from './session';

const env = { SESSION_SECRET: 'test-secret' } as unknown as NodeJS.ProcessEnv;

describe('admin session', () => {
  test('token is valid until it expires', () => {
    const t = createSessionToken({ u: 'somchai', st: 'abc' }, 1_000, env);
    expect(verifySessionToken(t, 1_000 + SESSION_TTL_MS - 1, env)).toEqual({ u: 'somchai', st: 'abc' });
    expect(verifySessionToken(t, 1_000 + SESSION_TTL_MS + 1, env)).toBeNull();
  });

  test('tampered, foreign-secret and malformed tokens are rejected', () => {
    const t = createSessionToken({ u: 'admin' }, 1_000, env);
    const [body, sig] = t.split('.');
    const longer = Buffer.from(JSON.stringify({ u: 'admin', exp: 9e15 })).toString('base64url');
    expect(verifySessionToken(longer + '.' + sig, 2_000, env)).toBeNull();
    expect(verifySessionToken(body + '.' + sig.slice(0, -2) + 'AA', 2_000, env)).toBeNull();
    expect(verifySessionToken(t, 2_000, { ...env, SESSION_SECRET: 'other' })).toBeNull();
    expect(verifySessionToken('garbage', 2_000, env)).toBeNull();
    expect(verifySessionToken(undefined, 2_000, env)).toBeNull();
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

describe('admin users', () => {
  test('password hash verifies only the right password, salted and stamped', async () => {
    const h = await hashPassword('รหัสผ่านยาวพอ123');
    expect(h.startsWith('scrypt$')).toBe(true);
    expect(h).not.toContain('รหัสผ่าน');
    expect(await verifyPassword('รหัสผ่านยาวพอ123', h)).toBe(true);
    expect(await verifyPassword('รหัสผ่านยาวพอ124', h)).toBe(false);
    expect(await verifyPassword('x', 'garbage')).toBe(false);
    const h2 = await hashPassword('รหัสผ่านยาวพอ123');
    expect(h2).not.toBe(h);
    expect(passwordStamp(h)).not.toBe(passwordStamp(h2));
  });
  test('password and username rules', () => {
    expect(passwordError('short')).toMatch(/อย่างน้อย 8/);
    expect(passwordError('longenough', 'different')).toMatch(/ไม่ตรงกัน/);
    expect(passwordError('longenough', 'longenough')).toBeNull();
    expect(userInputErrors({ username: 'admin', name: 'x' })).toEqual([]);
    expect(userInputErrors({ username: 'Somchai', name: 'x' }).join()).toMatch(/ตัวพิมพ์เล็ก/);
    expect(userInputErrors({ username: 'somchai.k', name: '  ' }).join()).toMatch(/ชื่อที่แสดง/);
    expect(userInputErrors({ username: 'somchai.k', name: 'สมชาย' })).toEqual([]);
  });
});

describe('CMU Account (OIDC)', async () => {
  const { authorizeUrl, cmuConfig, newLoginRound, readIdToken, redirectUriFor } = await import('./cmu-oauth');
  const { cmuEmailError } = await import('./user-rules');
  const { signValue, verifySignedValue } = await import('./session');
  const tok = (c: object) => 'h.' + Buffer.from(JSON.stringify(c)).toString('base64url') + '.s';
  const ok = { iss: 'https://idp/t/v2.0', aud: 'cid', exp: 2_000, nonce: 'n1', preferred_username: 'Somchai.K@CMU.AC.TH', name: 'สมชาย' };
  const expect1 = { issuer: 'https://idp/t/v2.0', clientId: 'cid', nonce: 'n1', now: 1_000_000 };

  test('config reads the MICROSOFT_* variables; issuer defaults to the cmu.ac.th tenant', () => {
    expect(cmuConfig({} as NodeJS.ProcessEnv)).toBeNull();
    expect(cmuConfig({ MICROSOFT_CLIENT_ID: 'a' } as unknown as NodeJS.ProcessEnv)).toBeNull();
    const c = cmuConfig({ MICROSOFT_CLIENT_ID: 'a', MICROSOFT_CLIENT_SECRET: 'b' } as unknown as NodeJS.ProcessEnv)!;
    expect(c.issuer).toBe('https://login.microsoftonline.com/cmu.ac.th/v2.0');
    expect(c.redirectUri).toBeNull();
  });

  test('tenant id and redirect URI come from MICROSOFT_TENANT_ID / MICROSOFT_REDIRECT_URI', () => {
    const c = cmuConfig({
      MICROSOFT_CLIENT_ID: 'a',
      MICROSOFT_CLIENT_SECRET: 'b',
      MICROSOFT_TENANT_ID: '11111111-2222-3333-4444-555555555555',
      MICROSOFT_REDIRECT_URI: 'https://c-air.scmc.cmu.ac.th/admin/auth/cmu/callback',
    } as unknown as NodeJS.ProcessEnv)!;
    expect(c.issuer).toBe('https://login.microsoftonline.com/11111111-2222-3333-4444-555555555555/v2.0');
    expect(c.redirectUri).toBe('https://c-air.scmc.cmu.ac.th/admin/auth/cmu/callback');
  });

  test('authorize URL carries state, nonce and S256 PKCE', () => {
    const r = newLoginRound();
    const u = new URL(authorizeUrl({ issuer: 'x', authorization_endpoint: 'https://idp/auth', token_endpoint: 'https://idp/token' }, { issuer: 'x', clientId: 'cid', clientSecret: 's', redirectUri: null }, 'https://a/cb', r));
    expect(u.searchParams.get('state')).toBe(r.state);
    expect(u.searchParams.get('nonce')).toBe(r.nonce);
    expect(u.searchParams.get('code_challenge_method')).toBe('S256');
    expect(u.searchParams.get('code_challenge')).not.toBe(r.verifier);
    expect(u.searchParams.get('client_secret')).toBeNull();
  });

  test('id_token claims are checked and the email is lower-cased', () => {
    expect(readIdToken(tok(ok), expect1)).toEqual({ email: 'somchai.k@cmu.ac.th', name: 'สมชาย' });
    expect(() => readIdToken(tok({ ...ok, iss: 'https://evil' }), expect1)).toThrow(/iss/);
    expect(() => readIdToken(tok({ ...ok, aud: 'other' }), expect1)).toThrow(/aud/);
    expect(() => readIdToken(tok({ ...ok, nonce: 'n2' }), expect1)).toThrow(/nonce/);
    expect(() => readIdToken(tok({ ...ok, exp: 100 }), expect1)).toThrow(/หมดอายุ/);
    expect(() => readIdToken(tok({ ...ok, preferred_username: 'no-email' }), expect1)).toThrow(/อีเมล/);
    expect(() => readIdToken('bad', expect1)).toThrow();
  });

  test('redirect URI: env wins, else forwarded host/proto', () => {
    const h = (o: Record<string, string>) => ({ get: (k: string) => o[k] ?? null });
    const c = { issuer: 'x', clientId: 'a', clientSecret: 'b', redirectUri: null };
    expect(redirectUriFor(c, h({ host: 'localhost:6500' }))).toBe('http://localhost:6500/admin/auth/cmu/callback');
    expect(redirectUriFor(c, h({ host: 'x', 'x-forwarded-host': 'air.cmu.ac.th', 'x-forwarded-proto': 'https' }))).toBe('https://air.cmu.ac.th/admin/auth/cmu/callback');
    expect(redirectUriFor({ ...c, redirectUri: 'https://fixed/cb' }, h({}))).toBe('https://fixed/cb');
  });

  test('signed state cookie cannot be forged', () => {
    const s = signValue('{"s":"abc"}', env);
    expect(verifySignedValue(s, env)).toBe('{"s":"abc"}');
    expect(verifySignedValue(Buffer.from('{"s":"evil"}').toString('base64url') + '.' + s.split('.')[1], env)).toBeNull();
    expect(verifySignedValue(s, { ...env, SESSION_SECRET: 'other' })).toBeNull();
  });

  test('CMU email rules', () => {
    expect(cmuEmailError('somchai.k@cmu.ac.th')).toBeNull();
    expect(cmuEmailError('somchai@gmail.com')).toMatch(/cmu\.ac\.th/);
    expect(cmuEmailError('not an email')).toMatch(/ไม่ถูกต้อง/);
  });
});

describe('sessionCookieSecure', () => {
  const h = (o: Record<string, string>) => ({ get: (k: string) => o[k] ?? null });
  const prod = { NODE_ENV: 'production' } as NodeJS.ProcessEnv;
  test('Secure only when the request really came over https (behind a proxy)', () => {
    expect(sessionCookieSecure(h({ 'x-forwarded-proto': 'https' }), prod)).toBe(true);
    expect(sessionCookieSecure(h({ 'x-forwarded-proto': 'https,http' }), prod)).toBe(true);
    expect(sessionCookieSecure(h({ 'x-forwarded-proto': 'HTTPS' }), prod)).toBe(true);
  });
  test('plain http (e.g. http://ip:6500) must not set Secure or the browser drops the cookie', () => {
    expect(sessionCookieSecure(h({}), prod)).toBe(false);
    expect(sessionCookieSecure(h({ 'x-forwarded-proto': 'http' }), prod)).toBe(false);
  });
  test('never Secure outside production', () => {
    expect(sessionCookieSecure(h({ 'x-forwarded-proto': 'https' }), { NODE_ENV: 'development' } as NodeJS.ProcessEnv)).toBe(false);
  });
});

