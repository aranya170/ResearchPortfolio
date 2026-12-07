import React, { useState, useEffect } from "react";
import { api, session } from "../../services/api";
import { usePortfolio } from "../../context/PortfolioContext";
import { VscSave, VscKey, VscGlobe, VscWarning, VscMail, VscSignOut, VscClose } from "react-icons/vsc";

function Alert({ alert, onClose }) {
  if (!alert) return null;
  return (
    <div className={`admin-alert admin-alert-${alert.type}`} role={alert.type === "error" ? "alert" : "status"}>
      <span>{alert.text}</span>
      <button type="button" className="admin-alert-close" onClick={onClose} aria-label="Dismiss">
        <VscClose />
      </button>
    </div>
  );
}

// Rough strength hint; the server enforces 12+ characters.
function strength(pw) {
  let score = 0;
  if (pw.length >= 12) score++;
  if (pw.length >= 16) score++;
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) score++;
  if (/\d/.test(pw)) score++;
  if (/[^a-zA-Z0-9]/.test(pw)) score++;
  return pw.length < 12 ? 0 : Math.min(score, 4);
}
const STRENGTH = ["Too short", "Weak", "Fair", "Good", "Strong"];

export default function SettingsSector({ onSignedOutEverywhere }) {
  const { portfolio, refreshPortfolio } = usePortfolio();
  const [socials, setSocials] = useState({ github: "", linkedin: "", email: "" });
  const [footer, setFooter] = useState({ copyrightText: "" });
  const [passwords, setPasswords] = useState({ currentPassword: "", newPassword: "", confirmPassword: "" });
  const [resetPassword, setResetPassword] = useState("");
  const [busy, setBusy] = useState("");
  const [alerts, setAlerts] = useState({});

  const say = (key, type, text) => setAlerts((a) => ({ ...a, [key]: { type, text } }));
  const clear = (key) => setAlerts((a) => ({ ...a, [key]: null }));

  useEffect(() => {
    const s = portfolio?.settings;
    if (s?.socials) setSocials((prev) => ({ ...prev, ...s.socials }));
    if (s?.footer) setFooter((prev) => ({ ...prev, ...s.footer }));
  }, [portfolio]);

  const saveSettings = async (e) => {
    e.preventDefault();
    setBusy("settings");
    clear("settings");
    try {
      await api.updateSettings({ socials, footer });
      say("settings", "success", "Settings saved.");
      refreshPortfolio();
    } catch (err) {
      say("settings", "error", err.message);
    } finally {
      setBusy("");
    }
  };

  const changePassword = async (e) => {
    e.preventDefault();
    clear("password");
    if (passwords.newPassword !== passwords.confirmPassword) return say("password", "error", "The new passwords don't match.");
    if (passwords.newPassword.length < 12) return say("password", "error", "Use at least 12 characters.");
    setBusy("password");
    try {
      const res = await api.changePassword({ currentPassword: passwords.currentPassword, newPassword: passwords.newPassword });
      if (res.token) session.set(res.token);
      setPasswords({ currentPassword: "", newPassword: "", confirmPassword: "" });
      say("password", "success", res.message || "Password updated.");
    } catch (err) {
      say("password", "error", err.message);
    } finally {
      setBusy("");
    }
  };

  const testEmail = async () => {
    setBusy("email");
    clear("system");
    try {
      const res = await api.testEmailDelivery();
      say("system", "success", res.message);
    } catch (err) {
      say("system", "error", err.message);
    } finally {
      setBusy("");
    }
  };

  const signOutEverywhere = async () => {
    if (!window.confirm("Sign out of every browser and device, including this one?")) return;
    try {
      await api.logout();
    } finally {
      onSignedOutEverywhere?.();
    }
  };

  const resetContent = async (e) => {
    e.preventDefault();
    if (!window.confirm("Replace ALL portfolio content with the original seed data? Messages and your account are kept. This cannot be undone.")) return;
    setBusy("reset");
    clear("reset");
    try {
      const res = await api.reseedDatabase(resetPassword);
      setResetPassword("");
      say("reset", "success", res.message);
      refreshPortfolio();
    } catch (err) {
      say("reset", "error", err.message);
    } finally {
      setBusy("");
    }
  };

  const pwScore = strength(passwords.newPassword);

  return (
    <div>
      <section className="admin-card" aria-labelledby="set-social">
        <div className="admin-card-header">
          <div>
            <h3 className="admin-card-title" id="set-social">
              <VscGlobe aria-hidden="true" /> Social links & footer
            </h3>
            <div className="admin-card-subtitle">Shown in the site header, contact section and footer.</div>
          </div>
        </div>
        <Alert alert={alerts.settings} onClose={() => clear("settings")} />
        <form onSubmit={saveSettings}>
          <div className="admin-grid admin-grid-2">
            <div className="admin-form-group">
              <label className="admin-label" htmlFor="set-github">GitHub URL</label>
              <input id="set-github" type="url" className="admin-input" value={socials.github || ""} onChange={(e) => setSocials({ ...socials, github: e.target.value })} placeholder="https://github.com/username" required />
            </div>
            <div className="admin-form-group">
              <label className="admin-label" htmlFor="set-linkedin">LinkedIn URL</label>
              <input id="set-linkedin" type="url" className="admin-input" value={socials.linkedin || ""} onChange={(e) => setSocials({ ...socials, linkedin: e.target.value })} placeholder="https://www.linkedin.com/in/username" required />
            </div>
            <div className="admin-form-group">
              <label className="admin-label" htmlFor="set-email">Contact email</label>
              <input id="set-email" type="email" className="admin-input" value={socials.email || ""} onChange={(e) => setSocials({ ...socials, email: e.target.value })} required />
            </div>
            <div className="admin-form-group">
              <label className="admin-label" htmlFor="set-footer">Footer text</label>
              <input id="set-footer" type="text" className="admin-input" value={footer.copyrightText || ""} onChange={(e) => setFooter({ ...footer, copyrightText: e.target.value })} maxLength={200} />
              <span className="admin-helper">{"{year}"} is replaced with the current year.</span>
            </div>
          </div>
          <div className="admin-form-actions">
            <button type="submit" className="admin-btn admin-btn-primary" disabled={busy === "settings"}>
              <VscSave aria-hidden="true" /> {busy === "settings" ? "Saving…" : "Save settings"}
            </button>
          </div>
        </form>
      </section>

      <section className="admin-card" aria-labelledby="set-password">
        <div className="admin-card-header">
          <div>
            <h3 className="admin-card-title" id="set-password">
              <VscKey aria-hidden="true" /> Password
            </h3>
            <div className="admin-card-subtitle">Changing it signs out every other session. Use a long passphrase you don't use anywhere else.</div>
          </div>
        </div>
        <Alert alert={alerts.password} onClose={() => clear("password")} />
        <form onSubmit={changePassword}>
          <div className="admin-grid admin-grid-3">
            <div className="admin-form-group">
              <label className="admin-label" htmlFor="pw-current">Current password</label>
              <input id="pw-current" type="password" className="admin-input" autoComplete="current-password" value={passwords.currentPassword} onChange={(e) => setPasswords({ ...passwords, currentPassword: e.target.value })} required />
            </div>
            <div className="admin-form-group">
              <label className="admin-label" htmlFor="pw-new">New password</label>
              <input id="pw-new" type="password" className="admin-input" autoComplete="new-password" minLength={12} maxLength={128} aria-describedby="pw-strength" value={passwords.newPassword} onChange={(e) => setPasswords({ ...passwords, newPassword: e.target.value })} required />
              <span className="admin-helper" id="pw-strength" aria-live="polite">
                {passwords.newPassword ? `Strength: ${STRENGTH[pwScore]}` : "At least 12 characters"}
              </span>
            </div>
            <div className="admin-form-group">
              <label className="admin-label" htmlFor="pw-confirm">Confirm new password</label>
              <input id="pw-confirm" type="password" className="admin-input" autoComplete="new-password" value={passwords.confirmPassword} aria-invalid={Boolean(passwords.confirmPassword) && passwords.confirmPassword !== passwords.newPassword} onChange={(e) => setPasswords({ ...passwords, confirmPassword: e.target.value })} required />
            </div>
          </div>
          <div className="admin-form-actions">
            <button type="button" className="admin-btn admin-btn-secondary" onClick={signOutEverywhere}>
              <VscSignOut aria-hidden="true" /> Sign out everywhere
            </button>
            <button type="submit" className="admin-btn admin-btn-primary" disabled={busy === "password"}>
              <VscKey aria-hidden="true" /> {busy === "password" ? "Updating…" : "Update password"}
            </button>
          </div>
        </form>
      </section>

      <section className="admin-card" aria-labelledby="set-system">
        <div className="admin-card-header">
          <div>
            <h3 className="admin-card-title" id="set-system">
              <VscMail aria-hidden="true" /> Email notifications
            </h3>
            <div className="admin-card-subtitle">New contact messages are emailed to you when the server's mail settings are configured.</div>
          </div>
          <button type="button" className="admin-btn admin-btn-secondary admin-btn-sm" onClick={testEmail} disabled={busy === "email"}>
            {busy === "email" ? "Sending…" : "Send test email"}
          </button>
        </div>
        <Alert alert={alerts.system} onClose={() => clear("system")} />
      </section>

      <section className="admin-card" aria-labelledby="set-danger" style={{ borderColor: "color-mix(in srgb, var(--danger) 35%, var(--border))" }}>
        <div className="admin-card-header">
          <div>
            <h3 className="admin-card-title" id="set-danger" style={{ color: "var(--danger)" }}>
              <VscWarning aria-hidden="true" style={{ color: "var(--danger)" }} /> Reset content
            </h3>
            <div className="admin-card-subtitle">
              Replaces every section with the original seed content. Use it to recover from unwanted edits. Messages, uploads
              and your account are kept.
            </div>
          </div>
        </div>
        <Alert alert={alerts.reset} onClose={() => clear("reset")} />
        <form onSubmit={resetContent}>
          <div className="admin-form-group" style={{ maxWidth: 360 }}>
            <label className="admin-label" htmlFor="reset-pw">Confirm with your password</label>
            <input id="reset-pw" type="password" className="admin-input" autoComplete="current-password" value={resetPassword} onChange={(e) => setResetPassword(e.target.value)} required />
          </div>
          <button type="submit" className="admin-btn admin-btn-danger" disabled={busy === "reset" || !resetPassword}>
            {busy === "reset" ? "Resetting…" : "Reset all content"}
          </button>
        </form>
      </section>
    </div>
  );
}
