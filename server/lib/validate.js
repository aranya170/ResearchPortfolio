// Field-level input validation for admin writes. Every admin endpoint whitelists its fields
// through a spec, so unknown keys are dropped and every value is type-, length- and scheme-checked.

// "cv_url" -> "CV URL", "files[2].name" -> "Files 2 name": error messages are shown to the admin.
function nice(message) {
  const space = message.indexOf(" ");
  if (space === -1) return message;
  const field = message
    .slice(0, space)
    .replace(/\[(\d+)\]\.?/g, " $1 ")
    .split(/[_\s]+/)
    .filter(Boolean)
    .map((w) => (["cv", "url", "id"].includes(w) ? w.toUpperCase() : w))
    .join(" ");
  return (field.charAt(0).toUpperCase() + field.slice(1) + message.slice(space)).replace(/\s+/g, " ");
}

class ValidationError extends Error {
  constructor(message) {
    super(nice(message));
    this.status = 400;
  }
}

// Control characters other than tab / newline / carriage return are never legitimate content.
const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;
const COLOR_RE = /^#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;

function text(value, field, max) {
  if (typeof value === "number") value = String(value);
  if (typeof value !== "string") throw new ValidationError(`${field} must be text`);
  const cleaned = value.replace(CONTROL_CHARS, "");
  if (cleaned.length > max) throw new ValidationError(`${field} must be ${max} characters or fewer`);
  // Tor hidden-service links are what the 2026 defacement injected; nothing on this site needs one.
  if (/\.onion\b/i.test(cleaned)) throw new ValidationError(`${field} contains a disallowed link`);
  return cleaned;
}

// Links may be site-relative ("/assets/x.pdf") or absolute http(s). Anything else
// (javascript:, data:, protocol-relative //host, other schemes) is rejected.
function url(value, field, max = 500) {
  const v = text(value, field, max).trim();
  if (v === "") return "";
  if (v.startsWith("/") && !v.startsWith("//") && !v.includes("\\")) return v;
  let parsed;
  try {
    parsed = new URL(v);
  } catch {
    throw new ValidationError(`${field} must be a site path starting with / or an http(s) URL`);
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new ValidationError(`${field} must use http or https`);
  }
  if (/\.onion$/i.test(parsed.hostname)) throw new ValidationError(`${field} points to a disallowed host`);
  return v;
}

function int(value, field) {
  const n = typeof value === "number" ? value : parseInt(value, 10);
  if (!Number.isInteger(n) || Math.abs(n) > 1e6) throw new ValidationError(`${field} must be a whole number`);
  return n;
}

function bool(value, field) {
  if (typeof value !== "boolean") throw new ValidationError(`${field} must be true or false`);
  return value ? 1 : 0;
}

function stringArray(value, field, { maxItems = 50, maxLength = 2000 } = {}) {
  if (!Array.isArray(value)) throw new ValidationError(`${field} must be a list`);
  if (value.length > maxItems) throw new ValidationError(`${field} can have at most ${maxItems} items`);
  return value.map((v, i) => text(v, `${field}[${i + 1}]`, maxLength));
}

function color(value, field) {
  const v = text(value, field, 9).trim();
  if (!COLOR_RE.test(v)) throw new ValidationError(`${field} must be a hex color like #64D98A`);
  return v;
}

function oneOf(values) {
  return (value, field) => {
    const v = text(value, field, 50).trim();
    if (!values.includes(v)) throw new ValidationError(`${field} must be one of: ${values.join(", ")}`);
    return v;
  };
}

/**
 * Picks and validates the fields of `body` described by `spec`.
 * spec: { field: { check: fn(value, field) => cleaned, required?: bool, default?: any } }
 * partial=true (updates): only fields present in body are returned.
 */
function pick(body, spec, { partial = false } = {}) {
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new ValidationError("Expected a JSON object");
  const out = {};
  for (const [field, rule] of Object.entries(spec)) {
    const raw = body[field];
    const blankRequired = rule.required && typeof raw === "string" && raw.trim() === "";
    if (blankRequired) throw new ValidationError(`${field} is required`);
    if (raw === undefined || raw === null) {
      if (!partial && rule.required) throw new ValidationError(`${field} is required`);
      if (!partial && rule.default !== undefined) out[field] = rule.default;
      continue;
    }
    out[field] = rule.check(raw, field);
  }
  return out;
}

// Generic JSON settings blob: bounded size and depth; every string that looks like a URL must be http(s)/mailto.
function settingsValue(value, key) {
  const serialized = JSON.stringify(value);
  if (serialized === undefined) throw new ValidationError(`Setting ${key} is not valid JSON`);
  if (serialized.length > 20000) throw new ValidationError(`Setting ${key} is too large`);
  const walk = (v, depth) => {
    if (depth > 5) throw new ValidationError(`Setting ${key} is nested too deeply`);
    if (typeof v === "string") {
      if (/^\s*[a-z][a-z0-9+.-]*:/i.test(v) && !/^\s*(https?|mailto):/i.test(v)) {
        throw new ValidationError(`Setting ${key} contains a disallowed link`);
      }
      if (/\.onion\b/i.test(v)) throw new ValidationError(`Setting ${key} contains a disallowed host`);
    } else if (v && typeof v === "object") {
      Object.values(v).forEach((child) => walk(child, depth + 1));
    }
  };
  walk(value, 0);
  return serialized;
}

// Like oneOf, but "" / null clear the value.
function oneOfOrEmpty(values) {
  return (value, field) => {
    if (value === "" || value === null) return null;
    return oneOf(values)(value, field);
  };
}

const t = (max) => (v, f) => text(v, f, max);

module.exports = { ValidationError, pick, text, url, int, bool, stringArray, color, oneOf, oneOfOrEmpty, settingsValue, t };
