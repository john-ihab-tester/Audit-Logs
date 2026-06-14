// Light and Dark theme palettes

export const themes = {
  dark: {
    name: "dark",
    bg: {
      primary: "#101420b2",
      secondary: "#0d1020",
      tertiary: "#060810",
      hover: "#111520",
      alt: "#0f1825",
      scroll: "#ffffff"
    },
    text: {
      primary: "#e0ecff",
      secondary: "#c8d8ff",
      tertiary: "#7aa2ff",
      muted: "#e9eaec",
      error: "#ff6b6b",
      warn: "#ffb337",
      success: "#00d98b",
    },
    border: "#1e2235",
    badge: {
      error: { bg: "#ff4d4d22", color: "#ff6b6b", dot: "#ff4d4d" },
      critical: { bg: "#ff4d4d22", color: "#ff6b6b", dot: "#ff4d4d" },
      fail: { bg: "#ff4d4d22", color: "#ff6b6b", dot: "#ff4d4d" },
      warn: { bg: "#ffb33722", color: "#ffb337", dot: "#ffb337" },
      info: { bg: "#00bfff22", color: "#00bfff", dot: "#00bfff" },
      success: { bg: "#00d98b22", color: "#00d98b", dot: "#00d98b" },
      default: { bg: "#ffffff11", color: "#8899bb", dot: "#8899bb" },
    },
  },
  light: {
    name: "light",
    bg: {
      primary: "#f5f7fa",
      secondary: "#ffffff",
      tertiary: "#f0f4f8",
      hover: "#e8ecf1",
      alt: "#eff3f8",
      scroll: "#0d1020"
    },
    text: {
      primary: "#1a1f3a",
      secondary: "#2d3748",
      tertiary: "#4a5f8f",
      muted: "#7a8fa6",
      error: "#d32f2f",
      warn: "#f57c00",
      success: "#388e3c",
    },
    border: "#d0dae8",
    badge: {
      error: { bg: "#ffebee", color: "#d32f2f", dot: "#d32f2f" },
      critical: { bg: "#ffebee", color: "#d32f2f", dot: "#d32f2f" },
      fail: { bg: "#ffebee", color: "#d32f2f", dot: "#d32f2f" },
      warn: { bg: "#fff3e0", color: "#f57c00", dot: "#f57c00" },
      info: { bg: "#e3f2fd", color: "#1976d2", dot: "#1976d2" },
      success: { bg: "#e8f5e9", color: "#388e3c", dot: "#388e3c" },
      default: { bg: "#f5f5f5", color: "#757575", dot: "#757575" },
    },
  },
};

export const getTheme = (themeName) => themes[themeName] || themes.dark;
