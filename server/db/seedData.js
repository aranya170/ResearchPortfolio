// Seed content for a fresh database. The portfolio content lives in seedContent.json;
// admin credentials come from the environment only and are never committed.
const content = require("./seedContent.json");

module.exports = {
  admin: {
    username: process.env.ADMIN_USERNAME,
    email: process.env.ADMIN_EMAIL,
    password: process.env.ADMIN_PASSWORD,
  },
  siteProfile: content.siteProfile,
  about: content.about,
  projects: Array.isArray(content.projects) ? content.projects : Object.values(content.projects || {}).flat(),
  experiences: content.experiences || [],
  timeline: content.timeline || [],
  techStack: content.techStack || [],
  settings: content.settings || {},
};
