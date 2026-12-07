import React, { useState, useEffect, useCallback, useRef } from "react";
import { useHistory } from "react-router-dom";
import { api, session, SESSION_EXPIRED_EVENT } from "../services/api";
import { usePortfolio } from "../context/PortfolioContext";
import AdminLogin from "./AdminLogin";
import OverviewSector from "./components/OverviewSector";
import IntroSector from "./components/IntroSector";
import AboutSector from "./components/AboutSector";
import ProjectsSector from "./components/ProjectsSector";
import ExperienceSector from "./components/ExperienceSector";
import TimelineSector from "./components/TimelineSector";
import TechStackSector from "./components/TechStackSector";
import MessagesSector from "./components/MessagesSector";
import SettingsSector from "./components/SettingsSector";
import SecuritySector from "./components/SecuritySector";
import "./styles/Admin.css";

import {
  VscDashboard,
  VscHome,
  VscAccount,
  VscProject,
  VscBriefcase,
  VscMilestone,
  VscTools,
  VscMail,
  VscSettingsGear,
  VscShield,
  VscSignOut,
  VscLinkExternal,
  VscMenu,
  VscClose,
  VscRefresh,
} from "react-icons/vsc";
import { FiMoon, FiSun } from "react-icons/fi";

const NAV_GROUPS = [
  {
    title: "Dashboard",
    items: [{ id: "overview", label: "Overview", icon: VscDashboard, intro: "Site content at a glance and quick links." }],
  },
  {
    title: "Content",
    items: [
      { id: "intro", label: "Hero", icon: VscHome, intro: "The first thing visitors see: name, headline, bio and CV link." },
      { id: "about", label: "About", icon: VscAccount, intro: "Profile photo, biography paragraphs and focus areas." },
      { id: "projects", label: "Projects", icon: VscProject, intro: "Showcase entries, their media, links and code tabs." },
      { id: "experience", label: "Experience", icon: VscBriefcase, intro: "Roles and responsibilities, in display order." },
      { id: "timeline", label: "Timeline", icon: VscMilestone, intro: "Milestones on the journey timeline." },
      { id: "techstack", label: "Tech stack", icon: VscTools, intro: "Tools and technologies shown on the site." },
    ],
  },
  {
    title: "Manage",
    items: [
      { id: "messages", label: "Inbox", icon: VscMail, intro: "Messages sent through the contact form." },
      { id: "security", label: "Security", icon: VscShield, intro: "Sign-in history and every change made in this console." },
      { id: "settings", label: "Settings", icon: VscSettingsGear, intro: "Social links, footer text and your password." },
    ],
  },
];
const ALL_ITEMS = NAV_GROUPS.flatMap((g) => g.items);
const tabFromHash = () => {
  const id = window.location.hash.replace(/^#\/?/, "");
  return ALL_ITEMS.some((i) => i.id === id) ? id : "overview";
};

// Signs out after this long without any interaction, in addition to the server-side token expiry.
const IDLE_LIMIT_MS = 30 * 60 * 1000;

function useTheme() {
  // Same resolution as the site's NavBar: explicit choice first, then the OS preference.
  const [theme, setTheme] = useState(
    () =>
      document.documentElement.getAttribute("data-theme") ||
      (window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light")
  );
  const toggle = () => {
    const next = theme === "dark" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", next);
    try {
      localStorage.setItem("theme", next);
    } catch {
      /* storage unavailable */
    }
    window.dispatchEvent(new Event("portfolio:theme-change"));
    setTheme(next);
  };
  return [theme, toggle];
}

export default function AdminApp() {
  const history = useHistory();
  const { isBackendOnline, refreshPortfolio } = usePortfolio();
  const [user, setUser] = useState(null);
  const [authChecking, setAuthChecking] = useState(true);
  const [notice, setNotice] = useState(null);
  const [activeTab, setActiveTab] = useState(tabFromHash);
  const [unreadCount, setUnreadCount] = useState(0);
  const [menuOpen, setMenuOpen] = useState(false);
  const [theme, toggleTheme] = useTheme();
  const mainRef = useRef(null);

  // Keep the console out of search results and give it its own tab title.
  useEffect(() => {
    const previousTitle = document.title;
    document.title = "Admin · Aranya Kishor Das";
    const robots = document.createElement("meta");
    robots.name = "robots";
    robots.content = "noindex, nofollow";
    document.head.appendChild(robots);
    return () => {
      document.title = previousTitle;
      robots.remove();
    };
  }, []);

  const endSession = useCallback((message) => {
    session.clear();
    setUser(null);
    setNotice(message || null);
  }, []);

  // Restore an existing session (same tab only; the token lives in sessionStorage).
  useEffect(() => {
    if (!session.get()) {
      session.clear(); // also removes tokens older versions left in localStorage
      setAuthChecking(false);
      return;
    }
    api
      .getMe()
      .then((res) => (res?.success && res.user ? setUser(res.user) : endSession()))
      .catch(() => endSession())
      .finally(() => setAuthChecking(false));
  }, [endSession]);

  // Server says the token is no longer valid (expired, logged out elsewhere, password changed).
  useEffect(() => {
    const onExpired = () => endSession("Your session ended. Please sign in again.");
    window.addEventListener(SESSION_EXPIRED_EVENT, onExpired);
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, onExpired);
  }, [endSession]);

  // Idle sign-out.
  useEffect(() => {
    if (!user) return undefined;
    let timer;
    const reset = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        api.logout().catch(() => {});
        endSession("You were signed out after 30 minutes of inactivity.");
      }, IDLE_LIMIT_MS);
    };
    const events = ["pointerdown", "keydown", "scroll"];
    events.forEach((e) => window.addEventListener(e, reset, { passive: true }));
    reset();
    return () => {
      clearTimeout(timer);
      events.forEach((e) => window.removeEventListener(e, reset));
    };
  }, [user, endSession]);

  // Deep links: #/projects etc. survive reloads and work with back/forward.
  useEffect(() => {
    const onHash = () => setActiveTab(tabFromHash());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  useEffect(() => {
    if (!user) return;
    api
      .getMessages()
      .then((res) => Array.isArray(res?.data) && setUnreadCount(res.data.filter((m) => !m.is_read).length))
      .catch(() => {});
  }, [user, activeTab]);

  // Close the drawer with Escape.
  useEffect(() => {
    if (!menuOpen) return undefined;
    const onKey = (e) => e.key === "Escape" && setMenuOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [menuOpen]);

  const selectTab = (id) => {
    if (window.location.hash !== `#/${id}`) window.location.hash = `/${id}`;
    setActiveTab(id);
    setMenuOpen(false);
    window.scrollTo({ top: 0 });
    mainRef.current?.focus({ preventScroll: true });
  };

  const handleLogout = async () => {
    try {
      await api.logout();
    } catch {
      /* token may already be invalid; sign out locally regardless */
    }
    endSession("You have been signed out.");
  };

  if (authChecking) {
    return (
      <div className="admin-root">
        <div className="admin-login-wrap" role="status" aria-live="polite">
          <div className="admin-loading">
            <div className="admin-spinner" aria-hidden="true" />
            <span>Checking your session…</span>
          </div>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="admin-root">
        <AdminLogin
          notice={notice}
          onLoginSuccess={(u) => {
            setNotice(null);
            setUser(u);
          }}
          onBackToSite={() => history.push("/")}
        />
      </div>
    );
  }

  const current = ALL_ITEMS.find((n) => n.id === activeTab) || ALL_ITEMS[0];
  const badges = { messages: unreadCount };

  return (
    <div className="admin-root">
      <a href="#admin-main" className="admin-skip-link">
        Skip to content
      </a>
      <div className="admin-wrapper">
        <div className={`admin-sidebar-backdrop ${menuOpen ? "active" : ""}`} onClick={() => setMenuOpen(false)} aria-hidden="true" />

        <aside className={`admin-sidebar ${menuOpen ? "open" : ""}`} aria-label="Admin navigation">
          <div className="admin-sidebar-header">
            <div className="admin-brand-mark" aria-hidden="true">
              AK
            </div>
            <div>
              <div className="admin-brand-title">Portfolio Admin</div>
              <div className="admin-brand-sub">Content console</div>
            </div>
            <button type="button" className="admin-sidebar-close-btn" onClick={() => setMenuOpen(false)} aria-label="Close menu">
              <VscClose />
            </button>
          </div>

          <nav className="admin-nav">
            {NAV_GROUPS.map((group) => (
              <React.Fragment key={group.title}>
                <div className="admin-nav-group-title">{group.title}</div>
                {group.items.map(({ id, label, icon }) => (
                  <button
                    key={id}
                    type="button"
                    className={`admin-nav-item ${activeTab === id ? "active" : ""}`}
                    aria-current={activeTab === id ? "page" : undefined}
                    onClick={() => selectTab(id)}
                  >
                    {React.createElement(icon, { "aria-hidden": true })}
                    <span>{label}</span>
                    {badges[id] > 0 && (
                      <span className="admin-nav-badge" aria-label={`${badges[id]} unread`}>
                        {badges[id]}
                      </span>
                    )}
                  </button>
                ))}
              </React.Fragment>
            ))}
          </nav>

          <div className="admin-sidebar-footer">
            <div className="admin-user-card">
              <div className="admin-user-avatar" aria-hidden="true">
                {(user.username || "A").slice(0, 2).toUpperCase()}
              </div>
              <div className="admin-user-info">
                <div className="admin-user-name">{user.username}</div>
                <div className="admin-user-role">Administrator</div>
              </div>
            </div>
            <a className="admin-nav-item" href="/" target="_blank" rel="noopener noreferrer">
              <VscLinkExternal aria-hidden="true" />
              <span>View live site</span>
            </a>
            <button type="button" className="admin-nav-item is-danger" onClick={handleLogout}>
              <VscSignOut aria-hidden="true" />
              <span>Sign out</span>
            </button>
          </div>
        </aside>

        <div className="admin-main">
          <header className="admin-header">
            <div className="admin-header-left">
              <button
                type="button"
                className="admin-menu-toggle"
                onClick={() => setMenuOpen(true)}
                aria-label="Open menu"
                aria-expanded={menuOpen}
              >
                <VscMenu />
              </button>
              <span className="admin-page-title">{current.label}</span>
            </div>

            <div className="admin-header-actions">
              <span
                className="admin-status-pill"
                role="status"
                title={isBackendOnline ? "The API is reachable" : "The API is unreachable; changes cannot be saved"}
              >
                <span className={`admin-status-dot ${isBackendOnline ? "online" : "offline"}`} aria-hidden="true" />
                <span className="admin-status-text">{isBackendOnline ? "API online" : "API offline"}</span>
              </span>
              <button type="button" className="admin-icon-btn" onClick={refreshPortfolio} aria-label="Reload site data" title="Reload site data">
                <VscRefresh />
              </button>
              <button
                type="button"
                className="admin-icon-btn"
                onClick={toggleTheme}
                aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
                title={theme === "dark" ? "Light theme" : "Dark theme"}
              >
                {theme === "dark" ? <FiSun /> : <FiMoon />}
              </button>
            </div>
          </header>

          <main id="admin-main" className="admin-content-body" ref={mainRef} tabIndex={-1} style={{ outline: "none" }}>
            <div className="admin-page-intro">
              <h1>{current.label}</h1>
              <p>{current.intro}</p>
            </div>

            {activeTab === "overview" && <OverviewSector user={user} onNavigateTab={selectTab} />}
            {activeTab === "intro" && <IntroSector />}
            {activeTab === "about" && <AboutSector />}
            {activeTab === "projects" && <ProjectsSector />}
            {activeTab === "experience" && <ExperienceSector />}
            {activeTab === "timeline" && <TimelineSector />}
            {activeTab === "techstack" && <TechStackSector />}
            {activeTab === "messages" && <MessagesSector />}
            {activeTab === "security" && <SecuritySector />}
            {activeTab === "settings" && <SettingsSector onSignedOutEverywhere={() => endSession("Signed out of all sessions.")} />}
          </main>
        </div>
      </div>
    </div>
  );
}
