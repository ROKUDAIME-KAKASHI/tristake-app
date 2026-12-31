// =====================================================================
// Full-system Portal features:
//   - Admin / HOD Console (analytics, cohorts, users, magic links, CSV import, audit)
//   - Dossier editor (reflection word count, video pitch embed, context link, handover decision)
//   - Proposal revision history, Owner consent/NDA, Deadline extensions, Grade appeals
//   - Owner endorsement & Faculty feedback file uploads
//   - Password change, Data export (JSON), Draft autosave, Printable Project Report
//   - Service Worker registration for mobile resilience
// =====================================================================
(function () {
  'use strict';

  const FS = {
    adminData: null,
    adminUsers: null,
    adminCohorts: null,
    adminAudit: null,
    facultyAnalytics: null,
    importResult: null,
    generatedLink: null,
    generatedCreds: null,
    authMode: 'password' // 'password' | 'magic' | 'demo'
  };
  window.FS = FS;

  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmtDate = (iso) => iso ? new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—';
  const fmtDateTime = (iso) => iso ? new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '—';
  const words = (s) => String(s || '').trim().split(/\s+/).filter(Boolean).length;

  async function req(method, url, body) {
    const res = await fetch(url, {
      method,
      credentials: 'same-origin',
      headers: body !== undefined ? { 'Content-Type': 'application/json' } : {},
      body: body !== undefined ? JSON.stringify(body) : undefined
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data.error || `Request failed (${res.status})`);
      err.status = res.status;
      throw err;
    }
    return data;
  }

  function showToast(msg, kind = 'ok') {
    const box = document.getElementById('toasts');
    if (!box) return;
    const el = document.createElement('div');
    el.className = `toast ${kind}`;
    el.innerHTML = `<span></span><button class="x" aria-label="Dismiss">×</button>`;
    el.querySelector('span').textContent = msg;
    const close = () => { el.classList.add('out'); setTimeout(() => el.remove(), 220); };
    el.querySelector('.x').onclick = close;
    box.appendChild(el);
    setTimeout(close, kind === 'err' ? 5000 : 2800);
  }

  function openModal(title, bodyHtml, onMount) {
    const ov = document.getElementById('overlay');
    if (!ov) return;
    ov.innerHTML = `<div class="scrim"><div class="dialog" role="dialog" aria-modal="true" style="max-width:520px;width:calc(100% - 24px)">
      <div class="dh"><span class="label">Family Business Project</span><h3>${esc(title)}</h3></div>
      <div class="db fs-modal-body">${bodyHtml}</div>
    </div></div>`;
    const close = () => { ov.innerHTML = ''; document.removeEventListener('keydown', onKey); };
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', onKey);
    ov.onclick = (e) => {
      if (e.target.classList.contains('scrim') || e.target.closest('button[data-fs-close="1"]')) close();
    };
    if (onMount) onMount(ov, close);
  }

  // Register Service Worker for offline static shell support (skipped in dev auto-reload).
  window.registerPwa = (isDev) => {
    if (isDev || !('serviceWorker' in navigator)) return;
    if (location.protocol !== 'https:' && location.hostname !== 'localhost' && location.hostname !== '127.0.0.1') return;
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  };

  // ---- Draft autosave (localStorage keyed by user + student + element id) ----
  const DRAFT_IDS = ['pTitle', 'pProblem', 'note-s_pitch', 'note-s_mid', 'note-s_defence', 'fsReflection', 'fsVideoUrl', 'fsContextUrl'];
  function draftKey(el) {
    const uid = window.__meId || 'anon';
    const sid = window.__sid || '0';
    return `draft:${uid}:${sid}:${el.id}`;
  }
  window.applyDrafts = () => {
    for (const id of DRAFT_IDS) {
      const el = document.getElementById(id);
      if (!el || el.readOnly || el.disabled) continue;
      const saved = localStorage.getItem(draftKey(el));
      if (saved && saved !== el.value && saved.trim().length > 0) {
        el.value = saved;
        if (!el.parentElement.querySelector('.fs-draft')) {
          const badge = document.createElement('span');
          badge.className = 'fs-draft';
          badge.textContent = 'Draft restored';
          el.insertAdjacentElement('afterend', badge);
        }
      }
      if (el.id === 'fsReflection') updateWordCounter();
    }
  };
  document.addEventListener('input', (e) => {
    const el = e.target;
    if (DRAFT_IDS.includes(el.id)) {
      localStorage.setItem(draftKey(el), el.value);
      if (el.id === 'fsReflection') updateWordCounter();
    }
  });
  window.clearDrafts = (sid) => {
    const uid = window.__meId || 'anon';
    for (const id of DRAFT_IDS) localStorage.removeItem(`draft:${uid}:${sid}:${id}`);
  };
  function updateWordCounter() {
    const ta = document.getElementById('fsReflection');
    const out = document.getElementById('fsWordCount');
    if (ta && out) out.textContent = `${words(ta.value)} words (target ~150)`;
  }

  // ---- Consent / NDA banner (skipped for standard / non-family track) ----
  window.renderConsentBlock = (d) => {
    if (d.student.track === 'standard' || !d.student.owner) {
      return `<div class="fs-banner"><div><b>Standard / alternate track (opt-out)</b>
        <p>This project does not require private family-business data or owner NDA sign-off. Faculty awards all 100 marks.</p></div>
        <span class="fs-pill navy">Standard track</span></div>`;
    }
    const c = d.student.consent || {};
    if (c.accepted) {
      return `<div class="fs-banner ok"><div><b>Data-sharing & confidentiality consent signed</b>
        <p>${esc(c.by || d.student.owner.name)} confirmed on ${esc(fmtDate(c.at))}${c.note ? ` · “${esc(c.note)}”` : ''}</p></div>
        <span class="fs-pill ok">Verified</span></div>`;
    }
    if (d.can.signConsent) {
      return `<section class="lcard" style="border:1.5px solid #f47a10;margin-bottom:16px">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
          <h3 style="margin:0">Data Consent & Confidentiality</h3><span class="fs-pill warn">Action needed</span>
        </div>
        <p class="lsub">Before your student shares real business records, confirm what may be accessed and that customer names/exact ₹ profits remain masked in academic reports.</p>
        <form id="fsConsentForm">
          <div class="fs-field"><label for="fsConsentNote">Access limits & confidentiality note</label>
            <input id="fsConsentNote" type="text" maxlength="800" placeholder="e.g. Masked sales counts permitted; no customer phone numbers."></div>
          <label class="fs-check"><input type="checkbox" id="fsConsentAgree" required>
            <span>I approve academic use of anonymised/masked data from <b>${esc(d.student.business_name)}</b> for this 14-week project.</span></label>
          <button type="submit" class="lb primary" style="margin-top:6px">Sign & confirm consent</button>
        </form></section>`;
    }
    return `<div class="fs-banner warn"><div><b>Owner data consent pending</b>
      <p>${esc(d.student.owner.name)} has not yet signed the digital confidentiality & data-access confirmation.</p></div>
      <span class="fs-pill warn">Pending</span></div>`;
  };

  // ---- Dossier card (reflection + video pitch + context link + handover decision) ----
  window.renderDossierCard = (d, config) => {
    const ds = d.student.dossier || {};
    const editable = d.can.editDossier;
    const decs = config.handoverDecisions || [
      { id: 'scale', label: 'Scale / Grow it' },
      { id: 'tweak', label: 'Tweak / Change it' },
      { id: 'kill', label: 'Stop / Kill it' }
    ];
    const decLabel = decs.find(x => x.id === ds.handover_decision)?.label || 'Not chosen yet';
    return `<section class="lcard" style="margin-top:16px">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
        <h3 style="margin:0">Dossier, Video Pitch & Reflection</h3>
        <span class="fs-pill ${ds.handover_decision ? 'ok' : ''}">${esc(decLabel)}</span>
      </div>
      ${editable ? `
      <form id="fsDossierForm" style="margin-top:12px">
        <div class="fs-field">
          <label for="fsReflection">150-word reflection on textbook gaps</label>
          <textarea id="fsReflection" rows="4" maxlength="3000" placeholder="Where did textbook theory differ from what actually happened in the business?">${esc(ds.reflection)}</textarea>
          <div id="fsWordCount" class="fs-word">${words(ds.reflection)} words (target ~150)</div>
        </div>
        <div class="fs-grid">
          <div class="fs-field">
            <label for="fsVideoUrl">120-second video pitch link (YouTube, Loom or Vimeo)</label>
            <input id="fsVideoUrl" type="url" maxlength="500" placeholder="https://youtu.be/..." value="${esc(ds.video_url)}">
          </div>
          <div class="fs-field">
            <label for="fsContextUrl">1-slide business context card link</label>
            <input id="fsContextUrl" type="url" maxlength="500" placeholder="https://drive.google.com/..." value="${esc(ds.context_url)}">
          </div>
        </div>
        <div class="fs-field">
          <label for="fsDecision">Next-quarter handover decision</label>
          <select id="fsDecision">
            <option value="">Choose decision…</option>
            ${decs.map(x => `<option value="${esc(x.id)}" ${ds.handover_decision === x.id ? 'selected' : ''}>${esc(x.label)}</option>`).join('')}
          </select>
        </div>
        <button type="submit" class="lb primary">Save dossier details</button>
      </form>` : `
      <dl class="fs-dl" style="margin-top:12px">
        <dt>Handover decision</dt><dd><b>${esc(decLabel)}</b></dd>
        <dt>Context card</dt><dd>${ds.context_url ? `<a href="${esc(ds.context_url)}" target="_blank" rel="noopener noreferrer">${esc(ds.context_url)}</a>` : '<span class="muted">Not provided</span>'}</dd>
        <dt>Video pitch</dt><dd>${ds.video_url ? `<a href="${esc(ds.video_url)}" target="_blank" rel="noopener noreferrer">${esc(ds.video_url)}</a>` : '<span class="muted">Not provided</span>'}</dd>
        <dt>Reflection (${words(ds.reflection)} words)</dt><dd>${ds.reflection ? esc(ds.reflection) : '<span class="muted">Not written yet</span>'}</dd>
      </dl>`}
      ${ds.video_embed ? `<div class="fs-embed"><iframe src="${esc(ds.video_embed)}" title="Student video pitch" allowfullscreen loading="lazy"></iframe></div>` : ''}
    </section>`;
  };

  // ---- Proposal revision history ----
  window.renderProposalHistory = (d) => {
    const list = d.proposalHistory || [];
    if (!list.length) return '';
    return `<details class="lcard" style="margin-top:14px"><summary style="cursor:pointer;font-weight:600;color:#0a2457">Proposal revision history (${list.length})</summary>
      <div style="margin-top:10px">${list.map(v => `<div class="fs-ver">
        <small>${esc(fmtDateTime(v.at))} · ${esc(v.by_name || 'Student')} · ${esc(v.domain || 'No domain')}${v.tier ? ' · Tier ' + v.tier : ''}</small>
        <p><b>${esc(v.project_title || 'Untitled')}</b><br>${esc(v.problem || '')}</p>
      </div>`).join('')}</div></details>`;
  };

  // ---- Extensions panel (Faculty / Admin) ----
  window.renderExtensionsPanel = (d, config) => {
    const exts = d.milestones.filter(m => m.extended);
    const extBadge = exts.length ? `<div class="fs-banner"><div><b>Active deadline extensions</b>
      <p>${exts.map(m => `${esc((config.milestones.find(x => x.key === m.key) || {}).title || m.key)} → Week ${m.dueWeek} (${esc(m.extended.reason)})`).join(' · ')}</p></div></div>` : '';
    if (!d.can.grantExtension) return extBadge;
    return `${extBadge}<details class="lcard" style="margin-top:14px"><summary style="cursor:pointer;font-weight:600;color:#0a2457">Grant a deadline extension</summary>
      <form id="fsExtForm" style="margin-top:12px">
        <div class="fs-grid-3">
          <div class="fs-field"><label for="fsExtKey">Touchpoint</label>
            <select id="fsExtKey">${config.milestones.map(m => `<option value="${esc(m.key)}">W${m.week} · ${esc(m.title)}</option>`).join('')}</select></div>
          <div class="fs-field"><label for="fsExtWeek">New due week</label>
            <input id="fsExtWeek" type="number" min="1" max="18" value="${Math.min(18, (d.currentWeek || 8) + 2)}" required></div>
          <div class="fs-field"><label for="fsExtReason">Reason</label>
            <input id="fsExtReason" type="text" maxlength="400" placeholder="Medical leave / exam clash"></div>
        </div>
        <button type="submit" class="lb">Save extension</button>
      </form></details>`;
  };

  // ---- Extra upload cards for Owner (endorsement) & Faculty (feedback attachment) ----
  window.renderStaffUploadCard = (d) => {
    const role = d.viewerRole;
    if (role === 'student' || !d.can.upload) return '';
    const slot = role === 'owner' ? 'o_endorsement' : 'f_feedback';
    const title = role === 'owner' ? 'Upload signed endorsement note' : 'Attach annotated feedback file';
    const sub = role === 'owner' ? 'PDF, photo or document confirming the pilot results and testimonial.' : 'Optional rubric notes or marked-up dossier PDF.';
    const files = (d.files || []).filter(f => f.item_id === slot);
    return `<section class="lcard" style="margin-top:14px">
      <h3>${esc(title)}</h3><p class="lsub">${esc(sub)}</p>
      ${files.length ? `<ul class="fs-notif-list" style="margin-bottom:10px">${files.map(f => `<li style="display:flex;justify-content:space-between;align-items:center;gap:8px">
        <a href="/api/files/${f.id}?view=1" target="_blank" rel="noopener noreferrer">${esc(f.name)}</a>
        <span style="display:flex;gap:6px;align-items:center"><small>${Math.max(1, Math.round(f.size / 1024))} KB</small>
        ${f.canDelete ? `<button type="button" class="lb sm" data-act="file-del" data-fid="${f.id}">Remove</button>` : ''}</span></li>`).join('')}</ul>` : ''}
      <label class="lb" style="cursor:pointer;display:inline-flex;align-items:center;gap:6px">
        <input type="file" data-fs-upload="${slot}" hidden accept=".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.csv,.txt">
        <span>Upload file (max 4 MB)</span>
      </label></section>`;
  };

  // ---- Grade Appeals section ----
  window.renderAppealsCard = (d) => {
    const list = d.appeals || [];
    if (!d.can.appeal && !list.length) return '';
    return `<section class="lcard" style="margin-top:16px">
      <h3>Grade review & appeals</h3>
      ${list.map(a => `<div class="fs-ver" style="border-left-color:${a.status === 'resolved' ? '#16a34a' : a.status === 'reviewed' ? '#2563eb' : '#f47a10'}">
        <div style="display:flex;justify-content:space-between;gap:8px;align-items:center">
          <b>${esc(a.by_name)} · ${esc(fmtDate(a.at))}</b>
          <span class="fs-pill ${a.status === 'resolved' ? 'ok' : a.status === 'reviewed' ? 'navy' : 'warn'}">${esc(a.status)}</span>
        </div>
        <p>${esc(a.reason)}</p>
        ${a.resolution ? `<p style="color:#166534"><b>Resolution (${esc(a.resolved_by_name || 'Faculty')}):</b> ${esc(a.resolution)}</p>` : ''}
        ${d.can.resolveAppeal && a.status !== 'resolved' ? `<div class="fs-row-actions" style="margin-top:8px">
          <button type="button" class="lb sm" data-fs-appeal-resolve="${a.id}">Resolve / respond</button></div>` : ''}
      </div>`).join('')}
      ${d.can.appeal ? `<form id="fsAppealForm" style="margin-top:12px">
        <div class="fs-field"><label for="fsAppealReason">Request a grade review</label>
          <textarea id="fsAppealReason" rows="2" maxlength="1200" required placeholder="Explain clearly which rubric criterion or evidence you want re-checked."></textarea></div>
        <button type="submit" class="lb">Submit review request</button>
      </form>` : ''}</section>`;
  };

  // ---- Duplicate problem warning banner ----
  window.renderDuplicateBanner = (d) => {
    const peers = d.duplicatePeers || [];
    if (!peers.length) return '';
    return `<div class="fs-banner warn"><div><b>Similar problem statement detected</b>
      <p>Another student (${peers.map(p => esc(p.name)).join(', ')}) uses the same problem title. Ensure each student–problem statement is unique before approval.</p></div>
      <span class="fs-pill warn">Check uniqueness</span></div>`;
  };

  // ---- Business-Owner Learning Outcome Validation (advisory only; NOT marks) ----
  window.renderOutcomeValidationCard = (d, config) => {
    if (d.student.track === 'standard' || !d.student.owner) {
      return `<section class="lcard" style="margin-top:16px"><h3>Learning Outcome Validation</h3>
        <p class="lsub">Not required for the standard / alternate track. Faculty assesses all 100 marks directly.</p></section>`;
    }
    const ov = d.student.ownerValidation || {};
    const opts = config.outcomeValidation || [
      { id: 'validated', label: 'Validated', desc: 'Student clearly demonstrated the learning outcome in practice.' },
      { id: 'partial', label: 'Partially validated', desc: 'Useful progress shown; some practical gaps remain.' },
      { id: 'needs_work', label: 'Needs work', desc: 'Outcome not yet demonstrated in practice.' }
    ];
    const current = opts.find(o => o.id === ov.status);
    const pillCls = ov.status === 'validated' ? 'ok' : ov.status === 'partial' ? 'warn' : ov.status === 'needs_work' ? 'bad' : '';
    return `<section class="lcard" style="margin-top:16px;border-top:3px solid #f47a10">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
        <h3 style="margin:0">Owner Learning Outcome Validation</h3>
        <span class="fs-pill ${pillCls}">${current ? esc(current.label) : 'Pending'}</span>
      </div>
      <p class="lsub">Advisory feedback only — business owners validate practical learning outcomes; <b>faculty awards all 100 marks</b>.</p>
      ${d.can.validateOutcomes ? `<form id="fsValidateForm" style="margin-top:10px">
        <div class="fs-field"><label for="fsValStatus">Outcome status</label>
          <select id="fsValStatus" required>
            <option value="">Choose validation status…</option>
            ${opts.map(o => `<option value="${esc(o.id)}" ${ov.status === o.id ? 'selected' : ''}>${esc(o.label)} — ${esc(o.desc)}</option>`).join('')}
          </select></div>
        <div class="fs-field"><label for="fsValNote">Practical observation & feedback</label>
          <textarea id="fsValNote" rows="3" maxlength="1000" placeholder="What real-world learning or business value did the student demonstrate?">${esc(ov.note)}</textarea></div>
        <button type="submit" class="lb primary">Save outcome validation</button>
      </form>` : (ov.status ? `<p style="margin:8px 0 0"><b>${esc(current?.label || ov.status)}</b>${ov.at ? ` · <small>${esc(fmtDate(ov.at))}</small>` : ''}</p>${ov.note ? `<p style="margin:6px 0 0">${esc(ov.note)}</p>` : ''}` : '<p class="muted" style="margin:8px 0 0">Awaiting business owner validation.</p>')}
    </section>`;
  };

  // ---- Student: start another problem statement (opt-in or standard track) ----
  window.openNewProjectModal = (config) => {
    const domains = (config.domains || []).map(x => `<option value="${esc(x.domain)}">${esc(x.domain)}</option>`).join('');
    openModal('Start a new problem statement', `
      <p class="lsub">You can work on multiple problems. Each student–problem title must be unique, and choosing the Family Business track is optional.</p>
      <form id="fsNewProjForm">
        <div class="fs-field"><label for="fsNpTrack">Track</label>
          <select id="fsNpTrack">
            <option value="family_business">Family business (opt-in, owner validates outcomes)</option>
            <option value="standard">Standard / alternate case study (no family data required)</option>
          </select></div>
        <div class="fs-field"><label for="fsNpTitle">Unique problem title</label>
          <input id="fsNpTitle" type="text" required maxlength="160" placeholder="e.g. Reducing stock-outs on top 15 SKUs"></div>
        <div class="fs-field"><label for="fsNpProblem">Problem statement</label>
          <textarea id="fsNpProblem" rows="3" maxlength="1500" placeholder="Describe the measurable problem in 2–3 sentences."></textarea></div>
        <div class="fs-grid">
          <div class="fs-field"><label for="fsNpBiz">Business / case name</label>
            <input id="fsNpBiz" type="text" maxlength="120" placeholder="Leave blank to reuse current"></div>
          <div class="fs-field"><label for="fsNpDom">Domain</label>
            <select id="fsNpDom"><option value="">Choose domain…</option>${domains}</select></div>
        </div>
        <div class="fs-row-actions" style="justify-content:flex-end;margin-top:10px">
          <button type="button" class="lb" data-fs-close="1">Cancel</button>
          <button type="submit" class="lb primary">Create problem project</button>
        </div>
      </form>`, (ov, close) => {
      ov.querySelector('#fsNewProjForm').onsubmit = async (e) => {
        e.preventDefault();
        try {
          const created = await req('POST', '/api/students/self-opt-in', {
            track: ov.querySelector('#fsNpTrack').value,
            project_title: ov.querySelector('#fsNpTitle').value,
            problem: ov.querySelector('#fsNpProblem').value,
            business_name: ov.querySelector('#fsNpBiz').value,
            domain: ov.querySelector('#fsNpDom').value
          });
          close();
          showToast('New problem project created');
          location.hash = `#/s/${created.student.id}/work`;
          window.__refreshPage?.();
        } catch (err) { showToast(err.message, 'err'); }
      };
    });
  };

  // ---- Print-ready Project Report ----
  window.renderProjectReport = (d, config) => {
    const s = d.student;
    const ds = s.dossier || {};
    const dec = (config.handoverDecisions || []).find(x => x.id === ds.handover_decision)?.label || '—';
    const grade = d.totals.total !== null ? `${d.totals.total}/100${d.totals.band ? ' · ' + d.totals.band.label : ''}` : 'Not released yet';
    return `<div style="padding:18px">
      <div class="no-print" style="max-width:820px;margin:0 auto 14px;display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">
        <a class="lb" href="#/s/${s.id}/overview">← Back to project</a>
        <div class="fs-row-actions">
          <button type="button" class="lb" data-fs-export="${s.id}">Download JSON</button>
          <button type="button" class="lb primary" data-fs-print="1">Print / Save as PDF</button>
        </div>
      </div>
      <article class="fs-report">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;border-bottom:2px solid #0a2457;padding-bottom:14px">
          <div><img src="/brand/jain-logo.png" alt="JAIN" height="36"><h1>${esc(s.project_title || 'Family Business Project')}</h1>
            <small>${esc(s.name)} (${esc(s.roll_no || '')}) · ${esc(s.business_name || '')}</small></div>
          <span class="fs-pill navy">Week ${esc(d.currentWeek)} / ${esc(config.totalWeeks)}</span>
        </div>
        <section><h3>Project Details</h3>
          <dl class="fs-dl">
            <dt>Cohort / Batch</dt><dd>${esc(s.cohort_name || s.batch || '—')}</dd>
            <dt>Domain & Tier</dt><dd>${esc(s.domain || '—')} · ${s.tier ? 'Tier ' + s.tier : '—'}</dd>
            <dt>Faculty Mentor</dt><dd>${esc(s.faculty.name)} (${esc(s.faculty.email)})</dd>
            <dt>Owner / Track</dt><dd>${s.owner ? `${esc(s.owner.name)} (${esc(s.owner.relation || 'Family')})` : 'Standard / alternate track (no owner required)'}</dd>
            <dt>Data Consent</dt><dd>${s.track === 'standard' ? 'Not required (standard track)' : s.consent?.accepted ? `Signed ${fmtDate(s.consent.at)} — ${esc(s.consent.note || '')}` : 'Pending'}</dd>
            <dt>Outcome Validation</dt><dd>${s.ownerValidation?.status ? `${esc(s.ownerValidation.status)}${s.ownerValidation.note ? ' — ' + esc(s.ownerValidation.note) : ''}` : (s.track === 'standard' ? 'N/A' : 'Pending')}</dd>
            <dt>Handover Decision</dt><dd>${esc(dec)}</dd>
            <dt>Final Score</dt><dd><b>${esc(grade)}</b></dd>
          </dl>
        </section>
        <section><h3>Problem Statement</h3><p>${esc(s.problem || 'Not submitted yet.')}</p></section>
        <section><h3>Touchpoints</h3>
          <table class="fs-table"><thead><tr><th>Wk</th><th>Touchpoint</th><th>Status</th><th>Note</th></tr></thead><tbody>
          ${config.milestones.map(m => {
            const st = d.milestones.find(x => x.key === m.key) || {};
            return `<tr><td class="mono">${st.dueWeek || m.week}</td><td>${esc(m.title)}</td><td><span class="fs-pill ${st.status === 'done' ? 'ok' : st.status === 'overdue' ? 'bad' : ''}">${esc(st.status || 'upcoming')}</span></td><td>${esc(st.note || '')}</td></tr>`;
          }).join('')}</tbody></table>
        </section>
        <section><h3>Portfolio Evidence (${d.checklist.done}/${d.checklist.total})</h3>
          <p>${(d.files || []).length} file(s) attached: ${(d.files || []).map(f => esc(f.name)).join(', ') || 'None'}</p>
        </section>
        <section><h3>Reflection</h3><p>${esc(ds.reflection || 'Not written yet.')}</p></section>
      </article></div>`;
  };

  // ---- Change Password Modal ----
  window.openPasswordModal = (forced = false) => {
    openModal(forced ? 'Set your new password' : 'Change password', `
      ${forced ? '<p class="lsub">You are using a temporary password. Choose a new password (8+ characters) to continue.</p>' : ''}
      <form id="fsPwForm">
        ${forced ? '' : '<div class="fs-field"><label for="fsCurPw">Current password</label><input id="fsCurPw" type="password" required autocomplete="current-password"></div>'}
        <div class="fs-field"><label for="fsNewPw">New password (min 8 characters)</label><input id="fsNewPw" type="password" minlength="8" required autocomplete="new-password"></div>
        <div class="fs-field"><label for="fsNewPw2">Confirm new password</label><input id="fsNewPw2" type="password" minlength="8" required autocomplete="new-password"></div>
        <div class="fs-row-actions" style="justify-content:flex-end;margin-top:12px">
          ${forced ? '' : '<button type="button" class="lb" data-fs-close="1">Cancel</button>'}
          <button type="submit" class="lb primary">Update password</button>
        </div>
      </form>`, (ov, close) => {
      const form = ov.querySelector('#fsPwForm');
      form.onsubmit = async (e) => {
        e.preventDefault();
        const cur = ov.querySelector('#fsCurPw')?.value || '';
        const p1 = ov.querySelector('#fsNewPw').value;
        const p2 = ov.querySelector('#fsNewPw2').value;
        if (p1 !== p2) return showToast('Passwords do not match', 'err');
        try {
          await req('POST', '/api/auth/password', { currentPassword: cur, newPassword: p1 });
          if (window.__clearMustChange) window.__clearMustChange();
          close();
          showToast('Password updated');
        } catch (err) { showToast(err.message, 'err'); }
      };
    });
  };

  // ---- Download project data JSON ----
  window.downloadProjectJson = async (sid) => {
    try {
      const data = await req('GET', `/api/students/${sid}/export`);
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: `project-${sid}-export.json` });
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      showToast('Project data exported as JSON');
    } catch (e) { showToast(e.message, 'err'); }
  };

  // ---- Bar Chart SVG/CSS Helper ----
  function barChart(entries, maxVal, tone = '') {
    const m = Math.max(1, maxVal || Math.max(...entries.map(e => e[1]), 1));
    return `<div class="fs-chart">${entries.map(([label, val, cls]) => `
      <div class="fs-bar-row"><span>${esc(label)}</span>
        <div class="fs-bar-track ${cls || tone}"><i style="width:${Math.round((val / m) * 100)}%"></i></div>
        <b class="mono" style="text-align:right">${val}</b></div>`).join('')}</div>`;
  }

  // ---- Faculty Cohort Analytics Card ----
  window.renderFacultyWeekControl = (config) => {
    return `<section class="lcard"><h3>Semester week</h3>
      <p class="lsub">${config.weekOverride ? `Manual override active (Week ${config.weekOverride}).` : `Derived automatically from cohort start date (Week ${config.currentWeek}).`}</p>
      <div class="fs-switch-row">
        <select id="fsWeekSel" aria-label="Semester week override">
          <option value="auto" ${!config.weekOverride ? 'selected' : ''}>Auto (from calendar)</option>
          ${Array.from({ length: config.totalWeeks }, (_, i) => `<option value="${i + 1}" ${String(config.weekOverride) === String(i + 1) ? 'selected' : ''}>Week ${i + 1}</option>`).join('')}
        </select>
        <button type="button" class="lb sm" data-fs-setweek="1">Apply</button>
      </div></section>`;
  };

  // ---- Admin / HOD Portal ----
  window.loadAdminTab = async (tab) => {
    if (tab === 'cohorts') FS.adminCohorts = (await req('GET', '/api/admin/cohorts')).cohorts;
    else if (tab === 'users') {
      const [u, c] = await Promise.all([req('GET', '/api/admin/users'), req('GET', '/api/admin/cohorts')]);
      FS.adminUsers = u.users; FS.adminCohorts = c.cohorts;
    } else if (tab === 'import') {
      FS.adminUsers = (await req('GET', '/api/admin/users')).users;
      FS.adminCohorts = (await req('GET', '/api/admin/cohorts')).cohorts;
    } else if (tab === 'audit') {
      FS.adminAudit = (await req('GET', '/api/admin/audit')).rows;
    } else {
      FS.adminData = await req('GET', '/api/admin/overview');
    }
  };

  window.renderAdminPortal = (tab, ctx) => {
    const t = ['overview', 'cohorts', 'users', 'import', 'audit'].includes(tab) ? tab : 'overview';
    const me = ctx.me, config = ctx.config, ui = ctx.ui || {};
    const ic = ui.icons || {};
    const nav = [
      ['overview', 'Overview & Analytics', ic.overview || ''],
      ['cohorts', 'Cohorts & Calendar', ic.cohorts || ''],
      ['users', 'Users & Invites', ic.users || ''],
      ['import', 'Pairings & CSV Import', ic.import || ''],
      ['audit', 'Audit Log', ic.audit || '']
    ];
    const errBan = FS.adminError ? `<div class="fs-banner bad"><div><b>Could not load admin data</b><p>${esc(FS.adminError)}</p></div><button type="button" class="lb sm" data-fs-retry="1">Retry</button></div>` : '';
    let main = '';
    if (t === 'overview') {
      const d = FS.adminData || {};
      const an = d.analytics || { totalStudents: 0, gradeStates: {}, bands: {}, domains: {}, tiers: {}, touchpoints: [], facultyCalibration: [] };
      const uc = d.usersCount || {};
      main = `${errBan}<div class="jgreet"><span class="jkick">Program Administration · HOD</span><h1>Institution Overview</h1>
        <p>Week ${esc(d.currentWeek || config.currentWeek)} of ${config.totalWeeks}${d.weekOverride ? ' (manual override)' : ' (calendar)'} · ${uc.total || 0} accounts</p></div>
        <div class="jstats">
          <div class="jstat"><span>${ic.projects || ''}</span><b>${an.totalStudents}</b><small>active projects</small></div>
          <div class="jstat ${an.overdueStudents ? 'bad' : ''}"><span>${ic.warn || ''}</span><b>${an.overdueStudents || 0}</b><small>students overdue</small></div>
          <div class="jstat ${an.flaggedProjects ? 'hot' : ''}"><span>${ic.bell || ''}</span><b>${an.flaggedProjects || 0}</b><small>marks differ (&gt;20%)</small></div>
          <div class="jstat"><span>${ic.check || ''}</span><b>${an.consentAccepted || 0}/${an.totalStudents}</b><small>owner NDA signed</small></div>
        </div>
        <div class="jgrid"><div class="jcol">
          <section class="lcard"><h3>Touchpoint completion funnel</h3>${barChart((an.touchpoints || []).map(x => [`W${x.week} ${x.title}`, x.done]), an.totalStudents || 1)}</section>
          <section class="lcard"><h3>Faculty calibration</h3><p class="lsub">Compare average mentor marks vs owner marks to spot grading drift.</p>
            <div class="fs-table-wrap"><table class="fs-table"><thead><tr><th>Mentor</th><th>Students</th><th>Released</th><th>Overdue</th><th>Flagged</th><th>Fac %</th><th>Own %</th></tr></thead><tbody>
            ${(an.facultyCalibration || []).map(f => `<tr><td><b>${esc(f.name)}</b></td><td>${f.students}</td><td>${f.released}</td><td>${f.overdue}</td><td>${f.flagged}</td>
              <td class="mono">${f.avgFacultyPct !== null ? f.avgFacultyPct + '%' : '—'}</td><td class="mono">${f.avgOwnerPct !== null ? f.avgOwnerPct + '%' : '—'}</td></tr>`).join('') || '<tr><td colspan="7">No data yet</td></tr>'}
            </tbody></table></div></section>
          <section class="lcard"><h3>Recent institutional activity</h3>
            <div class="fs-table-wrap"><table class="fs-table"><thead><tr><th>Time</th><th>Actor</th><th>Student</th><th>Action</th></tr></thead><tbody>
            ${(d.recentAudit || []).slice(0, 12).map(a => `<tr><td class="mono">${esc(fmtDateTime(a.at))}</td><td>${esc(a.by_name || 'System')}</td><td><a href="#/s/${a.student_id}/overview">${esc(a.student_name)}</a></td><td>${esc(a.text)}</td></tr>`).join('')}
            </tbody></table></div></section>
        </div><aside class="jcol">
          <section class="lcard"><h3>Grade bands (completed)</h3>${barChart(Object.entries(an.bands || {}).map(([k, v]) => [k, v]), an.totalStudents || 1, 'green')}</section>
          <section class="lcard"><h3>Domains</h3>${barChart(Object.entries(an.domains || {}).map(([k, v]) => [k, v]), an.totalStudents || 1, 'orange')}</section>
          <section class="lcard"><h3>Open appeals</h3><p><b style="font-size:28px;color:#0a2457">${d.openAppeals || 0}</b> open grade review request(s).</p></section>
          ${(() => {
            const es = d.emailStats || { provider: 'none', sentToday: 0, failedToday: 0, totalSent: 0, dailyQuota: null, remainingQuota: null, recent: [] };
            const pct = es.dailyQuota ? Math.min(100, Math.round((es.sentToday / es.dailyQuota) * 100)) : 0;
            const label = es.provider === 'gas' ? 'Google Apps Script' : es.provider === 'resend' ? 'Resend' : 'Not configured';
            return `<section class="lcard">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
                <h3 style="margin:0">Email usage</h3>
                <span class="fs-pill ${es.configured ? 'ok' : 'warn'}">${esc(label)}</span>
              </div>
              <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-top:10px;text-align:center">
                <div><b style="font-size:22px;color:#0a2457;display:block">${es.sentToday}</b><small>Sent today</small></div>
                <div><b style="font-size:22px;color:${es.failedToday ? '#b91c1c' : '#0a2457'};display:block">${es.failedToday}</b><small>Failed today</small></div>
                <div><b style="font-size:22px;color:#0a2457;display:block">${es.totalSent}</b><small>Total sent</small></div>
              </div>
              ${es.dailyQuota !== null ? `<div style="margin-top:10px">
                <div style="display:flex;justify-content:space-between;font-size:12px;color:#526281">
                  <span>Daily quota used</span><b>${es.sentToday}/${es.dailyQuota} (${es.remainingQuota ?? 0} left)</b>
                </div>
                <div class="fs-bar-track ${pct >= 85 ? 'red' : pct >= 60 ? 'orange' : 'green'}" style="margin-top:5px"><i style="width:${pct}%"></i></div>
              </div>` : ''}
              ${(es.recent || []).length ? `<ul class="fs-notif-list" style="margin-top:10px;max-height:160px">
                ${es.recent.slice(0, 5).map(e => `<li><b style="font-size:12px">${esc(e.recipient)} <span class="fs-pill ${e.status === 'sent' ? 'ok' : 'bad'}" style="margin-left:4px">${esc(e.status)}</span></b><small>${esc(e.subject)}${e.error ? ` · ${esc(e.error)}` : ''}</small></li>`).join('')}
              </ul>` : '<p class="lsub" style="margin-top:10px">No emails logged yet.</p>'}
            </section>`;
          })()}
          ${window.renderFacultyWeekControl(config)}
        </aside></div>`;
    } else if (t === 'cohorts') {
      const rows = FS.adminCohorts || [];
      main = `${errBan}<h1 class="jh">Cohorts & Calendar</h1><p class="jsub2">Semester weeks calculate automatically from each cohort's start date.</p>
        <section class="lcard" style="margin-bottom:16px"><h3>Create cohort</h3>
          <form id="fsCohortForm"><div class="fs-grid">
            <div class="fs-field"><label for="fsCohName">Cohort name</label><input id="fsCohName" required placeholder="BBA 2024–27 · Sec C"></div>
            <div class="fs-field"><label for="fsCohYear">Academic year</label><input id="fsCohYear" required value="2026–27"></div>
            <div class="fs-field"><label for="fsCohStart">Start date</label><input id="fsCohStart" type="date" required></div>
            <div class="fs-field"><label for="fsCohEnd">End date</label><input id="fsCohEnd" type="date" required></div>
          </div><button type="submit" class="lb primary">Add cohort</button></form></section>
        <section class="lcard"><h3>All cohorts</h3><div class="fs-table-wrap"><table class="fs-table"><thead><tr><th>Name</th><th>Year</th><th>Dates</th><th>Projects</th><th>Status</th><th></th></tr></thead><tbody>
        ${rows.map(c => `<tr><td><b>${esc(c.name)}</b></td><td>${esc(c.academic_year)}</td><td class="mono">${esc(c.start_date)} → ${esc(c.end_date)}</td>
          <td>${c.student_count || 0}</td><td><span class="fs-pill ${c.archived ? 'warn' : 'ok'}">${c.archived ? 'Archived' : 'Active'}</span></td>
          <td><button type="button" class="lb sm" data-fs-coh-toggle="${c.id}" data-archived="${c.archived ? 0 : 1}">${c.archived ? 'Restore' : 'Archive'}</button></td></tr>`).join('')}
        </tbody></table></div></section>`;
    } else if (t === 'users') {
      const users = FS.adminUsers || [];
      main = `${errBan}<h1 class="jh">Users & Magic Links</h1><p class="jsub2">Create accounts, reset passwords, deactivate access, or generate one-time sign-in links for business owners.</p>
        ${FS.generatedCreds ? `<div class="fs-banner ok"><div><b>${esc(FS.generatedCreds.label)}</b><p>Temporary password: <code class="mono">${esc(FS.generatedCreds.password)}</code></p></div><button type="button" class="lb sm" data-fs-clear-creds="1">Dismiss</button></div>` : ''}
        ${FS.generatedLink ? `<div class="fs-banner"><div><b>One-time login link for ${esc(FS.generatedLink.name)}</b><p>${FS.generatedLink.emailSent ? 'Sent via email.' : 'Share securely (valid 30 min):'}</p><div class="fs-linkbox">${esc(FS.generatedLink.link)}</div></div><button type="button" class="lb sm" data-fs-copy-link="1">Copy link</button></div>` : ''}
        <section class="lcard" style="margin-bottom:16px"><h3>Add user</h3>
          <form id="fsUserForm"><div class="fs-grid">
            <div class="fs-field"><label for="fsUName">Full name</label><input id="fsUName" required></div>
            <div class="fs-field"><label for="fsUEmail">Email</label><input id="fsUEmail" type="email" required></div>
            <div class="fs-field"><label for="fsURole">Role</label><select id="fsURole"><option value="student">Student</option><option value="faculty">Faculty mentor</option><option value="owner">Business owner</option><option value="admin">Program admin</option></select></div>
            <div class="fs-field"><label for="fsUTitle">Title / Roll no / Business</label><input id="fsUTitle" placeholder="e.g. BBA24-010 or Father · ABC Foods"></div>
          </div><button type="submit" class="lb primary">Create account</button></form></section>
        <section class="lcard"><h3>All accounts (${users.length})</h3><div class="fs-table-wrap"><table class="fs-table"><thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Status</th><th>Actions</th></tr></thead><tbody>
        ${users.map(u => `<tr><td><b>${esc(u.name)}</b><br><small>${esc(u.title || '')}</small></td><td class="mono">${esc(u.email)}</td>
          <td><span class="fs-pill">${esc(u.role)}</span></td>
          <td><span class="fs-pill ${u.active ? 'ok' : 'bad'}">${u.active ? 'Active' : 'Disabled'}</span></td>
          <td class="fs-row-actions">
            ${u.active ? `<button type="button" class="lb sm" data-fs-magic="${u.id}" data-name="${esc(u.name)}">Login link</button>
            <button type="button" class="lb sm" data-fs-resetpw="${u.id}" data-name="${esc(u.name)}">Reset pw</button>` : ''}
            ${u.id !== me.id ? `<button type="button" class="lb sm" data-fs-utoggle="${u.id}" data-active="${u.active ? 0 : 1}">${u.active ? 'Disable' : 'Enable'}</button>` : ''}
          </td></tr>`).join('')}
        </tbody></table></div></section>`;
    } else if (t === 'import') {
      const users = FS.adminUsers || [];
      const cohorts = FS.adminCohorts || [];
      const stuU = users.filter(u => u.role === 'student');
      const facU = users.filter(u => u.role === 'faculty');
      const ownU = users.filter(u => u.role === 'owner');
      const ir = FS.importResult;
      main = `${errBan}<h1 class="jh">Pairings & Bulk CSV Import</h1><p class="jsub2">Assign students to a faculty mentor and family business owner individually or in bulk.</p>
        <section class="lcard" style="margin-bottom:16px"><h3>Create single pairing</h3>
          <form id="fsPairForm"><div class="fs-grid-3">
            <div class="fs-field"><label for="fsPStu">Student</label><select id="fsPStu" required>${stuU.map(u => `<option value="${u.id}">${esc(u.name)}</option>`).join('')}</select></div>
            <div class="fs-field"><label for="fsPFac">Faculty mentor</label><select id="fsPFac" required>${facU.map(u => `<option value="${u.id}">${esc(u.name)}</option>`).join('')}</select></div>
            <div class="fs-field"><label for="fsPTrack">Track</label><select id="fsPTrack"><option value="family_business">Family business (opt-in)</option><option value="standard">Standard / alternate</option></select></div>
            <div class="fs-field"><label for="fsPOwn">Business owner (optional for standard)</label><select id="fsPOwn"><option value="">None (standard track)</option>${ownU.map(u => `<option value="${u.id}">${esc(u.name)}</option>`).join('')}</select></div>
            <div class="fs-field"><label for="fsPCoh">Cohort</label><select id="fsPCoh">${cohorts.map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join('')}</select></div>
            <div class="fs-field"><label for="fsPTitle">Unique problem title</label><input id="fsPTitle" placeholder="Optional unique title"></div>
            <div class="fs-field"><label for="fsPRoll">Roll no</label><input id="fsPRoll" placeholder="BBA24-001"></div>
            <div class="fs-field"><label for="fsPBiz">Business / case name</label><input id="fsPBiz" placeholder="Sharma Traders"></div>
          </div><button type="submit" class="lb primary">Create project pairing</button></form></section>
        <section class="lcard"><h3>Bulk CSV Roster Import</h3>
          <p class="lsub">Headers: <code>student_name,student_email,roll_no,batch,faculty_email,owner_name,owner_email,owner_relation,business_name,business_sector,domain,tier,track,project_title</code> (owner columns optional when <code>track=standard</code>).</p>
          <form id="fsCsvForm">
            <div class="fs-field"><textarea id="fsCsvText" rows="6" placeholder="student_name,student_email,roll_no,batch,faculty_email,owner_name,owner_email,owner_relation,business_name,business_sector,domain,tier&#10;Riya Patel,riya@example.edu,BBA24-051,BBA 2024–27,kavya.menon@faculty.example.edu,Kiran Patel,kiran@example.com,Father,Patel Textiles,Retail · Surat,Marketing,2"></textarea></div>
            <button type="submit" class="lb primary">Import CSV rows</button>
          </form>
          ${ir ? `<div style="margin-top:14px">
            <span class="fs-pill ok">${ir.created.length} created</span>
            <span class="fs-pill warn">${ir.skipped.length} skipped</span>
            <span class="fs-pill ${ir.errors.length ? 'bad' : ''}">${ir.errors.length} error(s)</span>
            ${ir.errors.length ? `<ul style="margin-top:8px;color:#991b1b;font-size:13px">${ir.errors.map(e => `<li>Row ${e.row}: ${esc(e.error)}</li>`).join('')}</ul>` : ''}
            ${ir.created.length ? `<div class="fs-table-wrap" style="margin-top:10px"><table class="fs-table"><thead><tr><th>Student</th><th>Email</th><th>Temp Student PW</th><th>Temp Owner PW</th></tr></thead><tbody>
              ${ir.created.map(c => `<tr><td>${esc(c.student)}</td><td class="mono">${esc(c.email)}</td><td class="mono">${esc(c.studentTempPassword || 'existing')}</td><td class="mono">${esc(c.ownerTempPassword || 'existing')}</td></tr>`).join('')}</tbody></table></div>` : ''}
          </div>` : ''}</section>`;
    } else if (t === 'audit') {
      const rows = FS.adminAudit || [];
      main = `${errBan}<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px">
        <div><h1 class="jh">Audit Log</h1><p class="jsub2">Latest 500 system actions across all cohorts.</p></div>
        <a class="lb primary" href="/api/admin/audit?format=csv" download="audit-log.csv">Export CSV</a></div>
        <section class="lcard"><div class="fs-table-wrap"><table class="fs-table"><thead><tr><th>Timestamp</th><th>Actor</th><th>Role</th><th>Student</th><th>Audience</th><th>Action</th></tr></thead><tbody>
        ${rows.map(r => `<tr><td class="mono">${esc(fmtDateTime(r.at))}</td><td>${esc(r.actor_name || 'System')}</td><td><span class="fs-pill">${esc(r.actor_role || '')}</span></td>
          <td>${esc(r.student_name)} <small>(${esc(r.roll_no || '')})</small></td><td class="mono">${esc(r.audience)}</td><td>${esc(r.text)}</td></tr>`).join('')}
        </tbody></table></div></section>`;
    }

    const initText = ui.initials ? ui.initials(me.name) : String(me.name || 'A').replace(/^(Dr\.|Prof\.)\s*/, '').split(/\s+/).map(w => w[0] || '').slice(0, 2).join('').toUpperCase();
    return `<div class="lite jn portal">
      <aside class="jside">
        <div class="jside-top">${ui.logoW || '<img class="jlogo" src="/brand/jain-logo-white.png" alt="JAIN" width="162" height="40">'}${ui.sideCol || ''}</div>
        <div class="jside-hist">${ui.navBtns || ''}${ui.bell || ''}</div>
        <p class="jside-t">Program Admin</p>
        <nav>
          ${nav.map(([k, l, icon]) => `<a href="#/admin/${k}" class="${t === k ? 'on' : ''}" title="${esc(l)}">${icon}<span>${esc(l)}</span></a>`).join('')}
          <a href="#/students" title="All Projects">${ic.arrow || ''}<span>All Projects</span></a>
        </nav>
        <div class="jside-me"><span class="av faculty" aria-hidden="true">${esc(initText)}</span>
          <span><b>${esc(me.name)}</b><small>Program admin</small></span>
          <button type="button" class="jx" data-act="acct" aria-haspopup="menu" title="Your account" aria-label="Your account">${ui.userIcon || '⋮'}</button></div>
      </aside>
      <main class="jmain jan">${main}</main></div>`;
  };

  // ---- Delegated form & button handlers for new features ----
  document.addEventListener('submit', async (e) => {
    const id = e.target.id;
    const sid = window.__sid;
    const submitBtn = e.target.querySelector('button[type="submit"]');
    const run = async (fn) => {
      if (submitBtn) { if (submitBtn.disabled) return; submitBtn.disabled = true; submitBtn.classList.add('busy'); }
      try { await fn(); } finally { if (submitBtn) { submitBtn.disabled = false; submitBtn.classList.remove('busy'); } }
    };
    if (id === 'fsConsentForm') {
      e.preventDefault();
      await run(async () => {
        const note = document.getElementById('fsConsentNote')?.value || '';
        const accepted = document.getElementById('fsConsentAgree')?.checked;
        try {
          await req('POST', `/api/students/${sid}/consent`, { accepted, note });
          showToast('Data consent signed and recorded');
          window.__refreshProject?.();
        } catch (err) { showToast(err.message, 'err'); }
      });
    } else if (id === 'fsDossierForm') {
      e.preventDefault();
      await run(async () => {
        try {
          await req('PUT', `/api/students/${sid}/dossier`, {
            reflection: document.getElementById('fsReflection').value,
            video_url: document.getElementById('fsVideoUrl').value,
            context_url: document.getElementById('fsContextUrl').value,
            handover_decision: document.getElementById('fsDecision').value
          });
          window.clearDrafts(sid);
          showToast('Dossier details saved');
          window.__refreshProject?.();
        } catch (err) { showToast(err.message, 'err'); }
      });
    } else if (id === 'fsExtForm') {
      e.preventDefault();
      await run(async () => {
        try {
          await req('POST', `/api/students/${sid}/extensions`, {
            key: document.getElementById('fsExtKey').value,
            week: Number(document.getElementById('fsExtWeek').value),
            reason: document.getElementById('fsExtReason').value
          });
          showToast('Deadline extension saved');
          window.__refreshProject?.();
        } catch (err) { showToast(err.message, 'err'); }
      });
    } else if (id === 'fsAppealForm') {
      e.preventDefault();
      await run(async () => {
        try {
          await req('POST', `/api/students/${sid}/appeals`, {
            reason: document.getElementById('fsAppealReason').value
          });
          showToast('Grade review request submitted');
          window.__refreshProject?.();
        } catch (err) { showToast(err.message, 'err'); }
      });
    } else if (id === 'fsCohortForm') {
      e.preventDefault();
      await run(async () => {
        try {
          await req('POST', '/api/admin/cohorts', {
            name: document.getElementById('fsCohName').value,
            academic_year: document.getElementById('fsCohYear').value,
            start_date: document.getElementById('fsCohStart').value,
            end_date: document.getElementById('fsCohEnd').value
          });
          showToast('Cohort created');
          window.__refreshPage?.();
        } catch (err) { showToast(err.message, 'err'); }
      });
    } else if (id === 'fsUserForm') {
      e.preventDefault();
      await run(async () => {
        try {
          const res = await req('POST', '/api/admin/users', {
            name: document.getElementById('fsUName').value,
            email: document.getElementById('fsUEmail').value,
            role: document.getElementById('fsURole').value,
            title: document.getElementById('fsUTitle').value
          });
          FS.generatedCreds = { label: `Created ${res.user.email}`, password: res.tempPassword };
          showToast('Account created');
          window.__refreshPage?.();
        } catch (err) { showToast(err.message, 'err'); }
      });
    } else if (id === 'fsPairForm') {
      e.preventDefault();
      await run(async () => {
        try {
          await req('POST', '/api/admin/students', {
            user_id: Number(document.getElementById('fsPStu').value),
            faculty_id: Number(document.getElementById('fsPFac').value),
            track: document.getElementById('fsPTrack').value,
            owner_id: document.getElementById('fsPOwn').value ? Number(document.getElementById('fsPOwn').value) : null,
            cohort_id: Number(document.getElementById('fsPCoh').value),
            project_title: document.getElementById('fsPTitle').value,
            roll_no: document.getElementById('fsPRoll').value,
            business_name: document.getElementById('fsPBiz').value
          });
          showToast('Student project pairing created');
          window.__refreshPage?.();
        } catch (err) { showToast(err.message, 'err'); }
      });
    } else if (id === 'fsValidateForm') {
      e.preventDefault();
      await run(async () => {
        try {
          await req('POST', `/api/students/${sid}/validate-outcomes`, {
            status: document.getElementById('fsValStatus').value,
            note: document.getElementById('fsValNote').value
          });
          showToast('Learning outcome validation saved');
          window.__refreshProject?.();
        } catch (err) { showToast(err.message, 'err'); }
      });
    } else if (id === 'fsCsvForm') {
      e.preventDefault();
      await run(async () => {
        try {
          FS.importResult = await req('POST', '/api/admin/import-csv', { csv: document.getElementById('fsCsvText').value });
          showToast(`Imported ${FS.importResult.created.length} project(s)`);
          window.__refreshPage?.();
        } catch (err) { showToast(err.message, 'err'); }
      });
    }
  });

  document.addEventListener('change', async (e) => {
    const inp = e.target.closest('[data-fs-upload]');
    if (!inp || !inp.files?.[0]) return;
    const file = inp.files[0];
    const slot = inp.dataset.fsUpload;
    const sid = window.__sid;
    try {
      const res = await fetch(`/api/students/${sid}/files?item=${encodeURIComponent(slot)}`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'X-File-Name': encodeURIComponent(file.name), 'Content-Type': 'application/octet-stream' },
        body: file
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Upload failed');
      showToast(`Uploaded ${file.name}`);
      window.__refreshProject?.();
    } catch (err) { showToast(err.message, 'err'); }
    inp.value = '';
  });

  document.addEventListener('click', async (e) => {
    const el = e.target.closest('button, a');
    if (!el) return;
    if (el.dataset.fsExport) { window.downloadProjectJson(Number(el.dataset.fsExport)); }
    else if (el.dataset.fsPrint) { window.print(); }
    else if (el.dataset.fsNewproj) { window.openNewProjectModal?.(window.__config || {}); }
    else if (el.dataset.fsRetry) { window.__refreshPage?.(); }
    else if (el.dataset.fsSetweek) {
      const v = document.getElementById('fsWeekSel')?.value;
      try {
        await req('PUT', '/api/settings/week', { week: v === 'auto' ? null : Number(v) });
        showToast(v === 'auto' ? 'Switched back to calendar week' : `Set week override to Week ${v}`);
        window.__reloadConfigAndRender?.();
      } catch (err) { showToast(err.message, 'err'); }
    } else if (el.dataset.fsCohToggle) {
      try {
        await req('PUT', `/api/admin/cohorts/${el.dataset.fsCohToggle}`, { archived: el.dataset.archived === '1' });
        showToast('Cohort updated');
        window.__refreshPage?.();
      } catch (err) { showToast(err.message, 'err'); }
    } else if (el.dataset.fsMagic) {
      try {
        const res = await req('POST', `/api/admin/users/${el.dataset.fsMagic}/magic-link`, {});
        FS.generatedLink = { name: el.dataset.name, link: res.link, emailSent: res.emailSent };
        showToast(res.emailSent ? 'Login link emailed' : 'One-time login link created');
        window.__refreshPage?.();
      } catch (err) { showToast(err.message, 'err'); }
    } else if (el.dataset.fsCopyLink && FS.generatedLink?.link) {
      navigator.clipboard?.writeText(FS.generatedLink.link).then(() => showToast('Link copied')).catch(() => showToast('Copy manually from the box', 'info'));
    } else if (el.dataset.fsClearCreds) {
      FS.generatedCreds = null;
      window.__refreshPage?.();
    } else if (el.dataset.fsResetpw) {
      try {
        const res = await req('PUT', `/api/admin/users/${el.dataset.fsResetpw}`, { resetPassword: true });
        FS.generatedCreds = { label: `Password reset for ${el.dataset.name}`, password: res.tempPassword };
        showToast('Temporary password issued');
        window.__refreshPage?.();
      } catch (err) { showToast(err.message, 'err'); }
    } else if (el.dataset.fsUtoggle) {
      try {
        await req('PUT', `/api/admin/users/${el.dataset.fsUtoggle}`, { active: el.dataset.active === '1' });
        showToast('User status updated');
        window.__refreshPage?.();
      } catch (err) { showToast(err.message, 'err'); }
    } else if (el.dataset.fsAppealResolve) {
      const aid = el.dataset.fsAppealResolve;
      openModal('Resolve grade appeal', `<form id="fsResolveForm">
        <div class="fs-field"><label for="fsResStatus">Status</label><select id="fsResStatus"><option value="reviewed">Reviewed</option><option value="resolved" selected>Resolved</option></select></div>
        <div class="fs-field"><label for="fsResText">Response</label><textarea id="fsResText" rows="3" maxlength="1200" required placeholder="Explain the review outcome."></textarea></div>
        <div class="fs-row-actions" style="justify-content:flex-end"><button type="button" class="lb" data-fs-close="1">Cancel</button><button type="submit" class="lb primary">Save</button></div>
      </form>`, (ov, close) => {
        ov.querySelector('#fsResolveForm').onsubmit = async (ev) => {
          ev.preventDefault();
          try {
            await req('PUT', `/api/students/${window.__sid}/appeals/${aid}`, {
              status: ov.querySelector('#fsResStatus').value,
              resolution: ov.querySelector('#fsResText').value
            });
            close();
            showToast('Appeal updated');
            window.__refreshProject?.();
          } catch (err) { showToast(err.message, 'err'); }
        };
      });
    }
  });
})();
