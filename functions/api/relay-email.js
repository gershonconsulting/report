// functions/api/relay-email.js
// POST /api/relay-email — sends an INTERNAL report email on behalf of another Gershon repo's
// scheduled GitHub workflow, using this app's Resend key. So those repos need no Resend key.
// Auth: GitHub Actions OIDC token (see _lib/oidc.js); allowed repos below.
// Body JSON: { subject, html, text, sender_name?, idempotency_key? }
// Recipients are always internal (REPORT_TO or report@gershonconsulting.com); the caller cannot choose them.
import { verifyGithubOidc, bearer } from '../_lib/oidc.js';
import { internalRecipients, DEFAULT_TO } from '../_lib/campaigns.js';

export const RELAY_REPOS = ['gershonconsulting/E2'];
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

export async function onRequest({ request, env }) {
  if (request.method !== 'POST') return json({ ok: false, error: 'POST only' }, 405);
  let claims;
  try { claims = await verifyGithubOidc(bearer(request), RELAY_REPOS); }
  catch (e) { return json({ ok: false, error: `unauthorized: ${e.message}` }, 401); }
  if (!env.RESEND_API_KEY) return json({ ok: false, error: 'not configured: RESEND_API_KEY missing' }, 503);

  let b;
  try { b = await request.json(); } catch { return json({ ok: false, error: 'JSON body required' }, 400); }
  const subject = String(b.subject || '').trim();
  if (!subject || subject.length > 300 || !b.html) return json({ ok: false, error: 'subject and html required' }, 400);
  const name = String(b.sender_name || 'Gershon Report').replace(/[<>"\r\n]/g, '').slice(0, 60);
  let to;
  try { to = internalRecipients(env.REPORT_TO ? env.REPORT_TO.split(',') : DEFAULT_TO); }
  catch (e) { return json({ ok: false, error: e.message }, 400); }

  const headers = { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' };
  if (b.idempotency_key) headers['Idempotency-Key'] = `${claims.repository}:${String(b.idempotency_key).slice(0, 200)}`;
  const send = await fetch('https://api.resend.com/emails', {
    method: 'POST', headers,
    body: JSON.stringify({ from: `${name} <reports@gershon.ai>`, to, subject, html: String(b.html), text: b.text ? String(b.text) : undefined }),
  });
  const out = await send.json().catch(() => ({}));
  return json({ ok: send.ok, resendStatus: send.status, id: out.id || null, repo: claims.repository, error: send.ok ? undefined : (out.message || out.name) }, send.ok ? 200 : 502);
}
