const nodemailer = require("nodemailer");

// Two ways to send mail:
//  1. Resend's HTTPS API (RESEND_API_KEY). Works everywhere, including Render's free plan,
//     which blocks outgoing SMTP ports 25/465/587.
//  2. SMTP via nodemailer (SMTP_* or GMAIL_USER/GMAIL_PASS), for local use or paid hosts.
const SEND_TIMEOUT_MS = 15000;

function mailConfig() {
  const resendKey = (process.env.RESEND_API_KEY || "").trim();
  const smtp = Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);
  const gmailUser = (process.env.GMAIL_USER || "").trim();
  const gmailPass = (process.env.GMAIL_PASS || "").replace(/\s+/g, "");
  const smtpSender = smtp ? process.env.SMTP_USER : gmailUser;
  const via = resendKey ? "resend" : smtp || (gmailUser && gmailPass) ? "smtp" : null;
  return {
    via,
    resendKey,
    smtp,
    gmailUser,
    gmailPass,
    // Resend's shared test sender works without verifying a domain, but only delivers to the
    // email address the Resend account was created with. Set MAIL_FROM after verifying a domain.
    from: (process.env.MAIL_FROM || "").trim() || (resendKey ? "Portfolio <onboarding@resend.dev>" : smtpSender),
    receiver: (process.env.RECEIVER_EMAIL || smtpSender || "").trim(),
    configured: Boolean(via) && Boolean((process.env.RECEIVER_EMAIL || smtpSender || "").trim()),
  };
}

function smtpTransport(cfg) {
  const timeouts = { connectionTimeout: SEND_TIMEOUT_MS, greetingTimeout: SEND_TIMEOUT_MS, socketTimeout: SEND_TIMEOUT_MS };
  if (cfg.smtp) {
    return nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: parseInt(process.env.SMTP_PORT || "587", 10),
      secure: process.env.SMTP_SECURE === "true",
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
      ...timeouts,
    });
  }
  return nodemailer.createTransport({
    host: "smtp.gmail.com",
    port: 465,
    secure: true,
    family: 4,
    auth: { user: cfg.gmailUser, pass: cfg.gmailPass },
    ...timeouts,
  });
}

/**
 * Sends one email to the site owner (RECEIVER_EMAIL).
 * mail: { subject, text, html?, replyTo?, fromName? }
 * Throws with a short message on failure; never hangs longer than ~15 s.
 */
async function sendOwnerMail(mail) {
  const cfg = mailConfig();
  if (!cfg.configured) throw new Error("Email is not configured on the server");

  if (cfg.via === "resend") {
    const from = mail.fromName ? cfg.from.replace(/^[^<]*</, `${mail.fromName} <`) : cfg.from;
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${cfg.resendKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from,
        to: [cfg.receiver],
        subject: mail.subject,
        text: mail.text,
        ...(mail.html ? { html: mail.html } : {}),
        ...(mail.replyTo ? { reply_to: mail.replyTo } : {}),
      }),
      signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
    });
    if (!res.ok) {
      const detail = await res.json().catch(() => ({}));
      throw new Error(`Resend rejected the email (${res.status}): ${String(detail.message || detail.name || "").slice(0, 160)}`);
    }
    return res.json();
  }

  const fromAddress = cfg.from;
  return smtpTransport(cfg).sendMail({
    from: mail.fromName ? `"${mail.fromName}" <${fromAddress}>` : fromAddress,
    to: cfg.receiver,
    replyTo: mail.replyTo,
    subject: mail.subject,
    text: mail.text,
    html: mail.html,
  });
}

module.exports = { mailConfig, sendOwnerMail };
