import React, { useState, useEffect, useRef, useMemo, useCallback } from "react";
import ReactDOM from "react-dom";
import "../styles/Projects.css";
import { usePortfolio } from "../context/PortfolioContext";
import { getAssetUrl } from "../services/api";
import {
  FiGithub,
  FiExternalLink,
  FiFileText,
  FiX,
  FiLayers,
  FiCpu,
  FiCode,
  FiBarChart2,
  FiArrowUpRight,
  FiPlay,
  FiImage,
} from "react-icons/fi";

const CATEGORY_META = {
  Research: { label: "Research & AI", icon: <FiFileText /> },
  Hardware: { label: "Hardware & Robotics", icon: <FiCpu /> },
  Software: { label: "Software & Systems", icon: <FiCode /> },
  SQL: { label: "Data & SQL", icon: <FiBarChart2 /> },
};

const categoryLabel = (cat) => CATEGORY_META[cat]?.label || cat;

const isEmbedVideo = (url) => {
  if (!url) return false;
  return url.includes("youtube.com") || url.includes("youtu.be") || url.includes("vimeo.com");
};

const getEmbedUrl = (url) => {
  if (!url) return "";
  if (url.includes("youtube.com/watch?v=")) {
    return url.replace("watch?v=", "embed/");
  }
  if (url.includes("youtu.be/")) {
    const id = url.split("youtu.be/")[1]?.split("?")[0];
    return `https://www.youtube.com/embed/${id}`;
  }
  if (url.includes("vimeo.com/")) {
    const id = url.split("vimeo.com/")[1]?.split("?")[0];
    return `https://player.vimeo.com/video/${id}`;
  }
  return url;
};

// Bundled videos ship with a "<name>.poster.jpg" still next to them
const getPosterUrl = (videoUrl) =>
  videoUrl && videoUrl.startsWith("/assets/") ? getAssetUrl(videoUrl.replace(/\.mp4$/i, ".poster.jpg")) : undefined;

const getVideoUrl = (proj) => {
  const v = proj && (proj.video || proj.video_url);
  return v && typeof v === "string" && v.trim() ? v.trim() : null;
};

const getInfoContent = (proj) => {
  if (!proj || !proj.files) return "";
  const info = proj.files.find((f) => f && f.type === "info");
  return info ? info.content : proj.files[0]?.content || "";
};

const getNotebookUrl = (proj) => {
  if (!proj || !proj.files) return null;
  const nb = proj.files.find((f) => f && f.type === "notebook");
  return nb ? nb.content : null;
};

const truncate = (text, max) => (text.length > max ? `${text.substring(0, max).trimEnd()}…` : text);

const hostOf = (url) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
};

// Average brightness of an image, 0 (black) to 1 (white). Drawn small on a canvas; needs the
// image to be same-origin or served with CORS, otherwise the canvas is tainted and this rejects.
const toneCache = new Map();
function measureTone(src) {
  if (toneCache.has(src)) return toneCache.get(src);
  const job = new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.decoding = "async";
    img.onload = () => {
      try {
        const size = 24;
        const canvas = document.createElement("canvas");
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        ctx.drawImage(img, 0, 0, size, size);
        const { data } = ctx.getImageData(0, 0, size, size);
        let sum = 0;
        for (let i = 0; i < data.length; i += 4) {
          sum += (0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]) / 255;
        }
        resolve(sum / (data.length / 4));
      } catch (err) {
        reject(err);
      }
    };
    img.onerror = reject;
    img.src = src;
  });
  toneCache.set(src, job);
  return job;
}

// Text-first project card. The cover image sits behind a frosted-glass panel; the title
// button stretches over the whole card to open the case study, while chips link straight out.
function ProjectTile({ proj, wide, featured, onOpen }) {
  const [imageFailed, setImageFailed] = useState(false);
  // "dark" | "light": the glass and text follow the cover image, not the site theme,
  // so dark screenshots get black glass instead of a muddy grey one.
  const [tone, setTone] = useState(null);
  const coverSrc = proj.image ? getAssetUrl(proj.image) : "";
  useEffect(() => {
    if (!coverSrc) return undefined;
    let live = true;
    measureTone(coverSrc)
      .then((lum) => live && setTone(lum < 0.55 ? "dark" : "light"))
      .catch(() => {}); // unmeasurable (e.g. no CORS): fall back to the site theme
    return () => {
      live = false;
    };
  }, [coverSrc]);
  const info = getInfoContent(proj);
  const notebook = getNotebookUrl(proj);
  const hasImage = Boolean(proj.image) && !imageFailed;

  const links = [
    proj.website && { href: proj.website, label: hostOf(proj.website) || "Live site", kind: "Live site" },
    proj.github && { href: proj.github, label: "GitHub", kind: "Source code" },
    proj.dataset && { href: proj.dataset, label: "Dataset", kind: "Dataset" },
    notebook && { href: notebook, label: "Paper", kind: "Paper or notebook" },
    proj.medium && { href: proj.medium, label: "Article", kind: "Article" },
  ].filter(Boolean);
  // At most 3 chips (4 on wide cards): status first, then links, then tech tags to fill
  const hasVideo = Boolean(getVideoUrl(proj));
  const MAX_CHIPS = wide ? 4 : 3;
  const shownLinks = links.slice(0, MAX_CHIPS - (featured ? 1 : 0) - (hasVideo ? 1 : 0));
  const tags = (proj.tags || []).slice(0, Math.max(0, MAX_CHIPS - (featured ? 1 : 0) - (hasVideo ? 1 : 0) - shownLinks.length));

  return (
    <li
      className={`pg-card ${wide ? "is-wide" : ""} ${hasImage ? "" : "no-image"}`}
      data-tone={hasImage && tone ? tone : undefined}
      style={{ "--cat": `var(--cat-${(proj.category || "software").toLowerCase()}, var(--accent))` }}
    >
      {hasImage && (
        <img
          className="pg-bg"
          src={coverSrc}
          alt=""
          loading="lazy"
          decoding="async"
          onError={() => setImageFailed(true)}
        />
      )}
      <div className="pg-glass">
        <div className="pg-head">
          <h3 className="pg-title">
            <button type="button" className="pg-open" onClick={onOpen}>
              {proj.name}
              <span className="visually-hidden">: open case study</span>
            </button>
          </h3>
          <FiArrowUpRight className="pg-arrow" aria-hidden="true" />
        </div>

        <p className="pg-desc">{truncate(info, wide ? 320 : 210)}</p>

        <ul className="pg-chips" aria-label="Links and details">
          {featured && <li className="pg-chip is-featured">Featured</li>}
          {hasVideo && (
            <li className="pg-chip">
              <FiPlay aria-hidden="true" /> Video
            </li>
          )}
          {shownLinks.map((l) => (
            <li key={l.kind}>
              <a
                className="pg-chip is-link"
                href={l.href}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`${l.kind}: ${proj.name} (opens in a new tab)`}
              >
                {l.label}
              </a>
            </li>
          ))}
          {tags.map((t) => (
            <li key={t} className="pg-chip is-tag">
              {t}
            </li>
          ))}
        </ul>
      </div>
    </li>
  );
}

function ProjectModal({ project, onClose }) {
  const dialogRef = useRef(null);
  const videoUrl = getVideoUrl(project);
  const [mediaTab, setMediaTab] = useState(videoUrl ? "video" : "image");

  useEffect(() => {
    const previouslyFocused = document.activeElement;
    document.body.style.overflow = "hidden";
    dialogRef.current?.querySelector(".modal-close")?.focus();

    const onKeyDown = (e) => {
      if (e.key === "Escape") {
        onClose();
        return;
      }
      if (e.key !== "Tab" || !dialogRef.current) return;
      // Keep keyboard focus inside the dialog
      const focusable = dialogRef.current.querySelectorAll(
        'a[href], button:not([disabled]), video, iframe, [tabindex]:not([tabindex="-1"])'
      );
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = "";
      if (previouslyFocused && previouslyFocused.focus) previouslyFocused.focus();
    };
  }, [onClose]);

  return ReactDOM.createPortal(
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-container"
        role="dialog"
        aria-modal="true"
        aria-labelledby="project-modal-title"
        ref={dialogRef}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-head">
          <div>
            <span className={`modal-badge p-badge-${(project.category || "software").toLowerCase()}`}>
              {project.category}
            </span>
            <h3 className="modal-heading" id="project-modal-title">
              {project.name}
            </h3>
          </div>
          <button className="modal-close" onClick={onClose} type="button" aria-label="Close project details">
            <FiX />
          </button>
        </div>

        <div className="modal-content">
          {(videoUrl || project.image) && (
            <div className="modal-media-showcase">
              {videoUrl && project.image && (
                <div className="modal-media-switcher" role="group" aria-label="Media">
                  <button
                    type="button"
                    className={`modal-media-tab ${mediaTab === "video" ? "active" : ""}`}
                    aria-pressed={mediaTab === "video"}
                    onClick={() => setMediaTab("video")}
                  >
                    <FiPlay aria-hidden="true" /> Watch Project Video
                  </button>
                  <button
                    type="button"
                    className={`modal-media-tab ${mediaTab === "image" ? "active" : ""}`}
                    aria-pressed={mediaTab === "image"}
                    onClick={() => setMediaTab("image")}
                  >
                    <FiImage aria-hidden="true" /> Photo Showcase
                  </button>
                </div>
              )}

              {mediaTab === "video" && videoUrl ? (
                <div className="modal-video-container">
                  {isEmbedVideo(videoUrl) ? (
                    <iframe
                      src={getEmbedUrl(videoUrl)}
                      title={`${project.name} demo video`}
                      className="modal-video-iframe"
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                      allowFullScreen
                    />
                  ) : (
                    <video
                      src={getAssetUrl(videoUrl)}
                      poster={getPosterUrl(videoUrl)}
                      preload="metadata"
                      controls
                      className="modal-video-player"
                      playsInline
                    />
                  )}
                </div>
              ) : project.image ? (
                <div className="modal-banner">
                  <img src={getAssetUrl(project.image)} alt={project.name} />
                </div>
              ) : null}
            </div>
          )}

          <div className="modal-block">
            <div className="modal-block-label">Project Overview</div>
            <p className="modal-text">{getInfoContent(project)}</p>
          </div>

          {project.tags && project.tags.length > 0 && (
            <div className="modal-block">
              <div className="modal-block-label">Technologies & Stack</div>
              <ul className="modal-pills">
                {project.tags.map((t) => (
                  <li key={t} className="modal-pill">
                    {t}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {project.files && project.files.some((f) => f.type === "notebook") && (
            <div className="modal-block">
              <div className="modal-block-label">Notebooks & Resources</div>
              <div className="modal-files">
                {project.files
                  .filter((f) => f.type === "notebook")
                  .map((file) => (
                    <div key={file.id || file.name} className="file-item-row">
                      <span className="file-item-title">{file.name}</span>
                      <a href={file.content} target="_blank" rel="noopener noreferrer" className="file-item-link">
                        Open <FiExternalLink aria-hidden="true" />
                      </a>
                    </div>
                  ))}
              </div>
            </div>
          )}
        </div>

        <div className="modal-foot">
          <div className="modal-foot-links">
            {project.github && (
              <a
                href={project.github}
                target="_blank"
                rel="noopener noreferrer"
                className="modal-action-btn modal-action-primary"
              >
                <FiGithub aria-hidden="true" /> GitHub Repository
              </a>
            )}
            {project.website && (
              <a
                href={project.website}
                target="_blank"
                rel="noopener noreferrer"
                className="modal-action-btn modal-action-secondary"
              >
                <FiExternalLink aria-hidden="true" /> Live Website
              </a>
            )}
          </div>
          <button className="modal-action-btn modal-action-dismiss" onClick={onClose} type="button">
            Close
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}

export default function Projects() {
  const { portfolio } = usePortfolio();
  const rawProjects = portfolio.projects;

  // null = not chosen yet: show the first category (e.g. Research & AI) until the visitor picks one
  const [chosenCategory, setActiveCategory] = useState(null);
  const [selectedProject, setSelectedProject] = useState(null);
  const closeModal = useCallback(() => setSelectedProject(null), []);

  // Other sections (e.g. the hero's quick navigation) can pre-select a category
  useEffect(() => {
    const onFilter = (e) => setActiveCategory(e.detail || "All");
    window.addEventListener("portfolio:filter-projects", onFilter);
    return () => window.removeEventListener("portfolio:filter-projects", onFilter);
  }, []);

  const allProjects = useMemo(() => {
    if (Array.isArray(rawProjects)) {
      return rawProjects.map((p) => ({ ...p, category: p.category || "Software" }));
    }
    return Object.keys(rawProjects || {}).flatMap((cat) =>
      (rawProjects[cat] || []).map((p) => ({ ...p, category: p.category || cat }))
    );
  }, [rawProjects]);

  // The top project of each category carries a "Featured" chip
  const featuredKeys = useMemo(() => {
    const seen = new Set();
    const keys = new Set();
    allProjects.forEach((p) => {
      if (seen.has(p.category)) return;
      seen.add(p.category);
      keys.add(p.id || p.name);
    });
    return keys;
  }, [allProjects]);

  const categories = useMemo(() => [...new Set(allProjects.map((p) => p.category))], [allProjects]);
  const activeCategory = chosenCategory ?? categories[0] ?? "All";
  const visibleProjects =
    activeCategory === "All" ? allProjects : allProjects.filter((p) => p.category === activeCategory);
  const githubUrl = portfolio.settings?.socials?.github || "https://github.com/aranya170";

  return (
    <section id="projects" className="portfolio-section" aria-labelledby="projects-heading">
      <div className="section-head-bar">
        <div className="section-head-left">
          <div className="section-tagline">Shipped, published or soldered</div>
          <h2 className="section-heading" id="projects-heading">
            Research, Robotics & Software Projects
          </h2>
        </div>
        <span className="section-count-badge">{allProjects.length} projects</span>
      </div>

      <div className="filter-bar" role="group" aria-label="Filter projects by category">
        {[...categories, "All"].map((cat) => {
          const count = cat === "All" ? allProjects.length : allProjects.filter((p) => p.category === cat).length;
          return (
            <button
              key={cat}
              className={`filter-btn ${activeCategory === cat ? "active" : ""}`}
              onClick={() => setActiveCategory(cat)}
              aria-pressed={activeCategory === cat}
              type="button"
            >
              <span className="filter-icon" aria-hidden="true">
                {cat === "All" ? <FiLayers /> : CATEGORY_META[cat]?.icon || <FiCode />}
              </span>
              <span>{cat === "All" ? "All projects" : categoryLabel(cat)}</span>
              <span className="filter-count">{count}</span>
            </button>
          );
        })}
      </div>

      {/* Bento: every fifth card spans two columns, so rows alternate 2+1 and 1+1+1 */}
      <ul className="pg-grid">
        {visibleProjects.map((proj, i) => (
          <ProjectTile
            key={proj.id || `${proj.name}-${i}`}
            proj={proj}
            wide={i % 5 === 0}
            featured={featuredKeys.has(proj.id || proj.name)}
            onOpen={() => setSelectedProject(proj)}
          />
        ))}
      </ul>

      <div className="pg-more">
        <a href={githubUrl} target="_blank" rel="noopener noreferrer" className="pg-github-btn">
          See all repos on GitHub <FiArrowUpRight aria-hidden="true" />
        </a>
      </div>

      {selectedProject && <ProjectModal project={selectedProject} onClose={closeModal} />}
    </section>
  );
}
