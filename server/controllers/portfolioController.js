const content = require("../db/content");

// All public portfolio sections in one payload.
exports.getPortfolioData = (req, res) => {
  try {
    const projects = {};
    for (const p of content.listProjects()) {
      const cat = p.category || "Software";
      (projects[cat] ||= []).push({
        id: p.id,
        name: p.name,
        category: p.category,
        image: p.image,
        video: p.video || null,
        github: p.github,
        website: p.website,
        medium: p.medium,
        tableau: p.tableau,
        dataset: p.dataset,
        tags: p.tags,
        sort_order: p.sort_order,
        files: p.files,
      });
    }

    const strip = ({ created_at, updated_at, ...rest }) => rest;

    res.set("Cache-Control", "public, max-age=60");
    return res.json({
      success: true,
      data: {
        siteProfile: content.getProfile(),
        about: content.getAbout(),
        projects,
        experiences: content.listRows("experiences").map(strip),
        timeline: content.listRows("timeline_events").map(strip),
        techStack: content.listRows("tech_stack").map(strip),
        settings: content.getSettings(),
      },
    });
  } catch (err) {
    console.error("Get portfolio data error:", err);
    return res.status(500).json({ success: false, message: "Failed to fetch portfolio data" });
  }
};
