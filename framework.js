// Fixed framework content: tiers, domains, competencies, rubric, checklist, touchpoints.
// Shared by the server (validation, rules) and sent to the browser via /api/config.

const tiers = {
  1: {
    title: 'Tier 1: Diagnostic & audit',
    badge: 'Low access · early semester',
    access: 'Observational access and the past 3–6 months of summary records (Tally/Excel exports, masked or indexed).',
    risk: 'Zero live capital exposure. No changes pushed directly to paying customers.',
    deliverable: 'Data-backed diagnostic audit memo plus a prioritised recommendation brief for the business owner.'
  },
  2: {
    title: 'Tier 2: Strategy & prototype',
    badge: 'Moderate access · mid-BBA',
    access: 'Structured access to one workflow, pricing sheet, or customer/vendor contact list.',
    risk: 'Low risk. Tested via mock-ups, shadow runs, or interviews with 10–15 real buyers or staff.',
    deliverable: 'Working prototype (e.g. WhatsApp catalogue, revised SOP, KPI scorecard) plus a validation feedback log.'
  },
  3: {
    title: 'Tier 3: Live pilot & ROI validation',
    badge: 'High access · senior semester',
    access: 'Owner-approved budget cap, live SKU/segment ownership, and weekly team check-ins.',
    risk: 'Ring-fenced commercial pilot over 3–4 weeks with stop-loss criteria set by the owner.',
    deliverable: 'Before-vs-after ROI table (indexed ₹/time/margin impact) plus a next-quarter scale/tweak/kill handover.'
  }
};

const domains = [
  {
    domain: 'Marketing',
    generic: "Write a 2,000-word report analysing Coca-Cola's or Apple's marketing mix from secondary internet articles.",
    custom: "Audit the family business's top 2 products for customer drop-off. Redesign the value proposition and run a 3-week pilot (WhatsApp catalogue, bundle pricing, or referral offer) for one customer segment.",
    valueAdd: 'Inquiry-to-order conversion lift, repeat purchase rate, or lower CAC'
  },
  {
    domain: 'Finance',
    generic: 'Calculate working capital ratios and liquidity metrics from a hypothetical textbook balance sheet.',
    custom: "Map the family business's cash conversion cycle over the last 6 months. Find the single biggest bottleneck in receivables or slow-moving inventory and propose a credit-term or stock-liquidation plan.",
    valueAdd: 'DSO reduction and unlocked working capital (₹ lakhs)'
  },
  {
    domain: 'Operations',
    generic: 'Explain EOQ, Six Sigma, and Lean principles in a classroom presentation.',
    custom: 'Time-study one recurring warehouse, manufacturing, or dispatch workflow. Map delays and waste, and implement one low-cost SOP or vendor-tracking sheet with floor supervisors.',
    valueAdd: 'Turnaround time saved, defect/wastage % reduction'
  },
  {
    domain: 'HR & Governance',
    generic: 'Draft a generic recruitment and onboarding policy for a fictional mid-sized corporation.',
    custom: 'Convert one informal family-business role (or high-turnover position) into a KPI scorecard and 30-day onboarding checklist. Interview 3 non-family employees.',
    valueAdd: 'Role clarity, fewer owner supervision hours, retention'
  },
  {
    domain: 'Business Analytics',
    generic: 'Build a predictive dashboard using a clean, pre-packaged Kaggle dataset.',
    custom: "Clean 6 months of messy billing/sales data (Tally/Excel) into a one-page owner's decision dashboard showing the top 20% of SKUs or clients driving 80% of margin.",
    valueAdd: 'Hours saved in monthly review, margin leakage visibility'
  }
];

const competencies = [
  { id: 'academic', label: 'Academic mastery', short: 'Academic', desc: 'Translating theory into structured diagnostic frameworks', parentRates: false },
  { id: 'data', label: 'Data & analytical rigour', short: 'Data', desc: 'Extracting, cleaning and interpreting real Tally/sales data', parentRates: true },
  { id: 'commercial', label: 'Commercial acumen', short: 'Commercial', desc: 'Understanding unit economics, margins and cash impact', parentRates: true },
  { id: 'comm', label: 'Stakeholder communication', short: 'Communication', desc: 'Pitching clearly to elders, owners and non-family staff', parentRates: true },
  { id: 'exec', label: 'Execution & ownership', short: 'Execution', desc: 'Following through on a live pilot without hand-holding', parentRates: true }
];

const rubric = [
  { id: 'r1', title: 'Conceptual mastery & critical adaptation', owner: 'faculty', max: 30, desc: 'Applies frameworks accurately and critiques where textbook theory diverges from MSME reality.' },
  { id: 'r2', title: 'Evidence & methodological rigour', owner: 'faculty', max: 25, desc: 'Claims backed by verifiable primary data (bills, logs, interviews), with no generic fluff.' },
  { id: 'r3', title: 'Practical feasibility & alignment', owner: 'faculty', max: 15, desc: 'Respects real cash, staffing and relationship constraints without disrupting daily operations.' },
  { id: 'r4', title: 'Business value creation / insight', owner: 'faculty', max: 15, desc: 'Delivered measurable lift, or uncovered a validated blind spot that saves future capital.' },
  { id: 'r5', title: 'Portfolio quality & reflective maturity', owner: 'faculty', max: 15, desc: 'Honest, evidence-linked competence sheet and a crisp executive handover briefing.' }
];

const outcomeValidation = [
  { id: 'validated', label: 'Validated', desc: 'The student clearly demonstrated this learning outcome in the business.' },
  { id: 'partial', label: 'Partially validated', desc: 'Useful progress shown, though some practical gaps remain.' },
  { id: 'needs_work', label: 'Needs work', desc: 'The learning outcome has not yet been demonstrated in practice.' }
];

const bands = [
  { min: 85, label: 'Distinction / venture-ready', tone: 'good' },
  { min: 70, label: 'Proficient consultant', tone: 'ok' },
  { min: 50, label: 'Developing / theoretical', tone: 'warn' },
  { min: 0, label: 'Needs work / resubmit', tone: 'bad' }
];

const checklist = [
  {
    group: 'Live assignment dossier',
    meta: 'Week 12 · max 1,500 words + annexures',
    items: [
      { id: 'c1', text: 'The business reality: baseline metric and problem snapshot' },
      { id: 'c2', text: 'The theoretical bridge: 2–3 frameworks plus context critique' },
      { id: 'c3', text: 'The intervention / pilot: proof from Tally, WhatsApp, photos' },
      { id: 'c4', text: 'Before-vs-after impact: indexed numbers or failure analysis' },
      { id: 'c5', text: 'Next-quarter handover note: scale / tweak / kill brief' }
    ]
  },
  {
    group: 'Competence profile sheet',
    meta: 'Week 14 · living skill ledger',
    items: [
      { id: 'c6', text: 'Baseline self-ratings logged in Week 1' },
      { id: 'c7', text: 'Artefact links attached to all 5 competency clusters' },
      { id: 'c8', text: 'Faculty and owner Week 14 scores verified' },
      { id: 'c9', text: '150-word reflection on textbook gaps' }
    ]
  },
  {
    group: 'End-semester portfolio',
    meta: 'Cumulative 6-semester BBA capstone',
    items: [
      { id: 'c10', text: 'Business context card: 1-slide overview + confidentiality tag' },
      { id: 'c11', text: 'Evidence vault: dashboards, creatives, SOP templates' },
      { id: 'c12', text: '120-second video pitch: what I fixed and what broke' },
      { id: 'c13', text: 'Owner endorsement note (signed testimonial)' },
      { id: 'c14', text: 'Competence progression chart (semester trajectory)' }
    ]
  }
];

// Mandatory touchpoints from the charter. role = who must complete it.
const milestones = [
  { key: 's_pitch', week: 2, role: 'student', title: 'Problem pitch & tier selection', desc: 'Submit the project title, problem statement, domain and tier.' },
  { key: 'f_scope', week: 2, role: 'faculty', title: 'Scope & hypothesis approval', desc: 'Approve the pitch or send it back with changes.' },
  { key: 'o_access', week: 2, role: 'owner', title: 'Data access & budget sign-off', desc: 'Confirm what data the student may use and any pilot budget.' },
  { key: 's_mid', week: 7, role: 'student', title: 'Mid-point evidence check-in', desc: 'Share the evidence collected so far.' },
  { key: 'f_audit', week: 7, role: 'faculty', title: 'Framework & data audit', desc: 'Check the frameworks used and the quality of the data.' },
  { key: 'o_pilot', week: 10, role: 'owner', title: 'Live pilot observation', desc: 'Observe the pilot running in the business and note what you saw.' },
  { key: 's_defence', week: 14, role: 'student', title: 'Portfolio defence & reflection', desc: 'Present the portfolio and the reflection.' },
  { key: 'f_grade', week: 14, role: 'faculty', title: 'Final grading (100 marks)', desc: 'Score all five rubric criteria and lock the grade (informed by owner validation).' },
  { key: 'o_verify', week: 14, role: 'owner', title: 'Learning outcome validation', desc: 'Validate student learning outcomes as advisory input (faculty awards all 100 marks).' }
];

const TOTAL_WEEKS = 14;

const handoverDecisions = [
  { id: 'scale', label: 'Scale / Grow it', desc: 'Roll it out more widely in the business.' },
  { id: 'tweak', label: 'Tweak / Change it', desc: 'Keep testing with specific adjustments.' },
  { id: 'kill', label: 'Stop / Kill it', desc: 'Park it and document what was learned.' }
];

module.exports = { tiers, domains, competencies, rubric, outcomeValidation, bands, checklist, milestones, TOTAL_WEEKS, handoverDecisions };
