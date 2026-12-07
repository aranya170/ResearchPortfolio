// Integration tests against a throwaway SQLite file. Run: npm test
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const os = require("os");
const path = require("path");
const fs = require("fs");

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "portfolio-test-"));
process.env.DB_PATH = path.join(tmp, "pglite");
// Never let a DATABASE_URL from a local .env point the tests at a real database.
process.env.DATABASE_URL = "";
process.env.NODE_ENV = "test";
process.env.JWT_SECRET = "t".repeat(20) + require("crypto").randomBytes(24).toString("hex");
process.env.ADMIN_USERNAME = "owner";
process.env.ADMIN_EMAIL = "owner@example.com";
process.env.ADMIN_PASSWORD = "correct horse battery staple";
// Empty (not deleted) so dotenv cannot fill them from a local .env and send real mail.
for (const k of ["GMAIL_USER", "GMAIL_PASS", "SMTP_HOST", "SMTP_USER", "SMTP_PASS"]) process.env[k] = "";

const { app } = require("../server");
const { initDatabase } = require("../db/initDb");
const { close } = require("../config/db");

let server;
let base;
let token;

const call = async (method, url, body, auth = token) => {
  const res = await fetch(base + url, {
    method,
    headers: { "Content-Type": "application/json", ...(auth ? { Authorization: `Bearer ${auth}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, body: await res.json().catch(() => null), headers: res.headers };
};

before(async () => {
  await initDatabase(false);
  server = app.listen(0);
  base = `http://127.0.0.1:${server.address().port}/api`;
});

after(() => {
  server.close();
  close();
  // Windows can keep the SQLite file locked for a moment after close; a leftover temp dir is harmless.
  try {
    fs.rmSync(tmp, { recursive: true, force: true });
  } catch {
    /* ignore */
  }
});

test("public portfolio payload is seeded", async () => {
  const { status, body } = await call("GET", "/portfolio", undefined, null);
  assert.equal(status, 200);
  assert.equal(body.data.siteProfile.name, "Aranya Kishor Das");
  assert.ok(Object.values(body.data.projects).flat().length > 0);
  assert.ok(Array.isArray(body.data.about.paragraphs));
});

test("there is no public registration route", async () => {
  const { status } = await call("POST", "/auth/register", { username: "x", email: "x@x.io", password: "aaaaaaaaaaaaaa" }, null);
  assert.equal(status, 404);
});

test("admin routes reject missing and forged tokens", async () => {
  assert.equal((await call("PUT", "/admin/intro", { name: "pwned" }, null)).status, 401);
  const jwt = require("jsonwebtoken");
  const forged = jwt.sign({ sub: "1", tv: 0 }, "aranya_super_secret_jwt_key_2026", { issuer: "portfolio-api", audience: "portfolio-admin" });
  assert.equal((await call("PUT", "/admin/intro", { name: "pwned" }, forged)).status, 401);
  const none = jwt.sign({ sub: "1", tv: 0 }, null, { algorithm: "none" });
  assert.equal((await call("PUT", "/admin/intro", { name: "pwned" }, none)).status, 401);
});

test("login works and wrong passwords fail generically", async () => {
  const bad = await call("POST", "/auth/login", { username: "owner", password: "nope" }, null);
  assert.equal(bad.status, 401);
  const unknown = await call("POST", "/auth/login", { username: "ghost", password: "nope" }, null);
  assert.equal(unknown.body.message, bad.body.message);
  const ok = await call("POST", "/auth/login", { username: "owner", password: process.env.ADMIN_PASSWORD }, null);
  assert.equal(ok.status, 200);
  token = ok.body.token;
  assert.ok(token);
});

test("admin writes are validated", async () => {
  const onion = await call("PUT", "/admin/intro", { cv_url: "http://abc.onion/x" });
  assert.equal(onion.status, 400);
  const js = await call("PUT", "/admin/intro", { cv_url: "javascript:alert(1)" });
  assert.equal(js.status, 400);
  const tooLong = await call("PUT", "/admin/intro", { name: "x".repeat(500) });
  assert.equal(tooLong.status, 400);
  const blank = await call("PUT", "/admin/intro", { name: "  " });
  assert.equal(blank.status, 400);
  const ok = await call("PUT", "/admin/intro", { greeting: "Hello, I'm", cv_url: "/assets/My_CV.pdf", show_robot: false, unknown: "dropped" });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.data.greeting, "Hello, I'm");
  assert.equal(ok.body.data.show_robot, false);
  assert.equal(ok.body.data.unknown, undefined);
});

test("project CRUD round-trips with files and tags", async () => {
  const created = await call("POST", "/admin/projects", {
    name: "Test Project",
    category: "Software",
    tags: ["a", "b"],
    github: "https://github.com/x/y",
    files: [{ name: "README.md", content: "hi" }],
  });
  assert.equal(created.status, 201);
  const id = created.body.data.id;
  assert.deepEqual(created.body.data.tags, ["a", "b"]);
  assert.equal(created.body.data.files.length, 1);

  const updated = await call("PUT", `/admin/projects/${id}`, { name: "Renamed", files: [] });
  assert.equal(updated.body.data.name, "Renamed");
  assert.equal(updated.body.data.github, "https://github.com/x/y");
  assert.equal(updated.body.data.files.length, 0);

  assert.equal((await call("DELETE", `/admin/projects/${id}`)).status, 200);
  assert.equal((await call("DELETE", `/admin/projects/${id}`)).status, 404);
});

test("experience, timeline and tech stack CRUD", async () => {
  const exp = await call("POST", "/admin/experiences", { company: "Co", job_title: "Dev", duration: "2024", descriptions: ["did things"] });
  assert.equal(exp.status, 201);
  assert.deepEqual(exp.body.data.descriptions, ["did things"]);
  assert.equal((await call("POST", "/admin/experiences", { company: "Co" })).status, 400);

  const tl = await call("POST", "/admin/timeline", { title: "T", description: "D", year: "2020" });
  assert.equal(tl.status, 201);
  const tech = await call("POST", "/admin/techstack", { name: "Rust", icon_name: "SiRust", color: "red;}" });
  assert.equal(tech.status, 400);
});

test("timeline milestones carry branch metadata and grouped sub-commits", async () => {
  const ok = await call("POST", "/admin/timeline", {
    title: "Graduated",
    description: "merged",
    year: "2026",
    branch: "Campus",
    branch_event: "merge",
    details: [{ label: "Research", items: [{ lead: "RoboNeT", text: "repo" }] }],
  });
  assert.equal(ok.status, 201);
  assert.equal(ok.body.data.branch, "campus");
  assert.equal(ok.body.data.branch_event, "merge");
  assert.deepEqual(ok.body.data.details, [{ label: "Research", items: [{ lead: "RoboNeT", text: "repo" }] }]);

  const cleared = await call("PUT", `/admin/timeline/${ok.body.data.id}`, { branch: "", branch_event: "" });
  assert.equal(cleared.body.data.branch, null);
  assert.equal(cleared.body.data.branch_event, null);

  assert.equal((await call("POST", "/admin/timeline", { title: "x", description: "y", year: "1", branch_event: "rebase" })).status, 400);
  assert.equal((await call("POST", "/admin/timeline", { title: "x", description: "y", year: "1", branch: "bad name!" })).status, 400);
  assert.equal(
    (await call("POST", "/admin/timeline", { title: "x", description: "y", year: "1", details: [{ label: "L", items: [{ text: "see http://x.onion" }] }] })).status,
    400
  );

  const pub = await call("GET", "/portfolio", undefined, null);
  const merged = pub.body.data.timeline.find((t) => t.branch_event === "merge" && t.details.length === 4);
  assert.ok(merged, "seeded campus merge milestone with 4 groups");
});

test("settings reject dangerous links", async () => {
  assert.equal((await call("PUT", "/admin/settings", { settings: { socials: { github: "javascript:alert(1)" } } })).status, 400);
  const ok = await call("PUT", "/admin/settings", { settings: { socials: { github: "https://github.com/me", email: "me@example.com" } } });
  assert.equal(ok.status, 200);
});

test("contact form stores messages; honeypot is silently dropped", async () => {
  const before = (await call("GET", "/admin/messages")).body.data.length;
  assert.equal((await call("POST", "/contact", { name: "A", email: "a@b.co", message: "hi" }, null)).status, 200);
  assert.equal((await call("POST", "/contact", { name: "Bot", email: "a@b.co", message: "spam", website: "x" }, null)).status, 200);
  assert.equal((await call("POST", "/contact", { name: "A", email: "bad", message: "hi" }, null)).status, 400);
  assert.equal((await call("GET", "/admin/messages")).body.data.length, before + 1);
});

test("uploads are stored in the database and served back inert", async () => {
  const png = Buffer.from(
    "89504e470d0a1a0a0000000d4948445200000001000000010806000000" + "1f15c4890000000d49444154789c6360000002000154a24f5d0000000049454e44ae426082",
    "hex"
  );
  const form = new FormData();
  form.append("file", new Blob([png], { type: "image/png" }), "pixel.png");
  const up = await fetch(base + "/admin/upload", { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: form });
  const body = await up.json();
  assert.equal(up.status, 200, JSON.stringify(body));
  assert.match(body.url, /^\/uploads\/\d+_[0-9a-f]{8}_pixel\.png$/);

  const served = await fetch(base.replace(/\/api$/, "") + body.url);
  assert.equal(served.status, 200);
  assert.equal(served.headers.get("content-type"), "image/png");
  assert.equal(served.headers.get("x-content-type-options"), "nosniff");
  assert.deepEqual(Buffer.from(await served.arrayBuffer()), png);

  // A PNG extension on non-PNG bytes is refused
  const fake = new FormData();
  fake.append("file", new Blob([Buffer.from("<script>alert(1)</script>")], { type: "image/png" }), "evil.png");
  const bad = await fetch(base + "/admin/upload", { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: fake });
  assert.equal(bad.status, 400);

  // Images bundled in public/uploads are seeded into the database on start
  const seeded = await fetch(base.replace(/\/api$/, "") + "/uploads/1787602370811_Screenshot_2026-08-25_020002.png");
  assert.equal(seeded.status, 200);
});

test("email goes through Resend's HTTPS API (works where SMTP is blocked)", async () => {
  const realFetch = globalThis.fetch;
  const sent = [];
  globalThis.fetch = async (url, init) => {
    if (String(url).startsWith("https://api.resend.com/")) {
      sent.push({ auth: init.headers.Authorization, body: JSON.parse(init.body) });
      return new Response(JSON.stringify({ id: "test-id" }), { status: 200, headers: { "Content-Type": "application/json" } });
    }
    return realFetch(url, init);
  };
  process.env.RESEND_API_KEY = "re_test_key";
  process.env.RECEIVER_EMAIL = "owner@example.com";
  try {
    const t = await call("POST", "/admin/test-email");
    assert.equal(t.status, 200, JSON.stringify(t.body));
    assert.equal(sent.length, 1);
    assert.equal(sent[0].auth, "Bearer re_test_key");
    assert.deepEqual(sent[0].body.to, ["owner@example.com"]);
    assert.match(sent[0].body.from, /^Portfolio System <onboarding@resend\.dev>$/);

    await call("POST", "/contact", { name: "Visitor", email: "visitor@example.com", message: "Hello there" }, null);
    await new Promise((r) => setTimeout(r, 50)); // notification is sent in the background
    assert.equal(sent.length, 2);
    assert.equal(sent[1].body.reply_to, "visitor@example.com");
    assert.match(sent[1].body.html, /Hello there/);
  } finally {
    globalThis.fetch = realFetch;
    process.env.RESEND_API_KEY = "";
    process.env.RECEIVER_EMAIL = "";
  }
});

test("reset requires the password", async () => {
  assert.equal((await call("POST", "/admin/reseed", { password: "wrong" })).status, 403);
});

test("activity log records logins and writes", async () => {
  const { body } = await call("GET", "/admin/activity");
  const actions = body.data.map((r) => r.action);
  assert.ok(actions.includes("login.failed"));
  assert.ok(actions.includes("login.success"));
  assert.ok(actions.includes("intro.update"));
});

test("logout revokes the token", async () => {
  assert.equal((await call("POST", "/auth/logout")).status, 200);
  assert.equal((await call("GET", "/auth/me")).status, 401);
});

test("account locks after repeated failures", async () => {
  for (let i = 0; i < 5; i++) await call("POST", "/auth/login", { username: "owner", password: `wrong-${i}` }, null);
  const locked = await call("POST", "/auth/login", { username: "owner", password: process.env.ADMIN_PASSWORD }, null);
  assert.ok(locked.status === 423 || locked.status === 429, `expected lock, got ${locked.status}`);
});
