import { flattenObj, fmtDate } from "../utils/helpers.js";
import { Badge } from "./Badge.jsx";

export function CellVal({ row, col, theme }) {
    const flat = flattenObj(row);
    const v = flat[col];
    if (v === null || v === undefined) return <span style={{ color: theme.text.muted, fontFamily: "monospace" }}>—</span>;
    if (typeof v === "object") return <span style={{ color: theme.text.muted, fontFamily: "monospace", fontSize: 11 }}>{"{…}"}</span>;
    const s = String(v);
    if (col === "severity" || col === "level" || col === "logLevel") return <Badge level={s} theme={theme} />;
    const isDate = col.toLowerCase().match(/time|date|at$|on$|createdat|updatedat/);
    if (isDate) {
        try {
            const d = new Date(s);
            if (!isNaN(d))
                return <span style={{ fontFamily: "monospace", fontSize: 11, color: theme.text.tertiary }}>{fmtDate(s)}</span>;
        } catch { }
    }
    if (s.length > 40) return <span title={s} style={{ fontFamily: "monospace", fontSize: 11, cursor: "help" }}>{s.slice(0, 38)}…</span>;
    return <span style={{ fontFamily: "monospace", fontSize: 12 }}>{s}</span>;
}
