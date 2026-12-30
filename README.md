# Tri-Stakeholder Family Business Project Portal

A full-fledged web portal for the **Tri-Stakeholder Family Business Adaptive Assignment** (JAIN BBA).
Students, faculty mentors, family business owners, and program admins (HOD) collaborate on the same 14-week live business project with strict server-side role enforcement.

Data is stored in SQLite: a local file (`data/tristake.db`) on your computer, or a hosted
[Turso](https://turso.tech) database when deployed on Vercel.

## Quick start (local)

Needs Node.js 22.13+ (Node 24 recommended).

| Command | What it does |
|---|---|
| `npm run dev` | Development mode with auto-restart and live browser reload. |
| `npm start` | Standard server on `http://localhost:3011`. |
| `npm test` | Runs the integration & RBAC test suite against an isolated temp DB. |
| `npm run reset` | Resets sample data back to the initial state. |

### Demo credentials (when `DEMO_MODE=true`)
All sample accounts use password **`demo1234`**:
- **Admin / HOD:** `hod.bba@faculty.example.edu`
- **Faculty mentor:** `kavya.menon@faculty.example.edu`, `arjun.rao@faculty.example.edu`
- **Student:** `ananya.reddy@students.example.edu` (and others)
- **Family owner:** `ramesh.reddy@family.example.com` (and others)

Set `DEMO_MODE=false` and `DISABLE_AUTO_SEED=true` in production (see [`.env.example`](.env.example)).

## Key Capabilities

### Authentication & Security
- **Email + password login** (`scrypt` salted hashes, constant-time compare)
- **One-time magic links** (30-min single-use SHA-256 hashed tokens) for family business owners
- **Self-service password change** + forced reset flag on temporary passwords
- **Server-side session expiry** + automatic pruning of expired sessions & tokens
- **Role-based access control** across `student`, `faculty`, `owner`, and `admin`
- **CSRF defense**, strict security headers (`CSP`, `X-Frame-Options`, `nosniff`, `Referrer-Policy`), rate limiting, and **magic-byte file verification**
- **`DEMO_MODE=false`** disables passwordless demo picker & `/api/demo-users` completely

### Admin / HOD Console (`#/admin/*`)
- **Institution overview & analytics:** Touchpoint funnel, grade band distribution, domain mix, overdue counts, and **faculty calibration** table (mentor % vs owner %)
- **Cohorts & calendar:** Create/archive cohorts with real start/end dates (semester week calculated automatically)
- **Users & invites:** Create accounts, issue temp passwords, disable/enable users, generate one-time login links
- **Pairings & bulk CSV import:** Pair student + faculty + owner individually or import an entire roster from CSV
- **Audit log:** View and export the latest 500 actions as CSV

### Student, Faculty & Owner Portal (Option 2 Layout)
- **Owner data consent / NDA:** Digital sign-off recording timestamp, owner name, and masking terms
- **Proposal versioning:** Every proposal edit is logged with revision history
- **Dossier & reflection:** 150-word reflection editor with live word counter, validated video pitch URL (YouTube/Loom/Vimeo embed), business context card link, and scale/tweak/kill handover decision
- **Deadline extensions:** Faculty/admin can extend any touchpoint week with a logged reason
- **Multi-role uploads:** Student evidence, **owner signed endorsement notes**, and **faculty annotated feedback files**
- **Grade review & appeals:** Students can request a grade review after release; faculty/admin can respond & resolve
- **Notifications inbox:** Persisted in-app notifications (with mark-all-read) + optional **Resend** email delivery when `RESEND_API_KEY` & `EMAIL_FROM` are set
- **Draft autosave**, **print-ready Project Report** (`#/s/:id/report`), **GDPR-style JSON export**, **CSV cohort export**, and **PWA service worker** for flaky campus Wi-Fi
- **Health check:** `GET /api/health`

## Deploy on Vercel

1. Import the repository in Vercel (*Other* framework; `vercel.json` handles routing).
2. Connect a **Turso** database (*Storage → Turso*), adding `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN`.
3. Configure production environment variables from [`.env.example`](.env.example):
   - `DEMO_MODE=false`
   - `DISABLE_AUTO_SEED=true` (after initial admin setup)
   - `RESEND_API_KEY`, `EMAIL_FROM`, `APP_URL` (for real email notifications and magic links)
4. Deploy. Versioned schema migrations run automatically on startup.

## Files

- `server.js`: HTTP server, security headers, API routes, RBAC, analytics, CSV import/export
- `auth.js`: `scrypt` password hashing, magic-link hashing, rate limiter, magic-byte checks, URL/video validation
- `notify.js`: Persisted notification inbox + optional Resend email sender
- `db.js`: Versioned schema migrations (`schema_migrations`), sample seed, local SQLite & Turso adapters
- `framework.js`: Tiers, domains, competencies, rubric, checklist, touchpoints, handover decisions
- `public/`: Option 2 Portal frontend (`index.html`, `app.css`, `app.js`, `features.css`, `features.js`, `manifest.json`, `sw.js`)
- `tests/api.test.js`: Integration & RBAC test suite
- `.github/workflows/ci.yml`: Automated syntax checks and tests on Node 24
