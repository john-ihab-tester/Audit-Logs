export function getSev(level, theme) {
    if (!level) return null;
    const l = String(level).toLowerCase();
    const sevMap = theme.badge || {};
    for (const [k, v] of Object.entries(sevMap)) if (l.includes(k)) return v;
    return theme.badge.default || { bg: theme.bg.alt, color: theme.text.muted, dot: theme.text.muted, label: level };
}

export function Badge({ level, theme }) {
    const s = getSev(level, theme);
    if (!s) return <span style={{ color: theme.text.muted }}>—</span>;
    return (
        <span style={{ display: "inline-flex", alignItems: "center", gap: 5, padding: "2px 9px", borderRadius: 20, background: s.bg, color: s.color, fontSize: 11, fontWeight: 700, letterSpacing: 1, fontFamily: "monospace" }}>
            <span style={{ width: 6, height: 6, borderRadius: "50%", background: s.dot, flexShrink: 0 }} />
            {s.label}
        </span>
    );
}
