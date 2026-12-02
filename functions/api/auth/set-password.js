// POST /api/auth/set-password {token, password} → sets the password and signs the person in.
import { json, hashPassword, passwordProblem, usePasswordLink, createSession } from '../../_lib/auth.js';

export async function onRequestPost({ request, env }) {
  let b; try { b = await request.json(); } catch { return json({ error: 'Bad request.' }, 400); }
  const problem = passwordProblem(b.password);
  if (problem) return json({ error: problem }, 400);
  const userId = b.token ? await usePasswordLink(env, String(b.token)) : null;
  if (!userId) return json({ error: 'This link has expired or was already used. Ask for a new one.' }, 400);
  await env.DB.prepare('UPDATE users SET pass_hash = ? WHERE id = ?').bind(await hashPassword(b.password), userId).run();
  await env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(userId).run(); // sign out everywhere else
  const cookie = await createSession(env, userId, true);
  return json({ ok: true }, 200, { 'Set-Cookie': cookie });
}
