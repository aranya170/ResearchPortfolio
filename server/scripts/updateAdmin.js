// Creates or resets the admin account. Works against the local PGlite database or, when
// DATABASE_URL is set, the hosted PostgreSQL (Neon):
//   ADMIN_USERNAME=me ADMIN_EMAIL=me@example.com ADMIN_PASSWORD='a long passphrase' npm run admin
// This also unlocks the account and signs out every existing session.
// Add --remove-others to delete every other admin account (e.g. ones an attacker created).
const bcrypt = require("bcryptjs");
const db = require("../config/db");
const { BCRYPT_ROUNDS } = require("../db/initDb");

async function main() {
  await db.ready();
  const { ADMIN_USERNAME: username, ADMIN_EMAIL: email, ADMIN_PASSWORD: password } = process.env;
  if (!username || !email || !password || password.length < 12) {
    console.error("Set ADMIN_USERNAME, ADMIN_EMAIL and ADMIN_PASSWORD (12+ characters) in the environment.");
    process.exit(1);
  }

  const hash = await bcrypt.hash(password, BCRYPT_ROUNDS);
  const existing =
    (await db.get("SELECT id FROM admin_users WHERE lower(username) = lower(?) OR lower(email) = lower(?)", [username, email])) ||
    (await db.get("SELECT id FROM admin_users ORDER BY id LIMIT 1"));

  let id;
  if (existing) {
    await db.run(
      `UPDATE admin_users SET username = ?, email = ?, password_hash = ?, token_version = token_version + 1,
       failed_attempts = 0, locked_until = NULL, updated_at = ? WHERE id = ?`,
      [username, email, hash, db.now(), existing.id]
    );
    id = existing.id;
    console.log(`✅ Admin '${username}' updated; all of its sessions were signed out.`);
  } else {
    id = (await db.insert("INSERT INTO admin_users (username, email, password_hash) VALUES (?, ?, ?)", [username, email, hash])).lastInsertRowid;
    console.log(`✅ Admin '${username}' created.`);
  }

  const others = await db.all("SELECT id, username, email FROM admin_users WHERE id != ?", [id]);
  if (others.length && process.argv.includes("--remove-others")) {
    await db.run("DELETE FROM admin_users WHERE id != ?", [id]);
    console.log(`🗑️  Removed ${others.length} other admin account(s): ${others.map((o) => o.username).join(", ")}`);
  } else if (others.length) {
    console.warn(`⚠️  ${others.length} other admin account(s) exist: ${others.map((o) => `${o.username} <${o.email}>`).join(", ")}`);
    console.warn("   Re-run with --remove-others if you don't recognise them.");
  }
  await db.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
