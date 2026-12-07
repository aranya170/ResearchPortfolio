const { db } = require("../config/db");
const { createTransporter, mailConfig } = require("../lib/mailer");

const EMAIL_RE = /^[^\s@<>"',;()\\]+@[^\s@<>"',;()\\]+\.[a-z]{2,}$/i;
const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

exports.submitContactMessage = async (req, res) => {
  const body = req.body || {};
  const clean = (v) => (typeof v === "string" ? v.replace(CONTROL_CHARS, "").trim() : "");
  const name = clean(body.name);
  const email = clean(body.email);
  const message = clean(body.message);

  // Honeypot: real visitors never fill the hidden "website" field. Pretend success to bots.
  if (typeof body.website === "string" && body.website.trim() !== "") {
    return res.json({ success: true, message: "Your message has been sent. Thank you for reaching out!" });
  }

  if (!name || !email || !message) {
    return res.status(400).json({ success: false, message: "Name, email, and message are required" });
  }
  if (name.length > 100) return res.status(400).json({ success: false, message: "Name must be 100 characters or fewer" });
  if (email.length > 254 || !EMAIL_RE.test(email)) {
    return res.status(400).json({ success: false, message: "Please provide a valid email address" });
  }
  if (message.length > 5000) return res.status(400).json({ success: false, message: "Message must be 5000 characters or fewer" });

  try {
    db.prepare("INSERT INTO contact_messages (name, email, message, ip) VALUES (?, ?, ?, ?)").run(name, email, message, req.ip || null);
  } catch (err) {
    console.error("Save contact message error:", err);
    return res.status(500).json({ success: false, message: "Failed to send message. Please try again later." });
  }

  // Email notification is best-effort; the message is already stored.
  const transporter = createTransporter();
  if (transporter) {
    const { sender, receiver } = mailConfig();
    const displayName = name.replace(/[\r\n"'\\<>]/g, "").trim() || "Visitor";
    transporter
      .sendMail({
        from: `"${displayName} (Portfolio)" <${sender}>`,
        to: receiver,
        replyTo: email,
        subject: `[Portfolio] Message from ${displayName}`,
        text: `New message from your portfolio contact form.\n\nName: ${name}\nEmail: ${email}\n\n${message}\n`,
        html: `
          <div style="font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;max-width:600px;margin:0 auto;border:1px solid #e2ddd3;border-radius:8px;overflow:hidden">
            <div style="background:#1E4334;color:#fff;padding:18px 22px;font-weight:700">New portfolio message</div>
            <div style="padding:22px">
              <p style="margin:0 0 4px;font-weight:600">${escapeHtml(name)}</p>
              <p style="margin:0 0 16px;color:#1E4334">${escapeHtml(email)}</p>
              <div style="background:#f7f5f0;padding:14px;border-radius:6px;white-space:pre-wrap;line-height:1.6">${escapeHtml(message)}</div>
              <p style="font-size:12px;color:#888;margin-top:16px">Reply to this email to answer ${escapeHtml(email)}.</p>
            </div>
          </div>`,
      })
      .catch((err) => console.error("Contact notification email failed:", err.message));
  }

  return res.json({ success: true, message: "Your message has been sent. Thank you for reaching out!" });
};
