# Tri-Stakeholder assignment: role-based prototype

A working prototype of the Tri-Stakeholder Family Business Adaptive Assignment.
Students, faculty and business owners sign in and each see their own view of the same project.
Data is stored in SQLite: a local file (`data/tristake.db`) on your computer, or a hosted
[Turso](https://turso.tech) database when deployed on Vercel. Uploaded files are stored in the database too.

## Run it on your computer

Needs Node.js 22.13 or newer. Running locally needs nothing else installed (`npm install` is only
needed to talk to a Turso database from your computer).

In a terminal, inside this folder:

| Command | What it does |
|---|---|
| `npm run dev` | Development mode. Restarts the server when server files change, and reloads the browser when anything in `public/` changes. |
| `npm start` | Normal mode, for a demo. |
| `npm run reset` | Starts with the original sample data again (wipes demo changes). |

Then open http://localhost:3011. Stop the server with Ctrl+C. Port 3011 must be free; to use
another port: `$env:PORT=3001; npm run dev` (PowerShell).

On Windows you can also double-click `start.bat`.

To undo every change made during a demo and return to the original sample data, double-click
`reset-sample-data.bat` (or run `npm run reset`).

To let other people on the same Wi-Fi open it, start with `HOST=0.0.0.0` set
(PowerShell: `$env:HOST="0.0.0.0"; npm start`) and share `http://<your-computer's-IP>:3011`.

## Deploy on Vercel

Vercel does not keep files between requests, so the deployed app keeps all its data in a free
Turso database.

1. **Import the repository.** In Vercel: *Add New → Project*, pick this GitHub repository.
   Leave the framework as *Other* and the build settings empty (`vercel.json` sets them). Don't deploy yet,
   or let the first deploy fail: it has no database.
2. **Add a database.** In the Vercel project: *Storage → Create Database → Turso* (Marketplace), and
   connect it to the project. Pick a region close to your users (for India: Mumbai), and set the
   project's *Functions* region to the same place (*Settings → Functions*). This adds two environment
   variables: `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN`.
   - Without the Marketplace: create a database at turso.tech, then add those two variables yourself in
     *Settings → Environment Variables* (the URL starts with `libsql://`; the token comes from
     *Create token* in Turso).
3. **Deploy** (or *Redeploy*). On the first request the app creates its tables and loads the sample data.

To wipe a deployed database back to the sample data, from this folder on your computer (PowerShell):

```powershell
npm install
$env:TURSO_DATABASE_URL="libsql://..."; $env:TURSO_AUTH_TOKEN="..."; npm run reset
```

Press Ctrl+C once it says it is running. Uploads are capped at 4 MB per file, because Vercel
accepts request bodies up to 4.5 MB.

## Who sees what

| | Student | Faculty mentor | Business owner (parent/family) |
|---|---|---|---|
| Which students | Own project only | Only students assigned to them | Only their family member's project |
| Proposal (Week 2) | Writes and submits it | Approves, or sends back with changes | Reads it |
| Touchpoints | Pitch, mid-point check-in, defence | Scope approval, framework audit, final grading | Data & budget sign-off, pilot observation, value verification |
| Competence ratings | Gives Week 1 baseline; sees faculty and owner ratings only after release | Gives Week 14 rating; sees all | Gives Week 14 rating (4 of 5 skills); faculty ratings hidden until release |
| Activity feed | No entries about marks or ratings | Everything | Own marks and ratings only, never faculty's |
| Rubric marks | Sees them only after release | Scores 3 criteria (70), sees all 5 | Scores 2 criteria (30); faculty marks hidden until release |
| Final grade | Sees after release | Locks, unlocks, releases | Sees total after release |
| Portfolio checklist | Ticks items, uploads files, adds links/notes | Reads, opens and downloads files | Reads, opens and downloads files |
| Touchpoint files | Attaches files to pitch, mid-point and defence | Opens and downloads | Opens and downloads |
| Discussion | Yes | Yes | Yes |

The server enforces these rules: a person cannot read or change anything outside their role,
even by calling the API directly.

Faculty also get a flag when the owner's marks are much higher or lower than the faculty marks
(more than 20 percentage points apart), so they can review before locking.

## Prototype limits

- Sign-in: choose Student, Faculty mentor or Family member, find your name, sign in. No passwords.
  Every design has the same account menu (your name, top right or bottom of the sidebar) with
  Switch account and Sign out (asks first). A real system would use university
  sign-in for students and faculty, and an emailed link for business owners.
- All people and businesses are fictional sample data.
- The faculty view has a week selector so you can show how deadlines and overdue items change.
  In a real system the week would follow the calendar.
- Uploads: PDF, Word, Excel, PowerPoint, CSV, text and images, up to 4 MB each, stored in the database.
  Uploading a file to a portfolio item ticks it. Only the student who uploaded a file can remove it.
- No email reminders or admin/HOD reports yet. Faculty can export the cohort as CSV (opens in Excel).

## Design switch (every role)

A floating **Design 1 2 3 4 C** switch (bottom centre) changes the screens for students, faculty and
family members (business owners). The choice is remembered in the browser. Each design is a different
way of working, all in JAIN (Deemed-to-be University) colours, on the same data, uploads and rules.

| | Design | Student | Faculty and family member |
|---|---|---|---|
| 1 | Journey | The four steps as a roadmap, with "You are here" open. | "Needs you now" list and student cards; on a student, your own jobs as a path. |
| 2 | Portal | Sidebar, summary cards, "Do this next", a 14-week timeline. | Dashboard with counts, a students table and a sidebar of students; on a student, "Do this now". |
| 3 | Task board | To do / Waiting for others / Done cards that open a side panel. | Needs you / Student is working / Finished; on a student, every touchpoint as a card. |
| 4 | Guide chat | A guide that asks one thing at a time. | The guide lists what is waiting and opens each job, the marks or a message. |
| C | Classic | The original full interface. | The original cohort register and dossier. |

Faculty and family members do all their work in every design: approve or send back the project,
review evidence, record the trial, score with sliders, rate skills 1–5, and (faculty) lock and release
the grade. Marks stay hidden from those who may not see them, exactly as in Classic.

The app opens with a JAIN-branded loading screen, and switching designs shows a short loader.
The logos in `public/brand/` are JAIN's own, taken from jainuniversity.ac.in.

## Handy features

- **Ctrl+K** (or `/`) opens quick search: jump to any student, section or action.
- The bell shows everything waiting on you; KPI tiles on the cohort page filter the register.
- Column headers in the register sort; **Report** on a project prints or saves a PDF.

## Files

- `server.js`: web server and API, with all role checks
- `api/index.js` and `vercel.json`: how Vercel runs the API and serves `public/`
- `db.js`: database tables, sample data, and the local SQLite / Turso connection
- `framework.js`: tiers, domains, competencies, rubric, checklist and touchpoints
- `public/`: the web pages (`index.html`, `app.css`, `app.js`)
