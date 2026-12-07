const path = require("path");
const fs = require("fs");
const { createClient } = require("@libsql/client");
require("dotenv").config({ path: path.join(__dirname, "../.env") });

// Production: a hosted Turso (libSQL) database, set with TURSO_DATABASE_URL + TURSO_AUTH_TOKEN.
// Development and tests: a plain local SQLite file (DB_PATH, default server/data/portfolio.db).
const REMOTE_URL = (process.env.TURSO_DATABASE_URL || "").trim();
const DB_PATH = path.resolve(process.env.DB_PATH || path.join(__dirname, "../data/portfolio.db"));
if (!REMOTE_URL) fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });

const client = createClient(
  REMOTE_URL
    ? { url: REMOTE_URL, authToken: process.env.TURSO_AUTH_TOKEN }
    : { url: `file:${DB_PATH.split(path.sep).join("/")}` }
);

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

// Small query helpers over any libSQL executor (the client or an open transaction).
const plain = (row) => (row ? { ...row } : null);
function helpers(exec) {
  const run = async (sql, args = []) => {
    const rs = await exec.execute({ sql, args });
    return { changes: rs.rowsAffected, lastInsertRowid: rs.lastInsertRowid === undefined ? null : Number(rs.lastInsertRowid) };
  };
  return {
    all: async (sql, args = []) => (await exec.execute({ sql, args })).rows.map(plain),
    get: async (sql, args = []) => plain((await exec.execute({ sql, args })).rows[0]),
    run,
  };
}

const base = helpers(client);

// Runs fn(tx) in a write transaction; commits on success, rolls back on any error.
async function transaction(fn) {
  const tx = await client.transaction("write");
  try {
    const result = await fn(helpers(tx));
    await tx.commit();
    return result;
  } catch (err) {
    await tx.rollback().catch(() => {});
    throw err;
  } finally {
    tx.close();
  }
}

// Columns added after a table was first created (CREATE TABLE IF NOT EXISTS leaves old tables alone).
const MIGRATIONS = {
  timeline_events: {
    branch: "TEXT",
    branch_event: "TEXT",
    details: "TEXT NOT NULL DEFAULT '[]'",
  },
};

// Applies the idempotent schema and migrations once; every query path awaits this first.
let readyPromise = null;
function ready() {
  if (!readyPromise) {
    readyPromise = (async () => {
      if (!REMOTE_URL) {
        await client.execute("PRAGMA journal_mode = WAL").catch(() => {});
        await client.execute("PRAGMA busy_timeout = 5000").catch(() => {});
      }
      await client.execute("PRAGMA foreign_keys = ON").catch(() => {});
      await client.executeMultiple(fs.readFileSync(path.join(__dirname, "../db/schema.sql"), "utf8"));
      for (const [table, columns] of Object.entries(MIGRATIONS)) {
        const existing = new Set((await base.all(`PRAGMA table_info(${table})`)).map((c) => c.name));
        for (const [column, type] of Object.entries(columns)) {
          if (!existing.has(column)) await client.execute(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`);
        }
      }
    })();
  }
  return readyPromise;
}

async function getStatus() {
  const version = (await base.get("SELECT sqlite_version() AS v"))?.v;
  let sizeBytes = 0;
  if (REMOTE_URL) {
    const pages = await base.get("PRAGMA page_count").catch(() => null);
    const size = await base.get("PRAGMA page_size").catch(() => null);
    if (pages && size) sizeBytes = Number(Object.values(pages)[0]) * Number(Object.values(size)[0]);
  } else {
    for (const file of [DB_PATH, `${DB_PATH}-wal`]) {
      try {
        sizeBytes += fs.statSync(file).size;
      } catch {
        /* not created yet */
      }
    }
  }
  return {
    engine: REMOTE_URL ? "Turso (libSQL)" : "SQLite",
    version,
    file: REMOTE_URL ? new URL(REMOTE_URL.replace(/^libsql:/, "https:")).hostname : path.basename(DB_PATH),
    sizeBytes,
  };
}

function close() {
  try {
    client.close();
  } catch {
    /* already closed */
  }
}

module.exports = {
  ...base,
  transaction,
  ready,
  now,
  parseJson,
  getStatus,
  close,
  DB_PATH,
  isRemote: Boolean(REMOTE_URL),
  client,
};
