// Database: schema, sample data, and a small async adapter.
//  - Locally: Node's built-in SQLite (node:sqlite), a file in data/. Nothing to install.
//  - On Vercel (or anywhere TURSO_DATABASE_URL is set): a hosted Turso (libSQL) database,
//    which speaks the same SQLite dialect, so the queries are identical.
// Uploaded files are stored in the database too, so the app keeps no state on disk in production.

const fs = require('node:fs');
const path = require('node:path');
const { milestones } = require('./framework');

// --data=<folder> keeps a separate local database (used for testing without touching the demo data).
const dataArg = process.argv.find(a => a.startsWith('--data='));
const DATA_DIR = path.resolve(__dirname, dataArg ? dataArg.slice(7) : 'data');
const DB_FILE = path.join(DATA_DIR, 'tristake.db');
const UPLOAD_DIR = path.join(DATA_DIR, 'uploads'); // only for files uploaded by older local versions

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  role TEXT NOT NULL CHECK (role IN ('student','faculty','owner')),
  title TEXT
);

CREATE TABLE IF NOT EXISTS students (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL UNIQUE REFERENCES users(id),
  faculty_id INTEGER NOT NULL REFERENCES users(id),
  owner_id INTEGER NOT NULL REFERENCES users(id),
  owner_relation TEXT,
  roll_no TEXT,
  batch TEXT,
  business_name TEXT,
  business_sector TEXT,
  domain TEXT,
  tier INTEGER CHECK (tier IN (1,2,3)),
  project_title TEXT,
  problem TEXT,
  grade_state TEXT NOT NULL DEFAULT 'open' CHECK (grade_state IN ('open','locked','released'))
);

CREATE TABLE IF NOT EXISTS competence (
  student_id INTEGER NOT NULL REFERENCES students(id),
  comp_id TEXT NOT NULL,
  baseline REAL,
  faculty REAL,
  parent REAL,
  PRIMARY KEY (student_id, comp_id)
);

CREATE TABLE IF NOT EXISTS rubric_scores (
  student_id INTEGER NOT NULL REFERENCES students(id),
  criterion_id TEXT NOT NULL,
  score INTEGER,
  PRIMARY KEY (student_id, criterion_id)
);

CREATE TABLE IF NOT EXISTS checklist_status (
  student_id INTEGER NOT NULL REFERENCES students(id),
  item_id TEXT NOT NULL,
  done INTEGER NOT NULL DEFAULT 0,
  evidence TEXT,
  updated_at TEXT,
  PRIMARY KEY (student_id, item_id)
);

CREATE TABLE IF NOT EXISTS files (
  id INTEGER PRIMARY KEY,
  student_id INTEGER NOT NULL REFERENCES students(id),
  item_id TEXT NOT NULL,
  user_id INTEGER NOT NULL REFERENCES users(id),
  name TEXT NOT NULL,
  size INTEGER NOT NULL,
  stored TEXT NOT NULL DEFAULT '',  -- legacy: path under data/uploads for files saved before v0.3
  at TEXT NOT NULL,
  data BLOB                         -- the file itself
);

CREATE TABLE IF NOT EXISTS milestone_status (
  student_id INTEGER NOT NULL REFERENCES students(id),
  key TEXT NOT NULL,
  note TEXT,
  by_user INTEGER REFERENCES users(id),
  at TEXT NOT NULL,
  PRIMARY KEY (student_id, key)
);

CREATE TABLE IF NOT EXISTS comments (
  id INTEGER PRIMARY KEY,
  student_id INTEGER NOT NULL REFERENCES students(id),
  user_id INTEGER NOT NULL REFERENCES users(id),
  text TEXT NOT NULL,
  at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS activity (
  id INTEGER PRIMARY KEY,
  student_id INTEGER NOT NULL REFERENCES students(id),
  user_id INTEGER REFERENCES users(id),
  text TEXT NOT NULL,
  at TEXT NOT NULL,
  audience TEXT NOT NULL DEFAULT 'all'  -- all | faculty | faculty_owner: who may read this entry
);

CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL
);

-- Feedback the student must act on: from mentor / family notes, or added by hand.
CREATE TABLE IF NOT EXISTS todos (
  id INTEGER PRIMARY KEY,
  student_id INTEGER NOT NULL REFERENCES students(id),
  source TEXT NOT NULL,           -- ms:<touchpoint key> | changes | manual
  text TEXT NOT NULL,
  by_user INTEGER REFERENCES users(id),
  at TEXT NOT NULL,
  done_at TEXT,
  done_note TEXT
);

-- Reminders a mentor or family member sends; shown to the student until seen.
CREATE TABLE IF NOT EXISTS nudges (
  id INTEGER PRIMARY KEY,
  student_id INTEGER NOT NULL REFERENCES students(id),
  from_user INTEGER NOT NULL REFERENCES users(id),
  text TEXT NOT NULL,
  at TEXT NOT NULL,
  seen_at TEXT
);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
`;

// Children first, so foreign keys never block the drop.
const TABLES = ['nudges', 'todos', 'sessions', 'activity', 'comments', 'milestone_status', 'files', 'checklist_status',
  'rubric_scores', 'competence', 'students', 'users', 'settings'];

function daysAgo(n, hour = 11) {
  const d = new Date();
  d.setDate(d.getDate() - n);
  d.setHours(hour, 15, 0, 0);
  return d.toISOString();
}

// Sample people and businesses (all fictional).
const SEED = {
  faculty: [
    { key: 'kavya', name: 'Dr. Kavya Menon', email: 'kavya.menon@faculty.example.edu', title: 'Course in-charge, BBA Sem 5' },
    { key: 'arjun', name: 'Prof. Arjun Rao', email: 'arjun.rao@faculty.example.edu', title: 'Faculty mentor, BBA Sem 5' }
  ],
  students: [
    {
      name: 'Ananya Reddy', roll: 'BBA23-014', batch: 'BBA 2023–26 · Sec A', faculty: 'kavya',
      owner: { name: 'Ramesh Reddy', relation: 'Father' },
      business: 'Sri Lakshmi Silks', sector: 'Textile retail · Bengaluru', domain: 'Marketing', tier: 3,
      title: 'WhatsApp catalogue and bundle pricing for repeat saree buyers',
      problem: 'About 65% of buyers stop replying after asking for a price, because quotes go out as slow PDF files. Goal: faster quotes and a higher inquiry-to-order conversion for the top 2 product lines.',
      done: { s_pitch: [44, 'Pitch submitted with Tier 3 request.'], f_scope: [42, 'Approved. Keep the referral incentive within the ₹500 cap.'], o_access: [41, 'Access to the last 6 months of WhatsApp inquiries and the price sheet. Pilot budget ₹15,000.'], s_mid: [9, 'Drop-off analysis and new catalogue draft attached.'], f_audit: [6, 'STP and value-based pricing applied well. Add a control group for the pilot.'] },
      comp: { academic: [2, 4, null], data: [2, 3.5, null], commercial: [2, null, null], comm: [3, null, null], exec: [2, null, null] },
      rubric: {},
      checks: { c1: 'Baseline: 100 inquiries/month, 35% conversion (indexed)', c2: 'STP + value-based pricing, critique attached', c6: '', c10: 'drive.example/ctx-card' },
      comments: [['kavya', 6, 'Good mid-point work. Before the pilot starts, agree the stop-loss rule with your father in writing.'], ['student', 5, 'Done, we agreed to stop if returns cross 8% in week 1.']]
    },
    {
      name: 'Rohan Agarwal', roll: 'BBA23-002', batch: 'BBA 2023–26 · Sec A', faculty: 'kavya',
      owner: { name: 'Sunita Agarwal', relation: 'Mother' },
      business: 'Agarwal Hardware & Paints', sector: 'Wholesale · Mysuru', domain: 'Finance', tier: 2,
      title: 'Cutting receivable days for top 20 contractor accounts',
      problem: 'Contractor accounts take 70+ days to pay, which ties up working capital before the festive stock-up.',
      done: { s_pitch: [3, 'Resubmitted with a narrower scope (top 20 accounts).'] },
      comp: { academic: [2, null, null], data: [3, null, null], commercial: [3, null, null], comm: [2, null, null], exec: [2, null, null] },
      rubric: {}, checks: { c6: '' }, comments: []
    },
    {
      name: 'Meera Iyer', roll: 'BBA23-031', batch: 'BBA 2023–26 · Sec A', faculty: 'kavya',
      owner: { name: 'Srinivasan Iyer', relation: 'Father' },
      business: 'Iyer Spices & Masalas', sector: 'Food manufacturing · Hosur', domain: 'Operations', tier: 2,
      title: 'Packing-line time study and a dispatch SOP',
      problem: 'Dispatch takes 2 days longer than promised to distributors; nobody knows where the time goes.',
      done: { s_pitch: [45, ''], f_scope: [43, 'Approved.'], o_access: [43, 'Floor access Mon–Wed, 10am–1pm.'], s_mid: [2, 'Time-study sheets from 6 shifts uploaded.'] },
      comp: { academic: [3, null, null], data: [2, null, null], commercial: [2, null, null], comm: [3, null, null], exec: [3, null, null] },
      rubric: {}, checks: { c1: 'Dispatch lead time 5.1 days (baseline)', c6: '', c10: '' }, comments: []
    },
    {
      name: 'Karthik Gowda', roll: 'BBA23-019', batch: 'BBA 2023–26 · Sec A', faculty: 'kavya',
      owner: { name: 'Manjunath Gowda', relation: 'Father' },
      business: 'Gowda Agro Traders', sector: 'Agri commodities · Mandya', domain: 'Business Analytics', tier: 1,
      title: "Owner's decision dashboard from Tally sales exports",
      problem: 'Monthly review takes a full day of manual Excel work and margin leakage by client is invisible.',
      done: { s_pitch: [40, ''], f_scope: [38, 'Approved as Tier 1. Mask all client names.'] },
      comp: { academic: [2, null, null], data: [3, null, null], commercial: [2, null, null], comm: [2, null, null], exec: [2, null, null] },
      rubric: {}, checks: { c6: '' }, comments: [['kavya', 20, 'Karthik, please remind your father to complete the data access sign-off so you can start.']]
    },
    {
      name: 'Fatima Sheikh', roll: 'BBA23-027', batch: 'BBA 2023–26 · Sec A', faculty: 'kavya',
      owner: { name: 'Imran Sheikh', relation: 'Uncle' },
      business: 'Sheikh Bakers', sector: 'Bakery chain (4 outlets) · Bengaluru', domain: 'HR & Governance', tier: 2,
      title: 'KPI scorecard and 30-day onboarding for outlet supervisors',
      problem: 'Outlet supervisors leave within 4 months on average; the role has never been written down.',
      done: { s_pitch: [44, ''], f_scope: [41, 'Approved.'], o_access: [40, 'Access to staff records with salaries masked.'], s_mid: [8, 'Interview notes from 3 supervisors.'], f_audit: [5, 'Solid. Anonymise the interview quotes in the dossier.'] },
      comp: { academic: [3, 4, null], data: [2, 3, null], commercial: [2, 3, null], comm: [3, 4, null], exec: [3, 4, null] },
      rubric: {}, checks: { c1: '', c2: '', c6: '', c7: '', c10: '' }, comments: []
    },
    {
      name: 'Vikram Jain', roll: 'BBA23-040', batch: 'BBA 2023–26 · Sec A', faculty: 'kavya',
      owner: { name: 'Prakash Jain', relation: 'Father' },
      business: 'Jain Jewellers', sector: 'Jewellery retail · Bengaluru', domain: 'Marketing', tier: 3,
      title: 'Referral programme for wedding-season buyers',
      problem: 'Repeat and referred customers are not tracked; the store relies on walk-ins during wedding season.',
      done: { s_pitch: [46, ''], f_scope: [44, 'Approved.'], o_access: [44, 'Budget ₹25,000 for referral vouchers.'], s_mid: [12, ''], f_audit: [10, 'The referral data is thin; only 11 referrals tracked so far.'], o_pilot: [4, 'Watched two weekends of the pilot. Customers liked the vouchers.'] },
      comp: { academic: [2, 3, null], data: [2, 2.5, 5], commercial: [3, 3, 5], comm: [3, 3.5, 5], exec: [2, 3, 5] },
      rubric: { r1: 17, r2: 13, r5: 10, r3: 15, r4: 14 },
      checks: { c1: '', c2: '', c3: 'Voucher photos and referral register', c6: '', c10: '', c13: '' }, comments: []
    },
    {
      name: 'Sneha Kulkarni', roll: 'BBA23-022', batch: 'BBA 2023–26 · Sec A', faculty: 'kavya',
      owner: { name: 'Anil Kulkarni', relation: 'Father' },
      business: 'Kulkarni Medicals', sector: 'Pharmacy · Hubballi', domain: 'Finance', tier: 1,
      title: '', problem: '',
      done: {}, comp: {}, rubric: {}, checks: {}, comments: []
    },
    {
      name: 'Aditya Shetty', roll: 'BBA23-036', batch: 'BBA 2023–26 · Sec A', faculty: 'kavya',
      owner: { name: 'Suresh Shetty', relation: 'Father' },
      business: 'Shetty Logistics', sector: 'Transport & warehousing · Mangaluru', domain: 'Operations', tier: 3,
      title: 'Vendor-tracking sheet for the loading bay',
      problem: 'Trucks wait an average of 3.4 hours at the loading bay because vendor arrival slots are not tracked.',
      done: { s_pitch: [48, ''], f_scope: [46, 'Approved. Ambitious but well scoped.'], o_access: [46, 'Full bay access and driver logs.'], s_mid: [24, ''], f_audit: [22, 'Excellent data discipline.'], o_pilot: [15, 'Bay waiting time visibly down. Drivers use the sheet.'], s_defence: [3, 'Defence presented to panel.'], f_grade: [2, 'Graded.'], o_verify: [2, 'Verified: waiting time down from 3.4 to 1.9 hours.'] },
      comp: { academic: [2, 4, null], data: [2, 4.5, 4], commercial: [2, 4, 4.5], comm: [3, 4, 4], exec: [2, 4.5, 5] },
      rubric: { r1: 25, r2: 22, r5: 12, r3: 13, r4: 13 }, grade: 'released',
      checks: { c1: '', c2: '', c3: '', c4: '', c5: '', c6: '', c7: '', c8: '', c9: '', c10: '', c11: '', c12: 'youtube.example/unlisted-pitch', c13: '', c14: '' }, comments: []
    },
    {
      name: 'Nikhil Bhat', roll: 'BBA23-008', batch: 'BBA 2023–26 · Sec B', faculty: 'arjun',
      owner: { name: 'Ganesh Bhat', relation: 'Father' },
      business: 'Bhat Coffee Works', sector: 'Coffee roasting · Chikkamagaluru', domain: 'Marketing', tier: 1,
      title: 'Why online coffee orders stall after the first purchase',
      problem: 'Repeat purchase rate on the website is under 10%.',
      done: { s_pitch: [42, ''], f_scope: [40, 'Approved.'], o_access: [39, 'Website order export shared.'] },
      comp: { academic: [2, null, null], data: [2, null, null], commercial: [3, null, null], comm: [3, null, null], exec: [2, null, null] },
      rubric: {}, checks: { c6: '' }, comments: []
    },
    {
      name: 'Pooja Desai', roll: 'BBA23-029', batch: 'BBA 2023–26 · Sec B', faculty: 'arjun',
      owner: { name: 'Hema Desai', relation: 'Mother' },
      business: 'Desai Stationers', sector: 'Retail & B2B stationery · Belagavi', domain: 'Business Analytics', tier: 2,
      title: 'Top-20% SKU dashboard for school-season stocking',
      problem: 'Dead stock after the school season ties up about a fifth of inventory value.',
      done: { s_pitch: [43, ''], f_scope: [41, 'Approved.'], o_access: [40, ''], s_mid: [7, ''] },
      comp: { academic: [3, null, null], data: [3, null, null], commercial: [2, null, null], comm: [3, null, null], exec: [3, null, null] },
      rubric: {}, checks: { c1: '', c6: '' }, comments: []
    }
  ]
};

const MILESTONE_ROLE = { s: 'student', f: 'faculty', o: 'owner' };

// The sample data as a list of [sql, args] statements, run in one transaction.
// Ids are fixed, so two servers starting at once cannot seed twice (the second insert fails and rolls back).
function seedStatements() {
  const st = [];
  const add = (sql, ...args) => st.push([sql, args]);
  let uid = 0;
  let sid = 0;
  const insUser = (name, email, role, title) => {
    add('INSERT INTO users (id, name, email, role, title) VALUES (?, ?, ?, ?, ?)', ++uid, name, email, role, title);
    return uid;
  };

  const facultyIds = {};
  for (const f of SEED.faculty) facultyIds[f.key] = insUser(f.name, f.email, 'faculty', f.title);

  const firstStudent = {};
  for (const s of SEED.students) {
    const slug = s.name.toLowerCase().replace(/[^a-z]+/g, '.');
    const userId = insUser(s.name, `${slug}@students.example.edu`, 'student', s.roll);
    const ownerSlug = s.owner.name.toLowerCase().replace(/[^a-z]+/g, '.');
    const ownerId = insUser(s.owner.name, `${ownerSlug}@family.example.com`, 'owner', `${s.owner.relation} · ${s.business}`);
    const facultyId = facultyIds[s.faculty];
    const id = ++sid;
    if (id === 1) Object.assign(firstStudent, { id, userId });
    add(`INSERT INTO students
      (id, user_id, faculty_id, owner_id, owner_relation, roll_no, batch, business_name, business_sector, domain, tier, project_title, problem, grade_state)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    id, userId, facultyId, ownerId, s.owner.relation, s.roll, s.batch, s.business, s.sector,
    s.domain, s.tier, s.title || null, s.problem || null, s.grade || 'open');

    const who = { student: userId, faculty: facultyId, owner: ownerId };

    for (const [compId, [b, f, p]] of Object.entries(s.comp)) {
      add('INSERT INTO competence (student_id, comp_id, baseline, faculty, parent) VALUES (?, ?, ?, ?, ?)', id, compId, b, f, p);
    }
    for (const [cid, score] of Object.entries(s.rubric)) {
      add('INSERT INTO rubric_scores (student_id, criterion_id, score) VALUES (?, ?, ?)', id, cid, score);
    }
    let i = 0;
    for (const [itemId, ev] of Object.entries(s.checks)) {
      add('INSERT INTO checklist_status (student_id, item_id, done, evidence, updated_at) VALUES (?, ?, 1, ?, ?)', id, itemId, ev || null, daysAgo(30 - i++));
    }
    for (const [key, [ago, note]] of Object.entries(s.done)) {
      const role = MILESTONE_ROLE[key[0]];
      add('INSERT INTO milestone_status (student_id, key, note, by_user, at) VALUES (?, ?, ?, ?, ?)', id, key, note || null, who[role], daysAgo(ago));
      const m = milestones.find(x => x.key === key);
      add('INSERT INTO activity (student_id, user_id, text, at) VALUES (?, ?, ?, ?)', id, who[role], `Completed: ${m.title}`, daysAgo(ago));
    }
    for (const [author, ago, text] of s.comments) {
      add('INSERT INTO comments (student_id, user_id, text, at) VALUES (?, ?, ?, ?)',
        id, author === 'student' ? userId : facultyIds[author], text, daysAgo(ago, 16));
    }
  }

  // A few real sample files so the portfolio shows uploads out of the box.
  const samples = [
    ['c1', 'baseline-metrics.csv', 'Metric,Before pilot\nBuyers replying after quote (%),35\nQuote turnaround (hours),26\nRepeat orders per month,41\n'],
    ['s_mid', 'midpoint-dropoff-analysis.txt', 'Mid-point check-in\n\nWhatsApp enquiry drop-off: 65% of buyers stop replying after a price is asked for.\nMain cause: quotes sent as slow PDF files.\nNext: catalogue with bundle prices for the top 2 product lines.\n']
  ];
  samples.forEach(([item, name, body], i) => {
    const data = Buffer.from(body, 'utf8');
    add("INSERT INTO files (student_id, item_id, user_id, name, size, stored, at, data) VALUES (?, ?, ?, ?, ?, '', ?, ?)",
      firstStudent.id, item, firstStudent.userId, name, data.length, daysAgo(20 - i * 12), data);
  });

  add('INSERT INTO settings (key, value) VALUES (?, ?)', 'current_week', '8');
  return st;
}

// ---------------------------------------------------------------- adapters
// Both expose the same async API: get, all, run, exec, batch.
const clean = (args) => args.map(v => (v === undefined ? null : v));

function localAdapter() {
  const { DatabaseSync } = require('node:sqlite');
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const d = new DatabaseSync(DB_FILE);
  d.exec('PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL;');
  return {
    kind: 'local',
    async get(sql, ...a) { return d.prepare(sql).get(...clean(a)); },
    async all(sql, ...a) { return d.prepare(sql).all(...clean(a)); },
    async run(sql, ...a) {
      const r = d.prepare(sql).run(...clean(a));
      return { lastInsertRowid: Number(r.lastInsertRowid), changes: Number(r.changes) };
    },
    async exec(sql) { d.exec(sql); },
    async batch(stmts) {
      d.exec('BEGIN');
      try {
        for (const [sql, a] of stmts) d.prepare(sql).run(...clean(a));
        d.exec('COMMIT');
      } catch (e) {
        d.exec('ROLLBACK');
        throw e;
      }
    }
  };
}

function tursoAdapter(url, authToken) {
  // The web client talks to Turso over HTTPS and needs no native code, which suits Vercel.
  // A file: URL (used only for local testing of this adapter) needs the full Node client.
  // Written as two literal requires so Vercel's bundler sees and includes the library.
  const { createClient } = url.startsWith('file:') ? require('@libsql/client') : require('@libsql/client/web');
  const c = createClient({ url, authToken });
  const rows = (r) => r.rows.map(row => Object.fromEntries(r.columns.map((col, i) => [col, row[i]])));
  return {
    kind: 'turso',
    async get(sql, ...a) { return rows(await c.execute({ sql, args: clean(a) }))[0]; },
    async all(sql, ...a) { return rows(await c.execute({ sql, args: clean(a) })); },
    async run(sql, ...a) {
      const r = await c.execute({ sql, args: clean(a) });
      return { lastInsertRowid: Number(r.lastInsertRowid ?? 0), changes: r.rowsAffected };
    },
    async exec(sql) { await c.executeMultiple(sql); },
    async batch(stmts) { await c.batch(stmts.map(([sql, a]) => ({ sql, args: clean(a) })), 'write'); }
  };
}

async function columns(db, table) {
  return (await db.all(`PRAGMA table_info(${table})`)).map(c => c.name);
}

async function openDb({ reset = false } = {}) {
  const url = process.env.TURSO_DATABASE_URL;
  const db = url ? tursoAdapter(url, process.env.TURSO_AUTH_TOKEN) : localAdapter();

  if (reset) {
    await db.exec(TABLES.map(t => `DROP TABLE IF EXISTS ${t};`).join('\n'));
    if (db.kind === 'local') fs.rmSync(UPLOAD_DIR, { recursive: true, force: true });
  }
  await db.exec(SCHEMA);

  // Older databases: add the audience column, and hide existing mark/rating entries from students and owners.
  if (!(await columns(db, 'activity')).includes('audience')) {
    await db.exec(`ALTER TABLE activity ADD COLUMN audience TEXT NOT NULL DEFAULT 'all';
      UPDATE activity SET audience = CASE (SELECT role FROM users WHERE id = activity.user_id)
               WHEN 'owner' THEN 'faculty_owner' ELSE 'faculty' END
             WHERE (text LIKE 'Scored %' OR text LIKE 'Rated %')
               AND (SELECT role FROM users WHERE id = activity.user_id) <> 'student';`);
  }
  // Older databases: files gain a data column (earlier files stay on disk and are still served).
  if (!(await columns(db, 'files')).includes('data')) {
    await db.exec('ALTER TABLE files ADD COLUMN data BLOB;');
  }

  if ((await db.get('SELECT COUNT(*) AS n FROM users')).n === 0) {
    try {
      await db.batch(seedStatements());
    } catch (e) {
      // Another server instance seeded at the same moment: fine, as long as the data is there now.
      if ((await db.get('SELECT COUNT(*) AS n FROM users')).n === 0) throw e;
    }
  }
  // Once per database: turn earlier mentor / family notes into to-dos for the student.
  if ((await db.run("INSERT OR IGNORE INTO settings (key, value) VALUES ('todos_v1', '1')")).changes === 1) {
    await db.run(`INSERT INTO todos (student_id, source, text, by_user, at)
      SELECT student_id, 'ms:' || key, TRIM(note), by_user, at FROM milestone_status
      WHERE key IN ('f_scope', 'f_audit', 'o_pilot') AND note IS NOT NULL AND LENGTH(TRIM(note)) > 12`);
  }
  return db;
}

module.exports = { openDb, DB_FILE, UPLOAD_DIR };
