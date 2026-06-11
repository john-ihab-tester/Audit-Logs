export function getSeverityBadge(level) {
  if (!level) return { cls: 'badge-default', label: '—' };
  const l = String(level).toLowerCase();
  let cls = 'badge-default';
  if (l.includes('error') || l.includes('critical') || l.includes('fail')) cls = 'badge-error';
  else if (l.includes('warn')) cls = 'badge-warn';
  else if (l.includes('info')) cls = 'badge-info';
  else if (l.includes('success') || l.includes('ok')) cls = 'badge-success';
  return { cls, label: level };
}

export function flattenObj(obj, prefix = '') {
  return Object.keys(obj || {}).reduce((acc, k) => {
    const key = prefix ? `${prefix}.${k}` : k;
    const val = obj[k];
    if (val && typeof val === 'object' && !Array.isArray(val))
      Object.assign(acc, flattenObj(val, key));
    else acc[key] = val;
    return acc;
  }, {});
}

export function matchesSearch(row, query) {
  if (!query) return true;
  const q = query.toLowerCase();
  const flat = flattenObj(row);
  return Object.values(flat).some(
    (v) => v !== null && v !== undefined && String(v).toLowerCase().includes(q)
  );
}

export function parseValue(val) {
  if (typeof val === 'string') {
    try {
      return JSON.parse(val);
    } catch {
      try {
        let normalized = val.replace(/\bnull\b/g, 'null');
        normalized = normalized.replace(/(\w+)=/g, '"$1":');
        normalized = normalized.replace(/'/g, '"');
        return JSON.parse(normalized);
      } catch {
        return val;
      }
    }
  }
  return val;
}
