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
test('daily report covers every running campaign, each with a Streak source', () => {
  assert.deepEqual(DAILY_CODES, ['CC01', 'CC02', 'CC03', 'CC10', 'CC12', 'H01', 'CC11']);
  for (const code of DAILY_CODES) assert.ok(CAMPAIGNS.find((c) => c.code === code).sources.length > 0);
});

import { loadCampaignBoxes } from '../functions/_lib/streak.js';
test('CC12/CC11 boxes are found by their notes when Origin is empty; a box with another Origin is not', async () => {
  const boxes = [
    { boxKey: 'a', name: 'A', stageKey: '5001', creationTimestamp: Date.parse('2026-12-08T15:00:00Z'), fields: {}, notes: 'CC12 — Claude Campaign #12 (FDA Registration). x' },
    { boxKey: 'b', name: 'B', stageKey: '5001', creationTimestamp: Date.parse('2026-12-08T15:00:00Z'), fields: { 1002: '9212' }, notes: 'CC12 mentioned, but this is a CC01 box' },
    { boxKey: 'c', name: 'C', stageKey: '5002', creationTimestamp: Date.parse('2026-12-08T15:00:00Z'), fields: {}, notes: 'Replied to the teaser. CC11' },
    { boxKey: 'd', name: 'D', stageKey: '5001', creationTimestamp: Date.parse('2026-12-08T15:00:00Z'), fields: { 1002: '9213' }, notes: '' },
    { boxKey: 'e', name: 'E', stageKey: '5001', creationTimestamp: Date.parse('2026-12-08T15:00:00Z'), fields: {}, notes: 'nothing' },
  ];
  const get = async (path) => (path.endsWith('/boxes') ? boxes : { stages: { 5001: { name: '1. Contacted' }, 5002: { name: '2. Responded' } }, fields: [] });
  const { byCampaign } = await loadCampaignBoxes(get, ['CC12', 'CC11', 'H01', 'CC01'], null);
  assert.deepEqual(byCampaign.CC12.boxes.map((x) => x.key), ['a']);
  assert.deepEqual(byCampaign.CC11.boxes.map((x) => x.key), ['c']);
  assert.deepEqual(byCampaign.H01.boxes.map((x) => x.key), ['d']);
  assert.deepEqual(byCampaign.CC01.boxes.map((x) => x.key), ['b']);
});
