// One-time import of content and contact messages from the old PostgreSQL database into SQLite.
//
//   cd server && npm install --no-save pg
//   DATABASE_URL='postgres://…' node scripts/importFromPostgres.js [--include-intro]
//
// Admin accounts are NEVER imported (the old database had a public sign-up route, so it may
// contain accounts an attacker created). The hero/intro row is skipped by default because it
// was the part that got defaced; pass --include-intro to import it anyway.
// Afterwards every imported text field is scanned for suspicious links.
const { db } = require("../config/db");
const { applySchema } = require("../db/initDb");

async function main() {
  let Client;
  try {
    ({ Client } = require("pg"));
  } catch {
    console.error("The pg package is needed for the import. Run: npm install --no-save pg");
    process.exit(1);
  }
  if (!process.env.DATABASE_URL) {
    console.error("Set DATABASE_URL to the old PostgreSQL connection string.");
    process.exit(1);
  }

  const pg = new Client({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
  await pg.connect();
  applySchema();

  const includeIntro = process.argv.includes("--include-intro");
  const j = (v) => (typeof v === "string" ? v : JSON.stringify(v ?? []));
  const b = (v) => (v ? 1 : 0);
  const rows = async (sql) => (await pg.query(sql)).rows;

  const data = {
    profile: includeIntro ? (await rows("SELECT * FROM site_profile ORDER BY id LIMIT 1"))[0] : null,
    about: (await rows("SELECT * FROM about_section ORDER BY id LIMIT 1"))[0],
    projects: await rows("SELECT * FROM projects ORDER BY sort_order, id"),
    files: await rows("SELECT * FROM project_files ORDER BY project_id, sort_order, id"),
    experiences: await rows("SELECT * FROM experiences ORDER BY sort_order, id"),
    timeline: await rows("SELECT * FROM timeline_events ORDER BY sort_order, id"),
    tech: await rows("SELECT * FROM tech_stack ORDER BY sort_order, id"),
    settings: await rows("SELECT * FROM site_settings"),
    messages: await rows("SELECT * FROM contact_messages ORDER BY id"),
  };
  await pg.end();

  db.transaction(() => {
    if (data.profile) {
      const p = data.profile;
      db.prepare("DELETE FROM site_profile").run();
      db.prepare(
        `INSERT INTO site_profile (id, greeting, name, subtitle, subtitle_suffix, description, cv_url, show_robot, show_stars)
         VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(p.greeting, p.name, p.subtitle, p.subtitle_suffix, p.description, p.cv_url, b(p.show_robot), b(p.show_stars));
    }
    if (data.about) {
      const a = data.about;
      db.prepare("DELETE FROM about_section").run();
      db.prepare(
        `INSERT INTO about_section (id, title, profile_image, name, role, affiliation, core_focus, location, paragraphs, pillars, timeline_link_text, contact_button_text)
         VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(a.title, a.profile_image, a.name, a.role, a.affiliation, a.core_focus, a.location, j(a.paragraphs), j(a.pillars), a.timeline_link_text, a.contact_button_text);
    }

    db.prepare("DELETE FROM project_files").run();
    db.prepare("DELETE FROM projects").run();
    const idMap = new Map();
    const insP = db.prepare(
      `INSERT INTO projects (category, name, image, video, github, website, medium, tableau, dataset, tags, sort_order)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    for (const p of data.projects) {
      const r = insP.run(p.category || "Software", p.name, p.image, p.video, p.github, p.website, p.medium, p.tableau, p.dataset, j(p.tags), p.sort_order || 0);
      idMap.set(p.id, r.lastInsertRowid);
    }
    const insF = db.prepare("INSERT INTO project_files (project_id, name, type, content, language, sort_order) VALUES (?, ?, ?, ?, ?, ?)");
    for (const f of data.files) {
      if (idMap.has(f.project_id)) insF.run(idMap.get(f.project_id), f.name, f.type || "info", f.content || "", f.language || "markdown", f.sort_order || 0);
    }

    db.prepare("DELETE FROM experiences").run();
    const insE = db.prepare("INSERT INTO experiences (company, job_title, duration, descriptions, sort_order) VALUES (?, ?, ?, ?, ?)");
    data.experiences.forEach((e) => insE.run(e.company, e.job_title, e.duration, j(e.descriptions), e.sort_order || 0));

    db.prepare("DELETE FROM timeline_events").run();
    const insT = db.prepare("INSERT INTO timeline_events (title, description, year, type, sort_order) VALUES (?, ?, ?, ?, ?)");
    data.timeline.forEach((t) => insT.run(t.title, t.description, t.year, t.type || "startup", t.sort_order || 0));

    db.prepare("DELETE FROM tech_stack").run();
    const insS = db.prepare("INSERT INTO tech_stack (name, category, icon_name, color, sort_order) VALUES (?, ?, ?, ?, ?)");
    data.tech.forEach((t) => insS.run(t.name, t.category || "General", t.icon_name, t.color || "#64D98A", t.sort_order || 0));

    const upsert = db.prepare(
      `INSERT INTO site_settings (setting_key, setting_value) VALUES (?, ?)
       ON CONFLICT(setting_key) DO UPDATE SET setting_value = excluded.setting_value`
    );
    data.settings.forEach((s) => upsert.run(s.setting_key, j(s.setting_value)));

    const insM = db.prepare("INSERT INTO contact_messages (name, email, message, is_read, created_at) VALUES (?, ?, ?, ?, ?)");
    data.messages.forEach((m) => insM.run(m.name, m.email, m.message, b(m.is_read), new Date(m.created_at || Date.now()).toISOString()));
  })();

  console.log(
    `✅ Imported ${data.projects.length} projects, ${data.experiences.length} experiences, ${data.timeline.length} milestones, ` +
      `${data.tech.length} tools, ${data.settings.length} settings, ${data.messages.length} messages.` +
      (includeIntro ? "" : " Intro was kept from the seed (use --include-intro to import it).")
  );

  // Flag anything that looks like the defacement so it can be fixed in the admin panel.
  const suspicious = /\.onion\b|javascript:|<script/i;
  const hits = [];
  for (const table of ["site_profile", "about_section", "projects", "project_files", "experiences", "timeline_events", "tech_stack", "site_settings"]) {
    for (const row of db.prepare(`SELECT * FROM ${table}`).all()) {
      for (const [col, val] of Object.entries(row)) {
        if (typeof val === "string" && suspicious.test(val)) hits.push(`${table}.${col} (row ${row.id ?? row.setting_key})`);
      }
    }
  }
  if (hits.length) {
    console.warn(`⚠️  Suspicious content found — review in the admin panel:\n   ${hits.join("\n   ")}`);
  } else {
    console.log("🔍 No suspicious links found in the imported content.");
  }
}

main().catch((err) => {
  console.error("Import failed:", err.message);
  process.exit(1);
});
