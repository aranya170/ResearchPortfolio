const crypto = require("crypto");
const jwt = require("jsonwebtoken");
const path = require("path");
require("dotenv").config({ path: path.join(__dirname, "../.env") });
const db = require("../config/db");

// Never fall back to a hardcoded secret: anyone reading the repo could forge admin tokens.
// In development a random per-process secret is used (sessions reset on restart).
let JWT_SECRET = process.env.JWT_SECRET;
const WEAK_SECRET = /your|change|secret_key|example|placeholder/i;
if (!JWT_SECRET || JWT_SECRET.length < 32 || WEAK_SECRET.test(JWT_SECRET)) {
  if (process.env.NODE_ENV === "production") {
    throw new Error("JWT_SECRET must be a random string of at least 32 characters in production.");
  }
  console.warn("⚠️  JWT_SECRET missing or weak; using a random development secret.");
  JWT_SECRET = crypto.randomBytes(48).toString("hex");
}

const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || "2h";
const JWT_OPTIONS = { issuer: "portfolio-api", audience: "portfolio-admin" };

const findUser = (id) => db.get("SELECT id, username, email, token_version FROM admin_users WHERE id = ?", [id]);

function signToken(user) {
  return jwt.sign({ sub: String(user.id), tv: user.token_version }, JWT_SECRET, {
    ...JWT_OPTIONS,
    algorithm: "HS256",
    expiresIn: JWT_EXPIRES_IN,
    jwtid: crypto.randomUUID(),
  });
}

// Verifies the bearer token AND that the account still exists with the same token version,
// so logout, password changes and deleted accounts revoke sessions immediately.
async function authenticateToken(req, res, next) {
  const header = req.get("authorization") || "";
  const [scheme, token] = header.split(" ");
  if (scheme !== "Bearer" || !token) {
    return res.status(401).json({ success: false, message: "Authentication required" });
  }

  let payload;
  try {
    payload = jwt.verify(token, JWT_SECRET, { ...JWT_OPTIONS, algorithms: ["HS256"] });
  } catch {
    return res.status(401).json({ success: false, message: "Session expired. Please sign in again." });
  }

  let user;
  try {
    user = await findUser(Number(payload.sub));
  } catch (err) {
    console.error("Auth lookup failed:", err.message);
    return res.status(503).json({ success: false, message: "Service temporarily unavailable" });
  }
  if (!user || user.token_version !== payload.tv) {
    return res.status(401).json({ success: false, message: "Session expired. Please sign in again." });
  }

  req.user = { id: user.id, username: user.username, email: user.email };
  req.tokenExp = payload.exp;
  next();
}

module.exports = { authenticateToken, signToken, JWT_EXPIRES_IN };
