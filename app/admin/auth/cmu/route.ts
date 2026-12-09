// เริ่มเข้าสู่ระบบด้วย CMU Account: เก็บ state/nonce/PKCE ไว้ใน cookie ที่เซ็นแล้ว แล้วส่งไปหน้าเข้าสู่ระบบของ มช.
import { NextResponse, type NextRequest } from 'next/server';
import { authorizeUrl, cmuConfig, discover, newLoginRound, OAUTH_COOKIE, redirectUriFor } from '@/lib/admin/cmu-oauth';
import { signValue } from '@/lib/admin/session';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const cfg = cmuConfig();
  if (!cfg) return NextResponse.redirect(new URL('/admin/login?error=cmu-off', req.url), 303);
  let url: string;
  const round = newLoginRound();
  const redirectUri = redirectUriFor(cfg, req.headers);
  try {
    url = authorizeUrl(await discover(cfg.issuer), cfg, redirectUri, round);
  } catch (e) {
    console.error('[admin] CMU OAuth: อ่าน discovery ไม่สำเร็จ:', e instanceof Error ? e.message : e);
    return NextResponse.redirect(new URL('/admin/login?error=cmu-down', req.url), 303);
  }
  const res = NextResponse.redirect(url, 302);
  res.cookies.set(OAUTH_COOKIE, signValue(JSON.stringify({ s: round.state, n: round.nonce, v: round.verifier, r: redirectUri, exp: Date.now() + 10 * 60_000 })), {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production' && redirectUri.startsWith('https:'),
    // Lax: cookie ต้องถูกส่งไปกับคำขอ callback ที่ย้อนกลับมาจากเว็บ มช. (ข้ามไซต์แบบ top-level GET)
    sameSite: 'lax',
    path: '/admin/auth',
    maxAge: 600,
  });
  return res;
}
