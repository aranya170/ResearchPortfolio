const express = require("express");
const router = express.Router();

const { authenticateToken } = require("../middleware/auth");
const auth = require("../controllers/authController");
const portfolio = require("../controllers/portfolioController");
const admin = require("../controllers/adminController");
const contact = require("../controllers/contactController");
const upload = require("../controllers/uploadController");

// ==================== PUBLIC ====================
router.get("/health", (req, res) => res.json({ status: "ok" }));
router.get("/portfolio", portfolio.getPortfolioData);
router.post("/contact", contact.submitContactMessage);

// ==================== AUTH ====================
// There is intentionally no registration route. Admins are created from the server
// environment on first boot or with `npm run admin` on the server itself.
router.post("/auth/login", auth.login);
router.get("/auth/me", authenticateToken, auth.me);
router.post("/auth/logout", authenticateToken, auth.logout);
router.post("/auth/change-password", authenticateToken, auth.changePassword);

// ==================== ADMIN (everything below requires a valid session) ====================
router.use("/admin", authenticateToken, (req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});

router.get("/admin/stats", admin.getStats);
router.get("/admin/activity", admin.getAuditLog);
router.post("/admin/reseed", admin.reseedDatabase);
router.post("/admin/test-email", admin.testEmailDelivery);

router.put("/admin/intro", admin.updateSiteProfile);
router.put("/admin/about", admin.updateAbout);

router.get("/admin/projects", admin.getProjects);
router.post("/admin/projects", admin.createProject);
router.put("/admin/projects/reorder", admin.reorderProjects);
router.put("/admin/projects/:id", admin.updateProject);
router.delete("/admin/projects/:id", admin.deleteProject);

router.get("/admin/experiences", admin.getExperiences);
router.post("/admin/experiences", admin.createExperience);
router.put("/admin/experiences/:id", admin.updateExperience);
router.delete("/admin/experiences/:id", admin.deleteExperience);

router.get("/admin/timeline", admin.getTimeline);
router.post("/admin/timeline", admin.createTimelineEvent);
router.put("/admin/timeline/:id", admin.updateTimelineEvent);
router.delete("/admin/timeline/:id", admin.deleteTimelineEvent);

router.get("/admin/techstack", admin.getTechStack);
router.post("/admin/techstack", admin.createTechStackItem);
router.put("/admin/techstack/:id", admin.updateTechStackItem);
router.delete("/admin/techstack/:id", admin.deleteTechStackItem);

router.get("/admin/messages", admin.getMessages);
router.put("/admin/messages/:id/read", admin.markMessageRead);
router.delete("/admin/messages/:id", admin.deleteMessage);

router.get("/admin/settings", admin.getSettings);
router.put("/admin/settings", admin.updateSettings);

router.post("/admin/upload", upload.uploadMiddleware, upload.handleUpload);
router.get("/admin/media/videos", upload.getAvailableVideos);

module.exports = router;
