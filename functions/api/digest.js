// functions/api/digest.js
// POST /api/digest?mode=evening|morning[&dry=1]
//
// Internal digest to Olivier: PRs merged in the last 24h across gershonconsulting (with the live app link),
// PRs waiting for his OK (⚠ after 48h), and up/down + version of each live app.
// Replaces Claude scheduled tasks #40 (evening "what to test", ~6 PM ET) and #28 (morning summary, ~6:45 ET).
// Auth: same as /api/campaign-report — GitHub Actions OIDC token from gershonconsulting/report (main),
//       or "Authorization: Bearer <REPORT_CRON_SECRET>", or "Bearer <DIGEST_CRON_KEY>" (the Cloudflare cron Worker
//       gershon-social-cron calls this on time; GitHub scheduled runs started 6-21 h late or not at all in Dec 2026).
//       DIGEST_CRON_KEY only opens this endpoint (unlike REPORT_CRON_SECRET it derives no encryption key).
// Env: RESEND_API_KEY (send), optional GITHUB_TOKEN (read-only, adds private repos), optional DIGEST_TO
//      (comma list, must be @gershonconsulting.com; default olivier@gershonconsulting.com).
// dry=1 returns the HTML (subject in X-Report-Subject) without sending; dry=json returns JSON.
// Never sends twice for the same mode + New York day (Resend Idempotency-Key digest-<mode>-<day>).
import { verifyGithubOidc, bearer } from '../_lib/oidc.js';
import { buildDigest, digestRecipients, DIGEST_FROM, MODES } from '../_lib/digest.js';

const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let x = 0;
  for (let i = 0; i < a.length; i++) x |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return x === 0;
}

export async function isAuthorized(request, env, verify = verifyGithubOidc) {
  const token = bearer(request);
  if (env.REPORT_CRON_SECRET && safeEqual(token, env.REPORT_CRON_SECRET)) return true;
  if (env.DIGEST_CRON_KEY && env.DIGEST_CRON_KEY.length >= 32 && safeEqual(token, env.DIGEST_CRON_KEY)) return true;
  if (token.split('.').length === 3) {
    try { await verify(token, ['gershonconsulting/report']); return true; } catch (e) { console.warn('[digest] oidc', e.message); }
  }
  return false;
}

export async function onRequest({ request, env }) {
  if (request.method !== 'POST') return json({ ok: false, error: 'POST only' }, 405);
  if (!(await isAuthorized(request, env))) return json({ ok: false, error: 'unauthorized' }, 401);

  const url = new URL(request.url);
  const mode = url.searchParams.get('mode');
  if (!MODES[mode]) return json({ ok: false, error: 'mode must be evening or morning' }, 400);
  const dry = url.searchParams.get('dry');

  const rep = await buildDigest(mode, { token: env.GITHUB_TOKEN });
  const meta = { mode, subject: rep.subject, idempotencyKey: rep.idem, merged: rep.d.merged.length, waiting: rep.d.held.length, down: rep.d.down.map((h) => h.name), githubError: rep.d.githubError };
  if (dry === 'json') return json({ ok: true, dry: true, ...meta, digest: rep.d });
  if (dry === '1') return new Response(rep.html, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Report-Subject': encodeURIComponent(rep.subject) } });

  if (!env.RESEND_API_KEY) return json({ ok: false, error: 'not configured: RESEND_API_KEY missing', ...meta }, 503);
  let to;
  try { to = digestRecipients(env); } catch (e) { return json({ ok: false, error: e.message }, 400); }

  const send = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json', 'Idempotency-Key': rep.idem },
    body: JSON.stringify({ from: DIGEST_FROM, to, subject: rep.subject, html: rep.html, text: rep.text }),
  });
  const body = await send.json().catch(() => ({}));
  return json({ ok: send.ok, resendStatus: send.status, id: body.id || null, error: send.ok ? undefined : (body.message || body.name), ...meta }, send.ok ? 200 : 502);
}
