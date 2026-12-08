// Run: node --test tests/*.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { onRequest, isWeekend } from '../functions/api/campaign-report.js';

test('Sat/Sun are weekend, Mon-Fri are not', () => {
  assert.equal(isWeekend('2026-12-05'), true);
  assert.equal(isWeekend('2026-12-06'), true);
  for (const d of ['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11']) assert.equal(isWeekend(d), false);
});

test('daily report for Saturday/Sunday is skipped, nothing fetched', async () => {
  const call = (q) => onRequest({ request: new Request(`https://x/api/campaign-report?${q}`, { method: 'POST', headers: { Authorization: 'Bearer s' } }), env: { REPORT_CRON_SECRET: 's', STREAK_API_KEY: 'k' } });
  for (const d of ['2026-12-05', '2026-12-06']) {
    const r = await call(`kind=daily&date=${d}`);
    assert.equal(r.status, 200);
    assert.deepEqual(await r.json(), { ok: true, sent: false, skipped: 'weekend', day: d });
  }
});

import { reportDay, DAILY_CODES, CAMPAIGNS } from '../functions/_lib/campaigns.js';
test('a late scheduled run reports the day it was meant for', () => {
  assert.equal(reportDay(Date.parse('2026-12-08T05:26:21Z')), '2026-12-07'); // the real 00:26 ET run of 12-08
  assert.equal(reportDay(Date.parse('2026-12-04T09:00:17Z')), '2026-12-03'); // 04:00 ET
  assert.equal(reportDay(Date.parse('2026-12-08T22:30:00Z')), '2026-12-08'); // on time, 5:30 PM ET
  assert.equal(reportDay(Date.parse('2026-12-09T02:36:00Z')), '2026-12-08'); // 4 h late, same NY evening
  assert.equal(reportDay(Date.parse('2026-12-12T14:00:00Z')), '2026-12-11'); // Friday's run arriving Saturday morning
});
test('daily report covers CC10 and CC12 too, each with a Streak source', () => {
  assert.deepEqual(DAILY_CODES, ['CC01', 'CC02', 'CC03', 'CC10', 'CC12']);
  for (const code of DAILY_CODES) assert.ok(CAMPAIGNS.find((c) => c.code === code).sources.length > 0);
});
