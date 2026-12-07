const content = require("../db/content");

// All public portfolio sections in one payload.
exports.getPortfolioData = async (req, res) => {
  try {
    const [list, siteProfile, about, experiences, timeline, techStack, settings] = await Promise.all([
      content.listProjects(),
      content.getProfile(),
      content.getAbout(),
      content.listRows("experiences"),
      content.listRows("timeline_events"),
      content.listRows("tech_stack"),
      content.getSettings(),
    ]);
    const projects = {};
    for (const p of list) {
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
        siteProfile,
        about,
        projects,
        experiences: experiences.map(strip),
        timeline: timeline.map(strip),
        techStack: techStack.map(strip),
        settings,
      },
    });
  } catch (err) {
    console.error("Get portfolio data error:", err);
    return res.status(500).json({ success: false, message: "Failed to fetch portfolio data" });
  }
};
