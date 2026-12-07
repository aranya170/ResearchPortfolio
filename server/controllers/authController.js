const bcrypt = require("bcryptjs");
const db = require("../config/db");
const { signToken } = require("../middleware/auth");
const { audit } = require("../lib/audit");
const { BCRYPT_ROUNDS } = require("../db/initDb");

const MAX_FAILED_ATTEMPTS = 5;
const LOCK_MINUTES = 15;
// Compared against when the username is unknown, so response time doesn't reveal which accounts exist.
const DUMMY_HASH = bcrypt.hashSync("timing-equaliser-not-a-password", BCRYPT_ROUNDS);

const findByLogin = (login) =>
  db.get("SELECT * FROM admin_users WHERE lower(username) = lower(?) OR lower(email) = lower(?)", [login, login]);
const publicUser = (u) => ({ id: u.id, username: u.username, email: u.email });

const fail = (res, err, label) => {
  console.error(`${label} error:`, err);
  return res.status(500).json({ success: false, message: "Internal server error" });
};

exports.login = async (req, res) => {
  const username = typeof req.body?.username === "string" ? req.body.username.trim().slice(0, 254) : "";
  const password = typeof req.body?.password === "string" ? req.body.password.slice(0, 256) : "";
  if (!username || !password) {
    return res.status(400).json({ success: false, message: "Username and password are required" });
  }

  try {
    const user = await findByLogin(username);
    const locked = user?.locked_until && new Date(user.locked_until) > new Date();
    const match = await bcrypt.compare(password, user ? user.password_hash : DUMMY_HASH);

    if (locked) {
      audit(req, "login.locked", { target: username, success: false, user: null });
      return res.status(423).json({
        success: false,
        message: `Too many failed attempts. This account is locked until ${new Date(user.locked_until).toLocaleTimeString()}.`,
      });
    }

    if (!user || !match) {
      if (user) {
        const lockUntil = new Date(Date.now() + LOCK_MINUTES * 60 * 1000).toISOString();
        await db.run(
          `UPDATE admin_users
           SET failed_attempts = failed_attempts + 1,
               locked_until = CASE WHEN failed_attempts + 1 >= ? THEN ? ELSE locked_until END
           WHERE id = ?`,
          [MAX_FAILED_ATTEMPTS, lockUntil, user.id]
        );
      }
      audit(req, "login.failed", { target: username, success: false, user: null });
      return res.status(401).json({ success: false, message: "Invalid username or password" });
    }

    await db.run(
      "UPDATE admin_users SET failed_attempts = 0, locked_until = NULL, last_login_at = ?, last_login_ip = ? WHERE id = ?",
      [db.now(), req.ip || null, user.id]
    );
    audit(req, "login.success", { user: publicUser(user) });
    return res.json({
      success: true,
      token: signToken(user),
      user: { ...publicUser(user), lastLoginAt: user.last_login_at, lastLoginIp: user.last_login_ip },
    });
  } catch (err) {
    return fail(res, err, "Login");
  }
};

exports.me = (req, res) => res.json({ success: true, user: req.user, expiresAt: req.tokenExp * 1000 });

// Revokes every outstanding token for this account, not just the caller's.
exports.logout = async (req, res) => {
  try {
    await db.run("UPDATE admin_users SET token_version = token_version + 1 WHERE id = ?", [req.user.id]);
    audit(req, "logout");
    return res.json({ success: true });
  } catch (err) {
    return fail(res, err, "Logout");
  }
};

exports.changePassword = async (req, res) => {
  const { currentPassword, newPassword } = req.body || {};
  if (typeof currentPassword !== "string" || typeof newPassword !== "string") {
    return res.status(400).json({ success: false, message: "Current and new password are required" });
  }
  if (newPassword.length < 12 || newPassword.length > 128) {
    return res.status(400).json({ success: false, message: "New password must be 12–128 characters" });
  }
  if (newPassword.toLowerCase().includes(req.user.username.toLowerCase())) {
    return res.status(400).json({ success: false, message: "New password must not contain your username" });
  }

  try {
    const user = await db.get("SELECT * FROM admin_users WHERE id = ?", [req.user.id]);
    if (!user || !(await bcrypt.compare(currentPassword, user.password_hash))) {
      audit(req, "password.change", { success: false });
      return res.status(400).json({ success: false, message: "Current password is incorrect" });
    }

    const hash = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);
    await db.run(
      "UPDATE admin_users SET password_hash = ?, token_version = token_version + 1, updated_at = ? WHERE id = ?",
      [hash, db.now(), user.id]
    );
    audit(req, "password.change");

    // Other sessions are revoked by the version bump; hand this one a fresh token.
    const fresh = await db.get("SELECT * FROM admin_users WHERE id = ?", [user.id]);
    return res.json({ success: true, message: "Password updated. All other sessions were signed out.", token: signToken(fresh) });
  } catch (err) {
    return fail(res, err, "Change password");
  }
};
