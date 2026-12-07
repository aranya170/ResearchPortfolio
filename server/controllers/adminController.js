const bcrypt = require("bcryptjs");
const db = require("../config/db");
const { now, getStatus } = db;
const content = require("../db/content");
const { initDatabase } = require("../db/initDb");
const { audit } = require("../lib/audit");
const v = require("../lib/validate");
const { mailConfig, sendOwnerMail } = require("../lib/mailer");

const { t } = v;

// Wraps a handler so validation errors become 400s and nothing internal leaks on 500s.
const handle = (label, fn) => async (req, res) => {
  try {
    return await fn(req, res);
  } catch (err) {
    if (err instanceof v.ValidationError) return res.status(400).json({ success: false, message: err.message });
    console.error(`${label} error:`, err);
    return res.status(500).json({ success: false, message: `Failed to ${label}` });
  }
};

const notFound = (res, what) => res.status(404).json({ success: false, message: `${what} not found` });
const parseId = (raw) => {
  const id = Number(raw);
  if (!Number.isInteger(id) || id < 1) throw new v.ValidationError("Invalid id");
  return id;
};

// Builds "a = ?, b = ?" + values from a validated partial object.
function setClause(fields, extra = {}) {
  const all = { ...fields, ...extra };
  const keys = Object.keys(all);
  return { sql: keys.map((k) => `${k} = ?`).join(", "), values: keys.map((k) => all[k]) };
}

// ==================== DASHBOARD ====================
exports.getStats = handle("get stats", async (req, res) => {
  const dayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const row = await db.get(
    `SELECT
       (SELECT COUNT(*)::int FROM projects) AS "projectsCount",
       (SELECT COUNT(*)::int FROM experiences) AS "experienceCount",
       (SELECT COUNT(*)::int FROM timeline_events) AS "timelineCount",
       (SELECT COUNT(*)::int FROM tech_stack) AS "techStackCount",
       (SELECT COUNT(*)::int FROM contact_messages WHERE is_read = 0) AS "unreadMessagesCount",
       (SELECT COUNT(*)::int FROM contact_messages) AS "totalMessagesCount",
       (SELECT COUNT(*)::int FROM audit_log WHERE action IN ('login.failed','login.locked')
          AND created_at > ?) AS "failedLogins24h"`,
    [dayAgo]
  );
  const lastLogin = await db.get(
    `SELECT created_at, ip FROM audit_log WHERE action = 'login.success' AND user_id = ?
     ORDER BY id DESC LIMIT 1 OFFSET 1`,
    [req.user.id]
  );
  const { failedLogins24h, ...counts } = row;
  return res.json({
    success: true,
    data: {
      database: await getStatus(),
      mailer: { configured: mailConfig().configured },
      ...counts,
      security: { previousLogin: lastLogin || null, failedLogins24h },
    },
  });
});

// Destructive: requires the admin's password again.
exports.reseedDatabase = handle("reset content", async (req, res) => {
  const password = typeof req.body?.password === "string" ? req.body.password : "";
  const user = await db.get("SELECT password_hash FROM admin_users WHERE id = ?", [req.user.id]);
  if (!password || !user || !(await bcrypt.compare(password, user.password_hash))) {
    audit(req, "content.reset", { success: false });
    return res.status(403).json({ success: false, message: "Password confirmation failed" });
  }
  await initDatabase(true);
  audit(req, "content.reset");
  return res.json({ success: true, message: "Portfolio content was reset to the seed data." });
});

exports.testEmailDelivery = handle("send test email", async (req, res) => {
  const cfg = mailConfig();
  if (!cfg.configured) {
    return res.status(400).json({
      success: false,
      message: "Email is not configured on the server. Set RESEND_API_KEY and RECEIVER_EMAIL (or SMTP settings on a host that allows SMTP).",
    });
  }
  try {
    await sendOwnerMail({
      fromName: "Portfolio System",
      subject: "Test email: portfolio notifications are working",
      text: `This is a test email from your portfolio backend (sent via ${cfg.via}).\n\nTime: ${new Date().toISOString()}`,
    });
  } catch (err) {
    console.error("Test email failed:", err.message);
    const blocked = cfg.via === "smtp" && /timeout|ETIMEDOUT|ENETUNREACH|ECONNREFUSED/i.test(err.message);
    return res.status(502).json({
      success: false,
      message: blocked
        ? "Couldn't reach the mail server. Your host may block SMTP (Render's free plan does); use RESEND_API_KEY instead."
        : `Sending failed: ${err.message}`,
    });
  }
  audit(req, "email.test");
  return res.json({ success: true, message: `Test email sent to ${cfg.receiver}.` });
});

exports.getAuditLog = handle("load activity", async (req, res) => {
  const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 100, 1), 500);
  const rows = await db.all("SELECT * FROM audit_log ORDER BY id DESC LIMIT ?", [limit]);
  return res.json({ success: true, data: rows.map((r) => ({ ...r, success: Boolean(r.success) })) });
});

// ==================== 1. INTRO ====================
const PROFILE_SPEC = {
  greeting: { check: t(100) },
  name: { check: t(150), required: true },
  subtitle: { check: t(255) },
  subtitle_suffix: { check: t(255) },
  description: { check: t(2000) },
  cv_url: { check: v.url },
  show_robot: { check: v.bool },
  show_stars: { check: v.bool },
};

exports.updateSiteProfile = handle("update intro", async (req, res) => {
  const fields = v.pick(req.body, PROFILE_SPEC, { partial: true });
  const { sql, values } = setClause(fields, { updated_at: now() });
  await db.transaction(async (tx) => {
    await tx.run("INSERT INTO site_profile (id) VALUES (1) ON CONFLICT (id) DO NOTHING");
    await tx.run(`UPDATE site_profile SET ${sql} WHERE id = 1`, values);
  });
  audit(req, "intro.update", { target: Object.keys(fields).join(",") });
  return res.json({ success: true, message: "Intro saved", data: await content.getProfile() });
});

// ==================== 2. ABOUT ====================
const pillars = (value, field) => {
  if (!Array.isArray(value) || value.length > 12) throw new v.ValidationError(`${field} must be a list of at most 12 items`);
  return JSON.stringify(
    value.map((p, i) => {
      if (!p || typeof p !== "object") throw new v.ValidationError(`${field}[${i + 1}] is invalid`);
      return {
        id: Number.isInteger(p.id) ? p.id : i + 1,
        title: v.text(p.title ?? "", `${field}[${i + 1}].title`, 120),
        description: v.text(p.description ?? "", `${field}[${i + 1}].description`, 600),
        icon: v.text(p.icon ?? "", `${field}[${i + 1}].icon`, 40),
      };
    })
  );
};

const ABOUT_SPEC = {
  title: { check: t(100) },
  profile_image: { check: v.url },
  name: { check: t(150) },
  role: { check: t(255) },
  affiliation: { check: t(255) },
  core_focus: { check: t(255) },
  location: { check: t(255) },
  paragraphs: { check: (x, f) => JSON.stringify(v.stringArray(x, f, { maxItems: 10, maxLength: 3000 })) },
  pillars: { check: pillars },
  timeline_link_text: { check: t(255) },
  contact_button_text: { check: t(100) },
};

exports.updateAbout = handle("update about", async (req, res) => {
  const fields = v.pick(req.body, ABOUT_SPEC, { partial: true });
  const { sql, values } = setClause(fields, { updated_at: now() });
  await db.transaction(async (tx) => {
    await tx.run("INSERT INTO about_section (id) VALUES (1) ON CONFLICT (id) DO NOTHING");
    await tx.run(`UPDATE about_section SET ${sql} WHERE id = 1`, values);
  });
  audit(req, "about.update", { target: Object.keys(fields).join(",") });
  return res.json({ success: true, message: "About section saved", data: await content.getAbout() });
});

// ==================== 3. PROJECTS ====================
const PROJECT_SPEC = {
  category: { check: t(50), default: "Software" },
  name: { check: t(255), required: true },
  image: { check: v.url, default: "" },
  video: { check: v.url, default: "" },
  github: { check: v.url, default: "" },
  website: { check: v.url, default: "" },
  medium: { check: v.url, default: "" },
  tableau: { check: v.url, default: "" },
  dataset: { check: v.url, default: "" },
  tags: { check: (x, f) => JSON.stringify(v.stringArray(x, f, { maxItems: 20, maxLength: 50 })), default: "[]" },
  sort_order: { check: v.int, default: 0 },
};

function cleanFiles(files) {
  if (!Array.isArray(files)) throw new v.ValidationError("files must be a list");
  if (files.length > 20) throw new v.ValidationError("A project can have at most 20 files");
  return files.map((f, i) => {
    if (!f || typeof f !== "object") throw new v.ValidationError(`files[${i + 1}] is invalid`);
    return {
      name: v.text(f.name ?? "", `files[${i + 1}].name`, 255).trim() || `file_${i + 1}`,
      type: v.text(f.type ?? "info", `files[${i + 1}].type`, 50) || "info",
      content: v.text(f.content ?? "", `files[${i + 1}].content`, 200000),
      language: v.text(f.language ?? "markdown", `files[${i + 1}].language`, 100) || "markdown",
      sort_order: f.sort_order !== undefined && f.sort_order !== null && f.sort_order !== "" ? v.int(f.sort_order, "sort_order") : i + 1,
    };
  });
}

const replaceFiles = async (tx, projectId, files) => {
  await tx.run("DELETE FROM project_files WHERE project_id = ?", [projectId]);
  for (const f of files) {
    await tx.run(
      "INSERT INTO project_files (project_id, name, type, content, language, sort_order) VALUES (?, ?, ?, ?, ?, ?)",
      [projectId, f.name, f.type, f.content, f.language, f.sort_order]
    );
  }
};

// Older clients send video_url instead of video.
const normaliseProjectBody = (body) =>
  body && typeof body === "object" && body.video === undefined && body.video_url !== undefined
    ? { ...body, video: body.video_url }
    : body;

exports.getProjects = handle("load projects", async (req, res) => res.json({ success: true, data: await content.listProjects() }));

exports.createProject = handle("create project", async (req, res) => {
  const body = normaliseProjectBody(req.body);
  const fields = v.pick(body, PROJECT_SPEC);
  const files = body.files !== undefined ? cleanFiles(body.files) : [];
  const keys = Object.keys(fields);
  const id = await db.transaction(async (tx) => {
    const { lastInsertRowid } = await tx.insert(
      `INSERT INTO projects (${keys.join(", ")}) VALUES (${keys.map(() => "?").join(", ")})`,
      keys.map((k) => fields[k])
    );
    await replaceFiles(tx, lastInsertRowid, files);
    return lastInsertRowid;
  });
  audit(req, "project.create", { target: `${id}: ${fields.name}` });
  return res.status(201).json({ success: true, message: "Project created", data: await content.getProject(id) });
});

exports.updateProject = handle("update project", async (req, res) => {
  const id = parseId(req.params.id);
  const body = normaliseProjectBody(req.body);
  const fields = v.pick(body, PROJECT_SPEC, { partial: true });
  const files = body.files !== undefined ? cleanFiles(body.files) : null;
  const { sql, values } = setClause(fields, { updated_at: now() });
  const found = await db.transaction(async (tx) => {
    if (!(await tx.get("SELECT id FROM projects WHERE id = ?", [id]))) return false;
    await tx.run(`UPDATE projects SET ${sql} WHERE id = ?`, [...values, id]);
    if (files) await replaceFiles(tx, id, files);
    return true;
  });
  if (!found) return notFound(res, "Project");
  audit(req, "project.update", { target: id });
  return res.json({ success: true, message: "Project saved", data: await content.getProject(id) });
});

exports.reorderProjects = handle("reorder projects", async (req, res) => {
  const items = req.body?.items;
  if (!Array.isArray(items) || items.length > 500) throw new v.ValidationError("items must be a list");
  const order = items.map((item, i) => {
    const isObj = item && typeof item === "object";
    return {
      id: parseId(isObj ? item.id : item),
      sort: isObj && item.sort_order !== undefined ? v.int(item.sort_order, "sort_order") : i + 1,
    };
  });
  const stamp = now();
  await db.transaction(async (tx) => {
    for (const { id, sort } of order) {
      await tx.run("UPDATE projects SET sort_order = ?, updated_at = ? WHERE id = ?", [sort, stamp, id]);
    }
  });
  audit(req, "project.reorder", { target: `${order.length} items` });
  return res.json({ success: true, message: "Order saved" });
});

exports.deleteProject = handle("delete project", async (req, res) => {
  const id = parseId(req.params.id);
  const row = await db.get("SELECT name FROM projects WHERE id = ?", [id]);
  if (!row) return notFound(res, "Project");
  await db.run("DELETE FROM projects WHERE id = ?", [id]); // project_files cascade
  audit(req, "project.delete", { target: `${id}: ${row.name}` });
  return res.json({ success: true, message: "Project deleted" });
});

// ==================== GENERIC LIST CRUD (experience, timeline, tech stack) ====================
function listCrud({ table, label, auditKey, spec }) {
  return {
    list: handle(`load ${label}`, async (req, res) => res.json({ success: true, data: await content.listRows(table) })),

    create: handle(`create ${label}`, async (req, res) => {
      const fields = v.pick(req.body, spec);
      const keys = Object.keys(fields);
      const { lastInsertRowid } = await db.insert(
        `INSERT INTO ${table} (${keys.join(", ")}) VALUES (${keys.map(() => "?").join(", ")})`,
        keys.map((k) => fields[k])
      );
      audit(req, `${auditKey}.create`, { target: lastInsertRowid });
      return res.status(201).json({ success: true, message: `${label} created`, data: await content.getRow(table, lastInsertRowid) });
    }),

    update: handle(`update ${label}`, async (req, res) => {
      const id = parseId(req.params.id);
      const fields = v.pick(req.body, spec, { partial: true });
      const { sql, values } = setClause(fields, { updated_at: now() });
      const { changes } = await db.run(`UPDATE ${table} SET ${sql} WHERE id = ?`, [...values, id]);
      if (!changes) return notFound(res, label);
      audit(req, `${auditKey}.update`, { target: id });
      return res.json({ success: true, message: `${label} saved`, data: await content.getRow(table, id) });
    }),

    remove: handle(`delete ${label}`, async (req, res) => {
      const id = parseId(req.params.id);
      const { changes } = await db.run(`DELETE FROM ${table} WHERE id = ?`, [id]);
      if (!changes) return notFound(res, label);
      audit(req, `${auditKey}.delete`, { target: id });
      return res.json({ success: true, message: `${label} deleted` });
    }),
  };
}

const experienceCrud = listCrud({
  table: "experiences",
  label: "Experience",
  auditKey: "experience",
  spec: {
    company: { check: t(255), required: true },
    job_title: { check: t(255), required: true },
    duration: { check: t(100), required: true },
    descriptions: { check: (x, f) => JSON.stringify(v.stringArray(x, f, { maxItems: 30, maxLength: 1500 })), default: "[]" },
    sort_order: { check: v.int, default: 0 },
  },
});
exports.getExperiences = experienceCrud.list;
exports.createExperience = experienceCrud.create;
exports.updateExperience = experienceCrud.update;
exports.deleteExperience = experienceCrud.remove;

// Git-style branch names: lowercase letters, digits and dashes ("campus", "ms-thesis").
// Git-style branch names ("campus", "ms-thesis"). A merge milestone may list several,
// comma-separated ("campus,research"); the first owns its grouped sub-commits.
const branchName = (value, field) => {
  const parts = v
    .text(value, field, 120)
    .toLowerCase()
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length === 0) return null;
  if (parts.length > 4) throw new v.ValidationError(`${field} can list at most 4 branches`);
  for (const p of parts) {
    if (!/^[a-z0-9][a-z0-9-]{0,39}$/.test(p)) throw new v.ValidationError(`${field} may only use letters, numbers and dashes`);
  }
  return [...new Set(parts)].join(",");
};

// Sub-commits grouped under a milestone: [{ label, items: [{ lead, text }] }]
const timelineDetails = (value, field) => {
  if (!Array.isArray(value) || value.length > 8) throw new v.ValidationError(`${field} must be a list of at most 8 groups`);
  return JSON.stringify(
    value.map((g, i) => {
      if (!g || typeof g !== "object" || !Array.isArray(g.items) || g.items.length > 12) {
        throw new v.ValidationError(`${field} group ${i + 1} is invalid`);
      }
      return {
        label: v.text(g.label ?? "", `${field} group ${i + 1} label`, 60).trim(),
        items: g.items.map((it, j) => ({
          lead: v.text(it?.lead ?? "", `${field} group ${i + 1} item ${j + 1} lead`, 80).trim(),
          text: v.text(it?.text ?? "", `${field} group ${i + 1} item ${j + 1}`, 400).trim(),
        })),
      };
    })
  );
};

const timelineCrud = listCrud({
  table: "timeline_events",
  label: "Milestone",
  auditKey: "timeline",
  spec: {
    title: { check: t(255), required: true },
    description: { check: t(2000), required: true },
    year: { check: t(100), required: true },
    type: { check: t(50), default: "startup" },
    branch: { check: branchName, default: null },
    branch_event: { check: v.oneOfOrEmpty(["checkout", "merge"]), default: null },
    details: { check: timelineDetails, default: "[]" },
    sort_order: { check: v.int, default: 0 },
  },
});
exports.getTimeline = timelineCrud.list;
exports.createTimelineEvent = timelineCrud.create;
exports.updateTimelineEvent = timelineCrud.update;
exports.deleteTimelineEvent = timelineCrud.remove;

const techStackCrud = listCrud({
  table: "tech_stack",
  label: "Tech tool",
  auditKey: "techstack",
  spec: {
    name: { check: t(100), required: true },
    category: { check: t(100), default: "General" },
    icon_name: { check: t(100), required: true },
    color: { check: v.color, default: "#64D98A" },
    sort_order: { check: v.int, default: 0 },
  },
});
exports.getTechStack = techStackCrud.list;
exports.createTechStackItem = techStackCrud.create;
exports.updateTechStackItem = techStackCrud.update;
exports.deleteTechStackItem = techStackCrud.remove;

// ==================== 7. MESSAGES ====================
exports.getMessages = handle("load messages", async (req, res) => {
  const rows = await db.all("SELECT id, name, email, message, is_read, created_at FROM contact_messages ORDER BY id DESC");
  return res.json({ success: true, data: rows.map((m) => ({ ...m, is_read: Boolean(m.is_read) })) });
});

exports.markMessageRead = handle("update message", async (req, res) => {
  const id = parseId(req.params.id);
  const isRead = req.body?.is_read !== false;
  const { changes } = await db.run("UPDATE contact_messages SET is_read = ? WHERE id = ?", [isRead ? 1 : 0, id]);
  if (!changes) return notFound(res, "Message");
  return res.json({ success: true, data: { id, is_read: isRead } });
});

exports.deleteMessage = handle("delete message", async (req, res) => {
  const id = parseId(req.params.id);
  const { changes } = await db.run("DELETE FROM contact_messages WHERE id = ?", [id]);
  if (!changes) return notFound(res, "Message");
  audit(req, "message.delete", { target: id });
  return res.json({ success: true, message: "Message deleted" });
});

// ==================== 8. SETTINGS ====================
exports.getSettings = handle("load settings", async (req, res) => res.json({ success: true, data: await content.getSettings() }));

exports.updateSettings = handle("save settings", async (req, res) => {
  const { settings } = req.body || {};
  if (!settings || typeof settings !== "object" || Array.isArray(settings)) {
    throw new v.ValidationError("Expected { settings: { key: value } }");
  }
  const entries = Object.entries(settings);
  if (entries.length > 20) throw new v.ValidationError("Too many settings");
  const cleaned = entries.map(([key, value]) => {
    if (!/^[a-zA-Z][a-zA-Z0-9_]{0,39}$/.test(key)) throw new v.ValidationError(`Invalid setting name: ${key}`);
    return [key, v.settingsValue(value, key)];
  });
  const stamp = now();
  await db.transaction(async (tx) => {
    for (const [k, val] of cleaned) {
      await tx.run(
        `INSERT INTO site_settings (setting_key, setting_value, updated_at) VALUES (?, ?, ?)
         ON CONFLICT (setting_key) DO UPDATE SET setting_value = excluded.setting_value, updated_at = excluded.updated_at`,
        [k, val, stamp]
      );
    }
  });
  audit(req, "settings.update", { target: cleaned.map(([k]) => k).join(",") });
  return res.json({ success: true, message: "Settings saved", data: await content.getSettings() });
});
