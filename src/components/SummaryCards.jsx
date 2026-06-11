import { useMemo } from "react";

function fmtDate(s) {
  if (!s) return "—";
  try {
    const d = new Date(s);
    if (!isNaN(d)) return d.toISOString().replace("T", " ").slice(0, 19);
  } catch { }
  return s;
}

function KpiCard({ label, value, icon, color, theme, onClick, hint }) {
  return (
    <div
      onClick={onClick}
      style={{
        background: theme.bg.secondary,
        border: `1px solid ${onClick ? (color || theme.border) + "55" : theme.border}`,
        borderRadius: 12,
        padding: "14px 18px",
        display: "flex",
        flexDirection: "column",
        gap: 6,
        flex: "1 1 140px",
        minWidth: 120,
        cursor: onClick ? "pointer" : "default",
        transition: "border-color 0.15s, background 0.15s",
        position: "relative",
      }}
      onMouseEnter={onClick ? (e) => { e.currentTarget.style.borderColor = (color || theme.text.tertiary); e.currentTarget.style.background = (color || theme.text.tertiary) + "12"; } : undefined}
      onMouseLeave={onClick ? (e) => { e.currentTarget.style.borderColor = (color || theme.border) + "55"; e.currentTarget.style.background = theme.bg.secondary; } : undefined}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
        <span style={{ fontSize: 16 }}>{icon}</span>
        <span style={{ fontSize: 9, color: theme.text.muted, textTransform: "uppercase", letterSpacing: 1.5, fontFamily: "monospace", fontWeight: 700 }}>
          {label}
        </span>
        {hint && (
          <span style={{ marginLeft: "auto", fontSize: 9, color: color || theme.text.tertiary, fontFamily: "monospace", opacity: 0.8 }}>{hint}</span>
        )}
      </div>
      <div style={{ fontSize: 20, fontWeight: 800, color: color || theme.text.tertiary, fontFamily: "monospace", letterSpacing: -0.5, wordBreak: "break-word", whiteSpace: "normal", lineHeight: 1.2 }}>
        {value ?? "—"}
      </div>
    </div>
  );
}

export function SummaryCards({ data, resolvedMeta, theme, onStatusClick }) {
  const summary = useMemo(() => {
    if (!data || data.length === 0) return null;

    const objectNames = data.map(r => r.data?.objectName || r.objectName || "").filter(Boolean);
    const operations  = data.map(r => r.data?.operation  || r.operation  || "").filter(Boolean);
    const timestamps  = data.map(r => r.occurredOn || r.createdAt || r.timestamp).filter(Boolean);

    const sortedTs   = [...timestamps].sort();
    const createdDate = sortedTs[0];
    const lastUpdate  = sortedTs[sortedTs.length - 1];

    // Derive currentStatus — walk rows chronologically, prefer statusName over status code
    let currentStatusName = null;  // human-readable name  (statusName field)
    let currentStatusCode = null;  // raw code             (status field)

    const sorted = [...data].sort((a, b) => new Date(a.occurredOn || 0) - new Date(b.occurredOn || 0));
    for (const row of sorted) {
      const fields = row.data?.fields || [];
      for (const f of fields) {
        if (!f.name || f.value == null) continue;
        const v = String(f.value).trim();
        if (!v) continue;
        const fn = f.name.toLowerCase();
        if (fn === "statusname") currentStatusName = v;       // exact match — human label
        else if (fn === "status") currentStatusCode = v;      // exact match — raw code
      }
    }

    // Prefer the human-readable name; fall back to code if that's all we have
    let currentStatus = currentStatusName || currentStatusCode;

    // Last-resort fallback: derive from operations
    if (!currentStatus) {
      const ops = operations.map(o => o.toLowerCase());
      if      (ops.some(o => o.includes("clos")))                          currentStatus = "Closed";
      else if (ops.some(o => o.includes("complet")))                       currentStatus = "Completed";
      else if (ops.some(o => o.includes("progress") || o.includes("inprog"))) currentStatus = "In Progress";
      else if (ops.some(o => o.includes("dispatch")))                      currentStatus = "Dispatched";
      else if (ops.some(o => o.includes("assign")))                        currentStatus = "Assigned";
      else if (ops.some(o => o.includes("update")))                        currentStatus = "Updated";
      else if (ops.some(o => o.includes("insert") || o.includes("creat"))) currentStatus = "Created";
      else if (operations.length > 0) currentStatus = operations[operations.length - 1];
      else currentStatus = "Unknown";
    }

    // Count by object type
    const dispatchCount = data.filter(r => {
      const n = (r.data?.objectName || "").toLowerCase();
      return n.includes("dispatch") || n.includes("assignment");
    }).length;

    const materialCount = data.filter(r => {
      const n = (r.data?.objectName || "").toLowerCase();
      return n.includes("material") || n.includes("item") || n.includes("part");
    }).length;

    const activityCount = data.filter(r => {
      const n = (r.data?.objectName || "").toLowerCase();
      return n.includes("servicecall") || n.includes("service_call") || n.includes("activity") || n.includes("ticket");
    }).length;

    // Detect whether this is an Activity search or a ServiceCall search
    const isActivitySearch = resolvedMeta && "Activity Code" in resolvedMeta;
    const codeLabel = isActivitySearch ? "Activity Code" : "Service Call Code";
    const codeValue = isActivitySearch
      ? (resolvedMeta["Activity Code"] || "—")
      : (resolvedMeta?.["SC Code"] || resolvedMeta?.["Activity Code"] || "—");
    const externalId = isActivitySearch
      ? (resolvedMeta["Activity ID"] || "—")
      : (resolvedMeta?.["SC External ID"] || resolvedMeta?.["User Name"] || "—");
    const externalIdLabel = isActivitySearch ? "Activity ID" : "External ID";

    return {
      codeLabel,
      codeValue,
      externalId,
      externalIdLabel,
      createdDate: fmtDate(createdDate),
      lastUpdate:  fmtDate(lastUpdate),
      currentStatus,
      activityCount,
      dispatchCount,
      materialCount,
      totalEvents: data.length,
    };
  }, [data, resolvedMeta]);

  if (!summary) return null;

  const statusColor = (s) => {
    const sl = (s || "").toLowerCase();
    if (sl.includes("clos") || sl.includes("complet") || sl.includes("success")) return theme.text.success;
    if (sl.includes("progress")) return theme.text.tertiary;
    if (sl.includes("dispatch")) return theme.text.warn;
    if (sl.includes("pending") || sl.includes("billing") || sl.includes("simulation")) return theme.text.warn;
    if (sl.includes("created")) return theme.text.tertiary;
    return theme.text.secondary;
  };

  return (
    <div style={{ marginBottom: 20 }}>
      <div style={{ fontSize: 10, color: theme.text.muted, textTransform: "uppercase", letterSpacing: 2, marginBottom: 12, fontWeight: 700 }}>
        📊 Summary
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
        <KpiCard label={summary.codeLabel}      value={summary.codeValue}     icon="🎫" theme={theme} />
        <KpiCard label={summary.externalIdLabel} value={summary.externalId}   icon="🔖" theme={theme} />
        <KpiCard label="Created Date"  value={summary.createdDate}  icon="📅" color={theme.text.muted}    theme={theme} />
        <KpiCard label="Last Update"   value={summary.lastUpdate}   icon="🔄" color={theme.text.warn}     theme={theme} />
        <KpiCard
          label="Current Status"
          value={summary.currentStatus}
          icon="📌"
          color={statusColor(summary.currentStatus)}
          theme={theme}
          onClick={onStatusClick}
          hint={onStatusClick ? "View cycle →" : null}
        />
        <KpiCard label="Activities"      value={summary.activityCount} icon="📋" color={theme.text.tertiary} theme={theme} />
        <KpiCard label="Dispatch Events" value={summary.dispatchCount} icon="🚗" color={theme.text.warn}     theme={theme} />
        <KpiCard label="Material Events" value={summary.materialCount} icon="📦" color={theme.text.tertiary} theme={theme} />
        <KpiCard label="Total Events"    value={summary.totalEvents}   icon="📈" color={theme.text.success}  theme={theme} />
      </div>
    </div>
  );
}