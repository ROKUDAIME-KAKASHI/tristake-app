// Integration & RBAC test suite for the full-fledged Tri-Stakeholder Portal.
// Runs against an isolated temporary SQLite database without touching data/tristake.db.

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tristake-test-'));
process.argv.push(`--data=${tmpDir}`, '--reset');
process.env.DEMO_MODE = 'true';
process.env.DEMO_SEED_PASSWORD = 'Password123!';
// Keep tests isolated from any live email credentials in local .env.
process.env.GAS_EMAIL_URL = '';
process.env.GAS_EMAIL_SECRET = '';
process.env.RESEND_API_KEY = '';

const { handler, closeDb } = require('../server');
const { resetRateLimits } = require('../auth');

let server;
let baseUrl;

function extractCookie(res) {
  const sc = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
  const hit = sc.find(c => c.startsWith('sid='));
  return hit ? hit.split(';')[0] : '';
}

async function req(method, urlPath, { body, cookie, headers = {} } = {}) {
  const opts = {
    method,
    headers: {
      ...(body !== undefined && !(body instanceof Buffer) ? { 'Content-Type': 'application/json' } : {}),
      ...(cookie ? { Cookie: cookie } : {}),
      ...headers
    },
    body: body === undefined ? undefined : (body instanceof Buffer ? body : JSON.stringify(body))
  };
  const res = await fetch(`${baseUrl}${urlPath}`, opts);
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { /* non-JSON */ }
  return { status: res.status, headers: res.headers, text, json, cookie: extractCookie(res) };
}

async function loginAs(email, password = 'Password123!') {
  const r = await req('POST', '/api/auth/login', { body: { email, password } });
  assert.equal(r.status, 200, `Login failed for ${email}: ${r.text}`);
  assert.ok(r.cookie, 'Expected HttpOnly session cookie');
  return r.cookie;
}

test.before(async () => {
  resetRateLimits();
  server = http.createServer(handler);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  baseUrl = `http://127.0.0.1:${addr.port}`;
});

test.after(async () => {
  await new Promise(resolve => server.close(resolve));
  await closeDb();
  try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch { /* Windows temp cleanup fallback */ }
});

test('health endpoint & security headers', async () => {
  const h = await req('GET', '/api/health');
  assert.equal(h.status, 200);
  assert.equal(h.json.status, 'ok');
  assert.equal(h.json.db, 'local');
  assert.equal(h.json.schemaVersion, 5);
  assert.equal(h.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(h.headers.get('x-frame-options'), 'DENY');
  assert.ok(h.headers.get('content-security-policy'));

  const index = await req('GET', '/');
  assert.equal(index.status, 200);
  assert.ok(index.text.includes('features.js'));
  assert.equal(index.headers.get('x-frame-options'), 'DENY');
});

test('authentication: invalid password, CSRF block, password change, magic link single-use', async () => {
  const bad = await req('POST', '/api/auth/login', { body: { email: 'ananya.reddy@students.example.edu', password: 'wrong' } });
  assert.equal(bad.status, 401);

  const csrf = await req('POST', '/api/auth/login', {
    body: { email: 'ananya.reddy@students.example.edu', password: 'Password123!' },
    headers: { Origin: 'https://evil.example' }
  });
  assert.equal(csrf.status, 403);

  // Magic link request & single-use consume
  const mlReq = await req('POST', '/api/auth/magic-link/request', { body: { email: 'ramesh.reddy@family.example.com' } });
  assert.equal(mlReq.status, 200);
  assert.ok(mlReq.json.devLink, 'Demo mode should return devLink');
  const token = mlReq.json.devLink.split('#magic=')[1];
  const mlUse1 = await req('POST', '/api/auth/magic-link/consume', { body: { token } });
  assert.equal(mlUse1.status, 200);
  assert.ok(mlUse1.cookie);
  const mlUse2 = await req('POST', '/api/auth/magic-link/consume', { body: { token } });
  assert.equal(mlUse2.status, 401, 'Magic link must be single-use');

  // Password change
  const stuCookie = await loginAs('sneha.kulkarni@students.example.edu');
  const ch = await req('POST', '/api/auth/password', { cookie: stuCookie, body: { currentPassword: 'Password123!', newPassword: 'NewStrongPassword9!' } });
  assert.equal(ch.status, 200);
  const oldFail = await req('POST', '/api/auth/login', { body: { email: 'sneha.kulkarni@students.example.edu', password: 'Password123!' } });
  assert.equal(oldFail.status, 401);
  const newOk = await req('POST', '/api/auth/login', { body: { email: 'sneha.kulkarni@students.example.edu', password: 'NewStrongPassword9!' } });
  assert.equal(newOk.status, 200);
});

test('RBAC isolation across student, owner, faculty, admin', async () => {
  const ananya = await loginAs('ananya.reddy@students.example.edu');
  const rohan = await loginAs('rohan.agarwal@students.example.edu');
  const kavya = await loginAs('kavya.menon@faculty.example.edu');
  const prakash = await loginAs('prakash.jain@family.example.com'); // Vikram Jain's father

  // Student cannot read another student's project
  const forbiddenStu = await req('GET', '/api/students/2', { cookie: ananya });
  assert.equal(forbiddenStu.status, 403);

  // Student cannot call admin APIs
  const forbiddenAdmin = await req('GET', '/api/admin/overview', { cookie: ananya });
  assert.equal(forbiddenAdmin.status, 403);
  const facAdmin = await req('GET', '/api/admin/overview', { cookie: kavya });
  assert.equal(facAdmin.status, 403);

  // Owner cannot see faculty marks before grade release (student 6 = Vikram Jain, open)
  const ownerView = await req('GET', '/api/students/6', { cookie: prakash });
  assert.equal(ownerView.status, 200);
  const r1 = ownerView.json.rubric.find(r => r.id === 'r1');
  assert.equal(r1.visible, false);
  assert.equal(r1.score, null);
  assert.equal(ownerView.json.totals.faculty, null);

  // Owner cannot directly award rubric marks (faculty awards all 100 marks)
  const ownerScore = await req('PUT', '/api/students/6/rubric', { cookie: prakash, body: { criterionId: 'r3', score: 15 } });
  assert.equal(ownerScore.status, 403);

  // Owner validates learning outcomes; mismatch alert fires if faculty gives very low score vs validated
  const valOk = await req('POST', '/api/students/6/validate-outcomes', {
    cookie: prakash,
    body: { status: 'needs_work', note: 'Pilot needs stronger repeat tracking.' }
  });
  assert.equal(valOk.status, 200);
  assert.equal(valOk.json.student.ownerValidation.status, 'needs_work');

  // Faculty scores all 5 criteria (high score = 90) and sees advisory alignment flag vs owner's "needs_work"
  for (const [criterionId, score] of [['r1', 27], ['r2', 23], ['r3', 14], ['r4', 13], ['r5', 13]]) {
    const sr = await req('PUT', '/api/students/6/rubric', { cookie: kavya, body: { criterionId, score } });
    assert.equal(sr.status, 200);
  }
  const facView = await req('GET', '/api/students/6', { cookie: kavya });
  assert.equal(facView.status, 200);
  assert.equal(facView.json.totals.total, 90);
  assert.ok(facView.json.flag, 'Expected alignment flag when owner says needs_work and faculty gives 90/100');

  // Student cannot lock grades or score rubric
  const badLock = await req('POST', '/api/students/2/grade/lock', { cookie: rohan });
  assert.equal(badLock.status, 403);
});

test('magic-byte upload verification, owner endorsement & faculty attachment', async () => {
  const ananya = await loginAs('ananya.reddy@students.example.edu');
  const ramesh = await loginAs('ramesh.reddy@family.example.com');
  const kavya = await loginAs('kavya.menon@faculty.example.edu');

  // Fake PDF (actually executable/text bytes) must be rejected
  const spoofed = await req('POST', '/api/students/1/files?item=c2', {
    cookie: ananya,
    body: Buffer.from('MZ fake executable content'),
    headers: { 'X-File-Name': encodeURIComponent('fake.pdf'), 'Content-Type': 'application/octet-stream' }
  });
  assert.equal(spoofed.status, 400);

  // Valid minimal PDF succeeds
  const realPdf = Buffer.from('%PDF-1.4\n1 0 obj <<>> endobj\ntrailer <<>>\n%%EOF\n');
  const okPdf = await req('POST', '/api/students/1/files?item=c2', {
    cookie: ananya,
    body: realPdf,
    headers: { 'X-File-Name': encodeURIComponent('valid.pdf'), 'Content-Type': 'application/octet-stream' }
  });
  assert.equal(okPdf.status, 200);

  // Owner can upload signed endorsement note
  const ownUp = await req('POST', '/api/students/1/files?item=o_endorsement', {
    cookie: ramesh,
    body: Buffer.from('Signed endorsement: pilot improved response speed.'),
    headers: { 'X-File-Name': encodeURIComponent('endorsement.txt'), 'Content-Type': 'application/octet-stream' }
  });
  assert.equal(ownUp.status, 200);

  // Owner cannot upload to arbitrary student slot c1
  const badSlot = await req('POST', '/api/students/1/files?item=c1', {
    cookie: ramesh,
    body: Buffer.from('nope'),
    headers: { 'X-File-Name': encodeURIComponent('note.txt'), 'Content-Type': 'application/octet-stream' }
  });
  assert.equal(badSlot.status, 403);

  // Faculty can attach feedback file
  const facUp = await req('POST', '/api/students/1/files?item=f_feedback', {
    cookie: kavya,
    body: Buffer.from('Mentor notes: add control group comparison.'),
    headers: { 'X-File-Name': encodeURIComponent('mentor-feedback.txt'), 'Content-Type': 'application/octet-stream' }
  });
  assert.equal(facUp.status, 200);
});

test('proposal versioning, dossier validation, consent, extensions & appeals', async () => {
  const sneha = await loginAs('sneha.kulkarni@students.example.edu', 'NewStrongPassword9!');
  const anil = await loginAs('anil.kulkarni@family.example.com');
  const kavya = await loginAs('kavya.menon@faculty.example.edu');
  const aditya = await loginAs('aditya.shetty@students.example.edu'); // released grade (id 8)

  // Proposal save creates version history
  const p = await req('PUT', '/api/students/7/proposal', {
    cookie: sneha,
    body: {
      project_title: 'Expiry tracking for fast-moving OTC drugs',
      problem: 'Expired stock write-offs cost ~4% of monthly pharmacy margin.',
      domain: 'Operations',
      tier: 2
    }
  });
  assert.equal(p.status, 200);
  const hist = await req('GET', '/api/students/7/proposal-history', { cookie: sneha });
  assert.equal(hist.status, 200);
  assert.ok(hist.json.versions.length >= 1);

  // Dossier rejects javascript: URL
  const badUrl = await req('PUT', '/api/students/7/dossier', {
    cookie: sneha,
    body: { reflection: 'Short draft', video_url: 'javascript:alert(1)', context_url: '', handover_decision: 'tweak' }
  });
  assert.equal(badUrl.status, 400);

  // Valid dossier saves & embeds YouTube link
  const okDossier = await req('PUT', '/api/students/7/dossier', {
    cookie: sneha,
    body: {
      reflection: 'Real pharmacy workflows relied on handwritten batch notes instead of ERP expiry alerts, forcing us to rethink the textbook EOQ assumptions.',
      video_url: 'https://youtu.be/dQw4w9WgXcQ',
      context_url: 'https://drive.google.com/file/d/example',
      handover_decision: 'scale'
    }
  });
  assert.equal(okDossier.status, 200);
  assert.equal(okDossier.json.student.dossier.video_embed, 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ');

  // Owner signs NDA / consent
  const consent = await req('POST', '/api/students/7/consent', {
    cookie: anil,
    body: { accepted: true, note: 'Expiry logs approved with supplier prices masked.' }
  });
  assert.equal(consent.status, 200);
  assert.equal(consent.json.student.consent.accepted, true);

  // Faculty grants deadline extension
  const ext = await req('POST', '/api/students/7/extensions', {
    cookie: kavya,
    body: { key: 's_pitch', week: 10, reason: 'Medical leave' }
  });
  assert.equal(ext.status, 200);
  const pitchMs = ext.json.milestones.find(m => m.key === 's_pitch');
  assert.equal(pitchMs.dueWeek, 10);
  assert.ok(pitchMs.extended);

  // Student submits grade appeal on released grade & faculty resolves it
  const appeal = await req('POST', '/api/students/8/appeals', {
    cookie: aditya,
    body: { reason: 'Please re-check evidence logs attached for criterion r2.' }
  });
  assert.equal(appeal.status, 200);
  assert.equal(appeal.json.appeals.length, 1);
  const aid = appeal.json.appeals[0].id;
  const resolved = await req('PUT', `/api/students/8/appeals/${aid}`, {
    cookie: kavya,
    body: { status: 'resolved', resolution: 'Reviewed and confirmed score accurately reflects the annexures.' }
  });
  assert.equal(resolved.status, 200);
  assert.equal(resolved.json.appeals[0].status, 'resolved');

  // Export JSON respects role visibility
  const exp = await req('GET', '/api/students/7/export', { cookie: sneha });
  assert.equal(exp.status, 200);
  assert.equal(exp.json.project.totals.faculty, null);
});

test('admin console: overview, cohort CRUD, user creation, CSV bulk import, audit CSV', async () => {
  const admin = await loginAs('hod.bba@faculty.example.edu');

  const ov = await req('GET', '/api/admin/overview', { cookie: admin });
  assert.equal(ov.status, 200);
  assert.equal(ov.json.analytics.totalStudents, 10);
  assert.ok(ov.json.analytics.facultyCalibration.length >= 2);
  assert.ok(ov.json.emailStats, 'Expected emailStats in admin overview');
  const es = await req('GET', '/api/admin/email-stats', { cookie: admin });
  assert.equal(es.status, 200);
  assert.equal(typeof es.json.sentToday, 'number');
  assert.equal(typeof es.json.totalSent, 'number');

  // Create cohort
  const coh = await req('POST', '/api/admin/cohorts', {
    cookie: admin,
    body: { name: 'BBA 2025–28 · Sec D', academic_year: '2026–27', start_date: '2026-10-01', end_date: '2027-01-15' }
  });
  assert.equal(coh.status, 200);

  // Create user & get temp password
  const u = await req('POST', '/api/admin/users', {
    cookie: admin,
    body: { name: 'Dr. Test Mentor', email: 'test.mentor@faculty.example.edu', role: 'faculty', title: 'Mentor' }
  });
  assert.equal(u.status, 200);
  assert.ok(u.json.tempPassword);

  // CSV bulk import
  const csv = [
    'student_name,student_email,roll_no,batch,faculty_email,owner_name,owner_email,owner_relation,business_name,business_sector,domain,tier',
    'Riya Patel,riya.patel@students.example.edu,BBA25-101,BBA 2025–28 · Sec D,test.mentor@faculty.example.edu,Kiran Patel,kiran.patel@family.example.com,Father,Patel Textiles,Retail · Surat,Marketing,2'
  ].join('\n');
  const imp = await req('POST', '/api/admin/import-csv', { cookie: admin, body: { csv } });
  assert.equal(imp.status, 200);
  assert.equal(imp.json.created.length, 1);
  assert.equal(imp.json.errors.length, 0);

  // Re-importing same CSV skips duplicate
  const imp2 = await req('POST', '/api/admin/import-csv', { cookie: admin, body: { csv } });
  assert.equal(imp2.status, 200);
  assert.equal(imp2.json.skipped.length, 1);

  // Audit CSV export
  const auditCsv = await req('GET', '/api/admin/audit?format=csv', { cookie: admin });
  assert.equal(auditCsv.status, 200);
  assert.ok(auditCsv.headers.get('content-type').includes('text/csv'));
  assert.ok(auditCsv.text.includes('Timestamp'));

  // Notifications API works & mark-all-read clears unread
  const ananyaCookie = await loginAs('ananya.reddy@students.example.edu');
  const notifs = await req('GET', '/api/notifications', { cookie: ananyaCookie });
  assert.equal(notifs.status, 200);
  assert.ok(notifs.json.items.length >= 1);
  await req('POST', '/api/notifications/read', { cookie: ananyaCookie, body: {} });
  const afterRead = await req('GET', '/api/notifications', { cookie: ananyaCookie });
  assert.equal(afterRead.json.unread, 0);
});

test('production DEMO_MODE=false disables passwordless demo endpoints', async () => {
  const prev = process.env.DEMO_MODE;
  process.env.DEMO_MODE = 'false';
  try {
    const du = await req('GET', '/api/demo-users');
    assert.equal(du.status, 403);
    const dl = await req('POST', '/api/login', { body: { userId: 1 } });
    assert.equal(dl.status, 403);
  } finally {
    process.env.DEMO_MODE = prev;
  }
});

test('multi-problem per student, unique problem title, and optional standard track', async () => {
  const ananya = await loginAs('ananya.reddy@students.example.edu');
  const rohan = await loginAs('rohan.agarwal@students.example.edu');

  // Student opts into a second project on the standard (non-family) track
  const p2 = await req('POST', '/api/students/self-opt-in', {
    cookie: ananya,
    body: {
      track: 'standard',
      project_title: 'Optimizing reorder points for festival stock',
      problem: 'Public MSME retail dataset shows recurring stock-outs.',
      domain: 'Operations',
      tier: 1
    }
  });
  assert.equal(p2.status, 200);
  assert.equal(p2.json.student.track, 'standard');
  assert.equal(p2.json.student.owner, null);
  assert.equal(p2.json.milestones.find(m => m.key === 'o_access').status, 'skipped');

  // Duplicate problem title for the SAME student must be rejected (409)
  const dupSame = await req('POST', '/api/students/self-opt-in', {
    cookie: ananya,
    body: { track: 'standard', project_title: '  optimizing   reorder points for festival stock  ' }
  });
  assert.equal(dupSame.status, 409);

  // Another student using the same title triggers duplicatePeers warning for review
  const dupOther = await req('POST', '/api/students/self-opt-in', {
    cookie: rohan,
    body: { track: 'standard', project_title: 'Optimizing reorder points for festival stock' }
  });
  assert.equal(dupOther.status, 200);
  assert.ok(dupOther.json.duplicatePeers.length >= 1, 'Expected duplicatePeers warning across students');
});

test('security hardening: fixes #1-#10', async () => {
  // #3: malformed percent-encoding returns 400 (no crash)
  const badPath = await req('GET', '/%E0%A4%A');
  assert.equal(badPath.status, 400);
  const badParam = await req('GET', '/api/students/%E0%A4%A');
  assert.equal(badParam.status, 400);

  // #7: HSTS on HTTPS proxy + malformed cookie tolerated
  const hsts = await req('GET', '/api/health', { headers: { 'x-forwarded-proto': 'https', Cookie: 'sid=%E0%A4%A' } });
  assert.equal(hsts.status, 200);
  assert.ok(hsts.headers.get('strict-transport-security'));

  // #8: Referer cross-site CSRF blocked when Origin absent
  const csrfRef = await req('POST', '/api/auth/login', {
    body: { email: 'ananya.reddy@students.example.edu', password: 'Password123!' },
    headers: { Referer: 'https://evil.example/phish' }
  });
  assert.equal(csrfRef.status, 403);

  // #4: DEMO_MODE defaults to false when unset
  const prevDemo = process.env.DEMO_MODE;
  delete process.env.DEMO_MODE;
  try {
    const du = await req('GET', '/api/demo-users');
    assert.equal(du.status, 403);
    // #1: magic link fails closed when APP_URL is missing in non-demo mode
    const prevUrl = process.env.APP_URL;
    delete process.env.APP_URL;
    try {
      const ml = await req('POST', '/api/auth/magic-link/request', {
        body: { email: 'ramesh.reddy@family.example.com' },
        headers: { Host: 'attacker.example' }
      });
      assert.equal(ml.status, 500);
    } finally {
      if (prevUrl !== undefined) process.env.APP_URL = prevUrl;
    }
  } finally {
    process.env.DEMO_MODE = prevDemo;
  }

  // #9 & #10: must_change_password gate + session revocation on password change
  const admin = await loginAs('hod.bba@faculty.example.edu');
  const created = await req('POST', '/api/admin/users', {
    cookie: admin,
    body: { name: 'Temp User', email: 'temp.user@students.example.edu', role: 'student', title: 'BBA26-999' }
  });
  assert.equal(created.status, 200);
  const tempCookie1 = await loginAs('temp.user@students.example.edu', created.json.tempPassword);
  const tempCookie2 = await loginAs('temp.user@students.example.edu', created.json.tempPassword);
  const blocked = await req('GET', '/api/students', { cookie: tempCookie1 });
  assert.equal(blocked.status, 403);
  const meOk = await req('GET', '/api/me', { cookie: tempCookie1 });
  assert.equal(meOk.status, 200);
  const pwSet = await req('POST', '/api/auth/password', {
    cookie: tempCookie1,
    body: { newPassword: 'PermanentPassword9!' }
  });
  assert.equal(pwSet.status, 200);
  assert.ok(pwSet.cookie, 'Expected rotated session cookie');
  const oldRevoked = await req('GET', '/api/me', { cookie: tempCookie2 });
  assert.equal(oldRevoked.status, 401, 'Old session must be revoked after password change');
  const newAllowed = await req('GET', '/api/students', { cookie: pwSet.cookie });
  assert.equal(newAllowed.status, 200);

  // #6: PUT /api/admin/students/:id rejects non-faculty as mentor
  const badMentor = await req('PUT', '/api/admin/students/1', {
    cookie: admin,
    body: { faculty_id: created.json.user.id }
  });
  assert.equal(badMentor.status, 400);

  // #2: CSV formula injection neutralized in audit export
  const stuCookie = await loginAs('ananya.reddy@students.example.edu');
  const formulaMsg = await req('PUT', '/api/students/1/checklist', {
    cookie: stuCookie,
    body: { itemId: 'c1', done: true, evidence: '=SUM(1,2)' }
  });
  assert.equal(formulaMsg.status, 200);
  // Create a student project with formula-prefixed activity via comment/proposal or directly verify CSV quoting
  const formulaStu = await req('POST', '/api/students/self-opt-in', {
    cookie: stuCookie,
    body: { track: 'standard', project_title: '=CMD|calc', problem: 'test' }
  });
  assert.equal(formulaStu.status, 200);
  const auditCsv = await req('GET', '/api/admin/audit?format=csv', { cookie: admin });
  assert.equal(auditCsv.status, 200);
  assert.ok(!auditCsv.text.includes('"=CMD|calc"'));

  // #5: DB-backed failed-login lockout after 8 bad password attempts
  const lockEmail = 'lock.test@students.example.edu';
  await req('POST', '/api/admin/users', {
    cookie: admin,
    body: { name: 'Lock Test', email: lockEmail, role: 'student', title: 'BBA26-998' }
  });
  for (let i = 0; i < 8; i++) {
    const r = await req('POST', '/api/auth/login', { body: { email: lockEmail, password: 'wrong-password' } });
    assert.equal(r.status, 401);
  }
  const locked = await req('POST', '/api/auth/login', { body: { email: lockEmail, password: 'wrong-password' } });
  assert.equal(locked.status, 429);

  // Magic link for newly created owner clears must_change_password for 1-click sign-in
  const newOwn = await req('POST', '/api/admin/users', {
    cookie: admin,
    body: { name: 'Magic Owner', email: 'magic.owner@family.example.com', role: 'owner', title: 'Parent' }
  });
  assert.equal(newOwn.status, 200);
  const mlIssued = await req('POST', `/api/admin/users/${newOwn.json.user.id}/magic-link`, { cookie: admin });
  assert.equal(mlIssued.status, 200);
  const mlToken = mlIssued.json.link.split('#magic=')[1];
  const mlConsume = await req('POST', '/api/auth/magic-link/consume', { body: { token: mlToken } });
  assert.equal(mlConsume.status, 200);
  assert.equal(mlConsume.json.user.must_change_password, false);
  const ownStudents = await req('GET', '/api/students', { cookie: mlConsume.cookie });
  assert.equal(ownStudents.status, 200);
});
