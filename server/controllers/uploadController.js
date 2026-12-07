const crypto = require("crypto");
const multer = require("multer");
const path = require("path");
const fs = require("fs");
const db = require("../config/db");
const { audit } = require("../lib/audit");

// Uploads are stored in the database (uploads table), so they survive restarts on hosts
// without a persistent disk. Bundled demo videos stay in public/assets/hardware_videos.
const hardwareVideosDir = path.resolve(__dirname, "../../public/assets/hardware_videos");
const MAX_BYTES = 10 * 1024 * 1024;

// The declared extension and MIME type are attacker-controlled, so the file's own
// leading bytes must also match the type before anything is stored.
const TYPES = {
  jpg: { mime: "image/jpeg", sniff: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  jpeg: { mime: "image/jpeg", sniff: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  png: { mime: "image/png", sniff: (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  gif: { mime: "image/gif", sniff: (b) => b.subarray(0, 4).toString("latin1") === "GIF8" },
  webp: {
    mime: "image/webp",
    sniff: (b) => b.subarray(0, 4).toString("latin1") === "RIFF" && b.subarray(8, 12).toString("latin1") === "WEBP",
  },
  avif: { mime: "image/avif", sniff: (b) => b.subarray(4, 8).toString("latin1") === "ftyp" && /avi[fs]/.test(b.subarray(8, 12).toString("latin1")) },
  mp4: { mime: "video/mp4", sniff: (b) => b.subarray(4, 8).toString("latin1") === "ftyp" },
  webm: { mime: "video/webm", sniff: (b) => b.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3])) },
  pdf: { mime: "application/pdf", sniff: (b) => b.subarray(0, 5).toString("latin1") === "%PDF-" },
};

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_BYTES, files: 1, fields: 5 },
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase().slice(1);
    const type = TYPES[ext];
    if (type && type.mime === (file.mimetype || "").toLowerCase()) return cb(null, true);
    cb(new Error("Unsupported file type. Allowed: JPG, PNG, WebP, GIF, AVIF, MP4, WebM, PDF."));
  },
});

exports.uploadMiddleware = (req, res, next) => {
  upload.single("file")(req, res, (err) => {
    if (err instanceof multer.MulterError && err.code === "LIMIT_FILE_SIZE") {
      return res.status(413).json({ success: false, message: "File is too large. Maximum size is 10 MB." });
    }
    if (err) return res.status(400).json({ success: false, message: err.message || "Upload failed" });
    next();
  });
};

exports.handleUpload = async (req, res) => {
  if (!req.file) return res.status(400).json({ success: false, message: "No file uploaded" });

  const ext = path.extname(req.file.originalname).toLowerCase().slice(1);
  if (!TYPES[ext].sniff(req.file.buffer)) {
    audit(req, "upload.rejected", { target: req.file.originalname, success: false });
    return res.status(400).json({ success: false, message: "File contents do not match its type." });
  }

  const base = path
    .basename(req.file.originalname, path.extname(req.file.originalname))
    .replace(/[^a-zA-Z0-9_-]/g, "_")
    .slice(0, 60);
  const filename = `${Date.now()}_${crypto.randomBytes(4).toString("hex")}_${base}.${ext}`;
  try {
    await db.run("INSERT INTO uploads (name, mime, size, data) VALUES (?, ?, ?, ?)", [
      filename,
      TYPES[ext].mime,
      req.file.size,
      req.file.buffer,
    ]);
  } catch (err) {
    console.error("Store upload failed:", err);
    return res.status(500).json({ success: false, message: "Could not store the file" });
  }

  const url = `/uploads/${filename}`;
  audit(req, "upload", { target: filename });
  return res.json({
    success: true,
    message: "File uploaded",
    url,
    file: { url, name: req.file.originalname, filename, size: req.file.size, mimetype: TYPES[ext].mime },
  });
};

// GET /uploads/:name — serves a stored upload. Files are inert: no sniffing, no scripts,
// sandboxed if opened directly, and readable cross-origin (public images).
exports.serveUpload = async (req, res) => {
  const name = String(req.params.name || "");
  if (!/^[\w.-]{1,200}$/.test(name)) return res.status(404).end();
  try {
    const row = await db.get("SELECT mime, size, data FROM uploads WHERE name = ?", [name]);
    if (!row) return res.status(404).json({ success: false, message: "Not found" });
    res.set({
      "Content-Type": row.mime,
      "Content-Length": String(row.size),
      "Cache-Control": "public, max-age=604800, immutable",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; img-src 'self'; media-src 'self'; style-src 'unsafe-inline'; sandbox",
      "Access-Control-Allow-Origin": "*",
      "Cross-Origin-Resource-Policy": "cross-origin",
    });
    return res.end(Buffer.from(row.data));
  } catch (err) {
    console.error("Serve upload failed:", err);
    return res.status(500).end();
  }
};

exports.getAvailableVideos = async (req, res) => {
  try {
    const bundled = fs.existsSync(hardwareVideosDir)
      ? fs
          .readdirSync(hardwareVideosDir)
          .filter((f) => /\.(mp4|webm)$/i.test(f))
          .map((file) => ({
            name: file,
            label: `Hardware video: ${file}`,
            url: `/assets/hardware_videos/${file}`,
            folder: "hardware_videos",
            size: fs.statSync(path.join(hardwareVideosDir, file)).size,
          }))
      : [];
    const uploaded = (await db.all("SELECT name, size FROM uploads WHERE mime LIKE 'video/%' ORDER BY created_at DESC")).map((r) => ({
      name: r.name,
      label: `Uploaded: ${r.name}`,
      url: `/uploads/${r.name}`,
      folder: "uploads",
      size: r.size,
    }));
    return res.json({ success: true, data: [...bundled, ...uploaded] });
  } catch (err) {
    console.error("List videos error:", err);
    return res.status(500).json({ success: false, message: "Failed to list video assets" });
  }
};
