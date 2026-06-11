/* ─── object flattening ─── */
export function flattenObj(obj, prefix = "") {
  return Object.keys(obj || {}).reduce((acc, k) => {
    const key = prefix ? `${prefix}.${k}` : k;
    const val = obj[k];
    if (val && typeof val === "object" && !Array.isArray(val))
      Object.assign(acc, flattenObj(val, key));
    else acc[key] = val;
    return acc;
  }, {});
}

/* ─── search matching ─── */
export function matchesSearch(row, q) {
  if (!q) return true;
  const lq = q.toLowerCase();
  const flat = flattenObj(row);
  return Object.values(flat).some(
    (v) =>
      v !== null && v !== undefined && String(v).toLowerCase().includes(lq),
  );
}

/* ─── value parsing ─── */
export function parseValue(val) {
  if (typeof val === "string") {
    try {
      return JSON.parse(val);
    } catch {
      return val;
    }
  }
  return val;
}

/* ─── date formatting ─── */
export function fmtDate(s) {
  try {
    const d = new Date(s);
    if (!isNaN(d)) return d.toISOString().replace("T", " ").slice(0, 19);
  } catch {}
  return s;
}

/* ─── UTC ISO conversion ─── */
export function toUTCIso(localStr) {
  if (!localStr) return "";
  const d = new Date(localStr);
  if (isNaN(d)) return "";
  return d.toISOString();
}

/* ─── current time helpers ─── */
export function nowLocal() {
  const d = new Date();
  d.setSeconds(0, 0);
  return d.toISOString().slice(0, 16);
}

export function daysAgoLocal(n) {
  const d = new Date(Date.now() - n * 864e5);
  d.setSeconds(0, 0);
  return d.toISOString().slice(0, 16);
}

/* ─── settings storage ─── */
export const LS_SETTINGS_KEY = "audit_settings";

export const loadSettings = () => {
  try {
    return JSON.parse(localStorage.getItem(LS_SETTINGS_KEY) || "{}");
  } catch {
    return {};
  }
};

export const saveSettings = (s) => {
  try {
    localStorage.setItem(LS_SETTINGS_KEY, JSON.stringify(s));
  } catch {}
};
