const path = require("path");
require("dotenv").config({ path: path.join(__dirname, ".env") });

const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");

const { initDatabase } = require("./db/initDb");
const { close: closeDb } = require("./config/db");
const { pruneAudit } = require("./lib/audit");
const { uploadsDir } = require("./controllers/uploadController");
const apiRoutes = require("./routes/api");

const app = express();
const PORT = process.env.PORT || 5000;
const isProd = process.env.NODE_ENV === "production";

app.disable("x-powered-by");
// Render terminates TLS in front of the app; trust exactly one proxy hop for req.ip.
app.set("trust proxy", 1);

// Security headers. The API serves JSON only, so the CSP can be fully locked down.
app.use(
  helmet({
    contentSecurityPolicy: { directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] } },
    crossOriginResourcePolicy: { policy: "cross-origin" }, // uploads are embedded by the frontend domain
    strictTransportSecurity: isProd ? { maxAge: 31536000, includeSubDomains: true } : false,
  })
);

// CORS: only the deployed frontends (plus localhost outside production) may call the API.
const allowedOrigins = new Set(
  [
    "https://aranyakishordas.vercel.app",
    "https://aranyaportfolio.web.app",
    "https://aranyaportfolio.firebaseapp.com",
    ...(process.env.FRONTEND_URL || "").split(",").map((o) => o.trim()),
  ].filter(Boolean)
);
const devOrigin = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;
app.use(
  cors({
    origin: (origin, cb) => cb(null, !origin || allowedOrigins.has(origin) || (!isProd && devOrigin.test(origin))),
    methods: ["GET", "POST", "PUT", "DELETE"],
    allowedHeaders: ["Content-Type", "Authorization"],
    maxAge: 600,
  })
);

// Rate limits
const limiter = (windowMs, limit, message, extra = {}) =>
  rateLimit({ windowMs, limit, standardHeaders: "draft-7", legacyHeaders: false, message: { success: false, message }, ...extra });

app.use("/api", limiter(15 * 60 * 1000, 300, "Too many requests. Please slow down."));
app.use("/api/auth/login", limiter(15 * 60 * 1000, 10, "Too many login attempts. Try again in 15 minutes."));
app.use("/api/contact", limiter(60 * 60 * 1000, 5, "Too many messages sent. Please try again later."));
app.use("/api/admin/upload", limiter(60 * 60 * 1000, 60, "Upload limit reached. Try again later."));

app.use(express.json({ limit: "1mb" }));

// Uploaded files are served inert: no sniffing, no scripts, sandboxed if opened directly.
app.use(
  "/uploads",
  express.static(uploadsDir, {
    dotfiles: "deny",
    index: false,
    setHeaders: (res) => {
      // Public images: allow cross-origin reads so the site can measure cover brightness
      res.setHeader("Access-Control-Allow-Origin", "*");
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("Content-Security-Policy", "default-src 'none'; img-src 'self'; media-src 'self'; style-src 'unsafe-inline'; sandbox");
      res.setHeader("Cache-Control", "public, max-age=604800, immutable");
    },
  })
);
app.use(
  "/assets",
  express.static(path.join(__dirname, "../public/assets"), {
    dotfiles: "deny",
    index: false,
    setHeaders: (res) => res.setHeader("Access-Control-Allow-Origin", "*"),
  })
);

app.use("/api", apiRoutes);

app.get("/", (req, res) => res.json({ name: "Portfolio API", status: "online", health: "/api/health" }));

// Unknown paths
app.use((req, res) => res.status(404).json({ success: false, message: "Not found" }));

// Last-resort error handler: malformed JSON, oversized bodies, anything unexpected.
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  if (err.type === "entity.parse.failed") return res.status(400).json({ success: false, message: "Malformed JSON body" });
  if (err.type === "entity.too.large") return res.status(413).json({ success: false, message: "Request body too large" });
  console.error("Unhandled error:", err);
  return res.status(500).json({ success: false, message: "Internal server error" });
});

async function start() {
  await initDatabase(false);
  pruneAudit();
  const server = app.listen(PORT, () => {
    console.log(`🚀 Portfolio API listening on http://localhost:${PORT} (${isProd ? "production" : "development"})`);
  });
  const shutdown = () => server.close(() => {
    closeDb();
    process.exit(0);
  });
  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);
}

if (require.main === module) {
  start().catch((err) => {
    console.error("Failed to start server:", err);
    process.exit(1);
  });
}

module.exports = { app, start };
