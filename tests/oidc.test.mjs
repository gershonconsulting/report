import test from 'node:test';
import assert from 'node:assert/strict';
import { verifyGithubOidc, ISSUER, AUDIENCE } from '../functions/_lib/oidc.js';

const kp = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
const pub = await crypto.subtle.exportKey('jwk', kp.publicKey);
const b64u = (buf) => Buffer.from(buf).toString('base64url');
const fetchFn = async () => ({ ok: true, json: async () => ({ keys: [{ ...pub, kid: 'k1' }] }) });
async function sign(claims, kid = 'k1') {
  const h = b64u(JSON.stringify({ alg: 'RS256', kid })), p = b64u(JSON.stringify(claims));
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', kp.privateKey, new TextEncoder().encode(`${h}.${p}`));
  return `${h}.${p}.${b64u(sig)}`;
}
const now = Date.now(), sec = Math.floor(now / 1000);
const good = { iss: ISSUER, aud: AUDIENCE, exp: sec + 300, repository: 'gershonconsulting/E2', ref: 'refs/heads/main' };

test('valid token from an allowed repo on main passes', async () => {
  const c = await verifyGithubOidc(await sign(good), ['gershonconsulting/E2'], { fetchFn, now });
  assert.equal(c.repository, 'gershonconsulting/E2');
});
test('rejects other repo, branch, audience, expiry, tampering', async () => {
  const bad = async (claims, re) => assert.rejects(verifyGithubOidc(await sign(claims), ['gershonconsulting/E2'], { fetchFn, now }), re);
  await bad({ ...good, repository: 'someone/E2' }, /repo not allowed/);
  await bad({ ...good, ref: 'refs/heads/feature' }, /main branch/);
  await bad({ ...good, aud: 'https://evil.example' }, /audience/);
  await bad({ ...good, exp: sec - 600 }, /expired/);
  await bad({ ...good, iss: 'https://evil.example' }, /issuer/);
  const t = await sign(good); const parts = t.split('.');
  parts[1] = b64u(JSON.stringify({ ...good, repository: 'gershonconsulting/E2', exp: sec + 9999 }));
  await assert.rejects(verifyGithubOidc(parts.join('.'), ['gershonconsulting/E2'], { fetchFn, now }), /signature/);
});
