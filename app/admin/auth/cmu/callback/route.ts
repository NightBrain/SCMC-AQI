// รับผลจากหน้าเข้าสู่ระบบ CMU Account: ตรวจ state → แลก code → ตรวจ id_token → หาผู้ใช้ที่ผู้ดูแลเพิ่มไว้ → ออก session
import { NextResponse, type NextRequest } from 'next/server';
import { cmuAllowedDomain, cmuConfig, discover, exchangeCode, fetchAvatar, OAUTH_COOKIE, readIdToken } from '@/lib/admin/cmu-oauth';
import { userStamp } from '@/lib/admin/password';
import { clientIp, createSessionToken, SESSION_COOKIE, SESSION_TTL_MS, sessionCookieSecure, verifySignedValue } from '@/lib/admin/session';
import { getUserRepo } from '@/lib/admin/users';

export const dynamic = 'force-dynamic';

function log(req: NextRequest, who: string, what: string) {
  console.log('[admin] ' + new Date().toISOString() + ' ' + clientIp(req.headers) + ' ' + who + ' ' + what);
}

// ใช้หน้า HTML สั้น ๆ พาไปต่อ แทน HTTP redirect: คำขอนี้มาจากเว็บ มช. (ข้ามไซต์) ถ้า redirect ต่อทันที
// เบราว์เซอร์จะยังไม่ส่ง cookie session (SameSite=Strict) ไปกับ /admin ทำให้เด้งกลับหน้าล็อกอิน
function go(path: string): NextResponse {
  const html =
    '<!doctype html><meta charset="utf-8"><meta name="robots" content="noindex"><meta http-equiv="refresh" content="0;url=' +
    path +
    '"><title>กำลังเข้าสู่ระบบ…</title><p style="font-family:system-ui;padding:2rem">กำลังเข้าสู่ระบบ… <a href="' +
    path +
    '">ไปต่อ</a></p>';
  const res = new NextResponse(html, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
  res.cookies.set(OAUTH_COOKIE, '', { path: '/admin/auth', maxAge: 0 });
  return res;
}
const fail = (code: string) => go('/admin/login?error=' + code);

export async function GET(req: NextRequest) {
  const cfg = cmuConfig();
  if (!cfg) return fail('cmu-off');
  const q = req.nextUrl.searchParams;
  const raw = verifySignedValue(req.cookies.get(OAUTH_COOKIE)?.value);
  let round: { s: string; n: string; v: string; r: string; exp: number } | null = null;
  try {
    round = raw ? JSON.parse(raw) : null;
  } catch {}
  if (!round || round.exp < Date.now() || !q.get('state') || q.get('state') !== round.s) return fail('cmu-state');
  if (q.get('error')) {
    log(req, '-', 'cmu-login-cancelled ' + q.get('error'));
    return fail('cmu-cancel');
  }
  const code = q.get('code');
  if (!code) return fail('cmu-state');

  let email: string;
  let name: string;
  let accessToken: string | null;
  try {
    const d = await discover(cfg.issuer);
    const tokens = await exchangeCode(d, cfg, round.r, code, round.v);
    ({ email, name } = readIdToken(tokens.idToken, { issuer: d.issuer, clientId: cfg.clientId, nonce: round.n }));
    accessToken = tokens.accessToken;
  } catch (e) {
    console.error('[admin] CMU OAuth: ตรวจผลเข้าสู่ระบบไม่สำเร็จ:', e instanceof Error ? e.message : e);
    return fail('cmu-down');
  }
  if (!email.endsWith('@' + cmuAllowedDomain())) {
    log(req, email, 'cmu-login-wrong-domain');
    return fail('cmu-domain');
  }
  const repo = getUserRepo();
  if (!repo) return fail('cmu-db');
  let user;
  try {
    user = await repo.findUser(email);
  } catch (e) {
    console.error('[admin] CMU OAuth: อ่านผู้ใช้ไม่สำเร็จ:', e instanceof Error ? e.message : e);
    return fail('cmu-db');
  }
  if (!user || user.auth !== 'cmu') {
    log(req, email, 'cmu-login-not-registered');
    return fail('cmu-unknown');
  }
  if (!user.enabled) {
    log(req, email, 'cmu-login-disabled');
    return fail('cmu-disabled');
  }
  // ชื่อและรูปจากบัญชี มช. (อัปเดตทุกครั้งที่เข้าสู่ระบบ) ดึงรูปไม่สำเร็จก็เข้าสู่ระบบได้ตามปกติ
  const avatar = cfg.photoUrl && accessToken ? await fetchAvatar(cfg.photoUrl, accessToken) : undefined;
  await repo.touchLogin(user.id, { name, avatar }).catch((e) => console.error('[admin] บันทึกโปรไฟล์ไม่สำเร็จ:', e instanceof Error ? e.message : e));
  log(req, email, 'login cmu id=' + user.id);
  const res = go('/admin');
  res.cookies.set(SESSION_COOKIE, createSessionToken({ u: user.username, st: userStamp(user.passwordHash) }), {
    httpOnly: true,
    secure: sessionCookieSecure(req.headers),
    sameSite: 'strict',
    path: '/admin',
    maxAge: SESSION_TTL_MS / 1000,
  });
  return res;
}
