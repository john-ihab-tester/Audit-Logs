import { useState } from "react";

function UserAccountField({ draft, setDraft, theme }) {
    const [show, setShow] = useState(false);
    const inputStyle = {
        width: "100%", boxSizing: "border-box",
        background: theme.bg.tertiary, border: `1px solid ${theme.border}`,
        borderRadius: 8, padding: "10px 12px", paddingRight: 38,
        color: theme.text.tertiary, fontSize: 12, fontFamily: "monospace", outline: "none",
    };
    return (
        <div style={{ marginBottom: 18 }}>
            <label style={{ fontSize: 11, color: theme.text.muted, textTransform: "uppercase", letterSpacing: 1.5, fontFamily: "monospace", display: "block", marginBottom: 8 }}>User Account</label>
            <div style={{ position: "relative" }}>
                <input
                    type={show ? "text" : "password"}
                    value={draft.userAccount || ""}
                    onChange={(e) => setDraft(p => ({ ...p, userAccount: e.target.value }))}
                    placeholder="e.g. fresh.com_P1"
                    style={inputStyle}
                />
                <button
                    onClick={() => setShow(v => !v)}
                    style={{ position: "absolute", right: 10, top: "50%", transform: "translateY(-50%)", background: "transparent", border: "none", cursor: "pointer", color: theme.text.muted, fontSize: 13, padding: 0, lineHeight: 1 }}
                    tabIndex={-1}
                    title={show ? "Hide" : "Show"}
                >
                    {show ? "🙈" : "👁"}
                </button>
            </div>
        </div>
    );
}

export function SettingsPage({ settings, onSave, theme }) {
    const [draft, setDraft] = useState(settings);
    const [saved, setSaved] = useState(false);
    const handleSave = () => { onSave(draft); setSaved(true); setTimeout(() => setSaved(false), 2000); };

    const field = (label, key, placeholder, rows) => (
        <div style={{ marginBottom: 18 }}>
            <label style={{ fontSize: 11, color: theme.text.muted, textTransform: "uppercase", letterSpacing: 1.5, fontFamily: "monospace", display: "block", marginBottom: 8 }}>{label}</label>
            {rows
                ? <textarea value={draft[key] || ""} onChange={(e) => setDraft(p => ({ ...p, [key]: e.target.value }))} placeholder={placeholder} rows={rows}
                    style={{ width: "100%", boxSizing: "border-box", background: theme.bg.tertiary, border: `1px solid ${theme.border}`, borderRadius: 8, padding: "12px 14px", color: theme.text.tertiary, fontSize: 12, fontFamily: "monospace", resize: "vertical", outline: "none" }} />
                : <input value={draft[key] || ""} onChange={(e) => setDraft(p => ({ ...p, [key]: e.target.value }))} placeholder={placeholder}
                    style={{ width: "100%", boxSizing: "border-box", background: theme.bg.tertiary, border: `1px solid ${theme.border}`, borderRadius: 8, padding: "10px 14px", color: theme.text.tertiary, fontSize: 12, fontFamily: "monospace", outline: "none" }} />
            }
        </div>
    );

    const selectField = (label, key, options) => (
        <div style={{ marginBottom: 18 }}>
            <label style={{ fontSize: 11, color: theme.text.muted, textTransform: "uppercase", letterSpacing: 1.5, fontFamily: "monospace", display: "block", marginBottom: 8 }}>{label}</label>
            <select value={draft[key] || options[0].value} onChange={(e) => setDraft(p => ({ ...p, [key]: e.target.value }))}
                style={{ width: "100%", background: theme.bg.tertiary, border: `1px solid ${theme.border}`, borderRadius: 8, padding: "10px 14px", color: theme.text.tertiary, fontSize: 12, fontFamily: "monospace", outline: "none", colorScheme: theme.name }}>
                {options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
        </div>
    );

    const sectionHeader = (icon, title, subtitle) => (
        <div style={{ marginBottom: 20, paddingBottom: 12, borderBottom: `1px solid ${theme.border}` }}>
            <div style={{ fontSize: 15, fontWeight: 700, color: theme.text.primary, marginBottom: 4 }}>{icon} {title}</div>
            {subtitle && <div style={{ fontSize: 12, color: theme.text.muted }}>{subtitle}</div>}
        </div>
    );

    return (
        <div style={{ maxWidth: 700, margin: "0 auto", padding: "48px 24px" }}>
            <div style={{ marginBottom: 32 }}>
                <div style={{ fontSize: 22, fontWeight: 700, color: theme.text.primary, letterSpacing: -0.5, marginBottom: 6 }}>Settings</div>
                <div style={{ fontSize: 13, color: theme.text.muted }}>Configure API credentials and application preferences. All values saved in browser localStorage.</div>
            </div>

            <div style={{ background: theme.bg.secondary, border: `1px solid ${theme.border}`, borderRadius: 14, padding: 28, marginBottom: 20 }}>
                {sectionHeader("🔑", "API Configuration", "Account identifiers for SAP FSM API requests")}
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 14, marginBottom: 18 }}>
                    {[["Account ID", "accountId", "e.g. 96123"], ["Company ID", "companyId", "e.g. 110388"], ["Client ID", "clientId", "e.g. myClient"]].map(([label, key, ph]) => (
                        <div key={key}>
                            <label style={{ fontSize: 11, color: theme.text.muted, textTransform: "uppercase", letterSpacing: 1.5, fontFamily: "monospace", display: "block", marginBottom: 8 }}>{label}</label>
                            <input value={draft[key] || ""} onChange={(e) => setDraft(p => ({ ...p, [key]: e.target.value }))} placeholder={ph}
                                style={{ width: "100%", boxSizing: "border-box", background: theme.bg.tertiary, border: `1px solid ${theme.border}`, borderRadius: 8, padding: "10px 12px", color: theme.text.tertiary, fontSize: 12, fontFamily: "monospace", outline: "none" }} />
                        </div>
                    ))}
                </div>
                {/* {field("OAuth2 Account Name", "oauthAccount", "e.g. mycompany.com_P1 (used for login)")}
                <div style={{ padding: "12px 14px", background: theme.bg.tertiary, borderRadius: 8, border: `1px solid ${theme.border}`, fontSize: 11, color: theme.text.muted, fontFamily: "monospace", lineHeight: 1.7 }}>
                    <div style={{ color: theme.text.muted, marginBottom: 6, fontWeight: 700 }}>ℹ API Endpoint</div>
                    https://eu.fsm.cloud.sap/cloud-audit-logs-service/api/audit/v2/audit-logs
                    <div style={{ marginTop: 8, color: theme.text.muted }}>Session token stored as an encrypted cookie (24 h). Settings stored in <span style={{ color: theme.text.tertiary }}>localStorage["audit_settings"]</span></div>
                </div> */}
            </div>

            <div style={{ background: theme.bg.secondary, border: `1px solid ${theme.border}`, borderRadius: 14, padding: 28, marginBottom: 20 }}>
                {sectionHeader("🖥", "View Preferences", "Control how audit log data is displayed by default")}
                {selectField("Default View Mode", "defaultViewMode", [
                    { value: "table", label: "Table — Classic tabular view" },
                    { value: "timeline", label: "Timeline — Grouped event timeline" },
                    { value: "lifecycle", label: "Life Cycle — Ticket journey visualization" },
                ])}
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
                    {selectField("Timeline Sort Order", "timelineSortOrder", [
                        { value: "asc", label: "Oldest first (ascending)" },
                        { value: "desc", label: "Newest first (descending)" },
                    ])}
                    {selectField("Default Page Size", "defaultPageSize", [
                        { value: "25", label: "25 rows per page" },
                        { value: "50", label: "50 rows per page" },
                        { value: "100", label: "100 rows per page" },
                    ])}
                </div>
                <div style={{ marginBottom: 18 }}>
                    <label style={{ fontSize: 11, color: theme.text.muted, textTransform: "uppercase", letterSpacing: 1.5, fontFamily: "monospace", display: "block", marginBottom: 8 }}>Timeline — Auto-expand first group</label>
                    <div style={{ display: "flex", gap: 10 }}>
                        {[["yes", "Yes"], ["no", "No"]].map(([val, lbl]) => (
                            <button key={val} onClick={() => setDraft(p => ({ ...p, timelineAutoExpand: val }))}
                                style={{
                                    border: `1px solid ${(draft.timelineAutoExpand || "yes") === val ? theme.text.tertiary : theme.border}`,
                                    background: (draft.timelineAutoExpand || "yes") === val ? `${theme.text.tertiary}15` : "transparent",
                                    color: (draft.timelineAutoExpand || "yes") === val ? theme.text.tertiary : theme.text.muted,
                                    borderRadius: 8, padding: "8px 20px", cursor: "pointer", fontSize: 12, fontFamily: "monospace",
                                }}>
                                {lbl}
                            </button>
                        ))}
                    </div>
                </div>
            </div>

            {/* <div style={{ background: theme.bg.secondary, border: `1px solid ${theme.border}`, borderRadius: 14, padding: 28, marginBottom: 28 }}>
                {sectionHeader("📤", "Export Preferences", "Configure how data is exported")}
                {selectField("Export Format", "exportFormat", [
                    { value: "json", label: "JSON — Full raw data" },
                    { value: "csv", label: "CSV — Flat tabular format" },
                    { value: "jsonl", label: "JSONL — Newline-delimited JSON" },
                ])}
                <div style={{ marginBottom: 0 }}>
                    <label style={{ fontSize: 11, color: theme.text.muted, textTransform: "uppercase", letterSpacing: 1.5, fontFamily: "monospace", display: "block", marginBottom: 8 }}>Include Raw JSON in exports</label>
                    <div style={{ display: "flex", gap: 10 }}>
                        {[["yes", "Yes"], ["no", "No"]].map(([val, lbl]) => (
                            <button key={val} onClick={() => setDraft(p => ({ ...p, exportIncludeRaw: val }))}
                                style={{
                                    border: `1px solid ${(draft.exportIncludeRaw || "yes") === val ? theme.text.tertiary : theme.border}`,
                                    background: (draft.exportIncludeRaw || "yes") === val ? `${theme.text.tertiary}15` : "transparent",
                                    color: (draft.exportIncludeRaw || "yes") === val ? theme.text.tertiary : theme.text.muted,
                                    borderRadius: 8, padding: "8px 20px", cursor: "pointer", fontSize: 12, fontFamily: "monospace",
                                }}>
                                {lbl}
                            </button>
                        ))}
                    </div>
                </div>
            </div> */}

            <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
                <button onClick={handleSave} style={{ background: saved ? `${theme.text.success}22` : `${theme.text.tertiary}11`, border: `1px solid ${saved ? theme.text.success : theme.text.tertiary}`, borderRadius: 8, padding: "10px 24px", color: saved ? theme.text.success : theme.text.tertiary, fontWeight: 600, fontSize: 13, cursor: "pointer" }}>
                    {saved ? "✓ Saved!" : "Save Settings"}
                </button>
                <button onClick={() => setDraft(settings)} style={{ background: "transparent", border: `1px solid ${theme.border}`, borderRadius: 8, padding: "10px 18px", color: theme.text.muted, fontSize: 13, cursor: "pointer" }}>Reset</button>
            </div>
        </div>
    );
}