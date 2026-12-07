const path = require("path");
const fs = require("fs");
require("dotenv").config({ path: path.join(__dirname, "../.env") });

// Production: Neon (or any PostgreSQL) via DATABASE_URL.
// Development and tests: PGlite, an embedded PostgreSQL stored in DB_PATH (default server/data/pglite),
// so the same SQL runs everywhere without installing a database server.
const DATABASE_URL = (process.env.DATABASE_URL || "").trim();
const DB_PATH = path.resolve(process.env.DB_PATH || path.join(__dirname, "../data/pglite"));
const isRemote = Boolean(DATABASE_URL);

let driver = null; // { query(sql, params) -> {rows, count}, transaction(fn), close() }

function makeDriver() {
  if (isRemote) {
    const { Pool } = require("pg");
    const url = new URL(DATABASE_URL);
    url.searchParams.delete("sslmode"); // pg would let it override the strict TLS settings below
    url.searchParams.delete("channel_binding");
    const pool = new Pool({
      connectionString: url.toString(),
      ssl: { rejectUnauthorized: true },
      max: 5,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 15000,
    });
    pool.on("error", (err) => console.error("PostgreSQL pool error:", err.message));
    const wrap = (exec) => async (sql, params) => {
      const r = await exec.query(sql, params);
      return { rows: r.rows, count: r.rowCount ?? 0 };
    };
    return {
      query: wrap(pool),
      async transaction(fn) {
        const client = await pool.connect();
        try {
          await client.query("BEGIN");
          const result = await fn(wrap(client));
          await client.query("COMMIT");
          return result;
        } catch (err) {
          await client.query("ROLLBACK").catch(() => {});
          throw err;
        } finally {
          client.release();
        }
      },
      close: () => pool.end(),
    };
  }

  const { PGlite } = require("@electric-sql/pglite");
  fs.mkdirSync(DB_PATH, { recursive: true });
  const pg = new PGlite(DB_PATH);
  const wrap = (exec) => async (sql, params) => {
    const r = await exec.query(sql, params);
    return { rows: r.rows, count: r.affectedRows ?? 0 };
  };
  return {
    query: wrap(pg),
    transaction: (fn) => pg.transaction((tx) => fn(wrap(tx))),
    close: () => pg.close(),
  };
}

function getDriver() {
  if (!driver) driver = makeDriver();
  return driver;
}

// Queries are written with "?" placeholders; PostgreSQL wants $1, $2, …
// (None of the SQL in this codebase contains a literal "?".)
const toPg = (sql) => {
  let i = 0;
  return sql.replace(/\?/g, () => `$${++i}`);
};

// Binary columns come back as Buffer (pg) or Uint8Array (PGlite); normalise to Buffer.
const plain = (row) => {
  if (!row) return null;
  const out = {};
  for (const [k, v] of Object.entries(row)) out[k] = v instanceof Uint8Array && !Buffer.isBuffer(v) ? Buffer.from(v) : v;
  return out;
};

function helpers(query) {
  return {
    all: async (sql, args = []) => (await query(toPg(sql), args)).rows.map(plain),
    get: async (sql, args = []) => plain((await query(toPg(sql), args)).rows[0]),
    run: async (sql, args = []) => ({ changes: (await query(toPg(sql), args)).count }),
    // INSERT that returns the new row's id
    insert: async (sql, args = []) => {
      const { rows } = await query(`${toPg(sql)} RETURNING id`, args);
      return { lastInsertRowid: rows[0]?.id ?? null };
    },
  };
}

const call = (name) => async (...args) => {
  await ready();
  return helpers(getDriver().query)[name](...args);
};

// Runs fn(tx) in a transaction; commits on success, rolls back on any error.
async function transaction(fn) {
  await ready();
  return getDriver().transaction((query) => fn(helpers(query)));
}

// Applies the idempotent schema once; every query path awaits this first.
let readyPromise = null;
function ready() {
  if (!readyPromise) {
    readyPromise = (async () => {
      const schema = fs.readFileSync(path.join(__dirname, "../db/schema.sql"), "utf8");
      // Run statement by statement (the schema has no semicolons inside strings or bodies).
      for (const stmt of schema.split(/;\s*$/m).map((s) => s.trim()).filter((s) => s && !/^(--[^\n]*\n?)+$/.test(s))) {
        await getDriver().query(stmt, []);
      }
    })().catch((err) => {
      readyPromise = null; // allow a retry on the next request, e.g. after a cold database wakes up
      throw err;
    });
  }
  return readyPromise;
}

const now = () => new Date().toISOString();

// JSON columns are TEXT; parse them back into arrays/objects for the API.
function parseJson(value, fallback) {
  if (value === null || value === undefined) return fallback;
  if (typeof value !== "string") return value;
  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
}

async function getStatus() {
  const row = await call("get")(
    "SELECT current_setting('server_version') AS version, pg_database_size(current_database())::bigint AS size"
  );
  return {
    engine: isRemote ? "PostgreSQL (Neon)" : "PostgreSQL (PGlite, local)",
    version: row?.version,
    file: isRemote ? new URL(DATABASE_URL).hostname : path.basename(DB_PATH),
    sizeBytes: Number(row?.size || 0),
  };
}

async function close() {
  if (!driver) return;
  const d = driver;
  driver = null;
  readyPromise = null;
  try {
    await d.close();
  } catch {
    /* already closed */
  }
}

module.exports = {
  all: call("all"),
  get: call("get"),
  run: call("run"),
  insert: call("insert"),
  transaction,
  ready,
  now,
  parseJson,
  getStatus,
  close,
  DB_PATH,
  isRemote,
};
