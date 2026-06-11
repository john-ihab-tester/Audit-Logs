export function FInput({ label, value, onChange, placeholder, type = "text", style = {}, theme }) {
    return (
        <div style={{ display: "flex", flexDirection: "column", gap: 4, flex: "1 1 160px", minWidth: 140, ...style }}>
            <label style={{ fontSize: 10, color: theme.text.muted, textTransform: "uppercase", letterSpacing: 1, fontFamily: "monospace" }}>{label}</label>
            <input type={type} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder}
                style={{ background: theme.bg.tertiary, border: `1px solid ${theme.border}`, borderRadius: 7, padding: "7px 12px", color: theme.text.secondary, fontSize: 12, fontFamily: "monospace", outline: "none", width: "100%", boxSizing: "border-box", colorScheme: theme.name }} />
        </div>
    );
}
