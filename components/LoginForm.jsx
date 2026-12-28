"use client";

import { useState } from "react";

export default function LoginForm({
  needsSetup = false,
  returnTo = "/",
  heading = "Happy Cars Hyderabad",
  subtitle,
}) {
  const [mode, setMode] = useState(needsSetup ? "setup" : "login");
  const [name, setName] = useState("");
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const isSetup = mode === "setup";

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const endpoint = isSetup ? "/api/auth/setup" : "/api/auth/login";
      const payload = isSetup
        ? { name: name.trim(), username: identifier.trim(), password }
        : { username: identifier.trim(), password };
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Sign in failed. Please check your details.");
        if (res.status === 403 && isSetup) {
          setMode("login");
        }
        setSubmitting(false);
        return;
      }
      window.location.href = returnTo || "/";
    } catch {
      setError("Network error. Please try again.");
      setSubmitting(false);
    }
  }

  return (
    <main className="access-screen">
      <div
        style={{
          width: "100%",
          maxWidth: 380,
          background: "#ffffff",
          border: "1px solid #e5e7eb",
          borderRadius: 16,
          padding: 28,
          boxShadow: "0 10px 30px rgba(0, 0, 0, 0.06)",
          textAlign: "left",
        }}
      >
        <div style={{ textAlign: "center", marginBottom: 20 }}>
          <img
            src="/favicon.svg"
            width="48"
            height="48"
            alt="Happy Cars"
            style={{ margin: "0 auto 10px", display: "block" }}
          />
          <h1 style={{ fontSize: 22, margin: "0 0 6px" }}>{heading}</h1>
          <p style={{ fontSize: 13, color: "#6b7280", margin: 0 }}>
            {subtitle ||
              (isSetup
                ? "Create your Owner username and password to unlock the fleet desk."
                : "Sign in with your username or email to open the fleet desk.")}
          </p>
        </div>

        <form onSubmit={handleSubmit} style={{ display: "grid", gap: 14 }}>
          {isSetup && (
            <label style={{ display: "grid", gap: 6, fontSize: 13, fontWeight: 600 }}>
              Full name
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Reethik Reddy"
                autoComplete="name"
                style={{
                  width: "100%",
                  padding: "10px 12px",
                  border: "1px solid #d1d5db",
                  borderRadius: 8,
                  fontSize: 14,
                  fontWeight: 400,
                }}
              />
            </label>
          )}

          <label style={{ display: "grid", gap: 6, fontSize: 13, fontWeight: 600 }}>
            Username or Email
            <input
              type="text"
              required
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              placeholder="e.g. admin or owner@happycars.in"
              autoComplete="username"
              style={{
                width: "100%",
                padding: "10px 12px",
                border: "1px solid #d1d5db",
                borderRadius: 8,
                fontSize: 14,
                fontWeight: 400,
              }}
            />
          </label>

          <label style={{ display: "grid", gap: 6, fontSize: 13, fontWeight: 600 }}>
            Password
            <div style={{ position: "relative" }}>
              <input
                type={showPassword ? "text" : "password"}
                required
                minLength={isSetup ? 6 : 1}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={isSetup ? "Minimum 6 characters" : "Enter your password"}
                autoComplete={isSetup ? "new-password" : "current-password"}
                style={{
                  width: "100%",
                  padding: "10px 56px 10px 12px",
                  border: "1px solid #d1d5db",
                  borderRadius: 8,
                  fontSize: 14,
                  fontWeight: 400,
                }}
              />
              <button
                type="button"
                onClick={() => setShowPassword((s) => !s)}
                style={{
                  position: "absolute",
                  right: 10,
                  top: "50%",
                  transform: "translateY(-50%)",
                  background: "none",
                  border: "none",
                  fontSize: 12,
                  color: "#6b7280",
                  cursor: "pointer",
                  fontWeight: 600,
                }}
              >
                {showPassword ? "Hide" : "Show"}
              </button>
            </div>
          </label>

          {error && (
            <div
              role="alert"
              style={{
                background: "#fef2f2",
                color: "#b91c1c",
                border: "1px solid #fecaca",
                borderRadius: 8,
                padding: "8px 12px",
                fontSize: 13,
              }}
            >
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="btn primary"
            style={{
              width: "100%",
              padding: "11px 16px",
              fontSize: 14,
              fontWeight: 700,
              cursor: submitting ? "wait" : "pointer",
              marginTop: 4,
            }}
          >
            {submitting
              ? isSetup
                ? "Creating account..."
                : "Signing in..."
              : isSetup
                ? "Create Owner Account & Sign In"
                : "Sign In"}
          </button>
        </form>
      </div>
    </main>
  );
}
