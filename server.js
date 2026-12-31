// Tri-Stakeholder Family Business Project: web server + JSON API.
//   Locally:  npm run dev / npm start   (Node's built-in http and SQLite modules)
//   Vercel:   api/index.js calls handler() below; data lives in Turso (see db.js)
//   Reset sample data:  npm run reset

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
// Load local .env automatically on Node 22.12+ / 24 (ignored if missing, e.g. on Vercel).
if (typeof process.loadEnvFile === 'function') {
  try { process.loadEnvFile(path.join(__dirname, '.env')); } catch { /* no local .env */ }
}
const F = require('./framework');
const { openDb, schemaVersion, UPLOAD_DIR } = require('./db');
const A = require('./auth');
const { notify, sendEmail, isEmailConfigured, activeEmailProvider, setEmailLogger } = require('./notify');

const PORT = Number(process.env.PORT) || 3011;
const HOST = process.env.HOST || '127.0.0.1';
const PUBLIC_DIR = path.join(__dirname, 'public');
const SESSION_DAYS = 7;
const MAGIC_LINK_MINUTES = 30;
const START_TIME = Date.now();

function isDemoMode() {
  // Secure default: demo/passwordless endpoints stay OFF unless explicitly enabled.
  return process.env.DEMO_MODE === 'true';
}

// Database opens once per server instance; every request waits for it.
let db;
let ready;
function init() {
  if (!ready) {
    ready = openDb({ reset: process.argv.includes('--reset') })
      .then(d => {
        db = d;
        setEmailLogger(async ({ recipient, subject, provider, status, error, remainingQuota }) => {
          await d.run(
            'INSERT INTO email_logs (recipient, subject, provider, status, error, remaining_quota, at) VALUES (?, ?, ?, ?, ?, ?, ?)',
            String(recipient || '').slice(0, 160),
            String(subject || '').slice(0, 200),
            String(provider || 'unknown'),
            status === 'sent' ? 'sent' : 'failed',
            error ? String(error).slice(0, 300) : null,
            remainingQuota ?? null,
            now()
          );
        });
      })
      .catch(e => { ready = null; throw e; });
  }
  return ready;
}

// ---------------------------------------------------------------- helpers
const now = () => new Date().toISOString();
const plusMs = (ms) => new Date(Date.now() + ms).toISOString();

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const fail = (status, message) => { throw new HttpError(status, message); };

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self'; frame-src https://www.youtube-nocookie.com https://www.loom.com https://player.vimeo.com; frame-ancestors 'none'; base-uri 'self'"
};

function send(res, status, body, headers = {}) {
  const isStr = typeof body === 'string';
  const data = isStr ? body : JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': isStr ? (headers['Content-Type'] || 'text/plain; charset=utf-8') : 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...SECURITY_HEADERS,
    ...headers
  });
  res.end(data);
}

function readJson(req, limit = 150_000) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) { reject(new HttpError(413, 'Request too large')); req.destroy(); return; }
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

function safeDecode(s) {
  try { return decodeURIComponent(s); } catch { return null; }
}

function cookies(req) {
  const out = {};
  for (const part of (req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) {
      const val = safeDecode(part.slice(i + 1).trim());
      if (val !== null) out[part.slice(0, i).trim()] = val;
    }
  }
  return out;
}

function isHttpsReq(req) {
  return req?.headers?.['x-forwarded-proto'] === 'https' || process.env.COOKIE_SECURE === 'true';
}

function setSessionCookie(req, res, token) {
  const secure = isHttpsReq(req) ? '; Secure' : '';
  res.setHeader('Set-Cookie', `sid=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${60 * 60 * 24 * SESSION_DAYS}${secure}`);
}

function clearSessionCookie(res) {
  res.setHeader('Set-Cookie', 'sid=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0');
}

function text(v, max, field) {
  if (v === undefined || v === null) return null;
  if (typeof v !== 'string') fail(400, `${field} must be text`);
  const t = v.trim();
  if (t.length > max) fail(400, `${field} is too long (max ${max} characters)`);
  return t || null;
}

function validEmail(v) {
  const s = text(v, 160, 'Email');
  if (!s || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)) fail(400, 'Enter a valid email address');
  return s.toLowerCase();
}

function parseJsonSafe(raw, fallback) {
  if (!raw) return fallback;
  try { return JSON.parse(raw); } catch { return fallback; }
}

// Neutralize spreadsheet formula injection (=, +, -, @, tab, CR) before RFC-4180 quoting.
function csvCell(v) {
  let s = String(v ?? '');
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return `"${s.replace(/"/g, '""')}"`;
}

// Small RFC-4180 style CSV parser supporting quoted fields & CRLF/LF.
function parseCsv(raw) {
  const rows = [];
  let row = [], cell = '', inQ = false;
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i], next = raw[i + 1];
    if (inQ) {
      if (ch === '"' && next === '"') { cell += '"'; i++; }
      else if (ch === '"') inQ = false;
      else cell += ch;
    } else {
      if (ch === '"') inQ = true;
      else if (ch === ',') { row.push(cell.trim()); cell = ''; }
      else if (ch === '\n' || (ch === '\r' && next === '\n')) {
        if (ch === '\r') i++;
        row.push(cell.trim());
        if (row.some(c => c.length)) rows.push(row);
        row = []; cell = '';
      } else if (ch === '\r') {
        row.push(cell.trim());
        if (row.some(c => c.length)) rows.push(row);
        row = []; cell = '';
      } else cell += ch;
    }
  }
  row.push(cell.trim());
  if (row.some(c => c.length)) rows.push(row);
  return rows;
}

// Compute week 1..TOTAL_WEEKS from cohort start date; respects manual override if set.
async function setting(key) {
  return (await db.get('SELECT value FROM settings WHERE key = ?', key))?.value ?? null;
}

function weekFromStartDate(startDate) {
  if (!startDate) return 1;
  const start = new Date(startDate + 'T00:00:00Z').getTime();
  if (!Number.isFinite(start)) return 1;
  const diffDays = Math.floor((Date.now() - start) / 86_400_000);
  const wk = Math.floor(diffDays / 7) + 1;
  return Math.max(1, Math.min(F.TOTAL_WEEKS, wk));
}

async function currentWeek(cohortStartDate = null) {
  const override = await setting('week_override');
  if (override !== null) {
    const n = Number(override);
    if (Number.isInteger(n) && n >= 1 && n <= F.TOTAL_WEEKS) return n;
  }
  if (cohortStartDate) return weekFromStartDate(cohortStartDate);
  const c = await db.get('SELECT start_date FROM cohorts WHERE archived = 0 ORDER BY id ASC LIMIT 1');
  if (c?.start_date) return weekFromStartDate(c.start_date);
  return Number((await setting('current_week')) || 1);
}

function log(studentId, userId, message, audience = 'all') {
  return db.run('INSERT INTO activity (student_id, user_id, text, at, audience) VALUES (?, ?, ?, ?, ?)',
    studentId, userId, message, now(), audience);
}
const AUDIENCE = {
  admin: "('all','faculty','faculty_owner')",
  faculty: "('all','faculty','faculty_owner')",
  owner: "('all','faculty_owner')",
  student: "('all')"
};

function ratingVisibility(role, s) {
  const released = s.grade_state === 'released';
  return {
    baseline: true,
    faculty: role === 'faculty' || role === 'admin' || released,
    parent: role !== 'student' || released
  };
}

function bandFor(total) {
  return F.bands.find(b => total >= b.min);
}

// ---------------------------------------------------------------- auth
let lastPrune = 0;
async function pruneExpired() {
  if (Date.now() - lastPrune < 10 * 60_000) return;
  lastPrune = Date.now();
  const ts = now();
  await db.run('DELETE FROM sessions WHERE expires_at IS NOT NULL AND expires_at < ?', ts);
  await db.run('DELETE FROM magic_links WHERE expires_at < ? OR used_at IS NOT NULL', ts);
}

async function createSession(req, res, userId) {
  await pruneExpired();
  const token = A.randomToken(24);
  const created = now();
  const expires = plusMs(SESSION_DAYS * 86_400_000);
  await db.run('INSERT INTO sessions (token, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)',
    token, userId, created, expires);
  setSessionCookie(req, res, token);
  return token;
}

async function currentUser(req) {
  const token = cookies(req).sid;
  if (!token) return null;
  const row = await db.get(`SELECT u.id, u.name, u.email, u.role, u.title, u.active, u.must_change_password, s.expires_at
            FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ?`, token);
  if (!row) return null;
  if (!row.active || (row.expires_at && row.expires_at < now())) {
    await db.run('DELETE FROM sessions WHERE token = ?', token);
    return null;
  }
  return {
    id: row.id, name: row.name, email: row.email, role: row.role,
    title: row.title, must_change_password: !!row.must_change_password
  };
}

async function requireUser(req, { allowTempPassword = false } = {}) {
  const u = await currentUser(req);
  if (!u) fail(401, 'Please sign in');
  if (u.must_change_password && !allowTempPassword) {
    fail(403, 'Please change your temporary password before continuing.');
  }
  return u;
}

async function requireAdmin(req) {
  const u = await requireUser(req);
  if (u.role !== 'admin') fail(403, 'Program admin access required');
  return u;
}

function fingerprint(title) {
  const s = String(title || '').trim().toLowerCase().replace(/\s+/g, ' ');
  return s || null;
}

async function loadStudent(id) {
  const s = await db.get(`SELECT s.*, su.name AS name, su.email AS email,
                 fu.name AS faculty_name, fu.email AS faculty_email,
                 ou.name AS owner_name, ou.email AS owner_email,
                 c.name AS cohort_name, c.start_date AS cohort_start_date, c.end_date AS cohort_end_date,
                 cu.name AS consent_by_name
               FROM students s
               JOIN users su ON su.id = s.user_id
               JOIN users fu ON fu.id = s.faculty_id
               LEFT JOIN users ou ON ou.id = s.owner_id
               LEFT JOIN cohorts c ON c.id = s.cohort_id
               LEFT JOIN users cu ON cu.id = s.consent_by
               WHERE s.id = ?`, id);
  if (!s) fail(404, 'Student not found');
  return s;
}

function roleFor(user, s) {
  if (user.role === 'admin') return 'admin';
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

function effectiveRole(role) {
  // Admins can oversee projects with faculty-level read/override visibility.
  return role === 'admin' ? 'faculty' : role;
}

function enforceRate(req, bucket, max, windowMs, extra = '') {
  const res = A.checkRateLimit(`${bucket}:${A.clientIp(req)}:${extra}`, max, windowMs);
  if (!res.ok) fail(429, `Too many attempts. Please wait ${res.retryAfter} seconds and try again.`);
}

// ---------------------------------------------------------------- derived data
const PREREQ = {
  f_scope: ['s_pitch'], o_access: ['s_pitch'], s_mid: ['f_scope'], f_audit: ['s_mid'],
  o_pilot: ['f_scope', 'o_access'], s_defence: ['s_mid'], f_grade: ['s_defence'], o_verify: ['o_pilot']
};

async function milestoneView(s) {
  const [rows, week] = await Promise.all([
    db.all(`SELECT m.key, m.note, m.at, u.name AS by_name FROM milestone_status m
            LEFT JOIN users u ON u.id = m.by_user WHERE m.student_id = ?`, s.id),
    currentWeek(s.cohort_start_date)
  ]);
  const done = Object.fromEntries(rows.map(r => [r.key, r]));
  const overrides = parseJsonSafe(s.due_overrides, {});
  const isStandard = s.track === 'standard' || !s.owner_id;
  return F.milestones.map(m => {
    const d = done[m.key];
    const ext = overrides[m.key] || null;
    const dueWeek = ext?.week ? Number(ext.week) : m.week;
    // Standard (non-family-business) track skips owner-only touchpoints automatically.
    if (isStandard && m.role === 'owner') {
      return { key: m.key, status: 'skipped', ready: false, dueWeek, extended: null, note: 'Not required for standard track', at: null, by: null };
    }
    const prereqs = (PREREQ[m.key] || []).filter(k => !(isStandard && F.milestones.find(x => x.key === k)?.role === 'owner'));
    const ready = prereqs.every(k => done[k]);
    let status = 'upcoming';
    if (d) status = 'done';
    else if (ready && dueWeek < week) status = 'overdue';
    else if (ready && dueWeek <= week + 2) status = 'open';
    else if (dueWeek < week) status = 'blocked-late';
    return {
      key: m.key, status, ready, dueWeek,
      extended: ext ? { week: dueWeek, reason: ext.reason || '', by: ext.by || '', at: ext.at || '' } : null,
      note: d?.note || null, at: d?.at || null, by: d?.by_name || null
    };
  });
}

async function rubricScores(sid) {
  const rows = await db.all('SELECT criterion_id, score FROM rubric_scores WHERE student_id = ?', sid);
  return Object.fromEntries(rows.map(r => [r.criterion_id, r.score]));
}

// Faculty awards all 100 marks. Business owners only provide learning-outcome validation.
function totals(scores) {
  const faculty = F.rubric.reduce((a, r) => a + (scores[r.id] ?? 0), 0);
  const facultyComplete = F.rubric.every(r => scores[r.id] !== undefined && scores[r.id] !== null);
  return {
    faculty,
    owner: null,
    total: faculty,
    facultyComplete,
    ownerComplete: false,
    complete: facultyComplete,
    band: facultyComplete ? bandFor(faculty) : null
  };
}

// Advisory alignment check between owner's qualitative validation and faculty's grade.
function mismatch(t, s) {
  if (!t.facultyComplete || !s?.owner_validation_status) return null;
  if (s.owner_validation_status === 'needs_work' && t.total >= 80) {
    return `Owner marked learning outcomes as "Needs work", while faculty grade is ${t.total}/100. Review before locking.`;
  }
  if (s.owner_validation_status === 'validated' && t.total < 50) {
    return `Owner marked learning outcomes as "Validated", while faculty grade is ${t.total}/100. Review before locking.`;
  }
  return null;
}

async function cohortDuplicateTitles(s) {
  if (!s.problem_fingerprint) return [];
  const rows = await db.all(
    `SELECT st.id, u.name FROM students st JOIN users u ON u.id = st.user_id
     WHERE st.problem_fingerprint = ? AND st.user_id <> ? AND st.archived = 0`,
    s.problem_fingerprint, s.user_id
  );
  return rows;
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
  return db.all(`SELECT f.id, f.item_id, f.name, f.size, f.at, f.user_id, f.storage_provider, u.name AS by, u.role AS by_role
            FROM files f JOIN users u ON u.id = f.user_id WHERE f.student_id = ? ORDER BY f.at`, sid);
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
  const eff = effectiveRole(role);
  const [ms, scores, cl, fileCount, openAppeals] = await Promise.all([
    milestoneView(s), rubricScores(s.id), checklistView(s.id),
    db.get('SELECT COUNT(*) AS n FROM files WHERE student_id = ?', s.id),
    db.get("SELECT COUNT(*) AS n FROM grade_appeals WHERE student_id = ? AND status = 'open'", s.id)
  ]);
  const t = totals(scores);
  const mine = ms.filter(m => F.milestones.find(x => x.key === m.key).role === eff && (m.status === 'open' || m.status === 'overdue'));
  const showGrade = eff === 'faculty' || s.grade_state === 'released';
  return {
    id: s.id, user_id: s.user_id, name: s.name, roll_no: s.roll_no, batch: s.batch,
    cohort_id: s.cohort_id, cohort_name: s.cohort_name,
    track: s.track || 'family_business',
    business_name: s.business_name, business_sector: s.business_sector,
    domain: s.domain, tier: s.tier, project_title: s.project_title,
    faculty_id: s.faculty_id, faculty_name: s.faculty_name,
    owner_id: s.owner_id, owner_name: s.owner_name, owner_relation: s.owner_relation,
    ownerValidationStatus: s.owner_validation_status || null,
    grade_state: s.grade_state, archived: !!s.archived,
    consentAccepted: !!s.nda_accepted,
    ms: Object.fromEntries(ms.map(m => [m.key, m.status])),
    milestonesDone: ms.filter(m => m.status === 'done' || m.status === 'skipped').length,
    milestonesTotal: ms.length,
    nudgedAt: (await db.get('SELECT MAX(at) AS at FROM nudges WHERE student_id = ?', s.id)).at,
    todosOpen: (await db.get('SELECT COUNT(*) AS n FROM todos WHERE student_id = ? AND done_at IS NULL', s.id)).n,
    openAppeals: openAppeals.n,
    overdue: ms.filter(m => m.status === 'overdue').map(m => m.key),
    myActions: mine.map(m => m.key),
    checklistPct: cl.pct,
    fileCount: fileCount.n,
    total: showGrade ? t.total : null,
    anyScored: Object.values(scores).some(v => v !== null),
    gradeComplete: showGrade ? t.complete : null,
    facultyScore: eff === 'faculty' ? t.faculty : null,
    ownerScore: null,
    band: showGrade && t.band ? t.band : null,
    flag: eff === 'faculty' ? mismatch(t, s) : null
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

async function appealsView(studentId) {
  return db.all(`SELECT a.id, a.reason, a.status, a.resolution, a.at, a.resolved_at,
      u.name AS by_name, ru.name AS resolved_by_name
    FROM grade_appeals a
    JOIN users u ON u.id = a.user_id
    LEFT JOIN users ru ON ru.id = a.resolved_by
    WHERE a.student_id = ? ORDER BY a.at DESC`, studentId);
}

async function proposalHistoryView(studentId) {
  return db.all(`SELECT p.id, p.project_title, p.problem, p.domain, p.tier, p.at, u.name AS by_name
    FROM proposal_versions p LEFT JOIN users u ON u.id = p.user_id
    WHERE p.student_id = ? ORDER BY p.at DESC, p.id DESC LIMIT 20`, studentId);
}

async function detail(user, s, role) {
  const eff = effectiveRole(role);
  const vis = ratingVisibility(role, s);
  const [scores, ms, comments, activity, competence, checklist, files, todos, nudges, appeals, versions, week] = await Promise.all([
    rubricScores(s.id),
    milestoneView(s),
    db.all(`SELECT c.id, c.text, c.at, u.name, u.role FROM comments c
            JOIN users u ON u.id = c.user_id WHERE c.student_id = ? ORDER BY c.at`, s.id),
    db.all(`SELECT a.text, a.at, u.name, u.role FROM activity a
            LEFT JOIN users u ON u.id = a.user_id
            WHERE a.student_id = ? AND a.audience IN ${AUDIENCE[role]} ORDER BY a.at DESC LIMIT 20`, s.id),
    competenceView(s.id, vis),
    checklistView(s.id),
    filesView(s.id),
    todosView(s.id),
    db.all(`SELECT n.id, n.text, n.at, n.seen_at, u.name, u.role FROM nudges n JOIN users u ON u.id = n.from_user
      WHERE n.student_id = ? ORDER BY n.at DESC LIMIT 10`, s.id),
    appealsView(s.id),
    proposalHistoryView(s.id),
    currentWeek(s.cohort_start_date)
  ]);
  const t = totals(scores);
  const released = s.grade_state === 'released';
  const open = s.grade_state === 'open';
  const msDone = Object.fromEntries(ms.map(m => [m.key, m.status === 'done']));

  const rubric = F.rubric.map(r => {
    const visible = eff === 'faculty' || released;
    return { id: r.id, visible, score: visible ? (scores[r.id] ?? null) : null };
  });
  const duplicatePeers = eff === 'faculty' || role === 'student' ? await cohortDuplicateTitles(s) : [];
  const isFamilyTrack = (s.track || 'family_business') === 'family_business' && !!s.owner_id;

  return {
    viewerRole: role,
    currentWeek: week,
    duplicatePeers,
    student: {
      id: s.id, user_id: s.user_id, name: s.name, email: s.email, roll_no: s.roll_no, batch: s.batch,
      cohort_id: s.cohort_id, cohort_name: s.cohort_name,
      cohort_start_date: s.cohort_start_date, cohort_end_date: s.cohort_end_date,
      track: s.track || 'family_business', opt_in_at: s.opt_in_at,
      business_name: s.business_name, business_sector: s.business_sector,
      domain: s.domain, tier: s.tier, project_title: s.project_title, problem: s.problem,
      grade_state: s.grade_state, archived: !!s.archived,
      consent: {
        accepted: !!s.nda_accepted,
        at: s.consent_at,
        by: s.consent_by_name,
        note: s.consent_note
      },
      ownerValidation: {
        status: s.owner_validation_status || null,
        note: s.owner_validation_note || '',
        at: s.owner_validated_at || null
      },
      dossier: {
        reflection: s.reflection || '',
        video_url: s.video_url || '',
        video_embed: A.embedVideoUrl(s.video_url),
        context_url: s.context_url || '',
        handover_decision: s.handover_decision || ''
      },
      faculty: { id: s.faculty_id, name: s.faculty_name, email: s.faculty_email },
      owner: s.owner_id ? { id: s.owner_id, name: s.owner_name, email: s.owner_email, relation: s.owner_relation } : null
    },
    milestones: ms,
    proposalHistory: versions,
    competence,
    ratingsVisible: vis,
    rubric,
    totals: {
      faculty: eff === 'faculty' || released ? t.faculty : null,
      owner: null,
      total: eff === 'faculty' || released ? t.total : null,
      band: (eff === 'faculty' || released) && t.band ? t.band : null,
      complete: t.complete
    },
    flag: eff === 'faculty' ? mismatch(t, s) : null,
    checklist,
    files: files.map(f => ({ ...f, canDelete: f.user_id === user.id && open })),
    comments,
    activity,
    todos,
    nudges,
    appeals,
    can: {
      nudge: eff !== 'student' && open,
      tickTodo: eff === 'student' && open,
      addTodo: eff !== 'student' && open,
      editProposal: eff === 'student' && !msDone.f_scope,
      editDossier: eff === 'student' && open,
      signConsent: eff === 'owner' && isFamilyTrack,
      validateOutcomes: eff === 'owner' && isFamilyTrack && open,
      grantExtension: eff === 'faculty' && open,
      editBaseline: eff === 'student' && open,
      editFacultyRatings: eff === 'faculty' && open,
      editOwnerRatings: eff === 'owner' && isFamilyTrack && open,
      scoreFaculty: eff === 'faculty' && open,
      scoreOwner: false,
      editChecklist: eff === 'student' && open,
      upload: open,
      lock: eff === 'faculty' && open && t.complete,
      unlock: eff === 'faculty' && s.grade_state === 'locked',
      release: eff === 'faculty' && s.grade_state === 'locked',
      appeal: eff === 'student' && released,
      resolveAppeal: eff === 'faculty'
    }
  };
}

// ---------------------------------------------------------------- routes
const routes = [];
const route = (method, pattern, handler) => {
  const keys = [];
  const re = new RegExp('^' + pattern.replace(/:(\w+)/g, (_, k) => { keys.push(k); return '([^/]+)'; }) + '$');
  routes.push({ method, re, keys, handler });
};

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

// Health check for uptime monitoring & CI.
route('GET', '/api/health', async () => {
  await db.get('SELECT 1 AS ok');
  return {
    status: 'ok',
    db: db.kind,
    schemaVersion: await schemaVersion(db),
    demoMode: isDemoMode(),
    emailConfigured: isEmailConfigured(),
    uptimeSec: Math.round((Date.now() - START_TIME) / 1000)
  };
});

route('GET', '/api/config', async () => ({
  dev: DEV,
  demoMode: isDemoMode(),
  emailConfigured: isEmailConfigured(),
  tiers: F.tiers, domains: F.domains, competencies: F.competencies, rubric: F.rubric,
  outcomeValidation: F.outcomeValidation,
  bands: F.bands, checklist: F.checklist, milestones: F.milestones,
  handoverDecisions: F.handoverDecisions,
  totalWeeks: F.TOTAL_WEEKS,
  currentWeek: await currentWeek(),
  weekOverride: await setting('week_override'),
  maxUploadMb: MAX_UPLOAD / 1048576
}));

// ---- Authentication APIs ----
route('GET', '/api/demo-users', async () => {
  if (!isDemoMode()) fail(403, 'Demo mode is disabled');
  const users = await db.all('SELECT id, name, email, role, title FROM users WHERE active = 1 ORDER BY role, name');
  return { users };
});

route('POST', '/api/login', async ({ req, res }) => {
  if (!isDemoMode()) fail(403, 'Passwordless demo sign-in is disabled. Use email and password.');
  enforceRate(req, 'demo_login', 30, 60_000);
  const body = await readJson(req);
  const user = await db.get('SELECT id, name, role, active FROM users WHERE id = ?', Number(body.userId));
  if (!user || !user.active) fail(400, 'Unknown or deactivated account');
  await createSession(req, res, user.id);
  return { ok: true };
});

route('POST', '/api/auth/login', async ({ req, res }) => {
  const body = await readJson(req);
  const email = validEmail(body.email);
  const password = String(body.password || '');
  enforceRate(req, 'login', 12, 5 * 60_000, email);
  if (!password) fail(400, 'Enter your password');
  const user = await db.get('SELECT id, name, email, role, title, password_hash, active, must_change_password, failed_attempts, locked_until FROM users WHERE LOWER(email) = ?', email);
  if (user?.locked_until && user.locked_until > now()) {
    fail(429, 'Account temporarily locked after too many failed attempts. Try again later.');
  }
  if (!user || !user.active || !A.verifyPassword(password, user.password_hash)) {
    if (user) {
      const attempts = (user.failed_attempts || 0) + 1;
      const locked = attempts >= 8 ? plusMs(15 * 60_000) : null;
      await db.run('UPDATE users SET failed_attempts = ?, locked_until = ? WHERE id = ?', locked ? 0 : attempts, locked, user.id);
    }
    fail(401, 'Invalid email or password');
  }
  if (user.failed_attempts || user.locked_until) {
    await db.run('UPDATE users SET failed_attempts = 0, locked_until = NULL WHERE id = ?', user.id);
  }
  await createSession(req, res, user.id);
  return {
    ok: true,
    user: { id: user.id, name: user.name, email: user.email, role: user.role, title: user.title, must_change_password: !!user.must_change_password }
  };
});

async function issueMagicLink(req, user, createdBy = null) {
  const rawToken = A.randomToken(24);
  const tokenHash = A.sha256(rawToken);
  const created = now();
  const expires = plusMs(MAGIC_LINK_MINUTES * 60_000);
  await db.run('INSERT INTO magic_links (token_hash, user_id, created_by, created_at, expires_at) VALUES (?, ?, ?, ?, ?)',
    tokenHash, user.id, createdBy, created, expires);
  let origin;
  if (process.env.APP_URL) {
    origin = process.env.APP_URL;
  } else if (isDemoMode()) {
    const rawHost = String(req.headers.host || 'localhost:3011').trim();
    if (!/^[a-zA-Z0-9.-]+(:\d{1,5})?$/.test(rawHost)) fail(400, 'Invalid Host header');
    origin = `${isHttpsReq(req) ? 'https' : 'http'}://${rawHost}`;
  } else {
    fail(500, 'APP_URL must be configured on this server before issuing magic sign-in links.');
  }
  const link = `${origin.replace(/\/+$/, '')}/#magic=${rawToken}`;
  const emailRes = await sendEmail({
    to: user.email,
    subject: 'Your one-time sign-in link · Family Business Project',
    text: `Hello ${user.name},\n\nUse this one-time link to sign in (valid for ${MAGIC_LINK_MINUTES} minutes):\n\n${link}\n\nIf you did not request this, you can ignore this message.`
  });
  return { link, emailSent: emailRes.sent, expiresAt: expires };
}

route('POST', '/api/auth/magic-link/request', async ({ req }) => {
  const body = await readJson(req);
  const email = validEmail(body.email);
  enforceRate(req, 'magic_req', 5, 10 * 60_000, email);
  const user = await db.get('SELECT id, name, email, role, active FROM users WHERE LOWER(email) = ?', email);
  // Return success shape even if user doesn't exist to avoid email enumeration in production.
  if (!user || !user.active) {
    return { ok: true, message: 'If an active account matches that email, a one-time link has been prepared.' };
  }
  const issued = await issueMagicLink(req, user, null);
  return {
    ok: true,
    message: issued.emailSent
      ? 'One-time sign-in link sent to your email.'
      : 'Email is not configured on this server. Contact your admin or use the link below (demo mode).',
    ...(isDemoMode() ? { devLink: issued.link } : {})
  };
});

route('POST', '/api/auth/magic-link/consume', async ({ req, res }) => {
  enforceRate(req, 'magic_use', 15, 5 * 60_000);
  const body = await readJson(req);
  const rawToken = String(body.token || '').trim();
  if (!rawToken) fail(400, 'Sign-in link token is missing');
  const hash = A.sha256(rawToken);
  const row = await db.get(`SELECT ml.id, ml.user_id, ml.expires_at, ml.used_at, u.active, u.name, u.email, u.role, u.title, u.must_change_password
    FROM magic_links ml JOIN users u ON u.id = ml.user_id WHERE ml.token_hash = ?`, hash);
  if (!row || !row.active || row.used_at || row.expires_at < now()) {
    fail(401, 'This sign-in link is invalid or expired. Request a new one.');
  }
  const updated = await db.run('UPDATE magic_links SET used_at = ? WHERE id = ? AND used_at IS NULL', now(), row.id);
  if (!updated.changes) fail(401, 'This sign-in link has already been used.');
  // Business owners authenticate solely via one-time email links — no temp password wall needed.
  const mustChange = row.role === 'owner' ? false : !!row.must_change_password;
  if (row.role === 'owner' && row.must_change_password) {
    await db.run('UPDATE users SET must_change_password = 0 WHERE id = ?', row.user_id);
  }
  await createSession(req, res, row.user_id);
  return {
    ok: true,
    user: { id: row.user_id, name: row.name, email: row.email, role: row.role, title: row.title, must_change_password: mustChange }
  };
});

route('POST', '/api/auth/password', async ({ req, res }) => {
  const user = await requireUser(req, { allowTempPassword: true });
  const b = await readJson(req);
  const currentPassword = String(b.currentPassword || '');
  const newPassword = String(b.newPassword || '');
  if (newPassword.length < 8) fail(400, 'New password must be at least 8 characters');
  const row = await db.get('SELECT password_hash, must_change_password FROM users WHERE id = ?', user.id);
  if (!row.must_change_password && !A.verifyPassword(currentPassword, row.password_hash)) {
    fail(400, 'Current password is incorrect');
  }
  await db.run('UPDATE users SET password_hash = ?, must_change_password = 0, failed_attempts = 0, locked_until = NULL WHERE id = ?', A.hashPassword(newPassword), user.id);
  // Revoke all previous sessions and rotate caller's session token.
  await db.run('DELETE FROM sessions WHERE user_id = ?', user.id);
  await createSession(req, res, user.id);
  return { ok: true };
});

route('POST', '/api/logout', async ({ req, res }) => {
  const token = cookies(req).sid;
  if (token) await db.run('DELETE FROM sessions WHERE token = ?', token);
  clearSessionCookie(res);
  return { ok: true };
});

route('GET', '/api/me', async ({ req }) => ({ user: await requireUser(req, { allowTempPassword: true }) }));

// ---- Notifications APIs ----
route('GET', '/api/notifications', async ({ req }) => {
  const user = await requireUser(req);
  const items = await db.all('SELECT id, student_id, kind, title, body, at, read_at FROM notifications WHERE user_id = ? ORDER BY at DESC LIMIT 30', user.id);
  const unread = items.filter(i => !i.read_at).length;
  return { items, unread };
});

route('POST', '/api/notifications/read', async ({ req }) => {
  const user = await requireUser(req);
  const b = await readJson(req);
  if (b.id) {
    await db.run('UPDATE notifications SET read_at = ? WHERE id = ? AND user_id = ? AND read_at IS NULL', now(), Number(b.id), user.id);
  } else {
    await db.run('UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL', now(), user.id);
  }
  return { ok: true };
});

// ---- Student List & Activity ----
route('GET', '/api/students', async ({ req }) => {
  const user = await requireUser(req);
  let ids;
  if (user.role === 'admin') {
    ids = (await db.all('SELECT id FROM students WHERE archived = 0 ORDER BY id')).map(r => r.id);
  } else {
    const col = { student: 'user_id', faculty: 'faculty_id', owner: 'owner_id' }[user.role];
    ids = (await db.all(`SELECT id FROM students WHERE ${col} = ? AND archived = 0`, user.id)).map(r => r.id);
  }
  const list = (await Promise.all(ids.map(async id => summary(await loadStudent(id), user.role))))
    .sort((a, b) => a.name.localeCompare(b.name));
  return { students: list };
});

route('GET', '/api/activity', async ({ req }) => {
  const user = await requireUser(req);
  let where = 's.archived = 0';
  const args = [];
  if (user.role !== 'admin') {
    const col = { student: 'user_id', faculty: 'faculty_id', owner: 'owner_id' }[user.role];
    where += ` AND s.${col} = ?`;
    args.push(user.id);
  }
  const items = await db.all(`SELECT a.text, a.at, a.student_id, u.name, u.role, su.name AS student_name
    FROM activity a JOIN students s ON s.id = a.student_id JOIN users su ON su.id = s.user_id
    LEFT JOIN users u ON u.id = a.user_id
    WHERE ${where} AND a.audience IN ${AUDIENCE[user.role]} ORDER BY a.at DESC LIMIT 20`, ...args);
  return { items };
});

route('GET', '/api/students/:id', async ({ req, params }) => {
  const user = await requireUser(req);
  const { s, role } = await accessStudent(user, params.id);
  return detail(user, s, role);
});

// GDPR-style export of a project's data (role-scoped so students never leak hidden marks).
route('GET', '/api/students/:id/export', async ({ req, params }) => {
  const user = await requireUser(req);
  const { s, role } = await accessStudent(user, params.id);
  const data = await detail(user, s, role);
  return { exportedAt: now(), exportedBy: user.email, project: data };
});

// ---- Analytics (Faculty sees own cohort, Admin sees all) ----
async function computeAnalytics(rows) {
  const byBand = Object.fromEntries(F.bands.map(b => [b.label, 0]));
  const byDomain = {};
  const byTier = { 1: 0, 2: 0, 3: 0, unset: 0 };
  const byFaculty = {};
  const touchpoints = F.milestones.map(m => ({ key: m.key, title: m.title, week: m.week, done: 0, overdue: 0 }));
  const tpMap = Object.fromEntries(touchpoints.map(t => [t.key, t]));
  let totalReleased = 0, totalLocked = 0, totalOpen = 0, totalFlagged = 0, totalConsent = 0, totalOverdueStudents = 0;

  for (const s of rows) {
    if (s.grade_state === 'released') totalReleased++;
    else if (s.grade_state === 'locked') totalLocked++;
    else totalOpen++;
    if (s.nda_accepted) totalConsent++;
    const dom = s.domain || 'Unassigned';
    byDomain[dom] = (byDomain[dom] || 0) + 1;
    byTier[s.tier || 'unset'] = (byTier[s.tier || 'unset'] || 0) + 1;

    const [ms, scores] = await Promise.all([milestoneView(s), rubricScores(s.id)]);
    let hasOverdue = false;
    for (const m of ms) {
      if (m.status === 'done') tpMap[m.key].done++;
      if (m.status === 'overdue') { tpMap[m.key].overdue++; hasOverdue = true; }
    }
    if (hasOverdue) totalOverdueStudents++;
    const t = totals(scores);
    if (mismatch(t, s)) totalFlagged++;
    if (t.complete && t.band) byBand[t.band.label]++;

    const fKey = String(s.faculty_id);
    if (!byFaculty[fKey]) {
      byFaculty[fKey] = {
        id: s.faculty_id, name: s.faculty_name, students: 0, released: 0, overdue: 0, flagged: 0,
        facPctSum: 0, facPctN: 0, valCount: 0, valOk: 0
      };
    }
    const f = byFaculty[fKey];
    f.students++;
    if (s.grade_state === 'released') f.released++;
    if (hasOverdue) f.overdue++;
    if (mismatch(t, s)) f.flagged++;
    if (t.facultyComplete) { f.facPctSum += t.total; f.facPctN++; }
    if (s.owner_validation_status) { f.valCount++; if (s.owner_validation_status === 'validated') f.valOk++; }
  }

  return {
    totalStudents: rows.length,
    gradeStates: { open: totalOpen, locked: totalLocked, released: totalReleased },
    consentAccepted: totalConsent,
    overdueStudents: totalOverdueStudents,
    flaggedProjects: totalFlagged,
    bands: byBand,
    domains: byDomain,
    tiers: byTier,
    touchpoints,
    facultyCalibration: Object.values(byFaculty).map(f => ({
      id: f.id, name: f.name, students: f.students, released: f.released,
      overdue: f.overdue, flagged: f.flagged,
      avgFacultyPct: f.facPctN ? Math.round(f.facPctSum / f.facPctN) : null,
      avgOwnerPct: f.valCount ? Math.round((f.valOk / f.valCount) * 100) : null
    }))
  };
}

route('GET', '/api/analytics', async ({ req }) => {
  const user = await requireUser(req);
  if (user.role !== 'faculty' && user.role !== 'admin') fail(403, 'Analytics is for faculty and admins');
  const ids = user.role === 'admin'
    ? (await db.all('SELECT id FROM students WHERE archived = 0')).map(r => r.id)
    : (await db.all('SELECT id FROM students WHERE faculty_id = ? AND archived = 0', user.id)).map(r => r.id);
  const rows = await Promise.all(ids.map(id => loadStudent(id)));
  return computeAnalytics(rows);
});

// ---- Student Proposal & Versioning ----
route('PUT', '/api/students/:id/proposal', async ({ req, params }) => {
  const user = await requireUser(req);
  const { s, role } = await accessStudent(user, params.id);
  if (role !== 'student') fail(403, 'Only the student can edit the proposal');
  if (await db.get("SELECT 1 FROM milestone_status WHERE student_id = ? AND key = 'f_scope'", s.id)) {
    fail(409, 'The proposal is already approved');
  }
  const b = await readJson(req);
  const title = text(b.project_title, 160, 'Project title');
  const problem = text(b.problem, 1500, 'Problem statement');
  const domain = b.domain ? String(b.domain) : null;
  if (domain && !F.domains.some(d => d.domain === domain)) fail(400, 'Unknown domain');
  const tier = b.tier ? Number(b.tier) : null;
  if (tier !== null && ![1, 2, 3].includes(tier)) fail(400, 'Tier must be 1, 2 or 3');
  const fp = fingerprint(title);
  if (fp) {
    const dup = await db.get(
      'SELECT id FROM students WHERE user_id = ? AND problem_fingerprint = ? AND id <> ? AND archived = 0',
      s.user_id, fp, s.id
    );
    if (dup) fail(409, 'You already have another project with this exact problem title. Each student–problem statement must be unique.');
  }
  await db.run('UPDATE students SET project_title = ?, problem = ?, domain = ?, tier = ?, problem_fingerprint = ? WHERE id = ?',
    title, problem, domain, tier, fp, s.id);
  await db.run('INSERT INTO proposal_versions (student_id, user_id, project_title, problem, domain, tier, at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    s.id, user.id, title, problem, domain, tier, now());
  await log(s.id, user.id, 'Updated the project proposal');
  return detail(user, await loadStudent(s.id), role);
});

// Student creates an additional problem statement / project (opt-in family_business or standard track).
route('POST', '/api/students/self-opt-in', async ({ req }) => {
  const user = await requireUser(req);
  if (user.role !== 'student') fail(403, 'Only students can start a new project');
  const b = await readJson(req);
  const track = b.track === 'standard' ? 'standard' : 'family_business';
  const title = text(b.project_title, 160, 'Problem title');
  const problem = text(b.problem, 1500, 'Problem statement');
  const biz = text(b.business_name, 120, 'Business / case name');
  const domain = b.domain && F.domains.some(d => d.domain === b.domain) ? b.domain : null;
  const tier = [1, 2, 3].includes(Number(b.tier)) ? Number(b.tier) : 1;
  if (!title) fail(400, 'Enter a unique problem title for this project');
  const fp = fingerprint(title);
  if (await db.get('SELECT id FROM students WHERE user_id = ? AND problem_fingerprint = ? AND archived = 0', user.id, fp)) {
    fail(409, 'You already have a project with this exact problem title. Choose a unique problem statement.');
  }
  const existing = await db.get('SELECT faculty_id, owner_id, owner_relation, cohort_id, roll_no, batch, business_name, business_sector FROM students WHERE user_id = ? ORDER BY id LIMIT 1', user.id);
  if (!existing) fail(400, 'Ask your program admin to assign a faculty mentor first.');
  const ownerId = track === 'family_business' ? existing.owner_id : null;
  const r = await db.run(`INSERT INTO students
    (user_id, faculty_id, owner_id, cohort_id, track, opt_in_at, owner_relation, roll_no, batch, business_name, business_sector, domain, tier, project_title, problem, problem_fingerprint, grade_state, archived)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', 0)`,
  user.id, existing.faculty_id, ownerId, existing.cohort_id, track, now(),
  track === 'family_business' ? existing.owner_relation : null,
  existing.roll_no, existing.batch,
  biz || (track === 'family_business' ? existing.business_name : 'Standard / alternate case study'),
  existing.business_sector, domain, tier, title, problem, fp);
  await db.run('INSERT INTO proposal_versions (student_id, user_id, project_title, problem, domain, tier, at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    r.lastInsertRowid, user.id, title, problem, domain, tier, now());
  await log(r.lastInsertRowid, user.id, `Started new ${track === 'standard' ? 'standard-track' : 'family-business'} problem: ${title}`);
  return detail(user, await loadStudent(r.lastInsertRowid), 'student');
});

// Business Owner: validate learning outcomes (advisory feedback only; NOT direct marks).
route('POST', '/api/students/:id/validate-outcomes', async ({ req, params }) => {
  const user = await requireUser(req);
  const { s, role } = await accessStudent(user, params.id);
  if (role !== 'owner') fail(403, 'Only the business owner can validate learning outcomes');
  if (s.grade_state !== 'open') fail(409, 'The project is locked');
  const b = await readJson(req);
  const status = String(b.status || '');
  if (!F.outcomeValidation.some(o => o.id === status)) fail(400, 'Choose Validated, Partially validated, or Needs work');
  const note = text(b.note, 1000, 'Validation note') || '';
  await db.run('UPDATE students SET owner_validation_status = ?, owner_validation_note = ?, owner_validated_at = ? WHERE id = ?',
    status, note, now(), s.id);
  const label = F.outcomeValidation.find(o => o.id === status).label;
  await log(s.id, user.id, `Validated learning outcomes: ${label}`, 'faculty_owner');
  await notify(db, { userId: s.faculty_id, studentId: s.id, kind: status === 'needs_work' ? 'warn' : 'ok',
    title: `Outcome validation: ${label} (${s.name})`, body: note || 'Owner submitted learning-outcome validation.', email: s.faculty_email });
  return detail(user, await loadStudent(s.id), role);
});

route('GET', '/api/students/:id/proposal-history', async ({ req, params }) => {
  const user = await requireUser(req);
  const { s } = await accessStudent(user, params.id);
  return { versions: await proposalHistoryView(s.id) };
});

// ---- Dossier: Reflection, Video Pitch URL, Context Card URL, Handover Decision ----
route('PUT', '/api/students/:id/dossier', async ({ req, params }) => {
  const user = await requireUser(req);
  const { s, role } = await accessStudent(user, params.id);
  if (role !== 'student') fail(403, 'Only the student edits the dossier');
  if (s.grade_state !== 'open') fail(409, 'The portfolio is locked');
  const b = await readJson(req);
  const reflection = text(b.reflection, 3000, 'Reflection');
  const videoUrl = text(b.video_url, 500, 'Video link');
  const contextUrl = text(b.context_url, 500, 'Context card link');
  if (!A.isSafeHttpsUrl(videoUrl)) fail(400, 'Video link must start with https:// or http://');
  if (!A.isSafeHttpsUrl(contextUrl)) fail(400, 'Context card link must start with https:// or http://');
  const decision = b.handover_decision ? String(b.handover_decision) : null;
  if (decision && !F.handoverDecisions.some(d => d.id === decision)) fail(400, 'Choose scale, tweak or kill');
  await db.run('UPDATE students SET reflection = ?, video_url = ?, context_url = ?, handover_decision = ? WHERE id = ?',
    reflection, videoUrl, contextUrl, decision, s.id);
  const ts = now();
  const sync = async (itemId, val, ev) => {
    if (val) {
      await db.run(`INSERT INTO checklist_status (student_id, item_id, done, evidence, updated_at) VALUES (?, ?, 1, ?, ?)
        ON CONFLICT(student_id, item_id) DO UPDATE SET done = 1, evidence = excluded.evidence, updated_at = excluded.updated_at`,
      s.id, itemId, ev, ts);
    }
  };
  await sync('c9', reflection && reflection.split(/\s+/).filter(Boolean).length >= 30, `${reflection ? reflection.split(/\s+/).filter(Boolean).length : 0}-word reflection saved in portal`);
  await sync('c10', contextUrl, contextUrl);
  await sync('c12', videoUrl, videoUrl);
  await sync('c5', decision, `Decision: ${decision}`);
  await log(s.id, user.id, 'Updated portfolio dossier details');
  return detail(user, await loadStudent(s.id), role);
});

// ---- Business-Owner Digital Consent / NDA ----
route('POST', '/api/students/:id/consent', async ({ req, params }) => {
  const user = await requireUser(req);
  const { s, role } = await accessStudent(user, params.id);
  if (role !== 'owner') fail(403, 'Only the business owner can confirm data consent');
  const b = await readJson(req);
  if (!b.accepted) fail(400, 'Tick the confirmation checkbox to record consent');
  const note = text(b.note, 800, 'Consent note') || 'Data sharing and confidentiality terms confirmed.';
  await db.run('UPDATE students SET nda_accepted = 1, consent_at = ?, consent_by = ?, consent_note = ? WHERE id = ?',
    now(), user.id, note, s.id);
  await log(s.id, user.id, 'Signed data-sharing & confidentiality consent');
  await notify(db, { userId: s.user_id, studentId: s.id, kind: 'ok', title: 'Owner signed data consent', body: note, email: s.email });
  await notify(db, { userId: s.faculty_id, studentId: s.id, kind: 'info', title: `${s.owner_name} signed consent`, body: `${s.name} · ${note}`, email: s.faculty_email });
  return detail(user, await loadStudent(s.id), role);
});

// ---- Deadline Extensions (Faculty / Admin) ----
route('POST', '/api/students/:id/extensions', async ({ req, params }) => {
  const user = await requireUser(req);
  const { s, role } = await accessStudent(user, params.id);
  if (role !== 'faculty' && role !== 'admin') fail(403, 'Only faculty or admins can grant extensions');
  const b = await readJson(req);
  const m = F.milestones.find(x => x.key === b.key);
  if (!m) fail(400, 'Unknown touchpoint');
  const week = Number(b.week);
  if (!Number.isInteger(week) || week < 1 || week > F.TOTAL_WEEKS + 4) fail(400, 'Extension week must be 1–18');
  const reason = text(b.reason, 400, 'Reason') || 'Approved extension';
  const overrides = parseJsonSafe(s.due_overrides, {});
  overrides[m.key] = { week, reason, by: user.name, at: now() };
  await db.run('UPDATE students SET due_overrides = ? WHERE id = ?', JSON.stringify(overrides), s.id);
  await log(s.id, user.id, `Extended “${m.title}” to week ${week}`);
  await notify(db, { userId: s.user_id, studentId: s.id, kind: 'info', title: `Deadline extended to Week ${week}`, body: `${m.title}: ${reason}`, email: s.email });
  return detail(user, await loadStudent(s.id), role);
});

// ---- Touchpoints ----
route('POST', '/api/students/:id/milestones/:key', async ({ req, params }) => {
  const user = await requireUser(req);
  const { s, role } = await accessStudent(user, params.id);
  const m = F.milestones.find(x => x.key === params.key);
  if (!m) fail(404, 'Unknown touchpoint');
  if (m.role !== effectiveRole(role)) fail(403, `Only the ${m.role === 'owner' ? 'business owner' : m.role} can complete this`);
  if (m.key === 'f_grade') fail(400, 'Final grading is completed by locking the grade');
  const view = (await milestoneView(s)).find(x => x.key === m.key);
  if (view.status === 'done') fail(409, 'Already completed');
  if (!view.ready) fail(409, 'An earlier step must be completed first');
  const b = await readJson(req);
  const note = text(b.note, 1000, 'Note');

  if (m.key === 's_pitch') {
    if (!s.project_title || !s.problem || !s.domain || !s.tier) fail(400, 'Fill in the title, problem, domain and tier before submitting');
  }
  if (m.key === 'o_access' && !note) fail(400, 'Please describe what data the student may use and any budget');
  if (m.key === 'o_verify') {
    if (!s.owner_validation_status) fail(400, 'Select your learning-outcome validation status before completing');
  }
  await db.run('INSERT INTO milestone_status (student_id, key, note, by_user, at) VALUES (?, ?, ?, ?, ?)', s.id, m.key, note, user.id, now());
  if (TODO_FROM.includes(m.key) && note && note.length > 12) await addTodo(s.id, user.id, 'ms:' + m.key, note);
  await log(s.id, user.id, `Completed: ${m.title}`);

  // Notify the relevant stakeholders.
  if (role === 'student') {
    await notify(db, { userId: s.faculty_id, studentId: s.id, kind: 'info', title: `${s.name}: ${m.title}`, body: note || '', email: s.faculty_email });
    if (m.key === 's_pitch' && s.owner_id) {
      await notify(db, { userId: s.owner_id, studentId: s.id, kind: 'info', title: `Action needed: Data access for ${s.name}`, body: `${s.name} submitted their project pitch. Please sign consent & data access.`, email: s.owner_email });
    }
  } else {
    await notify(db, { userId: s.user_id, studentId: s.id, kind: 'ok', title: `${user.name} completed: ${m.title}`, body: note || '', email: s.email });
  }
  return detail(user, await loadStudent(s.id), role);
});

route('POST', '/api/students/:id/request-changes', async ({ req, params }) => {
  const user = await requireUser(req);
  const { s, role } = await accessStudent(user, params.id);
  if (role !== 'faculty' && role !== 'admin') fail(403, 'Only faculty can request changes');
  if (await db.get("SELECT 1 FROM milestone_status WHERE student_id = ? AND key = 'f_scope'", s.id)) {
    fail(409, 'The scope is already approved');
  }
  const b = await readJson(req);
  const note = text(b.note, 1000, 'Note');
  if (!note) fail(400, 'Say what needs to change');
  await db.run("DELETE FROM milestone_status WHERE student_id = ? AND key = 's_pitch'", s.id);
  await db.run('INSERT INTO comments (student_id, user_id, text, at) VALUES (?, ?, ?, ?)', s.id, user.id, `Changes requested on the pitch: ${note}`, now());
  await addTodo(s.id, user.id, 'changes', note);
  await log(s.id, user.id, 'Sent the pitch back for changes');
  await notify(db, { userId: s.user_id, studentId: s.id, kind: 'warn', title: 'Changes requested on your pitch', body: note, email: s.email });
  return detail(user, await loadStudent(s.id), role);
});

// ---- Competence & Rubric ----
route('PUT', '/api/students/:id/competence', async ({ req, params }) => {
  const user = await requireUser(req);
  const { s, role } = await accessStudent(user, params.id);
  const b = await readJson(req);
  const comp = F.competencies.find(c => c.id === b.compId);
  if (!comp) fail(400, 'Unknown competency');
  const field = { student: 'baseline', faculty: 'faculty', owner: 'parent', admin: 'faculty' }[role];
  if (s.grade_state !== 'open') fail(409, 'Ratings are locked');
  if (field === 'parent' && !comp.parentRates) fail(400, 'This competency is rated by faculty only');
  const v = b.value === null ? null : Number(b.value);
  if (v !== null && (!Number.isFinite(v) || v < 1 || v > 5 || (v * 2) % 1 !== 0)) fail(400, 'Rating must be 1–5 in steps of 0.5');
  await db.run(`INSERT INTO competence (student_id, comp_id, ${field}) VALUES (?, ?, ?)
     ON CONFLICT(student_id, comp_id) DO UPDATE SET ${field} = excluded.${field}`, s.id, comp.id, v);
  await log(s.id, user.id, `Rated ${comp.label.toLowerCase()}: ${v === null ? 'cleared' : v + '/5'}`,
    (role === 'faculty' || role === 'admin') ? 'faculty' : role === 'owner' ? 'faculty_owner' : 'all');
  return detail(user, await loadStudent(s.id), role);
});

route('PUT', '/api/students/:id/rubric', async ({ req, params }) => {
  const user = await requireUser(req);
  const { s, role } = await accessStudent(user, params.id);
  const b = await readJson(req);
  const c = F.rubric.find(r => r.id === b.criterionId);
  if (!c) fail(400, 'Unknown criterion');
  const eff = effectiveRole(role);
  if (eff !== 'faculty') fail(403, 'Faculty awards all 100 marks. Business owners provide learning-outcome validation instead.');
  if (s.grade_state !== 'open') fail(409, 'The grade is locked');
  const v = b.score === null ? null : Number(b.score);
  if (v !== null && (!Number.isInteger(v) || v < 0 || v > c.max)) fail(400, `Score must be a whole number from 0 to ${c.max}`);
  await db.run(`INSERT INTO rubric_scores (student_id, criterion_id, score) VALUES (?, ?, ?)
     ON CONFLICT(student_id, criterion_id) DO UPDATE SET score = excluded.score`, s.id, c.id, v);
  await log(s.id, user.id, `Scored “${c.title}”: ${v === null ? 'cleared' : `${v}/${c.max}`}`, 'faculty');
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

// ---- Comments, To-dos, Nudges ----
route('POST', '/api/students/:id/comments', async ({ req, params }) => {
  const user = await requireUser(req);
  const { s, role } = await accessStudent(user, params.id);
  enforceRate(req, 'comment', 30, 60_000, user.id);
  const b = await readJson(req);
  const t = text(b.text, 2000, 'Message');
  if (!t) fail(400, 'Write a message first');
  await db.run('INSERT INTO comments (student_id, user_id, text, at) VALUES (?, ?, ?, ?)', s.id, user.id, t, now());
  const recipients = [
    [s.user_id, s.email], [s.faculty_id, s.faculty_email], [s.owner_id, s.owner_email]
  ].filter(([uid]) => uid !== user.id);
  for (const [uid, em] of recipients) {
    await notify(db, { userId: uid, studentId: s.id, kind: 'info', title: `${user.name} posted a message`, body: t.slice(0, 200), email: em });
  }
  return detail(user, await loadStudent(s.id), role);
});

route('POST', '/api/students/:id/todos', async ({ req, params }) => {
  const user = await requireUser(req);
  const { s, role } = await accessStudent(user, params.id);
  if (role === 'student') fail(403, 'Only the mentor or family member adds to-dos');
  if (s.grade_state !== 'open') fail(409, 'The project is locked');
  const body = text((await readJson(req)).text, 500, 'To-do');
  if (!body) fail(400, 'Write what the student should do');
  await addTodo(s.id, user.id, 'manual', body);
  await log(s.id, user.id, 'Added a to-do for the student');
  await notify(db, { userId: s.user_id, studentId: s.id, kind: 'warn', title: `New feedback to-do from ${user.name}`, body, email: s.email });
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
    await db.run('INSERT INTO comments (student_id, user_id, text, at) VALUES (?, ?, ?, ?)',
      s.id, user.id, `✓ Done: “${short}”${note ? ` — ${note}` : ''}`, now());
    await log(s.id, user.id, 'Ticked off a to-do');
    if (td.by_user) await notify(db, { userId: td.by_user, studentId: s.id, kind: 'ok', title: `${s.name} completed a to-do`, body: note || short });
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

route('POST', '/api/students/:id/nudge', async ({ req, params }) => {
  const user = await requireUser(req);
  const { s, role } = await accessStudent(user, params.id);
  if (role === 'student') fail(403, 'Only the mentor or family member sends reminders');
  if (s.grade_state !== 'open') fail(409, 'The project is locked');
  const body = text((await readJson(req)).text, 400, 'Reminder');
  if (!body) fail(400, 'Write the reminder first');
  const since = new Date(Date.now() - 12 * 3600 * 1000).toISOString();
  if (await db.get('SELECT id FROM nudges WHERE student_id = ? AND from_user = ? AND at > ?', s.id, user.id, since)) {
    fail(429, `You already reminded ${s.name.split(' ')[0]} in the last 12 hours`);
  }
  await db.run('INSERT INTO nudges (student_id, from_user, text, at) VALUES (?, ?, ?, ?)', s.id, user.id, body, now());
  await log(s.id, user.id, 'Sent a reminder');
  await notify(db, { userId: s.user_id, studentId: s.id, kind: 'warn', title: `Reminder from ${user.name}`, body, email: s.email });
  return detail(user, await loadStudent(s.id), role);
});

route('PUT', '/api/students/:id/nudges/:nid/seen', async ({ req, params }) => {
  const user = await requireUser(req);
  const { s, role } = await accessStudent(user, params.id);
  if (role !== 'student') fail(403, 'Only the student marks reminders as seen');
  await db.run('UPDATE nudges SET seen_at = ? WHERE id = ? AND student_id = ? AND seen_at IS NULL', now(), Number(params.nid), s.id);
  return detail(user, await loadStudent(s.id), role);
});

// ---- Grade Lock / Unlock / Release ----
route('POST', '/api/students/:id/grade/:action', async ({ req, params }) => {
  const user = await requireUser(req);
  const { s, role } = await accessStudent(user, params.id);
  if (role !== 'faculty' && role !== 'admin') fail(403, 'Only faculty can lock or release grades');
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
    await notify(db, { userId: s.user_id, studentId: s.id, kind: 'ok', title: 'Your final grade is released', body: 'Open Marks in the portal to see your scores and Week 14 ratings.', email: s.email });
    await notify(db, { userId: s.owner_id, studentId: s.id, kind: 'ok', title: `Final grade released for ${s.name}`, body: 'You can now view the complete 100-mark breakdown.', email: s.owner_email });
  } else {
    fail(404, 'Unknown action');
  }
  return detail(user, await loadStudent(s.id), role);
});

// ---- Grade Appeals ----
route('POST', '/api/students/:id/appeals', async ({ req, params }) => {
  const user = await requireUser(req);
  const { s, role } = await accessStudent(user, params.id);
  if (role !== 'student') fail(403, 'Only the student can submit a grade appeal');
  if (s.grade_state !== 'released') fail(409, 'Appeals can only be submitted after the grade is released');
  const reason = text((await readJson(req)).reason, 1200, 'Appeal reason');
  if (!reason) fail(400, 'Explain what you would like reviewed');
  await db.run("INSERT INTO grade_appeals (student_id, user_id, reason, status, at) VALUES (?, ?, ?, 'open', ?)", s.id, user.id, reason, now());
  await log(s.id, user.id, 'Submitted a grade review request');
  await notify(db, { userId: s.faculty_id, studentId: s.id, kind: 'warn', title: `Grade appeal from ${s.name}`, body: reason, email: s.faculty_email });
  return detail(user, await loadStudent(s.id), role);
});

route('PUT', '/api/students/:id/appeals/:aid', async ({ req, params }) => {
  const user = await requireUser(req);
  const { s, role } = await accessStudent(user, params.id);
  if (role !== 'faculty' && role !== 'admin') fail(403, 'Only faculty or admins can resolve appeals');
  const ap = await db.get('SELECT * FROM grade_appeals WHERE id = ? AND student_id = ?', Number(params.aid), s.id);
  if (!ap) fail(404, 'Appeal not found');
  const b = await readJson(req);
  const status = ['open', 'reviewed', 'resolved'].includes(b.status) ? b.status : 'resolved';
  const resolution = text(b.resolution, 1200, 'Resolution');
  await db.run('UPDATE grade_appeals SET status = ?, resolution = ?, resolved_by = ?, resolved_at = ? WHERE id = ?',
    status, resolution, user.id, status === 'open' ? null : now(), ap.id);
  await log(s.id, user.id, `Updated grade appeal status to ${status}`);
  await notify(db, { userId: s.user_id, studentId: s.id, kind: 'info', title: `Grade appeal ${status}`, body: resolution || '', email: s.email });
  return detail(user, await loadStudent(s.id), role);
});

// ---- Files (Student evidence + Owner signed endorsement + Faculty feedback) ----
const MAX_UPLOAD = 4 * 1024 * 1024;
const FILE_TYPES = {
  '.pdf': 'application/pdf', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp',
  '.doc': 'application/msword', '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xls': 'application/vnd.ms-excel', '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.ppt': 'application/vnd.ms-powerpoint', '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  '.csv': 'text/csv; charset=utf-8', '.txt': 'text/plain; charset=utf-8'
};
const INLINE = new Set(['.pdf', '.png', '.jpg', '.jpeg', '.webp', '.txt', '.csv']);
const STUDENT_SLOTS = new Set([...F.checklist.flatMap(g => g.items.map(i => i.id)), 's_pitch', 's_mid', 's_defence']);
const OWNER_SLOTS = new Set(['o_endorsement', 'c13']);
const FACULTY_SLOTS = new Set(['f_feedback', 'f_audit']);

route('POST', '/api/students/:id/files', async ({ req, params, url }) => {
  const user = await requireUser(req);
  const { s, role } = await accessStudent(user, params.id);
  enforceRate(req, 'upload', 30, 60_000, user.id);
  if (s.grade_state !== 'open') fail(409, 'The portfolio is locked');
  const item = url.searchParams.get('item');
  const allowed = role === 'student' ? STUDENT_SLOTS.has(item)
    : role === 'owner' ? OWNER_SLOTS.has(item)
    : (FACULTY_SLOTS.has(item) || OWNER_SLOTS.has(item) || STUDENT_SLOTS.has(item));
  if (!allowed) fail(403, 'You cannot upload files to this slot');

  let name;
  try { name = decodeURIComponent(req.headers['x-file-name'] || ''); } catch { fail(400, 'Bad file name'); }
  name = path.basename(name).replace(/[\x00-\x1f"\\/<>:|?*]/g, '_').slice(0, 150).trim();
  if (!name) fail(400, 'File name missing');
  const ext = path.extname(name).toLowerCase();
  if (!FILE_TYPES[ext]) fail(400, 'File type not allowed. Use PDF, Word, Excel, PowerPoint, CSV, text or an image.');
  if ((await db.get('SELECT COUNT(*) AS n FROM files WHERE student_id = ?', s.id)).n >= 60) fail(400, 'File limit reached (60 per project)');
  if (Number(req.headers['content-length']) > MAX_UPLOAD) fail(413, `File is too large (max ${MAX_UPLOAD / 1048576} MB)`);
  const body = await readRaw(req, MAX_UPLOAD);
  if (!body.length) fail(400, 'The file is empty');
  if (!A.verifyMagicBytes(ext, body)) fail(400, 'File content does not match its file extension.');

  await db.run("INSERT INTO files (student_id, item_id, user_id, name, size, stored, mime_verified, storage_provider, at, data) VALUES (?, ?, ?, ?, ?, '', 1, 'db', ?, ?)",
    s.id, item, user.id, name, body.length, now(), body);

  const checkItem = F.checklist.flatMap(g => g.items).find(i => i.id === item);
  if (checkItem) {
    await db.run(`INSERT INTO checklist_status (student_id, item_id, done, evidence, updated_at) VALUES (?, ?, 1, NULL, ?)
       ON CONFLICT(student_id, item_id) DO UPDATE SET done = 1, updated_at = excluded.updated_at`, s.id, item, now());
  }
  const slotLabel = checkItem ? checkItem.text.split(':')[0]
    : item === 'o_endorsement' ? 'Owner endorsement'
    : item === 'f_feedback' ? 'Faculty feedback'
    : (F.milestones.find(m => m.key === item)?.title || item);
  await log(s.id, user.id, `Uploaded “${name}” to ${slotLabel}`);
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
    'Content-Security-Policy': "sandbox; default-src 'none'; img-src 'self'; style-src 'unsafe-inline'",
    'Cache-Control': 'private, no-store'
  });
  res.end(body);
  return STREAM;
});

route('DELETE', '/api/files/:id', async ({ req, params }) => {
  const user = await requireUser(req);
  const { f, s, role } = await loadFile(user, params.id);
  if (f.user_id !== user.id && role !== 'admin') fail(403, 'Only the uploader or an admin can remove this file');
  if (s.grade_state !== 'open' && role !== 'admin') fail(409, 'The portfolio is locked');
  await db.run('DELETE FROM files WHERE id = ?', f.id);
  if (f.stored) fs.rmSync(path.join(UPLOAD_DIR, f.stored), { force: true });
  await log(s.id, user.id, `Removed file “${f.name}”`);
  return detail(user, await loadStudent(s.id), role);
});

// ---- Faculty/Admin Week Override ----
route('PUT', '/api/settings/week', async ({ req }) => {
  const user = await requireUser(req);
  if (user.role !== 'faculty' && user.role !== 'admin') fail(403, 'Only faculty or admins can change the week');
  const b = await readJson(req);
  if (b.week === null || b.week === '' || b.week === 'auto') {
    await db.run("DELETE FROM settings WHERE key = 'week_override'");
    return { currentWeek: await currentWeek(), weekOverride: null };
  }
  const w = Number(b.week);
  if (!Number.isInteger(w) || w < 1 || w > F.TOTAL_WEEKS) fail(400, 'Week must be 1–14');
  await db.run("INSERT INTO settings (key, value) VALUES ('week_override', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", String(w));
  await db.run("INSERT INTO settings (key, value) VALUES ('current_week', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", String(w));
  return { currentWeek: w, weekOverride: String(w) };
});

// ================================================================ ADMIN / HOD APIs
async function getEmailStats() {
  const dayStart = new Date().toISOString().slice(0, 10) + 'T00:00:00.000Z';
  const [todayRows, totalRow, lastQuotaRow, recent] = await Promise.all([
    db.all('SELECT status, COUNT(*) AS n FROM email_logs WHERE at >= ? GROUP BY status', dayStart),
    db.get("SELECT COUNT(*) AS n FROM email_logs WHERE status = 'sent'"),
    db.get('SELECT remaining_quota, at FROM email_logs WHERE remaining_quota IS NOT NULL ORDER BY id DESC LIMIT 1'),
    db.all('SELECT id, recipient, subject, provider, status, error, remaining_quota, at FROM email_logs ORDER BY id DESC LIMIT 10')
  ]);
  const map = Object.fromEntries(todayRows.map(r => [r.status, Number(r.n)]));
  const sentToday = map.sent || 0;
  const failedToday = map.failed || 0;
  const provider = activeEmailProvider();
  const dailyQuota = Number(process.env.GAS_DAILY_QUOTA) || (provider === 'gas' ? 100 : null);
  const remainingQuota = (lastQuotaRow && lastQuotaRow.at >= dayStart)
    ? Number(lastQuotaRow.remaining_quota)
    : (dailyQuota !== null ? Math.max(0, dailyQuota - sentToday) : null);
  return {
    provider,
    configured: isEmailConfigured(),
    sentToday,
    failedToday,
    totalSent: Number(totalRow?.n || 0),
    dailyQuota,
    remainingQuota,
    recent
  };
}

route('GET', '/api/admin/email-stats', async ({ req }) => {
  await requireAdmin(req);
  return getEmailStats();
});

route('GET', '/api/admin/overview', async ({ req }) => {
  await requireAdmin(req);
  const [cohorts, users, studentIds, recentAudit, openAppeals, emailStats] = await Promise.all([
    db.all('SELECT * FROM cohorts ORDER BY archived, start_date DESC, name'),
    db.all('SELECT id, name, email, role, title, active, must_change_password, created_at FROM users ORDER BY role, name'),
    db.all('SELECT id FROM students WHERE archived = 0'),
    db.all(`SELECT a.id, a.text, a.at, a.audience, u.name AS by_name, su.name AS student_name, a.student_id
      FROM activity a LEFT JOIN users u ON u.id = a.user_id
      JOIN students s ON s.id = a.student_id JOIN users su ON su.id = s.user_id
      ORDER BY a.at DESC LIMIT 25`),
    db.get("SELECT COUNT(*) AS n FROM grade_appeals WHERE status = 'open'"),
    getEmailStats()
  ]);
  const rows = await Promise.all(studentIds.map(r => loadStudent(r.id)));
  const analytics = await computeAnalytics(rows);
  return {
    analytics,
    openAppeals: openAppeals.n,
    emailStats,
    cohorts,
    usersCount: {
      total: users.length,
      active: users.filter(u => u.active).length,
      students: users.filter(u => u.role === 'student').length,
      faculty: users.filter(u => u.role === 'faculty').length,
      owners: users.filter(u => u.role === 'owner').length,
      admins: users.filter(u => u.role === 'admin').length
    },
    currentWeek: await currentWeek(),
    weekOverride: await setting('week_override'),
    recentAudit
  };
});

route('GET', '/api/admin/cohorts', async ({ req }) => {
  await requireAdmin(req);
  const cohorts = await db.all(`SELECT c.*, (SELECT COUNT(*) FROM students s WHERE s.cohort_id = c.id) AS student_count
    FROM cohorts c ORDER BY c.archived, c.start_date DESC, c.name`);
  return { cohorts };
});

route('POST', '/api/admin/cohorts', async ({ req }) => {
  await requireAdmin(req);
  const b = await readJson(req);
  const name = text(b.name, 100, 'Cohort name');
  const year = text(b.academic_year, 40, 'Academic year') || '2026–27';
  const start = text(b.start_date, 20, 'Start date');
  const end = text(b.end_date, 20, 'End date');
  if (!name || !start || !end) fail(400, 'Name, start date and end date are required');
  const existing = await db.get('SELECT id FROM cohorts WHERE LOWER(name) = LOWER(?)', name);
  if (existing) fail(409, 'A cohort with that name already exists');
  const r = await db.run('INSERT INTO cohorts (name, academic_year, start_date, end_date, archived, created_at) VALUES (?, ?, ?, ?, 0, ?)',
    name, year, start, end, now());
  return { cohort: await db.get('SELECT * FROM cohorts WHERE id = ?', r.lastInsertRowid) };
});

route('PUT', '/api/admin/cohorts/:id', async ({ req, params }) => {
  await requireAdmin(req);
  const id = Number(params.id);
  const existing = await db.get('SELECT * FROM cohorts WHERE id = ?', id);
  if (!existing) fail(404, 'Cohort not found');
  const b = await readJson(req);
  const name = text(b.name ?? existing.name, 100, 'Cohort name');
  const year = text(b.academic_year ?? existing.academic_year, 40, 'Academic year');
  const start = text(b.start_date ?? existing.start_date, 20, 'Start date');
  const end = text(b.end_date ?? existing.end_date, 20, 'End date');
  const archived = b.archived === undefined ? existing.archived : (b.archived ? 1 : 0);
  await db.run('UPDATE cohorts SET name = ?, academic_year = ?, start_date = ?, end_date = ?, archived = ? WHERE id = ?',
    name, year, start, end, archived, id);
  return { cohort: await db.get('SELECT * FROM cohorts WHERE id = ?', id) };
});

route('GET', '/api/admin/users', async ({ req }) => {
  await requireAdmin(req);
  const users = await db.all('SELECT id, name, email, role, title, active, must_change_password, created_at FROM users ORDER BY role, name');
  return { users };
});

route('POST', '/api/admin/users', async ({ req }) => {
  await requireAdmin(req);
  const b = await readJson(req);
  const name = text(b.name, 120, 'Name');
  const email = validEmail(b.email);
  const role = String(b.role || '');
  if (!name || !['student', 'faculty', 'owner', 'admin'].includes(role)) fail(400, 'Valid name and role are required');
  const title = text(b.title, 120, 'Title');
  const existing = await db.get('SELECT id FROM users WHERE LOWER(email) = ?', email);
  if (existing) fail(409, 'Email is already registered');
  const tempPassword = b.password ? String(b.password) : A.generateTempPassword();
  if (tempPassword.length < 8) fail(400, 'Password must be at least 8 characters');
  const r = await db.run('INSERT INTO users (name, email, role, title, password_hash, active, must_change_password, created_at) VALUES (?, ?, ?, ?, ?, 1, 1, ?)',
    name, email, role, title, A.hashPassword(tempPassword), now());
  const user = await db.get('SELECT id, name, email, role, title, active, must_change_password, created_at FROM users WHERE id = ?', r.lastInsertRowid);
  return { user, tempPassword: b.password ? undefined : tempPassword };
});

route('PUT', '/api/admin/users/:id', async ({ req, params }) => {
  const admin = await requireAdmin(req);
  const id = Number(params.id);
  const existing = await db.get('SELECT * FROM users WHERE id = ?', id);
  if (!existing) fail(404, 'User not found');
  const b = await readJson(req);
  if (id === admin.id && b.active === false) fail(400, 'You cannot deactivate your own admin account');
  const name = text(b.name ?? existing.name, 120, 'Name');
  const title = b.title === undefined ? existing.title : text(b.title, 120, 'Title');
  const active = b.active === undefined ? existing.active : (b.active ? 1 : 0);
  let tempPassword;
  if (b.resetPassword) {
    tempPassword = A.generateTempPassword();
    await db.run('UPDATE users SET password_hash = ?, must_change_password = 1 WHERE id = ?', A.hashPassword(tempPassword), id);
  }
  await db.run('UPDATE users SET name = ?, title = ?, active = ? WHERE id = ?', name, title, active, id);
  if (!active) await db.run('DELETE FROM sessions WHERE user_id = ?', id);
  const user = await db.get('SELECT id, name, email, role, title, active, must_change_password, created_at FROM users WHERE id = ?', id);
  return { user, tempPassword };
});

route('POST', '/api/admin/users/:id/magic-link', async ({ req, params }) => {
  const admin = await requireAdmin(req);
  const user = await db.get('SELECT id, name, email, role, active FROM users WHERE id = ?', Number(params.id));
  if (!user || !user.active) fail(404, 'Active user not found');
  const issued = await issueMagicLink(req, user, admin.id);
  return issued;
});

route('POST', '/api/admin/students', async ({ req }) => {
  await requireAdmin(req);
  const b = await readJson(req);
  const userId = Number(b.user_id), facultyId = Number(b.faculty_id);
  const track = b.track === 'standard' ? 'standard' : 'family_business';
  const ownerId = b.owner_id ? Number(b.owner_id) : null;
  const stu = await db.get("SELECT id, role FROM users WHERE id = ? AND role = 'student'", userId);
  const fac = await db.get("SELECT id, role FROM users WHERE id = ? AND role = 'faculty'", facultyId);
  const own = ownerId ? await db.get("SELECT id, role FROM users WHERE id = ? AND role = 'owner'", ownerId) : null;
  if (!stu || !fac || (track === 'family_business' && !own)) {
    fail(400, track === 'standard' ? 'Select valid student and faculty mentor accounts' : 'Select valid student, faculty mentor, and business owner accounts');
  }
  const title = text(b.project_title, 160, 'Project title');
  const fp = fingerprint(title);
  if (fp && await db.get('SELECT id FROM students WHERE user_id = ? AND problem_fingerprint = ? AND archived = 0', userId, fp)) {
    fail(409, 'This student already has a project with the exact same problem title.');
  }
  const cohortId = b.cohort_id ? Number(b.cohort_id) : null;
  const cohort = cohortId ? await db.get('SELECT name FROM cohorts WHERE id = ?', cohortId) : null;
  const r = await db.run(`INSERT INTO students
    (user_id, faculty_id, owner_id, cohort_id, track, opt_in_at, owner_relation, roll_no, batch, business_name, business_sector, domain, tier, project_title, problem_fingerprint, grade_state, archived)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', 0)`,
  userId, facultyId, track === 'standard' ? null : ownerId, cohortId, track, now(),
  text(b.owner_relation, 60, 'Owner relation'),
  text(b.roll_no, 40, 'Roll number'),
  text(b.batch, 80, 'Batch') || cohort?.name || null,
  text(b.business_name, 120, 'Business name'),
  text(b.business_sector, 120, 'Business sector'),
  b.domain && F.domains.some(d => d.domain === b.domain) ? b.domain : null,
  [1, 2, 3].includes(Number(b.tier)) ? Number(b.tier) : null,
  title, fp);
  return { student: await loadStudent(r.lastInsertRowid) };
});

route('PUT', '/api/admin/students/:id', async ({ req, params }) => {
  await requireAdmin(req);
  const id = Number(params.id);
  const existing = await db.get('SELECT * FROM students WHERE id = ?', id);
  if (!existing) fail(404, 'Student project not found');
  const b = await readJson(req);
  const facultyId = b.faculty_id ? Number(b.faculty_id) : existing.faculty_id;
  const ownerId = b.owner_id === undefined ? existing.owner_id : (b.owner_id ? Number(b.owner_id) : null);
  const fac = await db.get("SELECT id FROM users WHERE id = ? AND role = 'faculty'", facultyId);
  if (!fac) fail(400, 'Assigned mentor must be a valid faculty account');
  if (ownerId !== null) {
    const own = await db.get("SELECT id FROM users WHERE id = ? AND role = 'owner'", ownerId);
    if (!own) fail(400, 'Assigned owner must be a valid business owner account');
  }
  const cohortId = b.cohort_id === undefined ? existing.cohort_id : (b.cohort_id ? Number(b.cohort_id) : null);
  const archived = b.archived === undefined ? existing.archived : (b.archived ? 1 : 0);
  await db.run(`UPDATE students SET faculty_id = ?, owner_id = ?, cohort_id = ?, business_name = ?, business_sector = ?, roll_no = ?, batch = ?, archived = ? WHERE id = ?`,
    facultyId, ownerId, cohortId,
    text(b.business_name ?? existing.business_name, 120, 'Business name'),
    text(b.business_sector ?? existing.business_sector, 120, 'Business sector'),
    text(b.roll_no ?? existing.roll_no, 40, 'Roll number'),
    text(b.batch ?? existing.batch, 80, 'Batch'),
    archived, id);
  return { student: await loadStudent(id) };
});

// Bulk CSV roster import. Expected headers:
// student_name,student_email,roll_no,batch,faculty_email,owner_name,owner_email,owner_relation,business_name,business_sector,domain,tier
route('POST', '/api/admin/import-csv', async ({ req }) => {
  await requireAdmin(req);
  const b = await readJson(req, 500_000);
  const raw = String(b.csv || '').trim();
  if (!raw) fail(400, 'Paste CSV rows to import');
  const rows = parseCsv(raw);
  if (rows.length < 2) fail(400, 'CSV needs a header row and at least one data row');
  const headers = rows[0].map(h => h.toLowerCase().replace(/[^a-z0-9]+/g, '_'));
  const getCol = (r, name) => {
    const idx = headers.indexOf(name);
    return idx >= 0 ? (r[idx] || '').trim() : '';
  };

  const created = [], skipped = [], errors = [];
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    try {
      const sName = getCol(r, 'student_name');
      const sEmail = getCol(r, 'student_email').toLowerCase();
      const fEmail = getCol(r, 'faculty_email').toLowerCase();
      const oName = getCol(r, 'owner_name');
      const oEmail = getCol(r, 'owner_email').toLowerCase();
      const track = getCol(r, 'track') === 'standard' ? 'standard' : 'family_business';
      const projTitle = getCol(r, 'project_title') || null;
      const fp = fingerprint(projTitle);
      if (!sName || !sEmail || !fEmail || (track === 'family_business' && (!oName || !oEmail))) {
        errors.push({ row: i + 1, error: 'Missing required name/email columns' });
        continue;
      }
      const fac = await db.get("SELECT id FROM users WHERE LOWER(email) = ? AND role = 'faculty'", fEmail);
      if (!fac) {
        errors.push({ row: i + 1, error: `Faculty not found: ${fEmail}` });
        continue;
      }
      const existingStuUser = await db.get('SELECT id FROM users WHERE LOWER(email) = ?', sEmail);
      let sUserId = existingStuUser?.id;
      let stuTempPw = null;
      if (!sUserId) {
        stuTempPw = A.generateTempPassword();
        const res = await db.run('INSERT INTO users (name, email, role, title, password_hash, active, must_change_password, created_at) VALUES (?, ?, ?, ?, ?, 1, 1, ?)',
          sName, sEmail, 'student', getCol(r, 'roll_no') || 'Student', A.hashPassword(stuTempPw), now());
        sUserId = res.lastInsertRowid;
      }
      // Allow multiple problems per student if each student–problem statement is unique.
      if (fp) {
        if (await db.get('SELECT id FROM students WHERE user_id = ? AND problem_fingerprint = ?', sUserId, fp)) {
          skipped.push({ row: i + 1, email: sEmail, reason: 'Duplicate student–problem statement' });
          continue;
        }
      } else if (await db.get('SELECT id FROM students WHERE user_id = ? AND problem_fingerprint IS NULL', sUserId)) {
        skipped.push({ row: i + 1, email: sEmail, reason: 'Project already exists (add project_title for multiple)' });
        continue;
      }
      let oUserId = null;
      let ownTempPw = null;
      if (track === 'family_business') {
        const existingOwner = await db.get('SELECT id FROM users WHERE LOWER(email) = ?', oEmail);
        oUserId = existingOwner?.id;
        if (!oUserId) {
          ownTempPw = A.generateTempPassword();
          const biz = getCol(r, 'business_name');
          const rel = getCol(r, 'owner_relation') || 'Family member';
          const res = await db.run('INSERT INTO users (name, email, role, title, password_hash, active, must_change_password, created_at) VALUES (?, ?, ?, ?, ?, 1, 1, ?)',
            oName, oEmail, 'owner', `${rel}${biz ? ' · ' + biz : ''}`, A.hashPassword(ownTempPw), now());
          oUserId = res.lastInsertRowid;
        }
      }
      const batch = getCol(r, 'batch');
      let cohort = batch ? await db.get('SELECT id FROM cohorts WHERE LOWER(name) = LOWER(?)', batch) : null;
      if (!cohort && batch) {
        const start = new Date().toISOString().slice(0, 10);
        const end = new Date(Date.now() + 98 * 86_400_000).toISOString().slice(0, 10);
        const cr = await db.run('INSERT INTO cohorts (name, academic_year, start_date, end_date, archived, created_at) VALUES (?, ?, ?, ?, 0, ?)',
          batch, '2026–27', start, end, now());
        cohort = { id: cr.lastInsertRowid };
      }
      const domainRaw = getCol(r, 'domain');
      const tierRaw = Number(getCol(r, 'tier'));
      await db.run(`INSERT INTO students
        (user_id, faculty_id, owner_id, cohort_id, track, opt_in_at, owner_relation, roll_no, batch, business_name, business_sector, domain, tier, project_title, problem_fingerprint, grade_state, archived)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', 0)`,
      sUserId, fac.id, oUserId, cohort?.id || null, track, now(),
      getCol(r, 'owner_relation') || null, getCol(r, 'roll_no') || null, batch || null,
      getCol(r, 'business_name') || null, getCol(r, 'business_sector') || null,
      F.domains.some(d => d.domain === domainRaw) ? domainRaw : null,
      [1, 2, 3].includes(tierRaw) ? tierRaw : null,
      projTitle, fp);
      created.push({ row: i + 1, student: sName, email: sEmail, studentTempPassword: stuTempPw, ownerTempPassword: ownTempPw });
    } catch (e) {
      errors.push({ row: i + 1, error: e.message });
    }
  }
  return { created, skipped, errors };
});

route('GET', '/api/admin/audit', async ({ req, res, url }) => {
  await requireAdmin(req);
  const rows = await db.all(`SELECT a.id, a.at, a.audience, a.text, u.name AS actor_name, u.email AS actor_email, u.role AS actor_role, su.name AS student_name, s.roll_no
    FROM activity a
    LEFT JOIN users u ON u.id = a.user_id
    JOIN students s ON s.id = a.student_id
    JOIN users su ON su.id = s.user_id
    ORDER BY a.at DESC LIMIT 500`);
  if (url.searchParams.get('format') === 'csv') {
    const header = ['Timestamp', 'Actor', 'Role', 'Email', 'Student', 'Roll No', 'Audience', 'Action'];
    const lines = [header, ...rows.map(r => [r.at, r.actor_name, r.actor_role, r.actor_email, r.student_name, r.roll_no, r.audience, r.text])];
    const csv = '\ufeff' + lines.map(l => l.map(csvCell).join(',')).join('\r\n');
    res.writeHead(200, {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': 'attachment; filename="audit-log.csv"',
      ...SECURITY_HEADERS
    });
    res.end(csv);
    return STREAM;
  }
  return { rows };
});

// ---------------------------------------------------------------- static files
const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon', '.png': 'image/png', '.json': 'application/manifest+json'
};

function serveStatic(req, res, pathname) {
  const decoded = pathname === '/' ? 'index.html' : safeDecode(pathname);
  if (decoded === null) return send(res, 400, 'Bad request');
  const rel = decoded.replace(/^\/+/, '');
  const file = path.normalize(path.join(PUBLIC_DIR, rel));
  if (!file.startsWith(PUBLIC_DIR + path.sep)) return send(res, 403, 'Forbidden');
  fs.readFile(file, (err, data) => {
    if (err) {
      if (!path.extname(rel)) return serveStatic(req, res, '/');
      return send(res, 404, 'Not found');
    }
    const ext = path.extname(file);
    const etag = '"' + crypto.createHash('sha1').update(data).digest('hex').slice(0, 16) + '"';
    const extraHeaders = isHttpsReq(req) ? { 'Strict-Transport-Security': 'max-age=31536000; includeSubDomains' } : {};
    if (req.headers['if-none-match'] === etag) {
      res.writeHead(304, { ETag: etag, ...SECURITY_HEADERS, ...extraHeaders });
      res.end();
      return;
    }
    const cache = rel.startsWith('brand/') ? 'public, max-age=86400' : 'no-cache';
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Cache-Control': cache,
      ETag: etag,
      ...SECURITY_HEADERS,
      ...extraHeaders
    });
    res.end(data);
  });
}

// ---------------------------------------------------------------- handler
async function handler(req, res) {
  if (isHttpsReq(req)) {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  if (!url.pathname.startsWith('/api/')) return serveStatic(req, res, url.pathname);

  try {
    await init();
  } catch (e) {
    console.error(e);
    return send(res, 503, { error: 'The database is not reachable. Check your database settings.' });
  }

  // CSRF defense for state-changing requests (Sec-Fetch-Site, Origin, and Referer fallback).
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    const sfs = req.headers['sec-fetch-site'];
    if (sfs && sfs === 'cross-site') return send(res, 403, { error: 'Cross-site request blocked' });
    const origin = req.headers.origin;
    const referer = req.headers.referer;
    if (origin) {
      try {
        if (new URL(origin).host !== req.headers.host) return send(res, 403, { error: 'Cross-site request blocked' });
      } catch {
        return send(res, 403, { error: 'Invalid origin header' });
      }
    } else if (referer) {
      try {
        if (new URL(referer).host !== req.headers.host) return send(res, 403, { error: 'Cross-site request blocked' });
      } catch {
        return send(res, 403, { error: 'Invalid referer header' });
      }
    }
  }

  for (const r of routes) {
    if (r.method !== req.method) continue;
    const m = url.pathname.match(r.re);
    if (!m) continue;
    const params = {};
    for (let i = 0; i < r.keys.length; i++) {
      const val = safeDecode(m[i + 1]);
      if (val === null) return send(res, 400, { error: 'Malformed URL parameter' });
      params[r.keys[i]] = val;
    }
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

module.exports = { handler, closeDb: async () => { if (db?.close) { await db.close(); db = null; ready = null; } } };

if (require.main === module) {
  init().then(() => {
    http.createServer(handler).listen(PORT, HOST, () => {
      const url = `http://${HOST === '0.0.0.0' ? 'localhost' : HOST}:${PORT}`;
      console.log(`\n  Family Business Project · Portal ${DEV ? '(dev mode)' : ''}`);
      console.log(`  Database: ${db.kind === 'turso' ? 'Turso (hosted)' : 'local SQLite in data/'}`);
      console.log(`  Demo mode: ${isDemoMode() ? 'ON' : 'OFF'}`);
      console.log(`  Open ${url} in your browser.  Press Ctrl+C to stop.\n`);
    });
  }).catch((e) => {
    console.error('Could not open the database:', e.message);
    process.exit(1);
  });
}
