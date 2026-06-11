import { useTheme } from "../context/ThemeContext.jsx";

export function ThemeToggle() {
    const { themeName, toggleTheme, theme } = useTheme();

    return (
        <button
            onClick={toggleTheme}
            style={{
                background: theme.bg.tertiary,
                border: `1px solid ${theme.border}`,
                borderRadius: 6,
                width: 32,
                height: 32,
                cursor: "pointer",
                color: theme.text.primary,
                fontSize: 14,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                transition: "all 0.2s ease",
            }}
            title={`Switch to ${themeName === "dark" ? "light" : "dark"} mode`}
        >
            {themeName === "dark" ? "☀️" : "🌙"}
        </button>
    );
}
