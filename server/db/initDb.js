const fs = require("fs");
const path = require("path");
const bcrypt = require("bcryptjs");
const db = require("../config/db");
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

const json = (v) => JSON.stringify(Array.isArray(v) ? v : []);
const bool = (v, d = 1) => (v === undefined || v === null ? d : v ? 1 : 0);
const n = (v) => (v === undefined ? null : v);

// Replaces all portfolio content with seedData in one transaction.
// Admin users, contact messages, uploads and the audit log are never touched.
async function seedContent() {
  const stmts = [];
  const add = (sql, args = []) => stmts.push({ sql, args: args.map(n) });

  add(`TRUNCATE ${CONTENT_TABLES.join(", ")} RESTART IDENTITY`);

  const p = seedData.siteProfile || {};
  add(
    `INSERT INTO site_profile (id, greeting, name, subtitle, subtitle_suffix, description, cv_url, show_robot, show_stars)
     VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [p.greeting, p.name, p.subtitle, p.subtitle_suffix, p.description, p.cv_url, bool(p.show_robot), bool(p.show_stars)]
  );

  const a = seedData.about || {};
  add(
    `INSERT INTO about_section (id, title, profile_image, name, role, affiliation, core_focus, location, paragraphs, pillars, timeline_link_text, contact_button_text)
     VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [a.title, a.profile_image, a.name, a.role, a.affiliation, a.core_focus, a.location, json(a.paragraphs), json(a.pillars), a.timeline_link_text, a.contact_button_text]
  );

  // Explicit ids so project files can reference their project inside the same batch.
  seedData.projects.forEach((proj, i) => {
    const id = i + 1;
    add(
      `INSERT INTO projects (id, category, name, image, video, github, website, medium, tableau, dataset, tags, sort_order)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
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
        proj.sort_order ?? i + 1,
      ]
    );
    (proj.files || []).forEach((f, j) =>
      add(
        `INSERT INTO project_files (project_id, name, type, content, language, sort_order) VALUES (?, ?, ?, ?, ?, ?)`,
        [id, f.name || `file_${j + 1}`, f.type || "info", f.content || "", f.language || "markdown", f.sort_order ?? j + 1]
      )
    );
  });

  seedData.experiences.forEach((e, i) =>
    add(`INSERT INTO experiences (company, job_title, duration, descriptions, sort_order) VALUES (?, ?, ?, ?, ?)`, [
      e.company,
      e.job_title || e.role || "Role",
      e.duration || "Present",
      json(e.descriptions || e.bullets),
      e.sort_order ?? i + 1,
    ])
  );

  seedData.timeline.forEach((t, i) =>
    add(
      `INSERT INTO timeline_events (title, description, year, type, branch, branch_event, details, sort_order)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [t.title, t.description, t.year || t.timeframe || "", t.type || "idea", t.branch || null, t.branch_event || null, json(t.details), t.sort_order ?? i + 1]
    )
  );

  seedData.techStack.forEach((t, i) =>
    add(`INSERT INTO tech_stack (name, category, icon_name, color, sort_order) VALUES (?, ?, ?, ?, ?)`, [
      t.name,
      t.category || "General",
      t.icon_name,
      t.color || "#64D98A",
      t.sort_order ?? i + 1,
    ])
  );

  for (const [key, value] of Object.entries(seedData.settings || {})) {
    add(`INSERT INTO site_settings (setting_key, setting_value) VALUES (?, ?)`, [key, JSON.stringify(value)]);
  }

  // Projects were inserted with explicit ids; move the id sequence past them.
  add(`SELECT setval(pg_get_serial_sequence('projects', 'id'), (SELECT COALESCE(MAX(id), 0) + 1 FROM projects), false)`);

  await db.transaction(async (tx) => {
    for (const { sql, args } of stmts) await tx.run(sql, args);
  });
}

// Creates the first admin from ADMIN_USERNAME / ADMIN_EMAIL / ADMIN_PASSWORD, only when none exists.
// There is deliberately no HTTP route that creates admins.
async function ensureAdmin() {
  const { count } = await db.get("SELECT COUNT(*)::int AS count FROM admin_users");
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
  await db.run("INSERT INTO admin_users (username, email, password_hash) VALUES (?, ?, ?)", [username, email, hash]);
  console.log(`✅ Admin account created for '${username}'. Remove ADMIN_PASSWORD from the environment now.`);
}

// Files that ship in public/uploads are copied into the uploads table once, so existing
// project covers keep working when files are served from the database.
const MIME = { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".gif": "image/gif", ".pdf": "application/pdf", ".mp4": "video/mp4", ".webm": "video/webm" };
async function seedBundledUploads() {
  const dir = path.resolve(__dirname, "../../public/uploads");
  if (!fs.existsSync(dir)) return;
  for (const name of fs.readdirSync(dir)) {
    const mime = MIME[path.extname(name).toLowerCase()];
    if (!mime || name.startsWith(".")) continue;
    const exists = await db.get("SELECT 1 AS x FROM uploads WHERE name = ?", [name]);
    if (exists) continue;
    const data = fs.readFileSync(path.join(dir, name));
    await db.run("INSERT INTO uploads (name, mime, size, data) VALUES (?, ?, ?, ?)", [name, mime, data.length, data]);
  }
}

async function initDatabase(force = false) {
  await db.ready();
  const { count } = await db.get("SELECT COUNT(*)::int AS count FROM site_profile");
  if (force || count === 0) {
    await seedContent();
    console.log(force ? "♻️  Portfolio content reset from seed." : "🌱 Empty database seeded with portfolio content.");
  }
  await ensureAdmin();
  await seedBundledUploads();
  console.log(`🗄️  Database ready (${db.isRemote ? "PostgreSQL" : `PGlite at ${db.DB_PATH}`})`);
  return true;
}

if (require.main === module) {
  initDatabase(process.argv.includes("--force"))
    .then(async () => {
      await db.close();
      process.exit(0);
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}

module.exports = { initDatabase, BCRYPT_ROUNDS };
