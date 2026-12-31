# Software Architecture Plan (SAP)
**Project:** Tri-Stakeholder Family Business Adaptive Assignment Portal  
**Repository:** `https://github.com/ROKUDAIME-KAKASHI/tristake-app`  
**Date:** 31 December 2026  
**Baseline:** Schema v4 · Option 2 (Portal) UI · Security Hardened (PR #1–#4)

---

## 1. Architecture Goals
- **Stakeholder-first sync:** Architecture cleanly separates role rules, grading policy, and track configuration so policy tweaks (from tomorrow's meeting) do not require re-architecting.
- **Zero heavy build step & low operating cost:** Pure Node.js 24 backend + vanilla JS/CSS frontend deployed on **Vercel** with **Turso (libSQL / SQLite)** — minimal dependencies (`@libsql/client` only).
- **Privacy & security by default:** Server-enforced RBAC, salted password hashing, single-use hashed magic links, strict security headers, and versioned database migrations.

---

## 2. System Context Diagram

```mermaid
flowchart LR
    subgraph Clients["Users (Desktop & Mobile Browser / PWA)"]
        S["Student"]
        F["Faculty Mentor"]
        O["Business Owner (Family)"]
        A["Admin / HOD"]
    end

    subgraph Vercel["Vercel Platform"]
        Static["Static Front End\n(public/: HTML, CSS, JS, SW)"]
        API["Node.js 24 Serverless API\n(api/index.js -> server.js)"]
    end

    subgraph Modules["Backend Modules"]
        Auth["auth.js\n(scrypt, tokens, rate limit, magic bytes)"]
        Notify["notify.js\n(in-app inbox + Resend adapter)"]
        DBLayer["db.js\n(schema_migrations v1-v4, local/Turso)"]
        FW["framework.js\n(rubric, tiers, milestones, validation)"]
    end

    subgraph Data["External & Persistence Services"]
        Turso[("Turso libSQL Database\n(Local SQLite in dev)")]
        Resend["Resend Email API\n(optional env config)"]
    end

    S & F & O & A --> Static
    S & F & O & A -->|"HTTPS / HttpOnly Cookie"| API
    API --> Auth & Notify & DBLayer & FW
    DBLayer --> Turso
    Notify -.->|"if RESEND_API_KEY set"| Resend
```

---

## 3. Technology Stack

| Layer | Choice | Rationale |
|---|---|---|
| **Runtime** | Node.js 24 (zero framework) | Fast cold starts, built-in `node:http`, `node:sqlite`, `node:crypto`, `node:test`. |
| **Database** | Local SQLite (`node:sqlite`) / **Turso (`@libsql/client`)** | Identical SQL dialect locally and on Vercel serverless; versioned migrations (`v1`–`v4`). |
| **Frontend** | Vanilla JS + CSS (**Option 2: Portal**), PWA Service Worker | Fast on low-end mobile devices, zero bundler complexity, draft autosave & offline shell. |
| **Hosting** | Vercel (`@vercel/node` + `@vercel/static`) | Easy preview PRs, regional Mumbai deployment close to India users. |
| **Email** | Resend REST API (optional) | Clean one-time magic links for business owners and notification emails. |
| **CI / QA** | GitHub Actions + `node --test` | Automated syntax checks and 9 integration/RBAC/security tests on every push/PR. |

---

## 4. Data Model (Schema v4 — Key Tables)

```mermaid
erDiagram
    users ||--o{ sessions : has
    users ||--o{ magic_links : receives
    users ||--o{ notifications : receives
    cohorts ||--o{ students : groups
    users ||--o{ students : "owns_project (1:N)"
    users ||--o{ students : "mentors (faculty_id)"
    users ||--o{ students : "validates (owner_id, nullable)"
    students ||--o{ proposal_versions : tracks
    students ||--o{ milestone_status : completes
    students ||--o{ rubric_scores : graded_with
    students ||--o{ competence : rated_in
    students ||--o{ checklist_status : tracks
    students ||--o{ files : stores
    students ||--o{ comments : discusses
    students ||--o{ todos : acts_on
    students ||--o{ nudges : reminds
    students ||--o{ grade_appeals : disputes
    students ||--o{ activity : audits
```

**Schema Version History:**
- **v1:** Activity `audience` privacy column + file BLOB column.
- **v2:** `admin` role, `cohorts`, `proposal_versions`, `magic_links`, `notifications`, `grade_appeals`, owner NDA/consent fields, dossier fields, deadline `due_overrides`.
- **v3:** Policy alignment — dropped `UNIQUE(user_id)` (1 student → N problems), nullable `owner_id`, `track` (`family_business` \| `standard`), `problem_fingerprint`, `owner_validation_*` columns.
- **v4:** Security hardening — DB-backed `failed_attempts` & `locked_until` on `users` for distributed login lockout.

---

## 5. Module Breakdown

| File | Responsibility |
|---|---|
| `server.js` | HTTP router, CSRF/Origin/Referer checks, HSTS/CSP headers, safe URL decoding, RBAC enforcement, analytics, CSV import/export, `/api/health`. |
| `auth.js` | `scrypt` hashing (`timingSafeEqual`), SHA-256 token hashing, per-key sliding-window rate limiter, magic-byte file verification, safe URL & video embed parsing. |
| `notify.js` | Persists notifications to DB and optionally dispatches emails via Resend API. |
| `db.js` | Async adapter unifying local `node:sqlite` and hosted Turso libSQL, idempotent migrations (`v1`–`v4`), optional sample seed (`DISABLE_AUTO_SEED`). |
| `framework.js` | Single source of truth for tiers, domains, competencies, 100-mark faculty rubric, outcome validation options, checklist, touchpoints, handover decisions. |
| `public/app.js` | Core Portal UI (Option 2), auth screens, routing, student/faculty/owner dashboards, grading sliders, tour, bell inbox, `Ctrl+K` quick search, safe CSV export. |
| `public/features.js` | Admin/HOD Console, owner consent & outcome validation, dossier/reflection/video editor, multi-problem modal, proposal history, extensions, appeals, draft autosave, printable report. |
| `public/sw.js` | Static shell caching (`tristake-shell-v7`) with network-first API handling. |
| `tests/api.test.js` | End-to-end integration, RBAC isolation, policy, and security regression tests (9/9 passing). |

---

## 6. Security Architecture Summary (Hardened Baseline)

- **Authentication:** `scrypt` salted hashes, DB-backed 15-min account lockout after 8 failed attempts, single-use 30-min magic links (hashed in DB), server-enforced `must_change_password` gate, session revocation & rotation on password change.
- **Authorization:** Every project/file route checks `roleFor(user, student)`; owner marks scoring blocked (`403`); hidden marks/ratings enforced server-side; `DEMO_MODE` defaults to `false`.
- **Transport & Web Defenses:** `HttpOnly; SameSite=Lax; Secure` cookies (HTTPS), HSTS, CSP, `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`, `Sec-Fetch-Site` + `Origin` + `Referer` CSRF checks, safe percent-decoding (`400` on malformed input), Host header locked to `APP_URL` in production.
- **Files & Exports:** Extension allowlist + magic-byte signature verification + 4 MB cap + sandboxed download CSP; CSV formula injection neutralized (`'` prefix) on server and client exports.

---

## 7. Production Deployment & Sync Plan (After Stakeholder Sign-Off)

| Phase | Trigger / Gate | Activities |
|---|---|---|
| **Phase 1: Stakeholder Alignment** | Tomorrow's meeting | Resolve Q1–Q8 in [01-requirements-gathering.md](01-requirements-gathering.md); lock grading, uniqueness & confidentiality rules. |
| **Phase 2: Policy & Infra Config** | Sign-off complete | Configure Vercel env vars (`TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN`, `DEMO_MODE=false`, `DISABLE_AUTO_SEED=true`, `APP_URL`, `RESEND_API_KEY`, `EMAIL_FROM`, `COOKIE_SECURE=true`). |
| **Phase 3: Edge & Storage Upgrade** | Before full cohort | Mirror security headers in `vercel.json`; enable Vercel WAF rate limits; optionally move >4 MB uploads to Vercel Blob / S3; schedule automated Turso backups. |
| **Phase 4: Pilot Rollout** | 1 section (20–30 students) | Import pilot CSV roster via Admin Console, issue owner magic links, verify email delivery & audit exports, gather UX feedback. |
| **Phase 5: Full Cohort Launch** | Pilot validated | Onboard all BBA sections, archive completed terms per academic year. |

---

## 8. Known Technical Limits (To Decide in Phase 3)
1. **Upload size limit (4 MB):** Vercel serverless request body cap (~4.5 MB) and DB BLOB storage; large videos must remain external unlisted links (YouTube/Loom/Vimeo) unless object storage is added.
2. **Distributed IP rate limiting:** Failed-login lockout is DB-backed across instances, while general IP rate limiting is in-memory per instance (recommend Vercel WAF or Upstash Redis in production).
3. **Institutional SSO:** Email/password + owner magic links are live; Google/Microsoft university SSO can be added if IT requests it (RGD Q6).
