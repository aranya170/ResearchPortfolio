import React, { useState, useEffect, useCallback, useMemo } from "react";
import { api } from "../../services/api";
import { VscRefresh, VscShield } from "react-icons/vsc";

const LABELS = {
  "login.success": "Signed in",
  "login.failed": "Failed sign-in",
  "login.locked": "Blocked: account locked",
  logout: "Signed out",
  "password.change": "Password changed",
  "content.reset": "Content reset to seed",
  "email.test": "Sent test email",
  "intro.update": "Edited hero",
  "about.update": "Edited about",
  "project.create": "Created project",
  "project.update": "Edited project",
  "project.delete": "Deleted project",
  "project.reorder": "Reordered projects",
  "experience.create": "Added experience",
  "experience.update": "Edited experience",
  "experience.delete": "Deleted experience",
  "timeline.create": "Added milestone",
  "timeline.update": "Edited milestone",
  "timeline.delete": "Deleted milestone",
  "techstack.create": "Added tool",
  "techstack.update": "Edited tool",
  "techstack.delete": "Deleted tool",
  "message.delete": "Deleted message",
  "settings.update": "Edited settings",
  upload: "Uploaded file",
  "upload.rejected": "Upload rejected",
};

const FILTERS = [
  { id: "all", label: "All" },
  { id: "auth", label: "Sign-ins", match: (a) => a.startsWith("login") || a === "logout" || a.startsWith("password") },
  { id: "failed", label: "Failures", match: (a, row) => !row.success },
  { id: "changes", label: "Content changes", match: (a) => !a.startsWith("login") && a !== "logout" },
];

const when = (iso) => new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

export default function SecuritySector() {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState("all");

  const load = useCallback(async () => {
    try {
      setError("");
      const res = await api.getActivity(300);
      setRows(res.data);
    } catch (err) {
      setError(err.message);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const visible = useMemo(() => {
    const f = FILTERS.find((x) => x.id === filter);
    return (rows || []).filter((r) => !f.match || f.match(r.action, r));
  }, [rows, filter]);

  return (
    <section className="admin-card" aria-labelledby="sec-title">
      <div className="admin-card-header">
        <div>
          <h3 className="admin-card-title" id="sec-title">
            <VscShield aria-hidden="true" /> Activity log
          </h3>
          <div className="admin-card-subtitle">
            Every sign-in attempt and every change made here is recorded with its IP address. Anything you don't recognise
            means your password is known to someone else: change it in Settings.
          </div>
        </div>
        <button type="button" className="admin-btn admin-btn-secondary admin-btn-sm" onClick={load}>
          <VscRefresh aria-hidden="true" /> Refresh
        </button>
      </div>

      <div className="admin-filter-bar" role="group" aria-label="Filter activity">
        {FILTERS.map((f) => (
          <button
            key={f.id}
            type="button"
            className={`admin-filter-pill ${filter === f.id ? "active" : ""}`}
            aria-pressed={filter === f.id}
            onClick={() => setFilter(f.id)}
          >
            {f.label}
          </button>
        ))}
      </div>

      {error && (
        <div className="admin-alert admin-alert-error" role="alert">
          <span>Couldn't load activity: {error}</span>
        </div>
      )}

      {!rows && !error ? (
        <div className="admin-loading" role="status">
          <div className="admin-spinner" aria-hidden="true" />
          Loading activity…
        </div>
      ) : visible.length === 0 ? (
        <div className="admin-empty">
          <div className="admin-empty-title">Nothing here yet</div>
          No events match this filter.
        </div>
      ) : (
        <div className="admin-table-wrapper">
          <table className="admin-table">
            <thead>
              <tr>
                <th scope="col">When</th>
                <th scope="col">Event</th>
                <th scope="col">Account</th>
                <th scope="col">Detail</th>
                <th scope="col">IP address</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((r) => (
                <tr key={r.id}>
                  <td className="admin-activity-time">{when(r.created_at)}</td>
                  <td>
                    <span className={`admin-tag ${r.success ? "admin-tag-muted" : "admin-tag-red"}`}>
                      {LABELS[r.action] || r.action}
                    </span>
                  </td>
                  <td>{r.username || <span className="admin-cell-sub">—</span>}</td>
                  <td className="admin-cell-sub" style={{ maxWidth: 260, overflowWrap: "anywhere" }}>
                    {r.target || "—"}
                  </td>
                  <td className="admin-activity-action">{r.ip || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
