// POST /api/reports {client_no, month, platform, url, note} → marks a report as received (adds or replaces).
// DELETE /api/reports?client_no=&month=&platform= → back to missing.
import { json } from '../_lib/auth.js';
import { CLIENTS, PLATFORM_KEYS, validMonth } from '../_lib/clients.js';

function check(no, month, platform) {
  if (!CLIENTS.some((c) => c.no === no)) return 'Unknown client.';
  if (!validMonth(month)) return 'Bad month.';
  if (!PLATFORM_KEYS.includes(platform)) return 'Unknown platform.';
  return null;
}

export async function onRequestPost({ request, env, data }) {
  let b; try { b = await request.json(); } catch { return json({ error: 'Bad request.' }, 400); }
  const no = Number(b.client_no), month = String(b.month || ''), platform = String(b.platform || '');
  const err = check(no, month, platform);
  if (err) return json({ error: err }, 400);
  const link = String(b.url || '').trim();
  if (link && !/^https:\/\/\S+$/.test(link)) return json({ error: 'The link must start with https://' }, 400);
  await env.DB.prepare(`INSERT INTO reports (client_no, month, platform, url, note, source, added_by) VALUES (?, ?, ?, ?, ?, 'manual', ?)
    ON CONFLICT (client_no, month, platform) DO UPDATE SET url = excluded.url, note = excluded.note, source = 'manual', added_by = excluded.added_by, received_at = datetime('now')`)
    .bind(no, month, platform, link.slice(0, 1000), String(b.note || '').slice(0, 500), data.user.email).run();
  return json({ ok: true });
}

export async function onRequestDelete({ request, env }) {
  const u = new URL(request.url).searchParams;
  const no = Number(u.get('client_no')), month = u.get('month') || '', platform = u.get('platform') || '';
  const err = check(no, month, platform);
  if (err) return json({ error: err }, 400);
  await env.DB.prepare('DELETE FROM reports WHERE client_no = ? AND month = ? AND platform = ?').bind(no, month, platform).run();
  return json({ ok: true });
}
