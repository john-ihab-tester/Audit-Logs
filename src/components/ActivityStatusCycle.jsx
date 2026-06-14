import { useState, useMemo } from "react";

/**
 * ActivityStatusCycle.jsx
 * 
 * Displays the ACTUAL status cycle journey that an activity or service call has taken.
 * Shows only the stages that were actually reached based on audit log events.
 * Displays the real progression from start to current status.
 */

// Helper: Format date
function fmtDate(s) {
  if (!s) return null;
  try {
    const d = new Date(s);
    if (!isNaN(d)) return d.toISOString().replace("T", " ").slice(0, 19);
  } catch { }
  return s;
}

// Activity status lifecycle cycle (SAP FSM standard)
const ACTIVITY_STATUS_CYCLE = [
  { key: "created", label: "Created", icon: "✦", color: "#4A90E2", desc: "Activity created in the system", order: 0 },
  { key: "pending_approval", label: "Pending Approval", icon: "⏳", color: "#F5A623", desc: "Awaiting approval from supervisor", order: 1 },
  { key: "assigned", label: "Assigned", icon: "👤", color: "#7ED321", desc: "Assigned to a technician", order: 2 },
  { key: "dispatching", label: "Dispatching", icon: "🚗", color: "#F8A623", desc: "Technician is being dispatched to site", order: 3 },
  { key: "released", label: "Released", icon: "▶", color: "#50E3C2", desc: "Released for technician to start work", order: 4 },
  { key: "in_progress", label: "In Progress", icon: "⚙", color: "#B8E986", desc: "Work is being performed on site", order: 5 },
  { key: "completed", label: "Completed", icon: "✔", color: "#2ECC71", desc: "Work completed successfully", order: 6 },
  { key: "closed", label: "Closed", icon: "🔒", color: "#95A5A6", desc: "Activity closed and archived", order: 7 },
];

// Alternative end states (not in main cycle)
const ALTERNATIVE_END_STATES = [
  { key: "cancelled", label: "Cancelled", icon: "✖", color: "#E74C3C", desc: "Activity was cancelled" },
  { key: "rejected", label: "Rejected", icon: "⛔", color: "#C0392B", desc: "Activity was rejected" },
  { key: "on_hold", label: "On Hold", icon: "⏸", color: "#F39C12", desc: "Activity is on hold" },
];

function ActivityStatusCycle({ data = [], theme, searchType = "activity" }) {
  const [hoveredStage, setHoveredStage] = useState(null);

  // Build the actual journey from audit log data
  const actualJourney = useMemo(() => {
    if (!data || data.length === 0) return [];

    const sorted = [...data].sort((a, b) => new Date(a.occurredOn || 0) - new Date(b.occurredOn || 0));
    const journey = [];
    const seenStatuses = new Set();

    sorted.forEach((event) => {
      const fields = event.data?.fields || [];

      const isServiceCall = searchType === "servicecall";
      fields.forEach((field) => {
        const fname = field.name ? field.name.toLowerCase() : "";
        const matches = isServiceCall
          ? fname === "statusname"
          : fname.includes("status") && fname !== "statusname";
        if (matches) {
          const statusValue = String(field.value || "").toLowerCase().replace(/[\s_-]/g, "");
          const statusDisplay = String(field.value || "");

          if (statusValue && !seenStatuses.has(statusValue)) {
            seenStatuses.add(statusValue);

            const allStages = [...ACTIVITY_STATUS_CYCLE, ...ALTERNATIVE_END_STATES];
            const matchedStage = allStages.find(s => {
              const sk = s.key.toLowerCase().replace(/[\s_-]/g, "");
              return statusValue.includes(sk) || sk.includes(statusValue);
            });

            if (matchedStage) {
              journey.push({
                ...matchedStage,
                timestamp: fmtDate(event.occurredOn),
                event,
                rawStatus: statusDisplay,
                label: statusDisplay,
              });
            } else {
              journey.push({
                key: statusValue,
                label: statusDisplay,
                icon: "●",
                color: "#8B8B8B",
                desc: "Status change",
                timestamp: fmtDate(event.occurredOn),
                event,
                rawStatus: statusDisplay,
                isDynamic: true,
              });
            }
          }
        }
      });

      const op = (event.data?.operation || "").toLowerCase();
      if (op === "insert" && !seenStatuses.has("created")) {
        if (!journey.find(j => j.key === "created")) {
          seenStatuses.add("created");
          journey.unshift({
            key: "created",
            label: "Created",
            icon: "✦",
            color: "#4A90E2",
            desc: "Activity/Service Call created",
            timestamp: fmtDate(event.occurredOn),
            event,
            isDynamic: false,
          });
        }
      }
    });

    return journey;
  }, [data]);

  const currentStage = actualJourney[actualJourney.length - 1] || null;
  const progress = actualJourney.length > 0 ? ((actualJourney.length) / (actualJourney.length + 2)) * 100 : 0;

  const themeColors = {
    bgPrimary: theme?.bg?.primary || "#1A1A1A",
    bgSecondary: theme?.bg?.secondary || "#2A2A2A",
    border: theme?.border || "#404040",
    textPrimary: theme?.text?.primary || "#E0E0E0",
    textMuted: theme?.text?.muted || "#707070",
    success: theme?.text?.success || "#4CAF50",
  };

  if (!data || data.length === 0) {
    return (
      <div style={{ padding: "60px 20px", textAlign: "center", color: themeColors.textMuted }}>
        <div style={{ fontSize: 40, marginBottom: 12 }}>◉</div>
        <div style={{ fontSize: 17, fontWeight: 700, color: themeColors.textPrimary, marginBottom: 8 }}>No Activity Data</div>
        <div style={{ fontSize: 15, color: themeColors.textMuted }}>
          Search for an Activity or Service Call first to view its actual status cycle journey.
        </div>
      </div>
    );
  }

  return (
    <div style={{ padding: "24px", background: themeColors.bgSecondary, borderRadius: "12px", border: `1px solid ${themeColors.border}` }}>
      {/* Header */}
      <div style={{ marginBottom: "24px" }}>
        <div style={{ fontSize: "14px", fontWeight: "700", textTransform: "uppercase", letterSpacing: "1.5px", color: themeColors.textMuted, marginBottom: "12px" }}>
          {searchType === "servicecall"
            ? "Service Call Status Journey"
            : "Activity Status Journey"}
        </div>
        {currentStage && (
          <div style={{ display: "flex", alignItems: "center", gap: "12px", padding: "12px", background: `${currentStage.color}18`, borderRadius: "8px", borderLeft: `3px solid ${currentStage.color}` }}>
            <span style={{ fontSize: "24px" }}>{currentStage.icon}</span>
            <div style={{ flex: 1 }}>
              <div style={{ fontSize: "16px", fontWeight: "700", color: currentStage.color }}>Current Status: {currentStage.label}</div>
              <div style={{ fontSize: "13px", color: themeColors.textMuted, marginTop: "2px" }}>{currentStage.timestamp} · {currentStage.desc}</div>
            </div>
          </div>
        )}
      </div>

      {/* Actual Journey Path */}
      <div style={{ overflowX: "auto", marginBottom: "24px", padding: "20px", background: themeColors.bgPrimary, borderRadius: "12px", border: `1px solid ${themeColors.border}` }}>
        <div style={{ display: "flex", gap: "12px", alignItems: "flex-start", minWidth: "fit-content", paddingBottom: "12px" }}>
          {actualJourney.map((stage, idx) => {
            const isLast = idx === actualJourney.length - 1;
            return (
              <div key={idx} style={{ display: "flex", gap: "0", alignItems: "flex-start" }}>
                <div onMouseEnter={() => setHoveredStage(idx)} onMouseLeave={() => setHoveredStage(null)} style={{ position: "relative", display: "flex", flexDirection: "column", alignItems: "center", minWidth: "90px" }}>
                  {isLast && <div style={{ position: "absolute", top: "-4px", left: "50%", transform: "translateX(-50%)", width: "52px", height: "52px", borderRadius: "50%", border: `2px solid ${stage.color}`, opacity: "0.3" }} />}
                  <div style={{ width: "44px", height: "44px", borderRadius: "50%", background: isLast ? stage.color : `${stage.color}44`, border: `2px solid ${stage.color}`, display: "flex", alignItems: "center", justifyContent: "center", fontSize: "18px", fontWeight: "700", color: isLast ? "#FFF" : stage.color, cursor: "pointer", transition: "all 0.2s", boxShadow: isLast ? `0 0 16px ${stage.color}66` : "none", zIndex: isLast ? 2 : 1 }}>
                    {stage.icon.substring(0, 1)}
                  </div>
                  <div style={{ marginTop: "8px", textAlign: "center", fontSize: "12px", fontWeight: "700", color: isLast ? stage.color : themeColors.textMuted, maxWidth: "80px", wordWrap: "break-word", lineHeight: "1.3" }}>
                    {stage.label}
                  </div>
                  {hoveredStage === idx && (
                    <div style={{ position: "absolute", top: "-44px", left: "50%", transform: "translateX(-50%)", background: themeColors.bgSecondary, border: `1px solid ${themeColors.border}`, borderRadius: "6px", padding: "6px 10px", fontSize: "12px", color: themeColors.textMuted, whiteSpace: "nowrap", zIndex: 10 }}>
                      {stage.timestamp}
                    </div>
                  )}
                </div>
                {!isLast && <div style={{ flex: 1, height: "2px", minWidth: "20px", background: `linear-gradient(90deg, ${stage.color}88, ${actualJourney[idx + 1].color}88)`, alignSelf: "center", marginTop: "14px" }} />}
              </div>
            );
          })}
        </div>
      </div>

      {/* Journey Statistics */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: "12px", marginBottom: "20px" }}>
        <div style={{ padding: "14px 16px", background: themeColors.bgPrimary, border: `1px solid ${themeColors.border}`, borderRadius: "8px" }}>
          <div style={{ fontSize: "13px", color: themeColors.textMuted, textTransform: "uppercase", letterSpacing: "1px", marginBottom: "6px", fontWeight: "700" }}>Total Stages</div>
          <div style={{ fontSize: "24px", fontWeight: "700", color: themeColors.textPrimary }}>{actualJourney.length}</div>
        </div>
        <div style={{ padding: "14px 16px", background: themeColors.bgPrimary, border: `1px solid ${themeColors.border}`, borderRadius: "8px" }}>
          <div style={{ fontSize: "13px", color: themeColors.textMuted, textTransform: "uppercase", letterSpacing: "1px", marginBottom: "6px", fontWeight: "700" }}>Current Stage</div>
          <div style={{ fontSize: "17px", fontWeight: "700", color: currentStage?.color || themeColors.textMuted }}>{currentStage?.label || "—"}</div>
        </div>
        {/* <div style={{ padding: "14px 16px", background: themeColors.bgPrimary, border: `1px solid ${themeColors.border}`, borderRadius: "8px" }}>
          <div style={{ fontSize: "13px", color: themeColors.textMuted, textTransform: "uppercase", letterSpacing: "1px", marginBottom: "6px", fontWeight: "700" }}>Progress</div>
          <div style={{ fontSize: "17px", fontWeight: "700", color: themeColors.success }}>{Math.round(progress)}%</div>
        </div> */}
      </div>

      {/* Journey Events Details */}
      <div style={{ padding: "16px", background: themeColors.bgPrimary, borderRadius: "8px", border: `1px solid ${themeColors.border}` }}>
        <div style={{ fontSize: "14px", fontWeight: "700", textTransform: "uppercase", letterSpacing: "1.5px", color: themeColors.textMuted, marginBottom: "12px" }}>Journey Details</div>
        <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
          {actualJourney.map((stage, idx) => (
            <div key={idx} style={{ padding: "10px 12px", background: idx === actualJourney.length - 1 ? `${stage.color}15` : "transparent", border: `1px solid ${idx === actualJourney.length - 1 ? `${stage.color}44` : themeColors.border}`, borderRadius: "6px", display: "flex", alignItems: "center", gap: "10px" }}>
              <span style={{ fontSize: "18px" }}>{stage.icon}</span>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: "14px", fontWeight: "700", color: stage.color }}>{idx + 1}. {stage.label}</div>
                <div style={{ fontSize: "12px", color: themeColors.textMuted, marginTop: "2px" }}>{stage.timestamp || "—"}{stage.rawStatus && ` · ${stage.rawStatus}`}</div>
              </div>
              {idx === actualJourney.length - 1 && (
                <span style={{ fontSize: "12px", fontWeight: "700", color: stage.color, background: `${stage.color}22`, padding: "2px 8px", borderRadius: "3px" }}>CURRENT</span>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export default ActivityStatusCycle;