import React, { createContext, useContext, useState, useEffect } from "react";
import { getTheme } from "../constants/themes.js";

const ThemeContext = createContext();

export function ThemeProvider({ children }) {
    const [themeName, setThemeName] = useState(() => {
        // Get theme from localStorage, default to 'dark'
        return localStorage.getItem("theme_mode") || "dark";
    });

    const theme = getTheme(themeName);

    // Save theme preference to localStorage
    useEffect(() => {
        localStorage.setItem("theme_mode", themeName);
    }, [themeName]);

    const toggleTheme = () => {
        setThemeName((prev) => (prev === "dark" ? "light" : "dark"));
    };

    return (
        <ThemeContext.Provider value={{ themeName, theme, toggleTheme }}>
            {children}
        </ThemeContext.Provider>
    );
}

export function useTheme() {
    const context = useContext(ThemeContext);
    if (!context) {
        throw new Error("useTheme must be used within ThemeProvider");
    }
    return context;
}
