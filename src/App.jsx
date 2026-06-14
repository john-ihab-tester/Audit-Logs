import { useState, useMemo, useCallback, useEffect, Fragment } from "react";
import { useTheme } from "./context/ThemeContext.jsx";
import { ThemeToggle } from "./components/ThemeToggle.jsx";
import { SummaryCards } from "./components/SummaryCards.jsx";
import { TimelineView } from "./components/TimelineView.jsx";
import { LifeCycleView } from "./components/LifeCycleView.jsx";
import ActivityStatusCycle from "./components/ActivityStatusCycle.jsx";
import { DetailsDrawer } from "./components/DetailsDrawer.jsx";
import { Badge } from "./components/Badge.jsx";
import { CellVal } from "./components/CellVal.jsx";
import { DetailPanel } from "./components/DetailPanel.jsx";
import { SettingsPage } from "./components/SettingsPage.jsx";
import { StatsBar } from "./components/StatsBar.jsx";
import { FInput } from "./components/FInput.jsx";
import { ExternalIdSearchPanel } from "./components/ExternalIdSearchPanel.jsx";
import { BulkItemPatcher } from "./components/BulkItemPatcher.jsx";
import { LoginPage, getAuthToken, clearAuthCookie } from "./components/LoginPage.jsx";
import {
  flattenObj,
  matchesSearch,
  toUTCIso,
  nowLocal,
  daysAgoLocal,
  loadSettings,
  saveSettings,
} from "./utils/helpers.js";
import { PROXY_URL, API_BASE, PRIORITY_COLS } from "./utils/constants.js";

// ─── Scroll to Top Button ──────────────────────────────────────────────────────
function ScrollToTop({ theme }) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const onScroll = () => setVisible(window.scrollY > 300);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  if (!visible) return null;

  return (
    <button
      onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
      title="Back to top"
      style={{
        position: "fixed",
        bottom: 32,
        right: 32,
        zIndex: 999,
        width: 44,
        height: 44,
        borderRadius: "50%",
        background: theme.bg.scroll,
        border: `1px solid ${theme.border}`,
        color: theme.bg.secondary,
        fontSize: 25,
        cursor: "pointer",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        boxShadow: "0 4px 20px rgba(0,0,0,0.4)",
        transition: "opacity 0.2s, transform 0.2s",
        lineHeight: 1,
      }}
      onMouseEnter={e => { e.currentTarget.style.transform = "translateY(-3px)"; e.currentTarget.style.opacity = "0.85"; }}
      onMouseLeave={e => { e.currentTarget.style.transform = "translateY(0)"; e.currentTarget.style.opacity = "1"; }}
    >
      ↑
    </button>
  );
}

export default function App() {
  const { theme, themeName } = useTheme();
  const [page, setPage] = useState("logs");
  const [sidebarOpen, setSidebarOpen] = useState(true);

  /* ── auth: token lives in encrypted cookie, NOT in settings ── */
  const [token, setToken] = useState(() => getAuthToken() || "");

  const handleLogin = (newToken) => {
    setToken(newToken);
  };

  const handleLogout = () => {
    clearAuthCookie();
    localStorage.clear();
    setToken("");
    setData([]);
    setFetched(false);
    setError(null);
  };

  /* settings: accountId, companyId, clientId (no token) */
  const [settings, setSettings] = useState(() => loadSettings());
  const onSaveSettings = (s) => { setSettings(s); saveSettings(s); setPage("logs"); };

  /* fetch state */
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [data, setData] = useState([]);
  const [fetched, setFetched] = useState(false);
  const [userSearched, setUserSearched] = useState(false);
  const [totalElements, setTotalElements] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [currentPageNum, setCurrentPageNum] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [expanded, setExpanded] = useState({});
  const [clearTrigger, setClearTrigger] = useState(0);

  /* ── unified API search params ── */
  const [apiFromDate, setApiFromDate] = useState("");
  const [apiToDate, setApiToDate] = useState("");
  // objectId is resolved from external ID lookup — not entered directly
  const [resolvedObjectId, setResolvedObjectId] = useState("");
  const [resolvedMeta, setResolvedMeta] = useState(null);
  const [resolvedSearchType, setResolvedSearchType] = useState("");

  /* ── API-level result filters ── */
  const [apiObjectName, setApiObjectName] = useState("");
  const [apiUserId, setApiUserId] = useState("");

  /* ── client-side filters ── */
  const [search, setSearch] = useState("");
  const [sortKey, setSortKey] = useState("");
  const [sortDir, setSortDir] = useState("asc");
  const [viewMode, setViewMode] = useState(() => loadSettings().defaultViewMode || "table");
  const [drawerItem, setDrawerItem] = useState(null);

  /* auto-fetch once token is confirmed valid (after cookie validation or fresh login) */
  useEffect(() => { if (token) doSearch(token, 1, ""); }, [token]); // eslint-disable-line

  /* Called after external ID is resolved into an objectId */
  const handleResolved = useCallback((objectId, meta, searchType, skipDates = false, directData = null) => {
    setResolvedObjectId(objectId);
    setResolvedMeta(meta);
    setResolvedSearchType(searchType);
    // If switching away from ticket search, kick out of lifecycle/status_cycle views
    if (searchType !== "ticket") {
      setViewMode(v => (v === "lifecycle" || v === "status_cycle") ? "table" : v);
    }
    // If the resolver already fetched the audit data (UserSettings flow), inject it directly
    if (directData) {
      setData(directData.content || []);
      setTotalElements(directData.totalElements ?? 0);
      setTotalPages(directData.totalPages ?? 1);
      setCurrentPageNum(1);
      setFetched(true);
      setUserSearched(true);
      setExpanded({});
      setApiFromDate("");
      setApiToDate("");
      return;
    }
    if (skipDates) {
      setApiFromDate("");
      setApiToDate("");
      doSearch(token, 1, objectId, undefined, undefined, "", "", undefined, undefined, true);
    } else if (searchType === "ticket") {
      const from = daysAgoLocal(180);
      const toRaw = new Date();
      toRaw.setHours(toRaw.getHours() + 3);
      toRaw.setSeconds(0, 0);
      const to = toRaw.toISOString().slice(0, 16);
      setApiFromDate(from);
      setApiToDate(to);
      doSearch(token, 1, objectId, undefined, undefined, from, to, undefined, undefined, true);
    } else {
      doSearch(token, 1, objectId, undefined, undefined, undefined, undefined, undefined, undefined, true);
    }
  }, [token, apiFromDate, apiToDate, pageSize]); // eslint-disable-line

  /* ── unified search ── */
  const doSearch = useCallback(async (tok, pageNum = 1, overrideObjectId, _unused, overridePageSize, overrideFromDate, overrideToDate, overrideObjectName, overrideUserId, explicit = false) => {
    if (!tok) { setError("No token set. Go to Settings first."); return; }
    if (explicit) setUserSearched(true);
    setLoading(true); setError(null);
    try {
      const currentSettings = loadSettings();
      const body = {
        token: tok,
        apiUrl: API_BASE,
        pageNumber: pageNum - 1,
        pageSize: overridePageSize ?? pageSize,
        accountId: currentSettings.accountId || undefined,
        companyId: currentSettings.companyId || undefined,
        clientId: currentSettings.clientId || undefined,
      };
      let fromISO = toUTCIso(overrideFromDate ?? apiFromDate);
      let toISO = toUTCIso(overrideToDate ?? apiToDate);
      if (fromISO) body.fromDate = fromISO;
      if (toISO) body.toDate = toISO;
      // overrideObjectId passed explicitly during resolve flow
      const oid = overrideObjectId !== undefined ? overrideObjectId : resolvedObjectId;
      if (oid?.trim()) body.objectId = oid.trim();
      // API-level result filters
      const oName = overrideObjectName !== undefined ? overrideObjectName : apiObjectName;
      const uId = overrideUserId !== undefined ? overrideUserId : apiUserId;
      if (oName?.trim()) body.objectName = oName.trim();
      if (uId?.trim()) body.userId = uId.trim();
      const res = await fetch(PROXY_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) { const t = await res.text(); throw new Error(`HTTP ${res.status}: ${t.slice(0, 200)}`); }
      const json = await res.json();
      setData(json.content || []);
      setTotalElements(json.totalElements ?? 0);
      setTotalPages(json.totalPages ?? 1);
      setCurrentPageNum(pageNum);
      setFetched(true);
      setExpanded({});
    } catch (e) { setError(e.message); }
    finally { setLoading(false); }
  }, [apiFromDate, apiToDate, resolvedObjectId, resolvedSearchType, apiObjectName, apiUserId, pageSize]);

  const handleClear = () => {
    setApiFromDate(""); setApiToDate("");
    setResolvedObjectId(""); setResolvedMeta(null); setResolvedSearchType("");
    setApiObjectName(""); setApiUserId("");
    setSearch(""); setSortKey(""); setSortDir("asc");
    setError(null); setExpanded({});
    setUserSearched(false);
    setClearTrigger(t => t + 1);
    // Leave lifecycle/status_cycle if active — they'll be locked out by disabled state
    setViewMode(v => (v === "lifecycle" || v === "status_cycle") ? "table" : v);
  };

  const handlePageChange = (p) => doSearch(token, p);
  const handlePageSizeChange = (s) => { setPageSize(s); doSearch(token, 1, undefined, undefined, s); };

  /* columns */
  const columns = useMemo(() => {
    if (!data.length) return [];
    const counts = {};
    data.slice(0, 20).forEach((r) => Object.keys(flattenObj(r)).forEach((k) => { counts[k] = (counts[k] || 0) + 1; }));
    return Object.keys(counts).sort((a, b) => {
      const pa = PRIORITY_COLS.indexOf(a), pb = PRIORITY_COLS.indexOf(b);
      if (pa >= 0 && pb >= 0) return pa - pb;
      if (pa >= 0) return -1; if (pb >= 0) return 1;
      return counts[b] - counts[a];
    }).filter((col) => PRIORITY_COLS.includes(col));
  }, [data]);

  /* client-side filtered rows */
  const filtered = useMemo(() => {
    let rows = data;
    if (search) rows = rows.filter((r) => matchesSearch(r, search));
    if (sortKey) rows = [...rows].sort((a, b) => {
      const fa = flattenObj(a), fb = flattenObj(b);
      const cmp = String(fa[sortKey] || "").localeCompare(String(fb[sortKey] || ""));
      return sortDir === "asc" ? cmp : -cmp;
    });
    return rows;
  }, [data, search, sortKey, sortDir]);

  /* filter-level pagination */
  const [filterPage, setFilterPage] = useState(1);
  const [filterPageSize, setFilterPageSize] = useState(25);
  useEffect(() => { setFilterPage(1); }, [search, data]);
  const anyClientFilter = !!search;
  const filterTotalPages = Math.max(1, Math.ceil(filtered.length / filterPageSize));
  const pagedFiltered = anyClientFilter
    ? filtered.slice((filterPage - 1) * filterPageSize, filterPage * filterPageSize)
    : filtered;

  const handleSort = (k) => { if (sortKey === k) setSortDir((d) => d === "asc" ? "desc" : "asc"); else { setSortKey(k); setSortDir("asc"); } };
  const toggleExpand = (i) => setExpanded((e) => ({ ...e, [i]: !e[i] }));

  const expandAll = useCallback(() => {
    const next = {};
    pagedFiltered.forEach((_, i) => { const gi = (currentPageNum - 1) * pageSize + i; next[gi] = true; });
    setExpanded(prev => ({ ...prev, ...next }));
  }, [pagedFiltered, currentPageNum, pageSize]);

  const collapseAll = useCallback(() => {
    const next = {};
    pagedFiltered.forEach((_, i) => { const gi = (currentPageNum - 1) * pageSize + i; next[gi] = false; });
    setExpanded(prev => ({ ...prev, ...next }));
  }, [pagedFiltered, currentPageNum, pageSize]);

  const mkPageBtns = (cur, total) => {
    const btns = []; const w = 2;
    for (let i = 1; i <= total; i++) {
      if (i === 1 || i === total || Math.abs(i - cur) <= w) btns.push(i);
      else if (Math.abs(i - cur) === w + 1) btns.push("...");
    }
    return btns.filter((b, i, arr) => b !== "..." || arr[i - 1] !== "...");
  };

  /* URL preview */
  const urlPreview = useMemo(() => {
    if (resolvedSearchType === "userSettings" && resolvedObjectId) {
      return `/audit/v2/audit-logs?objectName=UserSettings&userId=${resolvedObjectId}`;
    }
    const params = [];
    const f = toUTCIso(apiFromDate);
    const t = toUTCIso(apiToDate);
    if (f) params.push(`fromDate=${f}`);
    if (t) params.push(`toDate=${t}`);
    if (resolvedObjectId.trim()) params.push(`objectId=id:${resolvedObjectId.trim()}`);
    if (apiObjectName.trim()) params.push(`objectName=${encodeURIComponent(apiObjectName.trim())}`);
    if (apiUserId.trim()) params.push(`userId=${encodeURIComponent(apiUserId.trim())}`);
    params.push(`pageNumber=0&pageSize=${pageSize}`);
    return `/audit/v2/audit-logs?${params.join("&")}`;
  }, [apiFromDate, apiToDate, resolvedObjectId, resolvedSearchType, apiObjectName, apiUserId, pageSize]);

  /* ── styles ── */
  const s = {
    root: { minHeight: "100vh", background: theme.bg.primary, color: theme.text.secondary, fontFamily: "'IBM Plex Mono','Fira Code','Cascadia Code',monospace", fontSize: 20 },
    sidebar: { position: "fixed", top: 0, left: 0, width: sidebarOpen ? 220 : 0, height: "100vh", background: theme.bg.primary, borderRight: `1px solid ${theme.border}`, display: "flex", flexDirection: "column", zIndex: 100, transition: "width 0.2s ease", overflow: "hidden" },
    navItem: (active) => ({ display: "flex", alignItems: "center", gap: 10, padding: "11px 20px", cursor: "pointer", background: active ? `${theme.text.tertiary}11` : "transparent", color: active ? theme.text.tertiary : theme.text.muted, borderLeft: `3px solid ${active ? theme.text.tertiary : "transparent"}`, transition: "all .15s", fontSize: 13, fontWeight: active ? 700 : 400 }),
    main: { marginLeft: sidebarOpen ? 220 : 0, minHeight: "100vh", display: "flex", flexDirection: "column", transition: "margin-left 0.2s ease" },
    topbar: { background: theme.bg.primary, borderBottom: `1px solid ${theme.border}`, padding: "14px 28px", display: "flex", alignItems: "center", gap: 12, justifyContent: "space-between" },
    content: { padding: "24px 28px", flex: 1 },
    card: { background: theme.bg.secondary, border: `1px solid ${theme.border}`, borderRadius: 12, padding: "18px 20px", marginBottom: 20 },
    table: { width: "100%", borderCollapse: "collapse", fontSize: 15 },
    th: (active) => ({ padding: "12px 16px", textAlign: "left", background: theme.bg.primary, color: active ? theme.text.tertiary : theme.text.muted, fontSize: 12, fontWeight: 700, textTransform: "uppercase", letterSpacing: 1, borderBottom: `1px solid ${theme.border}`, cursor: "pointer", userSelect: "none", whiteSpace: "nowrap" }),
    tr: (i) => ({ background: i % 2 === 0 ? theme.bg.tertiary : theme.bg.alt, borderBottom: `1px solid ${theme.border}`, transition: "background .1s" }),
    td: { padding: "12px 16px", verticalAlign: "middle" },
    btn: (variant = "ghost") => ({
      border: "1px solid " + (variant === "primary" ? theme.text.tertiary : variant === "danger" ? theme.text.error : theme.border),
      background: variant === "primary" ? `${theme.text.tertiary}11` : variant === "danger" ? `${theme.text.error}11` : "transparent",
      color: variant === "primary" ? theme.text.tertiary : variant === "danger" ? theme.text.error : theme.text.muted,
      borderRadius: 8, padding: "10px 20px", cursor: "pointer", fontSize: 14, fontWeight: 600, fontFamily: "monospace",
    }),
    pageBtn: (active, disabled) => ({ border: "1px solid " + (active ? theme.text.tertiary : theme.border), background: active ? `${theme.text.tertiary}11` : "transparent", color: active ? theme.text.tertiary : disabled ? theme.text.muted : theme.text.muted, borderRadius: 6, padding: "6px 12px", cursor: disabled ? "default" : "pointer", fontSize: 14, minWidth: 36 }),
  };

  /* ── show login page if not authenticated ── */
  if (!token) {
    return <LoginPage onLogin={handleLogin} />;
  }

  return (
    <div style={s.root}>
      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
      {/* sidebar */}
      <div style={s.sidebar}>
        <div style={{ padding: "24px 20px 18px", borderBottom: `1px solid ${theme.border}` }}>
          <div style={{ fontSize: 15, fontWeight: 800, color: theme.text.primary, letterSpacing: -0.5 }}>⬡ Audit Logs</div>
          <div style={{ fontSize: 10, color: theme.text.tertiary, marginTop: 3, letterSpacing: 2 }}>SAP FSM · v2</div>
        </div>
        <nav style={{ flex: 1, padding: "12px 0" }}>
          {/* {[{ id: "logs", icon: "◈", label: "Log Viewer" }, { id: "patcher", icon: "🔧", label: "Bulk Patcher" }, { id: "settings", icon: "⚙", label: "Settings" }].map((n) => ( */}
          {[{ id: "logs", icon: "◈", label: "Log Viewer" }, { id: "settings", icon: "⚙", label: "Settings" }].map((n) => (
            <div key={n.id} style={s.navItem(page === n.id)} onClick={() => setPage(n.id)}>
              <span>{n.icon}</span> {n.label}
            </div>
          ))}
        </nav>
        <div style={{ padding: "14px 20px", borderTop: `1px solid ${theme.border}`, fontSize: 10, color: theme.text.muted }}>
          {`🟢 ${settings.accountId || "Authenticated"}`}
        </div>
      </div>

      <div style={s.main}>
        {/* topbar */}
        <div style={s.topbar}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <button
              onClick={() => setSidebarOpen(!sidebarOpen)}
              style={{ background: "transparent", border: `1px solid ${theme.border}`, borderRadius: 6, width: 32, height: 32, cursor: "pointer", color: theme.text.primary, fontSize: 14, display: "flex", alignItems: "center", justifyContent: "center" }}
              title={sidebarOpen ? "Collapse sidebar" : "Expand sidebar"}
            >
              {sidebarOpen ? "◀" : "▶"}
            </button>
            <span style={{ fontSize: 14, fontWeight: 700, color: theme.text.primary }}>{page === "logs" ? "Log Viewer" : page === "patcher" ? "Bulk Patcher" : "Settings"}</span>
            {fetched && page === "logs" && (
              <span style={{ fontSize: 10, background: `${theme.text.success}22`, color: theme.text.success, border: `1px solid ${theme.text.success}44`, borderRadius: 20, padding: "2px 10px", letterSpacing: 1 }}>
                PAGE {currentPageNum}/{totalPages}
              </span>
            )}
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <ThemeToggle />
            <button
              onClick={handleLogout}
              style={{ ...s.btn("danger"), padding: "7px 14px", fontSize: 12 }}
              title="Sign out"
            >
              🚪 Sign Out
            </button>
          </div>
        </div>

        {page === "settings" ? (
          <SettingsPage settings={settings} onSave={onSaveSettings} theme={theme} />
        ) : page === "patcher" ? (
          <div style={s.content}>
            <BulkItemPatcher token={token} theme={theme} />
          </div>
        ) : (
          <div style={s.content}>

            {/* ══ DATE RANGE PANEL ══ */}
            <div style={s.card}>
              <div style={{ fontSize: 10, color: theme.text.muted, textTransform: "uppercase", letterSpacing: 2, marginBottom: 14, fontWeight: 700 }}>📅 Date Range</div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 12, alignItems: "flex-end" }}>
                <FInput label="From Date" type="datetime-local" value={apiFromDate} onChange={setApiFromDate} theme={theme} />
                <FInput label="To Date" type="datetime-local" value={apiToDate} onChange={setApiToDate} theme={theme} />
                <div style={{ display: "flex", gap: 8, alignItems: "flex-end", paddingBottom: 1 }}>
                  <button
                    onClick={() => doSearch(token, 1, undefined, undefined, undefined, undefined, undefined, undefined, undefined, true)}
                    disabled={loading || !token}
                    style={{ ...s.btn("primary"), opacity: loading || !token ? 0.6 : 1, cursor: loading || !token ? "default" : "pointer", display: "flex", alignItems: "center", gap: 6 }}
                  >
                    {loading
                      ? <><span style={{ width: 11, height: 11, border: `2px solid ${theme.text.tertiary}44`, borderTop: `2px solid ${theme.text.tertiary}`, borderRadius: "50%", display: "inline-block", animation: "spin 0.7s linear infinite" }} /> Searching…</>
                      : "🔎 Search"}
                  </button>
                  <button
                    onClick={() => doSearch(token, currentPageNum, undefined, undefined, undefined, undefined, undefined, undefined, undefined, true)}
                    disabled={loading || !fetched}
                    style={{ ...s.btn(), opacity: loading || !fetched ? 0.5 : 1, cursor: loading || !fetched ? "default" : "pointer", display: "flex", alignItems: "center", gap: 6 }}
                    title="Refresh current page"
                  >
                    🔄 Refresh
                  </button>
                  <button onClick={handleClear} disabled={loading} style={{ ...s.btn("danger"), opacity: loading ? 0.5 : 1, cursor: loading ? "default" : "pointer" }}>
                    ✕ Clear
                  </button>
                </div>
              </div>
            </div>

            {/* ══ SEARCH BY EXTERNAL ID PANEL ══ */}
            <div style={s.card}>
              <div style={{ fontSize: 10, color: theme.text.muted, textTransform: "uppercase", letterSpacing: 2, marginBottom: 4, fontWeight: 700 }}>🔍 Search by</div>
              <div style={{ fontSize: 10, color: theme.text.muted, fontFamily: "monospace", marginBottom: 14 }}>
                Select an entity type → enter identifiers → the system resolves the object ID and queries audit logs
              </div>
              <ExternalIdSearchPanel token={token} onResolved={handleResolved} loading={loading} theme={theme} clearTrigger={clearTrigger} />
            </div>

            {/* URL preview */}
            <div style={{ marginTop: -10, marginBottom: 20, fontSize: 10, color: theme.text.muted, fontFamily: "monospace", padding: "6px 10px", background: theme.bg.tertiary, borderRadius: 6, border: `1px solid ${theme.border}`, wordBreak: "break-all", lineHeight: 1.6 }}>
              <span style={{ color: theme.text.muted }}>GET </span>
              <span style={{ color: theme.text.muted }}>{urlPreview}</span>
            </div>

            {/* error */}
            {error && (
              <div style={{ background: `${theme.text.error}11`, border: `1px solid ${theme.text.error}44`, borderRadius: 10, padding: "12px 18px", color: theme.text.error, marginBottom: 16, fontSize: 12 }}>
                ⚠ {error}
              </div>
            )}

            {/* empty / loading states */}
            {!fetched && !loading && !error && (
              <div style={{ textAlign: "center", padding: "80px 20px" }}>
                <div style={{ fontSize: 48, marginBottom: 16 }}>🔎</div>
                <div style={{ fontSize: 18, fontWeight: 700, color: theme.text.primary, marginBottom: 8 }}>No logs loaded</div>
                <div style={{ fontSize: 13, color: theme.text.muted, marginBottom: 20 }}>
                  Set your search parameters above and click Search.
                </div>
                <button style={s.btn("primary")} onClick={() => doSearch(token, 1, "", undefined, undefined, undefined, undefined, undefined, undefined, true)}>🔎 Search</button>
              </div>
            )}

            {loading && (
              <div style={{ textAlign: "center", padding: "60px 20px" }}>
                <div style={{ width: 40, height: 40, border: `3px solid ${theme.border}`, borderTop: `3px solid ${theme.text.tertiary}`, borderRadius: "50%", animation: "spin 0.8s linear infinite", margin: "0 auto 16px" }} />
                <div style={{ color: theme.text.muted }}>Searching audit logs…</div>
              </div>
            )}

            {fetched && !loading && (
              <>
                {/* Summary KPI Cards — only shown after an explicit user search */}
                {userSearched && <SummaryCards data={data} resolvedMeta={resolvedMeta} theme={theme} onStatusClick={() => setViewMode("status_cycle")} />}

                {/* View Mode Selector */}
                <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 16 }}>
                  <span style={{ fontSize: 10, color: theme.text.muted, textTransform: "uppercase", letterSpacing: 1.5, fontFamily: "monospace", marginRight: 4 }}>View:</span>
                  {[
                    { key: "table",        label: "Table",        icon: "⊞", disabled: false },
                    { key: "timeline",     label: "Timeline",     icon: "⟳", disabled: false },
                    { key: "lifecycle",    label: "Life Cycle",   icon: "◈", disabled: resolvedSearchType !== "ticket" },
                    { key: "status_cycle", label: "Status Cycle", icon: "◉", disabled: resolvedSearchType !== "ticket" },
                  ].map(v => (
                    <button
                      key={v.key}
                      onClick={() => !v.disabled && setViewMode(v.key)}
                      title={v.disabled ? "Only available when searching by Ticket / Service Call" : undefined}
                      style={{
                        border: `1px solid ${viewMode === v.key ? theme.text.tertiary : theme.border}`,
                        background: viewMode === v.key ? `${theme.text.tertiary}15` : "transparent",
                        color: v.disabled ? theme.text.muted : viewMode === v.key ? theme.text.tertiary : theme.text.muted,
                        borderRadius: 8, padding: "7px 16px",
                        cursor: v.disabled ? "not-allowed" : "pointer",
                        fontSize: 12, fontWeight: viewMode === v.key ? 700 : 400,
                        fontFamily: "monospace", display: "flex", alignItems: "center", gap: 6,
                        transition: "all .15s",
                        opacity: v.disabled ? 0.38 : 1,
                      }}
                    >
                      <span>{v.icon}</span> {v.label}
                      {v.disabled && <span style={{ fontSize: 9, opacity: 0.7 }}>🔒</span>}
                    </button>
                  ))}

                  {/* API-level result filters — objectName + userId */}
                  {viewMode === "table" && (
                    <div style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: 8 }}>
                      <select
                        value={apiObjectName}
                        onChange={e => { setApiObjectName(e.target.value); doSearch(token, 1, undefined, undefined, undefined, undefined, undefined, e.target.value, apiUserId); }}
                        style={{
                          background: theme.bg.tertiary, border: `1px solid ${apiObjectName ? theme.text.tertiary : theme.border}`,
                          borderRadius: 7, padding: "7px 10px", color: apiObjectName ? theme.text.secondary : theme.text.muted,
                          fontSize: 12, fontFamily: "monospace", outline: "none", cursor: "pointer",
                        }}
                        title="Filter by Object Name (sent to API)"
                      >
                        <option value="">All Object Names</option>
                        {["ServiceCall", "Activity", "BusinessPartner", "Address", "Material", "UserSettings",
                          "Equipment", "Attachment", "Item", "Requirement", "Person", "Skill", "Tag", "UdfMeta", "UnifiedPerson"].map(n => (
                            <option key={n} value={n}>{n}</option>
                          ))}
                      </select>

                    </div>
                  )}
                </div>

                {/* ── TIMELINE VIEW ── */}
                {viewMode === "timeline" && (
                  <div style={{ background: theme.bg.primary, border: `1px solid ${theme.border}`, borderRadius: 12, padding: "20px 24px" }}>
                    <TimelineView data={data} onSelectItem={setDrawerItem} theme={theme} token={token} settings={settings} />
                  </div>
                )}

                {/* ── LIFECYCLE VIEW ── */}
                {viewMode === "lifecycle" && (
                  <div style={{ background: theme.bg.primary, border: `1px solid ${theme.border}`, borderRadius: 12, padding: "20px 24px" }}>
                    <LifeCycleView
                      data={data}
                      onSelectItem={setDrawerItem}
                      theme={theme}
                      searchType={resolvedSearchType}
                      objectName={apiObjectName}
                      token={token}
                      settings={settings}
                    />
                  </div>
                )}

                {/* ── STATUS CYCLE VIEW ── */}
                {viewMode === "status_cycle" && (
                  <div style={{ background: theme.bg.primary, border: `1px solid ${theme.border}`, borderRadius: 12, padding: "20px 24px" }}>
                    <ActivityStatusCycle
                      data={data}
                      theme={theme}
                      searchType={
                        resolvedMeta && ("SC Code" in resolvedMeta || "SC External ID" in resolvedMeta)
                          ? "servicecall"
                          : resolvedMeta && "Activity Code" in resolvedMeta
                            ? "activity"
                            : resolvedSearchType
                      }
                    />
                  </div>
                )}

                {/* ── TABLE VIEW ── */}
                {viewMode === "table" && (
                  <>
                    <StatsBar data={data} filtered={filtered} totalElements={totalElements} theme={theme} />

                    <div style={{ background: theme.bg.primary, border: `1px solid ${theme.border}`, borderRadius: 12, overflow: "hidden" }}>
                      {filtered.length === 0 ? (
                        <div style={{ textAlign: "center", padding: "48px 20px" }}>
                          <div style={{ fontSize: 32, marginBottom: 12 }}>🔎</div>
                          <div style={{ color: theme.text.muted }}>No results match the current filters.</div>
                        </div>
                      ) : (
                        <>
                          {/* Expand / Collapse All toolbar */}
                          <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "10px 16px", borderBottom: `1px solid ${theme.border}`, background: theme.bg.secondary }}>
                            <button
                              onClick={expandAll}
                              style={{ ...s.btn(), padding: "5px 14px", fontSize: 12, display: "flex", alignItems: "center", gap: 5 }}
                              title="Expand all rows on this page"
                            >
                              ▼ Expand All
                            </button>
                            <button
                              onClick={collapseAll}
                              style={{ ...s.btn(), padding: "5px 14px", fontSize: 12, display: "flex", alignItems: "center", gap: 5 }}
                              title="Collapse all rows on this page"
                            >
                              ▲ Collapse All
                            </button>
                          </div>
                          <div style={{ overflowX: "auto" }}>
                            <table style={s.table}>
                              <thead>
                                <tr>
                                  <th style={{ ...s.th(false), width: 36 }} />
                                  {columns.map((col) => (
                                    <th key={col} style={s.th(sortKey === col)} onClick={() => handleSort(col)}>
                                      {col.replace(/^data\./, "")}{sortKey === col ? (sortDir === "asc" ? " ↑" : " ↓") : ""}
                                    </th>
                                  ))}
                                </tr>
                              </thead>
                              <tbody>
                                {pagedFiltered.map((row, i) => {
                                  const gi = (currentPageNum - 1) * pageSize + i;
                                  const isExp = !!expanded[gi];
                                  return (
                                    <Fragment key={gi}>
                                      <tr style={{ ...s.tr(i), ...(isExp ? { background: theme.bg.hover } : {}) }}
                                        onMouseEnter={(e) => { if (!isExp) e.currentTarget.style.background = theme.bg.alt; }}
                                        onMouseLeave={(e) => { if (!isExp) e.currentTarget.style.background = i % 2 === 0 ? theme.bg.tertiary : theme.bg.alt; }}>
                                        <td style={{ ...s.td, textAlign: "center" }}>
                                          <button onClick={() => toggleExpand(gi)}
                                            style={{ background: "transparent", border: `1px solid ${theme.border}`, borderRadius: 5, width: 24, height: 24, cursor: "pointer", color: isExp ? theme.text.tertiary : theme.text.muted, fontSize: 10, display: "inline-flex", alignItems: "center", justifyContent: "center" }}>
                                            {isExp ? "▲" : "▼"}
                                          </button>
                                        </td>
                                        {columns.map((col) => <td key={col} style={s.td}><CellVal row={row} col={col} theme={theme} /></td>)}
                                      </tr>
                                      {isExp && <DetailPanel row={row} token={token} settings={settings} />}
                                    </Fragment>
                                  );
                                })}
                              </tbody>
                            </table>
                          </div>

                          {/* pagination */}
                          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "12px 20px", borderTop: `1px solid ${theme.border}`, flexWrap: "wrap", gap: 10 }}>
                            <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12, color: theme.text.muted }}>
                              <span>Rows:</span>
                              <select value={anyClientFilter ? filterPageSize : pageSize}
                                onChange={(e) => { const n = Number(e.target.value); if (anyClientFilter) { setFilterPageSize(n); setFilterPage(1); } else handlePageSizeChange(n); }}
                                style={{ background: theme.bg.tertiary, border: `1px solid ${theme.border}`, borderRadius: 6, color: theme.text.secondary, padding: "4px 8px", fontFamily: "monospace", fontSize: 12 }}>
                                {[10, 25, 50, 100].map((n) => <option key={n} value={n}>{n}</option>)}
                              </select>
                              {anyClientFilter
                                ? <span>· Page {filterPage}/{filterTotalPages} · <span style={{ color: theme.text.success }}>{filtered.length.toLocaleString()} match</span> of {data.length.toLocaleString()}</span>
                                : <span>· Page {currentPageNum}/{totalPages} · {totalElements.toLocaleString()} total</span>
                              }
                            </div>
                            <div style={{ display: "flex", gap: 5 }}>
                              {anyClientFilter ? (
                                <>
                                  <button style={s.pageBtn(false, filterPage === 1)} onClick={() => setFilterPage(1)} disabled={filterPage === 1}>«</button>
                                  <button style={s.pageBtn(false, filterPage === 1)} onClick={() => setFilterPage(p => p - 1)} disabled={filterPage === 1}>‹</button>
                                  {mkPageBtns(filterPage, filterTotalPages).map((b, i) =>
                                    b === "..." ? <span key={i} style={{ padding: "5px 4px", color: "#556088" }}>…</span>
                                      : <button key={b} style={s.pageBtn(b === filterPage, false)} onClick={() => b !== filterPage && setFilterPage(b)}>{b}</button>
                                  )}
                                  <button style={s.pageBtn(false, filterPage >= filterTotalPages)} onClick={() => setFilterPage(p => p + 1)} disabled={filterPage >= filterTotalPages}>›</button>
                                  <button style={s.pageBtn(false, filterPage >= filterTotalPages)} onClick={() => setFilterPage(filterTotalPages)} disabled={filterPage >= filterTotalPages}>»</button>
                                </>
                              ) : (
                                <>
                                  <button style={s.pageBtn(false, currentPageNum === 1)} onClick={() => handlePageChange(1)} disabled={currentPageNum === 1}>«</button>
                                  <button style={s.pageBtn(false, currentPageNum === 1)} onClick={() => handlePageChange(currentPageNum - 1)} disabled={currentPageNum === 1}>‹</button>
                                  {mkPageBtns(currentPageNum, totalPages).map((b, i) =>
                                    b === "..." ? <span key={i} style={{ padding: "5px 4px", color: "#556088" }}>…</span>
                                      : <button key={b} style={s.pageBtn(b === currentPageNum, false)} onClick={() => b !== currentPageNum && handlePageChange(b)}>{b}</button>
                                  )}
                                  <button style={s.pageBtn(false, currentPageNum >= totalPages)} onClick={() => handlePageChange(currentPageNum + 1)} disabled={currentPageNum >= totalPages}>›</button>
                                  <button style={s.pageBtn(false, currentPageNum >= totalPages)} onClick={() => handlePageChange(totalPages)} disabled={currentPageNum >= totalPages}>»</button>
                                </>
                              )}
                            </div>
                          </div>
                        </>
                      )}
                    </div>
                  </>
                )}

                {/* Details Drawer */}
                {drawerItem && (
                  <DetailsDrawer item={drawerItem} onClose={() => setDrawerItem(null)} theme={theme} token={token} settings={settings} />
                )}
              </>
            )}
          </div>
        )}
      </div>
      <ScrollToTop theme={theme} />
    </div>
  );
}