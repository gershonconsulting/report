// AES-GCM encryption of the AI API key. The encryption key is derived (HKDF-SHA256) from the
// REPORT_CRON_SECRET Cloudflare secret, so the key in the database is useless on its own.
import { b64, unb64 } from './auth.js';

const enc = new TextEncoder();

async function aesKey(env) {
  if (!env.REPORT_CRON_SECRET) throw new Error('Encryption secret is not set on the server.');
  const base = await crypto.subtle.importKey('raw', enc.encode(env.REPORT_CRON_SECRET), 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt: enc.encode('report-by-gershon-ai'), info: enc.encode('ai-api-key') },
    base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

export async function encryptText(env, text) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await aesKey(env), enc.encode(text));
  return `v1:${b64(iv)}:${b64(ct)}`;
}

export async function decryptText(env, stored) {
  const [v, iv, ct] = String(stored || '').split(':');
  if (v !== 'v1') return null;
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(iv) }, await aesKey(env), unb64(ct));
  return new TextDecoder().decode(pt);
}
