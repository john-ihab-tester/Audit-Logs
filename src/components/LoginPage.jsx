import { useState } from "react";
import { useTheme } from "../context/ThemeContext.jsx";

/* ─── Environment credentials ─── */
const ENV_AUTH = {
  production: "Basic MDAwMTc3N2ItTWluYTo5Mzc0ZjIwOC1hNDU0LTRmYjMtOGRhNy1hN2E1YzU3Mjk2Zjc=",
  dev:        "Basic MDAwMTc3N2EtNzdjNC00ZmQ2LTkzZTMtODYxNGQ5OWQ2ZmZlOmY4MzU1MzgxLTNkYmEtNGViYS04ZWUzLTkwMzYyNmFlOWM2YQ==",
};

/* ─── cookie helpers ─── */
const COOKIE_KEY = "fsm_auth";

export function setAuthCookie(token) {
  const expires = new Date(Date.now() + 24 * 60 * 60 * 1000);
  const obf = btoa(
    token
      .split("")
      .map((c, i) => String.fromCharCode(c.charCodeAt(0) ^ (42 + (i % 7))))
      .join(""),
  );
  document.cookie = `${COOKIE_KEY}=${encodeURIComponent(obf)}; expires=${expires.toUTCString()}; path=/; SameSite=Strict`;
}

export function getAuthToken() {
  const match = document.cookie
    .split("; ")
    .find((r) => r.startsWith(`${COOKIE_KEY}=`));
  if (!match) return null;
  try {
    const obf = decodeURIComponent(match.split("=").slice(1).join("="));
    const raw = atob(obf);
    return raw
      .split("")
      .map((c, i) => String.fromCharCode(c.charCodeAt(0) ^ (42 + (i % 7))))
      .join("");
  } catch {
    return null;
  }
}

export function clearAuthCookie() {
  document.cookie = `${COOKIE_KEY}=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/;`;
}

/* ─── LoginPage ─── */
export function LoginPage({ onLogin }) {
  const { theme } = useTheme();
  const [env, setEnv]           = useState("production");
  const [account, setAccount]    = useState("");
  const [userName, setUserName]  = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading]   = useState(false);
  const [error, setError]       = useState(null);
  const [showPw, setShowPw]     = useState(false);

  const handleLogin = async () => {
    if (!account.trim() || !userName.trim() || !password.trim()) {
      setError("Please enter account name, username and password.");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/proxy-login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username: `${account.trim()}/${userName.trim()}`,
          password,
          authorization: ENV_AUTH[env],
        }),
      });
      const text = await res.text();
      let json = {};
      try { json = JSON.parse(text); } catch { /* empty or non-JSON body */ }
      if (!res.ok) throw new Error(json.error || `Login failed (HTTP ${res.status}): ${text.slice(0, 200)}`);
      const token = json.access_token;
      if (!token) throw new Error("No access_token in response.");
      setAuthCookie(token);
      onLogin(token);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  const handleKey = (e) => { if (e.key === "Enter") handleLogin(); };

  const inputStyle = {
    width: "100%",
    boxSizing: "border-box",
    background: theme.bg.tertiary,
    border: `1px solid ${theme.border}`,
    borderRadius: 8,
    padding: "12px 14px",
    color: theme.text.secondary,
    fontSize: 14,
    fontFamily: "monospace",
    outline: "none",
  };

  const labelStyle = {
    fontSize: 11,
    color: theme.text.muted,
    textTransform: "uppercase",
    letterSpacing: 1.5,
    fontFamily: "monospace",
    display: "block",
    marginBottom: 8,
    fontWeight: 700,
  };

  const isProd = env === "production";

  return (
    <div
      style={{
        minHeight: "100vh",
        background: theme.bg.primary,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        fontFamily: "'IBM Plex Mono','Fira Code','Cascadia Code',monospace",
      }}
    >
      <div style={{ width: "100%", maxWidth: 440, padding: "0 20px" }}>
        {/* Logo / header */}
        <div style={{ textAlign: "center", marginBottom: 36 }}>
          <div style={{ fontSize: 36, marginBottom: 10 }}>⬡</div>
          <div style={{ fontSize: 22, fontWeight: 800, color: theme.text.primary, letterSpacing: -0.5, marginBottom: 4 }}>
            Audit Log Viewer
          </div>
          <div style={{ fontSize: 11, color: theme.text.tertiary, letterSpacing: 3, textTransform: "uppercase" }}>
            SAP FSM
          </div>
        </div>

        {/* Card */}
        <div style={{ background: theme.bg.secondary, border: `1px solid ${theme.border}`, borderRadius: 16, padding: "36px 32px" }}>
          <div style={{ fontSize: 15, fontWeight: 700, color: theme.text.primary, marginBottom: 24 }}>
            Sign in to continue
          </div>

          {/* Environment toggle */}
          <div style={{ marginBottom: 22 }}>
            <label style={labelStyle}>Environment</label>
            <div style={{ display: "flex", gap: 8 }}>
              {["production", "dev"].map((e) => {
                const active = env === e;
                return (
                  <button
                    key={e}
                    onClick={() => setEnv(e)}
                    style={{
                      flex: 1,
                      padding: "9px 0",
                      borderRadius: 7,
                      border: `1px solid ${active ? (e === "production" ? "#4ade80" : "#60a5fa") : theme.border}`,
                      background: active
                        ? (e === "production" ? "#4ade8018" : "#60a5fa18")
                        : theme.bg.tertiary,
                      color: active
                        ? (e === "production" ? "#4ade80" : "#60a5fa")
                        : theme.text.muted,
                      fontFamily: "monospace",
                      fontWeight: 700,
                      fontSize: 12,
                      cursor: "pointer",
                      letterSpacing: 1,
                      textTransform: "uppercase",
                      transition: "all 0.15s",
                    }}
                  >
                    {e === "production" ? "🟢 Production" : "🔵 Dev"}
                  </button>
                );
              })}
            </div>
            {/* Active env indicator */}
            <div style={{
              marginTop: 8,
              fontSize: 10,
              color: isProd ? "#4ade80" : "#60a5fa",
              fontFamily: "monospace",
              letterSpacing: 0.5,
            }}>
              {isProd ? "▸ eu.fsm.cloud.sap  [Production account]" : "▸ eu.fsm.cloud.sap  [dev account]"}
            </div>
          </div>

          {/* Account Name + Username */}
          <div style={{ display: "flex", gap: 10, marginBottom: 18 }}>
            <div style={{ flex: "1 1 60%" }}>
              <label style={labelStyle}>Account Name</label>
              <input
                type="text"
                value={account}
                onChange={(e) => setAccount(e.target.value)}
                onKeyDown={handleKey}
                placeholder="e.g. Fresh.com"
                autoComplete="organization"
                style={inputStyle}
              />
            </div>
            <div style={{ flex: "1 1 40%" }}>
              <label style={labelStyle}>Username</label>
              <input
                type="text"
                value={userName}
                onChange={(e) => setUserName(e.target.value)}
                onKeyDown={handleKey}
                placeholder="e.g. fresh"
                autoComplete="username"
                style={inputStyle}
              />
            </div>
          </div>

          {/* Password */}
          <div style={{ marginBottom: 20 }}>
            <label style={labelStyle}>Password</label>
            <div style={{ position: "relative" }}>
              <input
                type={showPw ? "text" : "password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                onKeyDown={handleKey}
                placeholder="••••••••"
                autoComplete="current-password"
                style={{ ...inputStyle, paddingRight: 44 }}
              />
              <button
                onClick={() => setShowPw((v) => !v)}
                style={{ position: "absolute", right: 12, top: "50%", transform: "translateY(-50%)", background: "transparent", border: "none", cursor: "pointer", color: theme.text.muted, fontSize: 14, padding: 0 }}
                tabIndex={-1}
                title={showPw ? "Hide password" : "Show password"}
              >
                {showPw ? "🙈" : "👁"}
              </button>
            </div>
          </div>

          {/* Error */}
          {error && (
            <div style={{ background: `${theme.text.error}11`, border: `1px solid ${theme.text.error}44`, borderRadius: 8, padding: "10px 14px", color: theme.text.error, fontSize: 12, marginBottom: 18, lineHeight: 1.5 }}>
              ⚠ {error}
            </div>
          )}

          {/* Submit */}
          <button
            onClick={handleLogin}
            disabled={loading}
            style={{
              width: "100%",
              background: loading ? `${theme.text.tertiary}22` : `${theme.text.tertiary}18`,
              border: `1px solid ${theme.text.tertiary}`,
              borderRadius: 8,
              padding: "12px 0",
              color: theme.text.tertiary,
              fontSize: 14,
              fontWeight: 700,
              fontFamily: "monospace",
              cursor: loading ? "default" : "pointer",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 8,
              opacity: loading ? 0.7 : 1,
              transition: "opacity 0.15s",
            }}
          >
            {loading ? (
              <>
                <span style={{ width: 13, height: 13, border: `2px solid ${theme.text.tertiary}44`, borderTop: `2px solid ${theme.text.tertiary}`, borderRadius: "50%", display: "inline-block", animation: "spin 0.7s linear infinite" }} />
                Signing in…
              </>
            ) : (
              "🔐 Sign In"
            )}
          </button>
          
        </div>

        <div style={{ textAlign: "center", marginTop: 20, fontSize: 10, color: theme.text.muted, letterSpacing: 1 }}>
          SAP Field Service Management
        </div>
      </div>
      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  );
}