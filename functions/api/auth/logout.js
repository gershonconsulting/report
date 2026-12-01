// POST /api/auth/logout → ends the session.
import { json, endSession, clearCookie } from '../../_lib/auth.js';

export async function onRequestPost({ request, env }) {
  try { await endSession(env, request); } catch { /* already gone */ }
  return json({ ok: true }, 200, { 'Set-Cookie': clearCookie });
}
