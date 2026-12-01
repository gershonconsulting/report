// GET /api/dashboard?month=YYYY-MM → every client of the month, the reports it needs, which are in.
import { json } from '../_lib/auth.js';
import { CLIENTS, PLATFORMS, validMonth, previousMonth, monthLabel, activeIn, platformOverrides, recipientsByClient } from '../_lib/clients.js';

export async function onRequestGet({ request, env }) {
  const url = new URL(request.url);
  const month = validMonth(url.searchParams.get('month')) ? url.searchParams.get('month') : previousMonth();
  const [over, recips, rows] = await Promise.all([
    platformOverrides(env),
    recipientsByClient(env).catch((e) => { console.error('[report] recipients', e); return {}; }),
    env.DB.prepare('SELECT client_no, platform, url, note, source, received_at, added_by FROM reports WHERE month = ?').bind(month).all().then((r) => r.results || []),
  ]);
  let expected = 0, received = 0, complete = 0;
  const clients = CLIENTS.filter((c) => activeIn(c, month)).map((c) => {
    const need = over[c.no] || c.platforms;
    const reports = {};
    for (const p of PLATFORMS) {
      if (!need.includes(p.key)) { reports[p.key] = { status: 'na' }; continue; }
      const r = rows.find((x) => x.client_no === c.no && x.platform === p.key);
      expected++; if (r) received++;
      reports[p.key] = r ? { status: 'in', url: r.url, note: r.note, source: r.source, received_at: r.received_at, added_by: r.added_by } : { status: 'missing' };
    }
    const allIn = need.every((k) => reports[k]?.status === 'in');
    if (allIn) complete++;
    return { no: c.no, name: c.name, endedOn: c.endedOn || null, need, reports, allIn, recipients: recips[c.no] || [] };
  });
  return json({ month, label: monthLabel(month), platforms: PLATFORMS, clients, totals: { expected, received, complete, clients: clients.length } });
}
