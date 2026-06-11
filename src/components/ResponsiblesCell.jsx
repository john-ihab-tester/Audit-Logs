import { useState, useEffect, useRef } from "react";
import { loadSettings } from "../utils/helpers.js";

const personCache = {};

async function fetchPerson(token, id, { accountId, companyId, clientId } = {}) {
    if (!id) return null;
    if (personCache[id]) return personCache[id];
    try {
        const res = await fetch("/proxy-sc", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                token,
                url: `https://eu.fsm.cloud.sap/api/data/v4/UnifiedPerson?dtos=UnifiedPerson.13&query=id="${id}"`,
                accountId, companyId, clientId,
            }),
        });
        if (!res.ok) return null;
        const json = await res.json();
        const p = json.data?.[0]?.unifiedPerson;
        if (!p) return null;
        const info = { firstName: p.firstName ?? "", lastName: p.lastName ?? "", code: p.code ?? "" };
        personCache[id] = info;
        return info;
    } catch (e) {
        console.error(`Failed to fetch person ${id}:`, e);
        return null;
    }
}

function parseResponsibles(rawValue) {
    if (!rawValue) return [];
    const str = String(rawValue).trim();

    try {
        // Try JSON parsing first
        const parsed = JSON.parse(str);
        if (Array.isArray(parsed)) {
            return parsed.map(item => {
                if (typeof item === "object" && item !== null) {
                    return (item.objectId || item.id || "").trim();
                }
                if (typeof item === "string") {
                    return item.trim();
                }
                return "";
            }).filter(Boolean);
        }
        return [];
    } catch {
        // Fallback: extract UUIDs using regex pattern (32 hex chars)
        const match = str.match(/[A-F0-9]{32}/gi);
        return match ? match.map(id => id.toUpperCase()) : [];
    }
}

export function ResponsiblesCell({ rawValue, token, theme }) {
    const [resolved, setResolved] = useState({});
    const fetchedIds = useRef(new Set());

    useEffect(() => {
        if (!rawValue || !token) return;
        const settings = loadSettings();
        const ids = parseResponsibles(rawValue);

        ids.forEach((objectId) => {
            if (!objectId || fetchedIds.current.has(objectId)) return;
            fetchedIds.current.add(objectId);

            fetchPerson(token, objectId, settings).then(info => {
                setResolved(prev => ({ ...prev, [objectId]: info }));
            });
        });
    }, [rawValue, token]);

    if (!rawValue) return <span style={{ color: theme?.text.muted ?? "#444", fontFamily: "monospace" }}>—</span>;
    const ids = parseResponsibles(rawValue);
    if (!ids || ids.length === 0)
        return <span style={{ color: theme?.text.muted ?? "#444", fontFamily: "monospace" }}>—</span>;

    return (
        <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
            {ids.map((objectId, i) => {
                const p = resolved[objectId];
                return (
                    <div key={i} style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                            <span style={{ width: 6, height: 6, borderRadius: "50%", background: p ? (theme?.text.success ?? "#00d98b") : (theme?.text.muted ?? "#556088"), flexShrink: 0, display: "inline-block" }} />
                            <span style={{ fontFamily: "monospace", fontSize: 10, color: theme?.text.muted ?? "#556088" }}>
                                {objectId}
                            </span>
                        </div>
                        {p && (p.firstName || p.lastName || p.code) && (
                            <div style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 11, color: theme?.text.secondary ?? "#c8d8ff", marginLeft: 12, fontFamily: "monospace" }}>
                                <span style={{ color: theme?.text.tertiary ?? "#7aa2ff", fontWeight: 600 }}>
                                    Code: {p.code || "—"}
                                </span>
                                {(p.firstName || p.lastName) && (
                                    <span>
                                        {p.firstName} {p.lastName}
                                    </span>
                                )}
                            </div>
                        )}
                    </div>
                );
            })}
        </div>
    );
}
