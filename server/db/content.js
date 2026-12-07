// Read helpers shared by the public portfolio endpoint and the admin API.
const { db, parseJson } = require("../config/db");

function getProfile() {
  const row = db.prepare("SELECT * FROM site_profile WHERE id = 1").get();
  if (!row) return null;
  return { ...row, show_robot: Boolean(row.show_robot), show_stars: Boolean(row.show_stars) };
}

function getAbout() {
  const row = db.prepare("SELECT * FROM about_section WHERE id = 1").get();
  if (!row) return null;
  return { ...row, paragraphs: parseJson(row.paragraphs, []), pillars: parseJson(row.pillars, []) };
}

function listProjects() {
  const projects = db.prepare("SELECT * FROM projects ORDER BY sort_order ASC, id ASC").all();
  const files = db.prepare("SELECT * FROM project_files ORDER BY sort_order ASC, id ASC").all();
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

function getProject(id) {
  return listProjects().find((p) => p.id === Number(id)) || null;
}

const JSON_COLUMNS = { experiences: ["descriptions"], timeline_events: ["details"] };

function listRows(table) {
  const rows = db.prepare(`SELECT * FROM ${table} ORDER BY sort_order ASC, id ASC`).all();
  const cols = JSON_COLUMNS[table] || [];
  return rows.map((r) => {
    const out = { ...r };
    cols.forEach((c) => (out[c] = parseJson(r[c], [])));
    return out;
  });
}

function getRow(table, id) {
  const row = db.prepare(`SELECT * FROM ${table} WHERE id = ?`).get(Number(id));
  if (!row) return null;
  const out = { ...row };
  (JSON_COLUMNS[table] || []).forEach((c) => (out[c] = parseJson(row[c], [])));
  return out;
}

function getSettings() {
  const settings = {};
  for (const r of db.prepare("SELECT setting_key, setting_value FROM site_settings").all()) {
    settings[r.setting_key] = parseJson(r.setting_value, null);
  }
  return settings;
}

module.exports = { getProfile, getAbout, listProjects, getProject, listRows, getRow, getSettings };
