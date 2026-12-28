// node --test tests/*.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { hashPassword, verifyPassword, passwordProblem } from '../functions/_lib/auth.js';
import { encryptText, decryptText } from '../functions/_lib/secret.js';
import { CLIENTS, activeIn, previousMonth, validMonth, emailsIn } from '../functions/_lib/clients.js';

test('password hash round trip', async () => {
  const h = await hashPassword('correct-horse-battery');
  assert.ok(h.startsWith('pbkdf2$100000$'));
  assert.equal(await verifyPassword('correct-horse-battery', h), true);
  assert.equal(await verifyPassword('wrong-password-here', h), false);
  assert.equal(await verifyPassword('x', null), false);
  assert.ok(passwordProblem('short'));
  assert.equal(passwordProblem('long-enough-pw'), null);
});

test('AI key encryption needs the server secret and round-trips', async () => {
  const env = { REPORT_CRON_SECRET: 'abc123-secret' };
  const c = await encryptText(env, 'sk-ant-secret-key');
  assert.ok(c.startsWith('v1:') && !c.includes('sk-ant'));
  assert.equal(await decryptText(env, c), 'sk-ant-secret-key');
  await assert.rejects(() => encryptText({}, 'x'));
  await assert.rejects(() => decryptText({ REPORT_CRON_SECRET: 'other' }, c));
});

test('months and active clients', () => {
  assert.equal(previousMonth(new Date('2026-12-01T12:00:00Z')), '2026-11');
  assert.equal(previousMonth(new Date('2027-01-15T12:00:00Z')), '2026-12');
  assert.ok(validMonth('2026-11') && !validMonth('2026-13') && !validMonth('nov'));
  const enz = CLIENTS.find((c) => c.no === 246);
  assert.equal(activeIn(enz, '2026-11'), true);
  assert.equal(activeIn(enz, '2026-12'), false);
  // PhiTech and Flying Secoya ended in December; Kiwa Digital and DUKE Analytics start in January.
  const listed = (m) => CLIENTS.filter((c) => activeIn(c, m)).map((c) => c.no);
  assert.deepEqual(listed('2026-11'), [175, 200, 212, 229, 233, 245, 246, 247, 248, 250]);
  assert.deepEqual(listed('2026-12'), [175, 200, 212, 229, 233, 248, 250]);
  assert.deepEqual(listed('2027-01'), [175, 200, 212, 229, 233, 248, 250, 251, 252]);
  assert.deepEqual(emailsIn('A@x.com, b@y.io;bad, a@x.com'), ['a@x.com', 'b@y.io']);
  assert.ok(CLIENTS.every((c) => c.no && c.name && c.platforms.length));
});
