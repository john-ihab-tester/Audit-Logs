import { useState, useMemo, useEffect, useRef, useCallback } from "react";

// ─── Formatters ───────────────────────────────────────────────────────────────
function fmtDate(s) {
  if (!s) return null;
  try {
    const d = new Date(s);
    if (!isNaN(d)) return d.toLocaleString("en-GB", {
      day: "2-digit", month: "short", year: "numeric",
      hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false,
    });
  } catch {}
  return s;
}

function fmtDuration(ms) {
  if (!ms || ms <= 0) return null;
  const s = Math.floor(ms / 1000), m = Math.floor(s / 60),
        h = Math.floor(m / 60),   d = Math.floor(h / 24);
  if (d > 0) return `${d}d ${h % 24}h`;
  if (h > 0) return `${h}h ${m % 60}m`;
  if (m > 0) return `${m}m ${s % 60}s`;
  return `${s}s`;
}

// Format 32-char hex → xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx for org level API
function toUUID(raw) {
  if (!raw) return raw;
  const c = String(raw).replace(/-/g, "").toLowerCase();
  if (c.length === 32)
    return `${c.slice(0,8)}-${c.slice(8,12)}-${c.slice(12,16)}-${c.slice(16,20)}-${c.slice(20)}`;
  return raw;
}

// Fields that are noise and should never surface in the lifecycle view
const IGNORED_FIELDS = new Set([
  "tracing", "udfMetaGroups", "lastChangedByClientId",
  "udfValues", "decisionStatus",
  "decisionMaker", "batchRequestId", "lastChangedByClientVersion",
  "externalId", "startDateTime", "endDateTime", "subject", "dueDateTime"
]);

// ─── Field extractors ─────────────────────────────────────────────────────────
const getFields  = (row) => row?.data?.fields || [];
const getOp      = (row) => (row?.data?.operation || "").toLowerCase();
const getObjName = (row) => row?.data?.objectName || "";

const fieldVal = (row, name) => { const f = getFields(row).find(f => f.name === name); return f && f.value != null ? (String(f.value).trim() || null) : null; };
const prevVal  = (row, name) => { const f = getFields(row).find(f => f.name === name); return f && f.oldValue != null ? (String(f.oldValue).trim() || null) : null; };
const hasField = (row, name) => getFields(row).some(f => f.name === name);

const statusVal     = (row) => { const f = getFields(row).find(f => f.name === "status");     return f && f.value    != null ? String(f.value).trim()    || null : null; };
const prevStatusVal = (row) => { const f = getFields(row).find(f => f.name === "status");     return f && f.oldValue != null ? String(f.oldValue).trim() || null : null; };
const statusNameVal     = (row) => { const f = getFields(row).find(f => f.name === "statusName"); return f && f.value    != null ? String(f.value).trim()    || null : null; };
const prevStatusNameVal = (row) => { const f = getFields(row).find(f => f.name === "statusName"); return f && f.oldValue != null ? String(f.oldValue).trim() || null : null; };

function parseResponsibles(v) {
  if (!v) return null;
  const str = String(v).trim();
  try {
    const parsed = JSON.parse(str);
    if (Array.isArray(parsed)) {
      return parsed.map(item => {
        if (typeof item === "object" && item !== null)
          return (item.objectId || item.id || "").trim();
        if (typeof item === "string")
          return item.trim();
        return "";
      }).filter(Boolean);
    }
    return [];
  } catch {
    // Fallback: extract 32-char hex IDs (uppercase) — matches ResponsiblesCell pattern
    const match = str.match(/[A-F0-9]{32}/gi);
    return match ? match.map(id => id.toUpperCase()) : null;
  }
}

const orgLevelVal = (row) =>
  fieldVal(row, "orgLevel") || fieldVal(row, "organizationLevel") || fieldVal(row, "orgLevelId");

const materialVal = (row) =>
  fieldVal(row, "material") || fieldVal(row, "materialId") ||
  fieldVal(row, "item")     || fieldVal(row, "itemId");

// ─── API helpers ──────────────────────────────────────────────────────────────
async function proxyGet(token, url, settings = {}) {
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
  if (!res.ok) throw new Error(`proxy-sc ${res.status}`);
  return res.json();
}

// Org level: convert raw 32-char hex to UUID format for the coresuite.com endpoint
async function fetchOrgLevelName(id, token, settings) {
  const uuid = toUUID(id);
  const url  = `https://eu.coresuite.com/cloud-org-level-service/api/v1/levels/${uuid}`;
  const json = await proxyGet(token, url, settings);
  return json?.level?.name || json?.level?.shortDescription || json?.name || null;
}

// Person: rawId is the 32-char uppercase hex WITHOUT dashes
const ORG_LEVEL_UDF_META = "49516FDC656946EE84F7D5B3E35B8FD6";

async function fetchPersonInfo(rawId, token, settings) {
  const url  = `https://eu.fsm.cloud.sap/api/data/v4/UnifiedPerson?dtos=UnifiedPerson.13&query=id="${rawId}"`;
  const json = await proxyGet(token, url, settings);
  const p    = json?.data?.[0]?.unifiedPerson;
  if (!p) return null;
  // Extract org level from udfValues where meta matches the known ID
  const orgLevelUdf = Array.isArray(p.udfValues)
    ? p.udfValues.find(u => u.meta?.toUpperCase() === ORG_LEVEL_UDF_META)
    : null;
  return {
    name:     [p.firstName, p.lastName].filter(Boolean).join(" ") || null,
    code:     p.code || null,
    orgLevel: orgLevelUdf?.value?.trim() || null,
  };
}

// User: userId is a numeric string like "532587"
async function fetchUserName(userId, token, settings) {
  if (!userId || !token) return null;
  const url = `https://eu.fsm.cloud.sap/api/user/v1/users/${userId}?account=fresh.com_P1`;
  try {
    const res = await fetch("/proxy-us", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token, url, accountId: settings.accountId, clientId: settings.clientId }),
    });
    const json = await res.json();
    console.log(`[LifeCycle] user ${userId} →`, JSON.stringify(json).slice(0, 200));
    if (!res.ok) return null;
    const first = json?.firstName || "";
    const last  = json?.lastName  || "";
    const full  = [first, last].filter(Boolean).join(" ");
    return full || json?.name || null;
  } catch (e) {
    console.warn("[LifeCycle] fetchUserName error", e);
    return null;
  }
}

// Address: fetch street by address ID
async function fetchAddressStreet(addressId, token, settings) {
  if (!addressId || !token) return null;
  const url = `https://eu.fsm.cloud.sap/api/data/v4/Address?dtos=Address.22&query=id="${addressId}"`;
  try {
    const json = await proxyGet(token, url, settings);
    const addr = json?.data?.[0]?.address;
    return {
      street: addr?.street || null,
      lat: addr?.location?.latitude ?? addr?.latitude ?? null,
      lng: addr?.location?.longitude ?? addr?.longitude ?? null,
    };
  } catch (e) {
    console.warn("[LifeCycle] fetchAddressStreet error", e);
    return { street: null, lat: null, lng: null };
  }
}

// ─── Enrich cache hook ────────────────────────────────────────────────────────
function useEnrichCache(token, settings) {
  const [orgCache,     setOrgCache]     = useState({});
  const [personCache,  setPersonCache]  = useState({});
  const [userCache,    setUserCache]    = useState({});
  const [addressCache, setAddressCache] = useState({});
  const orgInFlight     = useRef(new Set());
  const personInFlight  = useRef(new Set());
  const userInFlight    = useRef(new Set());
  const addressInFlight = useRef(new Set());

  const fetchOrg = useCallback((id) => {
    if (!id || !token) return;
    if (orgCache[id] || orgInFlight.current.has(id)) return;
    orgInFlight.current.add(id);
    setOrgCache(c => ({ ...c, [id]: { loading: true, name: null } }));
    fetchOrgLevelName(id, token, settings)
      .then(name  => setOrgCache(c => ({ ...c, [id]: { loading: false, name } })))
      .catch(()   => setOrgCache(c => ({ ...c, [id]: { loading: false, name: null } })))
      .finally(() => orgInFlight.current.delete(id));
  }, [token, settings, orgCache]);

  const fetchPerson = useCallback((id) => {
    if (!id || !token) return;
    if (personCache[id] || personInFlight.current.has(id)) return;
    personInFlight.current.add(id);
    setPersonCache(c => ({ ...c, [id]: { loading: true, name: null, code: null, orgLevel: null } }));
    fetchPersonInfo(id, token, settings)
      .then(info  => setPersonCache(c => ({ ...c, [id]: { loading: false, name: info?.name || null, code: info?.code || null, orgLevel: info?.orgLevel || null } })))
      .catch(()   => setPersonCache(c => ({ ...c, [id]: { loading: false, name: null, code: null, orgLevel: null } })))
      .finally(() => personInFlight.current.delete(id));
  }, [token, settings, personCache]);

  const fetchUser = useCallback((id) => {
    if (!id || !token) return;
    if (userCache[id] || userInFlight.current.has(id)) return;
    userInFlight.current.add(id);
    setUserCache(c => ({ ...c, [id]: { loading: true, name: null } }));
    fetchUserName(id, token, settings)
      .then(name  => setUserCache(c => ({ ...c, [id]: { loading: false, name } })))
      .catch(()   => setUserCache(c => ({ ...c, [id]: { loading: false, name: null } })))
      .finally(() => userInFlight.current.delete(id));
  }, [token, settings, userCache]);

  const getOrg    = (id) => orgCache[id]     || null;
  const getPerson = (id) => personCache[id]  || null;
  const getUser   = (id) => userCache[id]    || null;
  const getAddress = (id) => addressCache[id] || null;

  const fetchAddress = useCallback((id) => {
    if (!id || !token) return;
    if (addressCache[id] || addressInFlight.current.has(id)) return;
    addressInFlight.current.add(id);
    setAddressCache(c => ({ ...c, [id]: { loading: true, street: null } }));
    fetchAddressStreet(id, token, settings)
      .then(info => setAddressCache(c => ({ ...c, [id]: { loading: false, street: info?.street || null, lat: info?.lat ?? null, lng: info?.lng ?? null } })))
      .catch(()  => setAddressCache(c => ({ ...c, [id]: { loading: false, street: null, lat: null, lng: null } })))
      .finally(()  => addressInFlight.current.delete(id));
  }, [token, settings, addressCache]);

  return { fetchOrg, fetchPerson, fetchUser, fetchAddress, getOrg, getPerson, getUser, getAddress };
}

// ─── Resolve user display: name if cached, else raw id ───────────────────────
function resolveUserDisplay(userId, enrich) {
  if (!userId) return "—";
  // Trigger fetch as a side-effect-safe call (no-op if already in flight/cached)
  enrich.fetchUser(userId);
  const entry = enrich.getUser(userId);
  if (entry?.name) return entry.name;
  return userId;
}

// ─── Classify row → events ────────────────────────────────────────────────────
// enrich is passed in so getUser / fetchUser are available for details display
function classifyRow(row, enrich) {
  // ── Filter: skip SyncObjectFieldsChangelog ──
  const objName = getObjName(row);
  if (objName === "SyncObjectFieldsChangelog") return [];

  // Skip rows where every changed field is in the ignore list
  const allFields = getFields(row);
  const meaningfulFields = allFields.filter(f => !IGNORED_FIELDS.has(f.name));
  const op = getOp(row);
  if (op !== "insert" && !op.includes("creat") && allFields.length > 0 && meaningfulFields.length === 0) return [];

  const events = [];
  const obj     = objName;
  const resps   = parseResponsibles(fieldVal(row, "responsibles"));
  const prevR   = parseResponsibles(prevVal(row, "responsibles"));
  const status      = statusVal(row);
  const prevS       = prevStatusVal(row);
  const statusName  = statusNameVal(row);
  const prevSName   = prevStatusNameVal(row);
  const orgLvl  = orgLevelVal(row);
  const mat     = materialVal(row);
  const objLow  = obj.toLowerCase();

  // Helper: get best user display for details (reads from cache; fetches if needed)
  const userDisplay = resolveUserDisplay(row.userId, enrich);

  // ── Created ──
  if (op === "insert" || op.includes("creat")) {
    events.push({
      type: "created", label: "Created", icon: "◆", accent: "#7aa2ff",
      summary: `${obj || "Object"} created by ${row.userId || "—"}`,
      details: { "Object": obj || "—", "Created By": userDisplay, "Operation": row.data?.operation || "—" },
    });
  }

  // ── Material ──
  if (mat || objLow.includes("material") || objLow.includes("partorder") || (objLow.includes("item") && op !== "insert")) {
    events.push({
      type: "material", label: "Material", icon: "⬡", accent: "#fb923c",
      summary: mat ? `Material: ${String(mat).slice(0, 40)}` : obj,
      details: { "Material / Item": mat || obj || "—", "Object": obj || "—", "Operation": row.data?.operation || "—", "By User": userDisplay },
    });
  }

  // ── Org level ──
  if (orgLvl) {
    const orgId = String(orgLvl).trim();
    events.push({
      type: "orgLevel", label: "Org Level", icon: "⬡", accent: "#38bdf8",
      orgLevelId: orgId,
      orgLevelDisplay: toUUID(orgId),
      summary: `Org level: ${toUUID(orgId)}`,
      details: { "Org Level ID": toUUID(orgId), "Object": obj || "—", "Changed By": userDisplay },
    });
  }

  // ── Address ──
  const addressFieldVal = fieldVal(row, "address") || fieldVal(row, "addressId");
  const prevAddressVal  = prevVal(row, "address")  || prevVal(row, "addressId");
  if (addressFieldVal) {
    const newAddrId = String(addressFieldVal).trim();
    const oldAddrId = prevAddressVal ? String(prevAddressVal).trim() : null;
    // Parse location lat/lng from the audit row fields directly
    const locationRaw = fieldVal(row, "location");
    const prevLocationRaw = prevVal(row, "location");
    let locationCoords = null, prevLocationCoords = null;
    try { if (locationRaw) locationCoords = typeof locationRaw === "object" ? locationRaw : JSON.parse(locationRaw); } catch {}
    try { if (prevLocationRaw) prevLocationCoords = typeof prevLocationRaw === "object" ? prevLocationRaw : JSON.parse(prevLocationRaw); } catch {}
    events.push({
      type: "address", label: "Address", icon: "📍", accent: "#f472b6",
      addressId:    newAddrId,
      prevAddressId: oldAddrId,
      locationCoords,
      prevLocationCoords,
      summary: `Address changed${oldAddrId ? ` from ${oldAddrId}` : ""} → ${newAddrId}`,
      details: { "New Address ID": newAddrId, "Old Address ID": oldAddrId || "—", "Object": obj || "—", "By User": userDisplay },
    });
  }

  // ── Responsible / Assigned ──
  if (hasField(row, "responsibles")) {
    const isAssign = resps && resps.length > 0;
    events.push({
      type:          isAssign ? "assigned" : "responsible",
      label:         isAssign ? "Assigned" : "Responsible Cleared",
      icon:          isAssign ? "◎" : "⇄",
      accent:        isAssign ? "#34d399" : "#c084fc",
      responsibleIds: resps  || [],
      prevResponsibleIds: prevR || [],
      summary:       isAssign ? `Assigned to ${(resps || []).join(", ").slice(0, 60)}` : "Responsible removed",
      details: {
        "Assigned To": (resps || []).join(", ") || "—",
        "Previous":    (prevR || []).join(", ") || "—",
        "By User":     userDisplay,
      },
    });
  }

  // ── Status ──
  // Use statusName (human-readable) for display; fall back to status code if absent.
  // Use status code for type/colour matching since it's the reliable classifier.
  const hasStatusChange = (status != null && status !== "") || (statusName != null && statusName !== "");
  if (hasStatusChange) {
    const displayNew  = statusName  || status  || "";
    const displayPrev = prevSName   || prevS   || null;
    // Use status code for colour matching; fall back to name if no code
    const matchStr = (status || statusName || "").toLowerCase().replace(/[\s_]/g, "");
    let type = "status", icon = "◈", accent = "#fbbf24";
    if (matchStr.includes("draft"))                                                              { type = "draft";     icon = "✎";  accent = "#94a3b8"; }
    else if (matchStr.includes("complet") || matchStr.includes("done") || matchStr.includes("finish")) { type = "completed"; icon = "✓";  accent = "#4ade80"; }
    else if (matchStr.includes("clos"))                                                          { type = "closed";    icon = "⬛"; accent = "#94a3b8"; }
    else if (matchStr.includes("cancel") || matchStr.includes("abort"))                         { type = "cancelled"; icon = "✕";  accent = "#f87171"; }
    const _transLabel = displayPrev ? `${displayPrev} → ${displayNew}` : `Status: ${displayNew}`;
    events.push({
      type, icon, accent,
      label:      _transLabel,
      prevStatus: displayPrev,
      newStatus:  displayNew,
      summary:    _transLabel,
      details: { "Status": displayNew, "Previous Status": displayPrev || "—", "Object": obj || "—", "By User": userDisplay },
    });
  }

  // ── Execution Stage ──
  const execStage = fieldVal(row, "executionStage");
  const prevExecStage = prevVal(row, "executionStage");
  if (execStage != null || (prevExecStage != null && hasField(row, "executionStage"))) {
    const displayStage = execStage != null ? String(execStage) : null;
    const es = (displayStage || prevExecStage || "").toLowerCase().replace(/[\s_]/g, "");
    let icon = "▶", accent = "#e879f9";
    if (es.includes("complet") || es.includes("done") || es.includes("finish")) { icon = "✓"; accent = "#4ade80"; }
    else if (es.includes("cancel") || es.includes("abort"))                     { icon = "✕"; accent = "#f87171"; }
    else if (es.includes("start") || es.includes("begin") || es.includes("open")) { icon = "▶"; accent = "#38bdf8"; }
    else if (es.includes("pause") || es.includes("hold") || es.includes("wait")) { icon = "⏸"; accent = "#fbbf24"; }
    const stageLabel = prevExecStage != null
      ? `${prevExecStage} → ${displayStage ?? "—"}`
      : `Stage: ${displayStage ?? "—"}`;
    events.push({
      type: "executionStage", icon, accent,
      label: stageLabel,
      prevExecStage: prevExecStage != null ? String(prevExecStage) : null,
      newExecStage:  displayStage,
      summary: stageLabel,
      details: { "Execution Stage": displayStage ?? "—", "Previous Stage": prevExecStage != null ? String(prevExecStage) : "—", "Object": obj || "—", "By User": userDisplay },
    });
  }

  // ── Generic update catch-all ──
  if (events.length === 0 && (op === "update" || op.includes("modif") || op.includes("patch") || op.includes("edit"))) {
    const EXCLUDE = ["responsibles","status","statusName","orgLevel","organizationLevel","orgLevelId","material","materialId","item","itemId","executionStage","address","addressId"];
    const changedFieldObjs = getFields(row).filter(f => !IGNORED_FIELDS.has(f.name) && !EXCLUDE.includes(f.name));
    const changedNames = changedFieldObjs.map(f => f.name);
    events.push({
      type: "update", label: "Updated", icon: "✏", accent: "#a78bfa",
      changedFieldObjs,
      summary: changedNames.length > 0 ? `Fields changed: ${changedNames.slice(0, 4).join(", ")}` : `${obj || "Object"} updated`,
      details: { "Object": obj || "—", "Changed Fields": changedNames.slice(0, 6).join(", ") || "—", "By User": userDisplay },
    });
  }

  return events.map(e => ({ ...e, row, ts: new Date(row.occurredOn).getTime() }));
}

function buildTimeline(data, enrich) {
  const sorted = [...data]
    .filter(r => r.occurredOn)
    .sort((a, b) => new Date(a.occurredOn) - new Date(b.occurredOn));

  const events = sorted.flatMap(row => classifyRow(row, enrich));

  // Back-fill prevStatus / prevExecStage from the previous event of the same type
  // when the API did not populate previousValue on the field.
  const lastStatusVal = {};   // objectName → last seen status value
  const lastExecVal   = {};   // objectName → last seen executionStage value

  for (const ev of events) {
    const obj = ev.row?.data?.objectName || "_";

    if (ev.newStatus != null) {
      if (ev.prevStatus == null && lastStatusVal[obj] != null) {
        ev.prevStatus = lastStatusVal[obj];
        // rebuild label
        ev.label   = `${ev.prevStatus} → ${ev.newStatus}`;
        ev.summary = ev.label;
      }
      lastStatusVal[obj] = ev.newStatus;
    }

    if (ev.type === "executionStage") {
      if (ev.prevExecStage == null && lastExecVal[obj] != null) {
        ev.prevExecStage = lastExecVal[obj];
        const newDisplay = ev.newExecStage ?? "—";
        ev.label   = `${ev.prevExecStage} → ${newDisplay}`;
        ev.summary = ev.label;
      }
      if (ev.newExecStage != null) lastExecVal[obj] = ev.newExecStage;
    }
  }

  return events;
}

// ─── Tiny enriched label helpers ─────────────────────────────────────────────
function OrgLevelLabel({ id, displayId, getOrg, fetchOrg, accent, theme }) {
  useEffect(() => { if (id) fetchOrg(id); }, [id]);
  if (!id) return <span style={{ fontFamily: "monospace", fontSize: 14, color: theme.text.muted }}>—</span>;
  const entry  = getOrg(id);
  const dispId = displayId || id;
  const sep    = <span style={{ color: theme.text.muted, margin: "0 5px" }}>|</span>;
  return (
    <span style={{ display: "inline-flex", alignItems: "center", flexWrap: "wrap", fontFamily: "monospace" }}>
      {entry?.loading
        ? <span style={{ fontSize: 13, color: theme.text.muted, fontStyle: "italic" }}>loading…</span>
        : <>
            <span style={{ fontSize: 13, color: theme.text.muted }}>{dispId}</span>
            {entry?.name && <>{sep}<span style={{ fontSize: 14, fontWeight: 600, color: accent }}>{entry.name}</span></>}
          </>
      }
    </span>
  );
}

function PersonLabel({ id, getPerson, fetchPerson, accent, theme }) {
  useEffect(() => { if (id) fetchPerson(id); }, [id]);
  if (!id) return <span style={{ fontFamily: "monospace", fontSize: 14, color: theme.text.muted }}>—</span>;
  const entry = getPerson(id);
  const sep = <span style={{ color: theme.text.muted, margin: "0 5px" }}>·</span>;
  return (
    <span style={{ display: "inline-flex", alignItems: "center", flexWrap: "wrap", fontFamily: "monospace", gap: 2 }}>
      {entry?.loading
        ? <span style={{ fontSize: 13, color: theme.text.muted, fontStyle: "italic" }}>loading…</span>
        : <>
            <span style={{ fontSize: 13, color: theme.text.muted }}>{id}</span>
            {entry?.name && <>{sep}<span style={{ fontSize: 14, fontWeight: 600, color: accent }}>{entry.name}</span></>}
            {entry?.code && <>{sep}<span style={{ fontSize: 13, color: accent }}>{entry.code}</span></>}
            {entry?.orgLevel && (
              <>
                {sep}
                <span style={{
                  fontSize: 12,
                  color: theme.text.muted,
                  background: `${accent}18`,
                  border: `1px solid ${accent}44`,
                  borderRadius: 4,
                  padding: "1px 7px",
                  fontWeight: 500,
                  letterSpacing: 0.3,
                }}>
                  🏢 {entry.orgLevel}
                </span>
              </>
            )}
          </>
      }
    </span>
  );
}

// ─── User label — renders live from cache, triggers fetch if needed ───────────
function UserLabel({ userId, getUser, fetchUser, theme, accent }) {
  useEffect(() => { if (userId) fetchUser(userId); }, [userId]);
  if (!userId) return <span style={{ fontFamily: "monospace", fontSize: 14, color: theme.text.muted }}>—</span>;
  const entry = getUser(userId);
  const sep   = <span style={{ color: theme.text.muted, margin: "0 5px" }}>|</span>;
  return (
    <span style={{ display: "inline-flex", alignItems: "center", flexWrap: "wrap", fontFamily: "monospace" }}>
      {entry?.loading
        ? <><span style={{ fontSize: 13, color: theme.text.muted }}>{userId}</span>{sep}<span style={{ fontSize: 13, color: theme.text.muted, fontStyle: "italic" }}>loading…</span></>
        : <>
            <span style={{ fontSize: 13, color: theme.text.muted }}>{userId}</span>
            {entry?.name && <>{sep}<span style={{ fontSize: 14, fontWeight: 600, color: accent || theme.text.primary }}>{entry.name}</span></>}
          </>
      }
    </span>
  );
}

// ─── Address label — fetches street from API ──────────────────────────────────
function AddressLabel({ id, getAddress, fetchAddress, accent, theme, muted = false, coords = null }) {
  useEffect(() => { if (id) fetchAddress(id); }, [id]);
  if (!id) return <span style={{ fontFamily: "monospace", fontSize: 14, color: theme.text.muted }}>—</span>;
  const entry = getAddress(id);
  const color = muted ? theme.text.muted : accent;
  const lat = coords?.latitude ?? entry?.lat ?? null;
  const lng = coords?.longitude ?? entry?.lng ?? null;
  return (
    <span style={{ display: "inline-flex", flexDirection: "column", gap: 2, fontFamily: "monospace" }}>
      <span style={{ fontSize: 12, color: theme.text.muted }}>{id}</span>
      {entry?.loading && <span style={{ fontSize: 13, color: theme.text.muted, fontStyle: "italic" }}>loading…</span>}
      {entry?.street && (
        <span style={{ fontSize: 14, fontWeight: 600, color, direction: "rtl", unicodeBidi: "bidi-override" }}>{entry.street}</span>
      )}
      {(lat != null && lng != null) && (
        <span style={{ display: "inline-flex", alignItems: "center", gap: 6, marginTop: 2 }}>
          <span style={{ fontSize: 12, color: muted ? theme.text.muted : accent, opacity: 0.8 }}>📍</span>
          <a
            href={`https://www.google.com/maps?q=${lat},${lng}`}
            target="_blank"
            rel="noopener noreferrer"
            onClick={e => e.stopPropagation()}
            style={{ fontSize: 12, color: muted ? theme.text.muted : accent, textDecoration: "none", borderBottom: `1px dotted ${muted ? theme.text.muted : accent}` }}
          >{lat}, {lng}</a>
        </span>
      )}
    </span>
  );
}

// ─── Event Detail Modal ───────────────────────────────────────────────────────
function EventDetail({ event, onClose, theme, enrich }) {
  const { row, details, label, accent, orgLevelId, responsibleIds = [], prevResponsibleIds = [], addressId, prevAddressId } = event;
  const allFields = row?.data?.fields || [];

  return (
    <div style={{
      position: "fixed", inset: 0, zIndex: 1000,
      background: "rgba(0,0,0,0.65)", backdropFilter: "blur(5px)",
      display: "flex", alignItems: "center", justifyContent: "center", padding: 24,
    }} onClick={onClose}>
      <div onClick={e => e.stopPropagation()} style={{
        background: theme.bg.secondary,
        border: `1px solid ${accent}55`,
        borderRadius: 16, width: "100%", maxWidth: 580,
        maxHeight: "84vh", overflow: "hidden",
        display: "flex", flexDirection: "column",
        boxShadow: `0 32px 80px rgba(0,0,0,0.5), 0 0 0 1px ${accent}22`,
      }}>
        {/* Header */}
        <div style={{
          padding: "16px 20px", borderBottom: `1px solid ${theme.border}`,
          display: "flex", alignItems: "center", justifyContent: "space-between",
          background: `${accent}08`,
        }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <div style={{
              width: 32, height: 32, borderRadius: "50%",
              background: `${accent}20`, border: `1px solid ${accent}55`,
              display: "flex", alignItems: "center", justifyContent: "center",
              fontSize: 17, color: accent,
            }}>{event.icon}</div>
            <div>
              <div style={{ fontSize: 16, fontWeight: 700, color: accent }}>{label}</div>
              <div style={{ fontSize: 13, color: theme.text.muted, marginTop: 1, fontFamily: "monospace" }}>
                {fmtDate(row?.occurredOn)}
              </div>
            </div>
          </div>
          <button onClick={onClose} style={{
            background: "transparent", border: `1px solid ${theme.border}`,
            borderRadius: 8, width: 30, height: 30, color: theme.text.muted,
            cursor: "pointer", fontSize: 17,
            display: "flex", alignItems: "center", justifyContent: "center",
          }}>✕</button>
        </div>

        <div style={{ overflowY: "auto", padding: "16px 20px", display: "flex", flexDirection: "column", gap: 14 }}>

          {/* Status transition block */}
          {event.newStatus && (
            <div style={{ background: theme.bg.tertiary, borderRadius: 10, padding: "12px 14px", border: `1px solid ${accent}33` }}>
              <div style={{ fontSize: 12, color: theme.text.muted, textTransform: "uppercase", letterSpacing: 1.2, marginBottom: 10 }}>Status Change</div>
              <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                {event.prevStatus ? (
                  <>
                    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 3 }}>
                      <span style={{ fontSize: 12, color: theme.text.muted, textTransform: "uppercase", letterSpacing: 1 }}>From</span>
                      <span style={{
                        fontSize: 14, padding: "4px 12px", borderRadius: 20,
                        background: theme.bg.secondary, color: theme.text.muted,
                        border: `1px solid ${theme.border}`, fontFamily: "monospace",
                        opacity: 0.8,
                      }}>{event.prevStatus}</span>
                    </div>
                    <span style={{ fontSize: 21, color: accent, marginTop: 14 }}>→</span>
                  </>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 3 }}>
                    <span style={{ fontSize: 12, color: theme.text.muted, textTransform: "uppercase", letterSpacing: 1 }}>From</span>
                    <span style={{
                      fontSize: 14, padding: "4px 12px", borderRadius: 20,
                      background: theme.bg.secondary, color: theme.text.muted,
                      border: `1px solid ${theme.border}`, fontFamily: "monospace", fontStyle: "italic",
                    }}>—</span>
                  </div>
                )}
                <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 3 }}>
                  <span style={{ fontSize: 12, color: accent, textTransform: "uppercase", letterSpacing: 1 }}>To</span>
                  <span style={{
                    fontSize: 15, padding: "4px 14px", borderRadius: 20,
                    background: `${accent}20`, color: accent,
                    border: `1px solid ${accent}66`, fontFamily: "monospace", fontWeight: 700,
                  }}>{event.newStatus}</span>
                </div>
              </div>
              <div style={{ marginTop: 10, fontSize: 12, color: theme.text.muted, fontFamily: "monospace" }}>
                🕐 {fmtDate(row?.occurredOn) || "—"}
              </div>
            </div>
          )}

          {/* Execution Stage transition block */}
          {event.type === "executionStage" && (
            <div style={{ background: theme.bg.tertiary, borderRadius: 10, padding: "12px 14px", border: `1px solid ${accent}33` }}>
              <div style={{ fontSize: 12, color: theme.text.muted, textTransform: "uppercase", letterSpacing: 1.2, marginBottom: 10 }}>Execution Stage</div>
              <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 3 }}>
                  <span style={{ fontSize: 12, color: theme.text.muted, textTransform: "uppercase", letterSpacing: 1 }}>From</span>
                  {event.prevExecStage != null ? (
                    <span style={{
                      fontSize: 14, padding: "4px 12px", borderRadius: 20,
                      background: theme.bg.secondary, color: theme.text.muted,
                      border: `1px solid ${theme.border}`, fontFamily: "monospace",
                      opacity: 0.8,
                    }}>{event.prevExecStage}</span>
                  ) : (
                    <span style={{
                      fontSize: 14, padding: "4px 12px", borderRadius: 20,
                      background: theme.bg.secondary, color: theme.text.muted,
                      border: `1px solid ${theme.border}`, fontFamily: "monospace", fontStyle: "italic",
                    }}>—</span>
                  )}
                </div>
                <span style={{ fontSize: 21, color: accent, marginTop: 14 }}>→</span>
                <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 3 }}>
                  <span style={{ fontSize: 12, color: accent, textTransform: "uppercase", letterSpacing: 1 }}>To</span>
                  <span style={{
                    fontSize: 15, padding: "4px 14px", borderRadius: 20,
                    background: `${accent}20`, color: accent,
                    border: `1px solid ${accent}66`, fontFamily: "monospace", fontWeight: 700,
                  }}>{event.newExecStage ?? "—"}</span>
                </div>
              </div>
              <div style={{ marginTop: 10, fontSize: 12, color: theme.text.muted, fontFamily: "monospace" }}>
                🕐 {fmtDate(row?.occurredOn) || "—"}
              </div>
            </div>
          )}

          {/* Org level enriched block */}
          {orgLevelId && (
            <div style={{ background: theme.bg.tertiary, borderRadius: 10, padding: "12px 14px", border: `1px solid ${accent}33` }}>
              <div style={{ fontSize: 12, color: theme.text.muted, textTransform: "uppercase", letterSpacing: 1.2, marginBottom: 6 }}>Org Level</div>
              <OrgLevelLabel id={orgLevelId} displayId={event.orgLevelDisplay || orgLevelId} getOrg={enrich.getOrg} fetchOrg={enrich.fetchOrg} accent={accent} theme={theme} />
            </div>
          )}

          {/* Address enriched block */}
          {addressId && (
            <div style={{ background: theme.bg.tertiary, borderRadius: 10, padding: "12px 14px", border: `1px solid ${accent}33` }}>
              <div style={{ fontSize: 12, color: theme.text.muted, textTransform: "uppercase", letterSpacing: 1.2, marginBottom: 10 }}>Address Change</div>
              <div style={{ display: "flex", alignItems: "flex-start", gap: 10, flexWrap: "wrap" }}>
                {event.prevAddressId && (
                  <>
                    <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
                      <span style={{ fontSize: 11, color: theme.text.muted, textTransform: "uppercase", letterSpacing: 1 }}>From</span>
                      <div style={{ background: theme.bg.secondary, border: `1px solid ${theme.border}`, borderRadius: 8, padding: "8px 10px", opacity: 0.8 }}>
                        <AddressLabel id={event.prevAddressId} getAddress={enrich.getAddress} fetchAddress={enrich.fetchAddress} accent={accent} theme={theme} muted coords={event.prevLocationCoords} />
                      </div>
                    </div>
                    <span style={{ fontSize: 21, color: accent, marginTop: 22 }}>→</span>
                  </>
                )}
                <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
                  <span style={{ fontSize: 11, color: accent, textTransform: "uppercase", letterSpacing: 1 }}>To</span>
                  <div style={{ background: `${accent}14`, border: `1px solid ${accent}55`, borderRadius: 8, padding: "8px 10px" }}>
                    <AddressLabel id={addressId} getAddress={enrich.getAddress} fetchAddress={enrich.fetchAddress} accent={accent} theme={theme} coords={event.locationCoords} />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Responsibles enriched block */}
          {responsibleIds.length > 0 && (
            <div style={{ background: theme.bg.tertiary, borderRadius: 10, padding: "12px 14px", border: `1px solid ${accent}33` }}>
              <div style={{ fontSize: 12, color: theme.text.muted, textTransform: "uppercase", letterSpacing: 1.2, marginBottom: 8 }}>
                Assigned To
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                {responsibleIds.map(id => (
                  <PersonLabel key={id} id={id} getPerson={enrich.getPerson} fetchPerson={enrich.fetchPerson} accent={accent} theme={theme} />
                ))}
              </div>
              {prevResponsibleIds.length > 0 && (
                <>
                  <div style={{ fontSize: 12, color: theme.text.muted, textTransform: "uppercase", letterSpacing: 1.2, margin: "10px 0 6px" }}>
                    Previously
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                    {prevResponsibleIds.map(id => (
                      <PersonLabel key={id} id={id} getPerson={enrich.getPerson} fetchPerson={enrich.fetchPerson} accent={`${accent}88`} theme={theme} />
                    ))}
                  </div>
                </>
              )}
            </div>
          )}

          {/* Standard KV summary — "By User" rendered as live UserLabel */}
          <div style={{
            background: theme.bg.tertiary, borderRadius: 10, padding: "12px 14px",
            display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px 16px",
          }}>
            {Object.entries(details).map(([k, v]) => (
              <div key={k}>
                <div style={{ fontSize: 12, color: theme.text.muted, textTransform: "uppercase", letterSpacing: 1.2, marginBottom: 3 }}>{k}</div>
                {k === "By User" || k === "Created By" || k === "Changed By"
                  ? <UserLabel
                      userId={row?.userId}
                      getUser={enrich.getUser}
                      fetchUser={enrich.fetchUser}
                      theme={theme}
                      accent={accent}
                    />
                  : <div style={{ fontSize: 14, color: theme.text.primary, fontFamily: "monospace", wordBreak: "break-all" }}>{v || "—"}</div>
                }
              </div>
            ))}
          </div>

          {/* All changed fields */}
          {allFields.filter(f => !IGNORED_FIELDS.has(f.name)).length > 0 && (
            <div>
              <div style={{ fontSize: 13, color: theme.text.muted, textTransform: "uppercase", letterSpacing: 1.2, marginBottom: 8, fontWeight: 700 }}>
                All Changed Fields ({allFields.filter(f => !IGNORED_FIELDS.has(f.name)).length})
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                {allFields.filter(f => !IGNORED_FIELDS.has(f.name)).map((f, i) => {
                  const isPersonField = f.name === "lastChangedBy";
                  const personId = isPersonField && f.value != null ? String(f.value).replace(/-/g, "").toUpperCase() : null;
                  if (isPersonField && personId) enrich.fetchPerson(personId);
                  const personEntry = isPersonField && personId ? enrich.getPerson(personId) : null;
                  return (
                  <div key={i} style={{
                    background: theme.bg.tertiary, borderRadius: 8,
                    padding: "7px 12px", border: `1px solid ${theme.border}`,
                    display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap",
                  }}>
                    <span style={{ fontSize: 14, color: theme.text.tertiary, fontFamily: "monospace", minWidth: 110, flexShrink: 0 }}>
                      {f.name}
                    </span>
                    {f.oldValue != null && f.oldValue !== "" && (
                      <>
                        <span style={{ fontSize: 13, color: theme.text.muted, maxWidth: 130, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          {String(f.oldValue)}
                        </span>
                        <span style={{ fontSize: 13, color: theme.text.muted }}>→</span>
                      </>
                    )}
                    {isPersonField && personId ? (
                      <span style={{ fontSize: 13, color: theme.text.primary, fontFamily: "monospace", display: "inline-flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                        <span style={{ opacity: 0.6, maxWidth: 150, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{f.value != null ? String(f.value) : "—"}</span>
                        {personEntry?.loading && (
                          <span style={{ fontSize: 12, color: theme.text.muted, fontStyle: "italic" }}>resolving…</span>
                        )}
                        {personEntry?.name && (
                          <span style={{ fontSize: 14, fontWeight: 700, color: accent }}>{personEntry.name}</span>
                        )}
                      </span>
                    ) : (
                      <span style={{ fontSize: 13, color: theme.text.primary, maxWidth: 150, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {f.value != null ? String(f.value) : "—"}
                      </span>
                    )}
                  </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Meta */}
          <div style={{ padding: "10px 12px", background: theme.bg.tertiary, borderRadius: 8, display: "flex", gap: 20, flexWrap: "wrap" }}>
            <div>
              <div style={{ fontSize: 12, color: theme.text.muted, textTransform: "uppercase", letterSpacing: 1, marginBottom: 2 }}>User ID</div>
              <UserLabel
                userId={row?.userId}
                getUser={enrich.getUser}
                fetchUser={enrich.fetchUser}
                theme={theme}
                accent={accent}
              />
            </div>
            {[["Occurred On", fmtDate(row?.occurredOn)], ["Client ID", row?.clientId]].map(([k, v]) => (
              <div key={k}>
                <div style={{ fontSize: 12, color: theme.text.muted, textTransform: "uppercase", letterSpacing: 1, marginBottom: 2 }}>{k}</div>
                <div style={{ fontSize: 13, color: theme.text.secondary, fontFamily: "monospace" }}>{v || "—"}</div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Duration pill ────────────────────────────────────────────────────────────
function DurationPill({ ms, theme }) {
  const dur = fmtDuration(ms);
  if (!dur) return null;
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 6, padding: "3px 0 3px 18px" }}>
      <div style={{ width: 1, height: 12, background: theme.border, marginLeft: 1 }} />
      <span style={{
        fontSize: 12, color: theme.text.muted,
        background: theme.bg.tertiary, border: `1px solid ${theme.border}`,
        borderRadius: 20, padding: "1px 8px", fontFamily: "monospace",
      }}>⏱ {dur}</span>
    </div>
  );
}

// ─── Single event node ────────────────────────────────────────────────────────
function EventNode({ event, prevTs, isLast, theme, onOpen, enrich }) {
  const gapMs = prevTs ? event.ts - prevTs : null;

  // Pre-fetch enrichment data as soon as the node mounts
  useEffect(() => {
    if (event.type === "orgLevel" && event.orgLevelId) enrich.fetchOrg(event.orgLevelId);
    if ((event.type === "assigned" || event.type === "responsible") && event.responsibleIds?.length > 0) {
      event.responsibleIds.forEach(id => enrich.fetchPerson(id));
    }
    if (event.row?.userId) enrich.fetchUser(event.row.userId);
    if (event.type === "address" && event.addressId) enrich.fetchAddress(event.addressId);
    if (event.type === "address" && event.prevAddressId) enrich.fetchAddress(event.prevAddressId);
    if (event.changedFieldObjs) {
      event.changedFieldObjs.forEach(f => {
        if (f.name === "lastChangedBy") {
          if (f.value != null) enrich.fetchPerson(String(f.value).replace(/-/g, "").toUpperCase());
          if (f.oldValue != null) enrich.fetchPerson(String(f.oldValue).replace(/-/g, "").toUpperCase());
        }
      });
    }
  }, [event.orgLevelId, event.responsibleIds, event.row?.userId, event.addressId, event.prevAddressId, event.changedFieldObjs]); // eslint-disable-line

  // Inline enriched summary for org / person / address
  const renderInlineSummary = () => {
    if (event.type === "address" && event.addressId) {
      const newEntry = enrich.getAddress(event.addressId);
      const oldEntry = event.prevAddressId ? enrich.getAddress(event.prevAddressId) : null;
      const streetStyle = (accent) => ({
        fontSize: 14, fontWeight: 600, color: accent,
        direction: "rtl", unicodeBidi: "bidi-override",
      });
      return (
        <div style={{ display: "flex", flexDirection: "column", gap: 6, marginBottom: 4 }}>
          {/* Old address row */}
          {event.prevAddressId && (
            <div style={{ display: "grid", gridTemplateColumns: "36px 1fr", alignItems: "center", gap: 6 }}>
              <span style={{ fontSize: 11, color: theme.text.muted, textTransform: "uppercase", letterSpacing: 0.8, textAlign: "right" }}>Old</span>
              <div style={{ background: theme.bg.tertiary, border: `1px solid ${theme.border}`, borderRadius: 6, padding: "4px 8px" }}>
                <span style={{ fontSize: 12, color: theme.text.muted, fontFamily: "monospace" }}>{event.prevAddressId}</span>
                {oldEntry?.loading && <span style={{ fontSize: 12, color: theme.text.muted, fontStyle: "italic", marginLeft: 6 }}>resolving…</span>}
                {oldEntry?.street && <div style={streetStyle(theme.text.muted)}>{oldEntry.street}</div>}
                {(() => { const lat = event.prevLocationCoords?.latitude ?? oldEntry?.lat; const lng = event.prevLocationCoords?.longitude ?? oldEntry?.lng; return (lat != null && lng != null) ? <a href={`https://www.google.com/maps?q=${lat},${lng}`} target="_blank" rel="noopener noreferrer" onClick={e => e.stopPropagation()} style={{ fontSize: 12, color: theme.text.muted, display: "block", marginTop: 2, textDecoration: "none", width: "fit-content", borderBottom: `1px dotted ${theme.text.muted}` }}>📍 {lat}, {lng}</a> : null; })()}
              </div>
            </div>
          )}
          {/* Arrow */}
          {event.prevAddressId && (
            <div style={{ paddingLeft: 42, fontSize: 15, color: theme.text.muted }}>→</div>
          )}
          {/* New address row */}
          <div style={{ display: "grid", gridTemplateColumns: "36px 1fr", alignItems: "center", gap: 6 }}>
            <span style={{ fontSize: 11, color: event.accent, textTransform: "uppercase", letterSpacing: 0.8, textAlign: "right" }}>New</span>
            <div style={{ background: `${event.accent}12`, border: `1px solid ${event.accent}44`, borderRadius: 6, padding: "4px 8px" }}>
              <span style={{ fontSize: 12, color: event.accent, fontFamily: "monospace" }}>{event.addressId}</span>
              {newEntry?.loading && <span style={{ fontSize: 12, color: theme.text.muted, fontStyle: "italic", marginLeft: 6 }}>resolving…</span>}
              {newEntry?.street && <div style={streetStyle(event.accent)}>{newEntry.street}</div>}
              {(() => { const lat = event.locationCoords?.latitude ?? newEntry?.lat; const lng = event.locationCoords?.longitude ?? newEntry?.lng; return (lat != null && lng != null) ? <a href={`https://www.google.com/maps?q=${lat},${lng}`} target="_blank" rel="noopener noreferrer" onClick={e => e.stopPropagation()} style={{ fontSize: 12, color: event.accent, display: "block", marginTop: 2, textDecoration: "none", width: "fit-content", borderBottom: `1px dotted ${event.accent}` }}>📍 {lat}, {lng}</a> : null; })()}
            </div>
          </div>
        </div>
      );
    }
    if (event.type === "orgLevel" && event.orgLevelId) {
      const entry  = enrich.getOrg(event.orgLevelId);
      const dispId = event.orgLevelDisplay || event.orgLevelId;
      const sep    = <span style={{ color: theme.text.muted, margin: "0 5px" }}>|</span>;
      return (
        <div style={{ display: "inline-flex", alignItems: "center", flexWrap: "wrap", fontFamily: "monospace", marginBottom: 4 }}>
          {entry?.loading
            ? <span style={{ fontSize: 13, color: theme.text.muted, fontStyle: "italic" }}>Resolving org level…</span>
            : <>
                <span style={{ fontSize: 13, color: theme.text.muted }}>{dispId}</span>
                {entry?.name && <>{sep}<span style={{ fontSize: 14, fontWeight: 600, color: event.accent }}>{entry.name}</span></>}
              </>
          }
        </div>
      );
    }
    if ((event.type === "assigned" || event.type === "responsible") && event.responsibleIds?.length > 0) {
      return (
        <div style={{ display: "flex", flexDirection: "column", gap: 3, marginBottom: 4 }}>
          {event.responsibleIds.map(id => {
            const entry = enrich.getPerson(id);
            if (!entry) { enrich.fetchPerson(id); }
            const sep = <span style={{ color: theme.text.muted, margin: "0 5px" }}>·</span>;
            return (
              <div key={id} style={{ display: "inline-flex", alignItems: "center", flexWrap: "wrap", fontFamily: "monospace", gap: 2 }}>
                {entry?.loading
                  ? <span style={{ fontSize: 13, color: theme.text.muted, fontStyle: "italic" }}>Resolving person…</span>
                  : <>
                      <span style={{ fontSize: 13, color: theme.text.muted }}>{id}</span>
                      {entry?.name && <>{sep}<span style={{ fontSize: 14, fontWeight: 600, color: event.accent }}>{entry.name}</span></>}
                      {entry?.code && <>{sep}<span style={{ fontSize: 13, color: event.accent }}>{entry.code}</span></>}
                      {entry?.orgLevel && (
                        <>{sep}<span style={{
                          fontSize: 12,
                          color: theme.text.muted,
                          background: `${event.accent}18`,
                          border: `1px solid ${event.accent}44`,
                          borderRadius: 4,
                          padding: "1px 7px",
                          fontWeight: 500,
                        }}>🏢 {entry.orgLevel}</span></>
                      )}
                    </>
                }
              </div>
            );
          })}
        </div>
      );
    }
    // Execution stage transition: render old → new as pills + time
    if (event.type === "executionStage") {
      return (
        <div style={{ display: "flex", flexDirection: "column", gap: 4, marginBottom: 4 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
            {event.prevExecStage != null && (
              <>
                <span style={{
                  fontSize: 13, padding: "2px 8px", borderRadius: 10,
                  background: theme.bg.tertiary, color: theme.text.muted,
                  border: `1px solid ${theme.border}`, fontFamily: "monospace",
                  opacity: 0.75,
                }}>{event.prevExecStage}</span>
                <span style={{ fontSize: 14, color: theme.text.muted }}>→</span>
              </>
            )}
            <span style={{
              fontSize: 13, padding: "2px 8px", borderRadius: 10,
              background: `${event.accent}18`, color: event.accent,
              border: `1px solid ${event.accent}55`, fontFamily: "monospace", fontWeight: 700,
            }}>{event.newExecStage ?? "—"}</span>
          </div>
          <div style={{ fontSize: 12, color: theme.text.muted, fontFamily: "monospace" }}>
            🕐 {fmtDate(event.row?.occurredOn)}
          </div>
        </div>
      );
    }

    // Status transition: render old → new as pills + time
    if (event.newStatus) {
      return (
        <div style={{ display: "flex", flexDirection: "column", gap: 4, marginBottom: 4 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
            {event.prevStatus && (
              <>
                <span style={{
                  fontSize: 13, padding: "2px 8px", borderRadius: 10,
                  background: theme.bg.tertiary, color: theme.text.muted,
                  border: `1px solid ${theme.border}`, fontFamily: "monospace",
                  opacity: 0.75,
                }}>{event.prevStatus}</span>
                <span style={{ fontSize: 14, color: theme.text.muted }}>→</span>
              </>
            )}
            <span style={{
              fontSize: 13, padding: "2px 8px", borderRadius: 10,
              background: `${event.accent}18`, color: event.accent,
              border: `1px solid ${event.accent}55`, fontFamily: "monospace", fontWeight: 700,
            }}>{event.newStatus}</span>
          </div>
          <div style={{ fontSize: 12, color: theme.text.muted, fontFamily: "monospace" }}>
            🕐 {fmtDate(event.row?.occurredOn)}
          </div>
        </div>
      );
    }

    return (
      <div style={{ fontSize: 14, color: theme.text.secondary, fontFamily: "monospace", marginBottom: 4 }}>
        {event.summary}
      </div>
    );
  };

  return (
    <div>
      {gapMs !== null && <DurationPill ms={gapMs} theme={theme} />}
      <div style={{ display: "flex", gap: 0 }}>
        {/* Spine */}
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", width: 38, flexShrink: 0 }}>
          <div style={{
            width: 34, height: 34, borderRadius: "50%",
            background: `${event.accent}18`, border: `2px solid ${event.accent}`,
            display: "flex", alignItems: "center", justifyContent: "center",
            fontSize: 16, color: event.accent,
            boxShadow: `0 0 14px ${event.accent}30`,
            flexShrink: 0, zIndex: 2,
          }}>{event.icon}</div>
          {!isLast && (
            <div style={{
              width: 2, flex: 1, minHeight: 16,
              background: `linear-gradient(180deg, ${event.accent}60, ${event.accent}10)`,
              margin: "2px 0",
            }} />
          )}
        </div>

        {/* Card */}
        <div
          onClick={() => onOpen(event)}
          style={{
            flex: 1, marginLeft: 12, marginBottom: isLast ? 0 : 4,
            background: theme.bg.secondary, border: `1px solid ${theme.border}`,
            borderRadius: 10, padding: "10px 14px",
            cursor: "pointer", transition: "border-color 0.12s, background 0.12s",
          }}
          onMouseEnter={e => { e.currentTarget.style.borderColor = event.accent + "66"; e.currentTarget.style.background = event.accent + "0a"; }}
          onMouseLeave={e => { e.currentTarget.style.borderColor = theme.border;        e.currentTarget.style.background = theme.bg.secondary; }}
        >
          {/* ── Unified transition card for status / executionStage ── */}
          {(event.type !== "responsible" && event.type !== "assigned" && (event.newStatus || event.type === "executionStage" || event.type === "update")) ? (() => {
            const isStage  = event.type === "executionStage";
            const isUpdate = event.type === "update";
            const oldVal   = isStage ? event.prevExecStage  : event.prevStatus;
            const newVal   = isStage ? (event.newExecStage ?? "—") : event.newStatus;
            const typeLabel = isStage ? "Execution Stage" : isUpdate ? "Updated" : "Status";
            return (
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {/* Top row: type label + timestamp */}
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                  <span style={{
                    fontSize: 12, fontWeight: 700, textTransform: "uppercase", letterSpacing: 1.4,
                    color: event.accent, opacity: 0.85,
                  }}>{typeLabel}</span>
                  <span style={{ fontSize: 12, color: theme.text.muted, fontFamily: "monospace" }}>
                    🕐 {fmtDate(event.row.occurredOn)}
                  </span>
                </div>

                {/* Update: show each changed field as old→new row */}
                {isUpdate && event.changedFieldObjs && event.changedFieldObjs.length > 0 ? (
                  <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                    {event.changedFieldObjs.map((f, i) => {
                      const fOld = f.oldValue != null ? String(f.oldValue) : null;
                      const fNew = f.value    != null ? String(f.value)    : "—";
                      const isPersonField = f.name === "lastChangedBy";
                      const newPersonId = isPersonField && f.value != null ? String(f.value).replace(/-/g, "").toUpperCase() : null;
                      const oldPersonId = isPersonField && f.oldValue != null ? String(f.oldValue).replace(/-/g, "").toUpperCase() : null;
                      if (newPersonId) enrich.fetchPerson(newPersonId);
                      if (oldPersonId) enrich.fetchPerson(oldPersonId);
                      const newPersonEntry = newPersonId ? enrich.getPerson(newPersonId) : null;
                      const oldPersonEntry = oldPersonId ? enrich.getPerson(oldPersonId) : null;
                      return (
                        <div key={i} style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                          {/* Field name label */}
                          <span style={{ fontSize: 11, color: theme.text.muted, fontFamily: "monospace", textTransform: "uppercase", letterSpacing: 0.8 }}>{f.name}</span>
                          {/* Old → New row */}
                          <div style={{ display: "grid", gridTemplateColumns: "1fr auto 1fr", alignItems: "flex-start", gap: 6 }}>
                            <div style={{ background: theme.bg.tertiary, border: `1px solid ${theme.border}`, borderRadius: 6, padding: "4px 8px" }}>
                              <div style={{ fontSize: 13, fontFamily: "monospace", color: theme.text.muted, opacity: fOld ? 0.7 : 0.35, fontStyle: fOld ? "normal" : "italic", wordBreak: "break-word", whiteSpace: "pre-wrap", direction: "rtl", unicodeBidi: "plaintext" }}>{fOld || "—"}</div>
                              {oldPersonEntry?.name && (
                                <div style={{ fontSize: 13, fontWeight: 700, color: theme.text.muted, marginTop: 3 }}>{oldPersonEntry.name}</div>
                              )}
                              {oldPersonEntry?.loading && (
                                <div style={{ fontSize: 12, color: theme.text.muted, fontStyle: "italic", marginTop: 3 }}>resolving…</div>
                              )}
                            </div>
                            <span style={{ fontSize: 15, color: theme.text.muted, paddingTop: 4 }}>→</span>
                            <div style={{ background: `${event.accent}12`, border: `1px solid ${event.accent}44`, borderRadius: 6, padding: "4px 8px" }}>
                              <div style={{ fontSize: 13, fontFamily: "monospace", color: event.accent, fontWeight: 700, wordBreak: "break-word", whiteSpace: "pre-wrap", direction: "rtl", unicodeBidi: "plaintext" }}>{fNew}</div>
                              {newPersonEntry?.name && (
                                <div style={{ fontSize: 14, fontWeight: 700, color: event.accent, marginTop: 3 }}>{newPersonEntry.name}</div>
                              )}
                              {newPersonEntry?.loading && (
                                <div style={{ fontSize: 12, color: theme.text.muted, fontStyle: "italic", marginTop: 3 }}>resolving…</div>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : !isUpdate ? (
                  /* Status / ExecStage: single Old→New grid */
                  <div style={{
                    display: "grid",
                    gridTemplateColumns: "1fr auto 1fr",
                    alignItems: "center", gap: 8,
                  }}>
                    <div style={{
                      background: theme.bg.tertiary, border: `1px solid ${theme.border}`,
                      borderRadius: 8, padding: "8px 10px",
                    }}>
                      <div style={{ fontSize: 11, color: theme.text.muted, textTransform: "uppercase", letterSpacing: 1, marginBottom: 4 }}>Old</div>
                      <div style={{
                        fontSize: 14, fontFamily: "monospace", color: theme.text.muted,
                        
                        opacity: oldVal != null ? 0.7 : 0.35,
                        wordBreak: "break-all", fontStyle: oldVal != null ? "normal" : "italic",
                      }}>{oldVal != null ? oldVal : "—"}</div>
                    </div>
                    <span style={{ fontSize: 19, color: theme.text.muted, textAlign: "center" }}>→</span>
                    <div style={{
                      background: `${event.accent}12`, border: `1px solid ${event.accent}44`,
                      borderRadius: 8, padding: "8px 10px",
                    }}>
                      <div style={{ fontSize: 11, color: event.accent, textTransform: "uppercase", letterSpacing: 1, marginBottom: 4 }}>New</div>
                      <div style={{
                        fontSize: 14, fontFamily: "monospace", color: event.accent,
                        fontWeight: 700, wordBreak: "break-all",
                      }}>{newVal}</div>
                    </div>
                  </div>
                ) : (
                  <div style={{ fontSize: 14, color: theme.text.secondary, fontFamily: "monospace" }}>{event.summary}</div>
                )}

                {/* Footer: object + user */}
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                  {event.row.data?.objectName && (
                    <span style={{
                      fontSize: 12, padding: "1px 6px", borderRadius: 10,
                      background: `${event.accent}12`, color: event.accent,
                      border: `1px solid ${event.accent}30`, fontFamily: "monospace",
                    }}>{event.row.data.objectName}</span>
                  )}
                  {event.row.userId && (
                    <span style={{
                      display: "inline-flex", alignItems: "center",
                      fontSize: 12, padding: "1px 7px", borderRadius: 10,
                      background: theme.bg.tertiary, color: theme.text.muted,
                      border: `1px solid ${theme.border}`, fontFamily: "monospace",
                    }}>
                      👤 <UserLabel userId={event.row.userId} getUser={enrich.getUser} fetchUser={enrich.fetchUser} theme={theme} accent={event.accent} />
                    </span>
                  )}
                  <span style={{ fontSize: 12, color: theme.text.muted, marginLeft: "auto" }}>details →</span>
                </div>
              </div>
            );
          })() : (
            <>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 5 }}>
                <span style={{ fontSize: 15, fontWeight: 700, color: event.accent }}>{event.label}</span>
                <span style={{ fontSize: 12, color: theme.text.muted, fontFamily: "monospace" }}>{fmtDate(event.row.occurredOn)}</span>
              </div>

              {renderInlineSummary()}

              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                {event.row.data?.objectName && (
                  <span style={{
                    fontSize: 12, padding: "1px 6px", borderRadius: 10,
                    background: `${event.accent}12`, color: event.accent,
                    border: `1px solid ${event.accent}30`, fontFamily: "monospace",
                  }}>{event.row.data.objectName}</span>
                )}
                {event.row.userId && (
                  <span style={{
                    display: "inline-flex", alignItems: "center",
                    fontSize: 12, padding: "1px 7px", borderRadius: 10,
                    background: theme.bg.tertiary, color: theme.text.muted,
                    border: `1px solid ${theme.border}`, fontFamily: "monospace",
                  }}>
                    👤 <UserLabel
                      userId={event.row.userId}
                      getUser={enrich.getUser}
                      fetchUser={enrich.fetchUser}
                      theme={theme}
                      accent={event.accent}
                    />
                  </span>
                )}
                <span style={{ fontSize: 12, color: theme.text.muted, marginLeft: "auto", alignSelf: "center" }}>
                  details →
                </span>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── Minimap ──────────────────────────────────────────────────────────────────
function MinimapBar({ events, totalFrom, totalTo, theme }) {
  if (!totalFrom || !totalTo || totalTo <= totalFrom || events.length < 2) return null;
  const span = totalTo - totalFrom;
  return (
    <div style={{ background: theme.bg.secondary, border: `1px solid ${theme.border}`, borderRadius: 12, padding: "14px 18px", marginBottom: 20 }}>
      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 10 }}>
        <span style={{ fontSize: 12, color: theme.text.muted, textTransform: "uppercase", letterSpacing: 1.5, fontWeight: 700 }}>
          Timeline · {fmtDuration(span)}
        </span>
        <span style={{ fontSize: 12, color: theme.text.muted, fontFamily: "monospace" }}>{events.length} events</span>
      </div>
      <div style={{ position: "relative", height: 24, marginBottom: 6 }}>
        <div style={{ position: "absolute", top: "50%", left: 0, right: 0, height: 3, background: theme.bg.tertiary, borderRadius: 2, transform: "translateY(-50%)" }} />
        <div style={{ position: "absolute", top: "50%", left: 0, width: "100%", height: 3, background: "linear-gradient(90deg, #7aa2ff44, #34d39944)", borderRadius: 2, transform: "translateY(-50%)" }} />
        {events.map((ev, i) => {
          const pct = ((ev.ts - totalFrom) / span) * 100;
          return (
            <div key={i} title={`${ev.label}: ${fmtDate(ev.row.occurredOn)}`} style={{
              position: "absolute", top: "50%", left: `${pct}%`,
              transform: "translate(-50%, -50%)",
              width: 8, height: 8, borderRadius: "50%",
              background: ev.accent, border: `2px solid ${theme.bg.secondary}`,
              boxShadow: `0 0 6px ${ev.accent}66`, zIndex: 2,
            }} />
          );
        })}
      </div>
      <div style={{ display: "flex", justifyContent: "space-between" }}>
        <span style={{ fontSize: 12, color: theme.text.muted, fontFamily: "monospace" }}>{fmtDate(new Date(totalFrom).toISOString())}</span>
        <span style={{ fontSize: 12, color: theme.text.muted, fontFamily: "monospace" }}>{fmtDate(new Date(totalTo).toISOString())}</span>
      </div>
    </div>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────
export function LifeCycleView({ data, onSelectItem, theme, token, settings }) {
  const [openEvent, setOpenEvent] = useState(null);
  const [activeFilters, setActiveFilters] = useState(new Set());
  const enrich = useEnrichCache(token, settings || {});

  // Pass enrich into buildTimeline so classifyRow can read user cache for display
  // NOTE: enrich object reference changes on every cache update, which re-runs
  // buildTimeline — this is intentional: it causes event details to update
  // progressively as user names are resolved from the API.
  const events    = useMemo(() => buildTimeline(data || [], enrich), [data, enrich]);

  const stageSummary = useMemo(() => {
    const counts = {};
    for (const ev of events) {
      if (!counts[ev.type]) counts[ev.type] = { type: ev.type, label: ev.label, accent: ev.accent, count: 0 };
      counts[ev.type].count++;
    }
    return Object.values(counts);
  }, [events]);

  const filteredEvents = useMemo(() =>
    activeFilters.size === 0 ? events : events.filter(ev => activeFilters.has(ev.type)),
    [events, activeFilters]
  );

  const totalFrom = filteredEvents.length > 0 ? filteredEvents[0].ts : null;
  const totalTo   = filteredEvents.length > 0 ? filteredEvents[filteredEvents.length - 1].ts : null;

  const toggleFilter = (type) => {
    setActiveFilters(prev => {
      const next = new Set(prev);
      if (next.has(type)) next.delete(type); else next.add(type);
      return next;
    });
  };

  if (!data || data.length === 0) {
    return (
      <div style={{ textAlign: "center", padding: "60px 20px" }}>
        <div style={{ fontSize: 44, marginBottom: 12 }}>🗺</div>
        <div style={{ color: theme.text.muted, fontSize: 16 }}>No data to build lifecycle view.</div>
      </div>
    );
  }

  return (
    <div style={{ display: "flex", gap: 20, alignItems: "flex-start" }}>
      {/* ── Main timeline ── */}
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 16 }}>
          <span style={{ fontSize: 13, fontWeight: 700, textTransform: "uppercase", letterSpacing: 1.5, color: theme.text.tertiary }}>
            Ticket Lifecycle
          </span>
          <div style={{ flex: 1, height: 1, background: theme.border }} />
          <span style={{ fontSize: 13, color: theme.text.muted, fontFamily: "monospace" }}>
            {filteredEvents.length}{activeFilters.size > 0 ? `/${events.length}` : ""} events · {fmtDuration(totalTo - totalFrom) || "—"}
          </span>
        </div>

        <MinimapBar events={filteredEvents} totalFrom={totalFrom} totalTo={totalTo} theme={theme} />

        <div style={{ display: "flex", flexDirection: "column" }}>
          {filteredEvents.length === 0 && (
            <div style={{ textAlign: "center", padding: "40px 20px", color: theme.text.muted, fontSize: 14 }}>
              No events match the selected filters.
            </div>
          )}
          {filteredEvents.map((ev, i) => (
            <EventNode
              key={i}
              event={ev}
              prevTs={i > 0 ? filteredEvents[i - 1].ts : null}
              isLast={i === filteredEvents.length - 1}
              theme={theme}
              onOpen={setOpenEvent}
              enrich={enrich}
            />
          ))}
        </div>
      </div>

      {/* ── Sidebar ── */}
      <div style={{ width: 200, flexShrink: 0, display: "flex", flexDirection: "column", gap: 10 }}>
        {totalFrom && totalTo && (
          <div style={{ background: theme.bg.secondary, border: `1px solid ${theme.border}`, borderRadius: 12, padding: "14px 16px" }}>
            <div style={{ fontSize: 12, color: theme.text.muted, textTransform: "uppercase", letterSpacing: 1.5, marginBottom: 8, fontWeight: 700 }}>Total Span</div>
            <div style={{ fontSize: 19, fontWeight: 700, color: theme.text.tertiary, fontFamily: "monospace", marginBottom: 10 }}>
              {fmtDuration(totalTo - totalFrom) || "—"}
            </div>
            <div style={{ marginBottom: 6 }}>
              <div style={{ fontSize: 12, color: theme.text.muted, marginBottom: 2 }}>Started</div>
              <div style={{ fontSize: 12, color: theme.text.primary, fontFamily: "monospace" }}>{fmtDate(new Date(totalFrom).toISOString())}</div>
            </div>
            <div>
              <div style={{ fontSize: 12, color: theme.text.muted, marginBottom: 2 }}>Last Event</div>
              <div style={{ fontSize: 12, color: theme.text.primary, fontFamily: "monospace" }}>{fmtDate(new Date(totalTo).toISOString())}</div>
            </div>
            <div style={{ marginTop: 10, height: 1, background: theme.border }} />
            <div style={{ marginTop: 8, fontSize: 13, color: theme.text.muted }}>{data.length} raw event{data.length !== 1 ? "s" : ""}</div>
          </div>
        )}

        <div style={{ background: theme.bg.secondary, border: `1px solid ${theme.border}`, borderRadius: 12, padding: "14px 16px" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
            <div style={{ fontSize: 12, color: theme.text.muted, textTransform: "uppercase", letterSpacing: 1.5, fontWeight: 700 }}>Filter by Type</div>
            {activeFilters.size > 0 && (
              <button
                onClick={() => setActiveFilters(new Set())}
                style={{ fontSize: 11, color: theme.text.muted, background: "transparent", border: `1px solid ${theme.border}`, borderRadius: 6, padding: "1px 7px", cursor: "pointer" }}
              >clear</button>
            )}
          </div>
          {stageSummary.map(s => {
            const isActive = activeFilters.has(s.type);
            return (
              <div
                key={s.type}
                onClick={() => toggleFilter(s.type)}
                style={{
                  display: "flex", justifyContent: "space-between", alignItems: "center",
                  marginBottom: 6, padding: "5px 8px", borderRadius: 8, cursor: "pointer",
                  background: isActive ? `${s.accent}18` : "transparent",
                  border: `1px solid ${isActive ? s.accent + "55" : "transparent"}`,
                  transition: "all 0.12s",
                  opacity: activeFilters.size > 0 && !isActive ? 0.45 : 1,
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
                  <div style={{
                    width: 8, height: 8, borderRadius: "50%", flexShrink: 0,
                    background: isActive ? s.accent : theme.text.muted,
                    boxShadow: isActive ? `0 0 6px ${s.accent}88` : "none",
                    transition: "all 0.12s",
                  }} />
                  <span style={{ fontSize: 13, color: isActive ? s.accent : theme.text.secondary, fontWeight: isActive ? 700 : 400 }}>{s.label}</span>
                </div>
                <span style={{ fontSize: 12, fontFamily: "monospace", color: isActive ? s.accent : theme.text.muted,
                  background: isActive ? `${s.accent}22` : theme.bg.tertiary,
                  padding: "1px 6px", borderRadius: 8,
                }}>{s.count}</span>
              </div>
            );
          })}
        </div>

        <div style={{ background: theme.bg.secondary, border: `1px solid ${theme.border}`, borderRadius: 12, padding: "14px 16px" }}>
          <div style={{ fontSize: 12, color: theme.text.muted, textTransform: "uppercase", letterSpacing: 1.5, marginBottom: 8, fontWeight: 700 }}>How to Use</div>
          <div style={{ fontSize: 13, color: theme.text.muted, lineHeight: 1.6 }}>
            Events sorted oldest → newest. ⏱ pills show time between events. Click any card for full details including resolved names.
          </div>
        </div>
      </div>

      {openEvent && (
        <EventDetail event={openEvent} theme={theme} enrich={enrich} onClose={() => setOpenEvent(null)} />
      )}
    </div>
  );
}