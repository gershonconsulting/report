// POST /api/auth/login {email, password, keep} → session cookie.
import { json, normEmail, verifyPassword, createSession, tooManyFailures, recordFailure } from '../../_lib/auth.js';

export async function onRequestPost({ request, env }) {
  let b; try { b = await request.json(); } catch { return json({ error: 'Bad request.' }, 400); }
  const email = normEmail(b.email);
  if (!email || !b.password) return json({ error: 'Enter your email and password.' }, 400);
  if (await tooManyFailures(env, email)) return json({ error: 'Too many attempts. Wait 15 minutes, or use "Forgot password".' }, 429);
  const u = await env.DB.prepare('SELECT id, pass_hash FROM users WHERE email = ?').bind(email).first();
  if (!u || !u.pass_hash || !(await verifyPassword(String(b.password), u.pass_hash))) {
    await recordFailure(env, email);
    return json({ error: u && !u.pass_hash ? 'No password set yet for this account. Use "Forgot password" to get a link.' : 'Wrong email or password.' }, 401);
  }
  const cookie = await createSession(env, u.id, !!b.keep);
  return json({ ok: true }, 200, { 'Set-Cookie': cookie });
}
