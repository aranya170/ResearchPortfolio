const fs = require("fs");
const path = require("path");
const bcrypt = require("bcryptjs");
const { db, DB_PATH } = require("../config/db");
const seedData = require("./seedData");

const BCRYPT_ROUNDS = 12;
const CONTENT_TABLES = [
  "project_files",
  "projects",
  "site_profile",
  "about_section",
  "experiences",
  "timeline_events",
  "tech_stack",
  "site_settings",
];

function applySchema() {
  db.exec(fs.readFileSync(path.join(__dirname, "schema.sql"), "utf8"));
}

const json = (v) => JSON.stringify(Array.isArray(v) ? v : []);
const bool = (v, d = 1) => (v === undefined || v === null ? d : v ? 1 : 0);

// Writes all portfolio content from seedData. Admin users and contact messages are never touched.
const seedContent = db.transaction(() => {
  for (const table of CONTENT_TABLES) db.prepare(`DELETE FROM ${table}`).run();
  db.prepare(
    `DELETE FROM sqlite_sequence WHERE name IN (${CONTENT_TABLES.map(() => "?").join(",")})`
  ).run(...CONTENT_TABLES);

  const p = seedData.siteProfile || {};
  db.prepare(
    `INSERT INTO site_profile (id, greeting, name, subtitle, subtitle_suffix, description, cv_url, show_robot, show_stars)
     VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(p.greeting, p.name, p.subtitle, p.subtitle_suffix, p.description, p.cv_url, bool(p.show_robot), bool(p.show_stars));

  const a = seedData.about || {};
  db.prepare(
    `INSERT INTO about_section (id, title, profile_image, name, role, affiliation, core_focus, location, paragraphs, pillars, timeline_link_text, contact_button_text)
     VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    a.title,
    a.profile_image,
    a.name,
    a.role,
    a.affiliation,
    a.core_focus,
    a.location,
    json(a.paragraphs),
    json(a.pillars),
    a.timeline_link_text,
    a.contact_button_text
  );

  const insertProject = db.prepare(
    `INSERT INTO projects (category, name, image, video, github, website, medium, tableau, dataset, tags, sort_order)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const insertFile = db.prepare(
    `INSERT INTO project_files (project_id, name, type, content, language, sort_order) VALUES (?, ?, ?, ?, ?, ?)`
  );
  seedData.projects.forEach((proj, i) => {
    const { lastInsertRowid } = insertProject.run(
      proj.category || "Software",
      proj.name,
      proj.image || null,
      proj.video || null,
      proj.github || null,
      proj.website || null,
      proj.medium || null,
      proj.tableau || null,
      proj.dataset || null,
      json(proj.tags),
      proj.sort_order ?? i + 1
    );
    (proj.files || []).forEach((f, j) =>
      insertFile.run(lastInsertRowid, f.name || `file_${j + 1}`, f.type || "info", f.content || "", f.language || "markdown", f.sort_order ?? j + 1)
    );
  });

  const insertExp = db.prepare(
    `INSERT INTO experiences (company, job_title, duration, descriptions, sort_order) VALUES (?, ?, ?, ?, ?)`
  );
  seedData.experiences.forEach((e, i) =>
    insertExp.run(e.company, e.job_title || e.role || "Role", e.duration || "Present", json(e.descriptions || e.bullets), e.sort_order ?? i + 1)
  );

  const insertTl = db.prepare(
    `INSERT INTO timeline_events (title, description, year, type, branch, branch_event, details, sort_order)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  );
  seedData.timeline.forEach((t, i) =>
    insertTl.run(
      t.title,
      t.description,
      t.year || t.timeframe || "",
      t.type || "idea",
      t.branch || null,
      t.branch_event || null,
      json(t.details),
      t.sort_order ?? i + 1
    )
  );

  const insertTech = db.prepare(
    `INSERT INTO tech_stack (name, category, icon_name, color, sort_order) VALUES (?, ?, ?, ?, ?)`
  );
  seedData.techStack.forEach((t, i) =>
    insertTech.run(t.name, t.category || "General", t.icon_name, t.color || "#64D98A", t.sort_order ?? i + 1)
  );

  const insertSetting = db.prepare(`INSERT INTO site_settings (setting_key, setting_value) VALUES (?, ?)`);
  for (const [key, value] of Object.entries(seedData.settings || {})) insertSetting.run(key, JSON.stringify(value));
});

// Creates the first admin from ADMIN_USERNAME / ADMIN_EMAIL / ADMIN_PASSWORD, only when none exists.
// There is deliberately no HTTP route that creates admins.
async function ensureAdmin() {
  const { count } = db.prepare("SELECT COUNT(*) AS count FROM admin_users").get();
  if (count > 0) return;
  const { username, email, password } = seedData.admin;
  if (!username || !email || !password) {
    console.warn("⚠️  No admin account exists. Set ADMIN_USERNAME, ADMIN_EMAIL and ADMIN_PASSWORD, or run: npm run admin");
    return;
  }
  if (password.length < 12) {
    console.warn("⚠️  ADMIN_PASSWORD must be at least 12 characters; admin was not created.");
    return;
  }
  const hash = await bcrypt.hash(password, BCRYPT_ROUNDS);
  db.prepare("INSERT INTO admin_users (username, email, password_hash) VALUES (?, ?, ?)").run(username, email, hash);
  console.log(`✅ Admin account created for '${username}'. Remove ADMIN_PASSWORD from the environment now.`);
}

async function initDatabase(force = false) {
  applySchema();
  const { count } = db.prepare("SELECT COUNT(*) AS count FROM site_profile").get();
  if (force || count === 0) {
    seedContent();
    console.log(force ? "♻️  Portfolio content reset from seed." : "🌱 Empty database seeded with portfolio content.");
  }
  await ensureAdmin();
  console.log(`🗄️  SQLite ready at ${DB_PATH}`);
  return true;
}

if (require.main === module) {
  initDatabase(process.argv.includes("--force"))
    .then(() => process.exit(0))
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}

module.exports = { initDatabase, applySchema, BCRYPT_ROUNDS };
