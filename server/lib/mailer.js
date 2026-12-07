const nodemailer = require("nodemailer");

function mailConfig() {
  const smtp = Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);
  const gmailUser = (process.env.GMAIL_USER || "").trim();
  const gmailPass = (process.env.GMAIL_PASS || "").replace(/\s+/g, "");
  const sender = smtp ? process.env.SMTP_USER : gmailUser;
  return {
    smtp,
    gmailUser,
    gmailPass,
    sender,
    receiver: (process.env.RECEIVER_EMAIL || sender || "").trim(),
    configured: smtp || Boolean(gmailUser && gmailPass),
  };
}

function createTransporter() {
  const cfg = mailConfig();
  if (cfg.smtp) {
    return nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: parseInt(process.env.SMTP_PORT || "587", 10),
      secure: process.env.SMTP_SECURE === "true",
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
    });
  }
  if (cfg.gmailUser && cfg.gmailPass) {
    return nodemailer.createTransport({
      host: "smtp.gmail.com",
      port: 465,
      secure: true,
      family: 4, // Render has no IPv6 egress
      auth: { user: cfg.gmailUser, pass: cfg.gmailPass },
    });
  }
  return null;
}

module.exports = { mailConfig, createTransporter };
