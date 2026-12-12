// เข้าสู่ระบบด้วย CMU Account (OpenID Connect: authorization code + PKCE)
// ใช้ Microsoft Entra ID (CMU EntraID) ตั้งค่าด้วย env 4 ตัว: MICROSOFT_CLIENT_ID, MICROSOFT_CLIENT_SECRET,
// MICROSOFT_REDIRECT_URI, MICROSOFT_TENANT_ID (ไม่ตั้ง tenant = ใช้โดเมน cmu.ac.th)
// ตั้ง MICROSOFT_CLIENT_ID + MICROSOFT_CLIENT_SECRET = เปิดปุ่ม "เข้าสู่ระบบด้วย CMU Account"
import { createHash, randomBytes } from 'node:crypto';
import { CMU_DOMAIN } from './user-rules';

export const DEFAULT_ISSUER = 'https://login.microsoftonline.com/cmu.ac.th/v2.0';
const ISSUER_BASE = 'https://login.microsoftonline.com/';
export const OAUTH_COOKIE = 'scmc_oauth';
export const CALLBACK_PATH = '/admin/auth/cmu/callback';

export const GRAPH_PHOTO_URL = 'https://graph.microsoft.com/v1.0/me/photos/96x96/$value';
/** รูปโปรไฟล์ใหญ่ได้ไม่เกินนี้ (เก็บเป็น data URL ในฐานข้อมูล) */
export const MAX_AVATAR_BYTES = 64 * 1024;

export type CmuConfig = {
  issuer: string;
  clientId: string;
  clientSecret: string;
  redirectUri: string | null;
  /** URL รูปโปรไฟล์ (ใช้ access token) null = ไม่ดึงรูป */
  photoUrl?: string | null;
};

export function cmuConfig(env: NodeJS.ProcessEnv = process.env): CmuConfig | null {
  const clientId = env.MICROSOFT_CLIENT_ID?.trim();
  const clientSecret = env.MICROSOFT_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) return null;
  const tenant = env.MICROSOFT_TENANT_ID?.trim();
  const issuer = tenant ? ISSUER_BASE + encodeURIComponent(tenant) + '/v2.0' : DEFAULT_ISSUER;
  return {
    issuer,
    clientId,
    clientSecret,
    redirectUri: env.MICROSOFT_REDIRECT_URI?.trim() || null,
    // รูปโปรไฟล์ดึงจาก Microsoft Graph (ใช้ access token ที่ได้ตอนล็อกอิน)
    photoUrl: GRAPH_PHOTO_URL,
  };
}

export function cmuEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return cmuConfig(env) !== null;
}

export function cmuAllowedDomain(env: NodeJS.ProcessEnv = process.env): string {
  return (env.CMU_ALLOWED_DOMAIN?.trim() || CMU_DOMAIN).toLowerCase();
}

type Discovery = { issuer: string; authorization_endpoint: string; token_endpoint: string };
const g = globalThis as unknown as { __oidc?: Map<string, { at: number; doc: Discovery }> };

/** อ่าน .well-known/openid-configuration (cache 1 ชั่วโมง) */
export async function discover(issuer: string, fetchImpl: typeof fetch = fetch): Promise<Discovery> {
  if (!g.__oidc) g.__oidc = new Map();
  const hit = g.__oidc.get(issuer);
  if (hit && Date.now() - hit.at < 3600_000) return hit.doc;
  const res = await fetchImpl(issuer + '/.well-known/openid-configuration', { signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error('discovery HTTP ' + res.status);
  const doc = (await res.json()) as Discovery;
  if (!doc.authorization_endpoint || !doc.token_endpoint || !doc.issuer) throw new Error('discovery ไม่ครบ');
  g.__oidc.set(issuer, { at: Date.now(), doc });
  return doc;
}

const b64u = (b: Buffer) => b.toString('base64url');

/** ค่าสุ่มของหนึ่งรอบล็อกอิน: state กันปลอมคำขอ, nonce ผูก id_token, verifier ของ PKCE */
export function newLoginRound() {
  const verifier = b64u(randomBytes(32));
  return {
    state: b64u(randomBytes(16)),
    nonce: b64u(randomBytes(16)),
    verifier,
    challenge: b64u(createHash('sha256').update(verifier).digest()),
  };
}

export function authorizeUrl(d: Discovery, cfg: CmuConfig, redirectUri: string, r: { state: string; nonce: string; challenge: string }): string {
  const u = new URL(d.authorization_endpoint);
  u.searchParams.set('client_id', cfg.clientId);
  u.searchParams.set('response_type', 'code');
  u.searchParams.set('redirect_uri', redirectUri);
  u.searchParams.set('response_mode', 'query');
  // ขอสิทธิ์อ่านโปรไฟล์ตัวเอง (รูป) จาก Microsoft Graph เมื่อจะดึงรูปจาก Graph
  const graph = cfg.photoUrl?.startsWith('https://graph.microsoft.com/');
  u.searchParams.set('scope', 'openid profile email' + (graph ? ' User.Read' : ''));
  u.searchParams.set('state', r.state);
  u.searchParams.set('nonce', r.nonce);
  u.searchParams.set('code_challenge', r.challenge);
  u.searchParams.set('code_challenge_method', 'S256');
  u.searchParams.set('prompt', 'select_account');
  return u.toString();
}

/** แลก code เป็น id_token (+ access token สำหรับดึงรูป) ที่ token endpoint (ส่ง client secret + PKCE verifier) */
export async function exchangeCode(
  d: Discovery,
  cfg: CmuConfig,
  redirectUri: string,
  code: string,
  verifier: string,
  fetchImpl: typeof fetch = fetch,
): Promise<{ idToken: string; accessToken: string | null }> {
  const body = new URLSearchParams({
    grant_type: 'authorization_code',
    code,
    redirect_uri: redirectUri,
    client_id: cfg.clientId,
    client_secret: cfg.clientSecret,
    code_verifier: verifier,
  });
  const res = await fetchImpl(d.token_endpoint, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
    body,
    signal: AbortSignal.timeout(10000),
  });
  const json = (await res.json().catch(() => ({}))) as { id_token?: string; access_token?: string; error?: string; error_description?: string };
  if (!res.ok || !json.id_token) throw new Error('token: ' + (json.error || 'HTTP ' + res.status) + (json.error_description ? ' ' + json.error_description.split('\n')[0] : ''));
  return { idToken: json.id_token, accessToken: typeof json.access_token === 'string' ? json.access_token : null };
}

/**
 * ดึงรูปโปรไฟล์เป็น data URL
 * คืน null = บัญชีไม่มีรูป (404), undefined = ดึงไม่สำเร็จ (คงรูปเดิมไว้)
 */
export async function fetchAvatar(url: string, accessToken: string, fetchImpl: typeof fetch = fetch): Promise<string | null | undefined> {
  try {
    const res = await fetchImpl(url, { headers: { authorization: 'Bearer ' + accessToken }, signal: AbortSignal.timeout(5000) });
    if (res.status === 404) return null;
    if (!res.ok) return undefined;
    const type = (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    if (!/^image\/(jpeg|png|gif|webp)$/.test(type)) return undefined;
    const buf = Buffer.from(await res.arrayBuffer());
    if (!buf.length || buf.length > MAX_AVATAR_BYTES) return undefined;
    return 'data:' + type + ';base64,' + buf.toString('base64');
  } catch {
    return undefined;
  }
}

/**
 * ตรวจ id_token และคืนอีเมล
 * ได้ id_token ตรงจาก token endpoint ผ่าน HTTPS ด้วย client secret จึงตรวจ claims ตาม OIDC Core 3.1.3.7
 * (iss, aud, exp, nonce) โดยไม่ต้องตรวจลายเซ็นซ้ำ
 */
export function readIdToken(idToken: string, expect: { issuer: string; clientId: string; nonce: string; now?: number }): { email: string; name: string } {
  const parts = idToken.split('.');
  if (parts.length !== 3) throw new Error('id_token รูปแบบผิด');
  let c: Record<string, unknown>;
  try {
    c = JSON.parse(Buffer.from(parts[1], 'base64url').toString());
  } catch {
    throw new Error('id_token อ่านไม่ได้');
  }
  const now = Math.floor((expect.now ?? Date.now()) / 1000);
  if (c.iss !== expect.issuer) throw new Error('iss ไม่ตรง');
  const aud = Array.isArray(c.aud) ? c.aud : [c.aud];
  if (!aud.includes(expect.clientId)) throw new Error('aud ไม่ตรง');
  if (typeof c.exp !== 'number' || c.exp + 60 < now) throw new Error('id_token หมดอายุ');
  if (c.nonce !== expect.nonce) throw new Error('nonce ไม่ตรง');
  const raw = [c.email, c.preferred_username, c.upn].find((x) => typeof x === 'string' && x.includes('@')) as string | undefined;
  if (!raw) throw new Error('ไม่มีอีเมลใน id_token');
  return { email: raw.trim().toLowerCase(), name: typeof c.name === 'string' ? c.name : '' };
}

/** redirect URI: ตั้งเองใน env (แนะนำเมื่ออยู่หลัง reverse proxy) หรือเดาจาก host ของ request */
export function redirectUriFor(cfg: CmuConfig, headers: { get(name: string): string | null }): string {
  if (cfg.redirectUri) return cfg.redirectUri;
  const proto = (headers.get('x-forwarded-proto') || 'http').split(',')[0].trim();
  const host = (headers.get('x-forwarded-host') || headers.get('host') || 'localhost').split(',')[0].trim();
  return proto + '://' + host + CALLBACK_PATH;
}
