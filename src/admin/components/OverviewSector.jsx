import React, { useState, useEffect, useCallback } from "react";
import { api } from "../../services/api";
import {
  VscProject,
  VscBriefcase,
  VscMilestone,
  VscTools,
  VscMail,
  VscDatabase,
  VscShield,
  VscHome,
  VscAccount,
  VscSettingsGear,
  VscWarning,
} from "react-icons/vsc";

const formatBytes = (n) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
const formatWhen = (iso) =>
  iso ? new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : "—";

export default function OverviewSector({ user, onNavigateTab }) {
  const [stats, setStats] = useState(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      setError("");
      const res = await api.getAdminStats();
      setStats(res.data);
    } catch (err) {
      setError(err.message);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  if (!stats && !error) {
    return (
      <div className="admin-loading" role="status">
        <div className="admin-spinner" aria-hidden="true" />
        Loading dashboard…
      </div>
    );
  }

  const tiles = [
    { id: "projects", label: "Projects", value: stats?.projectsCount, icon: VscProject },
    { id: "experience", label: "Roles", value: stats?.experienceCount, icon: VscBriefcase },
    { id: "timeline", label: "Milestones", value: stats?.timelineCount, icon: VscMilestone },
    { id: "techstack", label: "Tools", value: stats?.techStackCount, icon: VscTools },
    { id: "messages", label: `Unread of ${stats?.totalMessagesCount ?? 0} messages`, value: stats?.unreadMessagesCount, icon: VscMail },
  ];

  const shortcuts = [
    { id: "intro", label: "Edit hero text", icon: VscHome },
    { id: "about", label: "Edit about section", icon: VscAccount },
    { id: "projects", label: "Add a project", icon: VscProject },
    { id: "messages", label: "Read messages", icon: VscMail },
    { id: "security", label: "Review activity", icon: VscShield },
    { id: "settings", label: "Social links & password", icon: VscSettingsGear },
  ];

  const sec = stats?.security;
  const db = stats?.database;

  return (
    <div>
      {error && (
        <div className="admin-alert admin-alert-error" role="alert">
          <span>Couldn't load the dashboard: {error}</span>
          <button type="button" className="admin-btn admin-btn-secondary admin-btn-sm" onClick={load}>
            Retry
          </button>
        </div>
      )}

      {sec?.failedLogins24h > 0 && (
        <div className="admin-alert admin-alert-warning" role="status">
          <span>
            <VscWarning aria-hidden="true" style={{ verticalAlign: "-2px", marginRight: 6 }} />
            {sec.failedLogins24h} failed sign-in attempt{sec.failedLogins24h === 1 ? "" : "s"} in the last 24 hours.
          </span>
          <button type="button" className="admin-btn admin-btn-secondary admin-btn-sm" onClick={() => onNavigateTab("security")}>
            Review
          </button>
        </div>
      )}

      <div className="admin-welcome-banner">
        <div>
          <h2 className="admin-welcome-title">Welcome back, {user?.username}</h2>
          <p className="admin-welcome-desc">
            Previous sign-in: {sec?.previousLogin ? `${formatWhen(sec.previousLogin.created_at)} from ${sec.previousLogin.ip || "unknown IP"}` : "this is your first recorded sign-in"}.
            If that wasn't you, change your password now.
          </p>
        </div>
      </div>

      <div className="admin-stats-grid">
        {tiles.map(({ id, label, value, icon }) => (
          <button key={id} type="button" className="admin-stat-card" onClick={() => onNavigateTab(id)}>
            <span className="admin-stat-icon" aria-hidden="true">
              {React.createElement(icon)}
            </span>
            <span>
              <span className="admin-stat-number" style={{ display: "block" }}>
                {value ?? 0}
              </span>
              <span className="admin-stat-label">{label}</span>
            </span>
          </button>
        ))}
      </div>

      <div className="admin-grid admin-grid-2-1">
        <section className="admin-card" aria-labelledby="ov-shortcuts">
          <div className="admin-card-header">
            <div>
              <h3 className="admin-card-title" id="ov-shortcuts">
                Quick actions
              </h3>
            </div>
          </div>
          <div className="admin-tool-grid">
            {shortcuts.map(({ id, label, icon }) => (
              <button key={id} type="button" className="admin-tool-card" onClick={() => onNavigateTab(id)}>
                {React.createElement(icon, { "aria-hidden": true })}
                {label}
              </button>
            ))}
          </div>
        </section>

        <section className="admin-card" aria-labelledby="ov-system">
          <div className="admin-card-header">
            <div>
              <h3 className="admin-card-title" id="ov-system">
                <VscDatabase aria-hidden="true" /> System
              </h3>
            </div>
          </div>
          <dl className="admin-kv">
            <dt>Database</dt>
            <dd>
              {db ? `${db.engine} ${db.version}` : "—"}
            </dd>
            <dt>Size</dt>
            <dd>{db ? formatBytes(db.sizeBytes) : "—"}</dd>
            <dt>Email alerts</dt>
            <dd>
              {stats?.mailer?.configured ? (
                <span className="admin-tag">Configured</span>
              ) : (
                <span className="admin-tag admin-tag-amber">Not configured</span>
              )}
            </dd>
          </dl>
        </section>
      </div>
    </div>
  );
}
