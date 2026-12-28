// Clients, required platform reports and recipients.
//
// Clients come from client.gershon.ai: CLIENT_REGISTRY below is a copy of gershonconsulting/client
// src/v3-data.ts (the same copy Talking Points uses), and the live "send report" emails come from its
// KV (CRM_KV, key v3:settings → clientEmails by client number).
// Recipients: the client's team in Talking Points (Settings recipients + members who get emails),
// plus the client.gershon.ai report emails. Read-only: nothing here writes to those platforms.

export const PLATFORMS = [
  { key: 'social', label: 'Social' },
  { key: 'radar', label: 'Radar' },
  { key: 'linalysis', label: 'Linalysis' },
  { key: 'nexashare', label: 'NexaShare' },
  { key: 'pulse', label: 'Pulse' },
  { key: 'talkingpoints', label: 'Talking Points' },
  { key: 'manual', label: 'Manual' },
];
export const PLATFORM_KEYS = PLATFORMS.map((p) => p.key);

// Copy of client.gershon.ai CLIENT_REGISTRY (no, name, reportTo). Update when a client is added there.
// `platforms` = default reports expected each month (from the client platform matrix, 2026-12-01);
// editable per client in Settings (table client_platforms).
// `startsOn` = first month listed; `endedOn` = last day (PhiTech: the day Olivier said it, no exact end date on file).
export const CLIENTS = [
  { no: 175, name: 'Finance Montréal', reportTo: 'steve.gauthier@finance-montreal.com, noza.mutalova@finance-montreal.com', platforms: ['talkingpoints', 'manual'] },
  { no: 200, name: 'MAbSilico', reportTo: 'vincent.puard@mabsilico.com', platforms: ['radar', 'linalysis', 'nexashare', 'talkingpoints'] },
  { no: 212, name: 'Wallix', reportTo: 'ldescormiers@wallix.com', platforms: ['social'] },
  { no: 229, name: 'Altavia', reportTo: 'abougel@altavia.co, arouleau@altavia.co', platforms: ['radar', 'linalysis', 'nexashare', 'pulse', 'talkingpoints'] },
  { no: 233, name: 'Valos', reportTo: 'dmitri.petratchenko@valos.it', platforms: ['social', 'radar', 'linalysis', 'nexashare', 'pulse', 'talkingpoints'] },
  { no: 245, name: 'PhiTech Bioinformatics', reportTo: 'tunahan.cakir@phitech.bio', platforms: ['social', 'linalysis', 'nexashare', 'pulse', 'talkingpoints'], endedOn: '2026-12-26' },
  { no: 246, name: 'Enzymicals AG', reportTo: 'david.liese@enzymicals.com', platforms: ['radar', 'linalysis', 'pulse', 'talkingpoints'], endedOn: '2026-12-01' },
  { no: 247, name: 'Flying Secoya', reportTo: 'charles@flyingsecoya.io', platforms: ['social', 'linalysis', 'nexashare', 'pulse', 'talkingpoints'], endedOn: '2026-12-24' },
  { no: 248, name: 'Meteor Biotech', reportTo: 'amos.lee@meteorbiotech.com', platforms: ['radar', 'linalysis', 'nexashare', 'pulse', 'talkingpoints'] },
  { no: 250, name: 'Amphasys', reportTo: 'markus.bernasconi@amphasys.com', platforms: ['linalysis', 'nexashare', 'pulse', 'talkingpoints'] },
  // New clients: only the platforms where an account exists on 2026-12-27; add the others in Settings as they open.
  // This repository is public, so their e-mails come from Talking Points and client.gershon.ai Settings.
  { no: 251, name: 'Kiwa Digital', reportTo: '', platforms: ['radar', 'nexashare', 'talkingpoints'], startsOn: '2027-01-01' },
  { no: 252, name: 'DUKE Analytics', reportTo: '', platforms: ['radar'], startsOn: '2027-01-01' },
];

export const emailsIn = (s) => [...new Set(String(Array.isArray(s) ? s.join(',') : s || '')
  .split(/[\s,;]+/).map((x) => x.trim().toLowerCase()).filter((x) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x)))];

export const validMonth = (m) => /^\d{4}-(0[1-9]|1[0-2])$/.test(m || '');
export function previousMonth(now = new Date()) {
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
  return d.toISOString().slice(0, 7);
}
export function monthLabel(m) {
  const [y, mo] = m.split('-').map(Number);
  return new Date(Date.UTC(y, mo - 1, 1)).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
}

// A client is listed from its first month, and until the month before the one its campaign ended in.
export const activeIn = (c, month) => (!c.startsOn || month >= c.startsOn.slice(0, 7)) && (!c.endedOn || month < c.endedOn.slice(0, 7));

export async function platformOverrides(env) {
  const rows = (await env.DB.prepare('SELECT client_no, platforms FROM client_platforms').all()).results || [];
  return Object.fromEntries(rows.map((r) => [r.client_no, r.platforms.split(',').filter((p) => PLATFORM_KEYS.includes(p))]));
}

async function crmReportEmails(env) {
  if (!env.CRM_KV) return {};
  try { return JSON.parse((await env.CRM_KV.get('v3:settings')) || '{}').clientEmails || {}; } catch { return {}; }
}

// Talking Points teams by client number ("#233 Valos" → 233). Several TP clients can share a number.
async function talkingPointsTeams(env) {
  const out = {};
  if (!env.TP_DB) return out;
  const clients = (await env.TP_DB.prepare('SELECT c.id, c.name, s.recipients FROM clients c LEFT JOIN client_settings s ON s.client_id = c.id').all()).results || [];
  const members = (await env.TP_DB.prepare('SELECT client_id, email, name FROM members WHERE notify = 1 AND is_admin = 0').all()).results || [];
  for (const c of clients) {
    const no = Number((String(c.name).match(/#(\d+)/) || [])[1]);
    if (!no) continue;
    const list = out[no] || (out[no] = []);
    for (const m of members.filter((x) => x.client_id === c.id)) list.push({ email: m.email.toLowerCase(), name: m.name || '', source: 'Talking Points member' });
    for (const e of emailsIn(c.recipients)) list.push({ email: e, name: '', source: 'Talking Points' });
  }
  return out;
}

// Recipients per client number: Talking Points team first, then client.gershon.ai report emails.
export async function recipientsByClient(env) {
  const [tp, crm] = await Promise.all([talkingPointsTeams(env).catch(() => ({})), crmReportEmails(env)]);
  const out = {};
  for (const c of CLIENTS) {
    const seen = new Map();
    for (const r of tp[c.no] || []) if (!seen.has(r.email)) seen.set(r.email, r);
    for (const e of emailsIn(crm[String(c.no)] || c.reportTo)) if (!seen.has(e)) seen.set(e, { email: e, name: '', source: 'client.gershon.ai' });
    // Gershon staff on a client's list are not client recipients (they get the copy).
    out[c.no] = [...seen.values()].filter((r) => !/@gershon(consulting)?\.(com|ai|net)$/.test(r.email));
  }
  return out;
}
