# Requirements Gathering Document (RGD)
**Project:** Tri-Stakeholder Family Business Adaptive Assignment Portal  
**Institution:** JAIN (Deemed-to-be University) — BBA Programme  
**Prepared for:** Stakeholder Alignment Meeting (Before Final Tech Sync)  
**Date:** 31 December 2026  
**Status:** Draft for Stakeholder Sign-off

---

## 1. Purpose & Background
Replace generic textbook BBA assignments with a **14-week live business project** where students solve a real operational, marketing, finance, HR, or analytics problem inside a family business (or an alternate case-study track for non-opting students).

This document captures **what stakeholders must confirm, who does what, and what remains open** before locking final production technology and launching to a real cohort.

---

## 2. Stakeholders & Involvement Matrix

| Stakeholder | Core Involvement | What They Provide / Decide | Data Visibility |
|---|---|---|---|
| **Student** | Opts into track, selects unique problem(s), executes 14-week project, uploads evidence & reflection | Proposal, baseline ratings, primary data proof, dossier, video pitch, reflection, handover brief, appeal (if needed) | Own project(s) only; marks & Week 14 ratings **hidden until release** |
| **Faculty Mentor** | Approves scope, audits frameworks & data, grades **100/100 marks**, manages extensions & appeals | Scope approval/change requests, mid-point audit, rubric marks (all 5 criteria), Week 14 ratings, lock/release grade | Assigned students only; sees full marks, owner validation & alignment alerts |
| **Business Owner (Parent / Family)** | Optional collaborator on Family Business track; signs NDA/consent, observes pilot, **validates learning outcomes** | Digital data-sharing consent, budget/access limits, pilot observation, **advisory outcome validation** (`Validated` / `Partially validated` / `Needs work`), signed endorsement | Linked student project only; **cannot award marks**; cannot see faculty marks until release |
| **Admin / HOD** | Oversees programme, cohorts, users, roster onboarding, grading calibration & audit trail | Cohort calendar dates, user accounts, mentor-student-owner pairings, CSV bulk import, audit review, policy overrides | Institution-wide overview, analytics, calibration & audit log |

---

## 3. Confirmed Policy Decisions (From Stakeholder Discussion — 30 Dec 2026)

| # | Question Raised (Jinto / Shradha Mam) | Confirmed Policy | Status in App |
|---|---|---|---|
| **1** | *Should parents / business owners give marks to students?* | **No.** Owners **only validate learning outcomes** (advisory input). **Faculty awards all 100/100 marks.** | **Implemented** (`POST /api/students/:id/validate-outcomes`; owner rubric scoring blocked with `403`). |
| **2** | *What if families are not open to sharing business problems?* | **No compulsion.** The Family Business track is strictly **opt-in**. Non-opting students use a **Standard / alternate track**. | **Implemented** (`track`: `family_business` \| `standard`; nullable `owner_id`; owner touchpoints skipped automatically on `standard`). |
| **3** | *Can one student work on multiple problems?* | **Yes.** One student can work on multiple problems, provided **each student–problem statement is unique**. | **Implemented** (removed `UNIQUE(user_id)`; normalized uniqueness check per student + cross-cohort duplicate warning banner). |

---

## 4. Functional Requirements

### 4.1 Authentication & Onboarding
- **FR-01:** Email & password login (`scrypt` hashed) for students, faculty, and admins.
- **FR-02:** One-time, 30-minute expiring **magic login links** for family business owners (no password friction).
- **FR-03:** Forced password reset on first login for temporary admin-issued passwords (server-enforced).
- **FR-04:** Self-service password change that revokes all other active sessions.
- **FR-05:** Demo quick-pick login **disabled by default** (`DEMO_MODE=false` in production).

### 4.2 Track Selection & Problem Setup
- **FR-06:** Students can hold **multiple problem projects** with a project switcher in the portal.
- **FR-07:** Each student–problem title must be unique per student (duplicate rejected with `409`). Cross-cohort duplicate titles trigger a warning flag for faculty review.
- **FR-08:** Three risk/access tiers:
  - **Tier 1:** Diagnostic & audit (zero live capital risk).
  - **Tier 2:** Strategy & prototype (mock-ups, shadow runs, interviews).
  - **Tier 3:** Live pilot & ROI validation (budget cap + stop-loss rule).
- **FR-09:** Full **proposal revision history** logged on every save prior to faculty approval.

### 4.3 Evidence, Consent, Grading & Appeals
- **FR-10:** **Digital Data Consent / NDA** signed by owner on the Family Business track (timestamp, masking terms, note).
- **FR-11:** **9 sequenced touchpoints** across 14 weeks (owner touchpoints automatically skipped on Standard track).
- **FR-12:** **14-item portfolio checklist** + multi-role file uploads (student evidence, owner signed endorsement, faculty annotated feedback).
- **FR-13:** **Dossier editor** with 150-word reflection counter, validated video pitch URL (YouTube/Loom/Vimeo embed), context card link, and `scale` / `tweak` / `kill` handover decision.
- **FR-14:** **100-mark faculty rubric** (`r1` 30 + `r2` 25 + `r3` 15 + `r4` 15 + `r5` 15).
- **FR-15:** **Owner Learning Outcome Validation** (`validated` / `partial` / `needs_work` + note) with automatic **alignment alert** when owner validation sharply conflicts with faculty marks.
- **FR-16:** Grade workflow: `Open` → `Locked` → `Released` (hidden until release) + post-release **grade appeals** workflow.
- **FR-17:** Per-student **deadline extensions** granted by faculty/admin with logged reason.

### 4.4 Admin, Reporting & Notifications
- **FR-18:** Admin/HOD Console: cohort calendar CRUD, user management & invite links, pairings, **bulk CSV roster import**, and CSV audit export.
- **FR-19:** Institution analytics: touchpoint funnel, grade band distribution, domain mix, overdue counts, and **faculty calibration table**.
- **FR-20:** Persisted in-app notification inbox + optional email dispatch (Resend) + `.ics` calendar export + print-ready Project Report + GDPR-style JSON export.

---

## 5. Non-Functional Requirements

| Category | Requirement | Current Baseline |
|---|---|---|
| **Security** | Role isolation, no direct DB exposure, password hashing, CSRF, HSTS, CSP, magic-byte upload checks, CSV formula neutralization, account lockout | Implemented & tested (9/9 suite) |
| **Privacy** | Mask customer PII & exact ₹ profit figures; role-scoped visibility of marks, ratings, and activity logs | Implemented; policy sign-off needed (§7) |
| **Usability** | Single consistent **Option 2 (Portal)** UI, mobile-responsive, accessible, draft autosave, PWA offline shell | Implemented |
| **Performance** | Handle full BBA cohort concurrency on serverless hosting | Ready for pilot; external object storage recommended for large files |
| **Auditability** | Every key change logged with actor, timestamp, audience & student reference | Implemented (`activity` + CSV export) |

---

## 6. Full Requirements Checklist (6 Areas to Gather)

Use this checklist alongside Section 7 so nothing is missed before full batch rollout:

1. **Academic Rules (CAO / HOD)**
   - Exact weightage of the 100-mark rubric (`r1`–`r5`), pass marks, and multi-problem scoring rule (average, best score, separate credits, or max cap).
   - Whether the Standard track shares the same rubric & 14-week timeline or uses a modified one.
   - Duplicate problem uniqueness scope (per student, per business/siblings, or whole cohort).
   - Fixed cohort dates, Week 1–14 milestones, late submission penalty, and who can grant extensions.
   - Appeal window (e.g. 7 days), reviewer (mentor vs HOD), and re-evaluation rules.
2. **Business Owner / Family Rules (CAO / Legal)**
   - Mandatory vs advisory owner input when an owner is unresponsive.
   - Allowed businesses (immediate family only vs relatives / local MSMEs).
   - Data privacy & NDA wording (banning/masking exact ₹ revenue/profit and customer PII).
   - Language & accessibility needs (English only vs regional-language guidance / WhatsApp-friendly reminders).
3. **Users, Scale & Onboarding (Admin / Faculty)**
   - Expected volume of students, mentors, owners, and cohorts per semester (drives free vs paid quotas).
   - Max students per faculty mentor and reassignment process.
   - Sample university Excel/CSV roster columns (register no., email, section, mentor) for bulk import.
4. **Technology & Integration (IT Team)**
   - Login method (university SSO vs email/password + magic links).
   - Official sender domain/mailbox (to avoid spam and exceed free Gmail's 100/day limit).
   - File & video limits (4 MB + YouTube/Drive links vs paid Blob/S3 storage).
   - Database & hosting choice (Turso/SQLite vs MongoDB Atlas option) and account/billing ownership.
   - Required CSV/Excel format for university ERP / exam portal marks import.
5. **Security, Compliance & Data Retention (IT / Legal)**
   - Data retention & deletion window after graduation.
   - Backup frequency and access rules for raw exports & audit logs.
   - Official university subdomain (e.g. `familybiz.jainuniversity.ac.in`) and SSL approval.
6. **Reporting & Operations (HOD / Support)**
   - Required formats for HOD dashboards, NAAC/NBA accreditation evidence exports, and student reports/certificates.
   - Support owner for locked accounts, failed emails, and parent assistance during the pilot.
   - Pilot batch, start date, and success criteria for full rollout.

---

## 7. Open Questions for Tomorrow's Stakeholder Sign-Off

*Please record decisions directly during the meeting before syncing final technology setup:*

| # | Decision Item | Options to Choose | Agreed Decision | Owner / Approver |
|---|---|---|---|---|
| **Q1** | **Multi-problem grading rule** | `[ ]` Average across problems &nbsp; `[ ]` Best score &nbsp; `[ ]` Separate course credits &nbsp; `[ ]` Max cap: ___ problems | _______________ | Shradha Mam / HOD |
| **Q2** | **Uniqueness scope** | `[ ]` Per student only &nbsp; `[ ]` Per business (siblings) &nbsp; `[ ]` Entire cohort | _______________ | Shradha Mam / Jinto |
| **Q3** | **Standard (non-family) track rubric** | `[ ]` Same 100-mark rubric & 14-week calendar &nbsp; `[ ]` Modified rubric (specify) | _______________ | Shradha Mam |
| **Q4** | **Unresponsive business owner** | `[ ]` Advisory (faculty can lock & release without owner) &nbsp; `[ ]` Blocking (admin override required) | _______________ | HOD / Faculty |
| **Q5** | **External MSMEs & confidential ₹ data** | `[ ]` Relative / local MSME allowed &nbsp; `[ ]` Exact ₹ revenue/profit strictly banned in uploads | _______________ | HOD / Legal |
| **Q6** | **Authentication & email provider** | `[ ]` University SSO (Google/Microsoft) &nbsp; `[ ]` Email/password + Resend magic links | _______________ | IT / Admin |
| **Q7** | **File size & video hosting** | `[ ]` Unlisted YouTube/Drive links (current, 4 MB uploads) &nbsp; `[ ]` Upgrade to Vercel Blob / S3 | _______________ | IT / Budget |
| **Q8** | **Pilot cohort & go-live date** | Target batch: ___________ &nbsp; Start date: ___________ &nbsp; Faculty mentors: ___________ | _______________ | HOD |
