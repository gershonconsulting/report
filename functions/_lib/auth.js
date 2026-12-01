// Sign-in for Report by Gershon.AI: email + password, sessions in D1, HttpOnly cookie.
// Passwords: PBKDF2-SHA256 (100k iterations, the Workers maximum), random 16-byte salt.
// Tokens (sessions, password links) are random 32 bytes; only their SHA-256 is stored.

export const COOKIE = 'rg_session';
const ITER = 100000;
const enc = new TextEncoder();

export const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
export const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
export const b64url = (buf) => b64(buf).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

export function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...headers } });
}

export function randomToken() { return b64url(crypto.getRandomValues(new Uint8Array(32))); }

export async function sha256(s) { return b64(await crypto.subtle.digest('SHA-256', enc.encode(s))); }

async function pbkdf2(password, salt, iter) {
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  return crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iter }, key, 256);
}

export async function hashPassword(password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return `pbkdf2$${ITER}$${b64(salt)}$${b64(await pbkdf2(password, salt, ITER))}`;
}

export async function verifyPassword(password, stored) {
  if (!stored || !stored.startsWith('pbkdf2$')) return false;
  const [, iter, salt, hash] = stored.split('$');
  const got = new Uint8Array(await pbkdf2(password, unb64(salt), Number(iter)));
  const want = unb64(hash);
  if (got.length !== want.length) return false;
  let diff = 0;
  for (let i = 0; i < got.length; i++) diff |= got[i] ^ want[i];
  return diff === 0;
}

export function passwordProblem(p) {
  if (typeof p !== 'string' || p.length < 10) return 'Use at least 10 characters.';
  if (p.length > 200) return 'Too long.';
  return null;
}

export const normEmail = (e) => String(e || '').trim().toLowerCase();
export const validEmail = (e) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e);

export function readCookie(request, name) {
  const m = (request.headers.get('Cookie') || '').match(new RegExp('(?:^|;\\s*)' + name + '=([^;]+)'));
  return m ? m[1] : null;
}

export async function createSession(env, userId, keep) {
  const token = randomToken();
  const hours = keep ? 24 * 30 : 12;
  const expires = new Date(Date.now() + hours * 3600e3).toISOString();
  await env.DB.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)').bind(await sha256(token), userId, expires).run();
  await env.DB.prepare("UPDATE users SET last_login_at = datetime('now') WHERE id = ?").bind(userId).run();
  const maxAge = keep ? `; Max-Age=${hours * 3600}` : '';
  return `${COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax${maxAge}`;
}

export const clearCookie = `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;

export async function currentUser(env, request) {
  const token = readCookie(request, COOKIE);
  if (!token || !env.DB) return null;
  const row = await env.DB.prepare(
    'SELECT u.id, u.email, u.name, u.is_admin, s.expires_at FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?'
  ).bind(await sha256(token)).first();
  if (!row) return null;
  if (row.expires_at < new Date().toISOString()) {
    await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(await sha256(token)).run();
    return null;
  }
  return { id: row.id, email: row.email, name: row.name, is_admin: !!row.is_admin };
}

export async function endSession(env, request) {
  const token = readCookie(request, COOKIE);
  if (token) await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(await sha256(token)).run();
}

// One-time "set your password" link, valid 1 hour.
export async function createPasswordLink(env, userId, appUrl) {
  const token = randomToken();
  const expires = new Date(Date.now() + 3600e3).toISOString();
  await env.DB.prepare('INSERT INTO password_tokens (token_hash, user_id, expires_at) VALUES (?, ?, ?)').bind(await sha256(token), userId, expires).run();
  return `${appUrl}/set-password.html#t=${token}`;
}

export async function usePasswordLink(env, token) {
  const h = await sha256(token);
  const row = await env.DB.prepare('SELECT user_id, expires_at, used_at FROM password_tokens WHERE token_hash = ?').bind(h).first();
  if (!row || row.used_at || row.expires_at < new Date().toISOString()) return null;
  await env.DB.prepare("UPDATE password_tokens SET used_at = datetime('now') WHERE token_hash = ?").bind(h).run();
  return row.user_id;
}

// Brute-force brake: 8 failed sign-ins per email in 15 minutes.
export async function tooManyFailures(env, email) {
  const r = await env.DB.prepare("SELECT COUNT(*) AS n FROM login_failures WHERE email = ? AND at > datetime('now', '-15 minutes')").bind(email).first();
  return (r?.n || 0) >= 8;
}
export async function recordFailure(env, email) {
  await env.DB.prepare('INSERT INTO login_failures (email) VALUES (?)').bind(email).run();
  await env.DB.prepare("DELETE FROM login_failures WHERE at < datetime('now', '-1 day')").run();
}
