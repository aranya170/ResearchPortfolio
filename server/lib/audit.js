const { db } = require("../config/db");

const insert = db.prepare(
  `INSERT INTO audit_log (user_id, username, action, target, ip, user_agent, success)
   VALUES (?, ?, ?, ?, ?, ?, ?)`
);

// Records a security-relevant event. Never throws: auditing must not break the request.
function audit(req, action, { target = null, success = true, user = req.user } = {}) {
  try {
    insert.run(
      user?.id ?? null,
      user?.username ?? null,
      action,
      target === null ? null : String(target).slice(0, 200),
      req.ip || null,
      String(req.get?.("user-agent") || "").slice(0, 300),
      success ? 1 : 0
    );
  } catch (err) {
    console.error("Audit log write failed:", err.message);
  }
}

// Keep the log bounded (most recent 5000 entries).
function pruneAudit() {
  db.prepare(
    `DELETE FROM audit_log WHERE id NOT IN (SELECT id FROM audit_log ORDER BY id DESC LIMIT 5000)`
  ).run();
}

module.exports = { audit, pruneAudit };
