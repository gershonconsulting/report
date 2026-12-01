// Report by Gershon.AI — dashboard, client page and settings (vanilla JS, no build step).
'use strict';
const view = document.getElementById('view');
const dlg = document.getElementById('dlg');
let me = null;

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
async function api(path, opts = {}) {
  const r = await fetch(path, { ...opts, headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) } });
  if (r.status === 401) { location.href = '/login.html'; throw new Error('signed out'); }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || `Error ${r.status}`);
  return d;
}
const ICON_OK = '<svg width="22" height="22" viewBox="0 0 20 20" role="img" aria-label="Received"><circle cx="10" cy="10" r="10" fill="#15803D"/><path d="M5.5 10.5l3 3 6-7" stroke="#fff" stroke-width="2.4" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const ICON_NO = '<svg width="22" height="22" viewBox="0 0 20 20" role="img" aria-label="Missing"><circle cx="10" cy="10" r="10" fill="#DC2626"/><path d="M6.5 6.5l7 7M13.5 6.5l-7 7" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/></svg>';

function months(n = 12) {
  const out = []; const d = new Date();
  for (let i = 1; i <= n; i++) {
    const x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - i, 1));
    out.push({ v: x.toISOString().slice(0, 7), l: x.toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' }) });
  }
  return out;
}
let month = months(1)[0].v;
let lastDash = null;

// ---------- Router ----------
async function route() {
  const [name, arg] = (location.hash.slice(1) || 'dashboard').split('/');
  document.querySelectorAll('.nav-item[data-route]').forEach((a) => a.classList.toggle('active', a.dataset.route === name));
  view.innerHTML = '<p class="muted">Loading…</p>';
  try {
    if (name === 'settings') await renderSettings();
    else if (name === 'client') await renderClient(arg);
    else await renderDashboard();
  } catch (e) { if (e.message !== 'signed out') view.innerHTML = `<div class="card card-body"><p class="msg err">${esc(e.message)}</p></div>`; }
  view.focus?.();
}
window.addEventListener('hashchange', route);

// ---------- Dashboard ----------
async function loadDash() { lastDash = await api(`/api/dashboard?month=${month}`); return lastDash; }

function cell(c, p) {
  const r = c.reports[p.key];
  if (r.status === 'na') return '<span class="dash" title="Not on this platform">—</span>';
  const title = r.status === 'in' ? `${p.label}: received${r.added_by ? ' (' + r.added_by + ')' : ''}` : `${p.label}: missing — click to add`;
  return `<button class="mark-btn" data-no="${c.no}" data-p="${p.key}" title="${esc(title)}">${r.status === 'in' ? ICON_OK : ICON_NO}</button>`;
}

async function renderDashboard() {
  const d = await loadDash();
  const t = d.totals;
  const pct = t.expected ? Math.round((t.received / t.expected) * 100) : 0;
  view.innerHTML = `
  <div class="row" style="align-items:flex-end">
    <div class="grow" style="min-width:280px"><div class="eyebrow">Monthly client reports</div><h1>${esc(d.label)}</h1>
      <p class="sub">Every platform report per client in one place. Green = in, red = still missing. Click a cross to add a report.</p></div>
    <label class="field" style="width:200px">Month <select id="month">${months().map((m) => `<option value="${m.v}" ${m.v === d.month ? 'selected' : ''}>${m.l}</option>`).join('')}</select></label>
  </div>
  <div class="kpis">
    <div class="card kpi"><div class="label">Reports received</div><div class="value">${t.received} <small>/ ${t.expected}</small></div><div class="bar"><div style="width:${pct}%"></div></div></div>
    <div class="card kpi"><div class="label">Clients complete</div><div class="value">${t.complete} <small>/ ${t.clients}</small></div><div class="muted" style="margin-top:8px">All required reports in</div></div>
    <div class="card kpi"><div class="label">AI summaries ready</div><div class="value">0</div><div class="muted" style="margin-top:8px">Next step of the build</div></div>
    <div class="card kpi"><div class="label">Emails sent</div><div class="value">0</div><div class="muted" style="margin-top:8px">Next step of the build</div></div>
  </div>
  <div class="legend"><span>${ICON_OK} Report received</span><span>${ICON_NO} Still missing</span><span><b class="dash">—</b> Not on this platform</span></div>
  <div class="card table-wrap">
    <table style="min-width:1050px">
      <thead><tr><th>Client #</th><th>Client</th>${d.platforms.map((p) => `<th class="c">${esc(p.label)}</th>`).join('')}<th>Recipients</th><th>Status</th></tr></thead>
      <tbody>${d.clients.map((c) => `<tr>
        <td class="no">${c.no}</td>
        <td><a href="#client/${c.no}" style="font-weight:600;text-decoration:none;color:var(--text)">${esc(c.name)}</a>${c.endedOn ? `<div class="muted">Campaign ended ${esc(c.endedOn)}</div>` : ''}</td>
        ${d.platforms.map((p) => `<td class="c">${cell(c, p)}</td>`).join('')}
        <td>${c.recipients.length ? `<span class="muted">${c.recipients.length} ${c.recipients.length > 1 ? 'people' : 'person'}</span>` : '<span class="pill red">None found</span>'}</td>
        <td>${c.allIn ? '<span class="pill ok">All reports in</span>' : `<span class="pill">${c.need.filter((k) => c.reports[k].status !== 'in').length} missing</span>`}</td>
      </tr>`).join('')}</tbody>
    </table>
  </div>
  <p class="muted" style="margin:0">Clients and client numbers come from client.gershon.ai; recipients from each client's team in Talking Points. Which reports each client needs is set in Settings.</p>`;
  document.getElementById('month').addEventListener('change', (e) => { month = e.target.value; renderDashboard(); });
  view.querySelectorAll('.mark-btn').forEach((b) => b.addEventListener('click', () => markDialog(Number(b.dataset.no), b.dataset.p, renderDashboard)));
}

function markDialog(no, pkey, after) {
  const c = lastDash.clients.find((x) => x.no === no);
  const p = lastDash.platforms.find((x) => x.key === pkey);
  const r = c.reports[pkey];
  dlg.innerHTML = `<form method="dialog" class="card-body" style="display:flex;flex-direction:column;gap:14px">
    <h2>${esc(p.label)} report — #${no} ${esc(c.name)}, ${esc(lastDash.label)}</h2>
    <label class="field">Link to the report <span class="hint">Drive, platform page or PDF link (https://…)</span><input name="url" value="${esc(r.url || '')}" placeholder="https://"></label>
    <label class="field">Note <span class="hint">Optional</span><input name="note" value="${esc(r.note || '')}"></label>
    <p class="msg" id="dmsg"></p>
    <div class="row" style="justify-content:flex-end">
      ${r.status === 'in' ? '<button class="btn" value="missing" type="button" id="unmark">Mark as missing</button>' : ''}
      <button class="btn" value="cancel">Cancel</button>
      <button class="btn primary" type="button" id="save">Mark as received</button>
    </div></form>`;
  dlg.showModal();
  const f = dlg.querySelector('form');
  dlg.querySelector('#save').onclick = async () => {
    try { await api('/api/reports', { method: 'POST', body: JSON.stringify({ client_no: no, month: lastDash.month, platform: pkey, url: f.url.value, note: f.note.value }) }); dlg.close(); after(); }
    catch (e) { dlg.querySelector('#dmsg').textContent = e.message; dlg.querySelector('#dmsg').className = 'msg err'; }
  };
  const un = dlg.querySelector('#unmark');
  if (un) un.onclick = async () => { await api(`/api/reports?client_no=${no}&month=${lastDash.month}&platform=${pkey}`, { method: 'DELETE' }); dlg.close(); after(); };
}

// ---------- Client page ----------
async function renderClient(no) {
  const d = lastDash && lastDash.month === month ? lastDash : await loadDash();
  if (!no) {
    view.innerHTML = `<h1>Clients</h1><p class="sub">${esc(d.label)} · pick a client</p>
      <div class="card">${d.clients.map((c) => `<a href="#client/${c.no}" class="row" style="padding:14px 20px;border-top:1px solid var(--border);text-decoration:none;color:var(--text)"><span class="no" style="width:48px">#${c.no}</span><span class="grow" style="font-weight:600">${esc(c.name)}</span>${c.allIn ? '<span class="pill ok">All reports in</span>' : `<span class="pill">${c.need.filter((k) => c.reports[k].status !== 'in').length} missing</span>`}</a>`).join('')}</div>`;
    return;
  }
  const c = d.clients.find((x) => String(x.no) === String(no));
  if (!c) { view.innerHTML = '<p class="msg err">Unknown client for this month.</p>'; return; }
  const need = d.platforms.filter((p) => c.need.includes(p.key));
  const inCount = need.filter((p) => c.reports[p.key].status === 'in').length;
  view.innerHTML = `
  <a href="#dashboard" style="font-weight:600;text-decoration:none;font-size:13px">← Back to ${esc(d.label)}</a>
  <div class="row"><span class="pill red" style="font-weight:800">Client #${c.no}</span><h1>${esc(c.name)}</h1>
    <span class="pill ${c.allIn ? 'ok' : ''}">${inCount} of ${need.length} reports in</span><span class="grow"></span><span class="muted">${esc(d.label)}</span></div>
  <div class="two">
    <div class="card">
      <div class="card-head"><h2>Platform reports — ${esc(d.label)}</h2></div>
      ${need.map((p) => { const r = c.reports[p.key]; return `<div class="row" style="padding:14px 20px;border-top:1px solid var(--border)">
        <button class="mark-btn" data-p="${p.key}">${r.status === 'in' ? ICON_OK : ICON_NO}</button>
        <div class="grow" style="min-width:160px"><div style="font-weight:600">${esc(p.label)}</div><div class="muted">${r.status === 'in' ? `Received ${esc((r.received_at || '').slice(0, 16))}${r.added_by ? ' · ' + esc(r.added_by) : ''}${r.note ? ' · ' + esc(r.note) : ''}` : 'Missing'}</div></div>
        ${r.status === 'in' && r.url ? `<a href="${esc(r.url)}" target="_blank" rel="noopener" style="font-weight:600;padding:10px 4px">View report</a>` : ''}
        <button class="btn small" data-edit="${p.key}">${r.status === 'in' ? 'Edit' : 'Add report'}</button></div>`; }).join('')}
    </div>
    <div style="display:flex;flex-direction:column;gap:20px">
      <div class="card">
        <div class="card-head"><div><h2>Who receives the email</h2><div class="muted" style="margin-top:4px">This client's team in Talking Points, plus client.gershon.ai report emails</div></div></div>
        <div class="card-body" style="display:flex;flex-direction:column;gap:8px">
          ${c.recipients.length ? c.recipients.map((r) => `<div><b>${esc(r.name || r.email)}</b>${r.name ? `<div class="muted">${esc(r.email)}</div>` : ''}<div class="muted">${esc(r.source)}</div></div>`).join('') : '<p class="msg err">No recipient found for this client.</p>'}
          <div class="muted">Copy to report@gershonconsulting.com</div>
          <a href="https://talkingpoints.gershon.ai" target="_blank" rel="noopener" style="font-weight:600;padding:8px 0">Add or remove people in Talking Points →</a>
        </div>
      </div>
      <div class="card card-body" style="background:#1d1d1f;color:#fff;border:0">
        <div class="eyebrow" style="color:#FCA5A5">AI summary · one email · executive one-pager</div>
        <p style="margin:10px 0 0;color:#d1d5db">Next step of the build: once every report is in, the AI (key in Settings) writes the summary and the one email goes to the people above after your OK.</p>
      </div>
    </div>
  </div>`;
  view.querySelectorAll('[data-edit],.mark-btn').forEach((b) => b.addEventListener('click', () => markDialog(c.no, b.dataset.edit || b.dataset.p, () => renderClient(no).then(() => loadDash()))));
}

// ---------- Settings ----------
async function renderSettings() {
  const s = await api('/api/settings');
  const prov = s.providers[s.provider] || s.providers.anthropic;
  const admin = me?.is_admin;
  view.innerHTML = `
  <h1>AI &amp; sources settings</h1>
  ${admin ? '' : '<p class="msg err">Only an admin can change these settings.</p>'}
  <div class="two">
    <div class="card">
      <div class="card-head"><div><h2>AI analysis key</h2><div class="muted" style="margin-top:4px">The AI reads every report of a client and writes the summary that opens the email.</div></div></div>
      <form class="card-body" id="ai" style="display:flex;flex-direction:column;gap:16px">
        <label class="field">AI provider <select name="provider">${Object.entries(s.providers).map(([k, v]) => `<option value="${k}" ${k === s.provider ? 'selected' : ''}>${esc(v.label)}</option>`).join('')}</select></label>
        <label class="field">Model <input name="model" list="models" value="${esc(s.model)}"><datalist id="models">${prov.models.map((m) => `<option value="${esc(m)}">`).join('')}</datalist></label>
        <label class="field">API key <span class="hint">${s.key ? `Saved: ••••${esc(s.key.last4)} · ${esc(s.key.updated?.by || '')} ${esc((s.key.updated?.at || '').slice(0, 16))}. Leave empty to keep it.` : 'No key saved yet.'} Stored encrypted; only the last 4 characters are ever shown.</span>
          <input name="key" type="password" autocomplete="off" placeholder="${s.key ? 'Paste a new key to replace it' : 'Paste the API key'}"></label>
        ${s.encryptionReady ? '' : '<p class="msg err">The server encryption secret is missing, so a key cannot be saved yet.</p>'}
        <label class="field">Analysis instructions <textarea name="prompt" rows="5">${esc(s.prompt)}</textarea></label>
        <fieldset style="border:0;padding:0;margin:0;display:flex;flex-direction:column;gap:8px"><legend class="field" style="font-size:13px;font-weight:600;margin-bottom:6px">Sending the monthly email</legend>
          <label class="row" style="gap:10px"><input type="radio" name="sendMode" value="approve" ${s.sendMode !== 'auto' ? 'checked' : ''}> After my OK</label>
          <label class="row" style="gap:10px"><input type="radio" name="sendMode" value="auto" ${s.sendMode === 'auto' ? 'checked' : ''}> Automatically when a client is complete</label></fieldset>
        <div class="row"><button class="btn primary" type="submit" ${admin ? '' : 'disabled'}>Save</button><button class="btn" type="button" id="test" ${s.key ? '' : 'disabled'}>Test the key</button><span class="msg" id="aimsg" role="status"></span></div>
      </form>
    </div>
      <div class="card">
        <div class="card-head"><h2>Who can sign in</h2></div>
        <div class="card-body" style="display:flex;flex-direction:column;gap:10px">
          ${s.users.map((u) => `<div class="row"><div class="grow"><b>${esc(u.name || u.email)}</b> ${u.is_admin ? '<span class="pill red">Admin</span>' : ''}<div class="muted">${esc(u.email)} · ${u.has_password ? (u.last_login_at ? 'last sign-in ' + esc(u.last_login_at.slice(0, 16)) : 'password set') : 'no password yet'}</div></div></div>`).join('')}
          ${admin ? `<form id="adduser" class="row" style="margin-top:6px"><label class="sr" for="nu">Email</label><input id="nu" name="email" type="email" placeholder="name@gershonconsulting.com" style="flex:1;min-width:200px"><label class="row" style="gap:6px;font-size:13px"><input type="checkbox" name="is_admin"> Admin</label><button class="btn" type="submit">Add person</button></form><span class="msg" id="umsg" role="status"></span>` : ''}
        </div>
      </div>
  </div>
      <div class="card">
        <div class="card-head"><div><h2>Reports each client needs</h2><div class="muted" style="margin-top:4px">Ticked = a report is expected every month</div></div></div>
        <div class="table-wrap"><table><thead><tr><th>Client</th>${s.platforms.map((p) => `<th class="c">${esc(p.label)}</th>`).join('')}</tr></thead>
        <tbody>${s.clients.map((c) => `<tr><td><span class="no">#${c.no}</span> ${esc(c.name)}</td>${s.platforms.map((p) => `<td class="c"><input type="checkbox" aria-label="${esc(c.name)} ${esc(p.label)}" data-no="${c.no}" data-p="${p.key}" ${c.platforms.includes(p.key) ? 'checked' : ''} ${admin ? '' : 'disabled'}></td>`).join('')}</tr>`).join('')}</tbody></table></div>
        <div class="card-body row"><button class="btn primary" id="saveplat" ${admin ? '' : 'disabled'}>Save</button><span class="msg" id="platmsg" role="status"></span></div>
      </div>`;
  const f = document.getElementById('ai'), aimsg = document.getElementById('aimsg');
  const say = (el, t, ok) => { el.textContent = t; el.className = 'msg ' + (ok ? 'ok' : 'err'); };
  f.provider.addEventListener('change', () => {
    const p = s.providers[f.provider.value];
    document.getElementById('models').innerHTML = p.models.map((m) => `<option value="${esc(m)}">`).join('');
    f.model.value = p.models[0];
  });
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      await api('/api/settings', { method: 'PUT', body: JSON.stringify({ provider: f.provider.value, model: f.model.value, prompt: f.prompt.value, key: f.key.value, sendMode: f.sendMode.value }) });
      say(aimsg, 'Saved.', true); setTimeout(renderSettings, 700);
    } catch (err) { say(aimsg, err.message); }
  });
  document.getElementById('test').addEventListener('click', async () => {
    say(aimsg, 'Testing…', true);
    const r = await api('/api/settings/test', { method: 'POST' });
    say(aimsg, r.ok ? `Key works (${s.model} replied).` : r.error, r.ok);
  });
  document.getElementById('saveplat').addEventListener('click', async () => {
    const platforms = {};
    s.clients.forEach((c) => { platforms[c.no] = [...view.querySelectorAll(`input[data-no="${c.no}"]:checked`)].map((i) => i.dataset.p); });
    try { await api('/api/settings', { method: 'PUT', body: JSON.stringify({ platforms }) }); say(document.getElementById('platmsg'), 'Saved.', true); lastDash = null; }
    catch (err) { say(document.getElementById('platmsg'), err.message); }
  });
  const au = document.getElementById('adduser');
  if (au) au.addEventListener('submit', async (e) => {
    e.preventDefault();
    try { const r = await api('/api/users', { method: 'POST', body: JSON.stringify({ email: au.email.value, is_admin: au.is_admin.checked }) }); say(document.getElementById('umsg'), r.message, true); setTimeout(renderSettings, 1200); }
    catch (err) { say(document.getElementById('umsg'), err.message); }
  });
}

// ---------- Boot ----------
(async () => {
  try { me = (await api('/api/auth/me')).user; } catch { return; }
  document.getElementById('who').textContent = me.name || me.email;
  document.getElementById('avatar').textContent = (me.name || me.email).split(/[\s@.]+/).map((x) => x[0]).slice(0, 2).join('').toUpperCase();
  fetch('/api/health').then((r) => r.json()).then((h) => { document.getElementById('version').textContent = `Report by Gershon.AI · v${h.version}`; }).catch(() => {});
  document.getElementById('logout').addEventListener('click', async () => { await fetch('/api/auth/logout', { method: 'POST' }); location.href = '/login.html'; });
  route();
})();
