// Read helpers shared by the public portfolio endpoint and the admin API.
const db = require("../config/db");
const { parseJson } = db;

async function getProfile() {
  const row = await db.get("SELECT * FROM site_profile WHERE id = 1");
  if (!row) return null;
  return { ...row, show_robot: Boolean(row.show_robot), show_stars: Boolean(row.show_stars) };
}

async function getAbout() {
  const row = await db.get("SELECT * FROM about_section WHERE id = 1");
  if (!row) return null;
  return { ...row, paragraphs: parseJson(row.paragraphs, []), pillars: parseJson(row.pillars, []) };
}

async function listProjects() {
  const [projects, files] = await Promise.all([
    db.all("SELECT * FROM projects ORDER BY sort_order ASC, id ASC"),
    db.all("SELECT * FROM project_files ORDER BY sort_order ASC, id ASC"),
  ]);
  const byProject = new Map();
  for (const f of files) {
    if (!byProject.has(f.project_id)) byProject.set(f.project_id, []);
    byProject.get(f.project_id).push({
      id: f.id,
      name: f.name,
      type: f.type,
      content: f.content,
      language: f.language,
      sort_order: f.sort_order,
    });
  }
  return projects.map((p) => ({ ...p, tags: parseJson(p.tags, []), files: byProject.get(p.id) || [] }));
}

async function getProject(id) {
  return (await listProjects()).find((p) => p.id === Number(id)) || null;
}

const JSON_COLUMNS = { experiences: ["descriptions"], timeline_events: ["details"] };
const withJson = (table) => (row) => {
  if (!row) return null;
  const out = { ...row };
  (JSON_COLUMNS[table] || []).forEach((c) => (out[c] = parseJson(row[c], [])));
  return out;
};

async function listRows(table) {
  return (await db.all(`SELECT * FROM ${table} ORDER BY sort_order ASC, id ASC`)).map(withJson(table));
}

async function getRow(table, id) {
  return withJson(table)(await db.get(`SELECT * FROM ${table} WHERE id = ?`, [Number(id)]));
}

async function getSettings() {
  const settings = {};
  for (const r of await db.all("SELECT setting_key, setting_value FROM site_settings")) {
    settings[r.setting_key] = parseJson(r.setting_value, null);
  }
  return settings;
}

module.exports = { getProfile, getAbout, listProjects, getProject, listRows, getRow, getSettings };
