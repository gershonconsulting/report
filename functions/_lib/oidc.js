// functions/_lib/oidc.js
// Verifies a GitHub Actions OIDC token, so scheduled workflows in Gershon repos can call
// this app without any shared secret pasted into GitHub.
// The workflow asks GitHub for a token (permissions: id-token: write) with audience AUDIENCE
// and sends it as "Authorization: Bearer <token>". We check GitHub's signature (RS256, JWKS),
// issuer, audience, expiry, repository and branch (main only).

export const ISSUER = 'https://token.actions.githubusercontent.com';
export const AUDIENCE = 'https://report.gershoncrm.com';
const JWKS_URL = `${ISSUER}/.well-known/jwks`;

let jwksCache = { at: 0, keys: [] };

function b64urlToBytes(s) {
  const b = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));
  const out = new Uint8Array(b.length);
  for (let i = 0; i < b.length; i++) out[i] = b.charCodeAt(i);
  return out;
}
const b64urlJson = (s) => JSON.parse(new TextDecoder().decode(b64urlToBytes(s)));

async function getKeys(fetchFn, force = false) {
  if (!force && jwksCache.keys.length && Date.now() - jwksCache.at < 3600_000) return jwksCache.keys;
  const r = await fetchFn(JWKS_URL);
  if (!r.ok) throw new Error(`jwks ${r.status}`);
  const j = await r.json();
  jwksCache = { at: Date.now(), keys: j.keys || [] };
  return jwksCache.keys;
}

// Returns the token claims when valid for one of allowedRepos, otherwise throws.
export async function verifyGithubOidc(token, allowedRepos, { fetchFn = fetch, now = Date.now() } = {}) {
  const parts = String(token || '').split('.');
  if (parts.length !== 3) throw new Error('not a JWT');
  const header = b64urlJson(parts[0]);
  const claims = b64urlJson(parts[1]);
  if (header.alg !== 'RS256') throw new Error('bad alg');

  let jwk = (await getKeys(fetchFn)).find((k) => k.kid === header.kid);
  if (!jwk) jwk = (await getKeys(fetchFn, true)).find((k) => k.kid === header.kid);
  if (!jwk) throw new Error('unknown key');
  const key = await crypto.subtle.importKey('jwk', { kty: 'RSA', n: jwk.n, e: jwk.e, alg: 'RS256', ext: true },
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64urlToBytes(parts[2]),
    new TextEncoder().encode(`${parts[0]}.${parts[1]}`));
  if (!ok) throw new Error('bad signature');

  const sec = Math.floor(now / 1000);
  if (claims.iss !== ISSUER) throw new Error('bad issuer');
  const aud = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (!aud.includes(AUDIENCE)) throw new Error('bad audience');
  if (!(claims.exp > sec - 30) || (claims.nbf && claims.nbf > sec + 30)) throw new Error('expired');
  if (!allowedRepos.includes(claims.repository)) throw new Error(`repo not allowed: ${claims.repository}`);
  if (claims.ref !== 'refs/heads/main') throw new Error('only the main branch may call this');
  return claims;
}

export const bearer = (request) => (request.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
