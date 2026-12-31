{
// =====================================================================
// Tri-Stakeholder assignment · browser app (no framework, no build step)
// Every value from the server is escaped with esc() before it joins HTML.
// =====================================================================

const S = {
  config: null, me: null, students: [], detail: null, feed: [],
  filter: 'all', search: '', sort: { key: 'name', dir: 1 },
  navOpen: false, bellOpen: false, openTp: new Set()
};
const app = document.getElementById('app');
const overlay = document.getElementById('overlay');
let animate = true; // play entry animations on navigation, not after every save

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ROLE = { student: 'Student', faculty: 'Faculty mentor', owner: 'Business owner', admin: 'Program admin' };
const CODE = { student: 'STU', faculty: 'FAC', owner: 'OWN', admin: 'ADM' };
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

// ---------------------------------------------------------------- icons
const I = (d, extra = '') => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" ${extra}>${d}</svg>`;
const ICON = {
  people: I('<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>'),
  project: I('<rect x="3" y="3" width="18" height="18" rx="1"/><path d="M3 9h18M9 21V9"/>'),
  book: I('<path d="M2 4h7a3 3 0 0 1 3 3v14a2 2 0 0 0-2-2H2zM22 4h-7a3 3 0 0 0-3 3v14a2 2 0 0 1 2-2h8z"/>'),
  menu: I('<path d="M3 6h18M3 12h18M3 18h18"/>'),
  search: I('<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>'),
  bell: I('<path d="M18 8a6 6 0 1 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0"/>'),
  warn: I('<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 17h.01"/>'),
  lock: I('<rect x="3" y="11" width="18" height="11" rx="1"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>'),
  unlock: I('<rect x="3" y="11" width="18" height="11" rx="1"/><path d="M7 11V7a5 5 0 0 1 9.9-1"/>'),
  send: I('<path d="m22 2-7 20-4-9-9-4z"/><path d="M22 2 11 13"/>'),
  check: I('<path d="M20 6 9 17l-5-5"/>', 'stroke-width="3"'),
  x: I('<path d="M18 6 6 18M6 6l12 12"/>'),
  info: I('<circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/>'),
  download: I('<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/>'),
  print: I('<path d="M6 9V2h12v7M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/>'),
  arrow: I('<path d="M5 12h14M13 5l7 7-7 7"/>'),
  eye: I('<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>'),
  link: I('<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>'),
  upload: I('<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12"/>'),
  file: I('<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/>'),
  trash: I('<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/>'),
  save: I('<path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><path d="M17 21v-8H7v8M7 3v5h8"/>'),
  shield: '<svg viewBox="0 0 44 44"><rect width="44" height="44" rx="4" fill="#0f8a4a"/><path d="M22 10l10 4.5v7c0 6.5-4.4 11-10 13-5.6-2-10-6.5-10-13v-7z" fill="none" stroke="#fff" stroke-width="2.2" stroke-linejoin="round"/><path d="M17.5 22l3.2 3.2 5.8-6.4" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>'
};
const LOGO = '<svg class="logo" viewBox="0 0 38 38"><rect width="38" height="38" rx="4" fill="#ffc21a"/><path d="M19 9l10 17H9z" fill="none" stroke="#14171c" stroke-width="2.6" stroke-linejoin="round"/><circle cx="19" cy="9" r="3" fill="#14171c"/><circle cx="9" cy="26" r="3" fill="#14171c"/><circle cx="29" cy="26" r="3" fill="#14171c"/></svg>';

// ---------------------------------------------------------------- helpers
async function api(method, url, body) {
  const res = await fetch(url, {
    method, credentials: 'same-origin',
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `Request failed (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return data;
}

function toast(msg, kind = 'ok', ms) {
  const life = ms || (kind === 'err' ? 5000 : 2600);
  const el = document.createElement('div');
  el.className = `toast ${kind}`;
  el.innerHTML = `${kind === 'err' ? ICON.warn : kind === 'info' ? ICON.info : ICON.check}<span></span><button class="x" aria-label="Dismiss">×</button><i class="life" style="animation-duration:${life}ms"></i>`;
  el.querySelector('span').textContent = msg;
  const close = () => { el.classList.add('out'); setTimeout(() => el.remove(), 250); };
  el.querySelector('.x').onclick = close;
  document.getElementById('toasts').appendChild(el);
  setTimeout(close, life);
}

const initials = (name) => String(name || '').replace(/^(Dr\.|Prof\.)\s*/, '').split(/\s+/).map(w => w[0] || '').slice(0, 2).join('').toUpperCase();
const avatar = (name, role, cls = '') => `<span class="av ${role} ${cls}" aria-hidden="true">${esc(initials(name))}</span>`;
const fmtDate = (iso) => iso ? new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : '';
const fmtTime = (iso) => iso ? new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '';
function ago(iso) {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return 'now';
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  if (s < 86400 * 14) return `${Math.floor(s / 86400)}d ago`;
  return fmtDate(iso);
}
const milestone = (key) => S.config.milestones.find(m => m.key === key);
const comp = (id) => S.config.competencies.find(c => c.id === id);
const anim = (i = 0) => animate ? ` rise" style="--i:${i}` : '';
const rc = () => animate ? ' rise' : ''; // for elements that set their own style attribute

// ---------------------------------------------------------------- dialogs
function confirmDialog({ title, body, ok = 'Confirm', tone = 'primary', label = 'Please confirm' }) {
  return new Promise(resolve => {
    overlay.innerHTML = `<div class="scrim" data-close="1"><div class="dialog" role="dialog" aria-modal="true" aria-labelledby="dlgT">
      <div class="dh"><span class="label">${esc(label)}</span><h3 id="dlgT">${esc(title)}</h3></div>
      <div class="db"><p style="margin-top:8px">${esc(body)}</p></div>
      <div class="df"><button class="btn" data-r="0">Cancel</button><button class="btn ${tone}" data-r="1">${esc(ok)}</button></div>
    </div></div>`;
    const done = (v) => { overlay.innerHTML = ''; document.removeEventListener('keydown', key); resolve(v); };
    const key = (e) => { if (e.key === 'Escape') done(false); };
    document.addEventListener('keydown', key);
    overlay.querySelector('[data-r="1"]').focus();
    overlay.onclick = (e) => {
      const b = e.target.closest('[data-r]');
      if (b) return done(b.dataset.r === '1');
      if (e.target.dataset.close) done(false);
    };
  });
}

// Command palette (Ctrl+K)
function paletteItems() {
  const items = [];
  const home = homeHash();
  items.push({ icon: ICON.project, title: S.me.role === 'admin' ? 'Admin Console' : S.me.role === 'faculty' ? 'Cohort dashboard' : 'My project', sub: 'Page', run: () => go(home) });
  if (S.me.role === 'admin') {
    [['overview', 'Overview & Analytics'], ['cohorts', 'Cohorts & Calendar'], ['users', 'Users & Invites'], ['import', 'Pairings & CSV Import'], ['audit', 'Audit Log']]
      .forEach(([k, l]) => items.push({ icon: SI.admin, title: l, sub: 'Admin Console', run: () => go(`#/admin/${k}`) }));
    items.push({ icon: ICON.people, title: 'All Projects', sub: 'Page', run: () => go('#/students') });
  }
  for (const s of S.students) {
    items.push({ icon: `<span class="av student" style="width:28px;height:28px;font-size:11px">${esc(initials(s.name))}</span>`, title: s.name, sub: `${s.roll_no || ''} · ${s.business_name || ''} · ${s.domain || ''}`, run: () => go(`#/s/${s.id}/overview`) });
  }
  if (S.detail) {
    const id = S.detail.student.id;
    const tabs = S.me.role === 'student'
      ? [['overview', 'Dashboard'], ['work', 'My steps'], ['files', 'My files'], ['todo', 'Feedback'], ['chat', 'Messages'], ['marks', 'Marks'], ['report', 'Project report']]
      : [['overview', 'Overview'], ['todo', 'Feedback'], ['evidence', 'Evidence'], ['chat', 'Messages'], ['marks', 'Marks'], ['report', 'Project report']];
    tabs.forEach(([t, l]) => items.push({ icon: ICON.arrow, title: `${l} · ${S.detail.student.name}`, sub: 'Section', run: () => go(`#/s/${id}/${t}`) }));
  }
  if (S.me.role === 'faculty' || S.me.role === 'admin') items.push({ icon: ICON.download, title: 'Export cohort as CSV', sub: 'Action', run: exportCsv });
  items.push({ icon: ICON.lock, title: 'Change password', sub: 'Account', run: () => window.openPasswordModal?.(false) });
  items.push({ icon: JI.spark, title: 'Take the tour', sub: 'Help', run: () => startTour(true) });
  items.push({ icon: ICON.people, title: 'Switch account', sub: 'Action', run: () => logout({ note: { tone: 'info', text: 'Choose the account to switch to.' } }) });
  items.push({ icon: SI.out, title: 'Sign out', sub: 'Action', run: () => logout({ note: { tone: 'ok', text: 'You have signed out.' } }) });
  return items;
}

function openPalette() {
  if (!S.me) return;
  let sel = 0, list = paletteItems(), shown = list;
  overlay.innerHTML = `<div class="scrim" data-close="1"><div class="dialog palette" role="dialog" aria-modal="true" aria-label="Search">
    <div class="pin">${ICON.search}<input id="palQ" type="text" placeholder="Jump to a student, section or action…" autocomplete="off"></div>
    <ul id="palL"></ul>
    <div class="foot"><span>↑↓ move</span><span>↵ open</span><span>esc close</span></div>
  </div></div>`;
  const q = document.getElementById('palQ'), ul = document.getElementById('palL');
  const draw = () => {
    ul.innerHTML = shown.length ? shown.map((it, i) => `<li><button data-i="${i}" class="${i === sel ? 'on' : ''}"><span class="ico">${it.icon}</span><span><b>${esc(it.title)}</b><br><span class="sub">${esc(it.sub)}</span></span><span class="sub">↵</span></button></li>`).join('')
      : '<li class="empty" style="padding:24px">Nothing matches.</li>';
    ul.querySelector('.on')?.scrollIntoView({ block: 'nearest' });
  };
  const close = () => { overlay.innerHTML = ''; document.removeEventListener('keydown', key); };
  const run = (i) => { const it = shown[i]; close(); it?.run(); };
  const key = (e) => {
    if (e.key === 'Escape') close();
    else if (e.key === 'ArrowDown') { sel = Math.min(sel + 1, shown.length - 1); draw(); e.preventDefault(); }
    else if (e.key === 'ArrowUp') { sel = Math.max(sel - 1, 0); draw(); e.preventDefault(); }
    else if (e.key === 'Enter') { run(sel); e.preventDefault(); }
  };
  q.oninput = () => { const t = q.value.toLowerCase(); shown = list.filter(it => (it.title + ' ' + it.sub).toLowerCase().includes(t)); sel = 0; draw(); };
  ul.onclick = (e) => { const b = e.target.closest('button[data-i]'); if (b) run(Number(b.dataset.i)); };
  overlay.onclick = (e) => { if (e.target.dataset.close) close(); };
  document.addEventListener('keydown', key);
  draw();
  q.focus();
}

// Sidebar collapse (Classic and Portal), remembered between visits.
S.sideMin = localStorage.getItem('sideMin') === '1';
const SIDECOL = () => `<button type="button" class="sidecol" data-act="side-min" aria-pressed="${S.sideMin}" aria-label="${S.sideMin ? 'Expand menu' : 'Collapse menu'}" title="${S.sideMin ? 'Expand menu' : 'Collapse menu'}">${I('<path d="m11 17-5-5 5-5M18 17l-5-5 5-5"/>')}</button>`;

// ---------------------------------------------------------------- routing
function route() {
  const parts = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  return { page: parts[0] || '', id: parts[1] ? Number(parts[1]) : null, tab: parts[2] || 'overview' };
}
const go = (hash) => { if (location.hash === hash) { animate = true; render(); } else location.hash = hash; };
function homeHash() {
  if (S.me.role === 'admin') return '#/admin/overview';
  if (S.me.role !== 'faculty' && S.students.length === 1) return `#/s/${S.students[0].id}/overview`;
  return '#/students';
}

async function loadNotifs() {
  if (!S.me) { S.notifs = { items: [], unread: 0 }; return; }
  try { S.notifs = await api('GET', '/api/notifications'); } catch { S.notifs = { items: [], unread: 0 }; }
}

async function consumeMagicFromHash() {
  const magicMatch = location.hash.match(/^#\/?magic=([a-f0-9]+)$/i);
  if (!magicMatch) return false;
  try {
    await api('POST', '/api/auth/magic-link/consume', { token: magicMatch[1] });
    history.replaceState(null, '', location.pathname);
    toast('Signed in with your one-time link');
    return true;
  } catch (e) {
    history.replaceState(null, '', location.pathname);
    S.signNote = { tone: 'bad', text: e.message };
    return false;
  }
}

async function boot() {
  try { S.config = await api('GET', '/api/config'); }
  catch {
    app.innerHTML = `<p class="boot">Server not responding. In a terminal, run <b>npm run dev</b> inside the tristake-app folder, then reload.</p>`;
    hideSplash();
    return;
  }
  window.registerPwa?.(S.config.dev);
  if (S.config.dev) devReload();
  await consumeMagicFromHash();
  try {
    S.me = (await api('GET', '/api/me')).user;
  } catch {
    S.me = null;
  }
  if (S.me && !S.me.must_change_password) {
    try { await Promise.all([loadStudents(), loadNotifs()]); } catch { /* handled on render */ }
  } else {
    S.students = []; S.notifs = { items: [], unread: 0 };
  }
  await render();
  hideSplash();
}

function devReload() {
  let broken = false;
  const es = new EventSource('/api/dev/events');
  es.onmessage = (e) => {
    if (e.data === 'reload' || (e.data === 'hello' && broken)) location.reload();
  };
  es.onerror = () => { broken = true; };
}

async function loadStudents() { S.students = (await api('GET', '/api/students')).students; }

async function render() {
  document.body.classList.toggle('still', !animate);
  if (!S.me) { await renderLogin(); return after(); }
  if (S.me.must_change_password) {
    app.innerHTML = `<div class="lite jn" style="min-height:100vh;display:grid;place-items:center;padding:24px"><p class="boot">Please set your new password to continue…</p></div>`;
    return after();
  }
  const r = route();
  if (!r.page) return go(homeHash());
  if (r.page === 'admin') {
    if (S.me.role !== 'admin') return go(homeHash());
    S.detail = null;
    const tab = location.hash.replace(/^#\/?admin\/?/, '').split('/')[0] || 'overview';
    if (window.FS) window.FS.adminError = null;
    try { await window.loadAdminTab?.(tab); } catch (e) { if (window.FS) window.FS.adminError = e.message; toast(e.message, 'err'); }
    const ui = {
      logoW: JLOGO_W,
      sideCol: SIDECOL(),
      navBtns: NAVBTNS('jhist jhist-s'),
      bell: BELL('jx jbell-s'),
      userIcon: SI.user,
      initials,
      icons: {
        overview: JI.home, cohorts: JI.cal, users: ICON.people, import: ICON.upload,
        audit: ICON.file, projects: ICON.project, shield: SI.admin,
        warn: ICON.warn, check: ICON.check, arrow: ICON.arrow, bell: ICON.bell
      }
    };
    app.innerHTML = window.renderAdminPortal ? window.renderAdminPortal(tab, { me: S.me, config: S.config, ui }) : '<p class="boot">Admin module failed to load. Please refresh.</p>';
    return after();
  }
  if (r.page === 's' && r.id) {
    if (!S.detail || S.detail.student.id !== r.id) {
      try { S.detail = await api('GET', `/api/students/${r.id}`); }
      catch (e) { toast(e.message, 'err'); return go(homeHash()); }
    }
    if (r.tab === 'report' && window.renderProjectReport) {
      app.innerHTML = `<div class="lite jn">${window.renderProjectReport(S.detail, S.config)}</div>`;
      return after();
    }
    if (useLite()) renderLite(r); else renderShell(renderStudent(r.tab), r);
  } else if (r.page === 'guide' && useLite()) {
    return go(homeHash());
  } else if (r.page === 'guide') {
    renderShell(renderGuide(), r);
  } else if (r.page === 'students') {
    if (useLite()) renderLite(r);
    else {
      if (animate) { try { S.feed = (await api('GET', '/api/activity')).items; } catch { S.feed = []; } }
      renderShell(renderList(), r);
    }
  } else return go(homeHash());
  after();
}

// Post-render: count-ups, rings, gauges, tab ink, slider fills.
function after() {
  window.__meId = S.me?.id || null;
  window.__sid = S.detail?.student?.id || null;
  window.__config = S.config;
  window.__refreshProject = async () => {
    if (!S.detail?.student?.id) return;
    S.detail = await api('GET', `/api/students/${S.detail.student.id}`);
    await Promise.all([loadStudents(), loadNotifs()]);
    animate = false;
    await render();
  };
  window.__refreshPage = async () => {
    await Promise.all([loadStudents(), loadNotifs()]);
    animate = false;
    await render();
  };
  window.__reloadConfigAndRender = async () => {
    S.config = await api('GET', '/api/config');
    if (S.detail?.student?.id) S.detail = await api('GET', `/api/students/${S.detail.student.id}`);
    await Promise.all([loadStudents(), loadNotifs()]);
    animate = false;
    await render();
  };
  window.__clearMustChange = async () => {
    if (S.me) S.me.must_change_password = false;
    await Promise.all([loadStudents(), loadNotifs()]);
    animate = true;
    go(homeHash());
  };
  document.body.classList.toggle('lite-on', useLite() || !S.me);
  document.body.classList.toggle('side-min', S.sideMin);
  document.querySelectorAll('.side nav a, .jside nav a').forEach(a => { if (!a.title) a.title = a.querySelector('span')?.textContent.trim() || ''; });
  histSync();
  polishStudent();
  window.applyDrafts?.();
  if (S.me?.must_change_password && !document.getElementById('fsPwForm')) {
    setTimeout(() => window.openPasswordModal?.(true), 200);
  }
  const run = animate;
  animate = false;
  document.querySelectorAll('[data-count]').forEach(el => {
    const target = Number(el.dataset.count), dec = Number(el.dataset.dec || 0);
    if (!run || !target) { el.textContent = target.toFixed(dec); return; }
    const t0 = performance.now(), dur = 900;
    const step = (t) => {
      const p = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - p, 3);
      el.textContent = (target * e).toFixed(dec);
      if (p < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
  document.querySelectorAll('[data-dash]').forEach(el => {
    const set = () => { el.style.strokeDashoffset = el.dataset.dash; };
    if (run) requestAnimationFrame(() => requestAnimationFrame(set)); else { el.style.transition = 'none'; set(); }
  });
  moveInk();
  document.querySelectorAll('.slider input[type=range], input.lslide').forEach(fillSlider);
  if (run) { reveal(); document.body.classList.add('enter'); clearTimeout(after.t); after.t = setTimeout(() => document.body.classList.remove('enter'), 1400); }
  if (S.me && !tourOn && !localStorage.getItem(TOUR_KEY())) setTimeout(() => startTour(), REDUCED.matches ? 300 : 900);
  if (S.kitOpen) { S.kitOpen = null; setTimeout(() => document.querySelector('.lkit[open]')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 350); }
}

// Cards below the fold rise in as they scroll into view.
const REDUCED = matchMedia('(prefers-reduced-motion: reduce)');
let revealObs;
function reveal() {
  if (REDUCED.matches || !('IntersectionObserver' in window)) return;
  revealObs?.disconnect();
  revealObs = new IntersectionObserver((list) => list.forEach(en => {
    if (!en.isIntersecting) return;
    en.target.classList.add('in');
    revealObs.unobserve(en.target);
    en.target.addEventListener('transitionend', () => en.target.classList.remove('rv', 'in'), { once: true });
  }), { rootMargin: '0px 0px -40px 0px' });
  const fold = window.innerHeight;
  let i = 0, lastTop = -1;
  document.querySelectorAll('#app .lcard, #app .jstat, #app .jcard, #app .jstu, #app .panel, #app .kpis, #app .jcol, #app section.jsec').forEach(el => {
    if (el.closest('.rv') || el.closest('.jdrawer')) return;
    const top = el.getBoundingClientRect().top;
    if (top < fold - 20) return;
    if (Math.abs(top - lastTop) > 4) i = 0;
    lastTop = top;
    el.style.setProperty('--rd', `${Math.min(i++, 4) * 70}ms`);
    el.classList.add('rv');
    revealObs.observe(el);
  });
}

// A short celebration when someone finishes a step.
function celebrate(title, sub, full = !REDUCED.matches) {
  const burst = document.createElement('div');
  burst.className = 'burst';
  const cx = window.innerWidth / 2, cy = window.innerHeight * .3;
  const colours = ['#f47a10', '#ffd202', '#1565c0', '#0a2457', '#22a565', '#ff9a3c'];
  burst.innerHTML = Array.from({ length: 46 }, (_, k) => {
    const a = Math.random() * Math.PI * 2, d = 120 + Math.random() * 260;
    return `<i style="left:${cx}px;top:${cy}px;background:${colours[k % colours.length]};--x:${Math.cos(a) * d}px;--y:${Math.sin(a) * d + 160}px;--r:${Math.random() * 720 - 360}deg;animation-delay:${Math.random() * 120}ms"></i>`;
  }).join('');
  const cheer = document.createElement('div');
  cheer.className = 'cheer';
  cheer.setAttribute('aria-hidden', 'true');
  cheer.innerHTML = `<span>${ICON.check}</span><b>${esc(title)}</b><small>${esc(sub)}</small>`;
  if (!full) { burst.innerHTML = ''; cheer.classList.add('still'); }
  document.body.append(burst, cheer);
  setTimeout(() => cheer.classList.add('out'), 1700);
  setTimeout(() => { burst.remove(); cheer.remove(); }, 2200);
}
function moveInk() {
  const tabs = document.querySelector('.tabs'), on = tabs?.querySelector('a.on'), ink = tabs?.querySelector('.ink');
  if (!on || !ink) return;
  ink.style.left = on.offsetLeft + 'px';
  ink.style.width = on.offsetWidth + 'px';
}
window.addEventListener('resize', moveInk);
function fillSlider(el) { el.style.setProperty('--p', `${(el.value - el.min) / (el.max - el.min) * 100}%`); }

window.addEventListener('hashchange', async () => {
  if (/^#\/?magic=[a-f0-9]+$/i.test(location.hash)) {
    const ok = await consumeMagicFromHash();
    if (ok) {
      try { S.me = (await api('GET', '/api/me')).user; } catch { S.me = null; }
      S.detail = null;
      if (S.me && !S.me.must_change_password) {
        try { await Promise.all([loadStudents(), loadNotifs()]); } catch { /* ignore */ }
      } else {
        S.students = []; S.notifs = { items: [], unread: 0 };
      }
      animate = true;
      return render().then(() => { if (S.me && !S.me.must_change_password) go(homeHash()); window.scrollTo({ top: 0 }); });
    }
    return render();
  }
  S.navOpen = false; S.bellOpen = false; animate = true;
  if (overlay.querySelector('.bell-pop, .acct-pop')) overlay.innerHTML = '';
  histMove();
  const r = route();
  if (r.page !== 's') S.detail = null;
  render().then(() => window.scrollTo({ top: 0 }));
});

// ---------------------------------------------------------------- sign in
// One page in JAIN colours: pick who you are, find your name, sign in.
const SIGN = {
  student: { label: 'Student', icon: 'student', does: 'Run a project in your family business and upload proof of what changed.', find: 'Search by name or roll number' },
  faculty: { label: 'Faculty mentor', icon: 'faculty', does: 'Approve projects, check the evidence and award all 100 marks.', find: 'Search by name' },
  owner: { label: 'Family member', icon: 'owner', does: 'Approve masked data access, watch the trial and validate learning outcomes.', find: 'Search by name or business' },
  admin: { label: 'Admin / HOD', icon: 'admin', does: 'Manage cohorts, users, pairings, CSV imports and institutional analytics.', find: 'Search admin accounts' }
};
const SI = {
  student: I('<path d="M22 10 12 5 2 10l10 5 10-5z"/><path d="M6 12v5c3 2 9 2 12 0v-5"/>'),
  faculty: I('<rect x="3" y="4" width="18" height="12" rx="1"/><path d="M8 20h8M12 16v4M7 9h6M7 12h4"/>'),
  owner: I('<path d="M3 21V9l9-6 9 6v12"/><path d="M9 21v-7h6v7"/>'),
  admin: I('<path d="M12 2l8 4v6c0 5-3.4 9.7-8 11-4.6-1.3-8-6-8-11V6z"/>'),
  out: I('<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>'),
  swap: I('<path d="M16 3h5v5M4 20 21 3M21 16v5h-5M15 15l6 6M4 4l5 5"/>'),
  in: I('<path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4M10 17l5-5-5-5M15 12H3"/>'),
  user: I('<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>')
};
S.signRole = S.signRole || 'student';
S.signQ = '';
S.signPick = null;
S.signNote = null;
S.authTab = S.authTab || 'password'; // 'password' | 'magic' | 'demo'

async function renderLogin() {
  const demoOn = !!S.config?.demoMode;
  if (!demoOn && S.authTab === 'demo') S.authTab = 'password';
  if (demoOn && S.authTab === 'demo' && !S.signUsers) {
    try { S.signUsers = (await api('GET', '/api/demo-users')).users; } catch { S.signUsers = []; }
  }
  const role = S.signRole;
  const note = S.signNote;
  S.signNote = null;
  const tab = S.authTab;
  app.innerHTML = `
  <div class="lite signin">
    <section class="si-hero">
      <img class="si-logo" src="/brand/jain-logo-white.png" alt="JAIN (Deemed-to-be University)" width="190" height="47">
      <div class="si-copy">
        <span class="si-eyebrow">BBA · Family Business Project</span>
        <h1>Learn business inside a real family business.</h1>
        <p>One project, three stakeholders. Each person signs in to see only their own part.</p>
      </div>
      <ol class="si-roles">
        ${Object.entries(SIGN).filter(([k]) => k !== 'admin').map(([k, v]) => `<li>${SI[v.icon]}<span><b>${v.label}</b><small>${v.does}</small></span></li>`).join('')}
      </ol>
      <p class="si-foot">${S.config.totalWeeks}-week semester project · 100 marks</p>
    </section>
    <section class="si-main">
      <div class="si-card">
        <h2>Sign in</h2>
        <p class="si-sub">Use your institutional account, a one-time family link${demoOn ? ', or pick a demo account' : ''}.</p>
        ${note ? `<div class="si-note ${note.tone}" role="status">${note.tone === 'ok' ? ICON.check : ICON.info}<span>${esc(note.text)}</span></div>` : ''}
        <div class="fs-tabs" role="tablist">
          <button type="button" data-authtab="password" class="${tab === 'password' ? 'on' : ''}">Email & Password</button>
          <button type="button" data-authtab="magic" class="${tab === 'magic' ? 'on' : ''}">One-time Link</button>
          ${demoOn ? `<button type="button" data-authtab="demo" class="${tab === 'demo' ? 'on' : ''}">Demo Picker</button>` : ''}
        </div>
        ${tab === 'password' ? `
          <form id="pwLoginForm" autocomplete="on">
            <div class="fs-field"><label for="loginEmail">Email address</label><input id="loginEmail" type="email" required placeholder="you@students.example.edu" autocomplete="username"></div>
            <div class="fs-field"><label for="loginPass">Password</label><input id="loginPass" type="password" required placeholder="Enter your password" autocomplete="current-password"></div>
            <button class="lb primary si-go" type="submit">${SI.in}<span>Sign in</span></button>
            ${demoOn ? `<p class="si-demo">${ICON.info}<span>Demo password for all sample accounts is <b>demo1234</b> (e.g. <code>hod.bba@faculty.example.edu</code> or <code>ananya.reddy@students.example.edu</code>).</span></p>` : ''}
          </form>
        ` : tab === 'magic' ? `
          <form id="magicReqForm" autocomplete="on">
            <p class="lsub" style="margin-bottom:10px">Ideal for parents and family business owners: enter your email to receive a single-use sign-in link valid for 30 minutes.</p>
            <div class="fs-field"><label for="magicEmail">Email address</label><input id="magicEmail" type="email" required placeholder="name@family.example.com"></div>
            <button class="lb primary si-go" type="submit">${SI.in}<span>Send one-time link</span></button>
            <div id="magicResult"></div>
          </form>
        ` : `
          <form id="signForm" autocomplete="off">
            <fieldset class="si-step">
              <legend><span>1</span>I am a</legend>
              <div class="si-seg" role="radiogroup">
                ${Object.entries(SIGN).map(([k, v]) => `<label class="${k === role ? 'on' : ''}"><input type="radio" name="signRole" value="${k}" ${k === role ? 'checked' : ''}>${SI[v.icon]}<span>${v.label}</span></label>`).join('')}
              </div>
            </fieldset>
            <fieldset class="si-step">
              <legend><span>2</span>Find your name</legend>
              <label class="si-search">${ICON.search}<span class="sr">${esc(SIGN[role].find)}</span><input id="signQ" type="search" placeholder="${esc(SIGN[role].find)}" value="${esc(S.signQ)}"></label>
              <div class="si-list" id="signList" role="listbox" aria-label="Accounts"></div>
            </fieldset>
            <button class="lb primary si-go" id="signGo" type="submit" disabled>${SI.user}<span>Choose your name above</span></button>
            <p class="si-demo">${ICON.info}<span>Demo mode is enabled on this server. Set <code>DEMO_MODE=false</code> in production.</span></p>
          </form>
        `}
      </div>
    </section>
  </div>`;
  if (tab === 'demo') drawSignList();
}

function signMatches() {
  const q = S.signQ.trim().toLowerCase();
  return (S.signUsers || []).filter(u => u.role === S.signRole && (!q || (u.name + ' ' + (u.title || '')).toLowerCase().includes(q)));
}
function drawSignList() {
  const list = document.getElementById('signList'), go = document.getElementById('signGo');
  if (!list) return;
  const shown = signMatches();
  if (S.signPick && !shown.some(u => u.id === S.signPick)) S.signPick = null;
  list.innerHTML = shown.length ? shown.map(u => `
    <button type="button" role="option" class="si-acct ${u.id === S.signPick ? 'on' : ''}" aria-selected="${u.id === S.signPick}" data-pick="${u.id}">
      ${avatar(u.name, u.role)}<span><b>${esc(u.name)}</b><small>${esc(u.title || ROLE[u.role])}</small></span><i>${ICON.check}</i>
    </button>`).join('')
    : `<p class="si-empty">No ${esc(SIGN[S.signRole].label.toLowerCase())} matches “${esc(S.signQ)}”.</p>`;
  const u = (S.signUsers || []).find(x => x.id === S.signPick);
  go.disabled = !u;
  go.innerHTML = u ? `${SI.in}<span>Sign in as ${esc(u.name)}</span>` : `${SI.user}<span>Choose your name above</span>`;
}
app.addEventListener('input', (e) => {
  if (e.target.id === 'signQ') { S.signQ = e.target.value; drawSignList(); }
});
app.addEventListener('change', (e) => {
  if (e.target.name === 'signRole') {
    S.signRole = e.target.value; S.signQ = ''; S.signPick = null;
    animate = false; renderLogin().then(() => document.querySelector('input[name=signRole]:checked')?.focus());
  }
});
app.addEventListener('click', (e) => {
  const at = e.target.closest('[data-authtab]');
  if (at) { S.authTab = at.dataset.authtab; animate = false; renderLogin(); return; }
  const b = e.target.closest('[data-pick]');
  if (!b) return;
  S.signPick = Number(b.dataset.pick);
  drawSignList();
  if (e.detail === 2) document.getElementById('signGo')?.click(); // double-click signs in
});
app.addEventListener('keydown', (e) => {
  if (e.target.id !== 'signQ' || e.key !== 'Enter') return;
  e.preventDefault();
  const m = signMatches();
  if (m.length === 1) { S.signPick = m[0].id; drawSignList(); document.getElementById('signGo').click(); }
  else if (m.length) { S.signPick = m[0].id; drawSignList(); }
});
app.addEventListener('submit', async (e) => {
  if (e.target.id === 'pwLoginForm') {
    e.preventDefault();
    const btn = e.target.querySelector('button[type=submit]');
    btn.disabled = true;
    try {
      await api('POST', '/api/auth/login', {
        email: document.getElementById('loginEmail').value,
        password: document.getElementById('loginPass').value
      });
      S.me = (await api('GET', '/api/me')).user;
      S.detail = null; S.filter = 'all'; S.search = '';
      if (!S.me.must_change_password) {
        await Promise.all([loadStudents(), loadNotifs()]);
      } else {
        S.students = []; S.notifs = { items: [], unread: 0 };
      }
      toast(`Signed in as ${S.me.name} · ${ROLE[S.me.role]}`, 'info');
      animate = true;
      history.replaceState(null, '', location.pathname);
      if (S.me.must_change_password) await render();
      else go(homeHash());
    } catch (err) { btn.disabled = false; toast(err.message, 'err'); }
    return;
  }
  if (e.target.id === 'magicReqForm') {
    e.preventDefault();
    const box = document.getElementById('magicResult');
    try {
      const res = await api('POST', '/api/auth/magic-link/request', { email: document.getElementById('magicEmail').value });
      box.innerHTML = `<div class="si-note ok" style="margin-top:12px"><span>${esc(res.message)}</span></div>`
        + (res.devLink ? `<div class="fs-linkbox"><a href="${esc(res.devLink)}">${esc(res.devLink)}</a></div>` : '');
    } catch (err) { toast(err.message, 'err'); }
    return;
  }
  if (e.target.id !== 'signForm') return;
  e.preventDefault();
  if (S.signPick) login(S.signPick, document.getElementById('signGo'));
});

// ---------------------------------------------------------------- account menu
// Every design's name button opens the same menu: who you are, switch, sign out.
function openAccount(btn) {
  const me = S.me;
  if (!me) return;
  btn.setAttribute('aria-expanded', 'true');
  const r = btn.getBoundingClientRect();
  const w = Math.min(300, window.innerWidth - 16);
  const left = Math.max(8, Math.min(r.right - w, window.innerWidth - w - 8));
  const below = r.bottom + 8 + 280 < window.innerHeight;
  const pos = below ? `top:${r.bottom + 8}px` : `bottom:${window.innerHeight - r.top + 8}px`;
  const mine = me.role === 'student' ? S.students[0] : null;
  const sub = me.role === 'student' ? (mine ? `${mine.roll_no} · ${mine.business_name}` : 'Student')
    : me.role === 'faculty' ? `${S.students.length} student${S.students.length === 1 ? '' : 's'}`
    : S.students.map(s => s.business_name).join(', ');
  overlay.innerHTML = `<div class="acct-scrim" data-close="1"></div>
    <div class="acct-pop lite" role="menu" aria-label="Your account" style="left:${left}px;width:${w}px;${pos}">
      <div class="acct-me">${avatar(me.name, me.role, 'lg')}<span><b>${esc(me.name)}</b><small>${esc(SIGN[me.role].label)}</small><small>${esc(sub)}</small></span></div>
      ${me.role === 'admin' ? `<button role="menuitem" data-acct="admin">${SI.admin}<span>Admin Console</span></button>` : ''}
      <button role="menuitem" data-acct="pw">${ICON.lock}<span>Change password</span></button>
      ${S.detail?.student?.id ? `<button role="menuitem" data-acct="exportjson">${ICON.download}<span>Download project JSON</span></button>` : ''}
      <button role="menuitem" data-acct="tour">${JI.spark}<span>Take the tour</span></button>
      <button role="menuitem" data-acct="switch">${SI.swap}<span>Switch account</span></button>
      <button role="menuitem" class="danger" data-acct="out">${SI.out}<span>Sign out</span></button>
    </div>`;
  const close = () => { overlay.innerHTML = ''; document.removeEventListener('keydown', key); btn.removeAttribute('aria-expanded'); btn.focus(); };
  const key = (e) => {
    if (e.key === 'Escape') close();
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      const items = [...overlay.querySelectorAll('[role=menuitem]')], i = items.indexOf(document.activeElement);
      items[(i + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length]?.focus(); e.preventDefault();
    }
  };
  document.addEventListener('keydown', key);
  overlay.querySelector('[role=menuitem]').focus();
  overlay.onclick = async (e) => {
    if (e.target.dataset.close) return close();
    const a = e.target.closest('[data-acct]')?.dataset.acct;
    if (!a) return;
    overlay.innerHTML = ''; document.removeEventListener('keydown', key); btn.removeAttribute('aria-expanded');
    if (a === 'admin') return go('#/admin/overview');
    if (a === 'pw') return window.openPasswordModal?.(false);
    if (a === 'exportjson') return window.downloadProjectJson?.(S.detail.student.id);
    if (a === 'tour') return startTour(true);
    if (a === 'switch') return logout({ note: { tone: 'info', text: 'Signed out of ' + me.name + '. Choose the account to switch to.' } });
    const ok = await confirmDialog({ label: 'Sign out', title: `Sign out, ${firstNameOf(me.name)}?`, body: 'Your work is saved. You can sign in again any time.', ok: 'Sign out', tone: 'primary' });
    if (ok) logout({ note: { tone: 'ok', text: `You have signed out. See you soon, ${firstNameOf(me.name)}.` } });
  };
}
const firstNameOf = (n) => String(n || '').replace(/^(Dr\.|Prof\.)\s*/, '').split(/\s+/)[0];

// ---------------------------------------------------------------- shell
function renderShell(body, r) {
  const me = S.me;
  const week = S.config.currentWeek, total = S.config.totalWeeks;
  const actions = S.students.flatMap(s => s.myActions.map(k => ({ s, k })));
  const tpWeeks = new Set(S.config.milestones.map(m => m.week));
  let nav = '';
  if (me.role === 'faculty' || S.students.length > 1) {
    nav += `<a href="#/students" class="${r.page === 'students' || r.page === 's' ? 'on' : ''}">${ICON.people}<span>${me.role === 'faculty' ? 'Cohort' : 'Family projects'}</span>${actions.length ? `<span class="count">${actions.length}</span>` : ''}</a>`;
  } else if (S.students[0]) {
    const s = S.students[0];
    nav += `<a href="#/s/${s.id}/overview" class="${r.page === 's' ? 'on' : ''}">${ICON.project}<span>${me.role === 'student' ? 'My project' : esc(s.name.split(' ')[0]) + "'s project"}</span>${s.myActions.length ? `<span class="count">${s.myActions.length}</span>` : ''}</a>`;
  }
  nav += `<a href="#/guide" class="${r.page === 'guide' ? 'on' : ''}">${ICON.book}<span>Framework guide</span></a>`;
  nav += `<a href="#" data-act="palette">${ICON.search}<span>Quick search</span><span class="kbd">Ctrl K</span></a>`;

  const crumb = r.page === 's' && S.detail ? `<span>${me.role === 'faculty' ? 'Cohort' : 'Project'}</span><span>/</span><b>${esc(S.detail.student.name)}</b><span>/</span><span>${esc(r.tab)}</span>`
    : r.page === 'guide' ? '<b>Framework guide</b>' : `<b>${me.role === 'faculty' ? 'Cohort overview' : 'Projects'}</b>`;
  const nextTp = [...tpWeeks].sort((a, b) => a - b).find(w => w >= week);
  const meter = `<div class="wtrack" role="progressbar" aria-label="Semester progress" aria-valuemin="1" aria-valuemax="${total}" aria-valuenow="${week}" title="Week ${week} of ${total}${nextTp ? ` · next touchpoint week ${nextTp}` : ''}">
      ${[...tpWeeks].map(w => `<b style="left:${(w - 0.5) / total * 100}%" class="${w <= week ? 'past' : ''}"></b>`).join('')}
      <i style="width:${(week - 0.5) / total * 100}%"></i></div>
    ${nextTp ? `<span class="wnext">Next TP · W${nextTp}</span>` : ''}`;
  const weekCtl = me.role === 'faculty'
    ? `<label class="sr" for="weekSel">Semester week (demo control)</label><select id="weekSel" title="Prototype control: move the semester week to show deadlines changing">${Array.from({ length: total }, (_, i) => `<option value="${i + 1}" ${i + 1 === week ? 'selected' : ''}>WK ${String(i + 1).padStart(2, '0')}</option>`).join('')}</select>`
    : `<span class="wk">WK ${String(week).padStart(2, '0')}/${total}</span>`;

  const bell = `<div class="rel">
    <button class="iconbtn" data-act="bell" aria-label="Things waiting on you" aria-expanded="${S.bellOpen}">${ICON.bell}${actions.length ? `<span class="badge">${actions.length}</span>` : ''}</button>
    ${S.bellOpen ? `<div class="menu-pop"><div class="mh"><span class="label">Waiting on you</span><span class="tag">${actions.length}</span></div>
      ${actions.length ? `<div class="queue">${actions.map(({ s, k }) => qItem(s, k)).join('')}</div>` : `<div class="empty">${ICON.check}<span>Nothing waiting. You're up to date.</span></div>`}
    </div>` : ''}
  </div>`;

  app.innerHTML = `
  <div class="shell ${S.navOpen ? 'nav-open' : ''}">
    <aside class="side" aria-label="Main">
      <div class="brand jbrand">${JLOGO_W}<small>Family Business Project</small>${SIDECOL()}</div><div class="side-hist">${NAVBTNS('jhist jhist-c')}${BELL('jx jbell-s')}</div>
      <span class="navlabel label">Workspace</span>
      <nav>${nav}</nav>
      <div class="sys">
        <div class="row"><span>DATABASE</span><span class="ok">● SQLITE</span></div>
        <div class="row"><span>ROLE</span><span>${CODE[me.role]}</span></div>
        <div class="row"><span>SCOPE</span><span>${S.students.length} PROJECT${S.students.length === 1 ? '' : 'S'}</span></div>
      </div>
      <div class="who">
        <div class="row">${avatar(me.name, me.role)}<div><strong>${esc(me.name)}</strong><span>${esc(ROLE[me.role])}</span></div></div>
        <button class="btn sm" data-act="acct" aria-haspopup="menu">Account</button>
      </div>
    </aside>
    <div class="main">
      <header class="top">
        <button class="iconbtn menu" data-act="toggle-nav" aria-label="Open menu">${ICON.menu}</button>
        <div class="crumb">${crumb}</div>
        <span class="spacer"></span>
        <div class="weekmeter">${meter}${weekCtl}</div>
        <button class="searchbtn" data-act="palette">${ICON.search}<span>Search</span><kbd>Ctrl K</kbd></button>
        ${bell}
      </header>
      <main class="content">${body}</main>
    </div>
  </div>`;
}

function qItem(s, k) {
  const over = s.overdue.includes(k);
  return `<a class="qitem ${over ? 'over' : ''}" href="#/s/${s.id}/${k === 'f_grade' || k === 'o_verify' ? 'grade' : 'overview'}">
    <span class="stripe"></span>
    <span><strong>${esc(milestone(k).title)}</strong><span>${esc(s.name)} · Week ${milestone(k).week}</span></span>
    <span class="tag ${over ? 'bad' : 'ok'}">${over ? 'Overdue' : 'Due'}</span>
  </a>`;
}

// ---------------------------------------------------------------- cohort list
function statusTags(s) {
  const tags = [];
  if (s.myActions.length) tags.push(`<span class="tag ok dot">You · ${s.myActions.length}</span>`);
  if (s.overdue.length) tags.push(`<span class="tag bad">${s.overdue.length} overdue</span>`);
  if (s.flag) tags.push('<span class="tag warn">Marks differ</span>');
  if (s.grade_state === 'locked') tags.push('<span class="tag dark">Locked</span>');
  if (s.grade_state === 'released') tags.push('<span class="tag good">Released</span>');
  if (!tags.length) tags.push('<span class="tag">On track</span>');
  return `<div class="tags">${tags.join('')}</div>`;
}

function filteredStudents() {
  const q = S.search.trim().toLowerCase();
  const list = S.students.filter(s => {
    if (S.filter === 'waiting' && !s.myActions.length) return false;
    if (S.filter === 'overdue' && !s.overdue.length) return false;
    if (S.filter === 'flagged' && !s.flag) return false;
    if (S.filter === 'graded' && s.grade_state === 'open') return false;
    if (q && ![s.name, s.roll_no, s.business_name, s.domain, s.project_title].join(' ').toLowerCase().includes(q)) return false;
    return true;
  });
  const { key, dir } = S.sort;
  const val = (s) => key === 'total' ? (s.anyScored ? s.total : -1) : key === 'tp' ? s.milestonesDone : key === 'pf' ? s.checklistPct : key === 'tier' ? (s.tier || 0) : String(s[key] || '').toLowerCase();
  return list.sort((a, b) => (val(a) > val(b) ? 1 : val(a) < val(b) ? -1 : 0) * dir);
}

function tableBody(isFac) {
  const list = filteredStudents();
  if (!list.length) return `<tr><td colspan="7"><div class="empty">${ICON.search}<span>No students match this filter.</span><button class="btn sm" data-act="clear-filter">Clear filters</button></div></td></tr>`;
  return list.map(s => {
    const score = !s.anyScored || s.total === null ? '<span class="muted small">—</span>'
      : s.gradeComplete ? `<span class="score">${s.total}</span><div class="sub">${esc(s.band?.label || '')}</div>`
      : `<span class="num small">${s.facultyScore ?? 0}+${s.ownerScore ?? 0}</span><div class="sub">partial</div>`;
    return `<tr data-act="open" data-sid="${s.id}" tabindex="0">
      <td data-l="Student"><div class="name">${esc(s.name)}</div><div class="sub">${esc(s.roll_no)}</div></td>
      <td data-l="Business"><div>${esc(s.business_name)}</div><div class="sub">${esc((s.domain || 'NO DOMAIN').toUpperCase())}</div></td>
      <td data-l="Tier"><span class="num">${s.tier ? 'T' + s.tier : '—'}</span></td>
      <td data-l="Touchpoints"><div class="meter"><span class="track"><i style="width:${Math.round(s.milestonesDone / s.milestonesTotal * 100)}%"></i></span>${s.milestonesDone}/${s.milestonesTotal}</div></td>
      <td data-l="Portfolio"><div class="meter pf"><span class="track"><i style="width:${s.checklistPct}%"></i></span>${s.checklistPct}%</div></td>
      ${isFac ? `<td data-l="Score">${score}</td>` : ''}
      <td data-l="Status">${statusTags(s)}</td>
    </tr>`;
  }).join('');
}

function renderList() {
  const isFac = S.me.role === 'faculty';
  const all = S.students, n = all.length || 1;
  const c = {
    waiting: all.filter(s => s.myActions.length).length,
    overdue: all.filter(s => s.overdue.length).length,
    flagged: all.filter(s => s.flag).length,
    graded: all.filter(s => s.grade_state !== 'open').length
  };
  const segs = [['all', 'All', all.length], ['waiting', 'Waiting on you', c.waiting], ['overdue', 'Overdue', c.overdue]]
    .concat(isFac ? [['flagged', 'Marks differ', c.flagged], ['graded', 'Graded', c.graded]] : []);
  const th = (key, label) => `<th class="sortable ${S.sort.key === key ? 'sorted' : ''}" data-act="sort" data-k="${key}">${label} <span class="arr">${S.sort.key === key && S.sort.dir < 0 ? '▲' : '▼'}</span></th>`;
  const kpi = (f, label, val, sub, color, i) => `<button class="kpi ${S.filter === f ? 'on' : ''}${rc()}" style="--k:${color}${animate ? `;--i:${i}` : ''}" data-act="filter" data-f="${f}">
      <span class="label">${label}</span><b data-count="${val}">${val}</b><span class="sub">${sub}</span>
      <span class="bar"><i class="fillbar" style="width:${Math.round(val / n * 100)}%"></i></span></button>`;
  const actions = all.flatMap(s => s.myActions.map(k => ({ s, k }))).sort((a, b) => b.s.overdue.includes(b.k) - a.s.overdue.includes(a.k));

  // touchpoint pipeline: how many students have done each touchpoint
  const pipe = S.config.milestones.map((m, i) => {
    const done = all.filter(s => s.ms[m.key] === 'done').length;
    const over = all.filter(s => s.ms[m.key] === 'overdue').length;
    return `<div class="row"><span class="wk">WK ${String(m.week).padStart(2, '0')}</span>
      <div><div class="name"><i style="background:var(--${m.role})"></i>${esc(m.title)}</div>
      <div class="track"><span class="d fillbar" style="width:${done / n * 100}%;--i:${i}"></span><span class="o fillbar" style="width:${over / n * 100}%;--i:${i}"></span></div></div>
      <span class="val">${done}/${all.length}</span></div>`;
  }).join('');

  const feed = S.feed.map(a => `<div class="it"><time>${esc(ago(a.at))}</time><div><b class="who-${esc(a.role || '')}">${esc(a.name || 'System')}</b> ${esc(a.text.charAt(0).toLowerCase() + a.text.slice(1))} · <a href="#/s/${a.student_id}/overview">${esc(a.student_name)}</a></div></div>`).join('');

  return `
  <section class="pagehead${anim(0)}">
    <div>
      <span class="label">${isFac ? `Cohort · ${esc(all[0]?.batch?.split(' · ')[0] || 'BBA')} · Semester week ${S.config.currentWeek}` : 'Business owner'}</span>
      <h1>${isFac ? 'Cohort overview' : 'Your family projects'}</h1>
      <p>${isFac ? `${all.length} students assigned to you. Click a figure to filter the register; click a row to open the project dossier.` : 'Projects you sponsor as the business owner.'}</p>
    </div>
    <div class="actions">
      ${isFac ? `<button class="btn" data-act="export">${ICON.download}Export CSV</button>` : ''}
      <a class="btn" href="#/guide">${ICON.book}Framework guide</a>
    </div>
  </section>
  ${isFac ? `<section class="kpis">
    ${kpi('all', 'Students', all.length, 'Assigned to you', 'var(--ink)', 1)}
    ${kpi('waiting', 'Waiting on you', c.waiting, 'Approvals, audits or marks', 'var(--faculty)', 2)}
    ${kpi('overdue', 'Overdue', c.overdue, 'Students behind schedule', 'var(--bad)', 3)}
    ${kpi('flagged', 'Marks differ', c.flagged, 'Owner vs faculty gap > 20%', 'var(--warn)', 4)}
  </section>` : ''}
  <div class="grid2">
    <section class="panel${anim(3)}">
      <div class="phead"><div><span class="label">Register</span><h2>Students</h2></div><span class="tag">${filteredStudents().length} shown</span></div>
      <div class="toolbar">
        <label class="search"><span class="sr">Search students</span>${ICON.search}<input type="search" id="search" placeholder="Name, roll no, business…" value="${esc(S.search)}"></label>
        <div class="seg" role="group" aria-label="Filter">${segs.map(([k, l, v]) => `<button data-act="filter" data-f="${k}" class="${S.filter === k ? 'on' : ''}">${esc(l)} · ${v}</button>`).join('')}</div>
      </div>
      <div class="table-wrap"><table class="stack"><thead><tr>${th('name', 'Student')}${th('business_name', 'Business')}${th('tier', 'Tier')}${th('tp', 'Touchpoints')}${th('pf', 'Portfolio')}${isFac ? th('total', 'Score') : ''}<th>Status</th></tr></thead>
        <tbody id="tbody">${tableBody(isFac)}</tbody></table></div>
    </section>
    <div class="col">
      <section class="panel${anim(4)}">
        <div class="phead"><div><span class="label">Action queue</span><h3>Waiting on you</h3></div><span class="tag ${actions.length ? 'ok' : 'good'}">${actions.length}</span></div>
        ${actions.length ? `<div class="queue">${actions.map(({ s, k }) => qItem(s, k)).join('')}</div>` : '<p class="muted small">Nothing is waiting on you.</p>'}
      </section>
      ${isFac ? `<section class="panel${anim(5)}">
        <div class="phead"><div><span class="label">Pipeline</span><h3>Touchpoint completion</h3></div><div class="legend"><span><i style="background:var(--ink-2)"></i>Done</span><span><i style="background:var(--bad)"></i>Overdue</span></div></div>
        <div class="pipe">${pipe}</div>
      </section>` : ''}
      <section class="panel${anim(6)}">
        <div class="phead"><div><span class="label">Live feed</span><h3>Recent activity</h3></div><span class="tag live">Live</span></div>
        <div class="feed">${feed || '<p class="muted small">No activity yet.</p>'}</div>
      </section>
    </div>
  </div>`;
}

function exportCsv() {
  const cell = (v) => {
    let s = String(v ?? '');
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return `"${s.replace(/"/g, '""')}"`;
  };
  const rows = [['Name', 'Roll no', 'Business', 'Track', 'Domain', 'Tier', 'Touchpoints done', 'Portfolio %', 'Faculty /100', 'Owner validation', 'Grade state', 'Overdue', 'Flag']];
  for (const s of S.students) {
    rows.push([s.name, s.roll_no, s.business_name, s.track || 'family_business', s.domain || '', s.tier || '', `${s.milestonesDone}/${s.milestonesTotal}`, s.checklistPct, s.facultyScore ?? '', s.ownerValidationStatus || '', s.grade_state, s.overdue.length, s.flag ? 'Alignment check' : '']);
  }
  const csv = rows.map(r => r.map(cell).join(',')).join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' }));
  a.download = `cohort-week${S.config.currentWeek}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  toast(`Exported ${S.students.length} students to ${a.download}`);
}

// ---------------------------------------------------------------- student dossier
function renderStudent(tab) {
  const d = S.detail, s = d.student, role = d.viewerRole;
  const tier = s.tier ? S.config.tiers[s.tier] : null;
  const mine = d.milestones.filter(m => milestone(m.key).role === role && (m.status === 'open' || m.status === 'overdue'));
  const done = d.milestones.filter(m => m.status === 'done').length, total = d.milestones.length;
  const C = 2 * Math.PI * 52;
  const tabs = [['overview', 'Overview', mine.length], ['competence', 'Competence', 0], ['grade', role === 'student' ? 'Grade' : 'Marks', 0], ['portfolio', 'Portfolio', 0], ['discussion', 'Discussion', d.comments.length]];
  const back = (role === 'faculty' || S.students.length > 1) ? `<a class="back" href="#/students">← ${role === 'faculty' ? 'COHORT' : 'PROJECTS'}</a>` : '';
  const gradeTag = { open: '<span class="tag">Grade open</span>', locked: '<span class="tag dark">Grade locked</span>', released: '<span class="tag good">Grade released</span>' }[s.grade_state];
  const body = { overview: tabOverview, competence: tabCompetence, grade: tabGrade, portfolio: tabPortfolio, discussion: tabDiscussion }[tab] || tabOverview;

  return `
  <section class="dossier${anim(0)}">
    <div class="body">
      <div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;align-items:center">
        <span>${back} ${back ? '&nbsp;' : ''}<span class="label" style="display:inline">Project dossier · ${esc(s.roll_no)}</span></span>
        <span style="display:flex;gap:6px;align-items:center">${gradeTag}<button class="btn sm ghost" data-act="print" title="Print or save as PDF">${ICON.print}Report</button></span>
      </div>
      <div>
        <h1>${esc(s.name)}</h1>
        <p class="title" style="margin-top:6px">${s.project_title ? esc(s.project_title) : 'Project title not yet submitted'}</p>
      </div>
      <div class="team">
        ${[['student', s.name, 'Student'], ['faculty', s.faculty.name, 'Faculty mentor'], ['owner', s.owner.name, `${s.owner.relation || ''} · owner`]].map(([r, n, l]) =>
          `<a class="person" href="#/s/${s.id}/discussion" title="${r === role ? 'You' : `Message ${esc(n)} in the discussion`}">${avatar(n, r)}<div><strong>${esc(n)}${r === role ? ' <span class="tag" style="padding:0 5px">You</span>' : ''}</strong><span>${esc(l)}</span></div></a>`).join('')}
      </div>
      <div class="specgrid">
        <div><span class="label">Business</span><b>${esc(s.business_name)}</b><span class="small muted">${esc(s.business_sector)}</span></div>
        <div><span class="label">Domain</span><b>${esc(s.domain || '—')}</b></div>
        <div><span class="label">Tier</span><b>${tier ? esc(tier.title.split(': ')[0]) + ' · ' + esc(tier.title.split(': ')[1]) : '—'}</b></div>
        <div><span class="label">Batch</span><b>${esc(s.batch)}</b></div>
      </div>
    </div>
    <div class="ringbox">
      <svg class="ring" viewBox="0 0 128 128" aria-label="${done} of ${total} touchpoints complete">
        <circle class="bg" cx="64" cy="64" r="52" fill="none" stroke-width="10"/>
        <circle class="fg" cx="64" cy="64" r="52" fill="none" stroke-width="10" transform="rotate(-90 64 64)" stroke-dasharray="${C}" stroke-dashoffset="${C}" data-dash="${C * (1 - done / total)}"/>
        <text x="64" y="64" text-anchor="middle" font-size="28" font-weight="600">${done}<tspan font-size="14" fill="#8b95a1">/${total}</tspan></text>
        <text x="64" y="84" text-anchor="middle" font-size="9" fill="#8b95a1" letter-spacing="1">TOUCHPOINTS</text>
      </svg>
      <a class="pflink" href="#/s/${s.id}/portfolio"><span class="label">Portfolio ↗</span><div class="num" style="font-size:22px;font-weight:600;color:#57d68d"><span data-count="${d.checklist.pct}">${d.checklist.pct}</span>%</div><span class="label">${d.files.length} file${d.files.length === 1 ? '' : 's'}</span></a>
    </div>
  </section>
  <nav class="tabs" aria-label="Project sections">
    ${tabs.map(([k, l, n]) => `<a href="#/s/${s.id}/${k}" class="${tab === k ? 'on' : ''}">${esc(l)}${n ? `<span class="n">${n}</span>` : ''}</a>`).join('')}
    <span class="ink"></span>
  </nav>
  ${body(d)}`;
}

// ----- overview
function stateIcon(m) {
  const cls = m.status === 'done' ? 'done' : m.status === 'overdue' ? 'overdue' : m.status === 'open' ? 'open' : '';
  return `<span class="state ${cls}">${m.status === 'done' ? ICON.check : ''}</span>`;
}
function statusTag(m) {
  const def = milestone(m.key), week = S.config.currentWeek;
  if (m.status === 'done') return `<span class="tag good">Done · ${esc(fmtDate(m.at))}</span>`;
  if (m.status === 'overdue') return '<span class="tag bad">Overdue</span>';
  if (m.status === 'open') return `<span class="tag ok">${def.week <= week ? 'Due now' : `Due wk ${def.week}`}</span>`;
  if (m.status === 'blocked-late') return '<span class="tag warn">Blocked</span>';
  return `<span class="tag">Wk ${def.week}</span>`;
}

function actionForm(m, d) {
  const def = milestone(m.key), s = d.student, role = def.role;
  if (m.key === 's_pitch') {
    const complete = s.project_title && s.problem && s.domain && s.tier;
    return `<p>${complete ? 'Your proposal is complete. Submit it to your faculty mentor for approval.' : 'Complete the title, problem, domain and tier in the proposal panel and save it. The submit button unlocks when all four are filled.'}</p>
      ${d.can.upload ? `<div class="attach">${fileChips(d.files.filter(f => f.item_id === 's_pitch'), d, true)}${uploadSlot('s_pitch', 'Attach pitch deck (optional)')}</div>` : ''}
      <div class="actions"><button class="btn student" data-act="complete" data-key="s_pitch" ${complete ? '' : 'aria-disabled="true"'}>${ICON.send}Submit pitch for approval</button></div>`;
  }
  if (m.key === 'f_grade') return `<div class="actions"><a class="btn faculty" href="#/s/${s.id}/grade">${ICON.arrow}Open the marks sheet</a></div>`;
  if (m.key === 'o_verify') {
    const scored = d.rubric.filter(r => S.config.rubric.find(c => c.id === r.id).owner === 'owner').every(r => r.score !== null);
    if (!scored) return `<p>First give your two scores (30 marks) on the Marks tab.</p><div class="actions"><a class="btn owner" href="#/s/${s.id}/grade">${ICON.arrow}Give my marks</a></div>`;
  }
  const ph = {
    f_scope: 'Comment for the student (required if you request changes)',
    o_access: 'Which data may the student use? Any budget limit for the pilot?',
    o_pilot: 'What did you observe during the pilot?',
    o_verify: 'Confirm the value created, e.g. “waiting time down from 3.4 to 1.9 hours”',
    s_mid: 'Summarise the evidence collected so far',
    f_audit: 'Feedback on frameworks and data quality',
    s_defence: 'Note about your defence (optional)'
  }[m.key] || 'Note (optional)';
  const label = { f_scope: 'Approve scope', o_access: 'Sign off access & budget', o_pilot: 'Record observation', o_verify: 'Verify value created', f_audit: 'Complete audit', s_mid: 'Submit check-in', s_defence: 'Mark defence done' }[m.key] || 'Mark complete';
  const attach = (m.key === 's_mid' || m.key === 's_defence') && d.can.upload
    ? `<div class="attach">${fileChips(d.files.filter(f => f.item_id === m.key), d, true)}${uploadSlot(m.key, 'Attach evidence file')}</div>` : '';
  return `
    <label class="sr" for="note-${m.key}">${esc(ph)}</label>
    <textarea id="note-${m.key}" maxlength="1000" placeholder="${esc(ph)}"></textarea>
    ${attach}
    <div class="actions">
      <button class="btn ${role}" data-act="complete" data-key="${m.key}">${ICON.check}${esc(label)}</button>
      ${m.key === 'f_scope' ? `<button class="btn" data-act="request-changes">${ICON.x}Request changes</button>` : ''}
    </div>`;
}

function clearActions(d, nextMine) {
  const id = d.student.id, role = d.viewerRole, b = [];
  if (role === 'student') b.push(`<a class="btn sm" href="#/s/${id}/portfolio">${ICON.upload}Work on portfolio</a>`);
  if (role === 'faculty' || (role === 'owner' && nextMine?.key === 'o_verify')) b.push(`<a class="btn sm" href="#/s/${id}/grade">${ICON.arrow}Open ${role === 'student' ? 'grade' : 'marks'}</a>`);
  if (nextMine) b.push(`<button class="btn sm ghost" data-act="tp-open" data-key="${nextMine.key}">${ICON.eye}What happens next</button>`);
  b.push(`<a class="btn sm ghost" href="#/s/${id}/discussion">${ICON.send}Discussion</a>`);
  return b.join('');
}

function tpMore(m, d, files) {
  const def = milestone(m.key), role = d.viewerRole, id = d.student.id;
  const mineOpen = def.role === role && (m.status === 'open' || m.status === 'overdue');
  const parts = [`<p>${esc(def.desc)}</p>`];
  if (files.length) parts.push(fileChips(files, d, def.role === role));
  else if (def.role === 'student') parts.push('<p class="label">No files attached.</p>');
  const btns = [];
  if (mineOpen) btns.push(`<button class="btn sm ${role}" data-act="to-action">${ICON.arrow}Go to my action</button>`);
  if (m.key === 'f_grade' || m.key === 'o_verify') btns.push(`<a class="btn sm" href="#/s/${id}/grade">${ICON.arrow}Marks</a>`);
  if (def.role === 'student') btns.push(`<a class="btn sm" href="#/s/${id}/portfolio">${ICON.file}Portfolio</a>`);
  btns.push(`<a class="btn sm ghost" href="#/s/${id}/discussion">${ICON.send}Discuss</a>`);
  parts.push(`<div class="actions">${btns.join('')}</div>`);
  return parts.join('');
}

// ----- files
const FILE_EXT = ['pdf', 'doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'csv', 'txt', 'png', 'jpg', 'jpeg', 'webp'];
const VIEWABLE = ['pdf', 'png', 'jpg', 'jpeg', 'webp', 'txt', 'csv'];
const maxMb = () => S.config?.maxUploadMb || 4;
const fileExt = (n) => (String(n).split('.').pop() || '').toLowerCase();
const fmtSize = (b) => b < 1024 ? `${b} B` : b < 1048576 ? `${(b / 1024).toFixed(0)} KB` : `${(b / 1048576).toFixed(1)} MB`;

function fileChips(files, d, canDelete) {
  if (!files.length) return '';
  return `<div class="files">${files.map(f => {
    const ext = fileExt(f.name);
    return `<div class="file">
      <span class="ext x-${esc(ext)}">${esc(ext.toUpperCase())}</span>
      <span class="finfo"><a class="fname" href="/api/files/${f.id}" download title="Download ${esc(f.name)}">${esc(f.name)}</a>
      <span class="fmeta">${esc(fmtSize(f.size))} · ${esc(fmtDate(f.at))}</span></span>
      <span class="fbtns">
      ${VIEWABLE.includes(ext) ? `<a class="fbtn" href="/api/files/${f.id}?view=1" target="_blank" rel="noopener" title="Open in a new tab" aria-label="Open ${esc(f.name)}">${ICON.eye}</a>` : ''}
      <a class="fbtn" href="/api/files/${f.id}" download title="Download" aria-label="Download ${esc(f.name)}">${ICON.download}</a>
      ${canDelete && d.can.upload ? `<button type="button" class="fbtn del" data-act="file-del" data-fid="${f.id}" title="Remove file" aria-label="Remove ${esc(f.name)}">${ICON.trash}</button>` : ''}</span>
    </div>`;
  }).join('')}</div>`;
}

function uploadSlot(item, label = 'Upload file') {
  return `<label class="upl" data-drop="${item}">
      <input type="file" multiple data-upload="${item}" accept="${FILE_EXT.map(e => '.' + e).join(',')}">
      ${ICON.upload}<span><b>${esc(label)}</b> <span class="muted">or drop files here · max ${maxMb()} MB</span></span>
    </label>
    <div class="upq" id="upq-${item}"></div>`;
}

function uploadOne(sid, item, file, bar) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `/api/students/${sid}/files?item=${encodeURIComponent(item)}`);
    xhr.setRequestHeader('X-File-Name', encodeURIComponent(file.name));
    xhr.setRequestHeader('Content-Type', 'application/octet-stream');
    xhr.upload.onprogress = (e) => { if (e.lengthComputable) bar.style.width = `${Math.round(e.loaded / e.total * 100)}%`; };
    xhr.onload = () => {
      let data = {};
      try { data = JSON.parse(xhr.responseText); } catch { /* not JSON */ }
      if (xhr.status >= 200 && xhr.status < 300) resolve(data);
      else reject(new Error(data.error || `Upload failed (${xhr.status})`));
    };
    xhr.onerror = () => reject(new Error('Upload failed: network error'));
    xhr.send(file);
  });
}

async function uploadFiles(item, fileList) {
  const sid = S.detail?.student.id;
  const files = [...fileList];
  if (!sid || !files.length) return;
  const q = document.getElementById(`upq-${item}`);
  let ok = 0;
  for (const file of files) {
    const ext = fileExt(file.name);
    if (!FILE_EXT.includes(ext)) { toast(`${file.name}: file type not allowed. Use PDF, Word, Excel, PowerPoint, CSV, text or an image.`, 'err'); continue; }
    if (file.size > maxMb() * 1048576) { toast(`${file.name} is larger than ${maxMb()} MB`, 'err'); continue; }
    const row = document.createElement('div');
    row.className = 'uprow';
    row.innerHTML = `<span class="ext">${esc(ext.toUpperCase())}</span><span class="fname"></span><span class="upbar"><i></i></span>`;
    row.querySelector('.fname').textContent = file.name;
    q?.appendChild(row);
    try {
      S.detail = await uploadOne(sid, item, file, row.querySelector('.upbar i'));
      row.classList.add('done');
      ok++;
    } catch (e) {
      row.classList.add('fail');
      toast(`${file.name}: ${e.message}`, 'err');
    }
  }
  if (!ok) return;
  await sleep(250);
  await loadStudents();
  animate = false;
  await render();
  toast(ok === 1 ? `Uploaded ${files.length === 1 ? files[0].name : '1 file'}` : `Uploaded ${ok} files`);
}

function tabOverview(d) {
  const role = d.viewerRole;
  const mine = d.milestones.filter(m => milestone(m.key).role === role && (m.status === 'open' || m.status === 'overdue'));
  const nextMine = d.milestones.find(m => milestone(m.key).role === role && m.status !== 'done');
  const week = S.config.currentWeek;

  const callout = mine.length
    ? mine.map((m, i) => {
        const def = milestone(m.key);
        return `<section class="next ${m.status === 'overdue' ? 'overdue' : ''}${rc()}" style="--c:var(--${role})${animate ? `;--i:${1 + i}` : ''}">
          <span class="label"><span class="pulse-dot"></span>${m.status === 'overdue' ? 'Overdue · ' : ''}Your next action · Week ${def.week}</span>
          <h2>${esc(def.title)}</h2>
          <p>${esc(def.desc)}</p>
          ${role === 'student' && STAGES.find(st => st.action === m.key) ? lKit(STAGES.find(st => st.action === m.key)) : ''}
          ${actionForm(m, d)}
        </section>`;
      }).join('')
    : `<section class="next clear${anim(1)}">
        <span class="label">${ICON.check.replace('<svg', '<svg width="14" height="14"')} You are up to date</span>
        <h2>${nextMine ? `Next: ${esc(milestone(nextMine.key).title)}` : 'All your touchpoints are complete'}</h2>
        <p>${nextMine ? `Week ${milestone(nextMine.key).week}. It opens once the earlier steps are done.` : 'Nothing is waiting on you for this project.'}</p>
        <div class="actions">${clearActions(d, nextMine)}</div>
        ${role === 'student' && currentStage(d) ? lKit(currentStage(d)) : ''}
      </section>`;

  const tpWeeks = new Set(S.config.milestones.map(m => m.week));
  const process = `<div class="process" aria-label="Semester timeline, week ${week} of 14">
    <div class="line"><i class="fillbar" style="width:${(week - 1) / 13 * 100}%"></i></div>
    <div class="weeks">${Array.from({ length: 14 }, (_, i) => {
      const w = i + 1;
      const cls = `w ${w < week ? 'past' : ''} ${w === week ? 'now' : ''} ${tpWeeks.has(w) ? 'tpw' : ''}`;
      const lbl = `<span class="pin"></span><span class="wl">${w === week ? 'NOW' : 'W' + w}</span>`;
      return tpWeeks.has(w)
        ? `<button type="button" class="${cls}" data-act="jump-week" data-w="${w}" title="Week ${w} · touchpoints, click to see them">${lbl}</button>`
        : `<div class="${cls}" title="Week ${w}">${lbl}</div>`;
    }).join('')}</div>
  </div>`;

  const weeks = [...tpWeeks];
  const list = weeks.map(w => {
    const items = d.milestones.filter(m => milestone(m.key).week === w).map(m => {
      const def = milestone(m.key);
      const open = S.openTp.has(m.key);
      const files = d.files.filter(f => f.item_id === m.key);
      return `<div class="tp ${def.role === role ? 'mine' : ''} ${open ? 'open' : ''}" data-act="tp" data-key="${m.key}" role="button" tabindex="0" aria-expanded="${open}">
        <span class="stripe ${def.role}"></span>${stateIcon(m)}
        <div><strong>${esc(def.title)}</strong>
          <span class="who">${CODE[def.role]} · ${esc(ROLE[def.role])}${def.role === role ? ' · you' : ''}${m.by && m.status === 'done' ? ` · by ${esc(m.by)}` : ''}${files.length ? ` · ${files.length} file${files.length > 1 ? 's' : ''}` : ''}</span>
          ${m.note ? `<div class="note">“${esc(m.note)}”</div>` : ''}</div>
        <span class="tpend">${statusTag(m)}<span class="chev" aria-hidden="true">▾</span></span>
        ${open ? `<div class="tp-more">${tpMore(m, d, files)}</div>` : ''}
      </div>`;
    }).join('');
    return `<div class="wkgroup" id="wk-${w}"><div class="wl">WK ${String(w).padStart(2, '0')}<small>${w < week ? 'past' : w - week <= 2 ? 'current' : 'ahead'}</small></div><div class="list">${items}</div></div>`;
  }).join('');

  return `
  <div class="grid2">
    <div class="col">
      ${callout}
      <section class="panel${anim(2)}">
        <div class="phead"><div><span class="label">Schedule</span><h3>Touchpoints · weeks 2, 7, 10, 14</h3></div>
          <div class="legend"><span><i style="background:var(--student)"></i>Student</span><span><i style="background:var(--faculty)"></i>Faculty</span><span><i style="background:var(--owner)"></i>Owner</span></div></div>
        ${process}
        <div class="tps" style="margin-top:18px">${list}</div>
      </section>
    </div>
    <div class="col">
      ${nudgeBanner(d)}${(d.todos || []).length || d.can.addTodo ? lTodos(d) : ''}
      ${proposalCard(d)}
      <section class="panel${anim(4)}">
        <div class="phead"><div><span class="label">Audit trail</span><h3>Recent activity</h3></div></div>
        ${d.activity.length ? `<div class="feed">${d.activity.map(a => `<div class="it"><time title="${esc(fmtTime(a.at))}">${esc(ago(a.at))}</time><div><b class="who-${esc(a.role || '')}">${esc(a.name || 'System')}</b> ${esc(a.text.charAt(0).toLowerCase() + a.text.slice(1))}</div></div>`).join('')}</div>` : '<p class="muted small">Nothing yet.</p>'}
      </section>
    </div>
  </div>`;
}

function proposalCard(d) {
  const s = d.student, can = d.can;
  const tier = s.tier ? S.config.tiers[s.tier] : null;
  const approved = d.milestones.find(m => m.key === 'f_scope').status === 'done';
  if (can.editProposal) {
    const tiers = [1, 2, 3].map(n => {
      const t = S.config.tiers[n];
      return `<label class="tier-opt"><input type="radio" name="tier" value="${n}" ${s.tier === n ? 'checked' : ''}><span><b>TIER ${n}</b>${esc(t.title.split(': ')[1])}<em>${esc(t.badge)}</em></span></label>`;
    }).join('');
    return `<section class="panel${anim(3)}">
      <div class="phead"><div><span class="label">Week 2 · Editable until approved</span><h3>Project proposal</h3></div><span class="tag ok">Draft</span></div>
      <form id="proposalForm" class="formstack">
        <label class="field"><span>Project title</span><input type="text" id="pTitle" maxlength="160" value="${esc(s.project_title)}" placeholder="e.g. WhatsApp catalogue for repeat buyers"></label>
        <label class="field"><span>Problem statement</span><span class="hint">What is going wrong, with a number if you have one. Mask or index sensitive ₹ figures.</span>
          <textarea id="pProblem" maxlength="1500" data-counter="pCount">${esc(s.problem)}</textarea><span class="counter" id="pCount">${(s.problem || '').length}/1500</span></label>
        <label class="field"><span>Domain</span>
          <select id="pDomain"><option value="">Choose a domain</option>${S.config.domains.map(x => `<option ${s.domain === x.domain ? 'selected' : ''}>${esc(x.domain)}</option>`).join('')}</select></label>
        <fieldset style="border:0;padding:0;margin:0" class="field"><legend class="label" style="margin-bottom:6px">Complexity tier</legend><div class="tier-pick">${tiers}</div></fieldset>
        <div><button class="btn primary" type="submit">${ICON.save}Save proposal</button></div>
      </form>
    </section>`;
  }
  return `<section class="panel${anim(3)}">
    <div class="phead"><div><span class="label">Week 2</span><h3>Project proposal</h3></div><span class="tag ${approved ? 'good' : 'ok'}">${approved ? 'Approved' : 'Awaiting approval'}</span></div>
    <dl class="kv">
      <dt>Title</dt><dd class="serif">${esc(s.project_title || '—')}</dd>
      <dt>Problem</dt><dd>${esc(s.problem || '—')}</dd>
      <dt>Domain</dt><dd>${esc(s.domain || '—')}</dd>
      <dt>Tier</dt><dd>${tier ? `<b>${esc(tier.title)}</b><br><span class="tag" style="margin-top:4px">${esc(tier.badge)}</span>` : '—'}</dd>
      ${tier ? `<dt>Access</dt><dd>${esc(tier.access)}</dd><dt>Risk</dt><dd>${esc(tier.risk)}</dd><dt>Deliverable</dt><dd>${esc(tier.deliverable)}</dd>` : ''}
    </dl>
  </section>`;
}

// ----- competence
function avgEnd(c) {
  const vals = [c.faculty, c.parent].filter(v => v !== null);
  return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
}
function pips(v, color) {
  const cells = [1, 2, 3, 4, 5].map(n => `<i class="${v !== null && v >= n ? 'f' : v !== null && v >= n - .5 ? 'h' : ''}"></i>`).join('');
  return `<span class="pips ${v === null ? 'none' : ''}" style="--pc:${color}">${cells}<span class="v">${v === null ? 'n/r' : v.toFixed(1)}</span></span>`;
}
function rateCtl(c, field, color) {
  const v = c[field];
  const btns = [1, 2, 3, 4, 5].map(n => `<button type="button" data-act="rate" data-comp="${c.id}" data-n="${n}" class="${v !== null && v >= n ? 'f' : v !== null && v >= n - .5 ? 'h' : ''}" aria-label="Rate ${n} (click left half for ${n - 0.5})"></button>`).join('');
  return `<span class="rate" style="--pc:${color}" role="group" aria-label="${esc(comp(c.id).label)} rating">${btns}<span class="v">${v === null ? '—' : v.toFixed(1)}</span>${v !== null ? `<button type="button" class="clear" data-act="rate-clear" data-comp="${c.id}" title="Clear rating" aria-label="Clear rating">×</button>` : ''}</span>`;
}

function tabCompetence(d) {
  const role = d.viewerRole, can = d.can;
  const vis = d.ratingsVisible || { baseline: true, faculty: true, parent: true };
  const hiddenCell = `<span class="hidecell" title="Private until faculty release the grade">${ICON.lock}At release</span>`;
  const col = (c, field, editable, color) => !vis[field] ? hiddenCell : editable ? rateCtl(c, field, color) : pips(c[field], color);
  const rows = d.competence.map(c => {
    const def = comp(c.id), end = avgEnd(c);
    const delta = end === null || c.baseline === null ? null : end - c.baseline;
    return `<div class="comp-row">
      <div class="t"><strong>${esc(def.label)}</strong><span>${esc(def.desc)}</span></div>
      <div data-l="Baseline · student">${col(c, 'baseline', role === 'student' && can.editBaseline, 'var(--student)')}</div>
      <div data-l="Faculty">${col(c, 'faculty', role === 'faculty' && can.editFacultyRatings, 'var(--faculty)')}</div>
      <div data-l="Owner">${def.parentRates ? col(c, 'parent', role === 'owner' && can.editOwnerRatings, 'var(--owner)') : '<span class="label">Faculty only</span>'}</div>
      <div class="delta ${delta === null ? '' : delta >= 0 ? 'up' : 'down'}">${delta === null ? '<span class="muted">—</span>' : (delta >= 0 ? '+' : '') + delta.toFixed(1)}</div>
    </div>`;
  }).join('');
  const deltas = d.competence.map(c => { const e = avgEnd(c); return e === null || c.baseline === null ? null : e - c.baseline; }).filter(x => x !== null);
  const avg = deltas.length ? deltas.reduce((a, b) => a + b, 0) / deltas.length : null;
  const yourCol = { student: 'Baseline (Week 1)', faculty: 'Faculty (Week 14)', owner: 'Owner (Week 14)' }[role];
  const locked = d.student.grade_state !== 'open';

  return `
  <div class="grid2 wide">
    <section class="panel${anim(1)}">
      <div class="phead"><div><span class="label">Skill ledger · scale 1–5</span><h3>Competence profile</h3>
        <p>${locked ? 'Ratings are locked with the grade.' : `You rate the ${esc(yourCol)} column: click a block to set a whole point, or its left half for a half point.`}${!vis.faculty || !vis.parent ? ` ${role === 'student' ? 'Your faculty mentor’s and business owner’s ratings' : 'The faculty mentor’s ratings'} stay private until the grade is released.` : ''}</p></div></div>
      <div class="comp-table">
        <div class="comp-row head"><span class="label">Competency</span><span class="label">Baseline · STU</span><span class="label">Faculty · FAC</span><span class="label">Owner · OWN</span><span class="label" style="text-align:right" title="Growth">Δ</span></div>
        ${rows}
      </div>
    </section>
    <section class="panel${anim(2)}">
      <div class="phead"><div><span class="label">Visual</span><h3>Competency radar</h3><p>Week 1 baseline against Week 14 ratings.</p></div></div>
      <div class="legend" style="margin-bottom:8px"><span><i style="background:#94a3b8"></i>Baseline</span><span><i style="background:var(--faculty)"></i>Faculty</span><span><i style="background:var(--owner)"></i>Owner</span></div>
      ${radar(d.competence)}
      <div class="growth"><div><span>Average growth</span><br><span class="label" style="color:#8b95a1">Wk 14 avg − Wk 1</span></div><b>${avg === null ? '—' : (avg >= 0 ? '+' : '−') + `<span data-count="${Math.abs(avg).toFixed(1)}" data-dec="1">${Math.abs(avg).toFixed(1)}</span>`}</b></div>
    </section>
  </div>`;
}

function radar(rows) {
  const W = 440, H = 340, cx = 220, cy = 168, R = 118, n = rows.length;
  const pt = (i, v) => { const a = -Math.PI / 2 + i * 2 * Math.PI / n; return [cx + Math.cos(a) * R * v / 5, cy + Math.sin(a) * R * v / 5]; };
  const rings = [1, 2, 3, 4, 5].map(v => `<polygon points="${rows.map((_, i) => pt(i, v).join(',')).join(' ')}" fill="none" stroke="${v === 5 ? '#bcc3ca' : '#e1e4e7'}" ${v < 5 ? 'stroke-dasharray="3 3"' : ''}/>`).join('');
  const axes = rows.map((_, i) => `<line x1="${cx}" y1="${cy}" x2="${pt(i, 5)[0]}" y2="${pt(i, 5)[1]}" stroke="#d6dade"/>`).join('');
  const scale = [1, 2, 3, 4, 5].map(v => `<text x="${cx + 4}" y="${cy - R * v / 5 + 3}" font-size="9" fill="#69737e" font-family="IBM Plex Mono, monospace">${v}</text>`).join('');
  const labels = rows.map((c, i) => {
    const [x, y] = pt(i, 6.1);
    const anchor = Math.abs(x - cx) < 4 ? 'middle' : x > cx ? 'start' : 'end';
    return `<text x="${x}" y="${y + 4}" text-anchor="${anchor}" font-size="11" font-weight="500" fill="#39424d" font-family="IBM Plex Mono, monospace" letter-spacing=".04em">${esc(comp(c.id).short.toUpperCase())}</text>`;
  }).join('');
  const series = (field, color, fill) => {
    const pts = rows.map((c, i) => c[field] === null ? null : pt(i, c[field])).filter(Boolean);
    if (!pts.length) return '';
    const poly = pts.length >= 3 ? `<polygon class="series" points="${pts.map(p => p.join(',')).join(' ')}" fill="${fill}" stroke="${color}" stroke-width="2" stroke-linejoin="round"/>` : '';
    return poly + pts.map(p => `<rect class="pt" x="${p[0] - 3.5}" y="${p[1] - 3.5}" width="7" height="7" fill="${color}"/>`).join('');
  };
  return `<svg class="radar" viewBox="0 0 ${W} ${H}" role="img" aria-label="Radar chart of competency ratings">
    ${rings}${axes}${scale}
    ${series('baseline', '#94a3b8', 'rgba(148,163,184,.12)')}
    ${series('faculty', '#2b4cf2', 'rgba(43,76,242,.10)')}
    ${series('parent', '#e0560e', 'rgba(224,86,14,.10)')}
    ${labels}
  </svg>`;
}

// ----- marks / grade
function gauge(total, band) {
  const L = Math.PI * 100;
  const color = { good: '#57d68d', ok: '#8ea1ff', warn: '#ffc21a', bad: '#ff6b66' }[band?.tone] || '#ffc21a';
  const ticks = Array.from({ length: 11 }, (_, i) => {
    const a = Math.PI - i * Math.PI / 10, r1 = 112, r2 = i % 5 === 0 ? 122 : 118;
    return `<line x1="${140 + Math.cos(a) * r1}" y1="${130 - Math.sin(a) * r1}" x2="${140 + Math.cos(a) * r2}" y2="${130 - Math.sin(a) * r2}" stroke="#5d6772" stroke-width="1.5"/>`;
  }).join('');
  return `<svg class="gauge" viewBox="0 0 280 150" aria-label="Score ${total} out of 100">
    ${ticks}
    <path class="arc-bg" d="M40 130 A100 100 0 0 1 240 130" fill="none" stroke-width="16"/>
    <path class="arc" d="M40 130 A100 100 0 0 1 240 130" fill="none" stroke="${color}" stroke-width="16" stroke-dasharray="${L}" stroke-dashoffset="${L}" data-dash="${L * (1 - total / 100)}"/>
    <text x="140" y="118" text-anchor="middle" font-size="46" font-weight="600" fill="#fff" data-count="${total}">${total}</text>
    <text x="140" y="142" text-anchor="middle" font-size="11" fill="#8b95a1" letter-spacing="1">OF 100</text>
    <text x="36" y="148" font-size="9" fill="#5d6772">0</text><text x="236" y="148" font-size="9" fill="#5d6772">100</text>
  </svg>`;
}

function tabGrade(d) {
  const role = d.viewerRole, can = d.can, s = d.student;
  const crits = S.config.rubric.map((def, i) => {
    const r = d.rubric.find(x => x.id === def.id);
    const editable = (def.owner === 'faculty' && can.scoreFaculty) || (def.owner === 'owner' && can.scoreOwner);
    const by = `<span class="tag ${def.owner}">${def.owner === 'owner' ? 'OWN · owner' : 'FAC · faculty'}</span>`;
    const color = def.owner === 'owner' ? 'var(--owner)' : 'var(--faculty)';
    let control = '';
    if (!r.visible) control = `<p class="hidden">${ICON.lock}Shared when faculty release the grade.</p>`;
    else if (editable) control = `<div class="slider" style="--sc:${color}"><label class="sr" for="c-${def.id}">${esc(def.title)} score</label><input type="range" id="c-${def.id}" min="0" max="${def.max}" step="1" value="${r.score ?? 0}" data-act="score" data-crit="${def.id}"><div class="ticks">${Array.from({ length: def.max + 1 }, () => '<i></i>').join('')}</div></div>`;
    const val = r.visible ? (r.score === null ? `<span class="muted small">Not scored</span>` : `${r.score}<small>/${def.max}</small>`) : `<small>—/${def.max}</small>`;
    return `<div class="crit">
      <div class="row"><div class="t"><strong>${esc(def.title)}</strong> ${by}<p>${esc(def.desc)}</p></div><div class="val" id="v-${def.id}">${val}</div></div>
      ${control}
    </div>`;
  }).join('');

  const t = d.totals;
  let side;
  if (role === 'faculty' || s.grade_state === 'released') {
    side = `<section class="scorecard${anim(2)}">
      <div style="display:flex;justify-content:space-between;gap:10px;align-items:center;flex-wrap:wrap">
        <span class="label">${t.complete ? 'Final score' : 'Running score'}</span>
        ${t.band ? `<span class="tag ${t.band.tone}">${esc(t.band.label)}</span>` : '<span class="tag dark" style="border-color:#3a424d">Incomplete</span>'}
      </div>
      ${gauge(t.total, t.band)}
      <div class="parts"><div class="f"><span class="label">Faculty · max 70</span><b data-count="${t.faculty}">${t.faculty}</b></div><div class="o"><span class="label">Owner · max 30</span><b data-count="${t.owner}">${t.owner}</b></div></div>
    </section>`;
  } else if (role === 'owner') {
    side = `<section class="scorecard${anim(2)}">
      <span class="label">Your marks</span>
      <div class="num" style="font-size:56px;font-weight:600;line-height:1"><span data-count="${t.owner}">${t.owner}</span><span style="font-size:18px;color:#8b95a1">/30</span></div>
      <p class="note">Faculty award the other 70 marks. You'll see the final score when faculty release it.</p>
    </section>`;
  } else {
    side = `<section class="scorecard${anim(2)}">
      <span class="label">Your grade</span>
      <div class="lockmsg">${ICON.lock}Not released yet</div>
      <p class="note">Your faculty mentor (70 marks) and business owner (30 marks) score you in Week 14. Every mark appears here once faculty release the grade.</p>
    </section>`;
  }

  const flag = d.flag ? `<div class="flag${anim(3)}">${ICON.warn}<span>${esc(d.flag)}</span></div>` : '';
  let lockbox = '';
  if (role === 'faculty') {
    const st = s.grade_state;
    lockbox = `<section class="panel${anim(4)}">
      <div class="phead"><div><span class="label">Workflow</span><h3>Final grade</h3></div></div>
      <div class="steps3" style="margin-bottom:14px"><span class="on">1 · Open</span><span class="${st !== 'open' ? 'on' : ''}">2 · Locked</span><span class="${st === 'released' ? 'on' : ''}">3 · Released</span></div>
      ${st === 'open' ? `<p class="small muted" style="margin-bottom:12px">${t.complete ? 'All five criteria are scored. Locking freezes marks and ratings.' : 'Locking unlocks once all five criteria, including the owner’s two, are scored.'}</p>
        <button class="btn primary" data-act="grade" data-ga="lock" ${can.lock ? '' : 'aria-disabled="true"'}>${ICON.lock}Lock grade</button>` : ''}
      ${st === 'locked' ? `<p class="lockstate" style="margin-bottom:12px">${ICON.lock}Locked. Student and owner can't see the total yet.</p>
        <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn good" data-act="grade" data-ga="release">${ICON.eye}Release grade</button><button class="btn" data-act="grade" data-ga="unlock">${ICON.unlock}Unlock</button></div>` : ''}
      ${st === 'released' ? `<p class="lockstate" style="color:var(--good)">${ICON.check}Released to student and owner.</p>` : ''}
    </section>`;
  }

  const hit = t.band?.label;
  const bands = `<section class="panel${anim(5)}"><div class="phead"><div><span class="label">Reference</span><h3>Performance bands</h3></div></div><div class="bands">${S.config.bands.map((b, i) => {
    const hi = i === 0 ? 100 : S.config.bands[i - 1].min - 1;
    return `<div class="${b.label === hit ? 'hit' : ''}"><span class="tag ${b.tone}">${b.min === 0 ? `&lt;${S.config.bands[i - 1].min}` : `${b.min}–${hi}`}</span><span>${esc(b.label)}</span></div>`;
  }).join('')}</div></section>`;

  const intro = {
    faculty: s.grade_state === 'open' ? 'Drag to score the three faculty criteria (70 marks). Each score saves when you let go. The owner’s two scores appear as they arrive.' : 'Marks are locked.',
    owner: s.grade_state === 'open' ? 'Drag to score the two criteria you are best placed to judge (30 marks). Each score saves when you let go. Faculty criteria stay hidden until release.' : 'Marks are locked.',
    student: s.grade_state === 'released' ? 'Your released marks for each criterion.' : 'Marks appear here once faculty release them.'
  }[role];

  return `
  <div class="grid2">
    <section class="panel${anim(1)}">
      <div class="phead"><div><span class="label">Rubric · 100 marks · 70 / 30 split</span><h3>Evaluation rubric</h3><p>${esc(intro)}</p></div></div>
      ${crits}
    </section>
    <div class="col">${side}${flag}${lockbox}${bands}</div>
  </div>`;
}

// ----- portfolio
function tabPortfolio(d) {
  const editable = d.can.editChecklist;
  const map = Object.fromEntries(d.checklist.items.map(i => [i.id, i]));
  const all = S.config.checklist.flatMap(g => g.items);
  const itemName = (id) => all.find(i => i.id === id)?.text.split(':')[0] || milestone(id)?.title || id;
  const groups = S.config.checklist.map((g, gi) => {
    const done = g.items.filter(i => map[i.id].done).length;
    return `<section class="panel pf-group${anim(2 + gi)}">
      <div class="phead"><div><span class="label">${esc(g.meta)}</span><h3>${esc(g.group)}</h3></div><span class="tag ${done === g.items.length ? 'good' : ''}">${done}/${g.items.length}</span></div>
      ${g.items.map(i => {
        const st = map[i.id];
        const files = d.files.filter(f => f.item_id === i.id);
        const mark = `<button type="button" class="check ${st.done ? 'on' : ''}" ${editable ? `data-act="check" data-item="${i.id}"` : 'disabled'} aria-pressed="${st.done}" aria-label="${esc(i.text)}">${ICON.check}</button>`;
        const ev = editable
          ? `${uploadSlot(i.id)}<div class="ev"><label class="sr" for="ev-${i.id}">Evidence link or note</label><input type="text" id="ev-${i.id}" data-item="${i.id}" maxlength="500" placeholder="…or paste a link / note" value="${esc(st.evidence)}"><button type="button" class="btn sm" data-act="evidence" data-item="${i.id}" title="Save link or note">${ICON.save}</button></div>`
          : (st.evidence ? `<span class="evv">${ICON.link.replace('<svg', '<svg width="12" height="12"')}${esc(st.evidence)}</span>` : '');
        return `<div class="pf-item ${st.done ? 'done' : ''}" ${editable ? `data-drop="${i.id}"` : ''}>${mark}<div><span class="txt">${esc(i.text)}</span>${st.updated_at && st.done ? `<div class="label" style="margin-top:2px">Ticked ${esc(fmtDate(st.updated_at))}</div>` : ''}${fileChips(files, d, true)}${ev}</div></div>`;
      }).join('')}
    </section>`;
  }).join('');
  const register = d.files.length ? `<table class="ftable"><thead><tr><th>File</th><th>Attached to</th><th>Uploaded</th><th>Size</th><th></th></tr></thead><tbody>${d.files.slice().reverse().map(f => {
    const ext = fileExt(f.name);
    return `<tr><td><span class="ext x-${esc(ext)}">${esc(ext.toUpperCase())}</span> <a href="/api/files/${f.id}" download>${esc(f.name)}</a></td><td>${esc(itemName(f.item_id))}</td><td><span class="num small">${esc(fmtDate(f.at))}</span> · ${esc(f.by)}</td><td class="num small">${esc(fmtSize(f.size))}</td>
      <td style="text-align:right;white-space:nowrap">${VIEWABLE.includes(ext) ? `<a class="fbtn" href="/api/files/${f.id}?view=1" target="_blank" rel="noopener" title="Open">${ICON.eye}</a>` : ''}<a class="fbtn" href="/api/files/${f.id}" download title="Download">${ICON.download}</a></td></tr>`;
  }).join('')}</tbody></table>` : `<div class="empty">${ICON.file}<span>${editable ? 'No files yet. Upload a file on any item above, or drag a file onto it.' : 'The student has not uploaded any files yet.'}</span></div>`;
  return `
  <section class="panel${anim(1)}">
    <div class="pf-top">
      <div class="big"><span data-count="${d.checklist.pct}">${d.checklist.pct}</span>%</div>
      <div><span class="label">${d.checklist.done} of ${d.checklist.total} deliverable items complete · ${d.files.length} file${d.files.length === 1 ? '' : 's'} uploaded</span><h3 style="margin:4px 0 10px">Portfolio & submissions</h3>
        <div class="pf-bar">${all.map(i => `<i class="${map[i.id].done ? 'on' : ''}" title="${esc(i.text)}"></i>`).join('')}</div>
        <p class="small muted" style="margin-top:8px">${editable ? 'Upload files (or drag them onto an item) as evidence: an upload ticks the item. You can also paste a link or note.' : 'Maintained by the student. You can open and download every file.'}</p></div>
    </div>
  </section>
  <div class="grid3">${groups}</div>
  <section class="panel${anim(5)}">
    <div class="phead"><div><span class="label">Evidence register</span><h3>All files</h3><p>Every file attached to this project, newest first. Faculty and the business owner see the same list.</p></div><span class="tag">${d.files.length}</span></div>
    <div class="table-wrap">${register}</div>
  </section>`;
}

// ----- discussion
function tabDiscussion(d) {
  const msgs = d.comments.map((c, i) => {
    const me = c.name === S.me.name;
    return `<div class="msg ${me ? 'me' : ''}${anim(i)}">${avatar(c.name, c.role)}<div class="bubble"><div class="meta"><strong>${esc(c.name)}</strong><span class="tag ${c.role}">${CODE[c.role]}</span><span title="${esc(fmtTime(c.at))}">${esc(ago(c.at))}</span></div><div class="body">${esc(c.text)}</div></div></div>`;
  }).join('');
  return `
  <section class="panel" style="max-width:860px">
    <div class="phead"><div><span class="label">Shared channel · 3 participants</span><h3>Discussion</h3><p>The student, faculty mentor and business owner all read this thread.</p></div><span class="tag">${d.comments.length} messages</span></div>
    <div class="thread">${msgs || `<div class="empty">${ICON.send}<span>No messages yet. Start the conversation below.</span></div>`}</div>
    <form id="commentForm" class="compose">
      <label class="sr" for="commentText">Message</label>
      <textarea id="commentText" maxlength="2000" placeholder="Write a message… (Ctrl+Enter to send)" data-counter="cCount"></textarea>
      <div class="actions"><span class="label">Safe-harbour: no raw ₹ figures · <span id="cCount">0/2000</span></span><button class="btn primary" type="submit">${ICON.send}Send</button></div>
    </form>
  </section>`;
}

// ---------------------------------------------------------------- guide
function renderGuide() {
  const c = S.config;
  const roleCards = [
    ['student', 'Resident consultant', ['Writes the Week 2 pitch and picks a tier', 'Rates own Week 1 baseline', 'Keeps the portfolio checklist and evidence', 'Sees marks and others’ ratings only after release']],
    ['faculty', 'Academic mentor · 70%', ['Sees only assigned students', 'Approves scope, audits frameworks and data', 'Scores 3 criteria (70 marks) and Week 14 ratings', 'Locks and releases the final grade']],
    ['owner', 'Industry sponsor · 30%', ['Sees only their family member’s project', 'Signs off data and budget, observes the pilot', 'Scores 2 criteria (30 marks) and Week 14 ratings', 'Faculty marks and ratings stay hidden until release']]
  ];
  return `
  <section class="pagehead${anim(0)}"><div><span class="label">Reference · BBA outcome-based education</span><h1>Framework guide</h1><p>How the assignment works, what each person sees, and how complexity tiers and domains are set up.</p></div>
    <div class="actions"><button class="btn" data-act="print">${ICON.print}Print guide</button></div></section>
  <div class="roles3">${roleCards.map(([r, t, items], i) => `<section class="panel${anim(1 + i)}" style="--c:var(--${r})"><span class="tag ${r}">${CODE[r]} · ${esc(ROLE[r])}</span><h3 style="margin-top:10px">${esc(t)}</h3><ul>${items.map(x => `<li>${esc(x)}</li>`).join('')}</ul></section>`).join('')}</div>
  <section class="safe${anim(4)}">${ICON.shield}<div><b>Confidentiality safe-harbour.</b> Students may index or mask sensitive figures (baseline revenue = 100, “+12% lift”, margins as percentages instead of ₹). Faculty grade ratio logic and method, never family wealth. The owner checks accuracy privately in Week 14.</div></section>
  <section><span class="label">Scope control</span><h2 style="margin:4px 0 14px">Complexity tiers</h2>
  <div class="guide-tiers">${[1, 2, 3].map((n, i) => { const t = c.tiers[n]; return `<section class="panel hover${anim(5 + i)}"><span class="tag">${esc(t.badge)}</span><h3 style="margin-top:10px">${esc(t.title)}</h3><dl><dt class="label">Data & operational access</dt><dd>${esc(t.access)}</dd><dt class="label">Capital & customer risk</dt><dd>${esc(t.risk)}</dd><dt class="label">Expected deliverable</dt><dd>${esc(t.deliverable)}</dd></dl></section>`; }).join('')}</div></section>
  <section class="panel${anim(8)}">
    <div class="phead"><div><span class="label">Customisation</span><h2>Domain matrix</h2><p>Each generic classroom task is replaced by a family-business intervention with a measurable outcome.</p></div></div>
    <div class="dm head"><span class="label">Domain</span><span class="label">Generic classroom task</span><span class="label">Family business version</span><span class="label">Value added</span></div>
    ${c.domains.map(dm => `<div class="dm"><div><span class="tag dark">${esc(dm.domain)}</span></div><div class="gen">${esc(dm.generic)}</div><div>${esc(dm.custom)}</div><div class="val">${esc(dm.valueAdd)}</div></div>`).join('')}
  </section>
  <section class="panel${anim(9)}">
    <div class="phead"><div><span class="label">Assessment</span><h2>Rubric · 100 marks</h2></div></div>
    <div class="bands">${c.rubric.map(r => `<div><span>${esc(r.title)} <span class="tag ${r.owner}">${r.owner === 'owner' ? 'OWN' : 'FAC'}</span></span><b class="num">${r.max}</b></div>`).join('')}</div>
  </section>`;
}

// ---------------------------------------------------------------- actions
async function mutate(method, url, body, okMsg, btn) {
  btn?.classList.add('busy');
  if (btn) btn.disabled = true;
  try {
    const [res] = await Promise.all([api(method, url, body), sleep(250)]); // brief, visible feedback
    S.detail = res;
    window.clearDrafts?.(S.detail.student.id);
    await Promise.all([loadStudents(), loadNotifs()]);
    animate = false;
    await render();
    if (okMsg) toast(okMsg);
    return true;
  } catch (e) {
    btn?.classList.remove('busy');
    toast(e.message, 'err');
    if (e.status === 401) { S.me = null; S.signNote = { tone: 'info', text: 'Your session ended. Please sign in again.' }; animate = true; render(); }
    return false;
  }
}

async function login(uid, btn) {
  btn?.classList.add('busy');
  try {
    await Promise.all([api('POST', '/api/login', { userId: Number(uid) }), sleep(300)]);
    S.me = (await api('GET', '/api/me')).user;
    S.detail = null; S.filter = 'all'; S.search = '';
    await Promise.all([loadStudents(), loadNotifs()]);
    toast(`Signed in as ${S.me.name} · ${ROLE[S.me.role]}`, 'info');
    animate = true;
    history.replaceState(null, '', location.pathname);
    go(homeHash());
  } catch (e) { btn?.classList.remove('busy'); if (btn) btn.disabled = false; toast(e.message, 'err'); }
}

async function logout(opts = {}) {
  tourOn?.close();
  const hide = showLoader('Signing out');
  await Promise.all([api('POST', '/api/logout').catch(() => {}), sleep(450)]);
  if (S.me) S.signRole = S.me.role;
  S.me = null; S.detail = null; S.students = []; S.bellOpen = false; S.navOpen = false;
  S.signQ = ''; S.signPick = null; S.signNote = opts.note ?? null; S.signUsers = null;
  history.replaceState(null, '', location.pathname);
  animate = true;
  await render();
  window.scrollTo(0, 0);
  hide();
}

// Ripple on press, for every button-like control.
document.addEventListener('pointerdown', (e) => {
  const b = e.target.closest('.btn, .role-card');
  if (!b || b.disabled) return;
  const r = b.getBoundingClientRect();
  const s = document.createElement('span');
  s.className = 'rip';
  s.style.left = `${e.clientX - r.left}px`;
  s.style.top = `${e.clientY - r.top}px`;
  if (b.classList.contains('role-card')) { s.style.position = 'absolute'; s.style.width = s.style.height = '60px'; s.style.margin = '-30px 0 0 -30px'; s.style.borderRadius = '50%'; s.style.background = 'currentColor'; s.style.opacity = '.12'; s.style.animation = 'ripple .6s ease-out forwards'; s.style.pointerEvents = 'none'; }
  b.appendChild(s);
  setTimeout(() => s.remove(), 650);
});

document.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); openPalette(); }
  else if (e.key === '/' && !e.target.closest('input, textarea, select') && S.me) { e.preventDefault(); openPalette(); }
  else if (e.key === 'Escape' && S.bellOpen) { S.bellOpen = false; animate = false; render(); }
});

document.addEventListener('click', (e) => {
  if (S.bellOpen && !e.target.closest('.rel')) { S.bellOpen = false; animate = false; render(); }
});

app.addEventListener('click', (e) => { if (e.target.closest('[data-kit]') && S.detail) S.kitOpen = currentStage(S.detail)?.n || null; }, true);
app.addEventListener('click', async (e) => {
  const el = e.target.closest('[data-act]');
  if (!el || el.tagName === 'SELECT') return;
  const act = el.dataset.act;
  const sid = S.detail?.student.id;
  if (el.getAttribute('aria-disabled') === 'true') {
    e.preventDefault();
    const why = act === 'grade' ? 'Score all five criteria (including the owner’s two) before locking.' : act === 'complete' ? 'Fill in and save the title, problem, domain and tier first.' : 'Not available yet.';
    toast(why, 'info');
    el.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(-5px)' }, { transform: 'translateX(5px)' }, { transform: 'translateX(0)' }], { duration: 260 });
    return;
  }
  if (act === 'login') return login(el.dataset.uid, el);
  if (act === 'logout') return logout();
  if (act === 'side-min') {
    S.sideMin = !S.sideMin; localStorage.setItem('sideMin', S.sideMin ? '1' : '0');
    document.body.classList.toggle('side-min', S.sideMin);
    document.querySelectorAll('.sidecol').forEach(b => { const l = S.sideMin ? 'Expand menu' : 'Collapse menu'; b.setAttribute('aria-pressed', S.sideMin); b.setAttribute('aria-label', l); b.title = l; });
    return;
  }
  if (act.startsWith('todo-')) return todoAct(act, el);
  if (act === 'bell') return openBell(el);
  if (act === 'hist-back') { if (canBack()) { HIST.dir = -1; history.back(); } return; }
  if (act === 'hist-fwd') { if (canFwd()) { HIST.dir = 1; history.forward(); } return; }
  if (act === 'remind') return remindDialog(Number(el.dataset.id));
  if (act === 'nudge-seen') return mutate('PUT', `/api/students/${S.detail.student.id}/nudges/${el.dataset.id}/seen`, null, 'Reminder cleared', el);
  if (act === 'tpl-use' || act === 'tpl-get' || act === 'tpl-copy') return useTemplate(act, el.dataset.tpl);
  if (act === 'acct') { e.stopPropagation(); return openAccount(el); }
  if (act === 'palette') { e.preventDefault(); return openPalette(); }
  if (act === 'toggle-nav') { S.navOpen = !S.navOpen; document.querySelector('.shell')?.classList.toggle('nav-open', S.navOpen); return; }
  if (act === 'filter') { S.filter = el.dataset.f; animate = false; return render(); }
  if (act === 'clear-filter') { S.filter = 'all'; S.search = ''; animate = false; return render(); }
  if (act === 'sort') { const k = el.dataset.k; S.sort = { key: k, dir: S.sort.key === k ? -S.sort.dir : 1 }; animate = false; return render(); }
  if (act === 'open') return go(`#/s/${el.dataset.sid}/overview`);
  if (act === 'export') return exportCsv();
  if (act === 'print') { toast('Opening print dialog · choose “Save as PDF” to export', 'info'); setTimeout(() => window.print(), 300); return; }
  if (act === 'complete') {
    const key = el.dataset.key;
    const note = document.getElementById(`note-${key}`)?.value || '';
    const ok = await mutate('POST', `/api/students/${sid}/milestones/${key}`, { note }, `Done · ${milestone(key).title}`, el);
    if (ok) {
      celebrate(S.me.role === 'student' ? 'Step done, well done!' : 'Done!', milestone(key).title);
    }
    return ok;
  }
  if (act === 'request-changes') {
    const ta = document.getElementById('note-f_scope');
    if (!ta.value.trim()) { toast('Write what needs to change in the comment box first', 'info'); ta.focus(); return; }
    if (!await confirmDialog({ title: 'Send the pitch back?', body: 'The student will see your comment in the discussion and must resubmit the pitch.', ok: 'Send back' })) return;
    return mutate('POST', `/api/students/${sid}/request-changes`, { note: ta.value }, 'Pitch sent back to the student', el);
  }
  if (act === 'grade') {
    const ga = el.dataset.ga;
    const cfg = {
      lock: { title: 'Lock this grade?', body: 'Marks and competence ratings are frozen until you unlock. The student and owner still cannot see the total.', ok: 'Lock grade', tone: 'primary' },
      release: { title: 'Release the grade?', body: 'The student and the business owner will see every mark and the final total. This cannot be undone in the prototype.', ok: 'Release grade', tone: 'good' },
      unlock: { title: 'Unlock the grade?', body: 'Marks and ratings become editable again.', ok: 'Unlock', tone: 'primary' }
    }[ga];
    if (!await confirmDialog({ ...cfg, label: 'Final grade' })) return;
    return mutate('POST', `/api/students/${sid}/grade/${ga}`, null, { lock: 'Grade locked', release: 'Grade released to student and owner', unlock: 'Grade unlocked' }[ga], el);
  }
  if (act === 'rate' || act === 'rate-clear') {
    let value = null;
    if (act === 'rate') {
      const n = Number(el.dataset.n), r = el.getBoundingClientRect();
      value = el.dataset.whole ? n : (e.clientX - r.left) < r.width / 2 && n > 1 ? n - 0.5 : n;
    }
    return mutate('PUT', `/api/students/${sid}/competence`, { compId: el.dataset.comp, value }, value === null ? 'Rating cleared' : `${comp(el.dataset.comp).label}: ${value.toFixed(1)}/5 saved`);
  }
  if (act === 'check') {
    const item = el.dataset.item, done = !el.classList.contains('on');
    el.classList.toggle('on', done);
    const evEl = document.getElementById(`ev-${item}`);
    const ev = evEl ? evEl.value : (S.detail.checklist.items.find(i => i.id === item)?.evidence || '');
    return mutate('PUT', `/api/students/${sid}/checklist`, { itemId: item, done, evidence: ev }, done ? 'Item ticked' : 'Item unticked');
  }
  if (act === 'tp') {
    if (e.target.closest('a, button, input, label')) return;
    const k = el.dataset.key;
    S.openTp.has(k) ? S.openTp.delete(k) : S.openTp.add(k);
    animate = false; return render();
  }
  if (act === 'lstep') {
    const k = el.dataset.key, open = el.getAttribute('aria-expanded') === 'true';
    S.openTp.delete(k); S.openTp.delete('x' + k);
    S.openTp.add(open ? 'x' + k : k);
    animate = false; return render();
  }
  if (act === 'tp-open') {
    S.openTp.add(el.dataset.key); animate = false; await render();
    const t = document.querySelector(`.tp[data-key="${el.dataset.key}"]`);
    t?.scrollIntoView({ behavior: 'smooth', block: 'center' }); t?.classList.add('flash');
    return;
  }
  if (act === 'jump-week') {
    const g = document.getElementById(`wk-${el.dataset.w}`);
    g?.scrollIntoView({ behavior: 'smooth', block: 'start' }); g?.classList.remove('flash'); void g?.offsetWidth; g?.classList.add('flash');
    return;
  }
  if (act === 'to-action') {
    const n = document.querySelector('.next');
    n?.scrollIntoView({ behavior: 'smooth', block: 'start' }); n?.querySelector('textarea, .btn')?.focus({ preventScroll: true });
    return;
  }
  if (act === 'file-del') {
    if (!await confirmDialog({ title: 'Remove this file?', body: 'The file is deleted from the project. Faculty and the owner will no longer see it.', ok: 'Remove file', label: 'Portfolio' })) return;
    return mutate('DELETE', `/api/files/${el.dataset.fid}`, null, 'File removed', el);
  }
  if (act === 'evidence') {
    const item = el.dataset.item;
    const done = el.closest('.pf-item').querySelector('.check').classList.contains('on');
    return mutate('PUT', `/api/students/${sid}/checklist`, { itemId: item, done, evidence: document.getElementById(`ev-${item}`).value }, 'Evidence saved', el);
  }
});

app.addEventListener('keydown', (e) => {
  if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('.tp[data-act="tp"]')) { e.preventDefault(); e.target.click(); return; }
  if (e.key === 'Enter' && e.target.matches('tr[data-act="open"]')) go(`#/s/${e.target.dataset.sid}/overview`);
  if (e.key === 'Enter' && e.target.matches('.ev input')) { e.preventDefault(); e.target.nextElementSibling?.click(); }
  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && e.target.id === 'commentText') document.getElementById('commentForm').requestSubmit();
});

app.addEventListener('input', (e) => {
  const el = e.target;
  if (el.id === 'search') {
    S.search = el.value;
    const tb = document.getElementById('tbody');
    if (tb) tb.innerHTML = tableBody(S.me.role === 'faculty');
    const shown = document.querySelector('.panel .phead .tag');
    if (shown) shown.textContent = `${filteredStudents().length} shown`;
    return;
  }
  if (el.dataset.counter) { const c = document.getElementById(el.dataset.counter); if (c) c.textContent = `${el.value.length}/${el.maxLength}`; }
  if (el.dataset.act === 'score') {
    fillSlider(el);
    const def = S.config.rubric.find(r => r.id === el.dataset.crit);
    const v = document.getElementById(`v-${def.id}`);
    v.innerHTML = `${Number(el.value)}<small>/${def.max}</small>`;
    v.classList.remove('bump'); void v.offsetWidth; v.classList.add('bump');
  }
});

app.addEventListener('change', async (e) => {
  const el = e.target;
  if (el.dataset.upload) { const files = [...el.files]; el.value = ''; return uploadFiles(el.dataset.upload, files); }
  const sid = S.detail?.student.id;
  if (el.id === 'weekSel') {
    try {
      await api('PUT', '/api/settings/week', { week: Number(el.value) });
      S.config = await api('GET', '/api/config');
      await loadStudents();
      if (sid) S.detail = await api('GET', `/api/students/${sid}`);
      animate = true;
      await render();
      toast(`Semester moved to week ${el.value} · deadlines recalculated`, 'info');
    } catch (err) { toast(err.message, 'err'); }
    return;
  }
  if (el.dataset.act === 'score') {
    const def = S.config.rubric.find(r => r.id === el.dataset.crit);
    return mutate('PUT', `/api/students/${sid}/rubric`, { criterionId: def.id, score: Number(el.value) }, `${def.title}: ${el.value}/${def.max} saved`);
  }
});

// Drag and drop files onto a portfolio item or upload box.
let dragEl = null;
app.addEventListener('dragover', (e) => {
  const t = e.target.closest('[data-drop]');
  if (!t || !e.dataTransfer?.types.includes('Files')) return;
  e.preventDefault();
  if (dragEl !== t) { dragEl?.classList.remove('drag'); dragEl = t; t.classList.add('drag'); }
});
app.addEventListener('dragleave', (e) => {
  if (dragEl && !dragEl.contains(e.relatedTarget)) { dragEl.classList.remove('drag'); dragEl = null; }
});
app.addEventListener('drop', (e) => {
  const t = e.target.closest('[data-drop]');
  dragEl?.classList.remove('drag'); dragEl = null;
  if (!t || !e.dataTransfer?.files.length) return;
  e.preventDefault();
  uploadFiles(t.dataset.drop, e.dataTransfer.files);
});
window.addEventListener('dragover', (e) => e.preventDefault()); // dropping outside a box must not open the file
window.addEventListener('drop', (e) => { if (!e.target.closest?.('[data-drop]')) e.preventDefault(); });

app.addEventListener('submit', async (e) => {
  e.preventDefault();
  const sid = S.detail?.student.id;
  const btn = e.target.querySelector('[type=submit]');
  if (e.target.id === 'todoForm') {
    e.preventDefault();
    const inp = document.getElementById('todoText');
    if (!inp.value.trim()) { toast('Write what the student should do', 'info'); return inp.focus(); }
    await mutate('POST', `/api/students/${S.detail.student.id}/todos`, { text: inp.value }, 'To-do added for the student', e.target.querySelector('button'));
    document.getElementById('todoText')?.focus();
    return;
  }
  if (e.target.id === 'proposalForm') {
    const tier = e.target.querySelector('input[name=tier]:checked');
    return mutate('PUT', `/api/students/${sid}/proposal`, {
      project_title: document.getElementById('pTitle').value,
      problem: document.getElementById('pProblem').value,
      domain: document.getElementById('pDomain').value,
      tier: tier ? Number(tier.value) : null
    }, 'Proposal saved', btn);
  }
  if (e.target.id === 'commentForm') {
    const ta = document.getElementById('commentText');
    if (!ta.value.trim()) { toast('Write a message first', 'info'); ta.focus(); return; }
    const ok = await mutate('POST', `/api/students/${sid}/comments`, { text: ta.value }, 'Message sent', btn);
    if (ok) document.getElementById('commentText')?.focus();
  }
});


// =====================================================================
// Student interfaces, in JAIN (Deemed-to-be University) colours.
//   1 Journey · 2 Portal · 3 Task board · 4 Guide chat · C Classic
// Four different kinds of screen on the same data, uploads and rules.
// =====================================================================
const DESIGNS = {
  1: { name: 'Journey', hint: 'A guided path through the four steps' },
  2: { name: 'Portal', hint: 'A university-portal dashboard with a sidebar' },
  3: { name: 'Task board', hint: 'To do, waiting and done, like a planner' },
  4: { name: 'Guide chat', hint: 'A guide that walks you through one thing at a time' },
  c: { name: 'Classic', hint: 'The original full interface' }
};
S.design = '2'; // Fixed to Portal (Design 2) across the whole website.
const useLite = () => !!S.me;
const JLOGO = '<img class="jlogo" src="/brand/jain-logo.png" alt="JAIN (Deemed-to-be University)" width="161" height="40">';
const JLOGO_W = '<img class="jlogo" src="/brand/jain-logo-white.png" alt="JAIN (Deemed-to-be University)" width="162" height="40">';
const JI = {
  home: I('<path d="M3 11l9-8 9 8"/><path d="M5 10v10h14V10"/>'),
  path: I('<circle cx="6" cy="19" r="2"/><circle cx="18" cy="5" r="2"/><path d="M8 19h6a4 4 0 0 0 0-8h-4a4 4 0 0 1 0-8h6"/>'),
  board: I('<rect x="3" y="4" width="5" height="16" rx="1"/><rect x="10" y="4" width="5" height="10" rx="1"/><rect x="17" y="4" width="4" height="13" rx="1"/>'),
  chat: I('<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/>'),
  star: I('<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/>'),
  cal: I('<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>'),
  spark: I('<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/><path d="M19 17l.8 2.2L22 20l-2.2.8L19 23l-.8-2.2L16 20l2.2-.8z"/>')
};
S.gLog = []; S.gSeen = 0; S.jDrawer = null; S.jDrawerNew = false;

// The student's semester in four steps, in plain words.
const STAGES = [
  {
    n: 1, week: 2, title: 'Pick your problem', action: 's_pitch', ms: ['s_pitch', 'f_scope', 'o_access'], items: ['c6', 'c10'],
    what: 'Choose one real problem in your family business that you can measure.',
    how: [
      'Talk to your family member about what is going wrong in the business.',
      'Write a short title and a 2–3 line problem with one number in it.',
      'Choose your subject area and how much access to the business you will need.',
      'Submit it. Your mentor approves it, and your family member agrees what data you may use.'
    ],
    example: '“WhatsApp catalogue for repeat saree buyers”: 65% of buyers stop replying after asking for a price.'
  },
  {
    n: 2, week: 7, title: 'Show your evidence', action: 's_mid', ms: ['s_mid', 'f_audit'], items: ['c1', 'c2'],
    what: 'Show what you have found so far, with real numbers.',
    how: [
      'Record the starting number for your problem (your “before” figure).',
      'Use 2–3 ideas from class to explain the problem, and note where they don’t fit.',
      'Upload your sheets or notes and write a short summary.',
      'Your mentor checks your method and data and gives feedback.'
    ],
    example: 'Starting sheet: 100 enquiries a month, 35 become orders (35%).'
  },
  {
    n: 3, week: 10, title: 'Try your fix', action: null, ms: ['o_pilot'], items: ['c3', 'c4', 'c11'],
    what: 'Try your solution in the business for 3–4 weeks and keep proof.',
    how: [
      'Agree a “stop” rule with your family member before you start.',
      'Try the change on one product or one group of customers.',
      'Keep proof: photos, bills, WhatsApp screenshots. Hide exact ₹ amounts.',
      'Your family member watches the trial and notes what they saw.'
    ],
    example: 'A bundle offer for 3 weeks, with orders tracked in a simple sheet.'
  },
  {
    n: 4, week: 14, title: 'Present and reflect', action: 's_defence', ms: ['s_defence', 'f_grade', 'o_verify'], items: ['c5', 'c7', 'c8', 'c9', 'c12', 'c13', 'c14'],
    what: 'Show the result, what you learned, and what should happen next.',
    how: [
      'Compare before and after (percentages are fine).',
      'Write a short handover: grow it, change it, or stop it.',
      'Write 150 words on where the textbook didn’t match real life.',
      'Present to the panel. Your mentor gives 70 marks and your family member 30.'
    ],
    example: 'Orders went from 35% to 41% of enquiries; next, try it on two more product lines.'
  }
];

const msOf = (d, key) => d.milestones.find(m => m.key === key);
const itemText = (id) => S.config.checklist.flatMap(g => g.items).find(i => i.id === id)?.text || id;

function stageState(st, d) {
  if (st.ms.every(k => msOf(d, k).status === 'done')) return 'done';
  if (st.action) {
    const a = msOf(d, st.action);
    if (a.status === 'overdue') return 'overdue';
    if (a.status === 'open') return 'now';
    return a.status === 'done' ? 'waiting' : 'later';
  }
  // Step 3 has no submission: it is live once the mid-point check-in is in.
  return msOf(d, 's_mid').status === 'done' ? 'now' : 'later';
}
function currentStage(d) {
  return STAGES.find(st => ['now', 'overdue'].includes(stageState(st, d))) || STAGES.find(st => stageState(st, d) !== 'done') || null;
}
const WAIT_TEXT = {
  f_scope: 'to approve your project', o_access: 'to agree what data you may use', f_audit: 'to review your evidence',
  o_pilot: 'to watch your trial', f_grade: 'to give your marks', o_verify: 'to confirm the result'
};
function waitingOn(st, d) {
  const who = { faculty: d.student.faculty.name, owner: d.student.owner.name };
  return st.ms.map(k => msOf(d, k)).filter(m => m.status !== 'done' && milestone(m.key).role !== 'student')
    .map(m => `${who[milestone(m.key).role]} ${WAIT_TEXT[m.key] || 'to respond'}`);
}
function dueText(st, state) {
  const w = S.config.currentWeek;
  if (state === 'done') return 'Done';
  if (state === 'overdue') return `Overdue · was due week ${st.week}`;
  if (state === 'waiting') return 'Submitted · waiting for others';
  if (st.week === w) return 'Due this week';
  if (st.week > w) return `Due week ${st.week} · in ${st.week - w} week${st.week - w === 1 ? '' : 's'}`;
  return `Week ${st.week}`;
}
const stateTone = (s) => ({ done: 'good', overdue: 'bad', now: 'now', waiting: 'wait', later: '' }[s]);

// ----- shared pieces
function lUpload(item, label = 'Upload a file') {
  return `<label class="lup" data-drop="${item}">${ICON.upload}<span>${esc(label)}</span><input type="file" multiple data-upload="${item}" accept="${FILE_EXT.map(e => '.' + e).join(',')}"></label><div class="upq" id="upq-${item}"></div>`;
}
function lFiles(files, d) {
  if (!files.length) return '';
  return `<ul class="lfiles">${files.map(f => {
    const ext = fileExt(f.name);
    return `<li><span class="ext x-${esc(ext)}">${esc(ext.toUpperCase())}</span>
      <a href="/api/files/${f.id}${VIEWABLE.includes(ext) ? '?view=1' : ''}" ${VIEWABLE.includes(ext) ? 'target="_blank" rel="noopener"' : 'download'}>${esc(f.name)}</a>
      <small>${esc(fmtSize(f.size))}</small>
      ${d.can.upload ? `<button type="button" class="lx" data-act="file-del" data-fid="${f.id}" aria-label="Remove ${esc(f.name)}" title="Remove">${ICON.x}</button>` : ''}</li>`;
  }).join('')}</ul>`;
}
function lItems(ids, d) {
  const map = Object.fromEntries(d.checklist.items.map(i => [i.id, i]));
  return `<div class="litems">${ids.map(id => {
    const st = map[id], files = d.files.filter(f => f.item_id === id);
    return `<div class="litem ${st.done ? 'done' : ''}" ${d.can.editChecklist ? `data-drop="${id}"` : ''}>
      <button type="button" class="check lcheck ${st.done ? 'on' : ''}" ${d.can.editChecklist ? `data-act="check" data-item="${id}"` : 'disabled'} aria-pressed="${st.done}" aria-label="Mark done: ${esc(itemText(id))}">${ICON.check}</button>
      <div class="lbody"><span>${esc(itemText(id))}</span>${st.evidence ? `<small class="lev">${ICON.link.replace('<svg', '<svg width="12" height="12"')}${esc(st.evidence)}</small>` : ''}${lFiles(files, d)}
        ${d.can.upload ? lUpload(id, files.length ? 'Add another file' : 'Upload a file') : ''}</div>
    </div>`;
  }).join('')}</div>`;
}
function lProposal(d) {
  const s = d.student;
  return `<form id="proposalForm" class="lform">
    <label><b>Project title</b><input type="text" id="pTitle" maxlength="160" value="${esc(s.project_title)}" placeholder="e.g. WhatsApp catalogue for repeat buyers"></label>
    <label><b>What is the problem?</b><small>Two or three lines, with one number if you can.</small><textarea id="pProblem" rows="3" maxlength="1500">${esc(s.problem)}</textarea></label>
    <label><b>Subject area</b><select id="pDomain"><option value="">Choose one</option>${S.config.domains.map(x => `<option ${s.domain === x.domain ? 'selected' : ''}>${esc(x.domain)}</option>`).join('')}</select></label>
    <fieldset><legend><b>How much access will you need?</b></legend>
      ${[1, 2, 3].map(n => { const t = S.config.tiers[n]; return `<label class="lradio"><input type="radio" name="tier" value="${n}" ${s.tier === n ? 'checked' : ''}><span><b>${esc(t.title.split(': ')[1])}</b><small>${esc(t.badge)}</small></span></label>`; }).join('')}
    </fieldset>
    <button class="lb" type="submit">${ICON.save}Save my proposal</button>
  </form>`;
}
function lAction(st, d) {
  const state = stageState(st, d);
  if (state === 'waiting') {
    const w = waitingOn(st, d);
    return `<div class="lwait">${ICON.check}<div><b>You have submitted this step.</b><span>Waiting for ${w.map(esc).join(' and ') || 'others'}.</span></div></div>`;
  }
  if (state === 'done') return `<div class="lwait ok">${ICON.check}<div><b>Step complete.</b></div></div>`;
  if (!st.action) {
    return `<div class="lwait">${ICON.info}<div><b>Nothing to submit here.</b><span>Upload your proof for this step as you go. ${esc(d.student.owner.name)} records the trial.</span></div></div>`;
  }
  if (state === 'later') return `<div class="lwait">${ICON.lock}<div><b>Opens later.</b><span>Finish the earlier steps first.</span></div></div>`;
  const s = d.student;
  if (st.action === 's_pitch') {
    const complete = s.project_title && s.problem && s.domain && s.tier;
    return `${d.can.editProposal ? lProposal(d) : ''}
      <div class="lsubmit">
        ${d.can.upload ? `${lFiles(d.files.filter(f => f.item_id === 's_pitch'), d)}${lUpload('s_pitch', 'Attach slides (optional)')}` : ''}
        <button class="lb primary" data-act="complete" data-key="s_pitch" ${complete ? '' : 'aria-disabled="true"'}>${ICON.send}Send to my mentor</button>
        ${complete ? '' : '<small>Fill in and save all four fields to send it.</small>'}
      </div>`;
  }
  return `<div class="lsubmit">
      <label class="lform"><b>${st.action === 's_mid' ? 'Short summary of what you found' : 'Note for the panel (optional)'}</b><textarea id="note-${st.action}" rows="3" maxlength="1000"></textarea></label>
      ${lFiles(d.files.filter(f => f.item_id === st.action), d)}${d.can.upload ? lUpload(st.action, 'Attach files') : ''}
      <button class="lb primary" data-act="complete" data-key="${st.action}">${ICON.send}${st.action === 's_mid' ? 'Submit my check-in' : 'Mark my presentation done'}</button>
    </div>`;
}
// ----- Polish (every screen): moving light border on the current step, spotlight cards, sliding tab pill.
const BEAM_SEL = ['.jstop.cur .jstopc', 'section.jnext', '.jcolb.todo .jcards > .jcard:first-child', '.jchip.hot', 'section.next', '.jtasks > .jtask:first-child'];
let lastPill = null;
function polishStudent() {
  document.body.classList.add('polish');
  BEAM_SEL.forEach(s => document.querySelectorAll(s).forEach(el => el.classList.add('beam')));
  // Sliding pill: starts where the last active tab was, glides to the new one.
  const bar = document.querySelector('.jtabs');
  const on = bar && bar.querySelector('a.on');
  if (bar && on) {
    bar.classList.add('pilled');
    const pill = document.createElement('span');
    pill.className = 'jpill'; pill.setAttribute('aria-hidden', 'true');
    bar.prepend(pill);
    const to = { x: on.offsetLeft, w: on.offsetWidth };
    const from = lastPill && lastPill.key === bar.className ? lastPill : to;
    pill.style.transition = 'none';
    pill.style.transform = `translateX(${from.x}px)`; pill.style.width = from.w + 'px';
    pill.getBoundingClientRect();
    pill.style.transition = '';
    pill.style.transform = `translateX(${to.x}px)`; pill.style.width = to.w + 'px';
    lastPill = { ...to, key: bar.className };
  }
}
// Spotlight that follows the pointer on cards (desktop only).
document.addEventListener('pointermove', (e) => {
  if (e.pointerType !== 'mouse' || !document.body.classList.contains('polish')) return;
  const c = e.target.closest && e.target.closest('.lite .lcard, .jstopc, .jcard, .jrow, .jtask, .jstu, .jstat, .si-acct, .panel, .kpi');
  if (!c) return;
  const r = c.getBoundingClientRect();
  c.style.setProperty('--mx', (e.clientX - r.left) + 'px');
  c.style.setProperty('--my', (e.clientY - r.top) + 'px');
  c.classList.add('spot');
}, { passive: true });

// ----- Back / forward inside the app (works with the browser's own buttons and Alt+Left / Alt+Right too).
JI.back = I('<path d="M15 18l-6-6 6-6"/>');
JI.fwd = I('<path d="M9 18l6-6-6-6"/>');
const HIST = { pos: Number(sessionStorage.getItem('histPos') || 0), max: Number(sessionStorage.getItem('histMax') || 0), dir: 0 };
function histMove() {
  if (HIST.dir) HIST.pos = Math.max(0, Math.min(HIST.max, HIST.pos + HIST.dir));
  else { HIST.pos += 1; HIST.max = HIST.pos; }
  HIST.dir = 0;
  sessionStorage.setItem('histPos', HIST.pos); sessionStorage.setItem('histMax', HIST.max);
}
const canBack = () => (window.navigation && 'canGoBack' in navigation) ? navigation.canGoBack : HIST.pos > 0;
const canFwd = () => (window.navigation && 'canGoForward' in navigation) ? navigation.canGoForward : HIST.pos < HIST.max;
const NAVBTNS = (cls = 'jhist') => `<span class="${cls}" role="group" aria-label="Page history">
  <button type="button" data-act="hist-back" title="Go back (Alt+←)" aria-label="Go back" ${canBack() ? '' : 'disabled'}>${JI.back}</button>
  <button type="button" data-act="hist-fwd" title="Go forward (Alt+→)" aria-label="Go forward" ${canFwd() ? '' : 'disabled'}>${JI.fwd}</button></span>`;
function histSync() {
  document.querySelectorAll('[data-act="hist-back"]').forEach(b => { b.disabled = !canBack(); });
  document.querySelectorAll('[data-act="hist-fwd"]').forEach(b => { b.disabled = !canFwd(); });
}

// ----- Reminders: a bell in every design, nudges from mentor / family, and deadlines for the phone calendar.
JI.bell = I('<path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>');
JI.calp = I('<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18M12 14v5M9.5 16.5h5"/>');
const STU_KEYS = ['s_pitch', 's_mid', 's_defence'];
const isStaff = () => S.me && S.me.role !== 'student';
const unseenNudges = (d) => (d?.nudges || []).filter(n => !n.seen_at);

function reminderItems() {
  const out = [], w = S.config.currentWeek;
  if (!S.me) return out;
  if (!isStaff()) {
    const d = S.detail;
    if (!d) return out;
    const id = d.student.id;
    unseenNudges(d).forEach(n => out.push({ tone: 'nudge', icon: JI.bell, title: `Reminder from ${n.name}`, sub: n.text, when: ago(n.at), seen: n.id }));
    const cur = currentStage(d);
    if (cur) {
      const st = stageState(cur, d);
      if (st === 'overdue') out.push({ tone: 'bad', icon: JI.path, title: `Step ${cur.n} is overdue`, sub: `${cur.title} was due in week ${cur.week}. Send it as soon as you can.`, href: `#/s/${id}/overview` });
      else if (st === 'now') out.push({ tone: cur.week - w <= 1 ? 'now' : 'info', icon: JI.path, title: `Step ${cur.n} · ${cur.title}`, sub: dueText(cur, st), href: `#/s/${id}/overview` });
      else if (st === 'waiting') out.push({ tone: 'info', icon: JI.path, title: `Step ${cur.n} is with others`, sub: `Waiting for ${waitingOn(cur, d).join(' and ')}.`, href: `#/s/${id}/overview` });
    }
    const todo = todoOpen(d).length;
    if (todo) out.push({ tone: 'now', icon: JI.todo, title: `${todo} thing${todo === 1 ? '' : 's'} to fix`, sub: 'From your feedback. Tick each one off when done.', href: `#/s/${id}/todo` });
    const next = STAGES.find(s => s !== cur && stageState(s, d) === 'later');
    if (next) out.push({ tone: 'info', icon: JI.cal, title: `Coming up: Step ${next.n}`, sub: `${next.title} · week ${next.week}`, href: `#/s/${id}/overview` });
    return out;
  }
  for (const s of S.students) {
    for (const k of s.myActions) {
      const over = s.overdue.includes(k), m = milestone(k);
      out.push({ tone: over ? 'bad' : 'now', icon: JI.path, title: (JOBS[k] && JOBS[k].title) || m.title, sub: `${s.name} · ${over ? `overdue, was due week ${m.week}` : m.week <= w ? 'due this week' : `due week ${m.week}`}`, href: `#/s/${s.id}/overview` });
    }
  }
  for (const s of S.students) {
    const late = s.overdue.filter(k => STU_KEYS.includes(k));
    if (!late.length || s.grade_state !== 'open') continue;
    const st = STAGES.find(x => x.action === late[0]);
    out.push({ tone: 'behind', icon: JI.bell, title: `${s.name} is behind`, sub: `Step ${st.n} · ${st.title} was due week ${st.week}.`, href: `#/s/${s.id}/overview`, remind: s.id, nudgedAt: s.nudgedAt });
  }
  return out;
}
const bellCount = () => reminderItems().filter(r => r.tone !== 'info').length + (S.notifs?.unread || 0);
const BELL = (cls = 'jbell') => {
  const n = bellCount();
  return `<button type="button" class="${cls}" data-act="bell" aria-haspopup="dialog" title="Reminders" aria-label="Reminders${n ? `, ${n} need attention` : ''}">${JI.bell}${n ? `<b>${n > 9 ? '9+' : n}</b>` : ''}</button>`;
};

function openBell(btn) {
  const items = reminderItems();
  const vw = innerWidth, w = Math.min(380, vw - 16), r = btn.getBoundingClientRect();
  const left = Math.max(8, Math.min(r.right - w, vw - w - 8));
  const below = r.top < innerHeight / 2;
  const pos = below ? `top:${r.bottom + 8}px` : `bottom:${innerHeight - r.top + 8}px`;
  const room = Math.max(220, (below ? innerHeight - r.bottom : r.top) - 20);
  const recent = (at) => at && Date.now() - new Date(at).getTime() < 12 * 3600 * 1000;
  const row = (it) => {
    const inner = `<i class="rm-ic">${it.icon}</i><span class="rm-t"><b>${esc(it.title)}</b><small>${esc(it.sub)}</small>${it.when ? `<em>${esc(it.when)}</em>` : ''}</span>`;
    const tail = it.seen ? `<button type="button" class="lb sm" data-rm="seen" data-id="${it.seen}">Got it</button>`
      : it.remind ? (recent(it.nudgedAt) ? `<span class="rm-sent">${ICON.check}Reminded</span>` : `<button type="button" class="lb sm primary" data-rm="remind" data-id="${it.remind}">Remind</button>`) : '';
    return `<li class="rm ${it.tone}">${it.href && !it.seen ? `<a href="${it.href}" data-rm="go">${inner}</a>` : `<div>${inner}</div>`}${tail}</li>`;
  };
  const notifs = S.notifs?.items || [];
  const notifHtml = notifs.length ? `<div style="border-bottom:1px solid #e2e8f2">
    <div style="display:flex;justify-content:space-between;align-items:center;padding:8px 14px;background:#f8faff">
      <b style="font-size:12px;text-transform:uppercase;letter-spacing:.04em;color:#475569">Notifications (${S.notifs.unread} unread)</b>
      ${S.notifs.unread ? '<button type="button" class="lb sm" data-rm="readall">Mark all read</button>' : ''}
    </div>
    <ul class="fs-notif-list">${notifs.slice(0, 8).map(n => `<li class="${n.read_at ? '' : 'unread'}"><b>${esc(n.title)}</b><small>${esc(n.body || '')} · ${esc(ago(n.at))}</small></li>`).join('')}</ul>
  </div>` : '';
  overlay.innerHTML = `<div class="acct-scrim" data-close="1"></div>
    <div class="bell-pop lite" role="dialog" aria-label="Reminders" style="left:${left}px;width:${w}px;${pos};max-height:${room}px">
      <header><b>Inbox & Reminders</b><small>Week ${S.config.currentWeek} of ${S.config.totalWeeks}</small></header>
      ${notifHtml}
      ${items.length ? `<ul>${items.map(row).join('')}</ul>` : `<div class="rm-empty">${ICON.check}<span><b>You are all caught up</b><small>Nothing needs you right now.</small></span></div>`}
      <footer><button type="button" class="lb sm" data-rm="ics">${JI.calp}Add deadlines to my calendar</button></footer>
    </div>`;
  const close = () => { overlay.innerHTML = ''; document.removeEventListener('keydown', key); btn.focus?.(); };
  const key = (e) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', key);
  (overlay.querySelector('[data-rm]') || overlay.querySelector('.bell-pop')).focus?.();
  overlay.onclick = async (e) => {
    if (e.target.dataset.close) return close();
    const b = e.target.closest('[data-rm]');
    if (!b) return;
    const a = b.dataset.rm;
    if (a === 'go') return close();
    if (a === 'readall') { await api('POST', '/api/notifications/read', {}); await loadNotifs(); close(); animate = false; return render(); }
    if (a === 'ics') { downloadIcs(); return; }
    if (a === 'seen') { close(); return mutate('PUT', `/api/students/${S.detail.student.id}/nudges/${b.dataset.id}/seen`, null, 'Reminder cleared'); }
    if (a === 'remind') { close(); return remindDialog(Number(b.dataset.id)); }
  };
}

function remindDraft(s, d) {
  const first = s.name.split(' ')[0];
  const late = (s.overdue || []).find(k => STU_KEYS.includes(k));
  const st = late ? STAGES.find(x => x.action === late) : d && currentStage(d);
  const sign = firstNameOf(S.me.name);
  if (late) return `Hi ${first}, a quick reminder: Step ${st.n} · ${st.title} was due in week ${st.week}. Please send it this week, or message me if you are stuck. ${sign}`;
  if (st) return `Hi ${first}, a quick reminder to keep going with Step ${st.n} · ${st.title} (due week ${st.week}). Message me if you need help. ${sign}`;
  return `Hi ${first}, a quick reminder to check your project page this week. ${sign}`;
}
function remindDialog(id) {
  const s = S.students.find(x => x.id === id) || (S.detail && S.detail.student.id === id ? S.detail.student : null);
  if (!s) return;
  const first = s.name.split(' ')[0];
  overlay.innerHTML = `<div class="scrim" data-close="1"><div class="dialog" role="dialog" aria-modal="true" aria-labelledby="rmT">
    <div class="dh"><span class="label">Reminder</span><h3 id="rmT">Remind ${esc(first)}</h3></div>
    <div class="db"><p style="margin:8px 0 10px">${esc(first)} will see this at the top of their project page until they tap "Got it".</p>
      <label class="sr" for="rmText">Reminder text</label><textarea id="rmText" class="rm-text" rows="4" maxlength="400">${esc(remindDraft(s, S.detail && S.detail.student.id === id ? S.detail : null))}</textarea></div>
    <div class="df"><button class="btn" data-r="0">Cancel</button><button class="btn primary" data-r="1">${JI.bell}Send reminder</button></div>
  </div></div>`;
  const ta = overlay.querySelector('#rmText');
  ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length);
  const done = () => { overlay.innerHTML = ''; document.removeEventListener('keydown', key); };
  const key = (e) => { if (e.key === 'Escape') done(); };
  document.addEventListener('keydown', key);
  overlay.onclick = async (e) => {
    const b = e.target.closest('[data-r]');
    if (!b) { if (e.target.dataset.close) done(); return; }
    if (b.dataset.r === '0') return done();
    if (!ta.value.trim()) return ta.focus();
    b.classList.add('busy'); b.disabled = true;
    try {
      const res = await api('POST', `/api/students/${id}/nudge`, { text: ta.value });
      done();
      if (S.detail && S.detail.student.id === id) S.detail = res;
      await loadStudents(); animate = false; await render();
      toast(`Reminder sent to ${first}`);
    } catch (err) { b.classList.remove('busy'); b.disabled = false; toast(err.message, 'err'); }
  };
}

function nudgeBanner(d) {
  if (!d || isStaff()) return '';
  const n = unseenNudges(d)[0];
  if (!n) return '';
  return `<div class="nudge-ban" role="status"><i>${JI.bell}</i><span><small>Reminder from ${esc(n.name)} · ${esc(ago(n.at))}</small><b>${esc(n.text)}</b></span>
    <button type="button" class="lb sm" data-act="nudge-seen" data-id="${n.id}">Got it</button></div>`;
}
function remindBtn(d) {
  return d && d.can.nudge ? `<button type="button" class="lb sm" data-act="remind" data-id="${d.student.id}">${JI.bell}Remind ${esc(d.student.name.split(' ')[0])}</button>` : '';
}

// Deadlines as an .ics file: phones and Outlook then alert two days before and on the day.
function termMonday() {
  const t = new Date(); t.setHours(0, 0, 0, 0);
  t.setDate(t.getDate() - ((t.getDay() + 6) % 7) - (S.config.currentWeek - 1) * 7);
  return t;
}
function downloadIcs() {
  const mon = termMonday(), pad = (n) => String(n).padStart(2, '0');
  const ymd = (dt) => `${dt.getFullYear()}${pad(dt.getMonth() + 1)}${pad(dt.getDate())}`;
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const esc2 = (s) => String(s).replace(/[\\;,]/g, (c) => '\\' + c).replace(/\n/g, '\\n');
  const role = S.me.role;
  let evs = S.config.milestones.filter(m => m.role === role);
  if (role === 'student' && S.detail) evs = evs.filter(m => msOf(S.detail, m.key).status !== 'done');
  if (role === 'student' && S.detail && msOf(S.detail, 'o_pilot').status !== 'done') evs.push({ key: 'trial', week: 10, title: 'Finish your trial (Step 3)', desc: 'Your family member watches the trial and records what they saw.' });
  const who = role === 'student' ? '' : ` (${S.students.length === 1 ? S.students[0].name : S.students.length + ' students'})`;
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//JAIN//Family Business Project//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:Family Business Project'];
  evs.sort((a, b) => a.week - b.week).forEach(m => {
    const day = new Date(mon); day.setDate(mon.getDate() + (m.week - 1) * 7 + 4);
    const nxt = new Date(day); nxt.setDate(day.getDate() + 1);
    lines.push('BEGIN:VEVENT', `UID:fbp-${S.me.id}-${m.key}@jain`, `DTSTAMP:${stamp}`, `DTSTART;VALUE=DATE:${ymd(day)}`, `DTEND;VALUE=DATE:${ymd(nxt)}`,
      `SUMMARY:${esc2('Due: ' + m.title + who)}`, `DESCRIPTION:${esc2((m.desc || '') + '\nWeek ' + m.week + ' of the family business project. Date worked out from the current week, so check the project page if the plan changes.')}`,
      'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc2(m.title + ' is due in 2 days')}`, 'TRIGGER:-P2D', 'END:VALARM',
      'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc2(m.title + ' is due today')}`, 'TRIGGER:PT9H', 'END:VALARM', 'END:VEVENT');
  });
  lines.push('END:VCALENDAR');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([lines.join('\r\n')], { type: 'text/calendar' }));
  a.download = 'family-business-project-deadlines.ics';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  toast(evs.length ? `${evs.length} deadline${evs.length === 1 ? '' : 's'} saved. Open the file to add them to your calendar.` : 'No deadlines left to add', evs.length ? 'ok' : 'info');
}

// ----- Welcome tour: a short spotlight walk-through, once per person (replay from the account menu).
const TOUR_KEY = () => 'tourSeen:' + S.me.id;
const tourStops = () => {
  const me = S.me, first = firstNameOf(me.name), role = me.role;
  const NAV = ['.jtabs', '.jside nav', '.side nav'];
  const FEED = ['.ltodo-ban', 'a[href$="/todo"]', '.ltodos'];
  const BELLS = { sel: ['[data-act="bell"]'], title: 'Reminders', body: role === 'student' ? 'The bell shows what is due soon and reminders from your mentor. You can also add every deadline to your phone calendar from here.' : 'The bell lists what is waiting on you and who is behind. Send a reminder in one tap, or add your deadlines to your calendar.' };
  const ACCT = { sel: ['[data-act="acct"]'], title: 'Your account', body: 'Switch account or sign out here. You can also replay this tour from this menu any time.' };
  if (role === 'student') {
    const name = S.students[0]?.business_name;
    return [
      { title: `Welcome, ${first} 👋`, body: `This is your family business project${name ? ` for <b>${esc(name)}</b>` : ''}. It has <b>4 steps over 14 weeks</b>. Here is a 30-second look around.` },
      { sel: ['.jstop.cur .jsh', '.jcolb.todo', 'section.next', '.jgreet', '.jchips'], title: 'Your next job is always here', body: 'Open it to see what to do, a worked example, ready-made templates, and what to submit.' },
      { sel: FEED, title: 'Feedback to fix', body: 'When your mentor or family member asks for a change, it appears as a to-do. Tick it off when it is done, and they will see it.' },
      { sel: NAV, title: 'Everything else', body: '<b>Messages</b> to talk to your mentor and family member. <b>Marks</b> appear once your mentor releases them.' },
      BELLS, ACCT,
      { title: 'You are ready', body: 'Do one step at a time. Your work saves as you go, and nothing is final until you send it.', end: 'Start my next step' }
    ];
  }
  if (role === 'faculty') return [
    { title: `Welcome, ${first}`, body: `You mentor <b>${S.students.length} student${S.students.length === 1 ? '' : 's'}</b>. Each one works with a family member on a real problem in their business. Here is a quick look around.` },
    { sel: ['.jtasks', '.jcolb.todo', '.kpis'], title: 'What needs you', body: 'Approvals, reviews and marking waiting on you, with anything overdue first.' },
    { sel: ['.jstus', '.jtbl', 'table', '.jchips'], title: 'Your students', body: 'Everyone, and how far along they are. Click a name to open their project.' },
    { title: 'Inside a project', body: 'Use the <b>Feedback</b> tab to give a student to-dos. Your approval and review notes are added there automatically, and you see when each one is done.' },
    BELLS, ACCT,
    { title: 'That is it', body: 'Students cannot see marks until you release them.', end: 'Got it' }
  ];
  const stu = S.students.map(s => firstNameOf(s.name)).join(' and ');
  return [
    { title: `Welcome, ${first}`, body: `You are helping <b>${esc(stu || 'your student')}</b> with a project in your family business. Your part is short: about three check-ins over the term.` },
    { sel: ['.jstop.cur', '.jcolb.todo', '.jtasks', 'aside.jcol', 'section.next', '.jpath', '.jchips'], title: 'Your jobs', body: 'Agree what information the student may use, watch the trial, and give your marks at the end. Each one is a short form.' },
    { sel: FEED, title: 'Ask for changes', body: `Add a to-do for ${esc(stu || 'the student')} in <b>Feedback</b>. You will see when it is done.` },
    BELLS, ACCT,
    { title: 'Thank you', body: 'Your view of the business makes this project real.', end: 'Got it' }
  ];
};

let tourOn = null;
function startTour(force = false) {
  if (!S.me || tourOn) return;
  if (!force && localStorage.getItem(TOUR_KEY())) return;
  localStorage.setItem(TOUR_KEY(), '1');
  const root = document.createElement('div');
  root.className = 'tour lite';
  root.innerHTML = '<div class="tour-block"></div><div class="tour-hole"></div><div class="tour-card" role="dialog" aria-modal="true" aria-labelledby="tourT" tabindex="-1"></div>';
  document.body.appendChild(root);
  const hole = root.querySelector('.tour-hole'), card = root.querySelector('.tour-card');
  const prevFocus = document.activeElement;
  let i = 0, target = null;
  const find = (st) => (st.sel || []).map(s => [...document.querySelectorAll(s)].find(e => e.getBoundingClientRect().width > 0)).find(Boolean) || null;
  const stops = tourStops().filter(st => !st.sel || find(st));
  const place = () => {
    const vw = innerWidth, vh = innerHeight, cw = Math.min(360, vw - 24);
    card.style.width = cw + 'px';
    if (!target) {
      root.classList.add('mid'); hole.style.cssText = '';
      card.style.left = (vw - cw) / 2 + 'px'; card.style.top = Math.max(12, (vh - card.offsetHeight) / 2) + 'px';
      return;
    }
    root.classList.remove('mid');
    const r = target.getBoundingClientRect(), pad = 6;
    const top = Math.max(4, r.top - pad), left = Math.max(4, r.left - pad);
    const h = Math.min(r.bottom + pad, vh - 4, top + Math.max(120, vh * .42)) - top, w = Math.min(r.right + pad, vw - 4) - left;
    Object.assign(hole.style, { top: top + 'px', left: left + 'px', width: w + 'px', height: h + 'px' });
    const ch = card.offsetHeight, gap = 14;
    let y = top + h + gap, x = left + w / 2 - cw / 2;
    if (y + ch > vh - 12) y = top - gap - ch;
    if (y < 12) {
      y = Math.max(12, Math.min(top, vh - ch - 12));
      if (left + w + gap + cw < vw - 12) x = left + w + gap;
      else if (left - gap - cw > 12) x = left - gap - cw;
      else y = Math.max(12, vh - ch - 12);
    }
    card.style.top = y + 'px';
    card.style.left = Math.max(12, Math.min(x, vw - cw - 12)) + 'px';
  };
  const show = (n, dir = 1) => {
    i = n;
    const st = stops[i];
    target = st.sel ? find(st) : null;
    const last = i === stops.length - 1;
    card.innerHTML = `<div class="tour-top"><span class="tour-n">${i + 1} of ${stops.length}</span><button type="button" class="tour-x" data-t="skip" aria-label="Close the tour">${ICON.x}</button></div>
      <h3 id="tourT">${esc(st.title)}</h3><p>${st.body}</p>
      <div class="tour-dots">${stops.map((_, k) => `<i class="${k === i ? 'on' : ''}"></i>`).join('')}</div>
      <div class="tour-btns">${i ? '<button type="button" class="lb sm" data-t="back">Back</button>' : '<button type="button" class="lb sm ghost" data-t="skip">Skip tour</button>'}
        <button type="button" class="lb primary sm" data-t="${last ? 'end' : 'next'}">${esc(last ? st.end || 'Done' : i ? 'Next' : 'Show me')}</button></div>`;
    if (target) { const r = target.getBoundingClientRect(); const inView = r.top >= 0 && r.bottom <= innerHeight - 20 && (r.top >= 80 || getComputedStyle(target.closest('header, aside, nav, .jside, .side') || target).position !== 'static'); if (!inView) scrollBy({ top: r.top - (r.height > innerHeight * .42 ? 110 : (innerHeight - r.height) / 2 - 60), behavior: REDUCED.matches ? 'auto' : 'smooth' }); }
    place(); setTimeout(place, 380);
    card.focus();
  };
  const close = (go) => {
    tourOn = null; root.remove();
    removeEventListener('resize', place); removeEventListener('scroll', place, true); document.removeEventListener('keydown', key, true);
    if (go && S.me.role === 'student') document.querySelector('.jstop.cur .jsh, .jcolb.todo .jcard, section.next textarea, .jgreet ~ * a.lb, .jchip.hot')?.focus();
    else prevFocus?.focus?.();
  };
  const key = (e) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
    else if (e.key === 'ArrowRight' && i < stops.length - 1) show(i + 1, 1);
    else if (e.key === 'ArrowLeft' && i > 0) show(i - 1, -1);
    else if (e.key === 'Tab') { const f = [...card.querySelectorAll('button')]; const k = f.indexOf(document.activeElement); e.preventDefault(); f[(k + (e.shiftKey ? f.length - 1 : 1)) % f.length].focus(); }
  };
  card.onclick = (e) => {
    const t = e.target.closest('[data-t]')?.dataset.t;
    if (t === 'next') show(i + 1, 1); else if (t === 'back') show(i - 1, -1);
    else if (t === 'skip') close(); else if (t === 'end') close(true);
  };
  addEventListener('resize', place); addEventListener('scroll', place, true); document.addEventListener('keydown', key, true);
  tourOn = { close };
  show(0); setTimeout(() => root.classList.add('in'), 20);
}

// ----- Feedback to-do list: mentor / family feedback the student ticks off.
JI.todo = I('<path d="M10 6h11M10 12h11M10 18h11"/><path d="m3 6 1.5 1.5L7 5M3 12l1.5 1.5L7 11M3 18l1.5 1.5L7 17"/>');
S.todoEdit = null;
const TODO_SRC = { 'ms:f_scope': 'Project approval', 'ms:f_audit': 'Evidence review', 'ms:o_pilot': 'Trial observation', changes: 'Sent back for changes', manual: 'Added as a to-do' };
const todoOpen = (d) => (d.todos || []).filter(t => !t.done_at);

function lTodos(d) {
  const all = d.todos || [], open = todoOpen(d), done = all.filter(t => t.done_at);
  const stu = S.me.role === 'student', first = d.student.name.split(' ')[0];
  const canDel = (t) => d.can.addTodo && (S.me.role === 'faculty' || S.me.role === 'admin' || t.name === S.me.name);
  const item = (t) => {
    const editing = stu && S.todoEdit === t.id && !t.done_at;
    return `<li class="ltodo ${t.done_at ? 'done' : ''} ${editing ? 'edit' : ''}">
      <button type="button" class="check lcheck ${t.done_at ? 'on' : ''}" ${stu && d.can.tickTodo ? `data-act="${t.done_at ? 'todo-undo' : 'todo-start'}" data-tid="${t.id}"` : 'disabled'}
        aria-pressed="${!!t.done_at}" aria-label="${t.done_at ? 'Done. Click to reopen' : 'Mark done'}: ${esc(t.text.slice(0, 60))}">${ICON.check}</button>
      <div class="ltodo-b">
        <p>${esc(t.text)}</p>
        <small>${t.name ? `${esc(t.name)} · ` : ''}${esc(TODO_SRC[t.source] || 'Feedback')} · ${esc(ago(t.at))}</small>
        ${t.done_at ? `<small class="ltodo-ok">${ICON.check}Done ${esc(ago(t.done_at))}${t.done_note ? ` · “${esc(t.done_note)}”` : ''}</small>` : ''}
        ${editing ? `<div class="ltodo-f">
          <label class="lform"><b>What did you do? <span>(optional)</span></b><textarea id="todoNote" rows="2" maxlength="500" placeholder="e.g. Added a control group to the trial tracker"></textarea></label>
          <div class="lbtns"><button type="button" class="lb primary sm" data-act="todo-done" data-tid="${t.id}">${ICON.check}Mark done</button><button type="button" class="lb sm" data-act="todo-cancel">Cancel</button></div>
          <small>Your mentor and family member will see this in Messages.</small></div>` : ''}
      </div>
      ${canDel(t) ? `<button type="button" class="lx" data-act="todo-del" data-tid="${t.id}" aria-label="Remove this to-do" title="Remove">${ICON.x}</button>` : ''}
    </li>`;
  };
  const head = stu
    ? (open.length ? `<h3>${open.length} thing${open.length === 1 ? '' : 's'} to fix</h3><p class="lsub">Feedback from your mentor and family member. Tick each one off when it is done.</p>`
      : `<h3>Nothing to fix right now</h3><p class="lsub">When your mentor or family member asks for a change, it appears here as a to-do.</p>`)
    : `<h3>Feedback for ${esc(first)}</h3><p class="lsub">${open.length ? `${open.length} still open` : 'Nothing open'}${done.length ? ` · ${done.length} done` : ''}. Your approval and review notes are added here automatically.</p>${remindBtn(d) ? `<div class="lbtns ltodo-rm">${remindBtn(d)}</div>` : ''}`;
  return `<section class="lcard ltodos">${head}
    ${open.length ? `<ul class="ltodo-l">${open.map(item).join('')}</ul>` : (stu ? `<div class="ltodo-empty">${ICON.check}<span>All clear. Well done.</span></div>` : '')}
    ${d.can.addTodo ? `<form id="todoForm" class="ltodo-add"><label class="sr" for="todoText">New to-do for ${esc(first)}</label>
      <input id="todoText" type="text" maxlength="500" placeholder="Something ${esc(first)} should fix or do…" autocomplete="off">
      <button class="lb primary sm" type="submit">${ICON.send}Add</button></form>` : ''}
    ${done.length ? `<details class="ltodo-donel" ${open.length ? '' : 'open'}><summary>Done (${done.length})</summary><ul class="ltodo-l">${done.map(item).join('')}</ul></details>` : ''}
  </section>`;
}
function todoBanner(d) { return nudgeBanner(d) + todoBanner0(d); }
function todoBanner0(d) {
  const open = todoOpen(d);
  if (S.me.role !== 'student' || !open.length) return '';
  const who = [...new Set(open.map(t => t.name).filter(Boolean))].join(' and ');
  return `<a class="ltodo-ban" href="#/s/${d.student.id}/todo"><span class="ltodo-n">${open.length}</span>
    <span><b>${open.length} thing${open.length === 1 ? '' : 's'} to fix from your feedback</b><small>${who ? `From ${esc(who)}. ` : ''}Tick each one off when it is done.</small></span>${ICON.arrow}</a>`;
}
async function todoAct(act, el) {
  const sid = S.detail?.student.id, tid = el.dataset.tid;
  if (act === 'todo-start') {
    S.todoEdit = Number(tid); animate = false; await render();
    document.getElementById('todoNote')?.focus();
    return;
  }
  if (act === 'todo-cancel') { S.todoEdit = null; animate = false; return render(); }
  if (act === 'todo-done') {
    const note = document.getElementById('todoNote')?.value || '';
    S.todoEdit = null;
    const ok = await mutate('PUT', `/api/students/${sid}/todos/${tid}`, { done: true, note }, 'Ticked off · your mentor can see it', el);
    if (ok && !todoOpen(S.detail).length) celebrate('All feedback done!', 'Nothing left to fix.');
    return ok;
  }
  if (act === 'todo-undo') return mutate('PUT', `/api/students/${sid}/todos/${tid}`, { done: false }, 'Reopened', el);
  if (act === 'todo-del') {
    if (!await confirmDialog({ label: 'To-do', title: 'Remove this to-do?', body: 'The student will no longer see it.', ok: 'Remove', tone: 'primary' })) return;
    return mutate('DELETE', `/api/students/${sid}/todos/${tid}`, null, 'To-do removed', el);
  }
}

// ----- Examples and templates for each student step.
// Worked examples use a made-up business (Kumar Sweets) so no student's own project is shown.
const KIT = {
  1: {
    lead: 'A good project idea is small, real and has one number in it.',
    example: {
      title: 'Kumar Sweets, Mysuru · Subject: Marketing',
      parts: [
        ['Project title', 'Pre-orders on WhatsApp for festival sweet boxes'],
        ['The problem', 'During Diwali week about 40% of walk-in customers leave without buying because the queue is over 25 minutes. Last year we also threw away about 18 kg of unsold sweets each day.'],
        ['Why it matters', 'Lost sales on the busiest days of the year, and waste that cuts the margin.'],
        ['Subject area', 'Marketing (with some Operations)'],
        ['Access needed', 'Level 2: daily sales book for the last two festivals, and the shop’s WhatsApp number. No bank or tax records.']
      ],
      why: 'It names one problem, gives a number (40%, 18 kg), and asks only for the access it needs.'
    },
    templates: [
      { id: 'pitch-problem', label: 'Problem statement', fill: 'pProblem', kind: 'text',
        body: 'In [business name], [what goes wrong] happens [how often / how much: a number].\nThis costs the business [lost sales, time, waste, money].\nBy week 12 I want to [your goal, with a number], by trying [your idea in a few words].' },
      { id: 'family-questions', label: 'Questions to ask your family member', kind: 'txt', file: 'questions-for-my-family-member.txt',
        body: 'QUESTIONS TO ASK YOUR FAMILY MEMBER (about 20 minutes)\n\n1. What is the one thing that annoys you most in the business right now?\n2. When does it happen? How often? Can we count it?\n3. What have you already tried? What happened?\n4. Which records do we keep (sales book, Tally, WhatsApp, stock register)?\n5. Which records am I allowed to look at? Which must stay private?\n6. If I fixed this, how would you know it worked?\n7. Is there a small budget I could use for a trial? How much?\n8. Who else in the business should I talk to?\n\nNotes:\n' }
    ]
  },
  2: {
    lead: 'Your check-in shows the starting number, where it came from, and the class ideas you used.',
    example: {
      title: 'Kumar Sweets · mid-point check-in',
      parts: [
        ['Starting number', 'Diwali week last year: 1,240 walk-ins, 744 bought (60%). Average wait 27 minutes at peak.'],
        ['Where it came from', 'Daily sales book (photos uploaded), plus my own count of walk-ins for 3 evenings.'],
        ['Class ideas used', '1) Queueing / capacity from Operations: the counter serves 2 people a minute, but 4 arrive.\n2) Customer journey map: most drop-off happens at “wait in line”.\n3) Where theory didn’t fit: regular customers will not pre-pay online; they trust a phone call.'],
        ['Next', 'Trial a WhatsApp pre-order list with pay-at-pickup for 3 weeks.']
      ],
      why: 'Every claim has a source, the number is clear, and it says honestly where the textbook did not fit.'
    },
    templates: [
      { id: 'mid-summary', label: 'Check-in summary', fill: 'note-s_mid', kind: 'text',
        body: 'Starting number: [your “before” figure, with the period it covers]\nWhere it came from: [sales book / Tally / WhatsApp / my own count]\nClass idea 1: [name] — how it explains the problem\nClass idea 2: [name] — how it explains the problem\nWhere theory did not fit: [one honest line]\nWhat I will try next: [your fix]' },
      { id: 'baseline-sheet', label: 'Starting-numbers sheet', kind: 'csv', file: 'starting-numbers-sheet.csv',
        body: 'Date,Day,What I counted,Count,Out of (total),Percent,Where the number came from,Notes\n2025-07-01,Mon,Enquiries that became orders,7,20,=D2/E2,WhatsApp chat,example row: delete me\n' }
    ]
  },
  3: {
    lead: 'Plan the trial before you start, agree a stop rule, and record the same numbers every day.',
    example: {
      title: 'Kumar Sweets · trial plan',
      parts: [
        ['What we will try', 'WhatsApp pre-order list for 10 best-selling boxes. Customers pick up from a separate counter.'],
        ['Who and how long', 'Regular customers only, 3 weeks, from the 1st to the 21st.'],
        ['Stop rule', 'Stop if more than 10% of pre-orders are not picked up in the first week.'],
        ['What we record each day', 'Pre-orders, pick-ups, walk-in sales, waste in kg, average wait.'],
        ['Proof we keep', 'Photos of the pre-order list (names hidden), daily sales book, waste log.']
      ],
      why: 'It is small, time-boxed, has a clear stop rule, and the same numbers are tracked every day.'
    },
    templates: [
      { id: 'trial-plan', label: 'Trial plan and stop rule', kind: 'txt', file: 'trial-plan.txt',
        body: 'TRIAL PLAN\n\nWhat I will try:\nOn which product / customers:\nStart date:            End date:\nBudget agreed (if any):\n\nSTOP RULE (agreed with my family member before starting)\nWe stop the trial if:\n\nWhat I will record every day:\n1.\n2.\n3.\n\nProof I will keep (hide names and exact ₹ amounts):\n\nAgreed by (family member):            Date:\n' },
      { id: 'trial-tracker', label: 'Daily trial tracker', kind: 'csv', file: 'trial-tracker.csv',
        body: 'Date,Trial group or normal,Customers / enquiries,Orders,Percent,Problems seen,Proof file name,Notes\n2025-08-01,Trial,20,9,=D2/C2,,photo-01.jpg,example row: delete me\n' }
    ]
  },
  4: {
    lead: 'Show before and after, say what should happen next, and reflect honestly.',
    example: {
      title: 'Kumar Sweets · result and handover',
      parts: [
        ['Before vs after', 'Walk-ins who bought: 60% → 71%. Peak wait: 27 → 16 minutes. Waste: 18 kg → 11 kg a day.'],
        ['Decision', 'GROW IT: use pre-orders for all festival weeks; add a pick-up time slot.'],
        ['Handover note', 'Owner: Mr Kumar. Run the list from the shop phone. Close pre-orders 2 days before. Check the waste log each evening.'],
        ['Reflection (extract)', 'The textbook said customers prefer paying online first, but our regulars would only pay at pickup. Trust mattered more than convenience…']
      ],
      why: 'Numbers are compared fairly, the decision is clear, and the reflection names a real gap between theory and practice.'
    },
    templates: [
      { id: 'handover', label: 'Handover note for the panel', fill: 'note-s_defence', kind: 'text',
        body: 'Before: [number]   After: [number]   Change: [+/- %]\nDecision: GROW IT / CHANGE IT / STOP IT, because [reason]\nWho will run it next: [name]\nThree steps for them: 1) … 2) … 3) …\nWhat to watch out for: [risk]' },
      { id: 'reflection', label: '150-word reflection', kind: 'txt', file: 'reflection-150-words.txt',
        body: 'REFLECTION (about 150 words)\n\nWhat the textbook / class said:\n\nWhat actually happened in our business:\n\nWhy I think they were different:\n\nWhat I would do differently next time:\n\nOne skill I improved, with an example:\n' },
      { id: 'slides', label: 'Presentation outline (6 slides)', kind: 'txt', file: 'presentation-outline.txt',
        body: 'PRESENTATION OUTLINE · 6 slides, about 8 minutes\n\n1. The business and the problem (one number)\n2. What I found: starting numbers and class ideas\n3. What I tried, and the stop rule\n4. Before vs after (one clear chart)\n5. Decision and handover: grow, change or stop\n6. What I learned, and what the textbook missed\n\nBring: your evidence files, and your family member’s note.\n' }
    ]
  }
};

function lKit(st, open = false) {
  const k = KIT[st.n];
  if (!k) return '';
  const ex = k.example;
  open = open || S.kitOpen === st.n;
  return `<details class="lkit" ${open ? 'open' : ''}>
    <summary>${JI.spark}<span>See an example and get a template</span></summary>
    <p class="lkit-lead">${esc(k.lead)}</p>
    <div class="lkit-ex"><span class="lkit-tag">Example · made-up business</span><b>${esc(ex.title)}</b>
      <dl>${ex.parts.map(([h, v]) => `<dt>${esc(h)}</dt><dd>${esc(v).replace(/\n/g, '<br>')}</dd>`).join('')}</dl>
      <p class="lkit-why">${ICON.check}<span><b>Why it is good:</b> ${esc(ex.why)}</span></p></div>
    <div class="lkit-tpls"><span class="lkit-tag">Templates</span>
      ${k.templates.map(t => `<div class="lkit-tpl">
        <span class="lkit-ic">${t.kind === 'csv' ? '▦' : t.kind === 'txt' ? '¶' : '✎'}</span>
        <span class="lkit-l"><b>${esc(t.label)}</b><small>${t.kind === 'csv' ? 'Spreadsheet · opens in Excel or Google Sheets' : t.kind === 'txt' ? 'Text file to fill in' : 'Fill-in text'}</small></span>
        <span class="lkit-b">
          ${t.fill ? `<button type="button" class="lb sm" data-act="tpl-use" data-tpl="${st.n}:${t.id}">Use it</button>` : ''}
          ${t.file ? `<button type="button" class="lb sm" data-act="tpl-get" data-tpl="${st.n}:${t.id}">${ICON.download}Download</button>` : `<button type="button" class="lb sm" data-act="tpl-copy" data-tpl="${st.n}:${t.id}">Copy</button>`}
        </span></div>`).join('')}
    </div></details>`;
}
const tplOf = (ref) => { const [n, id] = ref.split(':'); return KIT[n]?.templates.find(t => t.id === id); };
async function useTemplate(act, ref) {
  const t = tplOf(ref);
  if (!t) return;
  if (act === 'tpl-get') {
    const blob = new Blob([(t.kind === 'csv' ? '\ufeff' : '') + t.body], { type: t.kind === 'csv' ? 'text/csv;charset=utf-8' : 'text/plain;charset=utf-8' });
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: t.file });
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    return toast(`Downloaded ${t.file}`, 'info');
  }
  if (act === 'tpl-copy') {
    try { await navigator.clipboard.writeText(t.body); toast('Template copied. Paste it where you need it.', 'info'); }
    catch { toast('Could not copy. Select the text and copy it yourself.', 'info'); }
    return;
  }
  const box = document.getElementById(t.fill);
  if (!box) return toast('Open the step’s form first, then use the template.', 'info');
  if (box.value.trim() && !await confirmDialog({ label: 'Template', title: 'Replace what you wrote?', body: 'The box already has text. The template will replace it.', ok: 'Replace', tone: 'primary' })) return;
  box.value = t.body;
  box.dispatchEvent(new Event('input', { bubbles: true }));
  box.scrollIntoView({ behavior: 'smooth', block: 'center' });
  box.focus();
  const m = box.value.indexOf('['); if (m >= 0) box.setSelectionRange(m, box.value.indexOf(']', m) + 1);
  box.classList.add('lflash'); setTimeout(() => box.classList.remove('lflash'), 1200);
  toast('Template added. Replace each [ ] with your own words.', 'info');
}
function lHow(st, open = true) {
  return `<details class="lhow" ${open ? 'open' : ''}><summary>How to do it</summary><ol>${st.how.map(h => `<li>${esc(h)}</li>`).join('')}</ol>
    <p class="lex"><b>In one line</b> ${esc(st.example)}</p></details>${lKit(st)}`;
}
// Five numbered circles; the filled ones show the rating.
function lRate(c, editable, field = 'baseline') {
  const v = c[field] === null || c[field] === undefined ? null : Math.round(c[field]);
  return `<div class="lrate" role="group" aria-label="${esc(comp(c.id).label)} rating">${[1, 2, 3, 4, 5].map(n => `<button type="button" ${editable ? `data-act="rate" data-whole="1" data-comp="${c.id}" data-n="${n}"` : 'disabled'} class="${v !== null && n < v ? 'fill' : ''} ${v === n ? 'on' : ''}" aria-pressed="${v === n}" aria-label="${n} of 5">${n}</button>`).join('')}</div>`;
}
function lSkills(d) {
  const editable = d.can.editBaseline;
  return `<div class="lskills">${d.competence.map(c => {
    const def = comp(c.id);
    return `<div><span><b>${esc(def.label)}</b><small>${esc(def.desc)}</small></span>${lRate(c, editable)}</div>`;
  }).join('')}</div>`;
}
function chatWho(d) {
  const s = d.student, r = S.me.role;
  const ownName = s.owner?.name;
  if (r === 'student') {
    return ownName
      ? { to: 'your mentor and family member', note: `Your mentor (${s.faculty.name}) and family member (${ownName}) both read this chat.` }
      : { to: 'your faculty mentor', note: `Your faculty mentor (${s.faculty.name}) reads this chat.` };
  }
  const other = r === 'faculty' || r === 'admin' ? (ownName ? `${ownName} (family member)` : null) : `${s.faculty.name} (mentor)`;
  return { to: `${s.name.split(' ')[0]}${other ? (r === 'owner' ? ' and the mentor' : ' and the family member') : ''}`, note: `${s.name}${other ? ` and ${other}` : ''} read this chat.` };
}
function lChat(d) {
  const msgs = d.comments.map(c => {
    const me = c.name === S.me.name;
    return `<div class="lmsg ${me ? 'me' : ''}">${me ? '' : avatar(c.name, c.role)}<div><small>${esc(me ? 'You' : c.name)} · ${esc(ago(c.at))}</small><p>${esc(c.text)}</p></div></div>`;
  }).join('');
  return `<div class="lthread">${msgs || `<p class="lempty">No messages yet. Write the first one below.</p>`}</div>
    <form id="commentForm" class="lcompose"><label class="sr" for="commentText">Message</label><textarea id="commentText" rows="2" maxlength="2000" placeholder="Write to ${esc(chatWho(d).to)}…"></textarea><button class="lb primary" type="submit" aria-label="Send">${ICON.send}<span>Send</span></button></form>
    <p class="lnote">${esc(chatWho(d).note)}</p>`;
}
function lMarks(d) {
  const s = d.student, t = d.totals;
  if (s.grade_state !== 'released') {
    return `<div class="lcard center">${ICON.lock.replace('<svg', '<svg width="34" height="34"')}<h3>Your marks are not out yet</h3>
      <p>In week 14 your faculty mentor awards up to <b>100 marks</b> across all five criteria${s.owner ? ' (informed by advisory learning-outcome validation from your business owner)' : ''}. You will see every mark here once released.</p></div>
      ${window.renderOutcomeValidationCard?.(d, S.config) || ''}
      <div class="lcard"><h3>Your starting skills</h3><p class="lsub">${d.can.editBaseline ? 'Rate yourself from 1 to 5. Be honest: this is your starting point, not a mark.' : 'Your week 1 self-ratings.'}</p>${lSkills(d)}</div>`;
  }
  return `<div class="lcard center"><span class="lbig">${t.total}<small>/100</small></span>${t.band ? `<span class="lchip good">${esc(t.band.label)}</span>` : ''}</div>
    ${window.renderOutcomeValidationCard?.(d, S.config) || ''}
    <div class="lcard"><h3>Your marks</h3><ul class="lmarks">${S.config.rubric.map(def => { const r = d.rubric.find(x => x.id === def.id); return `<li><span>${esc(def.title)}<small>Faculty mentor</small></span><b>${r.score ?? '—'}<small>/${def.max}</small></b></li>`; }).join('')}</ul></div>`;
}

// ----- helpers shared by the four designs
const firstName = () => S.detail.student.name.split(' ')[0];
const doneCount = (d) => STAGES.filter(st => stageState(st, d) === 'done').length;
const isOpen = (key, dflt) => S.openTp.has(key) || (!S.openTp.has('x' + key) && dflt);
const partOfDay = () => { const h = new Date().getHours(); return h < 12 ? 'morning' : h < 17 ? 'afternoon' : 'evening'; };
const stateLabel = (st, state) => state === 'later' ? `Week ${st.week}` : dueText(st, state);

function ring(done, total, size = 88, label = 'steps') {
  const pct = Math.round(done / total * 100);
  return `<svg class="jring" viewBox="0 0 36 36" width="${size}" height="${size}" role="img" aria-label="${done} of ${total} ${label}">
    <g transform="rotate(-90 18 18)"><circle cx="18" cy="18" r="15.9" pathLength="100" class="bg"/><circle cx="18" cy="18" r="15.9" pathLength="100" class="fg" style="--off:${100 - pct}"/></g>
    <text x="18" y="17.5" text-anchor="middle">${done}/${total}</text><text x="18" y="23.5" text-anchor="middle" class="sm">${label}</text></svg>`;
}
function jTop(d) {
  return `<header class="jtop">${JLOGO}<span class="jdiv"></span>${NAVBTNS('jhist jhist-l')}<span class="jtitle"><b>Family Business Project</b><small>BBA · Tri-Stakeholder assignment</small></span>
    <span class="jwk">${JI.cal}Week ${S.config.currentWeek} of ${S.config.totalWeeks}</span>
    ${BELL()}<button class="jacct" data-act="acct" aria-haspopup="menu" title="Your account">${avatar(S.me.name, 'student')}<span>${esc(firstName())}</span></button></header>`;
}
function jTabs(id, tab, list, cls = '') {
  return `<nav class="jtabs ${cls}">${list.map(([k, l, ic, n]) => `<a href="#/s/${id}/${k}" class="${tab === k ? 'on' : ''}">${ic || ''}<span>${l}</span>${n ? `<b>${n}</b>` : ''}</a>`).join('')}</nav>`;
}
function stageBody(st, d) {
  const state = stageState(st, d);
  return `${lHow(st, state === 'now' || state === 'overdue')}
    ${st.n === 1 && d.can.editBaseline ? `<h4>Rate your starting skills</h4><p class="lsub">1 = beginner, 5 = confident. This is not a mark.</p>${lSkills(d)}` : ''}
    <h4>What to submit</h4>${lAction(st, d)}
    <h4>Proof for this step</h4>${lItems(st.items, d)}`;
}
const allDone = (d) => `<div class="lcard center jdone">${ICON.check.replace('<svg', '<svg width="40" height="40"')}<h2>All four steps are done</h2>
  <p>${d.student.grade_state === 'released' ? 'Well done. Your marks are out.' : 'Well done. Your marks appear once your mentor releases them.'}</p>
  <a class="lb primary" href="#/s/${d.student.id}/marks">See my marks</a></div>`;

// ----- Design 1 · Journey: a guided path
function jJourney(d, tab) {
  const id = d.student.id, cur = currentStage(d), done = doneCount(d), s = d.student;
  const t = ['chat', 'marks', 'todo'].includes(tab) ? tab : 'overview';
  let main;
  if (t === 'chat') main = `<div class="lcard">${lChat(d)}</div>`;
  else if (t === 'marks') main = lMarks(d);
  else if (t === 'todo') main = lTodos(d);
  else main = `${todoBanner(d)}${cur ? '' : allDone(d)}<ol class="jpath">${STAGES.map(st => {
      const state = stageState(st, d), key = 'st' + st.n, here = cur && st.n === cur.n, open = isOpen(key, here);
      return `<li class="jstop ${state} ${here ? 'cur' : ''}">
        <span class="jpin">${state === 'done' ? ICON.check : st.n}</span>
        <div class="jstopc">
          <button type="button" class="jsh" data-act="lstep" data-key="${key}" aria-expanded="${open}">
            <span>${here ? '<em>You are here</em>' : ''}<b>Step ${st.n} · ${esc(st.title)}</b><small>Week ${st.week} · ${esc(st.what)}</small></span>
            <span class="lchip ${stateTone(state)}">${esc(stateLabel(st, state))}</span>
          </button>
          ${open ? `<div class="jsb">${stageBody(st, d)}</div>` : ''}
        </div></li>`;
    }).join('')}</ol>`;
  const state = cur ? stageState(cur, d) : 'done';
  return `<div class="lite jn journey">${jTop(d)}
    <section class="jhero"><div class="jhero-c">
      <div class="jhero-in"><div>
        <span class="jkick">${esc(s.business_name)}</span>
        <h1>Hi ${esc(firstName())} 👋</h1>
        <p>${cur ? `Your next step: <b>${esc(cur.title)}</b> · ${esc(dueText(cur, state))}` : 'You have finished every step.'}</p>
        <p class="jproj">${esc(s.project_title || 'Your family business project')}</p>
      </div>${ring(done, 4)}</div>
      ${jTabs(id, t, [['overview', 'My path', JI.path], ['todo', 'Feedback', JI.todo, todoOpen(d).length], ['chat', 'Messages', JI.chat, d.comments.length], ['marks', 'Marks', JI.star]])}
    </div></section>
    <main class="lwrap wide jan">${main}</main></div>`;
}

// ----- Design 2 · Portal: a university dashboard
function timeline(d) {
  const W = S.config.totalWeeks, w = S.config.currentWeek, at = Object.fromEntries(STAGES.map(st => [st.week, st]));
  return `<div class="jtl" style="--n:${W}">${Array.from({ length: W }, (_, i) => {
    const wk = i + 1, st = at[wk], state = st ? stageState(st, d) : '';
    return `<div class="jwkc ${wk < w ? 'past' : ''} ${wk === w ? 'now' : ''} ${st ? 'ms s-' + state : ''}" title="Week ${wk}${st ? ' · ' + esc(st.title) : ''}"><i></i><span>${wk}</span>${st ? `<em>${esc(st.title)}</em>` : ''}</div>`;
  }).join('')}</div>`;
}
function jPortal(d, tab) {
  const id = d.student.id, cur = currentStage(d), done = doneCount(d), s = d.student;
  const w = S.config.currentWeek, W = S.config.totalWeeks;
  const nav = [['overview', 'Dashboard', JI.home], ['work', 'My steps', JI.path], ['files', 'My files', ICON.file, d.files.length], ['todo', 'Feedback', JI.todo, todoOpen(d).length], ['chat', 'Messages', JI.chat, d.comments.length], ['marks', 'Marks', JI.star]];
  const t = nav.some(n => n[0] === tab) ? tab : 'overview';
  let main;
  if (t === 'work') {
    main = `<h1 class="jh">My steps</h1><p class="jsub2">Open a step to see how to do it and what to submit.</p>${STAGES.map(st => {
      const state = stageState(st, d), key = 'pst' + st.n, open = isOpen(key, cur && st.n === cur.n);
      return `<section class="lcard jrow ${state}"><button type="button" class="jsh" data-act="lstep" data-key="${key}" aria-expanded="${open}">
          <span class="jpin sm">${state === 'done' ? ICON.check : st.n}</span>
          <span><b>Step ${st.n} · ${esc(st.title)}</b><small>Week ${st.week} · ${esc(st.what)}</small></span>
          <span class="lchip ${stateTone(state)}">${esc(stateLabel(st, state))}</span></button>
        ${open ? `<div class="jsb">${stageBody(st, d)}${st.n === 1 ? (window.renderProposalHistory?.(d) || '') : ''}</div>` : ''}</section>`;
    }).join('')}${window.renderDossierCard?.(d, S.config) || ''}`;
  } else if (t === 'files') {
    main = `<h1 class="jh">My files</h1><p class="jsub2">Upload proof against each item. Each upload ticks it.</p>${STAGES.map(st => `<section class="lcard"><h3>Step ${st.n} · ${esc(st.title)}</h3>${lItems(st.items, d)}</section>`).join('')}${window.renderDossierCard?.(d, S.config) || ''}`;
  } else if (t === 'chat') main = `<h1 class="jh">Messages</h1><div class="lcard">${lChat(d)}</div>`;
  else if (t === 'marks') main = `<h1 class="jh">Marks</h1>${lMarks(d)}${window.renderAppealsCard?.(d) || ''}`;
  else if (t === 'todo') main = `<h1 class="jh">Feedback</h1>${lTodos(d)}`;
  else {
    const state = cur ? stageState(cur, d) : 'done';
    const ticked = d.checklist.items.filter(i => i.done).length, items = d.checklist.items.length;
    const recent = d.comments.slice(-3).reverse();
    main = `${todoBanner(d)}${window.renderDuplicateBanner?.(d) || ''}${window.renderConsentBlock?.(d) || ''}<div class="jgreet" style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap"><div><span class="jkick">${esc(s.business_name || (s.track === 'standard' ? 'Standard track' : ''))}</span><h1>Good ${partOfDay()}, ${esc(firstName())}</h1><p>${esc(s.project_title || 'Your project does not have a title yet')}</p></div><button type="button" class="lb sm" data-fs-newproj="1">+ New problem</button></div>
      <div class="jstats">
        <div class="jstat"><span>${JI.path}</span><b data-count="${done}">${done}</b><small>of 4 steps done</small><i class="jbar"><i style="--w:${done / 4 * 100}%"></i></i></div>
        <div class="jstat"><span>${ICON.check}</span><b data-count="${ticked}">${ticked}</b><small>of ${items} proof items ticked</small><i class="jbar"><i style="--w:${ticked / items * 100}%"></i></i></div>
        <div class="jstat"><span>${ICON.file}</span><b data-count="${d.files.length}">${d.files.length}</b><small>files uploaded</small></div>
        <div class="jstat ${state === 'overdue' ? 'bad' : ''}"><span>${JI.cal}</span><b>${cur ? 'Week ' + cur.week : '—'}</b><small>${cur ? esc(dueText(cur, state)) : 'Nothing left to submit'}</small></div>
      </div>
      <div class="jgrid">
        <div class="jcol">
          ${cur ? `<section class="lcard jnext"><span class="jkick">Do this next · Step ${cur.n} of 4</span><h2>${esc(cur.title)}</h2><p class="lwhat">${esc(cur.what)}</p>
            <span class="lchip ${stateTone(state)}">${esc(dueText(cur, state))}</span>
            <div class="jnext-a"><a class="lb primary" href="#/s/${id}/work">${ICON.arrow}Open this step</a><a class="lb" href="#/s/${id}/files">${ICON.upload}Upload proof</a><a class="lb" href="#/s/${id}/report">${ICON.print}Report</a></div></section>` : allDone(d)}
          <section class="lcard"><h3>Semester timeline</h3><p class="lsub">Week ${w} of ${W}. The tall marks are the four steps.</p>${timeline(d)}</section>
        </div>
        <aside class="jcol">
          <section class="lcard"><h3>Your team</h3><ul class="jteam">
            <li>${avatar(s.faculty.name, 'faculty')}<span><b>${esc(s.faculty.name)}</b><small>Faculty mentor · 100 marks</small></span></li>
            ${s.owner ? `<li>${avatar(s.owner.name, 'owner')}<span><b>${esc(s.owner.name)}</b><small>Business owner · validates learning outcomes</small></span></li>` : ''}</ul></section>
          <section class="lcard"><h3>Latest messages</h3>${recent.length ? `<ul class="jmini">${recent.map(c => `<li>${avatar(c.name, c.role)}<span><b>${esc(c.name === S.me.name ? 'You' : c.name)}</b><small>${esc(c.text)}</small></span></li>`).join('')}</ul>` : '<p class="lempty">No messages yet.</p>'}
            <a class="jlink" href="#/s/${id}/chat">Open messages ${ICON.arrow}</a></section>
        </aside>
      </div>`;
  }
  return `<div class="lite jn portal">
    <aside class="jside"><div class="jside-top">${JLOGO_W}${SIDECOL()}</div><div class="jside-hist">${NAVBTNS('jhist jhist-s')}${BELL('jx jbell-s')}</div><p class="jside-t">Family Business Project</p>
      <nav>${nav.map(([k, l, ic, n]) => `<a href="#/s/${id}/${k}" class="${t === k ? 'on' : ''}" title="${l}">${ic}<span>${l}</span>${n ? `<b>${n}</b>` : ''}</a>`).join('')}
        ${S.students.length > 1 ? `<a href="#/students" title="All my problems">${ICON.project}<span>My problems (${S.students.length})</span></a>` : ''}</nav>
      <div class="jside-me">${avatar(S.me.name, 'student')}<span><b>${esc(S.me.name)}</b><small>Student · week ${w} of ${W}</small></span><button class="jx" data-act="acct" aria-haspopup="menu" title="Your account" aria-label="Your account">${SI.user}</button></div>
    </aside>
    <main class="jmain jan">${main}</main></div>`;
}

// ----- Design 3 · Task board
const SUBMIT_TITLE = { s_pitch: 'Send your project idea', s_mid: 'Submit your mid-point check-in', s_defence: 'Present to the panel' };
function boardCards(d) {
  const cards = [], map = Object.fromEntries(d.checklist.items.map(i => [i.id, i]));
  for (const st of STAGES) {
    const state = stageState(st, d);
    if (state === 'later') { cards.push({ col: 'later', id: 'st' + st.n, kind: 'stage', st, title: st.title, sub: `Opens around week ${st.week} · ${st.items.length} proof items` }); continue; }
    const wait = waitingOn(st, d);
    cards.push({
      col: state === 'done' ? 'done' : state === 'waiting' ? 'wait' : 'todo', id: 'st' + st.n, kind: 'stage', st, tone: stateTone(state),
      title: st.action ? SUBMIT_TITLE[st.action] : 'Run your trial for 3–4 weeks',
      sub: state === 'waiting' ? `Waiting for ${wait.join(' and ')}` : dueText(st, state)
    });
    if (!st.action && state !== 'done') for (const w of wait) cards.push({ col: 'wait', id: 'st' + st.n, kind: 'stage', st, tone: 'wait', title: w[0].toUpperCase() + w.slice(1), sub: 'Happens during your trial' });
    for (const it of st.items) {
      const done = map[it]?.done;
      cards.push({ col: done ? 'done' : 'todo', id: 'it:' + it, kind: 'item', st, tone: done ? 'good' : '', title: itemText(it), sub: `Proof for step ${st.n}`, files: d.files.filter(f => f.item_id === it).length });
    }
  }
  return cards;
}
const cardHtml = (c) => `<button type="button" class="jcard ${c.kind} ${c.tone || ''} ${c.col === 'later' ? 'lock' : ''}" data-jcard="${c.id}">
  <span class="jtag">${c.kind === 'stage' ? `Step ${c.st.n}` : 'Proof'}</span><b>${esc(c.title)}</b><small>${esc(c.sub)}</small>
  ${c.files ? `<span class="jfc">${ICON.file}${c.files} file${c.files > 1 ? 's' : ''}</span>` : ''}</button>`;
function boardDrawer(d) {
  const k = S.jDrawer;
  if (!k) return '';
  let title, body;
  if (k.startsWith('st')) {
    const st = STAGES[Number(k.slice(2)) - 1], state = stageState(st, d);
    title = `Step ${st.n} · ${st.title}`;
    body = `<p class="lwhat">${esc(st.what)}</p><span class="lchip ${stateTone(state)}">${esc(stateLabel(st, state))}</span>
      ${state === 'later' ? `<div class="lwait">${ICON.lock}<div><b>Opens later.</b><span>Finish the earlier steps first. Here is what it will involve.</span></div></div>${lHow(st, true)}` : stageBody(st, d)}`;
  } else {
    const it = k.slice(3), st = STAGES.find(x => x.items.includes(it));
    if (!st) { S.jDrawer = null; return ''; }
    title = 'Proof item';
    body = `<p class="lwhat">${esc(itemText(it))}</p><p class="lsub">Part of step ${st.n} · ${esc(st.title)}. Upload a file to tick it, or tick it yourself.</p>${lItems([it], d)}${lHow(st, false)}`;
  }
  const enter = S.jDrawerNew ? 'enter' : '';
  return `<div class="jscrim ${enter}" data-jclose></div><aside class="jdrawer ${enter}" role="dialog" aria-label="${esc(title)}">
    <header><b>${esc(title)}</b><button type="button" class="jx" data-jclose aria-label="Close">${ICON.x}</button></header><div class="jdb">${body}</div></aside>`;
}
function jBoard(d, tab) {
  const id = d.student.id, s = d.student, t = ['chat', 'marks', 'todo'].includes(tab) ? tab : 'overview';
  let main;
  if (t === 'chat') main = `<div class="lcard jnarrow">${lChat(d)}</div>`;
  else if (t === 'marks') main = `<div class="jnarrow">${lMarks(d)}</div>`;
  else if (t === 'todo') main = `<div class="jnarrow">${lTodos(d)}</div>`;
  else {
    const cards = boardCards(d);
    const col = (key, label, hint) => {
      let list = cards.filter(c => c.col === key);
      const total = list.length, all = key !== 'done' || S.openTp.has('bdone');
      if (!all) list = list.slice(0, 4);
      return `<section class="jcolb ${key}"><header><b>${label}</b><span>${total}</span></header><p>${hint}</p>
        <div class="jcards">${list.map(cardHtml).join('') || '<p class="lempty">Nothing here right now.</p>'}</div>
        ${key === 'done' && total > 4 ? `<button type="button" class="jmore" data-act="lstep" data-key="bdone" aria-expanded="${all}">${all ? 'Show fewer' : `Show all ${total}`}</button>` : ''}</section>`;
    };
    const later = cards.filter(c => c.col === 'later');
    main = `${todoBanner(d) ? `<div class="jnarrow">${todoBanner(d)}</div>` : ''}<div class="jboard">${col('todo', 'To do', 'Your jobs right now. Click a card to start.')}${col('wait', 'Waiting for others', 'Sent. Your mentor or family member is next.')}${col('done', 'Done', 'Finished and ticked.')}</div>
      ${later.length ? `<section class="jlater"><h3>Coming later</h3>${later.map(cardHtml).join('')}</section>` : ''}`;
  }
  return `<div class="lite jn board">${jTop(d)}
    <section class="jbhead"><div class="jbhead-c"><div><span class="jkick">${esc(s.business_name)}</span><h1>${t === 'chat' ? 'Messages' : t === 'marks' ? 'Marks' : 'My task board'}</h1>
      <p>${t === 'overview' ? 'Everything you need to do, in one place. Click any card.' : esc(s.project_title || '')}</p></div>
      ${jTabs(id, t, [['overview', 'Board', JI.board], ['todo', 'Feedback', JI.todo, todoOpen(d).length], ['chat', 'Messages', JI.chat, d.comments.length], ['marks', 'Marks', JI.star]])}</div></section>
    <main class="jboardw jan">${main}</main>${t === 'overview' ? boardDrawer(d) : ''}</div>`;
}

// ----- Design 4 · Guide chat: one question at a time
const COMPOSE = (d = S.detail) => `<form id="commentForm" class="lcompose"><label class="sr" for="commentText">Message</label><textarea id="commentText" rows="2" maxlength="2000" placeholder="Write to ${esc(chatWho(d).to)}…"></textarea><button class="lb primary" type="submit" aria-label="Send">${ICON.send}<span>Send</span></button></form>`;
function guideReply(k, d, live) {
  const cur = currentStage(d), s = d.student, moved = '<p class="jmoved">This is open again further down.</p>';
  switch (k) {
    case 'how': return { html: cur ? `<p>Here is how to do <b>${esc(cur.title)}</b>:</p><ol class="jol">${cur.how.map(h => `<li>${esc(h)}</li>`).join('')}</ol><p>Tap <b>Show me an example</b> for a worked example and templates.</p>` : '<p>You have finished every step.</p>' };
    case 'kit': return { wide: true, html: cur ? `<p>Here is a worked example for <b>${esc(cur.title)}</b>, and templates you can use.</p>${lKit(cur, true)}` : '<p>You have finished every step.</p>' };
    case 'submit': return { wide: true, html: !live ? moved : cur ? `<p>${cur.action === 's_pitch' ? 'Fill in your project idea and save it. Then send it to your mentor.' : 'Add a short note and any files, then submit.'}</p>${lAction(cur, d)}` : '' };
    case 'proof': return { wide: true, html: !live ? moved : cur ? `<p>Upload proof for <b>${esc(cur.title)}</b>. Each upload ticks the item.</p>${lItems(cur.items, d)}` : '' };
    case 'skills': return { wide: true, html: !live ? moved : `<p>Rate yourself from 1 (beginner) to 5 (confident). This is your starting point, not a mark.</p>${lSkills(d)}` };
    case 'next': {
      const nx = cur ? STAGES.filter(st => st.n > cur.n) : [];
      return { html: nx.length ? `<p>After this step:</p><ul class="jol">${nx.map(st => `<li><b>Step ${st.n} · ${esc(st.title)}</b>, week ${st.week}. ${esc(st.what)}</li>`).join('')}</ul>` : '<p>This is the last step. After it, your mentor and family member give your marks.</p>' };
    }
    case 'mentor': return { wide: true, html: !live ? moved : `<p>Write your message. ${esc(s.faculty.name)} and ${esc(s.owner.name)} will both see it.</p>${COMPOSE()}<a class="jlink" href="#/s/${s.id}/chat">See all messages ${ICON.arrow}</a>` };
    case 'marks': return { wide: true, html: !live ? moved : lMarks(d) };
    case 'todo': return { wide: true, html: !live ? moved : lTodos(d) };
  }
  return { html: '' };
}
function jGuide(d, tab) {
  const id = d.student.id, cur = currentStage(d), done = doneCount(d), s = d.student;
  const w = S.config.currentWeek, W = S.config.totalWeeks, t = ['chat', 'marks', 'todo'].includes(tab) ? tab : 'overview';
  const head = `<header class="jgh">${JLOGO}<span class="jdiv"></span>${NAVBTNS('jhist jhist-l')}
    <span class="jbot"><i class="jav">${JI.spark}</i><span><b>Project Guide</b><small><i class="jon"></i>Online · week ${w} of ${W}</small></span></span>
    ${jTabs(id, t, [['overview', 'Guide', JI.spark], ['todo', 'Feedback', JI.todo, todoOpen(d).length], ['chat', 'Messages', JI.chat, d.comments.length], ['marks', 'Marks', JI.star]], 'light')}
    ${BELL()}<button class="jacct" data-act="acct" aria-haspopup="menu" title="Your account">${avatar(S.me.name, 'student')}<span>${esc(firstName())}</span></button></header>`;
  if (t !== 'overview') return `<div class="lite jn guide">${head}<main class="lwrap wide jan">${t === 'chat' ? `<div class="lcard">${lChat(d)}</div>` : t === 'todo' ? lTodos(d) : lMarks(d)}</main></div>`;

  const state = cur ? stageState(cur, d) : 'done';
  const intro = [
    `<p>Hi ${esc(firstName())} 👋 I'm your project guide. It's <b>week ${w} of ${W}</b>.</p>`,
    `<p>You have finished <b>${done} of 4</b> steps.</p><span class="jmini-prog"><i style="--w:${done * 25}%"></i></span>`
  ];
  if (cur) {
    intro.push(`<p>Right now: <b>Step ${cur.n} · ${esc(cur.title)}</b>. ${esc(cur.what)}</p><span class="lchip ${stateTone(state)}">${esc(dueText(cur, state))}</span>`);
    if (state === 'waiting') intro.push(`<p>You have sent this step. Now waiting for ${waitingOn(cur, d).map(esc).join(' and ')}.</p>`);
  } else intro.push('<p>All four steps are done. Well done! 🎉</p>');
  unseenNudges(d).slice(0, 1).forEach(n => intro.push(`<p>🔔 <b>Reminder from ${esc(n.name)}:</b> ${esc(n.text)}</p><button type="button" class="lb sm" data-act="nudge-seen" data-id="${n.id}">Got it</button>`));
  if (todoOpen(d).length) intro.push(`<p>📝 You also have <b>${todoOpen(d).length} thing${todoOpen(d).length === 1 ? '' : 's'} to fix</b> from your feedback.</p>`);
  intro.push('<p>What would you like to do? Tap an option below.</p>');

  const list = [...intro.map(html => ({ html })), ...S.gLog];
  const lastAt = {};
  list.forEach((m, i) => { if (m.bot) lastAt[m.bot] = i; });
  let delay = 0;
  const thread = list.map((m, i) => {
    const fresh = i >= S.gSeen, dl = fresh ? delay : 0;
    if (fresh) delay += m.me ? 200 : 850;
    if (m.me) return `<div class="jb me ${fresh ? 'new' : ''}" style="--d:${dl}ms"><div>${esc(m.me)}</div></div>`;
    const r = m.bot ? guideReply(m.bot, d, lastAt[m.bot] === i) : { html: m.html };
    return `<div class="jb bot ${r.wide ? 'wide' : ''} ${fresh ? 'new' : ''}" style="--d:${dl}ms"><i class="jav">${JI.spark}</i><div><span class="jdots"><i></i><i></i><i></i></span><div class="jbc">${r.html}</div></div></div>`;
  }).join('');
  S.gSeen = list.length;

  const chips = [];
  if (cur) {
    if (cur.action && (state === 'now' || state === 'overdue')) chips.push(['submit', cur.action === 's_pitch' ? 'Fill in my project idea' : 'Submit this step']);
    if (state === 'now' || state === 'overdue') chips.push(['how', 'Show me how'], ['kit', 'Show me an example']);
    chips.push(['proof', 'Upload proof']);
    if (cur.n === 1 && d.can.editBaseline) chips.push(['skills', 'Rate my starting skills']);
    chips.push(['next', 'What comes after this?']);
  }
  if (todoOpen(d).length) chips.unshift(['todo', `Fix my feedback (${todoOpen(d).length})`]);
  chips.push(['mentor', 'Message my mentor'], ['marks', 'My marks']);
  return `<div class="lite jn guide">${head}
    <main class="jchat"><div class="jthread" aria-live="polite">${thread}</div>
      <div class="jchips" style="--d:${delay}ms">${chips.map(([k, l], i) => `<button type="button" class="jchip ${i === 0 ? 'hot' : ''}" data-gchip="${k}">${esc(l)}</button>`).join('')}</div></main></div>`;
}

// =====================================================================
// Faculty and family-member (owner) versions of the four designs.
// Same data and rules as the classic screens; plainer words, one job at a time.
// =====================================================================
const PREREQ = {
  f_scope: ['s_pitch'], o_access: ['s_pitch'], s_mid: ['f_scope'], f_audit: ['s_mid'],
  o_pilot: ['f_scope', 'o_access'], s_defence: ['s_mid'], f_grade: ['s_defence'], o_verify: ['o_pilot']
};
const JOBS = {
  f_scope: { n: 1, title: 'Approve the project', short: 'approve the project',
    what: 'Read the student’s project idea. Approve it, or send it back with a comment.',
    how: ['Check the problem is real, specific and has a number in it.', 'Check the access level suits the business.', 'Approve it, or write what must change and send it back.'] },
  o_access: { n: 1, title: 'Agree what data the student may use', short: 'agree the data',
    what: 'Say which records the student may see, and any spending limit for the trial.',
    how: ['Read the student’s project idea.', 'Decide which records they may use (sales sheet, Tally, WhatsApp orders…).', 'Write it down with any spending limit, and confirm.'] },
  f_audit: { n: 2, title: 'Review the evidence', short: 'review the evidence',
    what: 'Check the starting numbers and the class ideas the student used, then give feedback.',
    how: ['Open the files and the student’s summary.', 'Check the data is real and the “before” number is clear.', 'Write short feedback and mark the review done.'] },
  o_pilot: { n: 3, title: 'Watch the trial', short: 'watch the trial',
    what: 'Watch the student’s trial running in the business and note what you saw.',
    how: ['Watch the change while it runs in the shop or office.', 'Note what worked, what didn’t, and how customers or staff reacted.', 'Write it down and confirm.'] },
  f_grade: { n: 4, title: 'Give marks and release them', short: 'give marks',
    what: 'Score three criteria (70 marks) and rate skills. Then lock and release the grade.',
    how: ['Score the three criteria on the Marks tab.', 'Rate the student’s skills from 1 to 5.', 'Lock the grade once the family member has scored, then release it.'] },
  o_verify: { n: 4, title: 'Give your marks', short: 'give marks',
    what: 'Validate student learning outcomes (advisory feedback; faculty awards all 100 marks).',
    how: ['Choose Validated, Partially validated, or Needs work on the Marks tab.', 'Rate practical skills from 1 to 5.', 'Add a short note explaining what changed in the business.'] }
};
const STUDENT_DOES = { s_pitch: 'send the project idea', s_mid: 'submit the mid-point evidence', s_defence: 'present to the panel' };
const myJobKeys = () => Object.keys(JOBS).filter(k => milestone(k).role === (S.me.role === 'admin' ? 'faculty' : S.me.role));
const shortName = () => S.me.role === 'student' ? S.me.name.split(' ')[0] : S.me.name.split(' ').slice(0, 2).join(' ');
const sFirst = (s) => s.name.split(' ')[0];

function jobState(key, d) {
  const m = msOf(d, key);
  return m.status === 'done' ? 'done' : m.status === 'overdue' ? 'overdue' : m.status === 'open' ? 'now' : 'later';
}
function jobDue(key, state) {
  const w = S.config.currentWeek, wk = milestone(key).week;
  if (state === 'done') return 'Done';
  if (state === 'overdue') return `Overdue · was due week ${wk}`;
  if (wk === w) return 'Due this week';
  if (wk > w) return `Due week ${wk}`;
  return `Week ${wk}`;
}
// Why a job is not open yet, in plain words.
function blockedBy(key, d) {
  const s = d.student, who = { student: sFirst(s), faculty: s.faculty.name, owner: s.owner.name };
  const miss = PREREQ[key].filter(k => msOf(d, k).status !== 'done');
  if (!miss.length) return `Opens around week ${milestone(key).week}.`;
  return `Waiting for ${miss.map(k => milestone(k).role === 'student' ? `${who.student} to ${STUDENT_DOES[k]}` : `${who[milestone(k).role]} to ${JOBS[k].short}`).join(' and ')}.`;
}
function currentJob(d) {
  const ks = myJobKeys();
  return ks.find(k => ['now', 'overdue'].includes(jobState(k, d))) || ks.find(k => jobState(k, d) !== 'done') || null;
}
const jobsDone = (d) => myJobKeys().filter(k => jobState(k, d) === 'done').length;

// What the student has handed in that this job looks at.
function sProposal(d) {
  const s = d.student, tier = s.tier ? S.config.tiers[s.tier] : null;
  return `<dl class="lprop"><dt>Title</dt><dd><b>${esc(s.project_title || 'Not written yet')}</b></dd>
    <dt>Problem</dt><dd>${esc(s.problem || '—')}</dd>
    <dt>Subject area</dt><dd>${esc(s.domain || '—')}</dd>
    <dt>Access needed</dt><dd>${tier ? `${esc(tier.title.split(': ')[1])} <small>${esc(tier.badge)}</small>` : '—'}</dd></dl>`;
}
function sNote(key, d, label) {
  const m = msOf(d, key), files = d.files.filter(f => f.item_id === key);
  if (m.status !== 'done') return `<p class="lempty">${esc(sFirst(d.student))} has not sent this yet.</p>`;
  return `<div class="lsent"><small>${esc(label)} · ${esc(fmtDate(m.at))}</small>${m.note ? `<p>“${esc(m.note)}”</p>` : ''}${lFiles(files, d)}</div>`;
}
function jobContext(key, d) {
  if (key === 'f_scope' || key === 'o_access') return `<h4>The project idea</h4>${sProposal(d)}${lFiles(d.files.filter(f => f.item_id === 's_pitch'), d)}`;
  if (key === 'f_audit') return `<h4>What ${esc(sFirst(d.student))} sent</h4>${sNote('s_mid', d, 'Mid-point check-in')}<h4>Proof so far</h4>${lItems(STAGES[1].items, d)}`;
  if (key === 'o_pilot') return `<h4>Proof from the trial</h4>${lItems(STAGES[2].items, d)}`;
  return `<h4>The final presentation</h4>${sNote('s_defence', d, 'Presentation')}`;
}
function jobForm(key, d) {
  const state = jobState(key, d), m = msOf(d, key), s = d.student, id = s.id;
  if (state === 'done') return `<div class="lwait ok">${ICON.check}<div><b>Done${m.at ? ' · ' + esc(fmtDate(m.at)) : ''}</b>${m.note ? `<span>“${esc(m.note)}”</span>` : ''}</div></div>
    ${key === 'f_grade' && s.grade_state === 'locked' ? `<a class="lb primary" href="#/s/${id}/marks">${ICON.eye}Release the grade</a>` : ''}`;
  if (state === 'later') return `<div class="lwait">${ICON.lock}<div><b>Not open yet.</b><span>${esc(blockedBy(key, d))}</span></div></div>`;
  if (key === 'f_grade') return `<p class="lsub">${d.totals.complete ? 'All five scores are in. Check them, then lock and release.' : 'Score your three criteria on the Marks tab. You can lock once the family member has scored too.'}</p><a class="lb primary" href="#/s/${id}/marks">${ICON.arrow}Open marks</a>`;
  if (key === 'o_verify') {
    if (!d.student.ownerValidation?.status) return `<p class="lsub">First select your learning-outcome validation on the Marks tab (advisory feedback only; faculty awards all 100 marks).</p><a class="lb primary" href="#/s/${id}/marks">${ICON.arrow}Validate learning outcomes</a>`;
  }
  const ph = {
    f_scope: 'Comment for the student (needed if you send it back)', o_access: 'Which records may the student use? Any spending limit?',
    f_audit: 'Feedback on the data and the class ideas used', o_pilot: 'What did you see during the trial?', o_verify: 'What changed for the business? e.g. orders up from 35% to 41%'
  }[key];
  const label = { f_scope: 'Approve the project', o_access: 'Confirm', f_audit: 'Mark review done', o_pilot: 'Save what I saw', o_verify: 'Confirm the result' }[key];
  return `<div class="lsubmit"><label class="lform"><b>${esc(ph)}</b><textarea id="note-${key}" rows="3" maxlength="1000"></textarea></label>
    <div class="lbtns"><button class="lb primary" data-act="complete" data-key="${key}">${ICON.check}${esc(label)}</button>
    ${key === 'f_scope' ? `<button class="lb" data-act="request-changes">${ICON.x}Send it back</button>` : ''}</div></div>`;
}
function jobBody(key, d, how = true) {
  const state = jobState(key, d), j = JOBS[key];
  return `${how && state !== 'done' ? `<details class="lhow" ${state === 'later' ? '' : 'open'}><summary>How to do it</summary><ol>${j.how.map(h => `<li>${esc(h)}</li>`).join('')}</ol></details>` : ''}
    ${state === 'later' ? '' : jobContext(key, d)}<h4>Your part</h4>${jobForm(key, d)}`;
}

// Marks: rubric sliders, skill ratings, and (for faculty) lock and release.
function sMarks(d) {
  const role = d.viewerRole, s = d.student, t = d.totals, can = d.can;
  const mineR = role === 'owner' ? 'owner' : 'faculty';
  const crits = S.config.rubric.slice().sort((a, b) => (b.owner === mineR) - (a.owner === mineR)).map(def => {
    const r = d.rubric.find(x => x.id === def.id);
    const editable = (def.owner === 'faculty' && can.scoreFaculty) || (def.owner === 'owner' && can.scoreOwner);
    const who = def.owner === 'owner' ? 'Family member' : 'Mentor';
    const val = !r.visible ? `<span class="lhid">${ICON.lock}Hidden</span>` : r.score === null ? '<span class="lhid">Not scored</span>' : `${r.score}<small>/${def.max}</small>`;
    return `<li class="lcrit ${editable ? 'mine' : ''}"><div class="lcrit-h"><span><b>${esc(def.title)}</b><small>${who} · ${def.max} marks</small></span><span class="lval" id="v-${def.id}">${val}</span></div>
      <p>${esc(def.desc)}</p>
      ${editable ? `<input class="lslide" type="range" id="c-${def.id}" min="0" max="${def.max}" step="1" value="${r.score ?? 0}" data-act="score" data-crit="${def.id}" aria-label="${esc(def.title)} score">` : ''}</li>`;
  }).join('');
  const field = role === 'owner' ? 'parent' : 'faculty';
  const isFacLike = role === 'faculty' || role === 'admin';
  const editR = isFacLike ? can.editFacultyRatings : can.editOwnerRatings;
  const skills = d.competence.filter(c => isFacLike || comp(c.id).parentRates).map(c => {
    const def = comp(c.id);
    return `<div><span><b>${esc(def.label)}</b><small>${c.baseline === null ? 'Student has not rated' : `Student rated ${c.baseline.toFixed(0)}/5 in week 1`}</small></span>${lRate(c, editR, field)}</div>`;
  }).join('');
  const sum = isFacLike
    ? `<div class="lcard lsum"><span class="lbig">${t.total ?? 0}<small>/100</small></span>${t.band ? `<span class="lchip good">${esc(t.band.label)}</span>` : `<span class="lchip">${t.complete ? 'Complete' : 'Not all scored yet'}</span>`}
        <ul class="lsplit"><li><b>${t.faculty ?? 0}</b><small>Faculty · of 100</small></li><li><b>${esc(s.ownerValidation?.status || (s.track === 'standard' ? 'N/A' : 'Pending'))}</b><small>Owner validation</small></li></ul>
        ${d.flag ? `<div class="lwait warn">${ICON.warn}<div><b>Alignment check</b><span>${esc(d.flag)}</span></div></div>` : ''}</div>`
    : `<div class="lcard lsum"><span class="lbig">${esc(s.ownerValidation?.status ? s.ownerValidation.status.replace('_', ' ') : 'Pending')}</span><p class="lsub">Advisory learning-outcome validation only. Faculty mentor awards all 100 marks.</p></div>`;
  let flow = '';
  if (isFacLike) {
    const st = s.grade_state;
    flow = `<div class="lcard"><h3>Final grade</h3><ol class="lsteps3"><li class="on">Scoring</li><li class="${st !== 'open' ? 'on' : ''}">Locked</li><li class="${st === 'released' ? 'on' : ''}">Released</li></ol>
      ${st === 'open' ? `<p class="lsub">${t.complete ? 'All five scores are in. Locking freezes marks and ratings.' : 'Score all five criteria (100 marks) before locking.'}</p><button class="lb primary" data-act="grade" data-ga="lock" ${can.lock ? '' : 'aria-disabled="true"'}>${ICON.lock}Lock the grade</button>` : ''}
      ${st === 'locked' ? `<p class="lsub">Locked. ${esc(sFirst(s))} cannot see the total yet.</p><div class="lbtns"><button class="lb primary" data-act="grade" data-ga="release">${ICON.eye}Release to student</button><button class="lb" data-act="grade" data-ga="unlock">${ICON.unlock}Unlock</button></div>` : ''}
      ${st === 'released' ? `<div class="lwait ok">${ICON.check}<div><b>Released.</b><span>${esc(sFirst(s))} can see every mark.</span></div></div>` : ''}</div>`;
  }
  const open = s.grade_state === 'open';
  return `<div class="lmarksg"><div class="jcol">
      ${window.renderOutcomeValidationCard?.(d, S.config) || ''}
      ${isFacLike || s.grade_state === 'released' ? `<div class="lcard"><h3>Rubric Marks (100 · Faculty)</h3><p class="lsub">${open && isFacLike ? 'Drag to score all five criteria (100 marks). Each score saves when you let go.' : 'Final rubric scores awarded by faculty.'}</p><ul class="lcrits">${crits}</ul></div>` : ''}
      <div class="lcard"><h3>Skills now</h3><p class="lsub">${editR ? 'Rate each skill from 1 to 5 as it is now, at the end of the project.' : 'Your ratings.'}</p><div class="lskills">${skills}</div></div>
    </div><div class="jcol">${sum}${flow}</div></div>`;
}

// Evidence: everything the student has handed in, step by step.
function sEvidence(d) {
  return STAGES.map(st => {
    const sent = st.action ? sNote(st.action, d, 'Submitted') : '';
    return `<section class="lcard"><h3>Step ${st.n} · ${esc(st.title)}</h3><p class="lsub">Week ${st.week} · ${esc(st.what)}</p>
      ${st.action ? `<h4>Submission</h4>${st.action === 's_pitch' ? sProposal(d) : ''}${sent}` : ''}<h4>Proof</h4>${lItems(st.items, d)}</section>`;
  }).join('');
}

// ----- shared bits for the cohort (home) screens
function sDots(s) {
  return `<span class="jdots4" aria-label="Steps">${STAGES.map(st => {
    const ks = st.ms.map(k => s.ms[k]);
    const cls = ks.every(x => x === 'done') ? 'done' : ks.some(x => x === 'overdue') ? 'bad' : ks.some(x => x === 'open') ? 'now' : '';
    return `<i class="${cls}" title="Step ${st.n} · ${esc(st.title)}"></i>`;
  }).join('')}</span>`;
}
function sStatus(s) {
  if (s.myActions.length) return `<span class="lchip ${s.myActions.some(k => s.overdue.includes(k)) ? 'bad' : 'now'}">Needs you</span>`;
  if (s.grade_state === 'released') return '<span class="lchip good">Finished</span>';
  if (s.overdue.length) return '<span class="lchip bad">Behind</span>';
  return '<span class="lchip">On track</span>';
}
const sTasks = () => S.students.flatMap(s => s.myActions.map(k => ({ s, k, over: s.overdue.includes(k) }))).sort((a, b) => b.over - a.over);
const taskRow = ({ s, k, over }) => `<a class="jtask ${over ? 'bad' : ''}" href="#/s/${s.id}/overview">${avatar(s.name, 'student')}
  <span><b>${esc(JOBS[k].title)}</b><small>${esc(s.name)} · ${esc(s.business_name)}</small></span><span class="lchip ${over ? 'bad' : 'now'}">${over ? 'Overdue' : 'Due week ' + milestone(k).week}</span>${ICON.arrow}</a>`;
const stuCard = (s) => `<a class="jstu" href="#/s/${s.id}/overview">${avatar(s.name, 'student')}
  <span class="jstu-t"><b>${esc(s.name)}</b><small>${esc(s.business_name)}</small></span>${sStatus(s)}
  <span class="jstu-p">${esc(s.project_title || 'No project title yet')}</span>
  <span class="jstu-f">${sDots(s)}<small>${s.milestonesDone}/${s.milestonesTotal} touchpoints · ${s.checklistPct}% proof</small></span></a>`;
const greet = () => `Good ${partOfDay()}, ${esc(shortName())}`;
const roleWord = () => S.me.role === 'admin' ? 'Program admin' : S.me.role === 'faculty' ? 'Faculty mentor' : S.me.role === 'student' ? 'Student' : 'Family member';

function sTop() {
  return `<header class="jtop">${JLOGO}<span class="jdiv"></span>${NAVBTNS('jhist jhist-l')}<span class="jtitle"><b>Family Business Project</b><small>${roleWord()} · BBA Tri-Stakeholder assignment</small></span>
    <span class="jwk">${JI.cal}Week ${S.config.currentWeek} of ${S.config.totalWeeks}</span>
    ${BELL()}<button class="jacct" data-act="acct" aria-haspopup="menu" title="Your account">${avatar(S.me.name, S.me.role)}<span>${esc(shortName())}</span></button></header>`;
}
const backLink = () => S.students.length > 1 ? `<a class="jback" href="#/students">${ICON.arrow}All students</a>` : '';
const sTabList = (d) => [['overview', 'My jobs', JI.path], ['todo', 'Feedback', JI.todo, todoOpen(d).length], ['evidence', 'Evidence', ICON.file, d.files.length], ['chat', 'Messages', JI.chat, d.comments.length], ['marks', 'Marks', JI.star]];
function sTabBody(t, d) {
  if (t === 'evidence') return sEvidence(d);
  if (t === 'chat') return `<div class="lcard">${lChat(d)}</div>`;
  if (t === 'marks') return sMarks(d);
  if (t === 'todo') return lTodos(d);
  return '';
}
const studentHead = (d) => { const s = d.student; return `<span class="jkick">${esc(s.business_name)} · ${esc(s.roll_no)}</span><h1>${esc(s.name)}</h1><p class="jproj">${esc(s.project_title || 'No project title yet')}</p>`; };

// ----- Design 1 · Journey
function sJourneyHome() {
  const tasks = sTasks(), all = S.students;
  return `<div class="lite jn journey">${sTop()}
    <section class="jhero"><div class="jhero-c"><div class="jhero-in"><div>
      <span class="jkick">${roleWord()}</span><h1>${greet()}</h1>
      <p>${tasks.length ? `<b>${tasks.length} thing${tasks.length > 1 ? 's' : ''}</b> need${tasks.length > 1 ? '' : 's'} you this week.` : 'Nothing needs you right now.'}</p>
      <p class="jproj">${all.length} student${all.length > 1 ? 's' : ''} · week ${S.config.currentWeek} of ${S.config.totalWeeks}</p></div>
      ${ring(all.filter(s => !s.myActions.length).length, all.length || 1, 88, 'up to date')}</div></div></section>
    <main class="lwrap wide jan">
      <section class="lcard"><h3>Needs you now</h3>${tasks.length ? `<div class="jtasks">${tasks.map(taskRow).join('')}</div>` : '<p class="lempty">You are up to date.</p>'}</section>
      <h3 class="jsec">Your students</h3><div class="jstus">${all.map(stuCard).join('')}</div>
    </main></div>`;
}
function sJourney(d, tab) {
  const s = d.student, id = s.id, cur = currentJob(d), keys = myJobKeys();
  const t = ['evidence', 'chat', 'marks', 'todo'].includes(tab) ? tab : 'overview';
  const main = t !== 'overview' ? sTabBody(t, d) : `<ol class="jpath">${keys.map(k => {
    const state = jobState(k, d), key = 'sj' + k, here = cur === k, open = isOpen(key, here), j = JOBS[k];
    return `<li class="jstop ${state} ${here ? 'cur' : ''}"><span class="jpin">${state === 'done' ? ICON.check : keys.indexOf(k) + 1}</span>
      <div class="jstopc"><button type="button" class="jsh" data-act="lstep" data-key="${key}" aria-expanded="${open}">
        <span>${here ? '<em>Your turn</em>' : ''}<b>${esc(j.title)}</b><small>Week ${milestone(k).week} · ${esc(j.what)}</small></span>
        <span class="lchip ${stateTone(state)}">${esc(state === 'later' ? 'Not open yet' : jobDue(k, state))}</span></button>
        ${open ? `<div class="jsb">${jobBody(k, d)}</div>` : ''}</div></li>`;
  }).join('')}</ol>`;
  return `<div class="lite jn journey">${sTop()}
    <section class="jhero"><div class="jhero-c">${backLink()}<div class="jhero-in"><div>${studentHead(d)}
      <p>${cur ? `Your part: <b>${esc(JOBS[cur].title)}</b> · ${esc(jobState(cur, d) === 'later' ? blockedBy(cur, d) : jobDue(cur, jobState(cur, d)))}` : 'You have done all your parts for this student.'}</p></div>
      ${ring(jobsDone(d), keys.length, 88, 'jobs')}</div>
      ${jTabs(id, t, sTabList(d))}</div></section>
    <main class="lwrap wide jan">${main}</main></div>`;
}

// ----- Design 2 · Portal
function sSide(d, t) {
  const w = S.config.currentWeek, W = S.config.totalWeeks;
  const nav = d
    ? [['overview', 'Overview', JI.home], ['todo', 'Feedback', JI.todo, todoOpen(d).length], ['evidence', 'Evidence', ICON.file, d.files.length], ['chat', 'Messages', JI.chat, d.comments.length], ['marks', 'Marks', JI.star]]
        .map(([k, l, ic, n]) => `<a href="#/s/${d.student.id}/${k}" class="${t === k ? 'on' : ''}">${ic}<span>${l}</span>${n ? `<b>${n}</b>` : ''}</a>`).join('')
    : `<a href="#/students" class="on">${JI.home}<span>Dashboard</span></a>`;
  const others = S.students.slice(0, 12).map(s => `<a href="#/s/${s.id}/overview" class="jsub ${d && d.student.id === s.id ? 'on' : ''}">${avatar(s.name, 'student')}<span>${esc(s.name)}</span>${s.myActions.length ? '<i class="jdot"></i>' : ''}</a>`).join('');
  return `<aside class="jside"><div class="jside-top">${JLOGO_W}${SIDECOL()}</div><div class="jside-hist">${NAVBTNS('jhist jhist-s')}${BELL('jx jbell-s')}</div><p class="jside-t">Family Business Project</p>
    <nav>${S.me.role === 'admin' ? `<a href="#/admin/overview">${SI.admin}<span>Admin Console</span></a>` : ''}${d && S.students.length > 1 ? `<a href="#/students">${ICON.arrow}<span>All students</span></a>` : ''}${nav}</nav>
    ${S.students.length > 1 ? `<p class="jside-l">Students</p><nav class="jside-s">${others}</nav>` : ''}
    <div class="jside-me">${avatar(S.me.name, S.me.role)}<span><b>${esc(S.me.name)}</b><small>${roleWord()} · week ${w} of ${W}</small></span><button class="jx" data-act="acct" aria-haspopup="menu" title="Your account" aria-label="Your account">${SI.user}</button></div></aside>`;
}
function sPortalHome() {
  const all = S.students, tasks = sTasks(), fac = S.me.role === 'faculty';
  const over = all.filter(s => s.overdue.length).length, fin = all.filter(s => s.grade_state === 'released').length;
  const main = `<div class="jgreet"><span class="jkick">${roleWord()}</span><h1>${greet()}</h1><p>Week ${S.config.currentWeek} of ${S.config.totalWeeks} · ${all.length} student${all.length > 1 ? 's' : ''}</p></div>
    <div class="jstats">
      <div class="jstat"><span>${ICON.people}</span><b data-count="${all.length}">${all.length}</b><small>students</small></div>
      <div class="jstat ${tasks.length ? 'hot' : ''}"><span>${ICON.bell}</span><b data-count="${tasks.length}">${tasks.length}</b><small>things need you</small></div>
      <div class="jstat ${over ? 'bad' : ''}"><span>${ICON.warn}</span><b data-count="${over}">${over}</b><small>students behind</small></div>
      <div class="jstat"><span>${ICON.check}</span><b data-count="${fin}">${fin}</b><small>grades released</small></div>
    </div>
    <div class="jgrid"><div class="jcol">
      <section class="lcard"><h3>Needs you</h3>${tasks.length ? `<div class="jtasks">${tasks.map(taskRow).join('')}</div>` : '<p class="lempty">You are up to date.</p>'}</section>
      <section class="lcard"><h3>All students</h3><div class="jtbl">
        <div class="jtr jth"><span>Student</span><span>Steps</span><span>Proof</span><span>Status</span></div>
        ${all.map(s => `<a class="jtr" href="#/s/${s.id}/overview"><span class="jtn">${avatar(s.name, 'student')}<span><b>${esc(s.name)}</b><small>${esc(s.business_name)}</small></span></span>
          <span>${sDots(s)}</span><span><i class="jbar"><i style="--w:${s.checklistPct}%"></i></i><small>${s.checklistPct}%</small></span><span>${sStatus(s)}</span></a>`).join('')}</div></section>
    </div><aside class="jcol">
      <section class="lcard"><h3>This term</h3><ul class="jkey">${STAGES.map(st => {
        const done = all.filter(s => st.ms.every(k => s.ms[k] === 'done')).length;
        return `<li><span><b>Step ${st.n} · ${esc(st.title)}</b><small>Week ${st.week}</small></span><span class="jk">${done}/${all.length}</span></li>`;
      }).join('')}</ul></section>
      ${S.me.role === 'student' ? `<section class="lcard"><h3>Add another problem</h3><p class="lsub">Each student–problem statement must be unique. Family business track is optional.</p><button type="button" class="lb primary" data-fs-newproj="1">+ New problem</button></section>` : ''}
      ${(fac || S.me.role === 'admin') ? `${window.renderFacultyWeekControl?.(S.config) || ''}<section class="lcard"><h3>Export</h3><p class="lsub">Download every student’s progress and marks as a spreadsheet.</p><button class="lb" data-act="export">${ICON.download}Download CSV</button></section>` : ''}
    </aside></div>`;
  return `<div class="lite jn portal">${sSide(null)}<main class="jmain jan">${main}</main></div>`;
}
function sPortal(d, tab) {
  const s = d.student, id = s.id, cur = currentJob(d), keys = myJobKeys();
  const t = ['evidence', 'chat', 'marks', 'todo'].includes(tab) ? tab : 'overview';
  let main;
  if (t !== 'overview') main = `<h1 class="jh">${{ evidence: 'Evidence', chat: 'Messages', marks: 'Marks', todo: 'Feedback' }[t]}</h1><p class="jsub2">${esc(s.name)} · ${esc(s.business_name)}</p>${sTabBody(t, d)}${t === 'evidence' ? (window.renderStaffUploadCard?.(d) || '') + (window.renderDossierCard?.(d, S.config) || '') + (window.renderProposalHistory?.(d) || '') : ''}${t === 'marks' ? (window.renderAppealsCard?.(d) || '') : ''}`;
  else {
    const state = cur ? jobState(cur, d) : 'done', done = doneCount(d);
    main = `${window.renderConsentBlock?.(d) || ''}<div class="jgreet" style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap"><div>${studentHead(d)}</div><a class="lb" href="#/s/${id}/report">${ICON.print}Project Report</a></div>
      <div class="jstats">
        <div class="jstat"><span>${JI.path}</span><b data-count="${done}">${done}</b><small>of 4 student steps done</small><i class="jbar"><i style="--w:${done * 25}%"></i></i></div>
        <div class="jstat"><span>${ICON.check}</span><b data-count="${d.checklist.done}">${d.checklist.done}</b><small>of ${d.checklist.total} proof items</small><i class="jbar"><i style="--w:${d.checklist.pct}%"></i></i></div>
        <div class="jstat"><span>${ICON.file}</span><b data-count="${d.files.length}">${d.files.length}</b><small>files</small></div>
        <div class="jstat"><span>${JI.star}</span><b data-count="${jobsDone(d)}">${jobsDone(d)}</b><small>of ${keys.length} of your jobs done</small></div>
      </div>
      <div class="jgrid"><div class="jcol">
        ${cur ? `<section class="lcard jnext"><span class="jkick">${state === 'later' ? 'Your next job' : 'Do this now'} · week ${milestone(cur).week}</span><h2>${esc(JOBS[cur].title)}</h2><p class="lwhat">${esc(JOBS[cur].what)}</p>
          <span class="lchip ${stateTone(state)}">${esc(state === 'later' ? 'Not open yet' : jobDue(cur, state))}</span>${jobBody(cur, d, false)}</section>`
          : `<section class="lcard center jdone">${ICON.check.replace('<svg', '<svg width="40" height="40"')}<h2>All your jobs are done</h2><p>Nothing more is needed from you for ${esc(sFirst(s))}.</p></section>`}
        <section class="lcard"><h3>Semester timeline</h3><p class="lsub">Week ${S.config.currentWeek} of ${S.config.totalWeeks}. The tall marks are the student’s four steps.</p>${timeline(d)}</section>
        ${window.renderExtensionsPanel?.(d, S.config) || ''}
      </div><aside class="jcol">
        <section class="lcard"><h3>Your jobs</h3><ul class="jkey">${keys.map(k => { const st = jobState(k, d); return `<li><span><b>${esc(JOBS[k].title)}</b><small>Week ${milestone(k).week}</small></span><span class="lchip ${stateTone(st)}">${st === 'later' ? 'Later' : st === 'done' ? 'Done' : st === 'overdue' ? 'Overdue' : 'Now'}</span></li>`; }).join('')}</ul></section>
        <section class="lcard"><h3>The team</h3><ul class="jteam">
          <li>${avatar(s.name, 'student')}<span><b>${esc(s.name)}</b><small>Student · ${esc(s.batch || '')}</small></span></li>
          <li>${avatar(s.faculty.name, 'faculty')}<span><b>${esc(s.faculty.name)}</b><small>Faculty mentor · 100 marks</small></span></li>
          ${s.owner ? `<li>${avatar(s.owner.name, 'owner')}<span><b>${esc(s.owner.name)}</b><small>${esc(s.owner.relation || 'Business owner')} · validates learning outcomes</small></span></li>` : ''}</ul></section>
      </aside></div>`;
  }
  return `<div class="lite jn portal">${sSide(d, t)}<main class="jmain jan">${main}</main></div>`;
}

// ----- Design 3 · Task board
function sBoardHome() {
  const all = S.students, tasks = sTasks();
  const working = all.filter(s => !s.myActions.length && s.grade_state !== 'released');
  const fin = all.filter(s => !s.myActions.length && s.grade_state === 'released');
  const card = (href, tag, title, sub, tone = '') => `<a class="jcard ${tone}" href="${href}"><span class="jtag">${tag}</span><b>${esc(title)}</b><small>${esc(sub)}</small></a>`;
  const nextStep = (s) => { const st = STAGES.find(x => !x.ms.every(k => s.ms[k] === 'done')); return st ? `Step ${st.n} · ${st.title}` : 'All steps done'; };
  const col = (key, label, hint, html, n) => `<section class="jcolb ${key}"><header><b>${label}</b><span>${n}</span></header><p>${hint}</p><div class="jcards">${html || '<p class="lempty">Nothing here right now.</p>'}</div></section>`;
  return `<div class="lite jn board">${sTop()}
    <section class="jbhead"><div class="jbhead-c"><div><span class="jkick">${roleWord()}</span><h1>Your task board</h1><p>Every student, in one place. Click a card to open it.</p></div></div></section>
    <main class="jboardw jan"><div class="jboard">
      ${col('todo', 'Needs you', 'Approvals, reviews and marks waiting on you.', tasks.map(({ s, k, over }) => card(`#/s/${s.id}/overview`, s.name, JOBS[k].title, over ? `Overdue · was due week ${milestone(k).week}` : `Due week ${milestone(k).week}`, over ? 'bad' : 'now')).join(''), tasks.length)}
      ${col('wait', 'Student is working', 'Nothing needed from you yet.', working.map(s => card(`#/s/${s.id}/overview`, s.name, nextStep(s), `${s.business_name} · ${s.checklistPct}% proof`, s.overdue.length ? 'bad' : 'wait')).join(''), working.length)}
      ${col('done', 'Finished', 'Graded and released.', fin.map(s => card(`#/s/${s.id}/overview`, s.name, 'Grade released', s.business_name, 'good')).join(''), fin.length)}
    </div></main></div>`;
}
function sBoardCards(d) {
  const role = d.viewerRole, s = d.student, who = { student: sFirst(s), faculty: s.faculty.name, owner: s.owner.name };
  return d.milestones.map(m => {
    const def = milestone(m.key), mine = def.role === role, st = STAGES.find(x => x.ms.includes(m.key));
    const col = m.status === 'done' ? 'done' : m.status === 'open' || m.status === 'overdue' ? (mine ? 'todo' : 'wait') : 'later';
    const title = mine ? JOBS[m.key].title : def.role === 'student' ? `${who.student}: ${STUDENT_DOES[m.key]}` : `${who[def.role]}: ${JOBS[m.key].short}`;
    const sub = m.status === 'done' ? `Done ${fmtDate(m.at)}` : m.status === 'overdue' ? `Overdue · was due week ${def.week}` : `Week ${def.week}`;
    return { col, key: m.key, mine, st, title, sub, tone: m.status === 'done' ? 'good' : m.status === 'overdue' ? 'bad' : mine && col === 'todo' ? 'now' : '' };
  });
}
function sBoardDrawer(d) {
  const k = S.jDrawer;
  if (!k || !k.startsWith('m:')) return '';
  const key = k.slice(2), def = milestone(key), mine = def.role === d.viewerRole, st = STAGES.find(x => x.ms.includes(key));
  const title = mine ? JOBS[key].title : def.title;
  let body;
  if (mine) body = `<p class="lwhat">${esc(JOBS[key].what)}</p>${jobBody(key, d)}`;
  else if (def.role === 'student') body = `<p class="lwhat">${esc(def.desc)}</p>${key === 's_pitch' ? sProposal(d) : ''}${sNote(key, d, 'Submitted')}<h4>Proof for step ${st.n}</h4>${lItems(st.items, d)}`;
  else { const m = msOf(d, key); body = `<p class="lwhat">${esc(def.desc)}</p>${m.status === 'done' ? `<div class="lwait ok">${ICON.check}<div><b>Done · ${esc(fmtDate(m.at))}${m.by ? ' by ' + esc(m.by) : ''}</b>${m.note ? `<span>“${esc(m.note)}”</span>` : ''}</div></div>` : `<div class="lwait">${ICON.info}<div><b>Not done yet.</b><span>${esc(m.status === 'open' || m.status === 'overdue' ? 'This is with them now.' : blockedBy(key, d))}</span></div></div>`}`; }
  const enter = S.jDrawerNew ? 'enter' : '';
  return `<div class="jscrim ${enter}" data-jclose></div><aside class="jdrawer ${enter}" role="dialog" aria-label="${esc(title)}">
    <header><b>${esc(title)}</b><button type="button" class="jx" data-jclose aria-label="Close">${ICON.x}</button></header><div class="jdb">${body}</div></aside>`;
}
function sBoard(d, tab) {
  const s = d.student, id = s.id, t = ['evidence', 'chat', 'marks', 'todo'].includes(tab) ? tab : 'overview';
  let main;
  if (t !== 'overview') main = `<div class="jnarrow">${sTabBody(t, d)}</div>`;
  else {
    const cards = sBoardCards(d);
    const ch = (c) => `<button type="button" class="jcard ${c.tone} ${c.col === 'later' ? 'lock' : ''}" data-jcard="m:${c.key}"><span class="jtag">${c.mine ? 'You' : 'Step ' + c.st.n}</span><b>${esc(c.title)}</b><small>${esc(c.sub)}</small></button>`;
    const col = (key, label, hint) => { const l = cards.filter(c => c.col === key); return `<section class="jcolb ${key}"><header><b>${label}</b><span>${l.length}</span></header><p>${hint}</p><div class="jcards">${l.map(ch).join('') || '<p class="lempty">Nothing here right now.</p>'}</div></section>`; };
    const later = cards.filter(c => c.col === 'later');
    main = `<div class="jboard">${col('todo', 'Needs you', 'Your part. Click a card to do it.')}${col('wait', 'With others', `Waiting for ${sFirst(s)} or the ${d.viewerRole === 'faculty' ? 'family member' : 'mentor'}.`)}${col('done', 'Done', 'Finished.')}</div>
      ${later.length ? `<section class="jlater"><h3>Coming later</h3>${later.map(ch).join('')}</section>` : ''}`;
  }
  return `<div class="lite jn board">${sTop()}
    <section class="jbhead"><div class="jbhead-c"><div>${backLink()}${studentHead(d)}</div>
      ${jTabs(id, t, [['overview', 'Board', JI.board], ...sTabList(d).slice(1)])}</div></section>
    <main class="jboardw jan">${main}</main>${t === 'overview' ? sBoardDrawer(d) : ''}</div>`;
}

// ----- Design 4 · Guide chat
function sGuideHead(d, t) {
  const w = S.config.currentWeek, W = S.config.totalWeeks;
  return `<header class="jgh">${JLOGO}<span class="jdiv"></span>${NAVBTNS('jhist jhist-l')}
    <span class="jbot"><i class="jav">${JI.spark}</i><span><b>Project Guide</b><small><i class="jon"></i>Online · week ${w} of ${W}</small></span></span>
    ${d ? jTabs(d.student.id, t, [['overview', 'Guide', JI.spark], ...sTabList(d).slice(1)], 'light') : ''}
    ${BELL()}<button class="jacct" data-act="acct" aria-haspopup="menu" title="Your account">${avatar(S.me.name, S.me.role)}<span>${esc(shortName())}</span></button></header>`;
}
function chatThread(intro, reply) {
  const list = [...intro.map(html => ({ html })), ...S.gLog], lastAt = {};
  list.forEach((m, i) => { if (m.bot) lastAt[m.bot] = i; });
  let delay = 0;
  const html = list.map((m, i) => {
    const fresh = i >= S.gSeen, dl = fresh ? delay : 0;
    if (fresh) delay += m.me ? 200 : 850;
    if (m.me) return `<div class="jb me ${fresh ? 'new' : ''}" style="--d:${dl}ms"><div>${esc(m.me)}</div></div>`;
    const r = m.bot ? reply(m.bot, lastAt[m.bot] === i) : { html: m.html };
    return `<div class="jb bot ${r.wide ? 'wide' : ''} ${fresh ? 'new' : ''}" style="--d:${dl}ms"><i class="jav">${JI.spark}</i><div><span class="jdots"><i></i><i></i><i></i></span><div class="jbc">${r.html}</div></div></div>`;
  }).join('');
  S.gSeen = list.length;
  return { html, delay };
}
const chipsHtml = (chips, delay) => `<div class="jchips" style="--d:${delay}ms">${chips.map(([k, l, href], i) => href
  ? `<a class="jchip ${i === 0 ? 'hot' : ''}" href="${href}">${esc(l)}</a>`
  : `<button type="button" class="jchip ${i === 0 ? 'hot' : ''}" data-gchip="${k}">${esc(l)}</button>`).join('')}</div>`;
function sGuideHome() {
  const all = S.students, tasks = sTasks(), behind = all.filter(s => s.overdue.length);
  const intro = [`<p>${greet()} 👋 I'm your project guide. It's <b>week ${S.config.currentWeek} of ${S.config.totalWeeks}</b>.</p>`,
    tasks.length ? `<p><b>${tasks.length} thing${tasks.length > 1 ? 's' : ''}</b> need${tasks.length > 1 ? '' : 's'} you, across ${new Set(tasks.map(x => x.s.id)).size} student${new Set(tasks.map(x => x.s.id)).size > 1 ? 's' : ''}.</p><div class="jtasks">${tasks.slice(0, 3).map(taskRow).join('')}</div>` : '<p>Nothing needs you right now. 🎉</p>',
    '<p>What would you like to do? Tap an option below.</p>'];
  const reply = (k) => {
    if (k === 'all') return { wide: true, html: `<p>Here are your ${all.length} students:</p><div class="jtasks">${all.map(s => `<a class="jtask" href="#/s/${s.id}/overview">${avatar(s.name, 'student')}<span><b>${esc(s.name)}</b><small>${esc(s.business_name)}</small></span>${sStatus(s)}${ICON.arrow}</a>`).join('')}</div>` };
    if (k === 'tasks') return { wide: true, html: tasks.length ? `<p>Everything waiting on you:</p><div class="jtasks">${tasks.map(taskRow).join('')}</div>` : '<p>Nothing is waiting on you.</p>' };
    if (k === 'behind') return { wide: true, html: behind.length ? `<p>${behind.length} student${behind.length > 1 ? 's are' : ' is'} behind:</p><div class="jtasks">${behind.map(s => `<a class="jtask bad" href="#/s/${s.id}/overview">${avatar(s.name, 'student')}<span><b>${esc(s.name)}</b><small>${esc(s.overdue.map(k2 => milestone(k2).title).join(', '))}</small></span>${ICON.arrow}</a>`).join('')}</div>` : '<p>Nobody is behind. 👍</p>' };
    return { html: '' };
  };
  const th = chatThread(intro, reply);
  const chips = [];
  if (tasks[0]) chips.push(['', `Start: ${JOBS[tasks[0].k].short} for ${sFirst(tasks[0].s)}`, `#/s/${tasks[0].s.id}/overview`]);
  if (tasks.length > 1) chips.push(['tasks', 'Show everything waiting on me']);
  chips.push(['behind', 'Who is behind?'], ['all', 'Show all my students']);
  return `<div class="lite jn guide">${sGuideHead(null)}<main class="jchat"><div class="jthread" aria-live="polite">${th.html}</div>${chipsHtml(chips, th.delay)}</main></div>`;
}
function sGuide(d, tab) {
  const s = d.student, id = s.id, t = ['evidence', 'chat', 'marks', 'todo'].includes(tab) ? tab : 'overview';
  if (t !== 'overview') return `<div class="lite jn guide">${sGuideHead(d, t)}<main class="lwrap wide jan">${sTabBody(t, d)}</main></div>`;
  const cur = currentJob(d), state = cur ? jobState(cur, d) : 'done', done = doneCount(d);
  const intro = [`<p>This is <b>${esc(s.name)}</b>’s project at ${esc(s.business_name)}:</p><p class="jproj2">${esc(s.project_title || 'No title yet')}</p>`,
    `<p>${esc(sFirst(s))} has finished <b>${done} of 4</b> steps.</p><span class="jmini-prog"><i style="--w:${done * 25}%"></i></span>`,
    cur ? (state === 'later' ? `<p>Your next part is <b>${esc(JOBS[cur].title.toLowerCase())}</b>. ${esc(blockedBy(cur, d))}</p>` : `<p>Waiting on you: <b>${esc(JOBS[cur].title)}</b>.</p><span class="lchip ${stateTone(state)}">${esc(jobDue(cur, state))}</span>`) : '<p>All your parts for this student are done. 🎉</p>',
    '<p>What would you like to do?</p>'];
  const reply = (k, live) => {
    const moved = '<p class="jmoved">This is open again further down.</p>';
    if (k === 'job') return { wide: true, html: !live ? moved : cur ? `<p><b>${esc(JOBS[cur].title)}.</b> ${esc(JOBS[cur].what)}</p>${jobBody(cur, d)}` : '<p>Nothing left for you here.</p>' };
    if (k === 'idea') return { wide: true, html: sProposal(d) };
    if (k === 'proof') { const st = currentStage(d) || STAGES[3]; return { wide: true, html: `<p>Proof for <b>Step ${st.n} · ${esc(st.title)}</b>:</p>${lItems(st.items, d)}<a class="jlink" href="#/s/${id}/evidence">See all evidence ${ICON.arrow}</a>` }; }
    if (k === 'marks') return { wide: true, html: !live ? moved : sMarks(d) };
    if (k === 'msg') return { wide: true, html: !live ? moved : `<p>Write your message. ${esc(sFirst(s))} and the ${d.viewerRole === 'faculty' ? 'family member' : 'mentor'} will both see it.</p>${COMPOSE(d)}<a class="jlink" href="#/s/${id}/chat">See all messages ${ICON.arrow}</a>` };
    return { html: '' };
  };
  const th = chatThread(intro, reply);
  const chips = [];
  if (cur && state !== 'later') chips.push(['job', `Do it: ${JOBS[cur].short}`]);
  chips.push(['idea', 'Show the project idea'], ['proof', 'Show the latest proof'], ['marks', 'Marks'], ['msg', `Message ${sFirst(s)}`]);
  if (S.students.length > 1) chips.push(['', 'Back to all students', '#/students']);
  return `<div class="lite jn guide">${sGuideHead(d, t)}<main class="jchat"><div class="jthread" aria-live="polite">${th.html}</div>${chipsHtml(chips, th.delay)}</main></div>`;
}

function renderStaff(r) {
  const D = S.design;
  if (r.page === 'students') return ({ 1: sJourneyHome, 2: sPortalHome, 3: sBoardHome, 4: sGuideHome })[D]();
  return ({ 1: sJourney, 2: sPortal, 3: sBoard, 4: sGuide })[D](S.detail, r.tab);
}

function renderLite(r) {
  if (S.design !== '3' || r.page !== 's' || !['overview', undefined].includes(r.tab)) S.jDrawer = null;
  const ctx = r.page + ':' + (r.id || '');
  if (S.gCtx !== ctx) { S.gCtx = ctx; S.gLog = []; S.gSeen = 0; }
  app.innerHTML = S.me.role === 'student' ? ({ 1: jJourney, 2: jPortal, 3: jBoard, 4: jGuide })[S.design](S.detail, r.tab) : renderStaff(r);
}

// ----- Loading screens
const T0 = performance.now();
function hideSplash() {
  const sp = document.getElementById('splash');
  if (!sp || sp.dataset.out) return;
  sp.dataset.out = '1';
  setTimeout(() => { sp.classList.add('out'); setTimeout(() => sp.remove(), 600); }, Math.max(0, 1400 - (performance.now() - T0)));
}
function showLoader(label) {
  let el = document.getElementById('jload');
  if (!el) { el = document.createElement('div'); el.id = 'jload'; document.body.appendChild(el); }
  el.innerHTML = `<div class="jl-in"><img src="/brand/jain-logo.png" alt="" width="161" height="40"><span class="jl-spin"></span><b>${esc(label)}</b><small>Loading…</small></div>`;
  void el.offsetWidth;
  el.classList.add('on');
  return () => el.classList.remove('on');
}

// Design switcher removed: the website is fixed to Option 2 (Portal).
document.addEventListener('click', (e) => {
  const c = e.target.closest('[data-jcard]');
  if (c) { S.jDrawer = c.dataset.jcard; S.jDrawerNew = true; animate = false; render().then(() => { S.jDrawerNew = false; }); return; }
  if (e.target.closest('[data-jclose]')) { S.jDrawer = null; animate = false; render(); return; }
  const g = e.target.closest('[data-gchip]');
  if (g) {
    S.gLog.push({ me: g.textContent.trim() }, { bot: g.dataset.gchip });
    animate = false;
    render().then(() => { const m = document.querySelectorAll('.jb.me'); m[m.length - 1]?.scrollIntoView({ behavior: 'smooth', block: 'start' }); });
  }
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && S.jDrawer) { S.jDrawer = null; animate = false; render(); }
});

boot();
}
