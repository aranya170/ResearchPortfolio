const crypto = require("crypto");
const multer = require("multer");
const path = require("path");
const fs = require("fs");
const { audit } = require("../lib/audit");

const repoUploadsDir = path.resolve(__dirname, "../../public/uploads");
const uploadsDir = path.resolve(process.env.UPLOADS_DIR || repoUploadsDir);
const hardwareVideosDir = path.resolve(__dirname, "../../public/assets/hardware_videos");
fs.mkdirSync(uploadsDir, { recursive: true });

// When uploads live on a persistent disk (UPLOADS_DIR), copy over the images that ship with
// the repo so existing project covers keep working. Files already on the disk are never overwritten.
if (uploadsDir !== repoUploadsDir && fs.existsSync(repoUploadsDir)) {
  for (const name of fs.readdirSync(repoUploadsDir)) {
    const target = path.join(uploadsDir, name);
    if (!name.startsWith(".") && !fs.existsSync(target)) {
      try {
        fs.copyFileSync(path.join(repoUploadsDir, name), target);
      } catch (err) {
        console.warn(`Could not seed upload ${name}:`, err.message);
      }
    }
  }
}

const MAX_BYTES = 50 * 1024 * 1024;

// The declared extension and MIME type are attacker-controlled, so the file's own
// leading bytes must also match the type before anything is written to disk.
const TYPES = {
  jpg: { mime: ["image/jpeg"], sniff: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  jpeg: { mime: ["image/jpeg"], sniff: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  png: { mime: ["image/png"], sniff: (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  gif: { mime: ["image/gif"], sniff: (b) => b.subarray(0, 4).toString("latin1") === "GIF8" },
  webp: {
    mime: ["image/webp"],
    sniff: (b) => b.subarray(0, 4).toString("latin1") === "RIFF" && b.subarray(8, 12).toString("latin1") === "WEBP",
  },
  avif: { mime: ["image/avif"], sniff: (b) => b.subarray(4, 8).toString("latin1") === "ftyp" && /avi[fs]/.test(b.subarray(8, 12).toString("latin1")) },
  mp4: { mime: ["video/mp4"], sniff: (b) => b.subarray(4, 8).toString("latin1") === "ftyp" },
  webm: { mime: ["video/webm"], sniff: (b) => b.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3])) },
  pdf: { mime: ["application/pdf"], sniff: (b) => b.subarray(0, 5).toString("latin1") === "%PDF-" },
};

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_BYTES, files: 1, fields: 5 },
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase().slice(1);
    const type = TYPES[ext];
    if (type && type.mime.includes((file.mimetype || "").toLowerCase())) return cb(null, true);
    cb(new Error("Unsupported file type. Allowed: JPG, PNG, WebP, GIF, AVIF, MP4, WebM, PDF."));
  },
});

exports.uploadMiddleware = (req, res, next) => {
  upload.single("file")(req, res, (err) => {
    if (err instanceof multer.MulterError && err.code === "LIMIT_FILE_SIZE") {
      return res.status(413).json({ success: false, message: "File is too large. Maximum size is 50 MB." });
    }
    if (err) return res.status(400).json({ success: false, message: err.message || "Upload failed" });
    next();
  });
};

exports.handleUpload = (req, res) => {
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
  fs.writeFileSync(path.join(uploadsDir, filename), req.file.buffer, { flag: "wx" });

  const url = `/uploads/${filename}`;
  audit(req, "upload", { target: filename });
  return res.json({
    success: true,
    message: "File uploaded",
    url,
    file: { url, name: req.file.originalname, filename, size: req.file.size, mimetype: req.file.mimetype },
  });
};

exports.getAvailableVideos = (req, res) => {
  try {
    const videoExts = new Set([".mp4", ".webm"]);
    const scan = (dir, urlPrefix, folder, labelPrefix) =>
      fs.existsSync(dir)
        ? fs
            .readdirSync(dir)
            .filter((f) => videoExts.has(path.extname(f).toLowerCase()))
            .map((file) => ({
              name: file,
              label: `${labelPrefix}: ${file}`,
              url: `${urlPrefix}/${file}`,
              folder,
              size: fs.statSync(path.join(dir, file)).size,
            }))
        : [];
    return res.json({
      success: true,
      data: [
        ...scan(hardwareVideosDir, "/assets/hardware_videos", "hardware_videos", "Hardware video"),
        ...scan(uploadsDir, "/uploads", "uploads", "Uploaded"),
      ],
    });
  } catch (err) {
    console.error("List videos error:", err);
    return res.status(500).json({ success: false, message: "Failed to list video assets" });
  }
};

exports.uploadsDir = uploadsDir;
