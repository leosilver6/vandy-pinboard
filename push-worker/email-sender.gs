/**
 * Vandy Pinboard: email code sender (Google Apps Script, free).
 * Sends 6-digit sign-up / password-reset codes from the Gmail account that owns this script.
 * Only sends to @vanderbilt.edu addresses, only a fixed message, only when the secret matches.
 * Setup: script.google.com → New project → paste this → set SECRET → Deploy → New deployment →
 *        Web app → Execute as: Me → Who has access: Anyone → Deploy → copy the Web app URL.
 */
const SECRET = 'PASTE_THE_SECRET_HERE';

function doPost(e) {
  let d = {};
  try { d = JSON.parse(e.postData.contents); } catch (err) { return out({ ok: false, error: 'bad request' }); }
  if (d.secret !== SECRET) return out({ ok: false, error: 'not allowed' });
  const to = String(d.to || '').trim().toLowerCase();
  const code = String(d.code || '');
  if (!/^[^@\s]+@vanderbilt\.edu$/.test(to)) return out({ ok: false, error: 'recipient' });
  if (!/^\d{6}$/.test(code)) return out({ ok: false, error: 'code' });
  const what = d.purpose === 'reset' ? 'reset your Vandy Pinboard password' : 'confirm your email for Vandy Pinboard';
  MailApp.sendEmail({
    to: to,
    name: 'Vandy Pinboard',
    subject: 'Your Vandy Pinboard code: ' + code,
    body: 'Your code to ' + what + ' is ' + code + '.\n\nIt works for 15 minutes. If you didn\'t ask for this, you can ignore this email.\n\nVandy Pinboard · Vanderbilt Pin Collecting Club',
    htmlBody: '<div style="font-family:-apple-system,Helvetica,Arial,sans-serif;max-width:420px;margin:0 auto;padding:24px;color:#16181c">' +
      '<div style="font-size:15px;line-height:1.5">Your code to ' + what + ' is</div>' +
      '<div style="font-size:34px;font-weight:800;letter-spacing:6px;margin:14px 0;padding:14px 0;text-align:center;background:#faf1de;border-radius:16px">' + code + '</div>' +
      '<div style="font-size:13px;line-height:1.5;color:#57534a">It works for 15 minutes. If you didn\'t ask for this, you can ignore this email.</div>' +
      '<div style="font-size:12px;color:#7f7869;margin-top:18px">Vandy Pinboard · Vanderbilt Pin Collecting Club</div></div>'
  });
  return out({ ok: true });
}

function out(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
