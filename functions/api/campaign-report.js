// functions/api/campaign-report.js
// POST /api/campaign-report?kind=daily|weekly[&date=YYYY-MM-DD][&dry=1][&weekend=1]
//
// Builds the internal campaign report from Streak and emails it with Resend.
// Called on schedule by .github/workflows/campaign-reports.yml.
// Auth: GitHub Actions OIDC token from gershonconsulting/report (main), or "Authorization: Bearer <REPORT_CRON_SECRET>".
// Env (Cloudflare Pages secrets): REPORT_CRON_SECRET, STREAK_API_KEY, RESEND_API_KEY.
// Optional: REPORT_TO (comma list, must be @gershonconsulting.com).
// Daily stats are skipped when the reported day (America/New_York) is a Saturday or Sunday ({ok:true,sent:false,skipped:'weekend'}); weekend=1 overrides.
// Without &date, the daily report covers reportDay(now): today from 5 PM New York, otherwise yesterday (late scheduled run).
// dry=1 returns the HTML instead of sending.
import {
  DAILY_CODES, WEEKLY_CODES, DEFAULT_TO, SENDERS, computeDaily, computeWeekly, dailySubject, weeklySubject,
  renderDaily, renderDailyText, renderWeekly, renderWeeklyText, internalRecipients, lastWeek, nyDate, weekday, reportDay,
} from '../_lib/campaigns.js';
import { verifyGithubOidc, bearer } from '../_lib/oidc.js';
import { streakClient, loadCampaignBoxes } from '../_lib/streak.js';

export const isWeekend = (ymd) => [0, 6].includes(weekday(ymd)); // Sat/Sun (America/New_York day)
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let x = 0;
  for (let i = 0; i < a.length; i++) x |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return x === 0;
}

export async function buildReport(kind, date, get) {
  const today = date || (kind === 'daily' ? reportDay(Date.now()) : nyDate(Date.now()));
  if (kind === 'daily') {
    const load = await loadCampaignBoxes(get, DAILY_CODES, { start: today, end: today });
    const r = computeDaily(load.byCampaign, today);
    return { r, load, subject: dailySubject(r), html: renderDaily(r), text: renderDailyText(r), from: SENDERS.daily, idem: `campaign-daily-stats-${today}` };
  }
  const { start, end } = lastWeek(today);
  const load = await loadCampaignBoxes(get, WEEKLY_CODES, { start, end });
  const r = computeWeekly(load.byCampaign, start, end);
  return { r, load, subject: weeklySubject(r), html: renderWeekly(r), text: renderWeeklyText(r), from: SENDERS.weekly, idem: `campaign-weekly-${start}` };
}

export async function onRequest({ request, env }) {
  if (request.method !== 'POST') return json({ ok: false, error: 'POST only' }, 405);
  const token = bearer(request);
  let authed = !!env.REPORT_CRON_SECRET && safeEqual(token, env.REPORT_CRON_SECRET);
  if (!authed && token.split('.').length === 3) {
    try { await verifyGithubOidc(token, ['gershonconsulting/report']); authed = true; } catch (e) { console.warn('[campaign-report] oidc', e.message); }
  }
  if (!authed) return json({ ok: false, error: 'unauthorized' }, 401);
  if (!env.STREAK_API_KEY) return json({ ok: false, error: 'not configured: STREAK_API_KEY missing' }, 503);

  const url = new URL(request.url);
  const kind = url.searchParams.get('kind');
  if (!['daily', 'weekly'].includes(kind)) return json({ ok: false, error: 'kind must be daily or weekly' }, 400);
  const date = url.searchParams.get('date');
  if (date && !/^\d{4}-\d\d-\d\d$/.test(date)) return json({ ok: false, error: 'date must be YYYY-MM-DD' }, 400);
  const dry = url.searchParams.get('dry') === '1';
  if (kind === 'daily' && url.searchParams.get('weekend') !== '1' && isWeekend(date || reportDay(Date.now()))) {
    return json({ ok: true, sent: false, skipped: 'weekend', day: date || reportDay(Date.now()) });
  }

  const rep = await buildReport(kind, date, streakClient(env.STREAK_API_KEY));
  const meta = { kind, subject: rep.subject, idempotencyKey: rep.idem, commentsChecked: rep.load.commentsChecked, commentsSkipped: rep.load.commentsSkipped };
  if (dry) return new Response(rep.html, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Report-Subject': encodeURIComponent(rep.subject) } });

  if (!env.RESEND_API_KEY) return json({ ok: false, error: 'not configured: RESEND_API_KEY missing', ...meta }, 503);
  let to;
  try { to = internalRecipients(env.REPORT_TO ? env.REPORT_TO.split(',') : DEFAULT_TO); }
  catch (e) { return json({ ok: false, error: e.message }, 400); }

  const send = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json', 'Idempotency-Key': rep.idem },
    body: JSON.stringify({ from: rep.from, to, subject: rep.subject, html: rep.html, text: rep.text }),
  });
  const body = await send.json().catch(() => ({}));
  return json({ ok: send.ok, resendStatus: send.status, id: body.id || null, error: send.ok ? undefined : (body.message || body.name), ...meta }, send.ok ? 200 : 502);
}
