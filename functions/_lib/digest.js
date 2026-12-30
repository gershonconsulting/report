// functions/_lib/digest.js
// Daily digest to Olivier — replaces Claude scheduled tasks #40 (6 PM "what to test") and #28 (6:45 am morning summary).
// Pure builders (testable) + small fetch helpers (GitHub search API, app health checks).
import { gaSubject } from './ga-subject.js';
import { nyDate, shortDate, esc, internalRecipients } from './campaigns.js';

export const ORG = 'gershonconsulting';
export const DIGEST_TO = ['olivier@gershonconsulting.com'];
export const DIGEST_FROM = 'Claude by Gershon.AI <reports@gershon.ai>';
export const MODES = {
  evening: { what: 'What to test', task: 'Task #40' },
  morning: { what: 'Morning summary', task: 'Task #28' },
};
export const HELD_AFTER_MS = 48 * 3600_000;

// The digest goes out Monday to Friday only. Monday morning therefore looks back to Friday evening's send
// (Fri 22:47 -> Mon 11:43 UTC = 61 h); with 24 h, everything merged from Friday evening to Sunday morning was never listed.
const nyWeekday = (now) => new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', weekday: 'short' }).format(now);
export const lookbackHours = (mode, now) => (mode === 'morning' && nyWeekday(now) === 'Mon' ? 61 : 24);
export const mergedLabel = (d) => (d.hours > 24 ? 'since Friday evening' : 'in the last 24h');

// Live apps and the health endpoint confirmed to answer JSON (checked 2026-12-02).
export const APPS = [
  { repo: 'radar', name: 'Radar', url: 'https://radar.gershon.ai', health: '/api/health' },
  { repo: 'publish', name: 'Publish', url: 'https://publish.gershon.ai', health: '/api/ping' },
  { repo: 'social', name: 'Social', url: 'https://social.gershon.ai', health: '/api/ping' },
  { repo: 'pulse', name: 'Pulse', url: 'https://pulse.gershoncrm.com', health: '/api/health' },
  { repo: 'talkingpoints', name: 'Talking Points', url: 'https://talkingpoints.gershon.ai', health: '/api/health' },
  { repo: 'gauge', name: 'Gauge', url: 'https://gauge.gershon.ai', health: '/api/health' },
  { repo: 'finance', name: 'Finance', url: 'https://finance.gershon.ai', health: '/api/health' },
  { repo: 'nexashare', name: 'NexaShare', url: 'https://nexashare.com', health: '/api/health' },
  { repo: 'icp', name: 'ICP', url: 'https://icp.gershon.ai', health: '/api/health' },
  { repo: 'socialtracking', name: 'Social Tracking', url: 'https://socialtracking.gershon.ai', health: '/api/ping' },
  { repo: 'report', name: 'Report', url: 'https://report.gershoncrm.com', health: '/api/health' },
];
// Live sites without a JSON health endpoint in APPS: only used for the "Test it here" link.
export const LIVE_ONLY = { gershonai: 'https://gershon.ai', client: 'https://client.gershoncrm.com', task: 'https://task.gershon.ai', sales: 'https://sales.gershon.ai', campaign: 'https://campaign.gershon.ai', events: 'https://events.gershon.ai', linalysis: 'https://linalysis.net', company: 'https://company.gershoncrm.com' };
export const liveUrlFor = (repo) => {
  const k = String(repo).toLowerCase();
  return (APPS.find((a) => a.repo.toLowerCase() === k) || {}).url || LIVE_ONLY[k] || null;
};

// A PR waits for Olivier when its title says HELD or it carries a held / needs-OK label.
export const isHeld = (pr) => /\bHELD\b/i.test(pr.title || '') || (pr.labels || []).some((l) => /held|needs[- ]?ok|awaiting|olivier/i.test(l.name || l));
// Drafts and "do not merge" PRs are work in progress, not something to list.
export const isParked = (pr) => !!pr.draft || /do not merge/i.test(pr.title || '');
const repoOf = (pr) => String(pr.repository_url || '').split('/').pop() || '?';

// ---------- fetchers (injected fetch for tests) ----------
export async function searchPRs(q, { token, fetchFn = fetch } = {}) {
  const headers = { Accept: 'application/vnd.github+json', 'User-Agent': 'gershon-report-digest', 'X-GitHub-Api-Version': '2022-11-28' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const r = await fetchFn(`https://api.github.com/search/issues?per_page=100&q=${encodeURIComponent(q)}`, { headers });
  if (!r.ok) throw new Error(`GitHub search ${r.status}`);
  const j = await r.json();
  return j.items || [];
}

export async function loadGithub(now, { token, fetchFn = fetch, hours = 24 } = {}) {
  const since = new Date(now - hours * 3600_000).toISOString().replace(/\.\d+Z$/, 'Z');
  const out = { merged: [], open: [], error: null, private: !!token };
  try {
    out.merged = await searchPRs(`org:${ORG} is:pr is:merged merged:>=${since}`, { token, fetchFn });
    out.open = await searchPRs(`org:${ORG} is:pr is:open`, { token, fetchFn });
  } catch (e) { out.error = e.message; }
  return out;
}

export async function checkApp(app, { fetchFn = fetch, timeoutMs = 8000 } = {}) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const r = await fetchFn(app.url + app.health, { signal: ctrl.signal, headers: { 'User-Agent': 'gershon-report-digest' } });
    const j = await r.json().catch(() => null);
    if (!r.ok || !j) return { ...app, up: false, detail: `HTTP ${r.status}` };
    const st = String(j.status ?? (j.ok === false ? 'not ok' : 'ok')).toLowerCase();
    const up = j.ok !== false && !/red|down|error|fail/.test(st);
    return { ...app, up, version: j.version || (j.build ? `build ${j.build}` : null), detail: up ? '' : `status ${st}` };
  } catch (e) {
    return { ...app, up: false, detail: e.name === 'AbortError' ? 'timeout' : e.message };
  } finally { clearTimeout(t); }
}

// ---------- pure builder ----------
// gh = { merged, open, error }, health = [{ name, url, up, version, detail }]
export function computeDigest(mode, now, gh, health) {
  const day = nyDate(now);
  const merged = gh.merged.map((p) => ({ repo: repoOf(p), title: p.title, url: p.html_url, at: p.pull_request?.merged_at || p.closed_at, live: liveUrlFor(repoOf(p)) }))
    .sort((a, b) => String(a.repo).localeCompare(b.repo));
  const row = (p) => {
    const age = now - Date.parse(p.created_at);
    return { repo: repoOf(p), title: p.title, url: p.html_url, ageH: Math.floor(age / 3600_000), stale: age > HELD_AFTER_MS };
  };
  const oldest = (a, b) => b.ageH - a.ageH;
  const held = gh.open.filter(isHeld).map(row).sort(oldest);
  // Open, not marked HELD: still not merged, so listed too (numbers continue after the held ones).
  const others = gh.open.filter((p) => !isHeld(p) && !isParked(p)).map(row).sort(oldest);
  [...held, ...others].forEach((h, i) => { h.n = i + 1; });
  const down = health.filter((h) => !h.up);
  const stale = held.filter((h) => h.stale);
  return { mode, day, hours: lookbackHours(mode, now), merged, held, others, health, down, stale, githubError: gh.error, privateRepos: !!gh.private };
}

export function digestSubject(d) {
  const problems = [];
  if (d.down.length) problems.push(`${d.down.length} app${d.down.length > 1 ? 's' : ''} down`);
  if (d.stale.length) problems.push(`${d.stale.length} waiting >48h`);
  if (d.githubError) problems.push('GitHub not reachable');
  const els = [`${d.githubError ? '?' : d.merged.length} merged`, `${d.githubError ? '?' : d.held.length} waiting`];
  if (!d.githubError && d.others.length) els.push(`${d.others.length} more open`);
  if (problems.length) els.unshift(`⚠ ${problems.join(' · ')}`);
  return gaSubject('Claude', 'Gershon Consulting', `${MODES[d.mode].what} ${shortDate(d.day)}`, els);
}

export const idempotencyKey = (d) => `digest-${d.mode}-${d.day}`;
export const digestRecipients = (env) => internalRecipients(env.DIGEST_TO ? env.DIGEST_TO.split(',') : DIGEST_TO);

const INK = '#12211d', LINK = '#1f6f5c', MUTED = '#4f5c60', RED = '#b42318';
const F = `font-family:Arial,Helvetica,sans-serif;color:${INK}`;
const OK = '&#9989;', KO = '&#10060;', WARN = '&#9888;';
const a = (href, text) => (href ? `<a href="${esc(href)}" style="color:${LINK}">${esc(text)}</a>` : esc(text));
const th = (t) => `<th align="left" style="${F};font-size:12px;padding:6px;border-bottom:2px solid #d8e2de">${t}</th>`;
const td = (t) => `<td style="${F};font-size:13px;padding:6px;border-bottom:1px solid #e6ece9;vertical-align:top">${t}</td>`;
const table = (head, rows) => `<table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse"><tr>${head.map(th).join('')}</tr>${rows.join('')}</table>`;
const h2 = (t) => `<h2 style="${F};font-size:17px;margin:22px 0 8px">${t}</h2>`;
const p = (t, c = MUTED) => `<p style="${F};font-size:13px;color:${c}">${t}</p>`;

export function renderDigest(d) {
  const m = MODES[d.mode];
  const out = [];
  out.push(`<div style="${F};font-size:12px;color:${MUTED}">Report by Gershon.AI · report.gershoncrm.com</div>`);
  out.push(`<h1 style="${F};font-size:21px;margin:6px 0 2px">${esc(m.what)} — ${esc(shortDate(d.day))}, ${d.day.slice(0, 4)}</h1>`);
  if (d.githubError) out.push(p(`${KO} GitHub not reachable (${esc(d.githubError)}). The PR lists below are missing, not empty.`, RED));

  out.push(h2(`Merged ${mergedLabel(d)} (${d.merged.length}) — ready to test`));
  out.push(d.merged.length
    ? table(['Repo', 'Change', 'Test it here'], d.merged.map((r) => `<tr>${td(esc(r.repo))}${td(a(r.url, r.title))}${td(r.live ? a(r.live, r.live.replace('https://', '')) : '—')}</tr>`))
    : p(`Nothing merged ${mergedLabel(d)}.`));

  out.push(h2(`Waiting for your OK (${d.held.length})`));
  const prTable = (rows) => table(['#', 'Repo', 'PR', 'Waiting'], rows.map((h) => `<tr>${td(String(h.n))}${td(esc(h.repo))}${td(a(h.url, h.title))}${td(`${h.stale ? `${WARN} ` : ''}${Math.floor(h.ageH / 24)}d ${h.ageH % 24}h`)}</tr>`));
  out.push(d.held.length ? prTable(d.held) + p('Reply "OK 1, 3" or "all" to approve.') : p('Nothing marked as held.'));

  if (d.others.length) {
    out.push(h2(`Also open, not merged yet (${d.others.length})`));
    out.push(prTable(d.others) + p('Not marked as held: either still being worked on or waiting for a decision.'));
  }

  out.push(h2(`Apps (${d.health.length - d.down.length}/${d.health.length} up)`));
  out.push(table(['App', 'Status', 'Version'], d.health.map((h) => `<tr>${td(a(h.url, h.name))}${td(h.up ? `${OK} up` : `${KO} down${h.detail ? ` (${esc(h.detail)})` : ''}`)}${td(esc(h.version || '—'))}</tr>`)));

  if (!d.privateRepos) out.push(p('Note: only public gershonconsulting repos are listed (no GitHub token set on the app).'));
  out.push(`<hr style="border:0;border-top:1px solid #e6ece9;margin:20px 0 8px">`);
  out.push(p(`${esc(m.task)} · sent by report.gershoncrm.com (no Claude credits)`));
  return `<!DOCTYPE html><html><body bgcolor="#ffffff" style="margin:0;padding:0;background-color:#ffffff"><div style="${F};max-width:680px;margin:0 auto;padding:16px;background-color:#ffffff">${out.join('\n')}</div></body></html>`;
}

export function renderDigestText(d) {
  const m = MODES[d.mode];
  const L = [`${m.what} — ${shortDate(d.day)}, ${d.day.slice(0, 4)}`, ''];
  if (d.githubError) L.push(`GitHub not reachable (${d.githubError}). PR lists missing, not empty.`, '');
  L.push(`Merged ${mergedLabel(d)} (${d.merged.length}):`);
  for (const r of d.merged) L.push(`- ${r.repo}: ${r.title} — ${r.url}${r.live ? ` — test: ${r.live}` : ''}`);
  if (!d.merged.length) L.push('- nothing');
  L.push('', `Waiting for your OK (${d.held.length}):`);
  for (const h of d.held) L.push(`${h.n}. ${h.stale ? '⚠ ' : ''}${h.repo}: ${h.title} (${Math.floor(h.ageH / 24)}d ${h.ageH % 24}h) — ${h.url}`);
  if (!d.held.length) L.push('- nothing marked as held');
  if (d.others.length) {
    L.push('', `Also open, not merged yet (${d.others.length}):`);
    for (const h of d.others) L.push(`${h.n}. ${h.stale ? '⚠ ' : ''}${h.repo}: ${h.title} (${Math.floor(h.ageH / 24)}d ${h.ageH % 24}h) — ${h.url}`);
  }
  L.push('', `Apps (${d.health.length - d.down.length}/${d.health.length} up):`);
  for (const h of d.health) L.push(`- ${h.name}: ${h.up ? 'up' : `DOWN${h.detail ? ` (${h.detail})` : ''}`}${h.version ? ` · ${h.version}` : ''} — ${h.url}`);
  L.push('', `${m.task} · sent by report.gershoncrm.com (no Claude credits)`);
  return L.join('\n');
}

export async function buildDigest(mode, { now = Date.now(), token, fetchFn = fetch, apps = APPS } = {}) {
  const [gh, health] = await Promise.all([loadGithub(now, { token, fetchFn, hours: lookbackHours(mode, now) }), Promise.all(apps.map((a) => checkApp(a, { fetchFn })))]);
  const d = computeDigest(mode, now, gh, health);
  return { d, subject: digestSubject(d), html: renderDigest(d), text: renderDigestText(d), idem: idempotencyKey(d) };
}
