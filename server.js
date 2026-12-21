// Tri-Stakeholder assignment prototype: web server + JSON API.
//   Locally:  npm run dev / npm start   (Node's built-in http and SQLite modules)
//   Vercel:   api/index.js calls handler() below; data lives in Turso (see db.js)
//   Reset sample data:  npm run reset

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const F = require('./framework');
const { openDb, UPLOAD_DIR } = require('./db');

const PORT = Number(process.env.PORT) || 3011;
const HOST = process.env.HOST || '127.0.0.1';
const PUBLIC_DIR = path.join(__dirname, 'public');

// The database opens once per server instance; every request waits for it.
let db;
let ready;
function init() {
  if (!ready) {
    ready = openDb({ reset: process.argv.includes('--reset') })
      .then(d => { db = d; })
      .catch(e => { ready = null; throw e; });
  }
  return ready;
}

// ---------------------------------------------------------------- helpers
const now = () => new Date().toISOString();

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const fail = (status, message) => { throw new HttpError(status, message); };

function send(res, status, body, headers = {}) {
  const data = typeof body === 'string' ? body : JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': typeof body === 'string' ? 'text/plain; charset=utf-8' : 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...headers
  });
  res.end(data);
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > 100_000) { reject(new HttpError(413, 'Request too large')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); }
      catch { reject(new HttpError(400, 'Invalid JSON')); }
    });
    req.on('error', reject);
  });
}

// Raw request body (file uploads), with a size cap.
function readRaw(req, max) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > max) { reject(new HttpError(413, `File is too large (max ${Math.round(max / 1048576)} MB)`)); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function cookies(req) {
  const out = {};
  for (const part of (req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

function text(v, max, field) {
  if (v === undefined || v === null) return null;
  if (typeof v !== 'string') fail(400, `${field} must be text`);
  const t = v.trim();
  if (t.length > max) fail(400, `${field} is too long (max ${max} characters)`);
  return t || null;
}

async function currentWeek() {
  return Number((await db.get("SELECT value FROM settings WHERE key = 'current_week'"))?.value || 1);
}

// audience: 'all', 'faculty' (faculty only) or 'faculty_owner' (faculty and the business owner).
function log(studentId, userId, message, audience = 'all') {
  return db.run('INSERT INTO activity (student_id, user_id, text, at, audience) VALUES (?, ?, ?, ?, ?)', studentId, userId, message, now(), audience);
}
const AUDIENCE = { faculty: "('all','faculty','faculty_owner')", owner: "('all','faculty_owner')", student: "('all')" };

// What each role may see of the competence ratings. Week 14 ratings are private until the grade is released.
function ratingVisibility(role, s) {
  const released = s.grade_state === 'released';
  return {
    baseline: true,
    faculty: role === 'faculty' || released,
    parent: role !== 'student' || released
  };
}

function bandFor(total) {
  return F.bands.find(b => total >= b.min);
}

// ---------------------------------------------------------------- auth
async function currentUser(req) {
  const token = cookies(req).sid;
  if (!token) return null;
  return (await db.get(`SELECT u.id, u.name, u.email, u.role, u.title FROM sessions s
            JOIN users u ON u.id = s.user_id WHERE s.token = ?`, token)) || null;
}

async function requireUser(req) {
  const u = await currentUser(req);
  if (!u) fail(401, 'Please sign in');
  return u;
}

async function loadStudent(id) {
  const s = await db.get(`SELECT s.*, su.name AS name, su.email AS email,
                 fu.name AS faculty_name, fu.email AS faculty_email,
                 ou.name AS owner_name, ou.email AS owner_email
               FROM students s
               JOIN users su ON su.id = s.user_id
               JOIN users fu ON fu.id = s.faculty_id
               JOIN users ou ON ou.id = s.owner_id
               WHERE s.id = ?`, id);
  if (!s) fail(404, 'Student not found');
  return s;
}

// Each person may only see students they are linked to.
function roleFor(user, s) {
  if (user.role === 'student' && s.user_id === user.id) return 'student';
  if (user.role === 'faculty' && s.faculty_id === user.id) return 'faculty';
  if (user.role === 'owner' && s.owner_id === user.id) return 'owner';
  return null;
}

async function accessStudent(user, id) {
  const s = await loadStudent(Number(id));
  const role = roleFor(user, s);
  if (!role) fail(403, 'You do not have access to this student');
  return { s, role };
}

// ---------------------------------------------------------------- derived data
const PREREQ = {
  f_scope: ['s_pitch'], o_access: ['s_pitch'], s_mid: ['f_scope'], f_audit: ['s_mid'],
  o_pilot: ['f_scope', 'o_access'], s_defence: ['s_mid'], f_grade: ['s_defence'], o_verify: ['o_pilot']
};

async function milestoneView(sid) {
  const [rows, week] = await Promise.all([
    db.all(`SELECT m.key, m.note, m.at, u.name AS by_name FROM milestone_status m
            LEFT JOIN users u ON u.id = m.by_user WHERE m.student_id = ?`, sid),
    currentWeek()
  ]);
  const done = Object.fromEntries(rows.map(r => [r.key, r]));
  return F.milestones.map(m => {
    const d = done[m.key];
    const ready = (PREREQ[m.key] || []).every(k => done[k]);
    let status = 'upcoming';
    if (d) status = 'done';
    else if (ready && m.week < week) status = 'overdue';
    else if (ready && m.week <= week + 2) status = 'open';
    else if (m.week < week) status = 'blocked-late';
    return { key: m.key, status, ready, note: d?.note || null, at: d?.at || null, by: d?.by_name || null };
  });
}

async function rubricScores(sid) {
  const rows = await db.all('SELECT criterion_id, score FROM rubric_scores WHERE student_id = ?', sid);
  return Object.fromEntries(rows.map(r => [r.criterion_id, r.score]));
}

function totals(scores) {
  const sum = (owner) => F.rubric.filter(r => r.owner === owner).reduce((a, r) => a + (scores[r.id] ?? 0), 0);
  const scored = (owner) => F.rubric.filter(r => r.owner === owner).every(r => scores[r.id] !== undefined && scores[r.id] !== null);
  const faculty = sum('faculty');
  const owner = sum('owner');
  const total = faculty + owner;
  const complete = scored('faculty') && scored('owner');
  return { faculty, owner, total, facultyComplete: scored('faculty'), ownerComplete: scored('owner'), complete, band: complete ? bandFor(total) : null };
}

// Fairness check: owner marks far more (or less) generous than faculty marks.
function mismatch(t) {
  if (!t.facultyComplete || !t.ownerComplete) return null;
  const diff = t.owner / 30 - t.faculty / 70;
  if (Math.abs(diff) < 0.2) return null;
  return diff > 0
    ? `Owner marks (${t.owner}/30) are much higher than faculty marks (${t.faculty}/70). Review before locking.`
    : `Owner marks (${t.owner}/30) are much lower than faculty marks (${t.faculty}/70). Review before locking.`;
}

async function checklistView(sid) {
  const rows = await db.all('SELECT item_id, done, evidence, updated_at FROM checklist_status WHERE student_id = ?', sid);
  const map = Object.fromEntries(rows.map(r => [r.item_id, r]));
  const all = F.checklist.flatMap(g => g.items);
  const items = all.map(i => ({ id: i.id, done: !!map[i.id]?.done, evidence: map[i.id]?.evidence || null, updated_at: map[i.id]?.updated_at || null }));
  const doneCount = items.filter(i => i.done).length;
  return { items, done: doneCount, total: all.length, pct: Math.round(doneCount / all.length * 100) };
}

function filesView(sid) {
  return db.all(`SELECT f.id, f.item_id, f.name, f.size, f.at, u.name AS by, u.role AS by_role FROM files f
            JOIN users u ON u.id = f.user_id WHERE f.student_id = ? ORDER BY f.at`, sid);
}

async function competenceView(sid, vis) {
  const rows = await db.all('SELECT comp_id, baseline, faculty, parent FROM competence WHERE student_id = ?', sid);
  const map = Object.fromEntries(rows.map(r => [r.comp_id, r]));
  return F.competencies.map(c => ({
    id: c.id,
    baseline: map[c.id]?.baseline ?? null,
    faculty: vis.faculty ? (map[c.id]?.faculty ?? null) : null,
    parent: c.parentRates && vis.parent ? (map[c.id]?.parent ?? null) : null
  }));
}

async function summary(s, role) {
  const [ms, scores, cl, fileCount] = await Promise.all([
    milestoneView(s.id), rubricScores(s.id), checklistView(s.id),
    db.get('SELECT COUNT(*) AS n FROM files WHERE student_id = ?', s.id)
  ]);
  const t = totals(scores);
  const mine = ms.filter(m => F.milestones.find(x => x.key === m.key).role === role && (m.status === 'open' || m.status === 'overdue'));
  const showGrade = role === 'faculty' || s.grade_state === 'released';
  return {
    id: s.id, name: s.name, roll_no: s.roll_no, batch: s.batch,
    business_name: s.business_name, business_sector: s.business_sector,
    domain: s.domain, tier: s.tier, project_title: s.project_title,
    faculty_name: s.faculty_name, owner_name: s.owner_name, owner_relation: s.owner_relation,
    grade_state: s.grade_state,
    ms: Object.fromEntries(ms.map(m => [m.key, m.status])),
    milestonesDone: ms.filter(m => m.status === 'done').length,
    milestonesTotal: ms.length,
    nudgedAt: (await db.get('SELECT MAX(at) AS at FROM nudges WHERE student_id = ?', s.id)).at,
    todosOpen: (await db.get('SELECT COUNT(*) AS n FROM todos WHERE student_id = ? AND done_at IS NULL', s.id)).n,
    overdue: ms.filter(m => m.status === 'overdue').map(m => m.key),
    myActions: mine.map(m => m.key),
    checklistPct: cl.pct,
    fileCount: fileCount.n,
    total: showGrade ? t.total : null,
    anyScored: Object.values(scores).some(v => v !== null),
    gradeComplete: showGrade ? t.complete : null,
    facultyScore: role === 'faculty' ? t.faculty : null,
    ownerScore: role !== 'student' || s.grade_state === 'released' ? t.owner : null,
    band: showGrade && t.band ? t.band : null,
    flag: role === 'faculty' ? mismatch(t) : null
  };
}

function todosView(studentId) {
  return db.all(`SELECT t.id, t.source, t.text, t.at, t.done_at, t.done_note, u.name, u.role FROM todos t
    LEFT JOIN users u ON u.id = t.by_user WHERE t.student_id = ? ORDER BY t.done_at IS NOT NULL, t.at DESC`, studentId);
}
const TODO_FROM = ['f_scope', 'f_audit', 'o_pilot'];
async function addTodo(studentId, userId, source, body) {
  await db.run('INSERT INTO todos (student_id, source, text, by_user, at) VALUES (?, ?, ?, ?, ?)', studentId, source, body, userId, now());
}

async function detail(user, s, role) {
  const vis = ratingVisibility(role, s);
  const [scores, ms, comments, activity, competence, checklist, files, todos, nudges] = await Promise.all([
    rubricScores(s.id),
    milestoneView(s.id),
    db.all(`SELECT c.id, c.text, c.at, u.name, u.role FROM comments c
            JOIN users u ON u.id = c.user_id WHERE c.student_id = ? ORDER BY c.at`, s.id),
    db.all(`SELECT a.text, a.at, u.name, u.role FROM activity a
            LEFT JOIN users u ON u.id = a.user_id
            WHERE a.student_id = ? AND a.audience IN ${AUDIENCE[role]} ORDER BY a.at DESC LIMIT 12`, s.id),
    competenceView(s.id, vis),
    checklistView(s.id),
    filesView(s.id),
    todosView(s.id),
    db.all(`SELECT n.id, n.text, n.at, n.seen_at, u.name, u.role FROM nudges n JOIN users u ON u.id = n.from_user
      WHERE n.student_id = ? ORDER BY n.at DESC LIMIT 10`, s.id)
  ]);
  const t = totals(scores);
  const released = s.grade_state === 'released';
  const open = s.grade_state === 'open';
  const msDone = Object.fromEntries(ms.map(m => [m.key, m.status === 'done']));

  // Which rubric scores each role may see.
  const rubric = F.rubric.map(r => {
    const visible = role === 'faculty' || released || (role === 'owner' && r.owner === 'owner');
    return { id: r.id, visible, score: visible ? (scores[r.id] ?? null) : null };
  });


  return {
    viewerRole: role,
    student: {
      id: s.id, name: s.name, email: s.email, roll_no: s.roll_no, batch: s.batch,
      business_name: s.business_name, business_sector: s.business_sector,
      domain: s.domain, tier: s.tier, project_title: s.project_title, problem: s.problem,
      grade_state: s.grade_state,
      faculty: { name: s.faculty_name, email: s.faculty_email },
      owner: { name: s.owner_name, email: s.owner_email, relation: s.owner_relation }
    },
    milestones: ms,
    competence,
    ratingsVisible: vis,
    rubric,
    totals: {
      faculty: role === 'faculty' || released ? t.faculty : null,
      owner: role !== 'student' || released ? t.owner : null,
      total: role === 'faculty' || released ? t.total : null,
      band: (role === 'faculty' || released) && t.band ? t.band : null,
      complete: t.complete
    },
    flag: role === 'faculty' ? mismatch(t) : null,
    checklist,
    files,
    comments,
    activity,
    todos,
    nudges,
    can: {
      nudge: role !== 'student' && open,
      tickTodo: role === 'student' && open,
      addTodo: role !== 'student' && open,
      editProposal: role === 'student' && !msDone.f_scope,
      editBaseline: role === 'student' && open,
      editFacultyRatings: role === 'faculty' && open,
      editOwnerRatings: role === 'owner' && open,
      scoreFaculty: role === 'faculty' && open,
      scoreOwner: role === 'owner' && open,
      editChecklist: role === 'student' && open,
      upload: role === 'student' && open,
      lock: role === 'faculty' && open && t.complete,
      unlock: role === 'faculty' && s.grade_state === 'locked',
      release: role === 'faculty' && s.grade_state === 'locked'
    }
  };
}

// ---------------------------------------------------------------- API routes
const routes = [];
const route = (method, pattern, handler) => {
  const keys = [];
  const re = new RegExp('^' + pattern.replace(/:(\w+)/g, (_, k) => { keys.push(k); return '([^/]+)'; }) + '$');
  routes.push({ method, re, keys, handler });
};

// Dev mode: the page reloads itself when a file in public/ changes.
const DEV = process.argv.includes('--dev');
const devClients = new Set();
if (DEV) {
  let timer;
  fs.watch(PUBLIC_DIR, { recursive: true }, () => {
    clearTimeout(timer);
    timer = setTimeout(() => { for (const c of devClients) c.write('data: reload\n\n'); }, 120);
  });
}
route('GET', '/api/dev/events', async ({ req, res }) => {
  if (!DEV) fail(404, 'Not found');
  res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive' });
  res.write('data: hello\n\n');
  devClients.add(res);
  req.on('close', () => devClients.delete(res));
  return STREAM;
});
const STREAM = Symbol('stream');

route('GET', '/api/config', async () => ({
  dev: DEV,
  tiers: F.tiers, domains: F.domains, competencies: F.competencies, rubric: F.rubric,
  bands: F.bands, checklist: F.checklist, milestones: F.milestones,
  totalWeeks: F.TOTAL_WEEKS, currentWeek: await currentWeek(),
  maxUploadMb: MAX_UPLOAD / 1048576
}));

// Prototype sign-in: pick a sample account. (A real system would use university SSO / email links.)
route('GET', '/api/demo-users', async () => {
  const users = (await db.all('SELECT id, name, role, title FROM users ORDER BY role, name'));
  return { users };
});

route('POST', '/api/login', async ({ req, res }) => {
  const body = await readJson(req);
  const user = (await db.get('SELECT id, name, role FROM users WHERE id = ?', Number(body.userId)));
  if (!user) fail(400, 'Unknown account');
  const token = crypto.randomBytes(24).toString('hex');
  await db.run('INSERT INTO sessions (token, user_id, created_at) VALUES (?, ?, ?)', token, user.id, now());
  const secure = req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : '';
  res.setHeader('Set-Cookie', `sid=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${60 * 60 * 24 * 7}${secure}`);
  return { ok: true };
});

route('POST', '/api/logout', async ({ req, res }) => {
  const token = cookies(req).sid;
  if (token) await db.run('DELETE FROM sessions WHERE token = ?', token);
  res.setHeader('Set-Cookie', 'sid=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0');
  return { ok: true };
});

route('GET', '/api/me', async ({ req }) => ({ user: await requireUser(req) }));

route('GET', '/api/students', async ({ req }) => {
  const user = await requireUser(req);
  const col = { student: 'user_id', faculty: 'faculty_id', owner: 'owner_id' }[user.role];
  const ids = (await db.all(`SELECT id FROM students WHERE ${col} = ?`, user.id)).map(r => r.id);
  const list = (await Promise.all(ids.map(async id => summary(await loadStudent(id), user.role))))
    .sort((a, b) => a.name.localeCompare(b.name));
  return { students: list };
});

// Recent activity across every student this person can see (dashboard feed).
route('GET', '/api/activity', async ({ req }) => {
  const user = await requireUser(req);
  const col = { student: 'user_id', faculty: 'faculty_id', owner: 'owner_id' }[user.role];
  const items = (await db.all(`SELECT a.text, a.at, a.student_id, u.name, u.role, su.name AS student_name
                   FROM activity a
                   JOIN students s ON s.id = a.student_id
                   JOIN users su ON su.id = s.user_id
                   LEFT JOIN users u ON u.id = a.user_id
                   WHERE s.${col} = ? AND a.audience IN ${AUDIENCE[user.role]} ORDER BY a.at DESC LIMIT 14`, user.id));
  return { items };
});

route('GET', '/api/students/:id', async ({ req, params }) => {
  const user = await requireUser(req);
  const { s, role } = await accessStudent(user, params.id);
  return detail(user, s, role);
});

// Student: Week 2 proposal (editable until faculty approves the scope).
route('PUT', '/api/students/:id/proposal', async ({ req, params }) => {
  const user = await requireUser(req);
  const { s, role } = await accessStudent(user, params.id);
  if (role !== 'student') fail(403, 'Only the student can edit the proposal');
  if ((await db.get("SELECT 1 FROM milestone_status WHERE student_id = ? AND key = 'f_scope'", s.id))) fail(409, 'The proposal is already approved');
  const b = await readJson(req);
  const title = text(b.project_title, 160, 'Project title');
  const problem = text(b.problem, 1500, 'Problem statement');
  const domain = b.domain ? String(b.domain) : null;
  if (domain && !F.domains.some(d => d.domain === domain)) fail(400, 'Unknown domain');
  const tier = b.tier ? Number(b.tier) : null;
  if (tier !== null && ![1, 2, 3].includes(tier)) fail(400, 'Tier must be 1, 2 or 3');
  await db.run('UPDATE students SET project_title = ?, problem = ?, domain = ?, tier = ? WHERE id = ?', title, problem, domain, tier, s.id);
  await log(s.id, user.id, 'Updated the project proposal');
  return detail(user, await loadStudent(s.id), role);
});

// Complete a touchpoint (each role completes only its own).
route('POST', '/api/students/:id/milestones/:key', async ({ req, params }) => {
  const user = await requireUser(req);
  const { s, role } = await accessStudent(user, params.id);
  const m = F.milestones.find(x => x.key === params.key);
  if (!m) fail(404, 'Unknown touchpoint');
  if (m.role !== role) fail(403, `Only the ${m.role === 'owner' ? 'business owner' : m.role} can complete this`);
  if (m.key === 'f_grade') fail(400, 'Final grading is completed by locking the grade');
  const view = (await milestoneView(s.id)).find(x => x.key === m.key);
  if (view.status === 'done') fail(409, 'Already completed');
  if (!view.ready) fail(409, 'An earlier step must be completed first');
  const b = await readJson(req);
  const note = text(b.note, 1000, 'Note');

  if (m.key === 's_pitch') {
    if (!s.project_title || !s.problem || !s.domain || !s.tier) fail(400, 'Fill in the title, problem, domain and tier before submitting');
  }
  if (m.key === 'o_access' && !note) fail(400, 'Please describe what data the student may use and any budget');
  if (m.key === 'o_verify') {
    const t = totals(await rubricScores(s.id));
    if (!t.ownerComplete) fail(400, 'Score both owner criteria before verifying');
  }
  await db.run('INSERT INTO milestone_status (student_id, key, note, by_user, at) VALUES (?, ?, ?, ?, ?)', s.id, m.key, note, user.id, now());
  if (TODO_FROM.includes(m.key) && note && note.length > 12) await addTodo(s.id, user.id, 'ms:' + m.key, note);
  await log(s.id, user.id, `Completed: ${m.title}`);
  return detail(user, await loadStudent(s.id), role);
});

// Faculty: send the pitch back for changes.
route('POST', '/api/students/:id/request-changes', async ({ req, params }) => {
  const user = await requireUser(req);
  const { s, role } = await accessStudent(user, params.id);
  if (role !== 'faculty') fail(403, 'Only faculty can request changes');
  if ((await db.get("SELECT 1 FROM milestone_status WHERE student_id = ? AND key = 'f_scope'", s.id))) fail(409, 'The scope is already approved');
  const b = await readJson(req);
  const note = text(b.note, 1000, 'Note');
  if (!note) fail(400, 'Say what needs to change');
  await db.run("DELETE FROM milestone_status WHERE student_id = ? AND key = 's_pitch'", s.id);
  await db.run('INSERT INTO comments (student_id, user_id, text, at) VALUES (?, ?, ?, ?)', s.id, user.id, `Changes requested on the pitch: ${note}`, now());
  await addTodo(s.id, user.id, 'changes', note);
  await log(s.id, user.id, 'Sent the pitch back for changes');
  return detail(user, await loadStudent(s.id), role);
});

route('PUT', '/api/students/:id/competence', async ({ req, params }) => {
  const user = await requireUser(req);
  const { s, role } = await accessStudent(user, params.id);
  const b = await readJson(req);
  const comp = F.competencies.find(c => c.id === b.compId);
  if (!comp) fail(400, 'Unknown competency');
  const field = { student: 'baseline', faculty: 'faculty', owner: 'parent' }[role];
  if (s.grade_state !== 'open') fail(409, 'Ratings are locked');
  if (field === 'parent' && !comp.parentRates) fail(400, 'This competency is rated by faculty only');
  let v = b.value === null ? null : Number(b.value);
  if (v !== null && (!Number.isFinite(v) || v < 1 || v > 5 || (v * 2) % 1 !== 0)) fail(400, 'Rating must be 1–5 in steps of 0.5');
  await db.run(`INSERT INTO competence (student_id, comp_id, ${field}) VALUES (?, ?, ?)
     ON CONFLICT(student_id, comp_id) DO UPDATE SET ${field} = excluded.${field}`, s.id, comp.id, v);
  await log(s.id, user.id, `Rated ${comp.label.toLowerCase()}: ${v === null ? 'cleared' : v + '/5'}`,
    role === 'faculty' ? 'faculty' : role === 'owner' ? 'faculty_owner' : 'all');
  return detail(user, await loadStudent(s.id), role);
});

route('PUT', '/api/students/:id/rubric', async ({ req, params }) => {
  const user = await requireUser(req);
  const { s, role } = await accessStudent(user, params.id);
  const b = await readJson(req);
  const c = F.rubric.find(r => r.id === b.criterionId);
  if (!c) fail(400, 'Unknown criterion');
  if (role === 'student' || c.owner !== role) fail(403, `This criterion is scored by the ${c.owner === 'owner' ? 'business owner' : 'faculty'}`);
  if (s.grade_state !== 'open') fail(409, 'The grade is locked');
  const v = b.score === null ? null : Number(b.score);
  if (v !== null && (!Number.isInteger(v) || v < 0 || v > c.max)) fail(400, `Score must be a whole number from 0 to ${c.max}`);
  await db.run(`INSERT INTO rubric_scores (student_id, criterion_id, score) VALUES (?, ?, ?)
     ON CONFLICT(student_id, criterion_id) DO UPDATE SET score = excluded.score`, s.id, c.id, v);
  await log(s.id, user.id, `Scored “${c.title}”: ${v === null ? 'cleared' : `${v}/${c.max}`}`, role === 'owner' ? 'faculty_owner' : 'faculty');
  return detail(user, await loadStudent(s.id), role);
});

route('PUT', '/api/students/:id/checklist', async ({ req, params }) => {
  const user = await requireUser(req);
  const { s, role } = await accessStudent(user, params.id);
  if (role !== 'student') fail(403, 'Only the student updates the checklist');
  if (s.grade_state !== 'open') fail(409, 'The portfolio is locked');
  const b = await readJson(req);
  const item = F.checklist.flatMap(g => g.items).find(i => i.id === b.itemId);
  if (!item) fail(400, 'Unknown item');
  const done = b.done ? 1 : 0;
  const evidence = text(b.evidence, 500, 'Evidence');
  await db.run(`INSERT INTO checklist_status (student_id, item_id, done, evidence, updated_at) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(student_id, item_id) DO UPDATE SET done = excluded.done, evidence = excluded.evidence, updated_at = excluded.updated_at`, s.id, item.id, done, evidence, now());
  await log(s.id, user.id, `${done ? 'Ticked' : 'Unticked'}: ${item.text.split(':')[0]}`);
  return detail(user, await loadStudent(s.id), role);
});

route('POST', '/api/students/:id/comments', async ({ req, params }) => {
  const user = await requireUser(req);
  const { s, role } = await accessStudent(user, params.id);
  const b = await readJson(req);
  const t = text(b.text, 2000, 'Message');
  if (!t) fail(400, 'Write a message first');
  await db.run('INSERT INTO comments (student_id, user_id, text, at) VALUES (?, ?, ?, ?)', s.id, user.id, t, now());
  return detail(user, await loadStudent(s.id), role);
});

// Feedback to-dos: mentor or family member adds one; the student ticks it off.
route('POST', '/api/students/:id/todos', async ({ req, params }) => {
  const user = await requireUser(req);
  const { s, role } = await accessStudent(user, params.id);
  if (role === 'student') fail(403, 'Only the mentor or family member adds to-dos');
  if (s.grade_state !== 'open') fail(409, 'The project is locked');
  const body = text((await readJson(req)).text, 500, 'To-do');
  if (!body) fail(400, 'Write what the student should do');
  await addTodo(s.id, user.id, 'manual', body);
  await log(s.id, user.id, 'Added a to-do for the student');
  return detail(user, await loadStudent(s.id), role);
});

route('PUT', '/api/students/:id/todos/:tid', async ({ req, params }) => {
  const user = await requireUser(req);
  const { s, role } = await accessStudent(user, params.id);
  if (role !== 'student') fail(403, 'Only the student ticks off to-dos');
  if (s.grade_state !== 'open') fail(409, 'The project is locked');
  const td = await db.get('SELECT * FROM todos WHERE id = ? AND student_id = ?', Number(params.tid), s.id);
  if (!td) fail(404, 'To-do not found');
  const b = await readJson(req);
  const note = text(b.note, 500, 'Note');
  if (b.done) {
    await db.run('UPDATE todos SET done_at = ?, done_note = ? WHERE id = ?', now(), note, td.id);
    const short = td.text.length > 80 ? td.text.slice(0, 77) + '…' : td.text;
    await db.run('INSERT INTO comments (student_id, user_id, text, at) VALUES (?, ?, ?, ?)', s.id, user.id, `✓ Done: “${short}”${note ? ` — ${note}` : ''}`, now());
    await log(s.id, user.id, 'Ticked off a to-do');
  } else {
    await db.run('UPDATE todos SET done_at = NULL, done_note = NULL WHERE id = ?', td.id);
    await log(s.id, user.id, 'Reopened a to-do');
  }
  return detail(user, await loadStudent(s.id), role);
});

route('DELETE', '/api/students/:id/todos/:tid', async ({ req, params }) => {
  const user = await requireUser(req);
  const { s, role } = await accessStudent(user, params.id);
  const td = await db.get('SELECT * FROM todos WHERE id = ? AND student_id = ?', Number(params.tid), s.id);
  if (!td) fail(404, 'To-do not found');
  if (role === 'student' || (role === 'owner' && td.by_user !== user.id)) fail(403, 'You can only remove to-dos you added');
  await db.run('DELETE FROM todos WHERE id = ?', td.id);
  return detail(user, await loadStudent(s.id), role);
});

// Reminders: a mentor or family member nudges the student; the student marks it seen.
route('POST', '/api/students/:id/nudge', async ({ req, params }) => {
  const user = await requireUser(req);
  const { s, role } = await accessStudent(user, params.id);
  if (role === 'student') fail(403, 'Only the mentor or family member sends reminders');
  if (s.grade_state !== 'open') fail(409, 'The project is locked');
  const body = text((await readJson(req)).text, 400, 'Reminder');
  if (!body) fail(400, 'Write the reminder first');
  const since = new Date(Date.now() - 12 * 3600 * 1000).toISOString();
  if (await db.get('SELECT id FROM nudges WHERE student_id = ? AND from_user = ? AND at > ?', s.id, user.id, since))
    fail(429, `You already reminded ${s.name.split(' ')[0]} in the last 12 hours`);
  await db.run('INSERT INTO nudges (student_id, from_user, text, at) VALUES (?, ?, ?, ?)', s.id, user.id, body, now());
  await log(s.id, user.id, 'Sent a reminder');
  return detail(user, await loadStudent(s.id), role);
});

route('PUT', '/api/students/:id/nudges/:nid/seen', async ({ req, params }) => {
  const user = await requireUser(req);
  const { s, role } = await accessStudent(user, params.id);
  if (role !== 'student') fail(403, 'Only the student marks reminders as seen');
  await db.run('UPDATE nudges SET seen_at = ? WHERE id = ? AND student_id = ? AND seen_at IS NULL', now(), Number(params.nid), s.id);
  return detail(user, await loadStudent(s.id), role);
});

// Faculty: lock, unlock, release the final grade.
route('POST', '/api/students/:id/grade/:action', async ({ req, params }) => {
  const user = await requireUser(req);
  const { s, role } = await accessStudent(user, params.id);
  if (role !== 'faculty') fail(403, 'Only faculty can lock or release grades');
  const action = params.action;
  if (action === 'lock') {
    if (s.grade_state !== 'open') fail(409, 'Already locked');
    if (!totals(await rubricScores(s.id)).complete) fail(400, 'All five criteria must be scored before locking');
    await db.run("UPDATE students SET grade_state = 'locked' WHERE id = ?", s.id);
    await db.run(`INSERT INTO milestone_status (student_id, key, note, by_user, at) VALUES (?, 'f_grade', 'Grade locked', ?, ?)
       ON CONFLICT(student_id, key) DO NOTHING`, s.id, user.id, now());
    await log(s.id, user.id, 'Locked the final grade');
  } else if (action === 'unlock') {
    if (s.grade_state !== 'locked') fail(409, 'Only a locked, unreleased grade can be unlocked');
    await db.run("UPDATE students SET grade_state = 'open' WHERE id = ?", s.id);
    await db.run("DELETE FROM milestone_status WHERE student_id = ? AND key = 'f_grade'", s.id);
    await log(s.id, user.id, 'Unlocked the grade for changes');
  } else if (action === 'release') {
    if (s.grade_state !== 'locked') fail(409, 'Lock the grade before releasing it');
    await db.run("UPDATE students SET grade_state = 'released' WHERE id = ?", s.id);
    await log(s.id, user.id, 'Released the grade to the student and owner');
  } else {
    fail(404, 'Unknown action');
  }
  return detail(user, await loadStudent(s.id), role);
});

// ---------------------------------------------------------------- files
// 4 MB: Vercel functions accept request bodies up to 4.5 MB.
const MAX_UPLOAD = 4 * 1024 * 1024;
const FILE_TYPES = {
  '.pdf': 'application/pdf', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp',
  '.doc': 'application/msword', '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xls': 'application/vnd.ms-excel', '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.ppt': 'application/vnd.ms-powerpoint', '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  '.csv': 'text/csv; charset=utf-8', '.txt': 'text/plain; charset=utf-8'
};
const INLINE = new Set(['.pdf', '.png', '.jpg', '.jpeg', '.webp', '.txt', '.csv']);
// Files can belong to a portfolio item or to one of the student's own touchpoints.
const FILE_SLOTS = new Set([...F.checklist.flatMap(g => g.items.map(i => i.id)), 's_pitch', 's_mid', 's_defence']);

route('POST', '/api/students/:id/files', async ({ req, params, url }) => {
  const user = await requireUser(req);
  const { s, role } = await accessStudent(user, params.id);
  if (role !== 'student') fail(403, 'Only the student uploads files');
  if (s.grade_state !== 'open') fail(409, 'The portfolio is locked');
  const item = url.searchParams.get('item');
  if (!FILE_SLOTS.has(item)) fail(400, 'Unknown portfolio item');
  let name;
  try { name = decodeURIComponent(req.headers['x-file-name'] || ''); } catch { fail(400, 'Bad file name'); }
  name = path.basename(name).replace(/[\x00-\x1f"\\/<>:|?*]/g, '_').slice(0, 150).trim();
  if (!name) fail(400, 'File name missing');
  const ext = path.extname(name).toLowerCase();
  if (!FILE_TYPES[ext]) fail(400, 'This file type is not allowed. Use PDF, Word, Excel, PowerPoint, CSV, text or an image.');
  if ((await db.get('SELECT COUNT(*) AS n FROM files WHERE student_id = ?', s.id)).n >= 60) fail(400, 'File limit reached (60 per project)');
  if (Number(req.headers['content-length']) > MAX_UPLOAD) fail(413, `File is too large (max ${MAX_UPLOAD / 1048576} MB)`);
  const body = await readRaw(req, MAX_UPLOAD);
  if (!body.length) fail(400, 'The file is empty');
  await db.run("INSERT INTO files (student_id, item_id, user_id, name, size, stored, at, data) VALUES (?, ?, ?, ?, ?, '', ?, ?)",
    s.id, item, user.id, name, body.length, now(), body);
  const checkItem = F.checklist.flatMap(g => g.items).find(i => i.id === item);
  if (checkItem) {
    // An uploaded file counts as evidence: tick the item.
    await db.run(`INSERT INTO checklist_status (student_id, item_id, done, evidence, updated_at) VALUES (?, ?, 1, NULL, ?)
       ON CONFLICT(student_id, item_id) DO UPDATE SET done = 1, updated_at = excluded.updated_at`, s.id, item, now());
  }
  const where = checkItem ? checkItem.text.split(':')[0] : F.milestones.find(m => m.key === item).title;
  await log(s.id, user.id, `Uploaded “${name}” to ${where}`);
  return detail(user, await loadStudent(s.id), role);
});

async function loadFile(user, id) {
  const f = await db.get('SELECT id, student_id, user_id, name, size, stored FROM files WHERE id = ?', Number(id));
  if (!f) fail(404, 'File not found');
  const { s, role } = await accessStudent(user, f.student_id);
  return { f, s, role };
}

route('GET', '/api/files/:id', async ({ req, res, params, url }) => {
  const user = await requireUser(req);
  const { f } = await loadFile(user, params.id);
  const row = await db.get('SELECT data FROM files WHERE id = ?', f.id);
  let body = row?.data ? Buffer.from(row.data) : null;
  if (!body && f.stored) {
    // Files uploaded by older local versions live on disk.
    const full = path.join(UPLOAD_DIR, f.stored);
    if (full.startsWith(UPLOAD_DIR + path.sep) && fs.existsSync(full)) body = fs.readFileSync(full);
  }
  if (!body) fail(404, 'The file is missing on the server');
  const ext = path.extname(f.name).toLowerCase();
  const inline = url.searchParams.get('view') === '1' && INLINE.has(ext);
  res.writeHead(200, {
    'Content-Type': FILE_TYPES[ext] || 'application/octet-stream',
    'Content-Length': body.length,
    'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(f.name)}`,
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': 'sandbox; default-src none; img-src \'self\'; style-src \'unsafe-inline\'',
    'Cache-Control': 'private, no-store'
  });
  res.end(body);
  return STREAM;
});

route('DELETE', '/api/files/:id', async ({ req, params }) => {
  const user = await requireUser(req);
  const { f, s, role } = await loadFile(user, params.id);
  if (role !== 'student' || f.user_id !== user.id) fail(403, 'Only the student who uploaded a file can remove it');
  if (s.grade_state !== 'open') fail(409, 'The portfolio is locked');
  await db.run('DELETE FROM files WHERE id = ?', f.id);
  if (f.stored) fs.rmSync(path.join(UPLOAD_DIR, f.stored), { force: true });
  await log(s.id, user.id, `Removed file “${f.name}”`);
  return detail(user, await loadStudent(s.id), role);
});

// Prototype-only control: move the semester week to show how deadlines behave.
route('PUT', '/api/settings/week', async ({ req }) => {
  const user = await requireUser(req);
  if (user.role !== 'faculty') fail(403, 'Only faculty can change the week');
  const b = await readJson(req);
  const w = Number(b.week);
  if (!Number.isInteger(w) || w < 1 || w > F.TOTAL_WEEKS) fail(400, 'Week must be 1–14');
  await db.run("UPDATE settings SET value = ? WHERE key = 'current_week'", String(w));
  return { currentWeek: w };
});

// ---------------------------------------------------------------- static files
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.png': 'image/png' };

function serveStatic(req, res, pathname) {
  const rel = pathname === '/' ? 'index.html' : decodeURIComponent(pathname).replace(/^\/+/, '');
  const file = path.normalize(path.join(PUBLIC_DIR, rel));
  if (!file.startsWith(PUBLIC_DIR + path.sep)) return send(res, 403, 'Forbidden');
  fs.readFile(file, (err, data) => {
    if (err) {
      // Single-page app: unknown paths get the app shell.
      if (!path.extname(rel)) return serveStatic(req, res, '/');
      return send(res, 404, 'Not found');
    }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(data);
  });
}

// ---------------------------------------------------------------- server
// One request handler for both the local server and Vercel (api/index.js).
async function handler(req, res) {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  if (!url.pathname.startsWith('/api/')) return serveStatic(req, res, url.pathname);

  try {
    await init();
  } catch (e) {
    console.error(e);
    return send(res, 503, { error: 'The database is not reachable. Check the Turso settings.' });
  }

  // Same-origin check for writes (basic CSRF protection).
  if (req.method !== 'GET' && req.headers.origin && new URL(req.headers.origin).host !== req.headers.host) {
    return send(res, 403, { error: 'Cross-site request blocked' });
  }

  for (const r of routes) {
    if (r.method !== req.method) continue;
    const m = url.pathname.match(r.re);
    if (!m) continue;
    const params = Object.fromEntries(r.keys.map((k, i) => [k, decodeURIComponent(m[i + 1])]));
    try {
      const result = await r.handler({ req, res, params, url });
      if (result === STREAM) return;
      return send(res, 200, result);
    } catch (e) {
      if (e instanceof HttpError) return send(res, e.status, { error: e.message });
      console.error(e);
      return send(res, 500, { error: 'Something went wrong on the server' });
    }
  }
  send(res, 404, { error: 'Not found' });
}

module.exports = { handler };

// Run directly (npm run dev / npm start): open the database first, then listen.
if (require.main === module) {
  init().then(() => {
    http.createServer(handler).listen(PORT, HOST, () => {
      const url = `http://${HOST === '0.0.0.0' ? 'localhost' : HOST}:${PORT}`;
      console.log(`\n  Tri-Stakeholder prototype ${DEV ? '(dev mode, auto-reload on)' : ''}`);
      console.log(`  Database: ${db.kind === 'turso' ? 'Turso (hosted)' : 'local file in data/'}`);
      console.log(`  Open ${url} in your browser.  Press Ctrl+C to stop.\n`);
    });
  }).catch((e) => {
    console.error('Could not open the database:', e.message);
    process.exit(1);
  });
}
