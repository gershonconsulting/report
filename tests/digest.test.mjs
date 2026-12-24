// Run: node --test tests/*.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import * as D from '../functions/_lib/digest.js';
import { gaSubject } from '../functions/_lib/ga-subject.js';
import { onRequest, isAuthorized } from '../functions/api/digest.js';

const now = Date.parse('2026-12-02T22:47:00Z'); // 5:47 PM ET, Dec 2
const pr = (o) => ({ title: o.title, html_url: `https://github.com/gershonconsulting/${o.repo}/pull/${o.n || 1}`,
  repository_url: `https://api.github.com/repos/gershonconsulting/${o.repo}`, created_at: o.created || '2026-12-02T10:00:00Z',
  labels: (o.labels || []).map((name) => ({ name })), pull_request: { merged_at: o.merged || null } });
const up = (name, version = '1.0.0') => ({ name, url: `https://${name.toLowerCase()}.example`, up: true, version });

test('gaSubject follows the standard', () => {
  assert.equal(gaSubject('Claude', 'Gershon Consulting', 'Nightly push Dec 1', ['8 ready to test']),
    'Claude by Gershon.AI - Gershon Consulting - Nightly push Dec 1 - 8 ready to test');
});

test('evening subject: N merged · H waiting, no warning when all fine', () => {
  const gh = { merged: [pr({ repo: 'radar', title: 'Fix', merged: '2026-12-02T15:00:00Z' })], open: [pr({ repo: 'publish', title: 'HELD: new sender' }), pr({ repo: 'x', title: 'Ordinary' })] };
  const d = D.computeDigest('evening', now, gh, [up('Radar')]);
  assert.equal(D.digestSubject(d), 'Claude by Gershon.AI - Gershon Consulting - What to test Dec 2 - 1 merged · 1 waiting · 1 more open');
  assert.equal(D.idempotencyKey(d), 'digest-evening-2026-12-02');
  assert.equal(d.merged[0].live, 'https://radar.gershon.ai');
});

test('morning subject + problems start with ⚠ (app down, held >48h)', () => {
  const m = Date.parse('2026-12-03T11:43:00Z');
  const gh = { merged: [], open: [pr({ repo: 'finance', title: 'Money change', labels: ['held'], created: '2026-11-29T10:00:00Z' })] };
  const d = D.computeDigest('morning', m, gh, [up('Radar'), { name: 'Pulse', url: 'u', up: false, detail: 'HTTP 500' }]);
  assert.equal(D.digestSubject(d), 'Claude by Gershon.AI - Gershon Consulting - Morning summary Dec 3 - ⚠ 1 app down · 1 waiting >48h · 0 merged · 1 waiting');
  assert.equal(d.held[0].stale, true);
  const html = D.renderDigest(d);
  assert.match(html, /Task #28/);
  assert.match(html, /&#9888;/);
  assert.match(html, /HTTP 500/);
  assert.match(D.renderDigestText(d), /1\. ⚠ finance: Money change/);
});

test('GitHub error is shown as missing, not zero', () => {
  const d = D.computeDigest('evening', now, { merged: [], open: [], error: 'GitHub search 403' }, [up('Radar')]);
  assert.equal(D.digestSubject(d), 'Claude by Gershon.AI - Gershon Consulting - What to test Dec 2 - ⚠ GitHub not reachable · ? merged · ? waiting');
  assert.match(D.renderDigest(d), /missing, not empty/);
});

test('isHeld: title HELD or held / needs-ok label only', () => {
  assert.equal(D.isHeld({ title: 'v2.0.0 — HELD until secrets' }), true);
  assert.equal(D.isHeld({ title: 'x', labels: [{ name: 'needs-ok' }] }), true);
  assert.equal(D.isHeld({ title: 'Shield fix', labels: [] }), false);
});

test('recipients stay internal; default is Olivier', () => {
  assert.deepEqual(D.digestRecipients({}), ['olivier@gershonconsulting.com']);
  assert.throws(() => D.digestRecipients({ DIGEST_TO: 'someone@gmail.com' }), /not internal/);
});

test('buildDigest with mocked GitHub + health; checkApp marks failures down', async () => {
  const fetchFn = async (u) => {
    if (u.includes('api.github.com')) {
      const merged = u.includes('is%3Amerged');
      return { ok: true, json: async () => ({ items: merged ? [pr({ repo: 'report', title: 'Digest', merged: '2026-12-02T20:00:00Z' })] : [] }) };
    }
    if (u.includes('bad')) return { ok: false, status: 502, json: async () => ({}) };
    return { ok: true, status: 200, json: async () => ({ ok: true, version: '9.9.9' }) };
  };
  const apps = [{ name: 'Good', url: 'https://good', health: '/api/health' }, { name: 'Bad', url: 'https://bad', health: '/api/health' }];
  const r = await D.buildDigest('evening', { now, fetchFn, apps });
  assert.equal(r.d.merged.length, 1);
  assert.equal(r.d.health[0].version, '9.9.9');
  assert.equal(r.d.down[0].name, 'Bad');
  assert.match(r.subject, /^Claude by Gershon\.AI - Gershon Consulting - What to test Dec 2 - ⚠ 1 app down · 1 merged · 0 waiting$/);
  assert.match(r.html, /Task #40/);
});

test('endpoint: 405 on GET, 401 without auth, secret accepted', async () => {
  const env = { REPORT_CRON_SECRET: 's3cret-value' };
  assert.equal((await onRequest({ request: new Request('https://x/api/digest?mode=evening'), env })).status, 405);
  assert.equal((await onRequest({ request: new Request('https://x/api/digest?mode=evening', { method: 'POST' }), env })).status, 401);
  assert.equal((await onRequest({ request: new Request('https://x/api/digest?mode=evening', { method: 'POST', headers: { Authorization: 'Bearer wrong' } }), env })).status, 401);
  const ok = new Request('https://x/api/digest?mode=nope', { method: 'POST', headers: { Authorization: 'Bearer s3cret-value' } });
  assert.equal(await isAuthorized(ok, env), true);
  assert.equal((await onRequest({ request: ok, env })).status, 400);
});

test('endpoint: DIGEST_CRON_KEY (Cloudflare cron) accepted; short or empty key never matches', async () => {
  const key = 'k'.repeat(48);
  const env = { DIGEST_CRON_KEY: key };
  const req = (t) => new Request('https://x/api/digest?mode=nope', { method: 'POST', headers: { Authorization: 'Bearer ' + t } });
  assert.equal(await isAuthorized(req(key), env), true);
  assert.equal((await onRequest({ request: req(key), env })).status, 400);
  assert.equal(await isAuthorized(req('k'.repeat(47)), env), false);
  assert.equal(await isAuthorized(req('short'), { DIGEST_CRON_KEY: 'short' }), false);
  assert.equal(await isAuthorized(new Request('https://x/api/digest', { method: 'POST' }), { DIGEST_CRON_KEY: '' }), false);
});

test('open PRs without HELD are listed too, numbered after the held ones; drafts and DO NOT MERGE are not', () => {
  const open = [pr({ repo: 'social', title: 'Cron change', created: '2026-11-28T10:00:00Z' }), pr({ repo: 'radar', title: '[HELD - secrets] key', created: '2026-12-01T10:00:00Z' }),
    { ...pr({ repo: 'campaign', title: 'Preview' }), draft: true }, pr({ repo: 'talkingpoints', title: '[DO NOT MERGE] engine test' })];
  const d = D.computeDigest('evening', now, { merged: [pr({ repo: 'gershonAI', title: 'Chat', merged: '2026-12-02T15:00:00Z' })], open }, [up('Radar')]);
  assert.deepEqual(d.held.map((h) => [h.n, h.repo]), [[1, 'radar']]);
  assert.deepEqual(d.others.map((h) => [h.n, h.repo]), [[2, 'social']]);
  assert.equal(d.merged[0].live, 'https://gershon.ai');
  assert.match(D.renderDigest(d), /Also open, not merged yet \(1\)/);
  assert.match(D.renderDigestText(d), /2\. ⚠ social: Cron change/);
  assert.doesNotMatch(D.renderDigestText(d), /engine test|Preview/);
});
