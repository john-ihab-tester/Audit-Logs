import { useState, useEffect } from "react";
import { SEARCH_TYPES } from "../utils/constants.js";
import { FInput } from "./FInput.jsx";

export function ExternalIdSearchPanel({ token, onResolved, loading, theme, clearTrigger }) {
    const [selectedType, setSelectedType] = useState("ticket");
    const [fieldValues, setFieldValues] = useState({});
    const [resolving, setResolving] = useState(false);
    const [resolveError, setResolveError] = useState(null);
    const [resolvedMeta, setResolvedMeta] = useState(null);

    // Reset component when clearTrigger changes
    useEffect(() => {
        setSelectedType("ticket");
        setFieldValues({});
        setResolving(false);
        setResolveError(null);
        setResolvedMeta(null);
    }, [clearTrigger]);

    const typeDef = SEARCH_TYPES.find((t) => t.key === selectedType);

    const handleFieldChange = (key, val) => {
        if (selectedType === "ticket" && val) {
            setFieldValues({ [key]: val });
        } else {
            setFieldValues((prev) => ({ ...prev, [key]: val }));
        }
        setResolveError(null);
        setResolvedMeta(null);
    };

    const handleTypeChange = (key) => {
        setSelectedType(key);
        setFieldValues({});
        setResolveError(null);
        setResolvedMeta(null);
    };

    const handleSearch = async () => {
        if (!token) { setResolveError("No token set. Go to Settings first."); return; }
        setResolveError(null);
        setResolvedMeta(null);

        if (typeDef.resolveObjectId) {
            setResolving(true);
            try {
                const result = await typeDef.resolveObjectId(token, fieldValues);
                setResolvedMeta({ ...result.meta, _materials: result._activityMaterials ?? null });
                const fullObjectId = result.objectType
                    ? `${result.objectType}:${result.objectId}`
                    : result.objectId;
                if (result._directData) {
                    onResolved(fullObjectId, result.meta, selectedType, true, result._directData);
                } else {
                    onResolved(fullObjectId, result.meta, selectedType, typeDef.skipDates ?? false);
                }
            } catch (e) {
                setResolveError(e.message);
            } finally {
                setResolving(false);
            }
        } else {
            const firstVal = Object.values(fieldValues).find((v) => v?.trim());
            if (!firstVal) { setResolveError("Please fill in at least one field."); return; }
            onResolved(firstVal.trim(), fieldValues, selectedType, typeDef.skipDates ?? false);
        }
    };

    const isActive = resolving || loading;

    return (
        <div>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 16 }}>
                {SEARCH_TYPES.map((t) => (
                    <button
                        key={t.key}
                        onClick={() => handleTypeChange(t.key)}
                        style={{
                            background: selectedType === t.key ? theme.bg.secondary : theme.bg.primary,
                            border: `1px solid ${selectedType === t.key ? theme.text.tertiary : theme.border}`,
                            borderRadius: 8,
                            padding: "6px 14px",
                            color: selectedType === t.key ? theme.text.tertiary : theme.text.muted,
                            fontSize: 11,
                            fontWeight: selectedType === t.key ? 700 : 400,
                            cursor: "pointer",
                            fontFamily: "monospace",
                            display: "flex",
                            alignItems: "center",
                            gap: 5,
                            transition: "all .15s",
                        }}
                    >
                        <span>{t.icon}</span> {t.label}
                    </button>
                ))}
            </div>

            <div style={{ display: "flex", flexWrap: "wrap", gap: 12, alignItems: "flex-end" }}>
                {typeDef.fields.map((f) => (
                    <FInput
                        key={f.key}
                        label={f.label}
                        value={fieldValues[f.key] || ""}
                        onChange={(v) => handleFieldChange(f.key, v)}
                        placeholder={f.placeholder}
                        style={{ flex: "1 1 180px" }}
                        theme={theme}
                    />
                ))}

                <div style={{ display: "flex", gap: 8, alignItems: "flex-end", paddingBottom: 1 }}>
                    <button
                        onClick={handleSearch}
                        disabled={isActive || !token}
                        style={{
                            border: `1px solid ${theme.text.tertiary}`,
                            background: theme.bg.secondary,
                            color: theme.text.tertiary,
                            borderRadius: 8, padding: "8px 20px", cursor: isActive || !token ? "default" : "pointer",
                            fontSize: 12, fontWeight: 600, fontFamily: "monospace",
                            opacity: isActive || !token ? 0.6 : 1,
                            display: "flex", alignItems: "center", gap: 6,
                        }}
                    >
                        {resolving
                            ? <><span style={{ width: 11, height: 11, border: `2px solid ${theme.text.tertiary}44`, borderTop: `2px solid ${theme.text.tertiary}`, borderRadius: "50%", display: "inline-block", animation: "spin 0.7s linear infinite" }} /> Resolving…</>
                            : loading
                                ? <><span style={{ width: 11, height: 11, border: `2px solid ${theme.text.tertiary}44`, borderTop: `2px solid ${theme.text.tertiary}`, borderRadius: "50%", display: "inline-block", animation: "spin 0.7s linear infinite" }} /> Searching…</>
                                : "🔎 Search"}
                    </button>
                </div>
            </div>

            {resolveError && (
                <div style={{ marginTop: 12, background: `${theme.text.error}11`, border: `1px solid ${theme.text.error}44`, borderRadius: 8, padding: "10px 14px", color: theme.text.error, fontSize: 12 }}>
                    ⚠ {resolveError}
                </div>
            )}

            {resolvedMeta && (() => {
                const { _materials, ...displayMeta } = resolvedMeta;
                const materials = _materials ?? null;
                return (
                    <div style={{ marginTop: 12, display: "flex", flexDirection: "column", gap: 10 }}>
                        {/* Core resolved fields */}
                        <div style={{ background: `${theme.text.success}11`, border: `1px solid ${theme.text.success}44`, borderRadius: 8, padding: "12px 16px", display: "flex", gap: 20, flexWrap: "wrap" }}>
                            <div style={{ fontSize: 10, color: theme.text.success, fontWeight: 700, textTransform: "uppercase", letterSpacing: 1, alignSelf: "center" }}>✓ Resolved</div>
                            {Object.entries(displayMeta).map(([k, v]) => (
                                <div key={k} style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                                    <div style={{ fontSize: 9, color: theme.text.muted, textTransform: "uppercase", letterSpacing: 1, fontFamily: "monospace" }}>{k}</div>
                                    <div style={{ fontSize: 11, color: theme.text.secondary, fontFamily: "monospace" }}>{v}</div>
                                </div>
                            ))}
                        </div>

                        {/* Material data linked to this activity */}
                        {materials !== null && (
                            <div style={{ background: `${theme.text.tertiary}08`, border: `1px solid ${theme.text.tertiary}33`, borderRadius: 8, padding: "12px 16px" }}>
                                <div style={{ fontSize: 10, color: theme.text.tertiary, fontWeight: 700, textTransform: "uppercase", letterSpacing: 1, marginBottom: 10, fontFamily: "monospace" }}>
                                    📦 Materials linked to Activity ({materials.length})
                                </div>
                                {materials.length === 0 ? (
                                    <div style={{ fontSize: 11, color: theme.text.muted, fontFamily: "monospace" }}>No materials found for this activity.</div>
                                ) : (
                                    <div style={{ overflowX: "auto" }}>
                                        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 11, fontFamily: "monospace" }}>
                                            <thead>
                                                <tr>
                                                    {["#", "Material ID", "Item Name", "Quantity", "Unit", "Price", "Currency", "Status"].map(h => (
                                                        <th key={h} style={{ textAlign: "left", padding: "5px 10px", color: theme.text.muted, fontSize: 9, textTransform: "uppercase", letterSpacing: 1, borderBottom: `1px solid ${theme.border}`, whiteSpace: "nowrap" }}>{h}</th>
                                                    ))}
                                                </tr>
                                            </thead>
                                            <tbody>
                                                {materials.map((entry, idx) => {
                                                    const m = entry.material ?? entry;
                                                    return (
                                                        <tr key={m.id ?? idx} style={{ borderBottom: `1px solid ${theme.border}44` }}>
                                                            <td style={{ padding: "5px 10px", color: theme.text.muted }}>{idx + 1}</td>
                                                            <td style={{ padding: "5px 10px", color: theme.text.secondary }}>{m.id ?? "—"}</td>
                                                            <td style={{ padding: "5px 10px", color: theme.text.secondary }}>{m._resolvedItem?.name ?? m.item?.name ?? m.item ?? "—"}</td>
                                                            <td style={{ padding: "5px 10px", color: theme.text.secondary }}>{m.quantity != null ? m.quantity : "—"}</td>
                                                            <td style={{ padding: "5px 10px", color: theme.text.secondary }}>{m.unitOfMeasure ?? "—"}</td>
                                                            <td style={{ padding: "5px 10px", color: theme.text.secondary }}>{m.unitPrice?.amount != null ? m.unitPrice.amount : "—"}</td>
                                                            <td style={{ padding: "5px 10px", color: theme.text.secondary }}>{m.unitPrice?.currency ?? "—"}</td>
                                                            <td style={{ padding: "5px 10px", color: theme.text.secondary }}>{m.syncStatus ?? "—"}</td>
                                                        </tr>
                                                    );
                                                })}
                                            </tbody>
                                        </table>
                                    </div>
                                )}
                            </div>
                        )}
                    </div>
                );
            })()}

            {!typeDef.resolveObjectId && (
                <div style={{ marginTop: 10, fontSize: 10, color: theme.text.muted, fontFamily: "monospace" }}>
                    ℹ This type uses the provided ID/code directly as the audit log objectId.
                    {typeDef.skipDates && <span style={{ color: theme.text.warn, marginLeft: 8 }}>⚡ No date filter — returns all history.</span>}
                </div>
            )}
        </div>
    );
}