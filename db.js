// Database: versioned migrations, sample data, and a small async adapter.
//  - Locally: Node's built-in SQLite (node:sqlite), a file in data/. Nothing to install.
//  - On Vercel (or anywhere TURSO_DATABASE_URL is set): a hosted Turso (libSQL) database.
// Uploaded files are stored in the database by default (optional object-storage metadata ready).

const fs = require('node:fs');
const path = require('node:path');
const { milestones } = require('./framework');
const { hashPassword } = require('./auth');

// --data=<folder> keeps a separate local database (used for testing without touching the demo data).
const dataArg = process.argv.find(a => a.startsWith('--data='));
const DATA_DIR = path.resolve(__dirname, dataArg ? dataArg.slice(7) : 'data');
const DB_FILE = path.join(DATA_DIR, 'tristake.db');
const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');

const DEMO_PASSWORD = process.env.DEMO_SEED_PASSWORD || 'demo1234';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS schema_migrations (
  version INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  applied_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  role TEXT NOT NULL CHECK (role IN ('student','faculty','owner','admin')),
  title TEXT,
  password_hash TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  must_change_password INTEGER NOT NULL DEFAULT 0,
  failed_attempts INTEGER NOT NULL DEFAULT 0,
  locked_until TEXT,
  created_at TEXT
);

CREATE TABLE IF NOT EXISTS cohorts (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  academic_year TEXT NOT NULL,
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL,
  archived INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS students (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id),
  faculty_id INTEGER NOT NULL REFERENCES users(id),
  owner_id INTEGER REFERENCES users(id),
  cohort_id INTEGER REFERENCES cohorts(id),
  track TEXT NOT NULL DEFAULT 'family_business' CHECK (track IN ('family_business','standard')),
  opt_in_at TEXT,
  owner_relation TEXT,
  roll_no TEXT,
  batch TEXT,
  business_name TEXT,
  business_sector TEXT,
  domain TEXT,
  tier INTEGER CHECK (tier IN (1,2,3)),
  project_title TEXT,
  problem TEXT,
  problem_fingerprint TEXT,
  grade_state TEXT NOT NULL DEFAULT 'open' CHECK (grade_state IN ('open','locked','released')),
  consent_at TEXT,
  consent_by INTEGER REFERENCES users(id),
  consent_note TEXT,
  nda_accepted INTEGER NOT NULL DEFAULT 0,
  owner_validation_status TEXT CHECK (owner_validation_status IN ('validated','partial','needs_work')),
  owner_validation_note TEXT,
  owner_validated_at TEXT,
  due_overrides TEXT,
  reflection TEXT,
  video_url TEXT,
  context_url TEXT,
  handover_decision TEXT,
  archived INTEGER NOT NULL DEFAULT 0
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
  stored TEXT NOT NULL DEFAULT '',
  mime_verified INTEGER NOT NULL DEFAULT 1,
  storage_provider TEXT NOT NULL DEFAULT 'db',
  external_url TEXT,
  at TEXT NOT NULL,
  data BLOB
);

CREATE TABLE IF NOT EXISTS milestone_status (
  student_id INTEGER NOT NULL REFERENCES students(id),
  key TEXT NOT NULL,
  note TEXT,
  by_user INTEGER REFERENCES users(id),
  at TEXT NOT NULL,
  PRIMARY KEY (student_id, key)
);

CREATE TABLE IF NOT EXISTS proposal_versions (
  id INTEGER PRIMARY KEY,
  student_id INTEGER NOT NULL REFERENCES students(id),
  user_id INTEGER REFERENCES users(id),
  project_title TEXT,
  problem TEXT,
  domain TEXT,
  tier INTEGER,
  at TEXT NOT NULL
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
  audience TEXT NOT NULL DEFAULT 'all'
);

CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL,
  expires_at TEXT
);

CREATE TABLE IF NOT EXISTS magic_links (
  id INTEGER PRIMARY KEY,
  token_hash TEXT NOT NULL UNIQUE,
  user_id INTEGER NOT NULL REFERENCES users(id),
  created_by INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  used_at TEXT
);

CREATE TABLE IF NOT EXISTS notifications (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id),
  student_id INTEGER REFERENCES students(id),
  kind TEXT NOT NULL DEFAULT 'info',
  title TEXT NOT NULL,
  body TEXT,
  at TEXT NOT NULL,
  read_at TEXT
);

CREATE TABLE IF NOT EXISTS grade_appeals (
  id INTEGER PRIMARY KEY,
  student_id INTEGER NOT NULL REFERENCES students(id),
  user_id INTEGER NOT NULL REFERENCES users(id),
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','reviewed','resolved')),
  resolution TEXT,
  resolved_by INTEGER REFERENCES users(id),
  at TEXT NOT NULL,
  resolved_at TEXT
);

CREATE TABLE IF NOT EXISTS todos (
  id INTEGER PRIMARY KEY,
  student_id INTEGER NOT NULL REFERENCES students(id),
  source TEXT NOT NULL,
  text TEXT NOT NULL,
  by_user INTEGER REFERENCES users(id),
  at TEXT NOT NULL,
  done_at TEXT,
  done_note TEXT
);

CREATE TABLE IF NOT EXISTS nudges (
  id INTEGER PRIMARY KEY,
  student_id INTEGER NOT NULL REFERENCES students(id),
  from_user INTEGER NOT NULL REFERENCES users(id),
  text TEXT NOT NULL,
  at TEXT NOT NULL,
  seen_at TEXT
);

CREATE TABLE IF NOT EXISTS email_logs (
  id INTEGER PRIMARY KEY,
  recipient TEXT NOT NULL,
  subject TEXT NOT NULL,
  provider TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('sent','failed')),
  error TEXT,
  remaining_quota INTEGER,
  at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
`;

const TABLES = [
  'email_logs', 'grade_appeals', 'notifications', 'magic_links', 'proposal_versions',
  'nudges', 'todos', 'sessions', 'activity', 'comments', 'milestone_status',
  'files', 'checklist_status', 'rubric_scores', 'competence', 'students',
  'cohorts', 'users', 'settings', 'schema_migrations'
];

function daysAgo(n, hour = 11) {
  const d = new Date();
  d.setDate(d.getDate() - n);
  d.setHours(hour, 15, 0, 0);
  return d.toISOString();
}

function dateOffsetDays(days) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

const SEED = {
  admin: [
    { key: 'hod', name: 'Dr. Meenakshi Nair', email: 'hod.bba@faculty.example.edu', title: 'Head of Department · BBA' }
  ],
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
      checks: { c1: 'Baseline: 100 inquiries/month, 35% conversion (indexed)', c2: 'STP + value-based pricing, critique attached', c6: '', c10: 'https://drive.example/ctx-card' },
      consent: { note: 'Anonymised sales counts permitted; customer phone numbers masked.', days: 41 },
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
      rubric: {}, checks: { c1: 'Dispatch lead time 5.1 days (baseline)', c6: '', c10: '' }, consent: { note: 'Floor observation permitted with staff notice.', days: 43 }, comments: []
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
      rubric: {}, checks: { c1: '', c2: '', c6: '', c7: '', c10: '' }, consent: { note: 'Staff interviews permitted; salaries masked.', days: 40 }, comments: []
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
      checks: { c1: '', c2: '', c3: 'Voucher photos and referral register', c6: '', c10: '', c13: '' }, consent: { note: 'Voucher pilot approved up to ₹25,000.', days: 44 }, comments: []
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
      reflection: 'Textbook queuing theory assumed steady arrival intervals, whereas our freight trucks clustered around highway toll windows and mandi auctions. Simple slot confirmation via WhatsApp cut wait times far more than complex scheduling software would have.',
      handoverDecision: 'scale',
      checks: { c1: '', c2: '', c3: '', c4: '', c5: '', c6: '', c7: '', c8: '', c9: '', c10: '', c11: '', c12: 'https://youtube.example/unlisted-pitch', c13: '', c14: '' },
      consent: { note: 'Bay logs approved with driver phone numbers removed.', days: 46 }, comments: []
    },
    {
      name: 'Nikhil Bhat', roll: 'BBA23-008', batch: 'BBA 2023–26 · Sec B', faculty: 'arjun',
      owner: { name: 'Ganesh Bhat', relation: 'Father' },
      business: 'Bhat Coffee Works', sector: 'Coffee roasting · Chikkamagaluru', domain: 'Marketing', tier: 1,
      title: 'Why online coffee orders stall after the first purchase',
      problem: 'Repeat purchase rate on the website is under 10%.',
      done: { s_pitch: [42, ''], f_scope: [40, 'Approved.'], o_access: [39, 'Website order export shared.'] },
      comp: { academic: [2, null, null], data: [2, null, null], commercial: [3, null, null], comm: [3, null, null], exec: [2, null, null] },
      rubric: {}, checks: { c6: '' }, consent: { note: 'Anonymised order export permitted.', days: 39 }, comments: []
    },
    {
      name: 'Pooja Desai', roll: 'BBA23-029', batch: 'BBA 2023–26 · Sec B', faculty: 'arjun',
      owner: { name: 'Hema Desai', relation: 'Mother' },
      business: 'Desai Stationers', sector: 'Retail & B2B stationery · Belagavi', domain: 'Business Analytics', tier: 2,
      title: 'Top-20% SKU dashboard for school-season stocking',
      problem: 'Dead stock after the school season ties up about a fifth of inventory value.',
      done: { s_pitch: [43, ''], f_scope: [41, 'Approved.'], o_access: [40, ''], s_mid: [7, ''] },
      comp: { academic: [3, null, null], data: [3, null, null], commercial: [2, null, null], comm: [3, null, null], exec: [3, null, null] },
      rubric: {}, checks: { c1: '', c6: '' }, consent: { note: 'SKU summaries permitted.', days: 40 }, comments: []
    }
  ]
};

const MILESTONE_ROLE = { s: 'student', f: 'faculty', o: 'owner' };

function seedStatements() {
  const st = [];
  const add = (sql, ...args) => st.push([sql, args]);
  const createdAt = daysAgo(55);
  const pwHash = hashPassword(DEMO_PASSWORD);
  let uid = 0;
  let sid = 0;

  // Two active cohorts anchored to Week 8 relative to today.
  const startDate = dateOffsetDays(-49);
  const endDate = dateOffsetDays(49);
  add('INSERT INTO cohorts (id, name, academic_year, start_date, end_date, archived, created_at) VALUES (?, ?, ?, ?, ?, 0, ?)',
    1, 'BBA 2023–26 · Sec A', '2026–27', startDate, endDate, createdAt);
  add('INSERT INTO cohorts (id, name, academic_year, start_date, end_date, archived, created_at) VALUES (?, ?, ?, ?, ?, 0, ?)',
    2, 'BBA 2023–26 · Sec B', '2026–27', startDate, endDate, createdAt);

  const insUser = (name, email, role, title) => {
    add('INSERT INTO users (id, name, email, role, title, password_hash, active, must_change_password, created_at) VALUES (?, ?, ?, ?, ?, ?, 1, 0, ?)',
      ++uid, name, email, role, title, pwHash, createdAt);
    return uid;
  };

  for (const a of SEED.admin) insUser(a.name, a.email, 'admin', a.title);

  const facultyIds = {};
  for (const f of SEED.faculty) facultyIds[f.key] = insUser(f.name, f.email, 'faculty', f.title);

  const firstStudent = {};
  for (const s of SEED.students) {
    const slug = s.name.toLowerCase().replace(/[^a-z]+/g, '.');
    const userId = insUser(s.name, `${slug}@students.example.edu`, 'student', s.roll);
    const ownerSlug = s.owner.name.toLowerCase().replace(/[^a-z]+/g, '.');
    const ownerId = insUser(s.owner.name, `${ownerSlug}@family.example.com`, 'owner', `${s.owner.relation} · ${s.business}`);
    const facultyId = facultyIds[s.faculty];
    const cohortId = s.batch.includes('Sec B') ? 2 : 1;
    const id = ++sid;
    if (id === 1) Object.assign(firstStudent, { id, userId });
    add(`INSERT INTO students
      (id, user_id, faculty_id, owner_id, cohort_id, owner_relation, roll_no, batch, business_name, business_sector, domain, tier, project_title, problem, grade_state, consent_at, consent_by, consent_note, nda_accepted, reflection, handover_decision, archived)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`,
    id, userId, facultyId, ownerId, cohortId, s.owner.relation, s.roll, s.batch, s.business, s.sector,
    s.domain, s.tier, s.title || null, s.problem || null, s.grade || 'open',
    s.consent ? daysAgo(s.consent.days) : null, s.consent ? ownerId : null, s.consent ? s.consent.note : null, s.consent ? 1 : 0,
    s.reflection || null, s.handoverDecision || null);

    if (s.title || s.problem) {
      add('INSERT INTO proposal_versions (student_id, user_id, project_title, problem, domain, tier, at) VALUES (?, ?, ?, ?, ?, ?, ?)',
        id, userId, s.title || null, s.problem || null, s.domain || null, s.tier || null, daysAgo(s.done?.s_pitch ? s.done.s_pitch[0] : 10));
    }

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

  const samples = [
    ['c1', 'baseline-metrics.csv', 'Metric,Before pilot\nBuyers replying after quote (%),35\nQuote turnaround (hours),26\nRepeat orders per month,41\n'],
    ['s_mid', 'midpoint-dropoff-analysis.txt', 'Mid-point check-in\n\nWhatsApp enquiry drop-off: 65% of buyers stop replying after a price is asked for.\nMain cause: quotes sent as slow PDF files.\nNext: catalogue with bundle prices for the top 2 product lines.\n']
  ];
  samples.forEach(([item, name, body], i) => {
    const data = Buffer.from(body, 'utf8');
    add("INSERT INTO files (student_id, item_id, user_id, name, size, stored, mime_verified, storage_provider, at, data) VALUES (?, ?, ?, ?, ?, '', 1, 'db', ?, ?)",
      firstStudent.id, item, firstStudent.userId, name, data.length, daysAgo(20 - i * 12), data);
  });

  // Seed one welcome notification for the first student and faculty mentor.
  add('INSERT INTO notifications (user_id, student_id, kind, title, body, at) VALUES (?, ?, ?, ?, ?, ?)',
    firstStudent.userId, firstStudent.id, 'info', 'Framework audit complete', 'Dr. Kavya Menon completed your Week 7 framework audit. Check Feedback for next steps.', daysAgo(6));
  add('INSERT INTO notifications (user_id, student_id, kind, title, body, at) VALUES (?, ?, ?, ?, ?, ?)',
    facultyIds.kavya, 6, 'warn', 'Marks differ on Vikram Jain', 'Owner marks are more than 20 percentage points above faculty marks. Review before locking.', daysAgo(2));

  add('INSERT INTO settings (key, value) VALUES (?, ?)', 'current_week', '8');
  return st;
}

// ---------------------------------------------------------------- adapters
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
    },
    async close() { d.close(); }
  };
}

function tursoAdapter(url, authToken) {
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
    async batch(stmts) { await c.batch(stmts.map(([sql, a]) => ({ sql, args: clean(a) })), 'write'); },
    async close() { c.close?.(); }
  };
}

async function columns(db, table) {
  return (await db.all(`PRAGMA table_info(${table})`)).map(c => c.name);
}

async function addColumnIfMissing(db, table, col, def) {
  if (!(await columns(db, table)).includes(col)) {
    await db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${def};`);
  }
}

// SQLite cannot alter CHECK constraints in-place cleanly without table rebuild.
// Rebuild `users` only when upgrading an older v0.3 DB that lacked the 'admin' role.
async function ensureUsersSupportsAdmin(db) {
  const row = await db.get("SELECT sql FROM sqlite_master WHERE type='table' AND name='users'");
  if (!row || !row.sql || row.sql.includes("'admin'")) return;
  await db.exec('PRAGMA foreign_keys = OFF;');
  try {
    await db.exec(`
      CREATE TABLE users_new (
        id INTEGER PRIMARY KEY,
        name TEXT NOT NULL,
        email TEXT NOT NULL UNIQUE,
        role TEXT NOT NULL CHECK (role IN ('student','faculty','owner','admin')),
        title TEXT,
        password_hash TEXT,
        active INTEGER NOT NULL DEFAULT 1,
        must_change_password INTEGER NOT NULL DEFAULT 0,
        created_at TEXT
      );
      INSERT INTO users_new (id, name, email, role, title) SELECT id, name, email, role, title FROM users;
      DROP TABLE users;
      ALTER TABLE users_new RENAME TO users;
    `);
  } finally {
    await db.exec('PRAGMA foreign_keys = ON;');
  }
}

const MIGRATIONS = [
  {
    version: 1,
    name: 'legacy_audience_and_file_blob',
    async up(db) {
      await addColumnIfMissing(db, 'activity', 'audience', "TEXT NOT NULL DEFAULT 'all'");
      await db.exec(`UPDATE activity SET audience = CASE (SELECT role FROM users WHERE id = activity.user_id)
               WHEN 'owner' THEN 'faculty_owner' ELSE 'faculty' END
             WHERE audience = 'all' AND (text LIKE 'Scored %' OR text LIKE 'Rated %')
               AND (SELECT role FROM users WHERE id = activity.user_id) <> 'student';`);
      await addColumnIfMissing(db, 'files', 'data', 'BLOB');
    }
  },
  {
    version: 2,
    name: 'full_system_auth_admin_consent_dossier',
    async up(db) {
      await ensureUsersSupportsAdmin(db);
      await addColumnIfMissing(db, 'users', 'password_hash', 'TEXT');
      await addColumnIfMissing(db, 'users', 'active', 'INTEGER NOT NULL DEFAULT 1');
      await addColumnIfMissing(db, 'users', 'must_change_password', 'INTEGER NOT NULL DEFAULT 0');
      await addColumnIfMissing(db, 'users', 'created_at', 'TEXT');

      await addColumnIfMissing(db, 'sessions', 'expires_at', 'TEXT');

      await addColumnIfMissing(db, 'students', 'cohort_id', 'INTEGER REFERENCES cohorts(id)');
      await addColumnIfMissing(db, 'students', 'consent_at', 'TEXT');
      await addColumnIfMissing(db, 'students', 'consent_by', 'INTEGER REFERENCES users(id)');
      await addColumnIfMissing(db, 'students', 'consent_note', 'TEXT');
      await addColumnIfMissing(db, 'students', 'nda_accepted', 'INTEGER NOT NULL DEFAULT 0');
      await addColumnIfMissing(db, 'students', 'due_overrides', 'TEXT');
      await addColumnIfMissing(db, 'students', 'reflection', 'TEXT');
      await addColumnIfMissing(db, 'students', 'video_url', 'TEXT');
      await addColumnIfMissing(db, 'students', 'context_url', 'TEXT');
      await addColumnIfMissing(db, 'students', 'handover_decision', 'TEXT');
      await addColumnIfMissing(db, 'students', 'archived', 'INTEGER NOT NULL DEFAULT 0');

      await addColumnIfMissing(db, 'files', 'mime_verified', 'INTEGER NOT NULL DEFAULT 1');
      await addColumnIfMissing(db, 'files', 'storage_provider', "TEXT NOT NULL DEFAULT 'db'");
      await addColumnIfMissing(db, 'files', 'external_url', 'TEXT');

      // Backfill cohort records and default demo password for upgraded existing databases.
      const existingUsers = await db.get('SELECT COUNT(*) AS n FROM users');
      if (existingUsers.n > 0) {
        const missingPw = await db.all('SELECT id FROM users WHERE password_hash IS NULL');
        if (missingPw.length) {
          const pwHash = hashPassword(DEMO_PASSWORD);
          const nowIso = new Date().toISOString();
          for (const u of missingPw) {
            await db.run('UPDATE users SET password_hash = ?, created_at = COALESCE(created_at, ?) WHERE id = ?', pwHash, nowIso, u.id);
          }
        }
        const adminExists = await db.get("SELECT id FROM users WHERE role = 'admin' LIMIT 1");
        if (!adminExists) {
          const pwHash = hashPassword(DEMO_PASSWORD);
          await db.run(
            "INSERT OR IGNORE INTO users (name, email, role, title, password_hash, active, must_change_password, created_at) VALUES (?, ?, 'admin', ?, ?, 1, 0, ?)",
            'Dr. Meenakshi Nair', 'hod.bba@faculty.example.edu', 'Head of Department · BBA', pwHash, new Date().toISOString()
          );
        }
        const cohortCount = await db.get('SELECT COUNT(*) AS n FROM cohorts');
        if (cohortCount.n === 0) {
          const startDate = dateOffsetDays(-49);
          const endDate = dateOffsetDays(49);
          const nowIso = new Date().toISOString();
          await db.run('INSERT OR IGNORE INTO cohorts (id, name, academic_year, start_date, end_date, archived, created_at) VALUES (1, ?, ?, ?, ?, 0, ?)',
            'BBA 2023–26 · Sec A', '2026–27', startDate, endDate, nowIso);
          await db.run('INSERT OR IGNORE INTO cohorts (id, name, academic_year, start_date, end_date, archived, created_at) VALUES (2, ?, ?, ?, ?, 0, ?)',
            'BBA 2023–26 · Sec B', '2026–27', startDate, endDate, nowIso);
        }
        await db.run("UPDATE students SET cohort_id = CASE WHEN batch LIKE '%Sec B%' THEN 2 ELSE 1 END WHERE cohort_id IS NULL");
      }
    }
  },
  {
    version: 3,
    name: 'policy_owner_validation_optin_multiproject',
    async up(db) {
      const row = await db.get("SELECT sql FROM sqlite_master WHERE type='table' AND name='students'");
      const needsRebuild = row && row.sql && (/\buser_id\b[^,]*\bUNIQUE\b/i.test(row.sql) || /\bowner_id\b[^,]*\bNOT\s+NULL\b/i.test(row.sql));
      if (needsRebuild) {
        await db.exec('PRAGMA foreign_keys = OFF;');
        try {
          await db.exec(`
            CREATE TABLE students_v3 (
              id INTEGER PRIMARY KEY,
              user_id INTEGER NOT NULL REFERENCES users(id),
              faculty_id INTEGER NOT NULL REFERENCES users(id),
              owner_id INTEGER REFERENCES users(id),
              cohort_id INTEGER REFERENCES cohorts(id),
              track TEXT NOT NULL DEFAULT 'family_business' CHECK (track IN ('family_business','standard')),
              opt_in_at TEXT,
              owner_relation TEXT,
              roll_no TEXT,
              batch TEXT,
              business_name TEXT,
              business_sector TEXT,
              domain TEXT,
              tier INTEGER CHECK (tier IN (1,2,3)),
              project_title TEXT,
              problem TEXT,
              problem_fingerprint TEXT,
              grade_state TEXT NOT NULL DEFAULT 'open' CHECK (grade_state IN ('open','locked','released')),
              consent_at TEXT,
              consent_by INTEGER REFERENCES users(id),
              consent_note TEXT,
              nda_accepted INTEGER NOT NULL DEFAULT 0,
              owner_validation_status TEXT CHECK (owner_validation_status IN ('validated','partial','needs_work')),
              owner_validation_note TEXT,
              owner_validated_at TEXT,
              due_overrides TEXT,
              reflection TEXT,
              video_url TEXT,
              context_url TEXT,
              handover_decision TEXT,
              archived INTEGER NOT NULL DEFAULT 0
            );
            INSERT INTO students_v3 (
              id, user_id, faculty_id, owner_id, cohort_id, owner_relation, roll_no, batch,
              business_name, business_sector, domain, tier, project_title, problem, grade_state,
              consent_at, consent_by, consent_note, nda_accepted, due_overrides,
              reflection, video_url, context_url, handover_decision, archived
            ) SELECT
              id, user_id, faculty_id, owner_id, cohort_id, owner_relation, roll_no, batch,
              business_name, business_sector, domain, tier, project_title, problem, grade_state,
              consent_at, consent_by, consent_note, nda_accepted, due_overrides,
              reflection, video_url, context_url, handover_decision, archived
            FROM students;
            DROP TABLE students;
            ALTER TABLE students_v3 RENAME TO students;
          `);
        } finally {
          await db.exec('PRAGMA foreign_keys = ON;');
        }
      } else {
        await addColumnIfMissing(db, 'students', 'track', "TEXT NOT NULL DEFAULT 'family_business'");
        await addColumnIfMissing(db, 'students', 'opt_in_at', 'TEXT');
        await addColumnIfMissing(db, 'students', 'problem_fingerprint', 'TEXT');
        await addColumnIfMissing(db, 'students', 'owner_validation_status', 'TEXT');
        await addColumnIfMissing(db, 'students', 'owner_validation_note', 'TEXT');
        await addColumnIfMissing(db, 'students', 'owner_validated_at', 'TEXT');
      }
      await db.exec('CREATE INDEX IF NOT EXISTS idx_students_user_problem ON students(user_id, problem_fingerprint);');
      // Backfill normalized problem fingerprints & sample owner validation states.
      const rows = await db.all('SELECT id, project_title, grade_state, owner_validation_status FROM students');
      for (const r of rows) {
        if (r.project_title) {
          const fp = String(r.project_title).trim().toLowerCase().replace(/\s+/g, ' ');
          await db.run('UPDATE students SET problem_fingerprint = ? WHERE id = ? AND problem_fingerprint IS NULL', fp, r.id);
        }
        if (r.id === 8 && !r.owner_validation_status) {
          await db.run("UPDATE students SET owner_validation_status = 'validated', owner_validation_note = 'Verified waiting time fell from 3.4 to 1.9 hours.', owner_validated_at = ? WHERE id = 8", daysAgo(2));
        }
        if (r.id === 6 && !r.owner_validation_status) {
          await db.run("UPDATE students SET owner_validation_status = 'validated', owner_validation_note = 'Good customer response on weekend vouchers.', owner_validated_at = ? WHERE id = 6", daysAgo(3));
        }
      }
    }
  },
  {
    version: 4,
    name: 'db_login_lockout_columns',
    async up(db) {
      await addColumnIfMissing(db, 'users', 'failed_attempts', 'INTEGER NOT NULL DEFAULT 0');
      await addColumnIfMissing(db, 'users', 'locked_until', 'TEXT');
    }
  },
  {
    version: 5,
    name: 'email_usage_logs',
    async up(db) {
      await db.exec(`CREATE TABLE IF NOT EXISTS email_logs (
        id INTEGER PRIMARY KEY,
        recipient TEXT NOT NULL,
        subject TEXT NOT NULL,
        provider TEXT NOT NULL,
        status TEXT NOT NULL CHECK (status IN ('sent','failed')),
        error TEXT,
        remaining_quota INTEGER,
        at TEXT NOT NULL
      );`);
    }
  }
];

async function runMigrations(db) {
  const applied = new Set((await db.all('SELECT version FROM schema_migrations')).map(r => r.version));
  for (const m of MIGRATIONS) {
    if (applied.has(m.version)) continue;
    await m.up(db);
    await db.run('INSERT OR IGNORE INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)',
      m.version, m.name, new Date().toISOString());
  }
}

async function openDb({ reset = false, seed = true } = {}) {
  const url = process.env.TURSO_DATABASE_URL;
  const db = url ? tursoAdapter(url, process.env.TURSO_AUTH_TOKEN) : localAdapter();

  if (reset) {
    await db.exec(TABLES.map(t => `DROP TABLE IF EXISTS ${t};`).join('\n'));
    if (db.kind === 'local') fs.rmSync(UPLOAD_DIR, { recursive: true, force: true });
  }
  await db.exec(SCHEMA);

  const allowSeed = seed && process.env.DISABLE_AUTO_SEED !== 'true';
  if (allowSeed && (await db.get('SELECT COUNT(*) AS n FROM users')).n === 0) {
    try {
      await db.batch(seedStatements());
    } catch (e) {
      if ((await db.get('SELECT COUNT(*) AS n FROM users')).n === 0) throw e;
    }
  }

  await runMigrations(db);

  // One-time backfill of earlier mentor/family notes into to-dos.
  if ((await db.run("INSERT OR IGNORE INTO settings (key, value) VALUES ('todos_v1', '1')")).changes === 1) {
    await db.run(`INSERT INTO todos (student_id, source, text, by_user, at)
      SELECT student_id, 'ms:' || key, TRIM(note), by_user, at FROM milestone_status
      WHERE key IN ('f_scope', 'f_audit', 'o_pilot') AND note IS NOT NULL AND LENGTH(TRIM(note)) > 12`);
  }

  return db;
}

async function schemaVersion(db) {
  const r = await db.get('SELECT MAX(version) AS v FROM schema_migrations');
  return Number(r?.v || 0);
}

module.exports = { openDb, schemaVersion, DB_FILE, UPLOAD_DIR, DEMO_PASSWORD };
