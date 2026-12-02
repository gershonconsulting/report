// GET /api/settings → AI settings (key masked), platforms per client, users.
// PUT /api/settings {provider, model, prompt, key?, sendMode, platforms?:{no:[...]}} → admins only.
import { json } from '../_lib/auth.js';
import { PROVIDERS, DEFAULT_PROMPT } from '../_lib/ai.js';
import { encryptText, decryptText } from '../_lib/secret.js';
import { CLIENTS, PLATFORMS, PLATFORM_KEYS, platformOverrides } from '../_lib/clients.js';

export async function readSettings(env) {
  const rows = (await env.DB.prepare("SELECT key, value, updated_at, updated_by FROM settings WHERE key IN ('ai_provider','ai_model','ai_prompt','ai_key','send_mode')").all()).results || [];
  const s = Object.fromEntries(rows.map((r) => [r.key, r]));
  return {
    provider: s.ai_provider?.value || 'anthropic',
    model: s.ai_model?.value || 'claude-sonnet-5-5',
    prompt: s.ai_prompt?.value || DEFAULT_PROMPT,
    sendMode: s.send_mode?.value || 'approve',
    keyStored: s.ai_key?.value || null,
    keyUpdated: s.ai_key ? { at: s.ai_key.updated_at, by: s.ai_key.updated_by } : null,
  };
}

export async function aiConfig(env) {
  const s = await readSettings(env);
  if (!s.keyStored) return null;
  return { provider: s.provider, model: s.model, prompt: s.prompt, key: await decryptText(env, s.keyStored) };
}

export async function onRequestGet({ env }) {
  const s = await readSettings(env);
  let last4 = null;
  if (s.keyStored) { try { last4 = (await decryptText(env, s.keyStored)).slice(-4); } catch { last4 = '????'; } }
  const over = await platformOverrides(env);
  const users = (await env.DB.prepare('SELECT email, name, is_admin, pass_hash IS NOT NULL AS has_password, last_login_at FROM users ORDER BY email').all()).results || [];
  return json({
    providers: PROVIDERS, provider: s.provider, model: s.model, prompt: s.prompt, sendMode: s.sendMode,
    key: last4 ? { last4, updated: s.keyUpdated } : null,
    encryptionReady: !!env.REPORT_CRON_SECRET,
    platforms: PLATFORMS,
    clients: CLIENTS.map((c) => ({ no: c.no, name: c.name, platforms: over[c.no] || c.platforms, custom: !!over[c.no] })),
    users: users.map((u) => ({ ...u, is_admin: !!u.is_admin, has_password: !!u.has_password })),
  });
}

async function put(env, key, value, by) {
  await env.DB.prepare(`INSERT INTO settings (key, value, updated_by) VALUES (?, ?, ?)
    ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_by = excluded.updated_by, updated_at = datetime('now')`).bind(key, value, by).run();
}

export async function onRequestPut({ request, env, data }) {
  if (!data.user.is_admin) return json({ error: 'Only an admin can change settings.' }, 403);
  let b; try { b = await request.json(); } catch { return json({ error: 'Bad request.' }, 400); }
  const by = data.user.email;
  if (b.provider !== undefined) {
    if (!PROVIDERS[b.provider]) return json({ error: 'Unknown AI provider.' }, 400);
    await put(env, 'ai_provider', b.provider, by);
  }
  if (b.model !== undefined) {
    const m = String(b.model).trim();
    if (!/^[A-Za-z0-9._:-]{2,80}$/.test(m)) return json({ error: 'Model name looks wrong.' }, 400);
    if (/fable/i.test(m)) return json({ error: 'This model is not allowed.' }, 400);
    await put(env, 'ai_model', m, by);
  }
  if (b.prompt !== undefined) await put(env, 'ai_prompt', String(b.prompt).slice(0, 4000) || DEFAULT_PROMPT, by);
  if (b.sendMode !== undefined) {
    if (!['approve', 'auto'].includes(b.sendMode)) return json({ error: 'Bad sending mode.' }, 400);
    await put(env, 'send_mode', b.sendMode, by);
  }
  if (b.key !== undefined && String(b.key).trim()) {
    const k = String(b.key).trim();
    if (k.length < 20 || k.length > 400 || /\s/.test(k)) return json({ error: 'That does not look like an API key.' }, 400);
    try { await put(env, 'ai_key', await encryptText(env, k), by); }
    catch (e) { return json({ error: e.message }, 503); }
  }
  if (b.platforms && typeof b.platforms === 'object') {
    for (const [no, list] of Object.entries(b.platforms)) {
      if (!CLIENTS.some((c) => c.no === Number(no)) || !Array.isArray(list)) continue;
      const clean = list.filter((p) => PLATFORM_KEYS.includes(p));
      await env.DB.prepare(`INSERT INTO client_platforms (client_no, platforms) VALUES (?, ?)
        ON CONFLICT (client_no) DO UPDATE SET platforms = excluded.platforms, updated_at = datetime('now')`).bind(Number(no), clean.join(',')).run();
    }
  }
  return json({ ok: true });
}
