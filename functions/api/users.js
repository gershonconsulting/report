// POST /api/users {email, name, is_admin} → admin adds a team member and emails them a "set your password" link.
import { json, normEmail, validEmail } from '../_lib/auth.js';
import { onRequestPost as sendLink } from './auth/forgot.js';

export async function onRequestPost(ctx) {
  const { request, env, data } = ctx;
  if (!data.user.is_admin) return json({ error: 'Only an admin can add people.' }, 403);
  let b; try { b = await request.json(); } catch { return json({ error: 'Bad request.' }, 400); }
  const email = normEmail(b.email);
  if (!validEmail(email)) return json({ error: 'Enter a valid email.' }, 400);
  await env.DB.prepare('INSERT OR IGNORE INTO users (email, name, is_admin) VALUES (?, ?, ?)').bind(email, String(b.name || '').slice(0, 100), b.is_admin ? 1 : 0).run();
  const r = await sendLink({ ...ctx, request: new Request(request.url, { method: 'POST', body: JSON.stringify({ email }) }) });
  if (!r.ok) return r;
  return json({ ok: true, message: `Added. ${email} gets an email to set a password.` });
}
