// POST /api/auth/forgot {email} → emails a one-time "set your password" link (valid 1 hour).
// Always answers the same way, so it never reveals which emails have an account.
import { json, normEmail, validEmail, createPasswordLink } from '../../_lib/auth.js';

const FROM = 'Report by Gershon.AI <reports@gershon.ai>';

export async function onRequestPost({ request, env }) {
  let b; try { b = await request.json(); } catch { return json({ error: 'Bad request.' }, 400); }
  const email = normEmail(b.email);
  if (!validEmail(email)) return json({ error: 'Enter a valid email.' }, 400);
  const done = json({ ok: true, message: 'If this email has an account, a link to set your password is on its way.' });
  const u = await env.DB.prepare('SELECT id, name FROM users WHERE email = ?').bind(email).first();
  if (!u) return done;
  const recent = await env.DB.prepare("SELECT COUNT(*) AS n FROM password_tokens WHERE user_id = ? AND expires_at > ?")
    .bind(u.id, new Date(Date.now() + 50 * 60e3).toISOString()).first();
  if ((recent?.n || 0) >= 3) return done; // at most 3 links in 10 minutes
  if (!env.RESEND_API_KEY) { console.error('[report] RESEND_API_KEY missing: cannot send password link'); return json({ error: 'Email sending is not set up on the server yet.' }, 503); }
  // Link back to the site the person is on (production or the branch preview); Cloudflare only routes our own hostnames here.
  const link = await createPasswordLink(env, u.id, new URL(request.url).origin);
  const html = `<div style="font-family:Arial,sans-serif;font-size:15px;color:#1d1d1f;line-height:1.5">
<p>Hi ${u.name ? u.name.split(' ')[0] : 'there'},</p>
<p>Use this link to set your password for Report by Gershon.AI. It works once and expires in 1 hour.</p>
<p><a href="${link}" style="display:inline-block;background:#FE1B04;color:#fff;padding:12px 18px;border-radius:8px;text-decoration:none;font-weight:700">Set my password</a></p>
<p style="color:#6e6e73;font-size:13px">If you did not ask for this, ignore this email.</p>
<p style="color:#6e6e73;font-size:12px">Report by Gershon.AI · report.gershoncrm.com</p></div>`;
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: FROM, to: [email], subject: 'Report by Gershon.AI - Gershon Consulting - Set your password - link valid 1 hour', html, text: `Set your password (valid 1 hour): ${link}` }),
  });
  if (!r.ok) { console.error('[report] Resend failed', r.status, await r.text()); return json({ error: 'The email could not be sent. Try again in a minute.' }, 502); }
  return done;
}
