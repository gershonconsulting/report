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
