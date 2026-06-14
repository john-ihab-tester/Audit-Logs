import { useState, useMemo, useEffect, useRef, useCallback } from "react";
import { ResponsiblesCell } from "./ResponsiblesCell.jsx";

import { usePersonCache, PERSON_ID_FIELDS, normalisePersonId } from "../utils/personCache.js";

// ─── Renders a 32-char person ID with resolved firstName + lastName ───────────
function PersonFieldCell({ rawId, token, settings, theme }) {
  const cache = usePersonCache();
  useEffect(() => { if (rawId) cache.request(rawId, token, settings); }, [rawId]);

  if (!rawId) return <span style={{ color: theme.text.muted, fontFamily: "monospace" }}>—</span>;

  const entry = cache.get(rawId);
  const sep   = <span style={{ color: theme.text.muted, margin: "0 5px" }}>|</span>;

  return (
    <span style={{ display: "inline-flex", alignItems: "center", flexWrap: "wrap", fontFamily: "monospace", gap: 0 }}>
      <span style={{ fontSize: 12, color: theme.text.muted }}>{rawId}</span>
      {entry?.loading && (
        <>{sep}<span style={{ fontSize: 12, color: theme.text.muted, fontStyle: "italic" }}>resolving…</span></>
      )}
      {!entry?.loading && entry?.name && (
        <>{sep}<span style={{ fontSize: 13, fontWeight: 700, color: theme.text.tertiary }}>{entry.name}</span></>
      )}
      {!entry?.loading && entry?.code && (
        <>{sep}<span style={{ fontSize: 12, color: theme.text.muted }}>{entry.code}</span></>
      )}
    </span>
  );
}

function fmtDate(s) {
  if (!s) return "—";
  try {
    const d = new Date(s);
    if (!isNaN(d)) return d.toISOString().replace("T", " ").slice(0, 19);
  } catch { }
  return s;
}

function classifyEvent(row) {
  const name = (row.data?.objectName || row.objectName || "").toLowerCase();
  const op = (row.data?.operation || row.operation || "").toLowerCase();

  if (name.includes("note") || name.includes("comment")) return "note";
  if (name.includes("attachment") || name.includes("document")) return "attachment";
  if (name.includes("dispatch") || name.includes("assignment")) return "dispatch";
  if (name.includes("material") || name.includes("item") || name.includes("part")) return "material";
  return "ticket";
}

const getEventTypeConfig = (theme) => ({
  ticket: { label: "Ticket Events", icon: "🎫", color: theme.text.tertiary, bgColor: `${theme.text.tertiary}18`, borderColor: `${theme.text.tertiary}44` },
  dispatch: { label: "Dispatch Events", icon: "🚗", color: theme.text.warn, bgColor: `${theme.text.warn}18`, borderColor: `${theme.text.warn}44` },
  material: { label: "Material Events", icon: "📦", color: theme.text.tertiary, bgColor: `${theme.text.tertiary}18`, borderColor: `${theme.text.tertiary}44` },
  note: { label: "Notes", icon: "📝", color: theme.text.success, bgColor: `${theme.text.success}18`, borderColor: `${theme.text.success}44` },
  attachment: { label: "Attachments", icon: "📎", color: theme.text.error, bgColor: `${theme.text.error}18`, borderColor: `${theme.text.error}44` },
});

function getOpIcon(op) {
  const o = (op || "").toLowerCase();
  if (o.includes("insert") || o.includes("creat")) return "✦";
  if (o.includes("update") || o.includes("modif")) return "✎";
  if (o.includes("delet") || o.includes("remov")) return "✕";
  if (o.includes("close") || o.includes("complet")) return "✔";
  return "●";
}

function TimelineItem({ event, index, onSelect, theme, token, settings, expanded, onToggle }) {
  const type = event.type;
  const eventConfig = getEventTypeConfig(theme);
  const cfg = eventConfig[type] || eventConfig.ticket;
  const row = event.raw;
  const op = row.data?.operation || row.operation || "";
  const fields = Array.isArray(row.data?.fields) ? row.data.fields.filter(f => !["fieldValues", "fieldLastChanged"].includes(f.name)) : [];

  return (
    <div style={{ display: "flex", gap: 14, position: "relative" }}>
      {/* Timeline line + dot */}
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", width: 36, flexShrink: 0 }}>
        <div style={{
          width: 36, height: 36, borderRadius: "50%", background: cfg.bgColor,
          border: `2px solid ${cfg.borderColor}`, display: "flex", alignItems: "center",
          justifyContent: "center", fontSize: 16, flexShrink: 0, zIndex: 1,
        }}>
          {getOpIcon(op)}
        </div>
        <div style={{ width: 2, flex: 1, background: theme.border, minHeight: 16 }} />
      </div>

      {/* Card */}
      <div style={{
        flex: 1, marginBottom: 12, background: theme.bg.secondary,
        border: `1px solid ${expanded ? cfg.borderColor : theme.border}`,
        borderRadius: 10, overflow: "hidden", transition: "border-color 0.15s",
      }}>
        {/* Header */}
        <div
          onClick={() => onToggle(index)}
          style={{
            padding: "14px 18px", cursor: "pointer", display: "flex",
            alignItems: "center", gap: 10, justifyContent: "space-between",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10, flex: 1, minWidth: 0 }}>
            <span style={{ fontSize: 18 }}>{cfg.icon}</span>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: 14, fontWeight: 700, color: cfg.color, fontFamily: "monospace", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                {row.data?.objectName || row.objectName || "Event"}
                {op && <span style={{ color: theme.text.muted, fontWeight: 400 }}> · {op}</span>}
              </div>
              <div style={{ fontSize: 12, color: theme.text.muted, marginTop: 2 }}>
                <span style={{ color: theme.text.tertiary }}>{row.userId || "—"}</span>
                <span style={{ margin: "0 6px" }}>·</span>
                <span>{fmtDate(row.occurredOn)}</span>
              </div>
            </div>
          </div>
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexShrink: 0 }}>
            <button
              onClick={(e) => { e.stopPropagation(); onSelect({ ...event, title: `${row.data?.objectName} · ${op}` }); }}
              style={{
                background: "transparent", border: `1px solid ${theme.border}`, borderRadius: 6,
                padding: "4px 12px", color: theme.text.muted, fontSize: 12, cursor: "pointer",
                fontFamily: "monospace",
              }}
            >
              Details
            </button>
            <span style={{ color: theme.text.muted, fontSize: 12 }}>{expanded ? "▲" : "▼"}</span>
          </div>
        </div>

        {/* Expanded */}
        {expanded && (
          <div style={{ padding: "0 18px 16px", borderTop: `1px solid ${theme.border}` }}>
            {fields.length > 0 ? (
              <div style={{ marginTop: 12 }}>
                <div style={{ fontSize: 11, color: theme.text.muted, textTransform: "uppercase", letterSpacing: 1.5, marginBottom: 8, fontWeight: 700 }}>Changed Fields</div>
                <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                  {fields.slice(0, 8).map((f, i) => (
                    <div key={i} style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 6, background: theme.bg.primary, borderRadius: 6, padding: "8px 12px" }}>
                      <div style={{ fontSize: 12, color: theme.text.tertiary, fontFamily: "monospace", fontWeight: 600 }}>{f.name}</div>
                      <div style={{ fontSize: 12, color: theme.text.warn, fontFamily: "monospace", wordBreak: "break-all" }}>
                        {f.name === "responsibles"
                          ? <ResponsiblesCell rawValue={f.oldValue == null ? null : String(f.oldValue)} token={token} theme={theme} />
                          : (() => { const pid = PERSON_ID_FIELDS.has(f.name) ? normalisePersonId(f.oldValue) : null;
                              return pid
                                ? <PersonFieldCell rawId={pid} token={token} settings={settings} theme={theme} />
                                : f.oldValue == null ? "—" : String(f.oldValue).slice(0, 50); })()
                        }
                      </div>
                      <div style={{ fontSize: 12, color: theme.text.success, fontFamily: "monospace", wordBreak: "break-all" }}>
                        {f.name === "responsibles"
                          ? <ResponsiblesCell rawValue={f.value == null ? null : String(f.value)} token={token} theme={theme} />
                          : (() => { const pid = PERSON_ID_FIELDS.has(f.name) ? normalisePersonId(f.value) : null;
                              return pid
                                ? <PersonFieldCell rawId={pid} token={token} settings={settings} theme={theme} />
                                : f.value == null ? "—" : String(f.value).slice(0, 50); })()
                        }
                      </div>
                    </div>
                  ))}
                  {fields.length > 8 && (
                    <div style={{ fontSize: 12, color: theme.text.muted, fontFamily: "monospace", padding: "4px 10px" }}>
                      +{fields.length - 8} more fields — click Details to see all
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div style={{ marginTop: 10, fontSize: 12, color: theme.text.muted, fontFamily: "monospace" }}>
                No field changes recorded for this event.
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function TypeGroup({ typeKey, events, onSelect, theme, token, settings, defaultOpen, expandedItems, onToggleItem }) {
  const [open, setOpen] = useState(defaultOpen ?? true);
  const eventConfig = getEventTypeConfig(theme);
  const cfg = eventConfig[typeKey] || eventConfig.ticket;

  return (
    <div style={{ marginBottom: 24 }}>
      <div
        onClick={() => setOpen(o => !o)}
        style={{
          display: "flex", alignItems: "center", gap: 10, cursor: "pointer",
          marginBottom: open ? 16 : 0, padding: "8px 0", userSelect: "none",
        }}
      >
        <div style={{
          width: 10, height: 10, borderRadius: "50%", background: cfg.color, flexShrink: 0,
        }} />
        <span style={{ fontSize: 15, fontWeight: 700, color: cfg.color }}>{cfg.icon} {cfg.label}</span>
        <span style={{
          background: cfg.bgColor, border: `1px solid ${cfg.borderColor}`, borderRadius: 20,
          padding: "2px 10px", fontSize: 12, color: cfg.color, fontFamily: "monospace",
        }}>{events.length}</span>
        <span style={{ marginLeft: "auto", fontSize: 13, color: theme.text.muted }}>{open ? "▲" : "▼"}</span>
      </div>

      {open && (
        <div style={{ paddingLeft: 0 }}>
          {events.map((event, i) => (
            <TimelineItem key={i} event={event} index={i} onSelect={onSelect} theme={theme} token={token} settings={settings}
              expanded={!!expandedItems?.[event.globalIndex ?? i]}
              onToggle={() => onToggleItem(event.globalIndex ?? i)}
            />
          ))}
        </div>
      )}
    </div>
  );
}

export function TimelineView({ data, onSelectItem, theme, token, settings }) {
  const [visibleTypes, setVisibleTypes] = useState(null);
  const [showSyncObjectFieldsChangelog, setShowSyncObjectFieldsChangelog] = useState(true);
  const [expandedItems, setExpandedItems] = useState({});

  const toggleItem = useCallback((globalIndex) => {
    setExpandedItems(prev => ({ ...prev, [globalIndex]: !prev[globalIndex] }));
  }, []);

  const grouped = useMemo(() => {
    const sorted = [...data].sort((a, b) => {
      const ta = new Date(a.occurredOn || 0).getTime();
      const tb = new Date(b.occurredOn || 0).getTime();
      return ta - tb;
    });

    const groups = {};
    sorted.forEach((row, i) => {
      const objectName = (row.data?.objectName || row.objectName || "").toLowerCase();
      if (objectName === "syncobjectfieldschangelog" && !showSyncObjectFieldsChangelog) {
        return;
      }

      const type = classifyEvent(row);
      if (!groups[type]) groups[type] = [];
      groups[type].push({ type, raw: row, index: i, globalIndex: i });
    });
    return groups;
  }, [data, showSyncObjectFieldsChangelog]);

  const order = ["ticket", "dispatch", "material", "note", "attachment"];
  const sortedTypes = order.filter(t => grouped[t]).concat(Object.keys(grouped).filter(t => !order.includes(t)));

  const expandAll = useCallback(() => {
    const next = {};
    Object.values(grouped).flat().forEach(e => { next[e.globalIndex] = true; });
    setExpandedItems(next);
  }, [grouped]);

  const collapseAll = useCallback(() => {
    setExpandedItems({});
  }, []);

  useMemo(() => {
    if (visibleTypes === null) {
      const initial = {};
      sortedTypes.forEach(t => { initial[t] = true; });
      setVisibleTypes(initial);
    }
  }, [sortedTypes, visibleTypes]);

  const toggleType = (typeKey) => {
    setVisibleTypes(prev => ({ ...prev, [typeKey]: !prev[typeKey] }));
  };

  if (!data.length) {
    return (
      <div style={{ textAlign: "center", padding: "60px 20px" }}>
        <div style={{ fontSize: 40, marginBottom: 12 }}>📭</div>
        <div style={{ fontSize: 15, color: theme.text.muted }}>No events to display in timeline.</div>
      </div>
    );
  }

  return (
    <div>
      {/* Controls */}
      <div style={{
        display: "flex", alignItems: "center", gap: 16, marginBottom: 16,
        padding: "12px 16px", background: theme.bg.secondary, border: `1px solid ${theme.border}`, borderRadius: 10,
        flexWrap: "wrap"
      }}>
        <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer", fontSize: 14 }}>
          <input
            type="checkbox"
            checked={showSyncObjectFieldsChangelog}
            onChange={(e) => setShowSyncObjectFieldsChangelog(e.target.checked)}
            style={{ cursor: "pointer", width: 16, height: 16 }}
          />
          <span style={{ color: theme.text.muted }}>Show SyncObjectFieldsChangelog</span>
        </label>
        <div style={{ marginLeft: "auto", display: "flex", gap: 8 }}>
          <button
            onClick={expandAll}
            style={{ background: "transparent", border: `1px solid ${theme.border}`, borderRadius: 7, padding: "5px 14px", color: theme.text.muted, fontSize: 12, cursor: "pointer", fontFamily: "monospace" }}
            title="Expand all timeline items"
          >
            ▼ Expand All
          </button>
          <button
            onClick={collapseAll}
            style={{ background: "transparent", border: `1px solid ${theme.border}`, borderRadius: 7, padding: "5px 14px", color: theme.text.muted, fontSize: 12, cursor: "pointer", fontFamily: "monospace" }}
            title="Collapse all timeline items"
          >
            ▲ Collapse All
          </button>
        </div>
      </div>

      {/* Legend */}
      <div style={{
        display: "flex", flexWrap: "wrap", gap: 10, marginBottom: 24,
        padding: "12px 16px", background: theme.bg.secondary, border: `1px solid ${theme.border}`, borderRadius: 10,
      }}>
        {sortedTypes.map(t => {
          const eventConfig = getEventTypeConfig(theme);
          const cfg = eventConfig[t] || eventConfig.ticket;
          const isVisible = visibleTypes?.[t] ?? true;
          return (
            <label key={t} style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13, cursor: "pointer", opacity: isVisible ? 1 : 0.5 }}>
              <input
                type="checkbox"
                checked={isVisible}
                onChange={() => toggleType(t)}
                style={{ cursor: "pointer" }}
              />
              <div style={{ width: 10, height: 10, borderRadius: "50%", background: cfg.color }} />
              <span style={{ color: theme.text.muted }}>{cfg.label}</span>
              <span style={{ color: cfg.color, fontFamily: "monospace" }}>{grouped[t]?.length || 0}</span>
            </label>
          );
        })}
      </div>

      {sortedTypes.map((t, i) => {
        const isVisible = visibleTypes?.[t] ?? true;
        if (!isVisible) return null;
        return (
          <TypeGroup
            key={t}
            typeKey={t}
            events={grouped[t]}
            onSelect={onSelectItem}
            theme={theme}
            token={token}
            settings={settings}
            defaultOpen={i === 0}
            expandedItems={expandedItems}
            onToggleItem={toggleItem}
          />
        );
      })}
    </div>
  );
}