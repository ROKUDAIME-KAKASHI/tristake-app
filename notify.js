// Persisted in-app notifications + optional email delivery + usage logging.
// Supports either:
//   1. Google Apps Script Web App (GAS_EMAIL_URL + GAS_EMAIL_SECRET) — free for pilots
//   2. Resend API (RESEND_API_KEY + EMAIL_FROM) — recommended for full production

let emailLogger = null;

function setEmailLogger(fn) {
  emailLogger = typeof fn === 'function' ? fn : null;
}

function activeEmailProvider() {
  if (process.env.GAS_EMAIL_URL && process.env.GAS_EMAIL_SECRET) return 'gas';
  if (process.env.RESEND_API_KEY && process.env.EMAIL_FROM) return 'resend';
  return 'none';
}

function isEmailConfigured() {
  return activeEmailProvider() !== 'none';
}

async function logResult(entry) {
  if (!emailLogger) return;
  try { await emailLogger(entry); } catch (e) { console.error('Email log write failed:', e.message); }
}

async function sendViaGas({ to, subject, text }) {
  const url = process.env.GAS_EMAIL_URL;
  const secret = process.env.GAS_EMAIL_SECRET;
  if (!url || !secret) return { sent: false, reason: 'gas_not_configured' };
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      redirect: 'follow',
      body: JSON.stringify({ secret, to, subject, text })
    });
    const raw = await res.text().catch(() => '');
    let data = {};
    try { data = JSON.parse(raw); } catch { /* non-JSON response */ }
    if (!res.ok || data.ok === false) {
      const err = data.error || `http_${res.status}`;
      console.error('GAS email failed:', res.status, err);
      await logResult({ recipient: to, subject, provider: 'gas', status: 'failed', error: String(err).slice(0, 300), remainingQuota: null });
      return { sent: false, reason: err };
    }
    const rq = Number.isFinite(Number(data.remainingQuota)) ? Number(data.remainingQuota) : null;
    await logResult({ recipient: to, subject, provider: 'gas', status: 'sent', error: null, remainingQuota: rq });
    return { sent: true, provider: 'gas', remainingQuota: rq };
  } catch (e) {
    console.error('GAS email error:', e.message);
    await logResult({ recipient: to, subject, provider: 'gas', status: 'failed', error: String(e.message).slice(0, 300), remainingQuota: null });
    return { sent: false, reason: 'network_error' };
  }
}

async function sendViaResend({ to, subject, text }) {
  const key = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM;
  if (!key || !from) return { sent: false, reason: 'resend_not_configured' };
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ from, to: [to], subject, text })
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      console.error('Resend email failed:', res.status, detail.slice(0, 200));
      await logResult({ recipient: to, subject, provider: 'resend', status: 'failed', error: `http_${res.status}`, remainingQuota: null });
      return { sent: false, reason: `http_${res.status}` };
    }
    await logResult({ recipient: to, subject, provider: 'resend', status: 'sent', error: null, remainingQuota: null });
    return { sent: true, provider: 'resend' };
  } catch (e) {
    console.error('Resend email error:', e.message);
    await logResult({ recipient: to, subject, provider: 'resend', status: 'failed', error: String(e.message).slice(0, 300), remainingQuota: null });
    return { sent: false, reason: 'network_error' };
  }
}

async function sendEmail({ to, subject, text }) {
  if (!to || !subject) return { sent: false, reason: 'missing_fields' };
  const provider = activeEmailProvider();
  if (provider === 'gas') return sendViaGas({ to, subject, text: String(text || '') });
  if (provider === 'resend') return sendViaResend({ to, subject, text: String(text || '') });
  return { sent: false, reason: 'email_not_configured' };
}

async function notify(db, { userId, studentId = null, kind = 'info', title, body = '', email = null }) {
  if (!userId || !title) return null;
  const at = new Date().toISOString();
  await db.run(
    'INSERT INTO notifications (user_id, student_id, kind, title, body, at) VALUES (?, ?, ?, ?, ?, ?)',
    userId, studentId, kind, String(title).slice(0, 180), String(body || '').slice(0, 1000), at
  );
  if (email) {
    const appUrl = process.env.APP_URL || '';
    const text = [title, body, appUrl ? `\nOpen portal: ${appUrl}` : ''].filter(Boolean).join('\n\n');
    sendEmail({ to: email, subject: `[Family Business Project] ${title}`, text }).catch(() => {});
  }
  return true;
}

module.exports = { notify, sendEmail, isEmailConfigured, activeEmailProvider, setEmailLogger };
