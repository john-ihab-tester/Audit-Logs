import { useMemo } from "react";

export function StatsBar({ data, filtered, totalElements, theme }) {
    const ops = useMemo(() => {
        const c = {};
        data.forEach((r) => { const op = r.data?.operation || r.operation || "unknown"; c[op] = (c[op] || 0) + 1; });
        return Object.entries(c).sort((a, b) => b[1] - a[1]).slice(0, 5);
    }, [data]);

    return (
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 18 }}>
            {[
                { label: "This page", val: data.length, color: theme.text.tertiary },
                { label: "Total in API", val: totalElements, color: theme.text.warn },
                { label: "Filtered", val: filtered.length, color: theme.text.success },
            ].map((s) => (
                <div key={s.label} style={{ background: theme.bg.secondary, border: `1px solid ${theme.border}`, borderRadius: 10, padding: "10px 18px", display: "flex", flexDirection: "column", gap: 2 }}>
                    <div style={{ fontSize: 22, fontWeight: 800, color: s.color, fontFamily: "monospace" }}>{s.val.toLocaleString()}</div>
                    <div style={{ fontSize: 10, color: theme.text.muted, textTransform: "uppercase", letterSpacing: 1 }}>{s.label}</div>
                </div>
            ))}
            <div style={{ flex: 1, background: theme.bg.secondary, border: `1px solid ${theme.border}`, borderRadius: 10, padding: "10px 18px", minWidth: 200 }}>
                <div style={{ fontSize: 10, color: theme.text.muted, textTransform: "uppercase", letterSpacing: 1, marginBottom: 8 }}>Operations</div>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                    {ops.map(([op, cnt]) => (
                        <span key={op} style={{ background: theme.bg.alt, border: `1px solid ${theme.border}`, borderRadius: 20, padding: "2px 10px", fontSize: 11, color: theme.text.tertiary, fontFamily: "monospace" }}>
                            {op} <span style={{ color: theme.text.muted }}>×{cnt}</span>
                        </span>
                    ))}
                </div>
            </div>
        </div>
    );
}
