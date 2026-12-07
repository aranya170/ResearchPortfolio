import React, { useState, useEffect } from "react";
import { api } from "../../services/api";
import { usePortfolio } from "../../context/PortfolioContext";
import { VscAdd, VscEdit, VscTrash, VscSave, VscClose, VscGitMerge } from "react-icons/vsc";

// Sub-commits are edited as plain text:
//   # Research
//   **RoboNeT**: first open-source robotics repository
//   A line without a bold lead is fine too
const detailsToText = (details) =>
  (Array.isArray(details) ? details : [])
    .map((g) =>
      [`# ${g.label || ""}`.trimEnd(), ...(g.items || []).map((it) => (it.lead ? `**${it.lead}**: ${it.text || ""}` : it.text || ""))].join("\n")
    )
    .join("\n\n");

const textToDetails = (text) => {
  const groups = [];
  for (const raw of String(text || "").split("\n")) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith("#")) {
      groups.push({ label: line.replace(/^#+\s*/, ""), items: [] });
      continue;
    }
    if (groups.length === 0) groups.push({ label: "", items: [] });
    const m = line.match(/^\*\*(.+?)\*\*:?\s*(.*)$/);
    groups[groups.length - 1].items.push(m ? { lead: m[1].trim(), text: m[2].trim() } : { lead: "", text: line.replace(/^[-*]\s+/, "") });
  }
  return groups;
};

const EMPTY_BRANCH = { branch: "", branch_event: "", detailsText: "" };

export default function TimelineSector() {
  const { refreshPortfolio } = usePortfolio();
  const [timeline, setTimeline] = useState([]);
  const [loading, setLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState(null);
  const [alert, setAlert] = useState(null);
  const [saving, setSaving] = useState(false);

  const [formState, setFormState] = useState({
    title: "",
    description: "",
    year: "",
    type: "startup",
    sort_order: 1,
    ...EMPTY_BRANCH,
  });

  const loadTimeline = async () => {
    try {
      setLoading(true);
      const res = await api.getTimeline();
      if (res && res.success) {
        setTimeline(res.data || []);
      }
    } catch (err) {
      setAlert({ type: "error", text: "Failed to load timeline: " + err.message });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadTimeline();
  }, []);

  const openCreateModal = () => {
    setEditingItem(null);
    setFormState({
      title: "",
      description: "",
      year: String(new Date().getFullYear()),
      type: "startup",
      sort_order: timeline.length + 1,
      ...EMPTY_BRANCH,
    });
    setIsModalOpen(true);
  };

  const openEditModal = (item) => {
    setEditingItem(item);
    setFormState({
      title: item.title || "",
      description: item.description || "",
      year: item.year || "",
      type: item.type || "startup",
      sort_order: item.sort_order || 1,
      branch: item.branch || "",
      branch_event: item.branch_event || "",
      detailsText: detailsToText(item.details),
    });
    setIsModalOpen(true);
  };

  const handleDelete = async (id, title) => {
    if (!window.confirm(`Delete milestone "${title}"?`)) return;
    try {
      await api.deleteTimelineEvent(id);
      setAlert({ type: "success", text: `Deleted milestone "${title}"` });
      loadTimeline();
      refreshPortfolio();
    } catch (err) {
      setAlert({ type: "error", text: "Failed to delete: " + err.message });
    }
  };

  const handleSaveModal = async (e) => {
    e.preventDefault();
    setSaving(true);
    const { detailsText, ...rest } = formState;
    const payload = { ...rest, details: textToDetails(detailsText) };
    try {
      if (editingItem) {
        await api.updateTimelineEvent(editingItem.id, payload);
        setAlert({ type: "success", text: `Updated milestone "${formState.title}"` });
      } else {
        await api.createTimelineEvent(payload);
        setAlert({ type: "success", text: `Added new milestone "${formState.title}"` });
      }
      setIsModalOpen(false);
      loadTimeline();
      refreshPortfolio();
    } catch (err) {
      setAlert({ type: "error", text: "Failed to save: " + err.message });
    } finally {
      setSaving(false);
    }
  };

  const typeColorMap = {
    startup: "var(--cat-software)",
    education: "var(--cat-research)",
    research: "var(--cat-data)",
    career: "var(--cat-hardware)",
    statistics: "var(--cat-data)",
    idea: "var(--cat-hardware)",
  };

  return (
    <div className="admin-card">
      <div className="admin-card-header">
        <div>
          <h3 className="admin-card-title">Timeline & Milestones Sector</h3>
          <div className="admin-card-subtitle">
            Manage your personal journey timeline events, milestone years, and category icons.
          </div>
        </div>
        <button className="admin-btn admin-btn-primary" onClick={openCreateModal}>
          <VscAdd /> Add Milestone
        </button>
      </div>

      {alert && (
        <div className={`admin-alert admin-alert-${alert.type}`}>
          <span>{alert.text}</span>
          <button type="button" className="admin-alert-close" onClick={() => setAlert(null)} aria-label="Dismiss">
            <VscClose aria-hidden="true" />
          </button>
        </div>
      )}

      {loading ? (
        <div className="admin-loading">Loading timeline...</div>
      ) : timeline.length === 0 ? (
        <div className="admin-empty">
          No milestones added yet. Click "Add Milestone" to add one.
        </div>
      ) : (
        <div className="admin-table-wrapper">
          <table className="admin-table">
            <thead>
              <tr>
                <th>Year</th>
                <th>Milestone Title</th>
                <th>Category Type</th>
                <th>Description</th>
                <th style={{ textAlign: "right" }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {timeline.map((item) => (
                <tr key={item.id}>
                  <td>
                    <span
                      style={{
                        display: "inline-block",
                        padding: "4px 10px",
                        borderRadius: 6,
                        background: "var(--a-surface-2)",
                        fontWeight: 700,
                        color: "var(--a-text)",
                        fontSize: "0.85rem",
                      }}
                    >
                      {item.year}
                    </span>
                  </td>
                  <td>
                    <div className="admin-cell-title">{item.title}</div>
                    <div className="admin-cell-sub">Order #{item.sort_order}</div>
                  </td>
                  <td>
                    <span
                      className="admin-tag"
                      style={{
                        background: `color-mix(in srgb, ${typeColorMap[item.type] || "var(--a-accent)"} 12%, transparent)`,
                        borderColor: `color-mix(in srgb, ${typeColorMap[item.type] || "var(--a-accent)"} 35%, transparent)`,
                        color: typeColorMap[item.type] || "var(--a-accent)",
                        textTransform: "capitalize",
                      }}
                    >
                      {item.type}
                    </span>
                    {item.branch && (
                      <div className="admin-cell-sub" style={{ marginTop: 6, display: "flex", alignItems: "center", gap: 4 }}>
                        <VscGitMerge aria-hidden="true" /> {item.branch_event || "on"} {item.branch}
                        {Array.isArray(item.details) && item.details.length > 0 && ` · ${item.details.length} groups`}
                      </div>
                    )}
                  </td>
                  <td style={{ color: "var(--a-muted)", fontSize: "0.85rem", maxWidth: 350 }}>{item.description}</td>
                  <td style={{ textAlign: "right" }}>
                    <div className="admin-row-actions">
                      <button className="admin-btn admin-btn-secondary admin-btn-sm" onClick={() => openEditModal(item)}>
                        <VscEdit /> Edit
                      </button>
                      <button aria-label="Delete" className="admin-btn admin-btn-danger admin-btn-sm" onClick={() => handleDelete(item.id, item.title)}>
                        <VscTrash />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Modal */}
      {isModalOpen && (
        <div className="admin-modal-backdrop">
          <div className="admin-modal" style={{ maxWidth: 600 }}>
            <div className="admin-modal-header">
              <h3>
                {editingItem ? `Edit Milestone: ${editingItem.title}` : "Add Timeline Milestone"}
              </h3>
              <button type="button" className="admin-modal-close" onClick={() => setIsModalOpen(false)} aria-label="Close">
                <VscClose />
              </button>
            </div>

            <form onSubmit={handleSaveModal}>
              <div className="admin-modal-body">
                <div className="admin-grid admin-grid-2-1">
                  <div className="admin-form-group">
                    <label className="admin-label" htmlFor="timeline-field-1">Milestone Title</label>
                    <input id="timeline-field-1"
                      type="text"
                      className="admin-input"
                      value={formState.title}
                      onChange={(e) => setFormState({ ...formState, title: e.target.value })}
                      placeholder="e.g. Undergrad Life at UIU / Pivot to AI & DL"
                      required
                    />
                  </div>

                  <div className="admin-form-group">
                    <label className="admin-label" htmlFor="timeline-field-2">Year / Timeframe</label>
                    <input id="timeline-field-2"
                      type="text"
                      className="admin-input"
                      value={formState.year}
                      onChange={(e) => setFormState({ ...formState, year: e.target.value })}
                      placeholder="2024 / 2025 - Present"
                      required
                    />
                  </div>
                </div>

                <div className="admin-grid admin-grid-2">
                  <div className="admin-form-group">
                    <label className="admin-label" htmlFor="timeline-field-3">Event Category Type</label>
                    <select id="timeline-field-3"
                      className="admin-select"
                      value={formState.type}
                      onChange={(e) => setFormState({ ...formState, type: e.target.value })}
                    >
                      <option value="startup">Startup / Innovation</option>
                      <option value="education">Education</option>
                      <option value="research">Research</option>
                      <option value="career">Career & Leadership</option>
                      <option value="statistics">Skills & Design</option>
                      <option value="idea">Idea / Origin</option>
                    </select>
                  </div>

                  <div className="admin-form-group">
                    <label className="admin-label" htmlFor="timeline-field-4">Sort Order</label>
                    <input id="timeline-field-4"
                      type="number"
                      className="admin-input"
                      value={formState.sort_order}
                      onChange={(e) => setFormState({ ...formState, sort_order: parseInt(e.target.value, 10) || 1 })}
                    />
                  </div>
                </div>

                <div className="admin-form-group">
                  <label className="admin-label" htmlFor="timeline-field-5">Description</label>
                  <textarea id="timeline-field-5"
                    className="admin-textarea"
                    value={formState.description}
                    onChange={(e) => setFormState({ ...formState, description: e.target.value })}
                    rows={3}
                    placeholder="Provide a concise description of this milestone..."
                    required
                  />
                </div>

                <fieldset className="admin-panel" style={{ margin: 0 }}>
                  <legend className="admin-panel-title" style={{ padding: "0 6px", marginBottom: 0 }}>
                    <VscGitMerge aria-hidden="true" /> Side branch (optional)
                  </legend>
                  <p className="admin-helper" style={{ margin: "0 0 12px" }}>
                    A branch leaves the main line at its <strong>checkout</strong> milestone and rejoins it at its{" "}
                    <strong>merge</strong> milestone. Use the same branch name on both. A checkout with no merge shows as
                    still running.
                  </p>
                  <div className="admin-grid admin-grid-2">
                    <div className="admin-form-group">
                      <label className="admin-label" htmlFor="timeline-branch">Branch name</label>
                      <input
                        id="timeline-branch"
                        type="text"
                        className="admin-input"
                        value={formState.branch}
                        onChange={(e) => setFormState({ ...formState, branch: e.target.value.toLowerCase().replace(/[^a-z0-9,\s-]/g, "-") })}
                        placeholder="campus"
                        maxLength={40}
                        aria-describedby="timeline-branch-help"
                      />
                      <span className="admin-helper" id="timeline-branch-help">
                        Lowercase letters, numbers and dashes. A merge can list several, comma-separated
                        (<code>campus,research</code>); the first one gets the sub-commits.
                      </span>
                    </div>
                    <div className="admin-form-group">
                      <label className="admin-label" htmlFor="timeline-branch-event">This milestone…</label>
                      <select
                        id="timeline-branch-event"
                        className="admin-select"
                        value={formState.branch_event}
                        onChange={(e) => setFormState({ ...formState, branch_event: e.target.value })}
                      >
                        <option value="">is a normal milestone</option>
                        <option value="checkout">starts the branch (checkout)</option>
                        <option value="merge">ends the branch (merge)</option>
                      </select>
                    </div>
                  </div>
                  <div className="admin-form-group" style={{ marginBottom: 0 }}>
                    <label className="admin-label" htmlFor="timeline-details">Grouped sub-commits</label>
                    <textarea
                      id="timeline-details"
                      className="admin-textarea"
                      style={{ fontFamily: "var(--font-mono)", fontSize: "0.85rem", minHeight: 180 }}
                      value={formState.detailsText}
                      onChange={(e) => setFormState({ ...formState, detailsText: e.target.value })}
                      placeholder={"# Research\n**RoboNeT**: first open-source robotics repository\n# Competitions\nWon things. Lost sleep."}
                      aria-describedby="timeline-details-help"
                    />
                    <span className="admin-helper" id="timeline-details-help">
                      Start a group with <code># Group name</code>. One item per line; <code>**Bold**: text</code> adds a bold
                      lead. Shown on the branch line under a merge milestone.
                    </span>
                  </div>
                </fieldset>
              </div>

              <div className="admin-modal-footer">
                <button type="button" className="admin-btn admin-btn-secondary" onClick={() => setIsModalOpen(false)}>
                  Cancel
                </button>
                <button type="submit" className="admin-btn admin-btn-primary" disabled={saving}>
                  <VscSave /> {saving ? "Saving..." : "Save Milestone"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
