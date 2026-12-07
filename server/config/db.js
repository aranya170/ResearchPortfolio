const path = require("path");
const fs = require("fs");
const Database = require("better-sqlite3");
require("dotenv").config({ path: path.join(__dirname, "../.env") });

// The database file lives outside the repo's tracked files (server/data is git-ignored).
// On a host with a persistent disk, point DB_PATH at a file on that disk.
const DB_PATH = path.resolve(process.env.DB_PATH || path.join(__dirname, "../data/portfolio.db"));
fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });

const db = new Database(DB_PATH);
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");
db.pragma("busy_timeout = 5000");
db.pragma("synchronous = NORMAL");
// Apply the (idempotent) schema immediately so modules can prepare statements at load time.
db.exec(fs.readFileSync(path.join(__dirname, "../db/schema.sql"), "utf8"));

// Columns added after a table was first created. CREATE TABLE IF NOT EXISTS leaves existing
// tables alone, so add any that are missing (each ALTER is a no-op once applied).
const MIGRATIONS = {
  timeline_events: {
    branch: "TEXT",
    branch_event: "TEXT",
    details: "TEXT NOT NULL DEFAULT '[]'",
  },
};
for (const [table, columns] of Object.entries(MIGRATIONS)) {
  const existing = new Set(db.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name));
  for (const [column, type] of Object.entries(columns)) {
    if (!existing.has(column)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`);
  }
}

const now = () => new Date().toISOString();

// JSON columns are TEXT in SQLite; parse them back into arrays/objects for the API.
function parseJson(value, fallback) {
  if (value === null || value === undefined) return fallback;
  if (typeof value !== "string") return value;
  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
}

function getStatus() {
  // WAL mode keeps recent writes in the -wal file until checkpoint, so count both.
  let sizeBytes = 0;
  for (const file of [DB_PATH, `${DB_PATH}-wal`]) {
    try {
      sizeBytes += fs.statSync(file).size;
    } catch {
      /* not created yet */
    }
  }
  return {
    engine: "SQLite",
    version: db.prepare("SELECT sqlite_version() AS v").get().v,
    file: path.basename(DB_PATH),
    sizeBytes,
    journalMode: db.pragma("journal_mode", { simple: true }),
  };
}

function close() {
  try {
    db.close();
  } catch {
    /* already closed */
  }
}

module.exports = { db, DB_PATH, now, parseJson, getStatus, close };
