import React, { useState, useEffect } from "react";
import { api, getAssetUrl } from "../../services/api";
import { usePortfolio } from "../../context/PortfolioContext";
import {
  VscAdd,
  VscEdit,
  VscTrash,
  VscCloudUpload,
  VscSave,
  VscClose,
  VscFileCode,
  VscDeviceCameraVideo,
  VscGripper,
  VscChevronUp,
  VscChevronDown,
  VscListSelection,
  VscSplitHorizontal,
  VscCheck,
} from "react-icons/vsc";

export default function ProjectsSector() {
  const { refreshPortfolio } = usePortfolio();
  const imageInputRef = React.useRef(null);
  const videoInputRef = React.useRef(null);
  const [projects, setProjects] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeCategory, setActiveCategory] = useState("All");
  const [viewMode, setViewMode] = useState("table"); // "table" or "board"
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingProject, setEditingProject] = useState(null);
  const [alert, setAlert] = useState(null);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadingVideo, setUploadingVideo] = useState(false);
  const [availableVideos, setAvailableVideos] = useState([]);

  // Drag & Slide Ordering State
  const [draggedIndex, setDraggedIndex] = useState(null);
  const [dragOverIndex, setDragOverIndex] = useState(null);
  const [dragOverPosition, setDragOverPosition] = useState(null); // "top" or "bottom"
  const [orderSyncing, setOrderSyncing] = useState(false);

  // Form State for Create/Edit Modal
  const [formState, setFormState] = useState({
    category: "Software",
    name: "",
    image: "",
    video: "",
    github: "",
    website: "",
    medium: "",
    tableau: "",
    dataset: "",
    tags: [],
    sort_order: 1,
    files: [{ name: "README.md", type: "info", content: "", language: "markdown", sort_order: 1 }],
  });

  const loadProjects = async () => {
    try {
      setLoading(true);
      const res = await api.getProjects();
      if (res && res.success) {
        setProjects(res.data || []);
      }
    } catch (err) {
      setAlert({ type: "error", text: "Failed to load projects: " + err.message });
    } finally {
      setLoading(false);
    }
  };

  const loadAvailableVideos = async () => {
    try {
      const res = await api.getMediaVideos();
      if (res && res.success && Array.isArray(res.data)) {
        setAvailableVideos(res.data);
      }
    } catch (err) {
      console.warn("Could not load media videos list:", err);
    }
  };

  useEffect(() => {
    loadProjects();
    loadAvailableVideos();
  }, []);

  const openCreateModal = () => {
    setEditingProject(null);
    setFormState({
      category: activeCategory === "All" ? "Software" : activeCategory,
      name: "",
      image: "",
      video: "",
      github: "",
      website: "",
      medium: "",
      tableau: "",
      dataset: "",
      tags: [],
      sort_order: projects.length + 1,
      files: [
        {
          name: "README.md",
          type: "info",
          content: "",
          language: "markdown",
          sort_order: 1,
        },
      ],
    });
    loadAvailableVideos();
    setIsModalOpen(true);
  };

  const openEditModal = (project) => {
    setEditingProject(project);
    let tags = project.tags;
    if (typeof tags === "string") {
      try {
        tags = JSON.parse(tags);
      } catch (e) {
        tags = [];
      }
    }
    setFormState({
      category: project.category || "Software",
      name: project.name || "",
      image: project.image || "",
      video: project.video || project.video_url || "",
      github: project.github || "",
      website: project.website || "",
      medium: project.medium || "",
      tableau: project.tableau || "",
      dataset: project.dataset || "",
      tags: tags || [],
      sort_order: project.sort_order || 1,
      files:
        project.files && project.files.length > 0
          ? project.files
          : [{ name: "README.md", type: "info", content: "", language: "markdown", sort_order: 1 }],
    });
    loadAvailableVideos();
    setIsModalOpen(true);
  };

  const handleDelete = async (id, name) => {
    if (!window.confirm(`Are you sure you want to delete project "${name}"?`)) return;
    try {
      await api.deleteProject(id);
      setAlert({ type: "success", text: `Deleted project "${name}"` });
      loadProjects();
      refreshPortfolio();
    } catch (err) {
      setAlert({ type: "error", text: "Failed to delete project: " + err.message });
    }
  };

  const handleImageUpload = async (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    try {
      setUploading(true);
      setAlert(null);
      const res = await api.uploadFile(file);
      const uploadedUrl = res?.url || res?.file?.url;
      if (uploadedUrl) {
        setFormState((prev) => ({ ...prev, image: uploadedUrl }));
        setAlert({ type: "success", text: `Thumbnail "${file.name}" uploaded successfully!` });
      }
    } catch (err) {
      setAlert({ type: "error", text: "Upload failed: " + err.message });
    } finally {
      setUploading(false);
      if (imageInputRef.current) {
        imageInputRef.current.value = "";
      }
    }
  };

  const handleVideoUpload = async (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    try {
      setUploadingVideo(true);
      setAlert(null);
      const res = await api.uploadFile(file);
      const uploadedUrl = res?.url || res?.file?.url;
      if (uploadedUrl) {
        setFormState((prev) => ({ ...prev, video: uploadedUrl }));
        setAlert({ type: "success", text: `Video "${file.name}" uploaded successfully!` });
        loadAvailableVideos();
      }
    } catch (err) {
      setAlert({ type: "error", text: "Video upload failed: " + err.message });
    } finally {
      setUploadingVideo(false);
      if (videoInputRef.current) {
        videoInputRef.current.value = "";
      }
    }
  };

  // ==================== SLIDING & DRAG REORDERING ====================
  const persistReorderedProjects = async (newFilteredList, movedName, newPosition) => {
    let updatedProjects;
    if (activeCategory === "All") {
      updatedProjects = newFilteredList.map((p, idx) => ({ ...p, sort_order: idx + 1 }));
    } else {
      // Reorder only within the slots this category already occupies, so other
      // categories (and the category order on the public site) stay put.
      const filteredIds = new Set(newFilteredList.map((p) => p.id));
      let next = 0;
      updatedProjects = projects
        .map((p) => (filteredIds.has(p.id) ? newFilteredList[next++] : p))
        .map((p, idx) => ({ ...p, sort_order: idx + 1 }));
    }

    setProjects(updatedProjects);
    setOrderSyncing(true);
    setAlert({
      type: "success",
      text: `Order updated: "${movedName}" moved to position #${newPosition}!`,
    });

    try {
      const payload = updatedProjects.map((p, idx) => ({ id: p.id, sort_order: idx + 1 }));
      await api.reorderProjects(payload);
      refreshPortfolio();
    } catch (err) {
      setAlert({ type: "error", text: "Failed to persist new order: " + err.message });
    } finally {
      setOrderSyncing(false);
    }
  };

  const handleSlide = async (index, direction) => {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= filteredProjects.length) return;

    const items = [...filteredProjects];
    const [movedItem] = items.splice(index, 1);
    items.splice(targetIndex, 0, movedItem);

    await persistReorderedProjects(items, movedItem.name, targetIndex + 1);
  };

  const handleDragStart = (e, index) => {
    setDraggedIndex(index);
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", String(index));
  };

  const handleDragOver = (e, index) => {
    e.preventDefault();
    if (draggedIndex === null || draggedIndex === index) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const midY = rect.top + rect.height / 2;
    const position = e.clientY < midY ? "top" : "bottom";
    setDragOverIndex(index);
    setDragOverPosition(position);
  };

  const handleDrop = async (e, targetIndex) => {
    e.preventDefault();
    if (draggedIndex === null || draggedIndex === undefined) return;
    if (draggedIndex === targetIndex) {
      setDraggedIndex(null);
      setDragOverIndex(null);
      setDragOverPosition(null);
      return;
    }

    const items = [...filteredProjects];
    const [draggedItem] = items.splice(draggedIndex, 1);

    let insertIndex = targetIndex;
    if (dragOverPosition === "bottom") {
      insertIndex = draggedIndex < targetIndex ? targetIndex : targetIndex + 1;
    } else {
      insertIndex = draggedIndex < targetIndex ? targetIndex - 1 : targetIndex;
    }

    insertIndex = Math.max(0, Math.min(items.length, insertIndex));
    items.splice(insertIndex, 0, draggedItem);

    setDraggedIndex(null);
    setDragOverIndex(null);
    setDragOverPosition(null);

    await persistReorderedProjects(items, draggedItem.name, insertIndex + 1);
  };

  const handleDragEnd = () => {
    setDraggedIndex(null);
    setDragOverIndex(null);
    setDragOverPosition(null);
  };

  const handleAddTag = (e) => {
    if (e.key === "Enter" && e.target.value.trim()) {
      e.preventDefault();
      const val = e.target.value.trim();
      if (!formState.tags.includes(val)) {
        setFormState((prev) => ({ ...prev, tags: [...prev.tags, val] }));
      }
      e.target.value = "";
    }
  };

  const handleRemoveTag = (tagToRemove) => {
    setFormState((prev) => ({
      ...prev,
      tags: prev.tags.filter((t) => t !== tagToRemove),
    }));
  };

  const handleAddFile = () => {
    setFormState((prev) => ({
      ...prev,
      files: [
        ...prev.files,
        {
          name: "new_file.md",
          type: "info",
          content: "",
          language: "markdown",
          sort_order: prev.files.length + 1,
        },
      ],
    }));
  };

  const handleUpdateFile = (index, field, value) => {
    const updated = [...formState.files];
    updated[index] = { ...updated[index], [field]: value };
    setFormState((prev) => ({ ...prev, files: updated }));
  };

  const handleRemoveFile = (index) => {
    setFormState((prev) => ({
      ...prev,
      files: prev.files.filter((_, i) => i !== index),
    }));
  };

  const handleSaveModal = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (editingProject) {
        await api.updateProject(editingProject.id, formState);
        setAlert({ type: "success", text: `Updated "${formState.name}"` });
      } else {
        await api.createProject(formState);
        setAlert({ type: "success", text: `Created new project "${formState.name}"` });
      }
      setIsModalOpen(false);
      loadProjects();
      refreshPortfolio();
    } catch (err) {
      setAlert({ type: "error", text: "Failed to save project: " + err.message });
    } finally {
      setSaving(false);
    }
  };

  const defaultCategories = ["Software", "Research", "Hardware", "SQL", "Python", "Tableau"];
  const existingCategories = Array.from(new Set(projects.map((p) => p.category).filter(Boolean)));
  const allCategoriesList = Array.from(new Set([...defaultCategories, ...existingCategories]));
  const categories = ["All", ...allCategoriesList];

  const filteredProjects =
    activeCategory === "All"
      ? projects
      : projects.filter(
          (p) => (p.category || "Software").toLowerCase() === activeCategory.toLowerCase()
        );

  return (
    <div className="admin-card">
      <div className="admin-card-header">
        <div>
          <h3 className="admin-card-title">Projects & Interactive Code Viewer Sector</h3>
          <div className="admin-card-subtitle">
            Manage Software, Research, Hardware, SQL, Python, and Tableau projects, attached code files, and notebooks.
          </div>
        </div>
        <button className="admin-btn admin-btn-primary" onClick={openCreateModal}>
          <VscAdd /> Add New Project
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

      {/* Category Tabs & View Switcher */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 18, flexWrap: "wrap", gap: 12 }}>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {categories.map((cat) => (
            <button
              key={cat}
              onClick={() => setActiveCategory(cat)}
              className={`admin-btn ${
                activeCategory === cat ? "admin-btn-primary" : "admin-btn-secondary"
              } admin-btn-sm`}
            >
              {cat} (
              {cat === "All"
                ? projects.length
                : projects.filter(
                    (p) => (p.category || "").toLowerCase() === cat.toLowerCase()
                  ).length}
              )
            </button>
          ))}
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          {orderSyncing && (
            <span style={{ fontSize: "0.78rem", color: "var(--a-accent)", display: "flex", alignItems: "center", gap: 4 }}>
              <span className="admin-status-dot online" style={{ width: 6, height: 6 }} /> Syncing order...
            </span>
          )}

          <div className="admin-segment" role="group" aria-label="Layout">
            <button
              type="button"
              className={`admin-segment-btn ${viewMode === "table" ? "active" : ""}`}
              aria-pressed={viewMode === "table"}
              onClick={() => setViewMode("table")}
              title="Table View with Slide Controls"
            >
              <VscListSelection aria-hidden="true" /> Table
            </button>
            <button
              type="button"
              className={`admin-segment-btn ${viewMode === "board" ? "active" : ""}`}
              aria-pressed={viewMode === "board"}
              onClick={() => setViewMode("board")}
              title="Slide Cards Board View"
            >
              <VscSplitHorizontal aria-hidden="true" /> Board
            </button>
          </div>
        </div>
      </div>

      <div style={{ fontSize: "0.8rem", color: "var(--a-muted)", marginBottom: 14, display: "flex", alignItems: "center", gap: 6, background: "var(--a-accent-soft)", padding: "8px 12px", borderRadius: 6, border: "1px solid var(--a-accent-border)" }}>
        <span style={{ color: "var(--a-accent)", fontWeight: 700 }}>Reorder:</span>
        <span>Drag any row using the grip handle <VscGripper style={{ verticalAlign: "middle" }} /> or click the ▲ / ▼ slide buttons to change project order. Changes save automatically.</span>
      </div>

      {loading ? (
        <div className="admin-loading">Loading projects...</div>
      ) : filteredProjects.length === 0 ? (
        <div className="admin-empty">
          No projects found in category "{activeCategory}". Click "Add New Project" to create one.
        </div>
      ) : viewMode === "table" ? (
        <div className="admin-table-wrapper">
          <table className="admin-table">
            <thead>
              <tr>
                <th style={{ width: 90 }}>Order / Slide</th>
                <th style={{ width: 54 }}>Img</th>
                <th>Name</th>
                <th>Category</th>
                <th>Tags</th>
                <th>Attached Files</th>
                <th>Links</th>
                <th style={{ textAlign: "right" }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredProjects.map((p, idx) => {
                const isDragging = draggedIndex === idx;
                const isDragOverTop = dragOverIndex === idx && dragOverPosition === "top";
                const isDragOverBottom = dragOverIndex === idx && dragOverPosition === "bottom";
                const rowClass = `admin-drag-row ${isDragging ? "is-dragging" : ""} ${
                  isDragOverTop ? "is-drag-over-top" : isDragOverBottom ? "is-drag-over-bottom" : ""
                }`;

                return (
                  <tr
                    key={p.id}
                    className={rowClass}
                    draggable
                    onDragStart={(e) => handleDragStart(e, idx)}
                    onDragOver={(e) => handleDragOver(e, idx)}
                    onDrop={(e) => handleDrop(e, idx)}
                    onDragEnd={handleDragEnd}
                  >
                    <td>
                      <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                        <span
                          className="admin-drag-handle"
                          title="Drag to slide and reorder position"
                        >
                          <VscGripper style={{ fontSize: "1.1rem" }} />
                        </span>

                        <span className={`admin-order-badge ${idx < 3 ? "top-order" : ""}`}>
                          #{idx + 1}
                        </span>

                        <div className="admin-slide-ctrls">
                          <button
                            type="button"
                            className="admin-slide-btn"
                            disabled={idx === 0}
                            onClick={() => handleSlide(idx, -1)}
                            title="Slide Up"
                          >
                            <VscChevronUp />
                          </button>
                          <button
                            type="button"
                            className="admin-slide-btn"
                            disabled={idx === filteredProjects.length - 1}
                            onClick={() => handleSlide(idx, 1)}
                            title="Slide Down"
                          >
                            <VscChevronDown />
                          </button>
                        </div>
                      </div>
                    </td>

                    <td>
                      {p.image ? (
                        <img
                          src={getAssetUrl(p.image)}
                          alt={p.name}
                          onError={(e) => {
                            e.target.style.display = "none";
                          }}
                          style={{ width: 40, height: 40, borderRadius: 6, objectFit: "cover", border: "1px solid var(--a-border)" }}
                        />
                      ) : (
                        <div
                          style={{
                            width: 40,
                            height: 40,
                            borderRadius: 6,
                            background: "var(--a-surface-2)",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            color: "var(--a-muted)",
                          }}
                        >
                          <VscFileCode />
                        </div>
                      )}
                    </td>

                    <td>
                      <div className="admin-cell-title">{p.name}</div>
                      <div style={{ fontSize: "0.76rem", color: "var(--a-muted)", display: "flex", gap: 6, alignItems: "center", marginTop: 2 }}>
                        {p.video && (
                          <span
                            style={{
                              background: "color-mix(in srgb, var(--cat-hardware) 14%, transparent)",
                              color: "var(--cat-hardware)",
                              padding: "1px 6px",
                              borderRadius: 3,
                              fontSize: "0.72rem",
                              display: "inline-flex",
                              alignItems: "center",
                              gap: 3,
                            }}
                          >
                            <VscDeviceCameraVideo /> Video Demo
                          </span>
                        )}
                      </div>
                    </td>

                    <td>
                      <span
                        className="admin-tag"
                        style={{ background: "var(--a-info-soft)", color: "var(--a-info)" }}
                      >
                        {p.category || "Software"}
                      </span>
                    </td>

                    <td>
                      <div style={{ maxWidth: 180 }}>
                        {(Array.isArray(p.tags) ? p.tags : []).slice(0, 3).map((tag, i) => (
                          <span key={i} className="admin-tag">
                            {tag}
                          </span>
                        ))}
                        {(p.tags || []).length > 3 && (
                          <span style={{ fontSize: "0.75rem", color: "var(--a-muted)" }}>
                            +{p.tags.length - 3}
                          </span>
                        )}
                      </div>
                    </td>

                    <td>
                      <div style={{ fontSize: "0.82rem", color: "var(--a-text-2)" }}>
                        {(p.files || []).length} files:{" "}
                        <span style={{ color: "var(--a-accent)" }}>
                          {(p.files || []).map((f) => f.name).join(", ")}
                        </span>
                      </div>
                    </td>

                    <td>
                      <div style={{ display: "flex", gap: 6, fontSize: "0.82rem", flexWrap: "wrap" }}>
                        {p.github && (
                          <a
                            href={p.github}
                            target="_blank"
                            rel="noopener noreferrer"
                            style={{ color: "var(--a-info)" }}
                          >
                            GitHub
                          </a>
                        )}
                        {p.website && (
                          <a
                            href={p.website}
                            target="_blank"
                            rel="noopener noreferrer"
                            style={{ color: "var(--a-accent)" }}
                          >
                            Live Site
                          </a>
                        )}
                        {p.medium && (
                          <a
                            href={p.medium}
                            target="_blank"
                            rel="noopener noreferrer"
                            style={{ color: "var(--cat-hardware)" }}
                          >
                            Medium
                          </a>
                        )}
                        {p.tableau && (
                          <a
                            href={p.tableau}
                            target="_blank"
                            rel="noopener noreferrer"
                            style={{ color: "var(--cat-hardware)" }}
                          >
                            Tableau
                          </a>
                        )}
                      </div>
                    </td>

                    <td style={{ textAlign: "right" }}>
                      <div className="admin-row-actions">
                        <button
                          className="admin-btn admin-btn-secondary admin-btn-sm"
                          onClick={() => openEditModal(p)}
                        >
                          <VscEdit /> Edit
                        </button>
                        <button aria-label="Delete"
                          className="admin-btn admin-btn-danger admin-btn-sm"
                          onClick={() => handleDelete(p.id, p.name)}
                        >
                          <VscTrash />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        /* Slide Cards Board View */
        <div className="admin-slide-board">
          {filteredProjects.map((p, idx) => {
            const isDragging = draggedIndex === idx;
            const isOver = dragOverIndex === idx;
            return (
              <div
                key={p.id}
                className={`admin-slide-card ${isDragging ? "is-dragging" : ""} ${
                  isOver ? "is-drag-over" : ""
                }`}
                draggable
                onDragStart={(e) => handleDragStart(e, idx)}
                onDragOver={(e) => handleDragOver(e, idx)}
                onDrop={(e) => handleDrop(e, idx)}
                onDragEnd={handleDragEnd}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    <span className="admin-drag-handle" title="Drag card to slide">
                      <VscGripper style={{ fontSize: "1.1rem" }} />
                    </span>
                    <span className={`admin-order-badge ${idx < 3 ? "top-order" : ""}`}>
                      Position #{idx + 1}
                    </span>
                  </div>

                  <div className="admin-slide-ctrls">
                    <button
                      type="button"
                      className="admin-slide-btn"
                      disabled={idx === 0}
                      onClick={() => handleSlide(idx, -1)}
                      title="Slide Left / Earlier"
                    >
                      ◀
                    </button>
                    <button
                      type="button"
                      className="admin-slide-btn"
                      disabled={idx === filteredProjects.length - 1}
                      onClick={() => handleSlide(idx, 1)}
                      title="Slide Right / Later"
                    >
                      ▶
                    </button>
                  </div>
                </div>

                <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
                  {p.image ? (
                    <img
                      src={getAssetUrl(p.image)}
                      alt={p.name}
                      style={{ width: 48, height: 48, borderRadius: 8, objectFit: "cover", border: "1px solid var(--a-border)" }}
                    />
                  ) : (
                    <div style={{ width: 48, height: 48, borderRadius: 8, background: "var(--a-surface-2)", display: "flex", alignItems: "center", justifyContent: "center", color: "var(--a-muted)" }}>
                      <VscFileCode />
                    </div>
                  )}
                  <div style={{ flex: 1, overflow: "hidden" }}>
                    <div style={{ fontWeight: 600, color: "var(--a-text)", fontSize: "0.95rem", textOverflow: "ellipsis", overflow: "hidden", whiteSpace: "nowrap" }}>
                      {p.name}
                    </div>
                    <span className="admin-tag" style={{ marginTop: 4 }}>
                      {p.category || "Software"}
                    </span>
                  </div>
                </div>

                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 4, paddingTop: 8, borderTop: "1px solid var(--a-border)" }}>
                  <span style={{ fontSize: "0.75rem", color: "var(--a-muted)" }}>
                    {(p.files || []).length} attached files
                  </span>
                  <div style={{ display: "flex", gap: 6 }}>
                    <button
                      className="admin-btn admin-btn-secondary admin-btn-sm"
                      onClick={() => openEditModal(p)}
                      style={{ padding: "3px 8px", fontSize: "0.78rem" }}
                    >
                      <VscEdit /> Edit
                    </button>
                    <button aria-label="Delete"
                      className="admin-btn admin-btn-danger admin-btn-sm"
                      onClick={() => handleDelete(p.id, p.name)}
                      style={{ padding: "3px 8px", fontSize: "0.78rem" }}
                    >
                      <VscTrash />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Project Create/Edit Modal */}
      {isModalOpen && (
        <div className="admin-modal-backdrop">
          <div className="admin-modal" style={{ maxWidth: 750 }}>
            <div className="admin-modal-header">
              <h3>
                {editingProject ? `Edit Project: ${editingProject.name}` : "Add New Project"}
              </h3>
              <button type="button" className="admin-modal-close" onClick={() => setIsModalOpen(false)} aria-label="Close">
                <VscClose />
              </button>
            </div>

            <form onSubmit={handleSaveModal}>
              <div className="admin-modal-body">
                {alert && (
                  <div className={`admin-alert admin-alert-${alert.type}`} style={{ marginBottom: 16 }}>
                    <span>{alert.text}</span>
                    <button type="button" className="admin-alert-close" onClick={() => setAlert(null)} aria-label="Dismiss">
                      <VscClose aria-hidden="true" />
                    </button>
                  </div>
                )}

                <div className="admin-grid admin-grid-2">
                  <div className="admin-form-group">
                    <label className="admin-label" htmlFor="projects-field-1">Category</label>
                    <select id="projects-field-1"
                      className="admin-select"
                      value={formState.category}
                      onChange={(e) => setFormState({ ...formState, category: e.target.value })}
                    >
                      {allCategoriesList.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="admin-form-group">
                    <label className="admin-label" htmlFor="projects-field-2">Sort Order</label>
                    <input id="projects-field-2"
                      type="number"
                      className="admin-input"
                      value={formState.sort_order}
                      onChange={(e) =>
                        setFormState({
                          ...formState,
                          sort_order: parseInt(e.target.value, 10) || 1,
                        })
                      }
                    />
                  </div>
                </div>

                <div className="admin-form-group">
                  <label className="admin-label" htmlFor="projects-field-3">Project Title</label>
                  <input id="projects-field-3"
                    type="text"
                    className="admin-input"
                    value={formState.name}
                    onChange={(e) => setFormState({ ...formState, name: e.target.value })}
                    placeholder="Project Title"
                    required
                  />
                </div>

                <div className="admin-form-group">
                  <label className="admin-label" htmlFor="projects-field-4">Project Thumbnail Image URL or Upload</label>
                  <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
                    <input id="projects-field-4"
                      type="text"
                      className="admin-input"
                      value={formState.image}
                      onChange={(e) => setFormState({ ...formState, image: e.target.value })}
                      placeholder="/assets/uiu_robotics.png or /uploads/..."
                    />
                    <label
                      className="admin-btn admin-btn-secondary admin-btn-sm"
                      style={{ cursor: "pointer", whiteSpace: "nowrap" }}
                    >
                      <VscCloudUpload /> {uploading ? "Uploading..." : "Upload Image"}
                      <input
                        ref={imageInputRef}
                        type="file"
                        accept="image/*"
                        onChange={handleImageUpload}
                        style={{ display: "none" }}
                      />
                    </label>
                  </div>
                  {formState.image && (
                    <div style={{ marginTop: 10, display: "flex", alignItems: "center", gap: 12, background: "var(--a-surface-2)", padding: 8, borderRadius: 6, border: "1px solid var(--a-border)" }}>
                      <img
                        src={getAssetUrl(formState.image)}
                        alt="Thumbnail preview"
                        onError={(e) => {
                          e.target.style.opacity = "0.3";
                        }}
                        style={{ width: 50, height: 50, objectFit: "cover", borderRadius: 6, border: "1px solid var(--a-border)" }}
                      />
                      <div style={{ flex: 1, overflow: "hidden" }}>
                        <div style={{ fontSize: "0.8rem", color: "var(--a-text)", fontWeight: 600, textOverflow: "ellipsis", overflow: "hidden", whiteSpace: "nowrap" }}>
                          Selected Thumbnail
                        </div>
                        <div style={{ fontSize: "0.72rem", color: "var(--a-muted)", textOverflow: "ellipsis", overflow: "hidden", whiteSpace: "nowrap" }}>
                          {formState.image}
                        </div>
                      </div>
                      <button
                        type="button"
                        className="admin-btn admin-btn-secondary admin-btn-sm"
                        style={{ fontSize: "0.75rem", padding: "4px 8px" }}
                        onClick={() => setFormState({ ...formState, image: "" })}
                      >
                        Clear
                      </button>
                    </div>
                  )}
                </div>

                {/* Project Demo Video (Hardware & Screencasts) */}
                <div className="admin-form-group" style={{ background: "var(--a-surface-2)", padding: 14, borderRadius: 8, border: "1px solid var(--a-border)" }}>
                  <label className="admin-label" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }} htmlFor="projects-field-5">
                    <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
                      <VscDeviceCameraVideo style={{ color: "var(--cat-hardware)" }} /> Project Demo Video (Hardware & Screencasts)
                    </span>
                    {formState.video && (
                      <button
                        type="button"
                        onClick={() => setFormState({ ...formState, video: "" })}
                        style={{ background: "none", border: "none", color: "var(--a-danger)", cursor: "pointer", fontSize: "0.78rem" }}
                      >
                        <VscClose aria-hidden="true" /> Remove video
                      </button>
                    )}
                  </label>

                  <div style={{ display: "flex", gap: 10, alignItems: "center", marginBottom: 10 }}>
                    <input id="projects-field-5"
                      type="text"
                      className="admin-input"
                      value={formState.video}
                      onChange={(e) => setFormState({ ...formState, video: e.target.value })}
                      placeholder="/assets/hardware_videos/Delta Arm.mp4, /uploads/..., or https://..."
                    />
                    <label
                      className="admin-btn admin-btn-secondary admin-btn-sm"
                      style={{ cursor: "pointer", whiteSpace: "nowrap" }}
                    >
                      <VscCloudUpload /> {uploadingVideo ? "Uploading..." : "Upload Video"}
                      <input
                        ref={videoInputRef}
                        type="file"
                        accept="video/*,.mp4,.webm,.ogg,.mov,.mkv"
                        onChange={handleVideoUpload}
                        style={{ display: "none" }}
                      />
                    </label>
                  </div>

                  {/* Dropdown for quick selection from existing hardware videos & uploaded videos */}
                  {availableVideos.length > 0 && (
                    <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
                      <span style={{ fontSize: "0.78rem", color: "var(--a-muted)", whiteSpace: "nowrap" }}>Choose Existing:</span>
                      <select
                        className="admin-input"
                        style={{ fontSize: "0.82rem", padding: "5px 8px", background: "var(--a-surface-2)" }}
                        value={formState.video || ""}
                        onChange={(e) => setFormState({ ...formState, video: e.target.value })}
                      >
                        <option value="">-- Select from {availableVideos.length} found video assets --</option>
                        {availableVideos.map((v, vIdx) => (
                          <option key={vIdx} value={v.url}>
                            {v.label} ({(v.size / (1024 * 1024)).toFixed(1)} MB)
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  {/* Inline Video Preview */}
                  {formState.video && (
                    <div style={{ marginTop: 10, borderRadius: 6, overflow: "hidden", background: "var(--a-surface-2)", border: "1px solid var(--a-border)", maxHeight: 180, display: "flex", justifyContent: "center" }}>
                      <video
                        src={getAssetUrl(formState.video)}
                        controls
                        playsInline
                        preload="metadata"
                        style={{ maxHeight: 180, width: "100%", objectFit: "contain" }}
                      />
                    </div>
                  )}
                </div>

                <div className="admin-grid admin-grid-2">
                  <div className="admin-form-group">
                    <label className="admin-label" htmlFor="projects-field-6">GitHub Repository Link</label>
                    <input id="projects-field-6"
                      type="url"
                      className="admin-input"
                      value={formState.github}
                      onChange={(e) => setFormState({ ...formState, github: e.target.value })}
                      placeholder="https://github.com/..."
                    />
                  </div>

                  <div className="admin-form-group">
                    <label className="admin-label" htmlFor="projects-field-7">Live Website / Demo Link</label>
                    <input id="projects-field-7"
                      type="url"
                      className="admin-input"
                      value={formState.website}
                      onChange={(e) => setFormState({ ...formState, website: e.target.value })}
                      placeholder="https://..."
                    />
                  </div>
                </div>

                <div className="admin-grid admin-grid-3">
                  <div className="admin-form-group">
                    <label className="admin-label" htmlFor="projects-field-8">Medium Article Link</label>
                    <input id="projects-field-8"
                      type="url"
                      className="admin-input"
                      value={formState.medium}
                      onChange={(e) => setFormState({ ...formState, medium: e.target.value })}
                      placeholder="https://medium.com/..."
                    />
                  </div>

                  <div className="admin-form-group">
                    <label className="admin-label" htmlFor="projects-field-9">Tableau Dashboard Link</label>
                    <input id="projects-field-9"
                      type="url"
                      className="admin-input"
                      value={formState.tableau}
                      onChange={(e) => setFormState({ ...formState, tableau: e.target.value })}
                      placeholder="https://public.tableau.com/..."
                    />
                  </div>

                  <div className="admin-form-group">
                    <label className="admin-label" htmlFor="projects-field-10">Dataset Link</label>
                    <input id="projects-field-10"
                      type="url"
                      className="admin-input"
                      value={formState.dataset}
                      onChange={(e) => setFormState({ ...formState, dataset: e.target.value })}
                      placeholder="https://kaggle.com/..."
                    />
                  </div>
                </div>

                <div className="admin-form-group">
                  <label className="admin-label">Tags / Technologies (Press Enter to add)</label>
                  <div className="admin-tags-input-container">
                    {formState.tags.map((tag, i) => (
                      <span key={i} className="admin-tag">
                        {tag}
                        <button type="button" onClick={() => handleRemoveTag(tag)}>
                          <VscClose aria-hidden="true" />
                        </button>
                      </span>
                    ))}
                    <input
                      type="text"
                      className="admin-tag-inner-input"
                      placeholder="Add tag and press Enter..."
                      onKeyDown={handleAddTag}
                    />
                  </div>
                </div>

                {/* Attached Code / Info Files */}
                <div style={{ marginTop: 24 }}>
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      marginBottom: 12,
                    }}
                  >
                    <div>
                      <h4 style={{ margin: 0, color: "var(--a-text)", fontSize: "0.95rem" }}>
                        Attached Files & Code Tabs ({formState.files.length})
                      </h4>
                      <div className="admin-cell-sub">
                        Files render as interactive sidebar tabs in the code viewer.
                      </div>
                    </div>
                    <button
                      type="button"
                      className="admin-btn admin-btn-secondary admin-btn-sm"
                      onClick={handleAddFile}
                    >
                      <VscAdd /> Add File
                    </button>
                  </div>

                  {formState.files.map((file, fIdx) => (
                    <div
                      key={fIdx}
                      style={{
                        background: "var(--a-surface-2)",
                        border: "1px solid var(--a-border)",
                        borderRadius: 8,
                        padding: 14,
                        marginBottom: 12,
                      }}
                    >
                      <div
                        style={{
                          display: "grid",
                          gridTemplateColumns: "2fr 1fr 1fr auto",
                          gap: 10,
                          alignItems: "center",
                          marginBottom: 10,
                        }}
                      >
                        <div>
                          <label style={{ fontSize: "0.75rem", color: "var(--a-muted)", display: "block" }}>
                            Filename
                          </label>
                          <input
                            type="text"
                            className="admin-input"
                            style={{ padding: "6px 10px" }}
                            value={file.name}
                            onChange={(e) => handleUpdateFile(fIdx, "name", e.target.value)}
                            placeholder="README.md / query.sql / model.ipynb"
                            required
                          />
                        </div>
                        <div>
                          <label style={{ fontSize: "0.75rem", color: "var(--a-muted)", display: "block" }}>
                            Type
                          </label>
                          <select
                            className="admin-select"
                            style={{ padding: "6px 10px" }}
                            value={file.type}
                            onChange={(e) => handleUpdateFile(fIdx, "type", e.target.value)}
                          >
                            <option value="info">Info / Overview</option>
                            <option value="code">Code Snippet</option>
                            <option value="notebook">Notebook / Iframe Link</option>
                          </select>
                        </div>
                        <div>
                          <label style={{ fontSize: "0.75rem", color: "var(--a-muted)", display: "block" }}>
                            Language
                          </label>
                          <input
                            type="text"
                            className="admin-input"
                            style={{ padding: "6px 10px" }}
                            value={file.language || "markdown"}
                            onChange={(e) => handleUpdateFile(fIdx, "language", e.target.value)}
                            placeholder="markdown / sql / python / js"
                          />
                        </div>
                        <div style={{ alignSelf: "flex-end" }}>
                          <button aria-label="Delete"
                            type="button"
                            className="admin-btn admin-btn-danger admin-btn-sm"
                            onClick={() => handleRemoveFile(fIdx)}
                            title="Remove File"
                            disabled={formState.files.length === 1}
                          >
                            <VscTrash />
                          </button>
                        </div>
                      </div>

                      <div>
                        <label style={{ fontSize: "0.75rem", color: "var(--a-muted)", display: "block" }}>
                          {file.type === "notebook"
                            ? "Iframe / NBViewer URL"
                            : "File Content / Markdown Description / SQL Query"}
                        </label>
                        <textarea
                          className="admin-textarea"
                          rows={file.type === "code" ? 6 : 3}
                          value={file.content || ""}
                          onChange={(e) => handleUpdateFile(fIdx, "content", e.target.value)}
                          placeholder={
                            file.type === "notebook"
                              ? "https://nbviewer.org/..."
                              : file.type === "code"
                              ? "SELECT * FROM dataset..."
                              : "Project overview and description..."
                          }
                          required
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="admin-modal-footer">
                <button
                  type="button"
                  className="admin-btn admin-btn-secondary"
                  onClick={() => setIsModalOpen(false)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="admin-btn admin-btn-primary"
                  disabled={saving}
                >
                  <VscSave /> {saving ? "Saving..." : "Save Project"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
