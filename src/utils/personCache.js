// ─── Shared UnifiedPerson enrichment cache ────────────────────────────────────
// Module-level so the cache survives re-renders and is shared across all
// components that import this module.

const _cache   = {};          // id → { loading, name, code }
const _flight  = new Set();   // ids currently in-flight
const _subs    = new Set();   // registered forceUpdate callbacks

async function _fetchPerson(rawId, token, settings = {}) {
  const url = `https://eu.fsm.cloud.sap/api/data/v4/UnifiedPerson?dtos=UnifiedPerson.13&query=id="${rawId}"`;
  const res = await fetch("/proxy-sc", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      token, url,
      accountId: settings.accountId,
      companyId: settings.companyId,
      clientId:  settings.clientId,
    }),
  });
  if (!res.ok) return null;
  const json = await res.json();
  const p = json?.data?.[0]?.unifiedPerson;
  if (!p) return null;
  return {
    name: [p.firstName, p.lastName].filter(Boolean).join(" ") || null,
    code: p.code || null,
  };
}

export function requestPerson(rawId, token, settings) {
  if (!rawId || !token) return;
  if (_cache[rawId] || _flight.has(rawId)) return;
  _flight.add(rawId);
  _cache[rawId] = { loading: true, name: null, code: null };
  _fetchPerson(rawId, token, settings)
    .then(info => {
      _cache[rawId] = { loading: false, name: info?.name || null, code: info?.code || null };
    })
    .catch(() => {
      _cache[rawId] = { loading: false, name: null, code: null };
    })
    .finally(() => {
      _flight.delete(rawId);
      _subs.forEach(fn => fn(n => n + 1));
    });
}

export function getPersonEntry(rawId) {
  return _cache[rawId] || null;
}

// React hook — subscribes to cache updates so the component re-renders
// when an in-flight request completes.
import { useState, useEffect } from "react";
export function usePersonCache() {
  const [, forceUpdate] = useState(0);
  useEffect(() => {
    _subs.add(forceUpdate);
    return () => _subs.delete(forceUpdate);
  }, []);
  return { request: requestPerson, get: getPersonEntry };
}

// Fields whose value is a 32-char person ID and should be enriched
export const PERSON_ID_FIELDS = new Set(["lastChangedBy", "createPerson", "changedBy"]);

// Normalise any incoming ID to 32-char uppercase hex (strips dashes)
export function normalisePersonId(raw) {
  if (!raw) return null;
  const s = String(raw).replace(/-/g, "").toUpperCase();
  return s.length === 32 ? s : null;
}