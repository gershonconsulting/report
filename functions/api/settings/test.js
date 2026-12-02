// POST /api/settings/test → one tiny call to the AI provider with the saved key.
import { json } from '../../_lib/auth.js';
import { aiConfig } from '../settings.js';
import { complete } from '../../_lib/ai.js';

export async function onRequestPost({ env }) {
  let cfg;
  try { cfg = await aiConfig(env); } catch (e) { return json({ ok: false, error: 'The saved key cannot be read: ' + e.message }); }
  if (!cfg) return json({ ok: false, error: 'No API key saved yet.' });
  try {
    const out = await complete(cfg, 'Reply with the single word: ready', 20);
    return json({ ok: true, reply: out.slice(0, 60) });
  } catch (e) { return json({ ok: false, error: e.message.slice(0, 300) }); }
}
