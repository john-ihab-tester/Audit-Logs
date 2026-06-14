import { useEffect, useState } from "react";
import { flattenObj, parseValue } from "../utils/helpers.js";
import { ResponsiblesCell } from "./ResponsiblesCell.jsx";
import { useTheme } from "../context/ThemeContext.jsx";

// ─── Person enrichment (module-level cache shared across all rows) ────────────
const _pCache = {};
const _pFlight = new Set();
const _pSubs = new Set();

async function _fetchUnifiedPerson(rawId, token, settings = {}) {
    const url = `https://eu.fsm.cloud.sap/api/data/v4/UnifiedPerson?dtos=UnifiedPerson.13&query=id="${rawId}"`;
    const res = await fetch("/proxy-sc", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
            token, url,
            accountId: settings.accountId,
            companyId: settings.companyId,
            clientId: settings.clientId,
        }),
    });
    if (!res.ok) throw new Error(`proxy-sc ${res.status}`);
    const json = await res.json();
    const p = json?.data?.[0]?.unifiedPerson;
    if (!p) return null;
    return {
        name: [p.firstName, p.lastName].filter(Boolean).join(" ") || null,
        code: p.code || null,
    };
}

function requestPerson(rawId, token, settings) {
    if (!rawId || !token) return;
    if (_pCache[rawId] !== undefined || _pFlight.has(rawId)) return;
    _pFlight.add(rawId);
    _pCache[rawId] = null; // sentinel: in-flight
    _fetchUnifiedPerson(rawId, token, settings)
        .then(info => { _pCache[rawId] = info || { name: null, code: null }; })
        .catch(() => { _pCache[rawId] = { name: null, code: null }; })
        .finally(() => {
            _pFlight.delete(rawId);
            _pSubs.forEach(fn => fn());
        });
}

function usePersonEntry(rawId, token, settings) {
    const [entry, setEntry] = useState(() => _pCache[rawId] ?? null);
    useEffect(() => {
        if (!rawId) return;
        requestPerson(rawId, token, settings);
        const onUpdate = () => {
            const val = _pCache[rawId];
            if (val !== undefined) setEntry(val);
        };
        _pSubs.add(onUpdate);
        onUpdate(); // pick up value if already resolved
        return () => _pSubs.delete(onUpdate);
    }, [rawId, token]);
    return entry;
}

// Normalise to 32-char uppercase hex; null if not a valid person ID
function toPersonId(raw) {
    if (raw == null || raw === "") return null;
    const s = String(raw).replace(/-/g, "").toUpperCase().trim();
    return (s.length === 32 && /^[0-9A-F]+$/.test(s)) ? s : null;
}

const PERSON_FIELDS = new Set(["lastChangedBy", "createPerson", "changedBy", "createdBy"]);

// ─── UdfValues parser & cell ──────────────────────────────────────────────────
// Parses: [UdfValue(meta=ABC, value=XYZ, key=null), ...]
// Also handles JSON arrays of objects: [{meta:"...", value:"...", key:"..."}]
function parseUdfValues(raw) {
    if (raw == null || raw === "" || raw === "—") return null;
    const s = String(raw).trim();
    // Try JSON first
    if (s.startsWith("[{") || s.startsWith("{")) {
        try { return JSON.parse(s); } catch { }
    }
    // Parse Java-style [UdfValue(meta=..., value=..., key=...), ...]
    if (!s.startsWith("[UdfValue")) return null;
    const results = [];
    const itemRe = /UdfValue\(([^)]+)\)/g;
    let m;
    while ((m = itemRe.exec(s)) !== null) {
        const pairs = {};
        const pairRe = /(\w+)=([^,)]+)/g;
        let p;
        while ((p = pairRe.exec(m[1])) !== null) {
            pairs[p[1]] = p[2].trim() === "null" ? null : p[2].trim();
        }
        results.push(pairs);
    }
    return results.length > 0 ? results : null;
}

function UdfValuesCell({ value, color, theme }) {
    const items = parseUdfValues(value);
    if (!items) return <span style={{ color, fontFamily: "monospace", fontSize: 13, wordBreak: "break-all" }}>{value == null ? "—" : String(value)}</span>;
    return (
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12, marginTop: 2 }}>
            <thead>
                <tr style={{ background: theme.bg.primary }}>
                    {["Meta", "Value", "Key"].map(h => (
                        <th key={h} style={{ padding: "4px 8px", textAlign: "left", color: theme.text.muted, fontSize: 11, letterSpacing: 1, textTransform: "uppercase", border: `1px solid ${theme.border}` }}>{h}</th>
                    ))}
                </tr>
            </thead>
            <tbody>
                {items.map((item, i) => (
                    <tr key={i} style={{ background: i % 2 === 0 ? theme.bg.tertiary : theme.bg.alt }}>
                        <td style={{ padding: "4px 8px", color, fontFamily: "monospace", fontSize: 12, border: `1px solid ${theme.border}`, wordBreak: "break-all" }}>{item.meta ?? "—"}</td>
                        <td style={{ padding: "4px 8px", color, fontFamily: "monospace", fontSize: 12, border: `1px solid ${theme.border}`, wordBreak: "break-all" }}>{item.value ?? "—"}</td>
                        <td style={{ padding: "4px 8px", color: theme.text.muted, fontFamily: "monospace", fontSize: 12, border: `1px solid ${theme.border}`, wordBreak: "break-all" }}>{item.key ?? "—"}</td>
                    </tr>
                ))}
            </tbody>
        </table>
    );
}

// ─── Settings field parser & cell ────────────────────────────────────────────
// The settings value may arrive as:
//   1. A plain string: "{Shell_SelectedThemeId={version=1, data=sap_horizon}, ...}"
//   2. A JSON array of comma-split fragments: ["{Shell_SelectedThemeId={version=1", " data=sap_horizon}", ...]
// We normalise to a single string first, then parse recursively.

function normaliseSapString(raw) {
    if (raw == null) return null;
    // If it's already a string
    if (typeof raw === "string") {
        const s = raw.trim();
        // Might be a JSON-encoded array stored as string
        if (s.startsWith("[")) {
            try {
                const arr = JSON.parse(s);
                if (Array.isArray(arr)) return arr.join(",");
            } catch (_) { }
        }
        return s;
    }
    // Already a real array
    if (Array.isArray(raw)) return raw.join(",");
    return String(raw);
}

function parseSapObject(raw) {
    const normalised = normaliseSapString(raw);
    if (!normalised) return null;
    const s = normalised.trim();
    if (!s.startsWith("{")) return null;
    const inner = s.slice(1, s.endsWith("}") ? s.length - 1 : s.length);
    const results = [];
    let depth = 0;
    let currentKey = "";
    let currentVal = "";
    let inVal = false;
    for (let i = 0; i < inner.length; i++) {
        const ch = inner[i];
        if (!inVal) {
            if (ch === "=") { inVal = true; currentVal = ""; depth = 0; }
            else { currentKey += ch; }
        } else {
            if (ch === "{" || ch === "[") depth++;
            else if (ch === "}" || ch === "]") depth--;
            if (ch === "," && depth === 0) {
                const k = currentKey.trim();
                const v = currentVal.trim();
                if (k) results.push({ key: k, value: parseSapObject(v) || v });
                currentKey = ""; currentVal = ""; inVal = false;
            } else {
                currentVal += ch;
            }
        }
    }
    const k = currentKey.trim();
    const v = currentVal.trim();
    if (inVal && k) results.push({ key: k, value: parseSapObject(v) || v });
    return results.length > 0 ? results : null;
}

// Also parse array-of-objects values like [{colId=objects, width=50, ...}, {colId=ag-Grid, ...}]
function parseSapArray(raw) {
    if (raw == null) return null;
    const s = String(raw).trim();
    if (!s.startsWith("[")) return null;
    const inner = s.slice(1, s.endsWith("]") ? s.length - 1 : s.length).trim();
    if (!inner) return [];
    // Split top-level objects separated by }, {
    const items = [];
    let depth = 0;
    let current = "";
    for (let i = 0; i < inner.length; i++) {
        const ch = inner[i];
        if (ch === "{" || ch === "[") depth++;
        else if (ch === "}" || ch === "]") depth--;
        if (ch === "," && depth === 0) {
            const part = current.trim();
            if (part) items.push(parseSapObject(part) || part);
            current = "";
        } else {
            current += ch;
        }
    }
    if (current.trim()) items.push(parseSapObject(current.trim()) || current.trim());
    return items.length > 0 ? items : null;
}

// Renders a parsed SAP value — if it's an array of pairs, show a nested table; otherwise plain text.
function SapValueRenderer({ value, color, theme, depth = 0 }) {
    // Try to further parse scalar strings that look like SAP arrays [{...},{...}]
    if (typeof value === "string") {
        const s = value.trim();
        if (s.startsWith("[")) {
            const arrItems = parseSapArray(s);
            if (arrItems && arrItems.length > 0) {
                return (
                    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                        {arrItems.map((obj, i) => (
                            <div key={i} style={{ border: `1px solid ${theme.border}`, borderRadius: 3 }}>
                                {Array.isArray(obj)
                                    ? <SapValueRenderer value={obj} color={color} theme={theme} depth={depth + 1} />
                                    : <span style={{ color, fontFamily: "monospace", fontSize: 11, padding: "2px 8px", display: "block" }}>{String(obj)}</span>
                                }
                            </div>
                        ))}
                    </div>
                );
            }
        }
    }

    if (Array.isArray(value)) {
        if (value.length > 0 && value[0] && typeof value[0] === "object" && "key" in value[0]) {
            return (
                <table style={{ borderCollapse: "collapse", fontSize: 11, width: "100%" }}>
                    <tbody>
                        {value.map((item, i) => (
                            <tr key={i} style={{ background: i % 2 === 0 ? theme.bg.tertiary : theme.bg.alt }}>
                                <td style={{ padding: "4px 10px", color: theme.text.muted, fontFamily: "monospace", fontSize: 11, border: `1px solid ${theme.border}`, verticalAlign: "top", whiteSpace: "nowrap" }}>
                                    {item.key}
                                </td>
                                <td style={{ padding: "4px 10px", border: `1px solid ${theme.border}`, verticalAlign: "top", color }}>
                                    <SapValueRenderer value={item.value} color={color} theme={theme} depth={depth + 1} />
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            );
        }
    }
    // Scalar — no wrapping, let the td expand
    const text = value == null || value === "" ? "—" : String(value);
    return <span style={{ color, fontFamily: "monospace", fontSize: 11, whiteSpace: "nowrap" }}>{text}</span>;
}

function SettingsCell({ value, color, theme }) {
    const normalised = normaliseSapString(value);
    const items = parseSapObject(normalised);
    if (!items) {
        return (
            <span style={{ color, fontFamily: "monospace", fontSize: 11, wordBreak: "break-all" }}>
                {value == null ? "—" : String(value)}
            </span>
        );
    }
    return (
        <div style={{ width: "100%", overflowX: "auto" }}>
            <table style={{ borderCollapse: "collapse", fontSize: 11 }}>
                <thead>
                    <tr style={{ background: theme.bg.primary }}>
                        {["Setting Key", "Value"].map(h => (
                            <th key={h} style={{ padding: "5px 12px", textAlign: "left", color: theme.text.muted, fontSize: 10, letterSpacing: 1, textTransform: "uppercase", border: `1px solid ${theme.border}`, whiteSpace: "nowrap" }}>{h}</th>
                        ))}
                    </tr>
                </thead>
                <tbody>
                    {items.map((item, i) => (
                        <tr key={i} style={{ background: i % 2 === 0 ? theme.bg.secondary : theme.bg.alt }}>
                            <td style={{ padding: "5px 12px", color: theme.text.muted, fontFamily: "monospace", fontSize: 11, border: `1px solid ${theme.border}`, verticalAlign: "top", whiteSpace: "wrap" }}>
                                {item.key}
                            </td>
                            <td style={{ padding: "5px 12px", border: `1px solid ${theme.border}`, verticalAlign: "top" }}>
                                <SapValueRenderer value={item.value} color={color} theme={theme} depth={1} />
                            </td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}

// ─── PersonCell ───────────────────────────────────────────────────────────────
function PersonCell({ rawId, token, settings, theme, color }) {
    const entry = usePersonEntry(rawId, token, settings);
    const inFlight = _pFlight.has(rawId) || (_pCache[rawId] === null && entry === null);
    const sep = <span style={{ color: theme.text.muted, margin: "0 5px" }}>|</span>;
    const nc = color || theme.text.tertiary;

    return (
        <span style={{ display: "inline-flex", alignItems: "center", flexWrap: "wrap", fontFamily: "monospace" }}>
            <span style={{ fontSize: 15, color: theme.text.muted, wordBreak: "break-all" }}>{rawId}</span>
            {inFlight && !entry && (
                <>{sep}<span style={{ fontSize: 15, color: theme.text.muted, fontStyle: "italic" }}>resolving…</span></>
            )}
            {entry?.name && (
                <>{sep}<span style={{ fontSize: 16, fontWeight: 700, color: nc }}>{entry.name}</span></>
            )}
            {entry?.code && (
                <>{sep}<span style={{ fontSize: 15, color: theme.text.muted }}>{entry.code}</span></>
            )}
        </span>
    );
}

// ─── Main component ───────────────────────────────────────────────────────────
export function DetailPanel({ row, token, settings }) {
    const { theme } = useTheme();
    // Unwrap timeline event objects ({ type, raw, index, title }) vs plain audit rows
    const auditRow = (row?.raw && row.raw.data != null) ? row.raw : row;
    const flat = flattenObj(auditRow);
    const priority = ["id", "uuid", "orgLevel", "responsibles", "message", "description"];
    const excluded = ["occurredOn", "userId", "data.objectName", "data.operation", "clientId", "eventType", "accountName", "accountId", "companyName", "traceId", "companyId", "clientVersion", "data.objectId", "data.schema", "data.database", "data.fields"];
    const ordered = {};
    priority.forEach((k) => { if (flat[k] !== undefined) ordered[k] = flat[k]; });
    Object.keys(flat).forEach((k) => { if (ordered[k] === undefined && !excluded.includes(k)) ordered[k] = flat[k]; });
    const fieldsArray = Array.isArray(auditRow.data?.fields) ? auditRow.data.fields : null;
    const fieldValField = fieldsArray?.find((f) => f.name === "fieldValues");
    const fieldLastChangedField = fieldsArray?.find((f) => f.name === "fieldLastChanged");
    const oldFV = fieldValField ? parseValue(fieldValField.oldValue) : null;
    const newFV = fieldValField ? parseValue(fieldValField.value) : null;
    const oldFLC = fieldLastChangedField ? parseValue(fieldLastChangedField.oldValue) : null;
    const newFLC = fieldLastChangedField ? parseValue(fieldLastChangedField.value) : null;

    const oldUDFV = oldFV?.udfValues;
    const newUDFV = newFV?.udfValues;

    const objectIdData = auditRow.data?.objectId;
    const objectIdIsString = objectIdData != null && typeof objectIdData !== "object";
    const objectIdArray = objectIdIsString ? null : (Array.isArray(objectIdData) ? objectIdData : (objectIdData && typeof objectIdData === "object" ? [objectIdData] : null));
    const objectIdColumns = objectIdArray && objectIdArray.length > 0
        ? Array.from(new Set(objectIdArray.flatMap(obj => Object.keys(obj || {}))))
        : [];

    const renderTableFromObject = (obj, title, oldVal, newVal) => {
        if (!obj || typeof obj !== "object") return null;
        const isArray = Array.isArray(obj);
        const dataArray = isArray ? obj : [obj];
        if (dataArray.length === 0) return null;
        const columns = Array.from(new Set(dataArray.flatMap(item => typeof item === "object" ? Object.keys(item || {}) : [])));
        if (columns.length === 0) return null;
        return (
            <div style={{ marginTop: 16 }}>
                <div style={{ fontSize: 14, color: theme.text.muted, fontWeight: 700, textTransform: "uppercase", letterSpacing: 1, marginBottom: 8 }}>{title}</div>
                <div style={{ overflowX: "auto" }}>
                    <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 11 }}>
                        <thead>
                            <tr style={{ background: theme.bg.secondary }}>
                                {columns.map((col) => (
                                    <th key={col} style={{ padding: "6px 10px", textAlign: "left", color: theme.text.muted, fontSize: 17, letterSpacing: 1, textTransform: "uppercase", border: `1px solid ${theme.border}`, whiteSpace: "nowrap" }}>{col}</th>
                                ))}
                            </tr>
                        </thead>
                        <tbody>
                            {dataArray.map((item, i) => (
                                <tr key={i} style={{ borderBottom: `1px solid ${theme.border}`, background: i % 2 === 0 ? theme.bg.tertiary : theme.bg.alt }}>
                                    {columns.map((col) => (
                                        <td key={col} style={{ padding: "6px 10px", color: theme.text.tertiary, fontFamily: "monospace", fontSize: 14, border: `1px solid ${theme.border}`, wordBreak: "break-all" }}>
                                            {item == null ? "—" : item[col] == null ? "—" : typeof item[col] === "object" ? JSON.stringify(item[col]) : String(item[col])}
                                        </td>
                                    ))}
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </div>
        );
    };

    return (
        <tr>
            <td colSpan={999} style={{ padding: 0, background: theme.bg.primary, borderBottom: `1px solid ${theme.border}` }}>
                <div style={{ padding: "20px 28px", display: "flex", flexDirection: "column", gap: 20 }}>
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(200px, 1fr))", gap: 12 }}>
                        {Object.entries(ordered).filter(([k]) => k !== "data.fields").slice(0, 30).map(([k, v]) => (
                            <div key={k} style={{ background: theme.bg.secondary, border: `1px solid ${theme.border}`, borderRadius: 8, padding: "10px 14px" }}>
                                <div style={{ fontSize: 14, color: theme.text.muted, fontFamily: "monospace", marginBottom: 4, textTransform: "uppercase", letterSpacing: 1 }}>{k.replace(/^data\./, "")}</div>
                                <div style={{ fontSize: 16, color: theme.text.secondary, fontFamily: "monospace", wordBreak: "break-all" }}>
                                    {k === "responsibles"
                                        ? <ResponsiblesCell rawValue={v == null ? null : String(v)} token={token} theme={theme} />
                                        : v === null || v === undefined ? "—" : typeof v === "object" ? JSON.stringify(v) : String(v)
                                    }
                                </div>
                            </div>
                        ))}
                    </div>

                    {fieldsArray && fieldsArray.length > 0 && (
                        <div>
                            <div style={{ fontSize: 15, color: theme.text.muted, fontWeight: 700, textTransform: "uppercase", letterSpacing: 2, marginBottom: 10 }}>🔄 Field Changes</div>
                            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
                                <thead>
                                    <tr style={{ background: theme.bg.secondary }}>
                                        {["Field", "Old Value", "New Value"].map((h) => (
                                            <th key={h} style={{ padding: "8px 12px", textAlign: "left", color: theme.text.muted, fontSize: 14, letterSpacing: 1, textTransform: "uppercase", border: `1px solid ${theme.border}` }}>{h}</th>
                                        ))}
                                    </tr>
                                </thead>
                                <tbody>
                                    {fieldsArray.filter(f => !["fieldValues", "fieldLastChanged"].includes(f.name)).map((f, i) => {
                                        const isPersonField = PERSON_FIELDS.has(f.name);
                                        const oldPersonId = isPersonField ? toPersonId(f.oldValue) : null;
                                        const newPersonId = isPersonField ? toPersonId(f.value) : null;
                                        return (
                                            <tr key={i} style={{ borderBottom: `1px solid ${theme.border}` }}>
                                                <td style={{ padding: "8px 12px", color: theme.text.tertiary, fontFamily: "monospace", border: `1px solid ${theme.border}` }}>{f.name}</td>
                                                <td style={{ padding: "8px 12px", color: theme.text.warn, fontFamily: "monospace", fontSize: 15, border: `1px solid ${theme.border}`, wordBreak: "break-all" }}>
                                                    {f.name === "responsibles"
                                                        ? <ResponsiblesCell rawValue={f.oldValue == null ? null : String(f.oldValue)} token={token} theme={theme} />
                                                        : isPersonField && oldPersonId && token
                                                            ? <PersonCell rawId={oldPersonId} token={token} settings={settings} theme={theme} color={theme.text.warn} />
                                                            : f.name === "udfValues"
                                                                ? <UdfValuesCell value={f.oldValue} color={theme.text.warn} theme={theme} />
                                                                : f.name === "settings"
                                                                    ? <SettingsCell value={f.oldValue} color={theme.text.warn} theme={theme} />
                                                                    : f.oldValue == null ? "—" : String(f.oldValue)
                                                    }
                                                </td>
                                                <td style={{ padding: "8px 12px", color: theme.text.success, fontFamily: "monospace", fontSize: 15, border: `1px solid ${theme.border}`, wordBreak: "break-all" }}>
                                                    {f.name === "responsibles"
                                                        ? <ResponsiblesCell rawValue={f.value == null ? null : String(f.value)} token={token} theme={theme} />
                                                        : isPersonField && newPersonId && token
                                                            ? <PersonCell rawId={newPersonId} token={token} settings={settings} theme={theme} color={theme.text.success} />
                                                            : f.name === "udfValues"
                                                                ? <UdfValuesCell value={f.value} color={theme.text.success} theme={theme} />
                                                                : f.name === "settings"
                                                                    ? <SettingsCell value={f.value} color={theme.text.success} theme={theme} />
                                                                    : f.value == null ? "—" : String(f.value)
                                                    }
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    )}

                    {(objectIdIsString || (objectIdArray && objectIdArray.length > 0 && objectIdColumns.length > 0)) && (
                        <div>
                            <div style={{ fontSize: 15, color: theme.text.muted, fontWeight: 700, textTransform: "uppercase", letterSpacing: 2, marginBottom: 10 }}>📋 Object ID</div>
                            {objectIdIsString ? (
                                <div style={{ display: "inline-flex", alignItems: "center", background: theme.bg.secondary, border: `1px solid ${theme.border}`, borderRadius: 8, padding: "10px 18px", gap: 10 }}>
                                    <span style={{ fontSize: 12, color: theme.text.muted, fontFamily: "monospace", textTransform: "uppercase", letterSpacing: 1 }}>ID</span>
                                    <span style={{ fontFamily: "monospace", fontSize: 16, color: theme.text.accent, fontWeight: 700, wordBreak: "break-all" }}>{String(objectIdData)}</span>
                                </div>
                            ) : (
                                <div style={{ overflowX: "auto" }}>
                                    <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
                                        <thead>
                                            <tr style={{ background: theme.bg.secondary }}>
                                                {objectIdColumns.map((col) => (
                                                    <th key={col} style={{ padding: "8px 12px", textAlign: "left", color: theme.text.muted, fontSize: 14, letterSpacing: 1, textTransform: "uppercase", border: `1px solid ${theme.border}`, whiteSpace: "nowrap" }}>{col}</th>
                                                ))}
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {objectIdArray.map((obj, i) => (
                                                <tr key={i} style={{ borderBottom: `1px solid ${theme.border}`, background: i % 2 === 0 ? theme.bg.tertiary : theme.bg.alt }}>
                                                    {objectIdColumns.map((col) => (
                                                        <td key={col} style={{ padding: "8px 12px", color: theme.text.tertiary, fontFamily: "monospace", fontSize: 15, border: `1px solid ${theme.border}`, wordBreak: "break-all" }}>
                                                            {obj[col] == null ? "—" : typeof obj[col] === "object" ? JSON.stringify(obj[col]) : String(obj[col])}
                                                        </td>
                                                    ))}
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            )}
                        </div>
                    )}

                    {(oldFV || newFV) && (
                        <div style={{ background: theme.bg.secondary, border: `1px solid ${theme.border}`, borderRadius: 8, padding: 14 }}>
                            <div style={{ fontSize: 15, color: theme.text.muted, fontWeight: 700, textTransform: "uppercase", letterSpacing: 2, marginBottom: 12 }}>📝 Field Values</div>
                            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
                                {[
                                    { title: "OLD Values", data: oldFV, color: theme.text.warn },
                                    { title: "NEW Values", data: newFV, color: theme.text.success }
                                ].map((section) => (
                                    <div key={section.title} style={{ border: `1px solid ${theme.border}`, borderRadius: 6, padding: 12, background: theme.bg.alt, overflowX: "auto" }}>
                                        <div style={{ fontSize: 17, color: section.color, fontWeight: 700, marginBottom: 8, textTransform: "uppercase", letterSpacing: 1 }}>{section.title}</div>
                                        {section.data && typeof section.data === "object" ? (
                                            Array.isArray(section.data) ? (
                                                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 10 }}>
                                                    <tbody>
                                                        {section.data.map((item, i) => (
                                                            <tr key={i} style={{ borderBottom: i < section.data.length - 1 ? `1px solid ${theme.border}` : "none" }}>
                                                                <td style={{ padding: "4px 6px", color: theme.text.tertiary, fontFamily: "monospace" }}>{typeof item === "object" ? JSON.stringify(item) : String(item)}</td>
                                                            </tr>
                                                        ))}
                                                    </tbody>
                                                </table>
                                            ) : (
                                                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 10 }}>
                                                    <tbody>
                                                        {Object.entries(section.data).filter(([k]) => k !== "udfValues").map(([k, v], i) => (
                                                            <tr key={k} style={{ borderBottom: `1px solid ${theme.border}` }}>
                                                                <td style={{ padding: "4px 6px", color: theme.text.muted, fontFamily: "monospace", fontWeight: 600 }}>{k}</td>
                                                                <td style={{ padding: "4px 6px", color: theme.text.tertiary, fontFamily: "monospace", textAlign: "right" }}>{typeof v === "object" ? JSON.stringify(v) : String(v)}</td>
                                                            </tr>
                                                        ))}
                                                    </tbody>
                                                </table>
                                            )
                                        ) : (
                                            <div style={{ color: theme.text.muted, fontFamily: "monospace", fontSize: 10 }}>—</div>
                                        )}
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}

                    {(oldUDFV || newUDFV) && (
                        <div style={{ background: theme.bg.secondary, border: `1px solid ${theme.border}`, borderRadius: 8, padding: 14 }}>
                            <div style={{ fontSize: 15, color: theme.text.muted, fontWeight: 700, textTransform: "uppercase", letterSpacing: 2, marginBottom: 12 }}>🏷️ UDF Values</div>
                            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
                                {[
                                    { title: "OLD UDF", data: oldUDFV, color: theme.text.warn },
                                    { title: "NEW UDF", data: newUDFV, color: theme.text.success }
                                ].map((section) => (
                                    <div key={section.title} style={{ border: `1px solid ${theme.border}`, borderRadius: 6, padding: 12, background: theme.bg.alt, overflowX: "auto" }}>
                                        <div style={{ fontSize: 17, color: section.color, fontWeight: 700, marginBottom: 8, textTransform: "uppercase", letterSpacing: 1 }}>{section.title}</div>
                                        {Array.isArray(section.data) && section.data.length > 0 ? (
                                            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14, minWidth: "300px" }}>
                                                <thead>
                                                    <tr style={{ background: theme.bg.hover }}>
                                                        <th style={{ padding: "4px 6px", textAlign: "left", color: theme.text.muted, fontSize: 16, fontWeight: 600, border: `1px solid ${theme.border}`, textTransform: "uppercase" }}>Meta</th>
                                                        <th style={{ padding: "4px 6px", textAlign: "left", color: theme.text.muted, fontSize: 16, fontWeight: 600, border: `1px solid ${theme.border}`, textTransform: "uppercase" }}>Value</th>
                                                        <th style={{ padding: "4px 6px", textAlign: "left", color: theme.text.muted, fontSize: 16, fontWeight: 600, border: `1px solid ${theme.border}`, textTransform: "uppercase" }}>Key</th>
                                                    </tr>
                                                </thead>
                                                <tbody>
                                                    {section.data.map((item, i) => (
                                                        <tr key={i} style={{ borderBottom: `1px solid ${theme.border}` }}>
                                                            <td style={{ padding: "4px 6px", color: theme.text.tertiary, fontFamily: "monospace", fontSize: 17, border: `1px solid ${theme.border}`, wordBreak: "break-all" }}>{item.meta || "—"}</td>
                                                            <td style={{ padding: "4px 6px", color: theme.text.tertiary, fontFamily: "monospace", fontSize: 17, border: `1px solid ${theme.border}`, wordBreak: "break-all" }}>{item.value || "—"}</td>
                                                            <td style={{ padding: "4px 6px", color: theme.text.tertiary, fontFamily: "monospace", fontSize: 17, border: `1px solid ${theme.border}`, wordBreak: "break-all" }}>{item.key || "—"}</td>
                                                        </tr>
                                                    ))}
                                                </tbody>
                                            </table>
                                        ) : (
                                            <div style={{ color: theme.text.muted, fontFamily: "monospace", fontSize: 10 }}>—</div>
                                        )}
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}

                    {(oldFLC || newFLC) && (
                        <div style={{ background: theme.bg.secondary, border: `1px solid ${theme.border}`, borderRadius: 8, padding: 14 }}>
                            <div style={{ fontSize: 15, color: theme.text.muted, fontWeight: 700, textTransform: "uppercase", letterSpacing: 2, marginBottom: 12 }}>⏱️ Field Last Changed</div>
                            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
                                {[
                                    { title: "OLD Changes", data: oldFLC, color: theme.text.warn },
                                    { title: "NEW Changes", data: newFLC, color: theme.text.success }
                                ].map((section) => (
                                    <div key={section.title} style={{ border: `1px solid ${theme.border}`, borderRadius: 6, padding: 12, background: theme.bg.alt }}>
                                        <div style={{ fontSize: 17, color: section.color, fontWeight: 700, marginBottom: 8, textTransform: "uppercase", letterSpacing: 1 }}>{section.title}</div>
                                        {section.data && typeof section.data === "object" ? (
                                            Array.isArray(section.data) ? (
                                                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 10 }}>
                                                    <tbody>
                                                        {section.data.map((item, i) => (
                                                            <tr key={i} style={{ borderBottom: i < section.data.length - 1 ? `1px solid ${theme.border}` : "none" }}>
                                                                <td style={{ padding: "4px 6px", color: theme.text.tertiary, fontFamily: "monospace" }}>{typeof item === "object" ? JSON.stringify(item) : String(item)}</td>
                                                            </tr>
                                                        ))}
                                                    </tbody>
                                                </table>
                                            ) : (
                                                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 10 }}>
                                                    <tbody>
                                                        {Object.entries(section.data).map(([k, v], i) => (
                                                            <tr key={k} style={{ borderBottom: `1px solid ${theme.border}` }}>
                                                                <td style={{ padding: "4px 6px", color: theme.text.muted, fontFamily: "monospace", fontWeight: 600 }}>{k}</td>
                                                                <td style={{ padding: "4px 6px", color: theme.text.tertiary, fontFamily: "monospace", textAlign: "right" }}>{typeof v === "object" ? JSON.stringify(v) : String(v)}</td>
                                                            </tr>
                                                        ))}
                                                    </tbody>
                                                </table>
                                            )
                                        ) : (
                                            <div style={{ color: theme.text.muted, fontFamily: "monospace", fontSize: 10 }}>—</div>
                                        )}
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}

                    <details>
                        <summary style={{ cursor: "pointer", fontSize: 15, color: theme.text.muted, userSelect: "none" }}>📋 Raw JSON</summary>
                        <pre style={{ marginTop: 10, background: theme.bg.primary, border: `1px solid ${theme.border}`, borderRadius: 8, padding: 16, fontSize: 15, color: theme.text.tertiary, overflow: "auto", maxHeight: 300 }}>
                            {JSON.stringify(auditRow, null, 2)}
                        </pre>
                    </details>
                </div>
            </td>
        </tr>
    );
}

export function DetailsDrawer({ item, onClose, token, settings }) {
    const { theme } = useTheme();
    if (!item) return null;
    return (
        <>
            {/* backdrop */}
            <div
                onClick={onClose}
                style={{
                    position: "fixed", inset: 0, background: "rgba(0,0,0,0.55)",
                    zIndex: 200, backdropFilter: "blur(2px)",
                }}
            />
            {/* panel */}
            <div style={{
                position: "fixed", top: 0, right: 0, bottom: 0,
                width: "min(680px, 95vw)",
                background: theme?.bg?.secondary ?? "#111620",
                borderLeft: `2px solid ${theme?.border ?? "#2a3550"}`,
                zIndex: 201, overflowY: "auto",
                boxShadow: "-8px 0 40px rgba(0,0,0,0.5)",
                display: "flex", flexDirection: "column",
            }}>
                {/* header */}
                <div style={{
                    display: "flex", alignItems: "center", justifyContent: "space-between",
                    padding: "16px 20px",
                    borderBottom: `1px solid ${theme?.border ?? "#2a3550"}`,
                    position: "sticky", top: 0,
                    background: theme?.bg?.secondary ?? "#111620",
                    zIndex: 1,
                }}>
                    <span style={{ fontFamily: "var(--mono)", fontSize: 17, color: theme?.text?.accent ?? "#00d4ff", fontWeight: 800, letterSpacing: 1, textTransform: "uppercase" }}>
                        Detail View
                    </span>
                    <button
                        onClick={onClose}
                        style={{
                            background: "transparent", border: "none", cursor: "pointer",
                            color: theme?.text?.muted ?? "#6b7a99", fontSize: 22, lineHeight: 1,
                            padding: "2px 6px", borderRadius: 4,
                        }}
                    >×</button>
                </div>
                {/* body — reuse DetailPanel rendered as a single-row table */}
                <div style={{ padding: "0 0 40px 0" }}>
                    <table style={{ width: "100%", borderCollapse: "collapse" }}>
                        <tbody>
                            <DetailPanel row={item} token={token} settings={settings} />
                        </tbody>
                    </table>
                </div>
            </div>
        </>
    );
}