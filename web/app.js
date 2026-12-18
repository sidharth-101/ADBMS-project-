const $ = s => document.querySelector(s);
const fmt = n => '₹' + Number(n || 0).toLocaleString('en-IN');
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
async function api(path, body) {
  const o = body ? { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body) } : {};
  const r = await fetch('/api' + path, o); const j = await r.json();
  if (j.error) throw new Error(j.error); return j;
}
function toast(msg, ok = true) { const d = document.createElement('div'); d.className = ok ? 'o' : 'e'; d.textContent = msg; $('#toast').append(d); setTimeout(() => d.remove(), 4200); }
async function act(fn, after) { try { const r = await fn(); toast(r.message || 'Done', r.ok !== false); if (after) after(); } catch (e) { toast(e.message, false); } }
const BADGE = { Paid:'ok', Resolved:'ok', Active:'ok', Pending:'w', 'In Progress':'w', Medium:'w', Overdue:'x', Open:'x', High:'x', Vacated:'i', Low:'i', Boys:'i', Girls:'x' };
const cell = v => v == null ? '<span style="color:var(--mu)">NULL</span>' : BADGE[v] ? `<span class="b ${BADGE[v]}">${esc(v)}</span>` : esc(v);
function table(rows, cols, extra) {
  if (!rows.length) return '<div class="empty">0 rows returned</div>';
  cols = cols || Object.keys(rows[0]);
  return `<div class="tw"><table><tr>${cols.map(c => `<th>${esc(c)}</th>`).join('')}${extra ? '<th></th>' : ''}</tr>${rows.map(r => `<tr>${cols.map(c => `<td>${cell(r[c])}</td>`).join('')}${extra ? `<td>${extra(r)}</td>` : ''}</tr>`).join('')}</table></div>`;
}
function count(el, to, money) { const t0 = performance.now(); (function f(t) { const k = Math.min(1, (t - t0) / 900), v = Math.round(to * (1 - Math.pow(1 - k, 3))); el.textContent = money ? fmt(v) : v.toLocaleString('en-IN'); if (k < 1) requestAnimationFrame(f); })(t0); }
let charts = [];
function chart(id, cfg) { Chart.defaults.color = '#97a0bd'; Chart.defaults.borderColor = 'rgba(255,255,255,.07)'; charts.push(new Chart($(id), cfg)); }
const PAL = ['#7c5cff', '#22d3ee', '#34d399', '#fbbf24', '#fb7185', '#60a5fa', '#f472b6', '#a3e635'];

const pages = {};
const NAV = [['dashboard','📊','Dashboard'],['students','🎓','Students'],['allocation','🛏️','Room Allocation'],['rooms','🏢','Room Map'],['fees','💳','Fees'],['complaints','🛠️','Complaints'],['visitors','🚪','Visitors & Wardens'],['lab','🧪','SQL Lab'],['txn','🔄','Transactions'],['design','📐','DB Design & Phases']];

pages.dashboard = async v => {
  const d = await api('/dashboard'), k = d.kpi, occ = Math.round(100 * k.residents / k.beds);
  const items = [['🎓', k.students, 'Total students'], ['🛏️', k.residents, 'Current residents'], ['📈', occ, 'Occupancy %'], ['💰', k.collected, 'Fees collected', 1], ['⏳', k.pending, 'Fees pending', 1], ['🛠️', k.open_complaints, 'Open complaints']];
  v.innerHTML = `<div class="kpis">${items.map(i => `<div class="card kpi"><div class="ic">${i[0]}</div><div class="v" data-n="${i[1]}" data-m="${i[3] || ''}">0</div><div class="l">${i[2]}</div></div>`).join('')}</div>
  <div class="grid2"><div class="card"><h3>Occupancy by hostel</h3><canvas id="c1"></canvas></div><div class="card"><h3>Monthly fee collection</h3><canvas id="c2"></canvas></div></div>
  <div class="grid2"><div class="card"><h3>Complaints by category</h3><canvas id="c3"></canvas></div><div class="card"><h3>Students by department</h3><canvas id="c4"></canvas></div></div>
  <div class="card"><h3>Hostel summary <small style="color:var(--mu)">(from view v_hostel_summary)</small></h3>${table(d.hostels)}</div><br>
  <div class="card"><h3>Live audit trail <small style="color:var(--mu)">(written by triggers)</small></h3>${table(d.recent, ['action', 'details', 'logged_at'])}</div>`;
  v.querySelectorAll('.v').forEach(e => count(e, +e.dataset.n, e.dataset.m));
  chart('#c1', { type: 'bar', data: { labels: d.hostels.map(h => h.hostel), datasets: [{ label: 'Occupied', data: d.hostels.map(h => +h.occupied), backgroundColor: '#7c5cff', borderRadius: 8 }, { label: 'Vacant', data: d.hostels.map(h => +h.vacant), backgroundColor: '#22d3ee', borderRadius: 8 }] }, options: { scales: { x: { stacked: true }, y: { stacked: true } } } });
  chart('#c2', { type: 'line', data: { labels: d.feesByMonth.map(f => f.fee_month), datasets: [{ label: 'Paid', data: d.feesByMonth.map(f => +f.paid), borderColor: '#34d399', backgroundColor: 'rgba(52,211,153,.15)', fill: true, tension: .4 }, { label: 'Pending', data: d.feesByMonth.map(f => +f.pending), borderColor: '#fb7185', backgroundColor: 'rgba(251,113,133,.12)', fill: true, tension: .4 }] } });
  chart('#c3', { type: 'doughnut', data: { labels: d.complaints.map(c => c.category), datasets: [{ data: d.complaints.map(c => +c.n), backgroundColor: PAL, borderWidth: 0 }] }, options: { cutout: '62%' } });
  chart('#c4', { type: 'bar', data: { labels: d.departments.map(c => c.department), datasets: [{ data: d.departments.map(c => +c.n), backgroundColor: PAL, borderRadius: 8 }] }, options: { plugins: { legend: { display: false } } } });
};

pages.students = async v => {
  v.innerHTML = `<div class="tools"><input id="q" placeholder="🔍 Search name, reg no, department, city…" style="flex:1;min-width:240px"><button class="btn g" id="tg">＋ Add student</button></div>
  <div class="card" id="fm" style="display:none;margin-bottom:16px"><h3>New student</h3><div class="form">
  <input id="f_reg_no" placeholder="Reg no (e.g. R250301)"><input id="f_full_name" placeholder="Full name"><select id="f_gender"><option value="M">Male</option><option value="F">Female</option></select>
  <input id="f_email" placeholder="Email"><input id="f_phone" placeholder="Phone (10 digits)"><input id="f_department" placeholder="Department"><input id="f_year_of_study" type="number" min="1" max="5" placeholder="Year (1-5)">
  <input id="f_guardian_name" placeholder="Guardian name"><input id="f_guardian_phone" placeholder="Guardian phone"><input id="f_city" placeholder="City"></div><button class="btn" id="sv">Save student</button></div><div id="tb"></div>`;
  const load = async () => { const r = await api('/students?q=' + encodeURIComponent($('#q').value)); $('#tb').innerHTML = `<div style="color:var(--mu);margin-bottom:8px;font-size:13px">${r.length} students</div>` + table(r, ['student_id', 'reg_no', 'full_name', 'gender', 'department', 'year_of_study', 'city', 'phone', 'hostel', 'room_no'], x => `<button class="btn s d" data-id="${x.student_id}">Delete</button>`);
    $('#tb').querySelectorAll('button[data-id]').forEach(b => b.onclick = () => confirm('Delete this student and all related records?') && act(() => api('/students/delete', { id: b.dataset.id }), load)); };
  let t; $('#q').oninput = () => { clearTimeout(t); t = setTimeout(load, 250); };
  $('#tg').onclick = () => $('#fm').style.display = $('#fm').style.display === 'none' ? 'block' : 'none';
  $('#sv').onclick = () => { const b = {}; ['reg_no','full_name','gender','email','phone','department','year_of_study','guardian_name','guardian_phone','city'].forEach(k => b[k] = $('#f_' + k).value); act(() => api('/students', b), load); };
  load();
};

pages.allocation = async v => {
  const [un, rooms, res] = await Promise.all([api('/unallocated'), api('/rooms'), api('/residents')]);
  const vac = rooms.filter(r => r.vacant > 0);
  v.innerHTML = `<div class="card" style="margin-bottom:18px"><h3>Allocate a room <small style="color:var(--mu)">(calls stored procedure sp_allocate_room inside a transaction; trigger validates capacity &amp; gender)</small></h3>
  <div class="form"><select id="as">${un.map(s => `<option value="${s.student_id}" data-g="${s.gender}">${esc(s.reg_no)} · ${esc(s.full_name)} (${s.gender})</option>`).join('')}</select><select id="ar"></select><button class="btn" id="ab">Allocate</button></div>
  <small style="color:var(--mu)">${un.length} students waiting · ${vac.length} rooms with free beds</small></div>
  <div class="card"><h3>Current residents (view v_student_room)</h3><div class="tools"><input id="rq" placeholder="Filter residents…"></div><div id="rt"></div></div>`;
  const fill = () => { const g = $('#as').selectedOptions[0]?.dataset.g; $('#ar').innerHTML = vac.filter(r => (r.hostel_type === 'Boys') === (g === 'M')).map(r => `<option value="${r.room_id}">${esc(r.hostel)} · Room ${r.room_no} · ${r.type_name} (${r.vacant} free)</option>`).join(''); };
  $('#as').onchange = fill; fill();
  $('#ab').onclick = () => act(() => api('/allocate', { student_id: $('#as').value, room_id: $('#ar').value }), () => pages.allocation(v));
  const show = () => { const f = $('#rq').value.toLowerCase(); const rows = res.filter(r => Object.values(r).join(' ').toLowerCase().includes(f)).slice(0, 150);
    $('#rt').innerHTML = table(rows, ['reg_no', 'full_name', 'department', 'hostel', 'room_no', 'check_in'], r => `<button class="btn s d" data-id="${r.student_id}">Vacate</button>`);
    $('#rt').querySelectorAll('button').forEach(b => b.onclick = () => act(() => api('/vacate', { student_id: b.dataset.id }), () => pages.allocation(v))); };
  $('#rq').oninput = show; show();
};

pages.rooms = async v => {
  const rooms = await api('/rooms'), hs = [...new Map(rooms.map(r => [r.hostel_id, r.hostel]))];
  let cur = hs[0][0];
  const draw = () => { v.innerHTML = `<div class="hostels">${hs.map(h => `<div class="tab ${h[0] === cur ? 'on' : ''}" data-h="${h[0]}">${esc(h[1])}</div>`).join('')}</div>
  <div style="margin-bottom:14px;color:var(--mu);font-size:13px">🟢 vacant &nbsp; 🟡 partly filled &nbsp; 🔴 full — each dot is one bed</div>
  <div class="rooms">${rooms.filter(r => r.hostel_id == cur).map(r => `<div class="room ${r.occupied == 0 ? 'e' : r.vacant == 0 ? 'f' : 'p'}" title="${r.type_name} · ${fmt(r.monthly_rent)}/month"><b>${r.room_no}</b><span>${r.type_name}</span><div class="dots">${Array.from({ length: r.beds }, (_, i) => `<i class="${i < r.occupied ? 'f' : ''}"></i>`).join('')}</div></div>`).join('')}</div>`;
    v.querySelectorAll('.tab').forEach(t => t.onclick = () => { cur = t.dataset.h; draw(); }); };
  draw();
};

pages.fees = async v => {
  v.innerHTML = `<div class="tools"><select id="fs"><option value="">All statuses</option><option>Paid</option><option>Pending</option><option>Overdue</option></select>
  <button class="btn g" id="go">⚙️ Mark overdue (sp_mark_overdue)</button><input id="fmn" type="month" value="2026-12"><button class="btn" id="gf">Generate monthly fees (sp_generate_fees)</button></div><div id="ft"></div>`;
  const load = async () => { const r = await api('/fees?status=' + $('#fs').value); $('#ft').innerHTML = table(r, ['fee_id', 'reg_no', 'full_name', 'fee_month', 'amount', 'status', 'paid_on', 'pay_mode'], x => x.status === 'Paid' ? '' : `<button class="btn s" data-id="${x.fee_id}">Collect</button>`);
    $('#ft').querySelectorAll('button').forEach(b => b.onclick = () => act(() => api('/pay', { fee_id: b.dataset.id, mode: 'UPI' }), load)); };
  $('#fs').onchange = load; $('#go').onclick = () => act(() => api('/mark-overdue', {}), load); $('#gf').onclick = () => act(() => api('/generate-fees', { month: $('#fmn').value }), load); load();
};

pages.complaints = async v => {
  const [list, res] = await Promise.all([api('/complaints'), api('/residents')]);
  v.innerHTML = `<div class="card" style="margin-bottom:16px"><h3>Register complaint</h3><div class="form"><select id="cs">${res.map(s => `<option value="${s.student_id}">${esc(s.reg_no)} · ${esc(s.full_name)}</option>`).join('')}</select>
  <select id="cc">${['Plumbing', 'Electrical', 'Internet', 'Cleanliness', 'Furniture', 'Mess', 'Other'].map(c => `<option>${c}</option>`).join('')}</select><select id="cp"><option>Low</option><option selected>Medium</option><option>High</option></select>
  <input id="cd" placeholder="Describe the issue"><button class="btn" id="cb">Submit</button></div></div>
  ${table(list, ['complaint_id', 'full_name', 'hostel', 'room_no', 'category', 'description', 'priority', 'status', 'raised_on'], r => r.status === 'Resolved' ? '' : `<button class="btn s g" data-s="${r.status === 'Open' ? 'In Progress' : 'Resolved'}" data-id="${r.complaint_id}">${r.status === 'Open' ? 'Start' : 'Resolve'}</button>`)}`;
  $('#cb').onclick = () => act(() => api('/complaints', { student_id: $('#cs').value, category: $('#cc').value, priority: $('#cp').value, description: $('#cd').value }), () => pages.complaints(v));
  v.querySelectorAll('button[data-id]').forEach(b => b.onclick = () => act(() => api('/complaint-status', { id: b.dataset.id, status: b.dataset.s }), () => pages.complaints(v)));
};

pages.visitors = async v => {
  const [vis, res, wd] = await Promise.all([api('/visitors'), api('/residents'), api('/wardens')]);
  v.innerHTML = `<div class="card" style="margin-bottom:16px"><h3>Wardens</h3>${table(wd)}</div><div class="card" style="margin-bottom:16px"><h3>Check-in visitor</h3><div class="form">
  <select id="vs">${res.map(s => `<option value="${s.student_id}">${esc(s.reg_no)} · ${esc(s.full_name)}</option>`).join('')}</select><input id="vn" placeholder="Visitor name"><select id="vr"><option>Father</option><option>Mother</option><option>Brother</option><option>Sister</option><option>Friend</option><option>Other</option></select><button class="btn" id="vb">Check in</button></div></div>
  <div class="card"><h3>Visitor log</h3>${table(vis, ['student', 'reg_no', 'visitor_name', 'relation', 'visit_date', 'in_time', 'out_time'])}</div>`;
  $('#vb').onclick = () => act(() => api('/visitors', { student_id: $('#vs').value, visitor_name: $('#vn').value, relation: $('#vr').value }), () => pages.visitors(v));
};

pages.lab = async v => {
  const qs = await api('/lab'); let cur = 0;
  v.innerHTML = `<div class="lab"><div class="card ql"><h3>Phase 2-4 query library (${qs.length})</h3>${qs.map((x, i) => `<div class="qi" data-i="${i}"><span class="b i">${x.phase}</span> ${esc(x.title)}</div>`).join('')}</div>
  <div class="card"><h3>SQL editor <small style="color:var(--mu)">(read-only: SELECT / EXPLAIN / SHOW / DESCRIBE)</small></h3><textarea id="sq" spellcheck="false"></textarea><button class="btn" id="rn">▶ Run query</button> <span id="ms" style="color:var(--mu);font-size:13px;margin-left:10px"></span><br><br><div id="rs"></div></div></div>`;
  const pick = i => { cur = i; v.querySelectorAll('.qi').forEach((e, j) => e.classList.toggle('on', i === j)); $('#sq').value = qs[i].sql; run(); };
  const run = async () => { try { const r = await api('/lab/run', { sql: $('#sq').value }); $('#ms').textContent = `${r.rows.length} rows · ${r.ms.toFixed(1)} ms`; $('#rs').innerHTML = table(r.rows); } catch (e) { $('#ms').textContent = ''; $('#rs').innerHTML = `<pre style="color:var(--bad)">${esc(e.message)}</pre>`; } };
  v.querySelectorAll('.qi').forEach(e => e.onclick = () => pick(+e.dataset.i)); $('#rn').onclick = run; pick(0);
};

pages.txn = async v => {
  v.innerHTML = `<div class="card"><h3>Phase 4 · Transaction handling demo</h3><p style="color:var(--mu);font-size:14px;margin-bottom:14px">Runs a real JDBC transaction on MySQL: <b>COMMIT</b>, <b>SAVEPOINT</b>, <b>ROLLBACK TO SAVEPOINT</b>, then a failing multi-step transaction that proves <b>atomicity</b> (trigger-enforced integrity).</p><button class="btn" id="tr">▶ Run demo</button><br><br><div class="log" id="lg"></div></div>`;
  $('#tr').onclick = () => act(async () => { const r = await api('/transaction-demo', {}); $('#lg').innerHTML = r.log.map(l => `<div class="${/^ERROR/.test(l) ? 'er' : /^(COMMIT|VERIFY|ROLLBACK)/.test(l) ? 'cm' : ''}">${esc(l)}</div>`).join(''); return { message: 'Transaction demo finished' }; });
};

pages.design = async v => {
  const sc = await api('/schema'), by = {}; sc.columns.forEach(c => (by[c.t] = by[c.t] || []).push(c));
  const phases = [['Phase 1 · Data modelling', 'CLO1', ['9 entities extracted from hostel dataset', 'ER diagram with 1:N / 1:1 relationships', 'Relational schema with PK/FK', 'Normalised to 3NF']], ['Phase 2 · Creation & preparation', 'CLO2', ['DDL: tables, CHECK, UNIQUE, ENUM, indexes', 'DML: 4 hostels, 120 rooms, 300 students, 1400+ fees', 'NULL handling & basic queries', 'Aggregates, GROUP BY, HAVING']], ['Phase 3 · Querying & analytics', 'CLO2, CLO3', ['Joins, subqueries, window RANK', '4 views, 2 functions, 5 procedures', 'EXPLAIN & indexes', 'See the SQL Lab page']], ['Phase 4 · Integrity & transactions', 'CLO3', ['COMMIT / ROLLBACK / SAVEPOINT demo', 'Atomic allocation procedure', 'Triggers enforce capacity & gender rules', 'Validation queries (0-row checks)']]];
  v.innerHTML = `<div class="phases">${phases.map(p => `<div class="card"><h4>${p[0]} <span class="b i">${p[1]}</span></h4><ul>${p[3 - 1].map(x => `<li>${x}</li>`).join('')}</ul></div>`).join('')}</div>
  <div class="card" style="margin-bottom:18px"><h3>ER diagram</h3><div class="er"><pre class="mermaid" style="background:#fff;border:0;color:#000">erDiagram
  HOSTEL ||--o{ ROOM : has
  HOSTEL ||--|| WARDEN : managed_by
  ROOM_TYPE ||--o{ ROOM : classifies
  ROOM ||--o{ ALLOCATION : hosts
  STUDENT ||--o{ ALLOCATION : gets
  STUDENT ||--o{ FEE : pays
  STUDENT ||--o{ COMPLAINT : raises
  STUDENT ||--o{ VISITOR : receives</pre></div></div>
  <div class="card" style="margin-bottom:18px"><h3>Normalisation (up to 3NF)</h3><ul style="color:var(--mu);font-size:14px;line-height:1.9;margin-left:18px"><li><b style="color:var(--tx)">1NF</b> – all columns atomic; every table has a primary key; no repeating groups (a student's fees are rows, not columns).</li><li><b style="color:var(--tx)">2NF</b> – no partial dependency: rent depends on room type, so it lives in <code>room_type</code>, not <code>room</code>.</li><li><b style="color:var(--tx)">3NF</b> – no transitive dependency: hostel type/address are in <code>hostel</code>; a student's current hostel is derived through <code>allocation → room → hostel</code>; occupancy is computed, never stored.</li></ul></div>
  <div class="card" style="margin-bottom:18px"><h3>Database objects</h3><div class="tools">${sc.routines.map(r => `<span class="b ${r.ty === 'FUNCTION' ? 'i' : 'ok'}">${r.ty.toLowerCase()} · ${r.name}</span>`).join('')}${sc.triggers.map(t => `<span class="b w">trigger · ${t.name} (${t.tm} ${t.ev} on ${t.tbl})</span>`).join('')}</div></div>
  <div class="tbls">${sc.tables.map(t => `<div class="card"><h4>${t.ty === 'VIEW' ? '👁️' : '🗄️'} ${t.t}</h4>${(by[t.t] || []).map(c => `<div><b>${c.k === 'PRI' ? '🔑 ' : c.k === 'MUL' ? '🔗 ' : ''}${c.col}</b><span>${c.ty}</span></div>`).join('')}</div>`).join('')}</div>`;
  mermaid.initialize({ startOnLoad: false, theme: 'default' }); mermaid.run({ nodes: v.querySelectorAll('.mermaid') });
};

async function go(p) {
  charts.forEach(c => c.destroy()); charts = [];
  document.querySelectorAll('#nav a').forEach(a => a.classList.toggle('on', a.dataset.p === p));
  $('#title').textContent = NAV.find(n => n[0] === p)[2]; $('#side').classList.remove('open'); location.hash = p;
  $('#view').innerHTML = '<div class="empty">Loading…</div>';
  try { await pages[p]($('#view')); } catch (e) { $('#view').innerHTML = `<div class="card"><h3>⚠️ Could not reach the backend</h3><pre style="color:var(--bad)">${esc(e.message)}</pre><p style="color:var(--mu)">Make sure the Java server is running (<code>mvn compile exec:java</code>) and MySQL credentials in config.properties are correct.</p></div>`; }
}
$('#nav').innerHTML = NAV.map(n => `<a data-p="${n[0]}"><span>${n[1]}</span>${n[2]}</a>`).join('');
$('#nav').onclick = e => { const a = e.target.closest('a'); if (a) go(a.dataset.p); };
$('#menu').onclick = () => $('#side').classList.toggle('open');
setInterval(() => $('#clock').textContent = new Date().toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }), 1000);
go(NAV.some(n => n[0] === location.hash.slice(1)) ? location.hash.slice(1) : 'dashboard');
