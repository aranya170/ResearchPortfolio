import React, { useState, useRef, useEffect } from "react";
import { api, session } from "../services/api";
import { VscArrowLeft, VscEye, VscEyeClosed, VscLock } from "react-icons/vsc";

export default function AdminLogin({ onLoginSuccess, onBackToSite, notice }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const errorRef = useRef(null);

  useEffect(() => {
    if (error) errorRef.current?.focus();
  }, [error]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!username.trim() || !password) {
      setError("Enter your username and password.");
      return;
    }
    setLoading(true);
    setError("");
    try {
      const res = await api.login({ username: username.trim(), password });
      if (!res?.success || !res.token) throw new Error(res?.message || "Sign-in failed");
      session.set(res.token);
      setPassword("");
      onLoginSuccess(res.user);
    } catch (err) {
      setError(
        err.message === "Failed to fetch"
          ? "Can't reach the server. Check your connection and try again."
          : err.message || "Sign-in failed"
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="admin-login-wrap">
      <main className="admin-login-box">
        <div className="admin-login-head">
          <div className="admin-brand-mark" aria-hidden="true">
            <VscLock />
          </div>
          <div>
            <h1>Sign in</h1>
            <p>Portfolio content console</p>
          </div>
        </div>

        {notice && !error && (
          <div className="admin-alert admin-alert-info" role="status">
            <span>{notice}</span>
          </div>
        )}
        {error && (
          <div className="admin-alert admin-alert-error" role="alert" tabIndex={-1} ref={errorRef}>
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate>
          <div className="admin-form-group">
            <label className="admin-label" htmlFor="admin-username">
              Username or email
            </label>
            <input
              id="admin-username"
              className="admin-input"
              type="text"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              aria-invalid={Boolean(error) && !username.trim()}
              disabled={loading}
              required
              autoFocus
            />
          </div>

          <div className="admin-form-group">
            <label className="admin-label" htmlFor="admin-password">
              Password
            </label>
            <div className="admin-password-field">
              <input
                id="admin-password"
                className="admin-input"
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                aria-invalid={Boolean(error) && !password}
                disabled={loading}
                required
              />
              <button
                type="button"
                className="admin-password-toggle"
                onClick={() => setShowPassword((s) => !s)}
                aria-label={showPassword ? "Hide password" : "Show password"}
                aria-pressed={showPassword}
              >
                {showPassword ? <VscEyeClosed /> : <VscEye />}
              </button>
            </div>
          </div>

          <button type="submit" className="admin-btn admin-btn-primary admin-btn-block" disabled={loading}>
            {loading ? (
              <>
                <span className="admin-spinner" style={{ width: 16, height: 16 }} aria-hidden="true" /> Signing in…
              </>
            ) : (
              "Sign in"
            )}
          </button>
        </form>

        <div className="admin-login-foot">
          <button type="button" className="admin-link-btn" onClick={onBackToSite}>
            <VscArrowLeft aria-hidden="true" /> Back to site
          </button>
          <span>Sessions end after 30 min idle</span>
        </div>
      </main>
    </div>
  );
}
