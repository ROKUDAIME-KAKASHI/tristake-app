// Persisted in-app notifications + optional Resend email delivery.
// When RESEND_API_KEY and EMAIL_FROM are set, notifications also send email.
// Otherwise they still record reliably in the database inbox.

async function sendEmail({ to, subject, text }) {
  const key = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM;
  if (!key || !from || !to) return { sent: false, reason: 'email_not_configured' };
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
      console.error('Email send failed:', res.status, detail.slice(0, 200));
      return { sent: false, reason: `http_${res.status}` };
    }
    return { sent: true };
  } catch (e) {
    console.error('Email send error:', e.message);
    return { sent: false, reason: 'network_error' };
  }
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

module.exports = { notify, sendEmail };
