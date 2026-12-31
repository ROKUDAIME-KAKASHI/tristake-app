# Process Flow Document
**Project:** Tri-Stakeholder Family Business Adaptive Assignment Portal  
**Institution:** JAIN (Deemed-to-be University) — BBA Programme  
**Date:** 31 December 2026  

---

## 1. End-to-End Programme Lifecycle

```mermaid
flowchart TD
    A["Admin / HOD: Create Cohort, Dates & Import Roster (CSV)"] --> B["Student: Sign In & Choose Track"]
    B -->|"Opt-in: Family Business"| C["Family Business Track (Owner Paired)"]
    B -->|"Opt-out: No Compulsion"| D["Standard / Alternate Track (No Owner Required)"]

    C --> E["Week 1-2: Baseline Self-Ratings & Unique Problem Proposal"]
    D --> E

    E --> F{"Unique per Student?\n(Normalized Title Check)"}
    F -->|"Duplicate"| E
    F -->|"Unique"| G["Submit Pitch (s_pitch)"]

    G --> H{"Faculty: Scope & Uniqueness Review\n(f_scope)"}
    H -->|"Request Changes\n(Logged as To-do)"| E
    H -->|"Approved"| I{"Track Check"}

    I -->|"Family Business"| J["Owner: Digital NDA Consent & Data/Budget Sign-off\n(o_access)"]
    I -->|"Standard"| K["Skip Owner Touchpoints\n(Auto-marked N/A)"]
    J --> L["Week 7: Mid-Point Evidence Check-in (s_mid)"]
    K --> L

    L --> M["Faculty: Framework & Data Audit (f_audit)"]
    M --> N{"Family Business?"}
    N -->|"Yes"| O["Week 10: Owner Pilot Observation (o_pilot)"]
    N -->|"No"| P["Week 12-14: Dossier, Reflection, Video Pitch & Defence\n(s_defence)"]
    O --> P

    P --> Q{"Family Business?"}
    Q -->|"Yes"| R["Owner: Learning Outcome Validation\n(Advisory Only - o_verify)"]
    Q -->|"No"| S["Faculty: Score All 5 Criteria (100 Marks)"]
    R --> S

    S --> T{"Alignment Alert?\n(Owner vs Faculty)"}
    T -->|"Yes"| U["Faculty Reviews Evidence & Notes"]
    T -->|"No"| V["Faculty Locks Grade (f_grade)"]
    U --> V

    V --> W["Faculty Releases Grade & Week 14 Ratings"]
    W --> X["Student Views Marks / Downloads Report"]
    X -->|"Optional Dispute"| Y["Student Submits Appeal -> Faculty Resolves"]
```

---

## 2. Stakeholder Swimlane Sequence (Key Interactions)

```mermaid
sequenceDiagram
    actor Admin as Admin / HOD
    actor Stu as Student
    actor Fac as Faculty Mentor
    actor Own as Business Owner (Optional)
    participant Sys as Portal & Database

    Admin->>Sys: Create cohort dates + import roster / issue invites
    Sys-->>Own: Send 30-min single-use magic login link (optional track)
    Stu->>Sys: Log Week 1 baseline + unique problem pitch (s_pitch)
    Sys->>Sys: Validate uniqueness + check peer duplicates
    Sys-->>Fac: Notify pitch submitted (+ duplicate alert if any)
    Fac->>Sys: Approve scope (f_scope) OR send back with feedback to-dos
    opt Family Business Track (Opt-In)
        Own->>Sys: Sign digital NDA/consent + confirm data & budget (o_access)
    end
    Stu->>Sys: Upload primary evidence + Week 7 check-in (s_mid)
    Fac->>Sys: Audit frameworks/data (f_audit) + optional feedback PDF
    opt Family Business Track (Opt-In)
        Own->>Sys: Record live pilot observation (o_pilot) + signed endorsement
    end
    Stu->>Sys: Save 150-word reflection, video URL, handover brief + defend (s_defence)
    opt Family Business Track (Opt-In)
        Own->>Sys: Validate learning outcomes (Validated / Partial / Needs work)
    end
    Fac->>Sys: Score 100/100 rubric + Week 14 ratings + alignment review
    Fac->>Sys: Lock grade -> Release grade
    Sys-->>Stu: Notify grade released (marks & ratings now visible)
    Sys-->>Own: Notify completion (family track)
    opt Post-Release Review
        Stu->>Sys: Submit grade appeal
        Fac->>Sys: Review & resolve appeal with written response
    end
```

---

## 3. 14-Week Touchpoint & Responsibility Timeline

| Week | Key | Stakeholder | Touchpoint | Required Gate / Rule | Standard Track |
|---|---|---|---|---|---|
| **1–2** | `s_pitch` | Student | Problem pitch & tier selection | Title, problem, domain, tier filled; **unique per student** | Required |
| **2** | `f_scope` | Faculty | Scope & hypothesis approval | Approve or return with mandatory feedback note (creates student to-do) | Required |
| **2** | `o_access` | Business Owner | Data access & budget sign-off | Digital NDA/consent + access scope note | **Skipped (N/A)** |
| **7** | `s_mid` | Student | Mid-point evidence check-in | Scope approved first; evidence attached | Required |
| **7** | `f_audit` | Faculty | Framework & data audit | Check theory-to-MSME adaptation & data quality | Required |
| **10** | `o_pilot` | Business Owner | Live pilot observation | Scope & data access done first | **Skipped (N/A)** |
| **14** | `s_defence` | Student | Portfolio defence & reflection | 14-item checklist, reflection, video link, handover decision | Required |
| **14** | `o_verify` | Business Owner | Learning outcome validation | **Advisory only** (`validated`/`partial`/`needs_work` + note; **0 marks**) | **Skipped (N/A)** |
| **14** | `f_grade` | Faculty | Final grading (**100 marks**) | All 5 criteria scored → `Lock` → `Release` | Required |

---

## 4. Exception & Governance Flows

1. **Changes Requested on Pitch:** Faculty enters mandatory feedback → `s_pitch` reopens → feedback auto-added to student's To-do list → student edits (saved in `proposal_versions` history) → resubmits.
2. **Multiple Problems per Student:** Student uses **+ New problem** modal → selects `family_business` or `standard` track → system enforces unique normalized title per student → warns faculty if another student shares the exact title.
3. **Deadline Extensions:** Faculty or Admin extends any touchpoint week (`due_overrides`) with a logged reason → student receives updated due week & notification.
4. **Alignment Flag (Outcome Validation vs Grade):**
   - Owner says `needs_work` while Faculty grade ≥ 80/100 → yellow alert before locking.
   - Owner says `validated` while Faculty grade < 50/100 → yellow alert before locking.
5. **Post-Release Grade Appeals:** After grade release, student submits a written review request → Faculty/Admin responds with `reviewed` / `resolved` status and rationale (audit-logged).
6. **Account Lifecycle & Forced Password Reset:** Admin creates accounts with unique temp passwords → API blocks all business routes (`403`) until user sets a permanent password → changing password revokes all prior sessions.
7. **Unresponsive Owner:** Because owner validation is advisory, faculty can still complete grading, lock, and release *(subject to stakeholder sign-off Q4 in RGD)*.
