/**
 * Google Apps Script Web App — Free Email Bridge for Family Business Project Portal
 *
 * Setup (takes ~2 minutes):
 * 1. Go to https://script.google.com -> New project -> paste this code into Code.gs
 * 2. Project Settings (gear icon) -> Script Properties -> Add property:
 *      Property: EMAIL_SECRET
 *      Value:    <a long random password you invent, e.g. 32+ characters>
 * 3. Deploy -> New deployment -> Select type: Web app
 *      Execute as: Me
 *      Who has access: Anyone
 * 4. Copy the Web App URL (ends with /exec)
 * 5. Set two environment variables in Vercel (or local PowerShell):
 *      GAS_EMAIL_URL    = <that /exec URL>
 *      GAS_EMAIL_SECRET = <the exact same EMAIL_SECRET value>
 */

function jsonOut(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function safeEquals(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  var diff = 0;
  for (var i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function doGet() {
  return jsonOut({ ok: true, service: 'Family Business Project Email Bridge' });
}

function doPost(e) {
  try {
    var expected = PropertiesService.getScriptProperties().getProperty('EMAIL_SECRET');
    if (!expected) return jsonOut({ ok: false, error: 'EMAIL_SECRET not set in Script Properties' });

    var body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    if (!safeEquals(String(body.secret || ''), expected)) {
      return jsonOut({ ok: false, error: 'Unauthorized' });
    }

    var to = String(body.to || '').trim();
    var subject = String(body.subject || '').trim().slice(0, 200);
    var text = String(body.text || '').slice(0, 10000);

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) {
      return jsonOut({ ok: false, error: 'Invalid recipient email' });
    }
    if (!subject) {
      return jsonOut({ ok: false, error: 'Missing email subject' });
    }

    var remaining = MailApp.getRemainingDailyQuota();
    if (remaining <= 0) {
      return jsonOut({ ok: false, error: 'Daily Gmail sending quota reached' });
    }

    MailApp.sendEmail({
      to: to,
      subject: subject,
      body: text,
      name: 'Family Business Project Portal'
    });

    return jsonOut({ ok: true, remainingQuota: remaining - 1 });
  } catch (err) {
    return jsonOut({ ok: false, error: String(err && err.message || err) });
  }
}
