# Report by Gershon.AI (report.gershoncrm.com) — status

- ✅ 2027-01-01 (Olivier: Campaign's dashboard display is "the norm for ALL dashboard of ALL our platform dashboards and summaries"): raised tiles, numbers that count up, dials next to percentages, bars that grow. Shared file ga-dash.js, copied unchanged from gershonconsulting/campaign docs/dashboard-standard. Display only, no figure changes. ❌ Not yet seen on the live site with real data.
Last updated: 2026-12-31 · v2.2.8 · deploy: merge to `main` → Cloudflare Pages project `gershoncrm-report` (Git-connected, no build step)
Designs: claude.ai/artifact/9MvGDRAUyRsedHcch5KtiL

## What it is
Monthly report hub: per client (client number from client.gershon.ai) the reports expected from each platform
(Social, Radar, Linalysis, NexaShare, Pulse, Talking Points, Manual), green check when in / red cross when missing.
Recipients = the client's team in Talking Points (+ client.gershon.ai report emails). AI key in Settings.
The older One-Pager Generator lives at /generator.html; campaign reports at POST /api/campaign-report (unchanged).

## Wiring
- D1 `report-db` (a64a13bc-…): users, sessions, password_tokens, login_failures, settings, client_platforms, reports. Schema: schema.sql (re-runnable).
- Read-only bindings (wrangler.toml): TP_DB = talkingpoints-db, CRM_KV = client.gershon.ai KV.
- Secrets (Cloudflare dashboard): REPORT_CRON_SECRET (also derives the AES key for the AI API key), RESEND_API_KEY (password links), STREAK_API_KEY.
- Sign-in: email + password (PBKDF2), HttpOnly session cookie; every page/API behind `functions/_middleware.js`
  except /login, /set-password, /assets, /api/auth/*, /api/health, /api/campaign-report.
- First password: "Forgot password" on /login emails a one-time link (1 h). Admin seeds: olivier@gershonconsulting.com, oattia@gmail.com.

## ✅ Done
- ✅ v2.0.0 (2026-12-01): sign-in + password links, dashboard (month picker, KPIs, per-platform ✅/❌, mark received with link),
  client page (reports, recipients), settings (AI provider/model/key encrypted, test key, prompt, send mode,
  reports per client, people). Tests: `node --test tests/*.mjs` (13 pass). Local `wrangler pages dev` checks + Playwright desktop/phone.

- ✅ v2.1.0 (2026-12-02): GitHub workflows authenticate with GitHub's OIDC token (no secret in GitHub). POST /api/relay-email lets E2's weekly workflow send its internal email through this app's Resend key (E2 needs no Resend key). Subjects follow the 2026-12-01 standard. Workflow now active at .github/workflows/campaign-reports.yml. Cloudflare variables switched from Text to Secret. Tests 15/15.
- ✅ v2.2.8 (2026-12-30, PR #22): the digest gives a test link for Company, ICP and Social Tracking and checks 11 apps; Finance on finance.gershon.ai. Tests 33/33.
- ✅ v2.2.7 (2026-12-29, PR #21): Monday morning's digest lists everything merged since Friday evening. ❌ First real one Mon Jan 4, 6:43 AM ET. Tests 32/32.
- ✅ v2.2.6 (2026-12-27): #251 Kiwa Digital and #252 DUKE Analytics listed from January 2027 (`startsOn`); #245 PhiTech and #247 Flying Secoya no longer listed from December 2026 (`endedOn`). Tests 30/30.
- ✅ v2.2.5 (2026-12-24): the digest also lists open PRs that are not marked HELD (section "Also open, not merged yet", subject "N more open"); on Dec 23 it said 1 waiting while other PRs were open. Drafts and DO NOT MERGE stay out. Test links added for gershon.ai, Client, Task, Sales, Campaign, Events, Linalysis. /api/health now reports the real version (it still said 2.2.3 after v2.2.4). Tests 30/30.
- ✅ v2.2.3 (2026-12-08): H01 and CC11 added to the daily + weekly campaign stats. H01 = GC Campaigns Origin 9213, boxes created by task #48 from 12-09 (campaign standard §10) — ❌ earlier H01 sends have no box, so follow-ups/replies on them are not counted. CC11 (weekly, no daily target) and CC12 are matched by box notes while Streak has no Origin option for them — ❌ CC11 shows only companies that replied (task #45 boxes repliers only).
- ✅ v2.2.2 (2026-12-08): daily campaign stats — (1) a late scheduled run reports the day it was meant for (before 5 PM New York = yesterday; GitHub started runs 6-16 h late, so the 12-07 report came at 00:26 on 12-08 stamped "Dec 8" with 0 everywhere); (2) schedule moved to 5:30 PM ET Mon-Fri, after all campaign tasks; (3) CC10 and CC12 added to the daily + weekly lists. ❌ H01 (Harvey) and CC11 are not counted: their sends are not in Streak by Origin. ❌ CC12 counts only once an Origin option named "CC12" exists in GC Campaigns.
- ✅ v2.2.1 (2026-12-07): no daily campaign stats on Saturday/Sunday (NY day); /api/campaign-report?kind=daily answers {ok:true,sent:false,skipped:'weekend'}; ?weekend=1 overrides. Weekly + digest unchanged.
- ✅ v2.2.0 (2026-12-02): POST /api/digest?mode=evening|morning — daily digest to Olivier (replaces Claude tasks #40 + #28): PRs merged 24h + live URL, PRs waiting for OK (⚠ >48h), app health. Tests 23/23.

## ❌ Open (next steps)
- ✅ Digest schedule moved to Cloudflare (12-15): Worker gershon-social-cron (gershonconsulting/social) calls /api/digest Mon-Fri 11:43 + 22:47 UTC with Bearer DIGEST_CRON_KEY (random, set on the Worker and this Pages project by social's deploy-social-cron.yml; dry run 200). GitHub `schedule:` dropped (Run button kept). ❌ The Cloudflare sends arrive on time, and Claude tasks #40 and #28 still run too: Olivier gets two emails morning and evening. Which pair to keep is his choice (asked 2026-12-31).
- ❌ Digest lists public repos only until a read-only GITHUB_TOKEN secret is set on Cloudflare.
- ❌ Platform monthly-report endpoints (Social, Radar, Linalysis, NexaShare, Pulse, Talking Points) so reports arrive by themselves on the 1st; today they are added by link.
- ❌ AI summary per client + the one email to recipients (after Olivier's OK; sender + subject standard) + Gershon copy.
- ❌ Executive one-pager per client/month; End-of-campaign master document (designs on the canvas).
- ❌ Client list is a copy of client.gershon.ai CLIENT_REGISTRY (functions/_lib/clients.js); update it when a client is added there.
