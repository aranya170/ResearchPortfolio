import React from "react";
import "../styles/Intro.css";
import { usePortfolio } from "../context/PortfolioContext";
import { getAssetUrl } from "../services/api";
import { FiArrowUpRight, FiGithub, FiLinkedin, FiMail, FiFileText, FiMapPin, FiFolder, FiGitBranch } from "react-icons/fi";

// Quick-navigation rows: one "folder" per project category, in this order when present.
const FOLDERS = {
  Research: { dir: "research/", note: "Datasets, models and papers. Reviewer 2 has opinions." },
  Hardware: { dir: "hardware/", note: "Arms, rovers and drones. Smoke-tested, occasionally literally." },
  Software: { dir: "software/", note: "Web platforms and systems. Deployed on weekdays only." },
  SQL: { dir: "data/", note: "Queries and dashboards. SELECT * FROM insights;" },
};

const Intro = () => {
  const { portfolio } = usePortfolio();
  const p = portfolio?.siteProfile || {};
  const socials = portfolio?.settings?.socials || {};

  const name = p.name || "Aranya Kishor Das";
  const subtitle = p.subtitle || "AI Researcher & Robotics Lead";
  const description =
    p.description ||
    "Undergraduate Research Assistant & President of UIU Robotics Club. Specializing in Deep Learning architectures, autonomous robotics, parallel kinematics, and full-stack systems.";
  const location = portfolio.about?.location || "Dhaka, Bangladesh";
  const cvUrl = getAssetUrl(p.cv_url || "/assets/My_CV.pdf");
  const githubUrl = socials.github || "https://github.com/aranya170";
  const linkedinUrl = socials.linkedin || "https://www.linkedin.com/in/aranya170";
  const emailUrl = `mailto:${socials.email || "aranya.akd@gmail.com"}`;

  // Folder rows come from the real project list: count + most recent (top-sorted) project per category
  const projects = portfolio.projects || {};
  const totalProjects = Object.values(projects).reduce((n, list) => n + (Array.isArray(list) ? list.length : 0), 0);
  const folders = [...Object.keys(FOLDERS), ...Object.keys(projects).filter((c) => !FOLDERS[c])]
    .filter((cat) => Array.isArray(projects[cat]) && projects[cat].length > 0)
    .map((cat) => ({
      cat,
      dir: FOLDERS[cat]?.dir || `${cat.toLowerCase()}/`,
      note: FOLDERS[cat]?.note || "",
      count: projects[cat].length,
      latest: projects[cat][0]?.name,
    }));

  const jumpTo = (category) => () => {
    window.dispatchEvent(new CustomEvent("portfolio:filter-projects", { detail: category }));
  };

  return (
    <section id="intro" className="executive-hero" aria-label="Introduction">
      <div className="hero-grid">
        {/* Left Column: Core Identity & Bio */}
        <div className="hero-left">

          <h1 className="hero-name">{name}</h1>
          <p className="hero-role">{subtitle}</p>
          <p className="hero-location">
            <FiMapPin aria-hidden="true" /> {location}
          </p>

          <p className="hero-bio">{description}</p>

          <div className="hero-tags">
            <span className="hero-domain-tag">Autonomous Systems</span>
            <span className="hero-domain-tag">Deep Learning</span>
            <span className="hero-domain-tag">Parallel Robotics</span>
            <span className="hero-domain-tag">IoT & Embedded</span>
            <span className="hero-domain-tag">Full-Stack Engineering</span>
          </div>

          <div className="hero-actions">
            <a href="#projects" className="hero-primary-btn">
              Explore Featured Works <FiArrowUpRight />
            </a>
            <a
              href={cvUrl}
              className="hero-secondary-btn"
              target="_blank"
              rel="noopener noreferrer"
            >
              <FiFileText /> Curriculum Vitae
            </a>
            <div className="hero-social-links">
              <a href={githubUrl} target="_blank" rel="noopener noreferrer" title="GitHub" aria-label="GitHub profile">
                <FiGithub aria-hidden="true" />
              </a>
              <a href={linkedinUrl} target="_blank" rel="noopener noreferrer" title="LinkedIn" aria-label="LinkedIn profile">
                <FiLinkedin aria-hidden="true" />
              </a>
              <a href={emailUrl} title="Email" aria-label="Send an email">
                <FiMail aria-hidden="true" />
              </a>
            </div>
          </div>
        </div>

        {/* Right Column: quick navigation, styled as a directory listing */}
        <div className="hero-right">
          <nav className="qn-card" aria-labelledby="qn-title">
            <div className="qn-head">
              <h2 className="qn-prompt" id="qn-title">
                <span className="qn-dollar" aria-hidden="true">$</span> ls ~/work
              </h2>
              <span className="qn-meta">
                {totalProjects} projects · {folders.length} folders
              </span>
            </div>

            <ul className="qn-list">
              {folders.map((f) => (
                <li key={f.cat}>
                  <a href="#projects" className="qn-row" onClick={jumpTo(f.cat)}>
                    <span className="qn-icon" aria-hidden="true">
                      <FiFolder />
                    </span>
                    <span className="qn-main">
                      <span className="qn-name">
                        {f.dir}
                        <span className="qn-count">
                          {f.count} {f.count === 1 ? "item" : "items"}
                        </span>
                      </span>
                      {f.note && <span className="qn-note">{f.note}</span>}
                      {f.latest && (
                        <span className="qn-latest">
                          <span aria-hidden="true">└─ </span>
                          <span className="visually-hidden">Latest: </span>
                          {f.latest}
                        </span>
                      )}
                    </span>
                    <span className="qn-arrow" aria-hidden="true">
                      <FiArrowUpRight />
                    </span>
                  </a>
                </li>
              ))}
            </ul>

            <a href="#timeline" className="qn-foot">
              <FiGitBranch aria-hidden="true" />
              <span>
                <span className="qn-foot-branch">main</span> · read the changelog
              </span>
              <FiArrowUpRight aria-hidden="true" className="qn-foot-arrow" />
            </a>
          </nav>
        </div>
      </div>
    </section>
  );
};

export default Intro;
