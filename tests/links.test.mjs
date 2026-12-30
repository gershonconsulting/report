import test from 'node:test';
import assert from 'node:assert/strict';
import { liveUrlFor } from '../functions/_lib/digest.js';

test('every repo with a live address gets a test link; Finance is on gershon.ai', () => {
  for (const repo of ['company', 'ICP', 'socialtracking', 'campaign', 'sales']) assert.match(liveUrlFor(repo) || '', /^https:\/\//, repo);
  assert.equal(liveUrlFor('finance'), 'https://finance.gershon.ai');
  assert.equal(liveUrlFor('not-a-live-app'), null);
});
