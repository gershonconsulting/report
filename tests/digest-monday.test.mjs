// Run: node --test tests/*.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import * as D from '../functions/_lib/digest.js';

test('Monday morning looks back to Friday evening, every other send 24 h', async () => {
  const mon = Date.parse('2026-12-28T11:43:00Z');
  assert.equal(D.lookbackHours('morning', mon), 61);
  assert.equal(D.lookbackHours('evening', Date.parse('2026-12-28T22:47:00Z')), 24);
  assert.equal(D.lookbackHours('morning', Date.parse('2026-12-29T11:43:00Z')), 24);
  const urls = [];
  const fetchFn = async (u) => { urls.push(decodeURIComponent(u)); return { ok: true, json: async () => ({ items: [] }) }; };
  const r = await D.buildDigest('morning', { now: mon, fetchFn, apps: [] });
  assert.match(urls.find((u) => u.includes('is:merged')), /merged:>=2026-12-25T22:43:00Z/);
  assert.match(r.html, /Nothing merged since Friday evening\./);
  assert.match(r.text, /Merged since Friday evening \(0\)/);
});

test('a normal day still says 24h', () => {
  const d = D.computeDigest('morning', Date.parse('2026-12-29T11:43:00Z'), { merged: [], open: [] }, []);
  assert.match(D.renderDigestText(d), /Merged in the last 24h \(0\)/);
});
