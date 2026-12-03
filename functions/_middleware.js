// Every page and API of Report by Gershon.AI needs a signed-in user, except the sign-in pages,
// the health check, and the campaign-report, relay-email and digest endpoints (protected by GitHub OIDC / their own bearer secret).
import { currentUser, json } from './_lib/auth.js';

const PUBLIC = [
  /^\/login(\.html)?$/, /^\/set-password(\.html)?$/, /^\/assets\//,
  /^\/api\/auth\/(login|forgot|set-password|logout)$/, /^\/api\/health$/, /^\/api\/campaign-report$/, /^\/api\/relay-email$/, /^\/api\/digest$/,
];

export async function onRequest(ctx) {
  const { request, env, data, next } = ctx;
  const path = new URL(request.url).pathname;
  if (PUBLIC.some((re) => re.test(path))) return next();
  let user = null;
  try { user = await currentUser(env, request); } catch (e) { console.error('[report] session check failed', e); }
  if (!user) {
    if (path.startsWith('/api/')) return json({ error: 'Please sign in.' }, 401);
    const back = path === '/' ? '' : `?next=${encodeURIComponent(path)}`;
    return Response.redirect(new URL(`/login.html${back}`, request.url).toString(), 302);
  }
  data.user = user;
  const res = await next();
  if (!path.startsWith('/api/')) {
    const r = new Response(res.body, res);
    r.headers.set('Cache-Control', 'no-store');
    return r;
  }
  return res;
}
