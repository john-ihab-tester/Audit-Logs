import { loadSettings } from "./helpers.js";

/* ─── API Constants ─── */
export const PROXY_URL = "/proxy";
export const API_BASE =
  "https://eu.fsm.cloud.sap/cloud-audit-logs-service/api/audit/v2/audit-logs";
export const PRIORITY_COLS = [
  "userId",
  "data.objectName",
  "data.operation",
  "occurredOn",
  "clientId",
];

/* ─── Search Types Configuration ─── */
export const SEARCH_TYPES = [
  {
    key: "ticket",
    label: "Ticket",
    icon: "🎫",
    fields: [
      {
        key: "scExternalId",
        label: "Service Call External ID",
        placeholder: "e.g. 7779771",
      },
      {
        key: "scCode",
        label: "Service Call Code",
        placeholder: "e.g. 2930297",
      },
      {
        key: "activityCode",
        label: "Activity Code",
        placeholder: "e.g. 1731860",
      },
    ],
    resolveObjectId: async (token, values) => {
      const scExtId = values.scExternalId && values.scExternalId.trim();
      const scCode = values.scCode && values.scCode.trim();
      const actCode = values.activityCode && values.activityCode.trim();
      if (!scExtId && !scCode && !actCode)
        throw new Error(
          "Provide at least one of: Service Call External ID, Service Call Code, or Activity Code.",
        );

      // If Activity Code given, resolve Activity directly — takes priority over SC fields
      if (actCode) {
        const { accountId, companyId, clientId } = loadSettings();
        const actUrl = `https://eu.fsm.cloud.sap/api/data/v4/Activity?dtos=Activity.43&query=${encodeURIComponent(`code="${actCode}"`)}`;
        const actRes = await fetch("/proxy-sc", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ token, url: actUrl, accountId, companyId, clientId }),
        });
        if (!actRes.ok) {
          const t = await actRes.text();
          throw new Error(`Activity lookup failed: HTTP ${actRes.status} — ${t.slice(0, 200)}`);
        }
        const actJson = await actRes.json();
        const act = actJson.data && actJson.data[0] && actJson.data[0].activity;
        if (!act)
          throw new Error("No Activity found for the given Activity Code.");

        // Fetch Material data linked to this activity ID
        let materialData = null;
        try {
          const matUrl = `https://eu.fsm.cloud.sap/api/data/v4/Material?dtos=Material.22&query=${encodeURIComponent(`object.objectId="${act.id}"`)}`;
          const matRes = await fetch("/proxy-sc", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ token, url: matUrl, accountId, companyId, clientId }),
          });
          if (matRes.ok) {
            const matJson = await matRes.json();
            materialData = matJson.data || [];

            // Batch-fetch Item names for all materials that have an item reference
            const itemIds = [];
            materialData.forEach((entry) => {
              const m = entry.material || entry;
              const itemId = m.item?.objectId || (typeof m.item === "string" ? m.item : null);
              if (itemId && !itemIds.includes(itemId)) itemIds.push(itemId);
            });

            if (itemIds.length > 0) {
              try {
                const itemQuery = itemIds.map((id) => `id="${id}"`).join(" OR ");
                const itemUrl = `https://eu.fsm.cloud.sap/api/data/v4/Item?dtos=Item.24&query=${encodeURIComponent(itemQuery)}`;
                const itemRes = await fetch("/proxy-sc", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ token, url: itemUrl, accountId, companyId, clientId }),
                });
                if (itemRes.ok) {
                  const itemJson = await itemRes.json();
                  const itemMap = {};
                  (itemJson.data || []).forEach((entry) => {
                    const it = entry.item || entry;
                    if (it.id) itemMap[it.id] = it;
                  });
                  // Attach resolved item info to each material entry
                  materialData = materialData.map((entry) => {
                    const m = entry.material || entry;
                    const itemId = m.item?.objectId || (typeof m.item === "string" ? m.item : null);
                    const resolvedItem = itemId ? itemMap[itemId] : null;
                    const enriched = { ...m, _resolvedItem: resolvedItem || null };
                    return entry.material ? { ...entry, material: enriched } : enriched;
                  });
                }
              } catch (_) {
                // Item name fetch is best-effort
              }
            }
          }
        } catch (_) {
          // Material fetch is best-effort; don't block activity audit log search
        }

        const meta = {
          "Activity ID": act.id,
          "Activity Code": act.code || "—",
        };

        if (materialData && materialData.length > 0) {
          meta["Materials Found"] = String(materialData.length);
        } else if (materialData !== null) {
          meta["Materials"] = "None linked to this activity";
        }

        return {
          objectId: act.id,
          meta,
          _activityMaterials: materialData,
        };
      }

      // SC identifier flow
      if (scExtId || scCode) {
        const { accountId, companyId, clientId } = loadSettings();
        const scQuery = scExtId ? `externalId="${scExtId}"` : `code="${scCode}"`;
        const scUrl = `https://eu.fsm.cloud.sap/api/data/v4/ServiceCall?dtos=ServiceCall.27&query=${encodeURIComponent(scQuery)}`;
        const scRes = await fetch("/proxy-sc", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ token, url: scUrl, accountId, companyId, clientId }),
        });
        if (!scRes.ok) {
          const t = await scRes.text();
          throw new Error(`Service Call lookup failed: HTTP ${scRes.status} — ${t.slice(0, 200)}`);
        }
        const scJson = await scRes.json();
        const sc = scJson.data && scJson.data[0] && scJson.data[0].serviceCall;
        if (!sc)
          throw new Error(
            `No Service Call found for ${scExtId ? `externalId "${scExtId}"` : `code "${scCode}"`}`,
          );
        return {
          objectId: sc.id,
          meta: {
            "SC External ID": sc.externalId || "—",
            "SC Code": sc.code || "—",
            "SC ID": sc.id,
          },
        };
      }

      throw new Error("Provide at least one valid identifier.");
    },
  },
  {
    key: "person",
    label: "Person (Unified)",
    icon: "👤",
    fields: [
      { key: "userName", label: "User Name", placeholder: "e.g. 30229" },
    ],
    skipDates: true,
    resolveObjectId: async (token, values) => {
      const userName = values.userName && values.userName.trim();
      if (!userName) throw new Error("Please enter a User Name.");
      const { accountId, companyId, clientId } = loadSettings();
      const url = `https://eu.fsm.cloud.sap/api/data/v4/UnifiedPerson?dtos=UnifiedPerson.13&query=${encodeURIComponent(`userName="${userName}"`)}`;
      const res = await fetch("/proxy-sc", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, url, accountId, companyId, clientId }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
      const person = json.data && json.data[0] && json.data[0].unifiedPerson;
      if (!person)
        throw new Error(`No person found for userName "${userName}".`);
      return {
        objectId: person.id,
        meta: {
          "Person ID": person.id,
          "User Name": person.userName || "—",
          "Full Name": (`${person.firstName || ""} ${person.lastName || ""}`).trim() || "—",
          Email: person.emailAddress || "—",
          Code: person.code || "—",
          Status: person.inactive ? "Inactive" : "Active",
        },
      };
    },
  },
  {
    key: "material",
    label: "Material",
    icon: "📦",
    fields: [
      { key: "code", label: "Code", placeholder: "e.g. 000000000400028565" },
    ],
    resolveObjectId: async (token, values) => {
      const code = values.code && values.code.trim();
      if (!code) throw new Error("Please enter a Material code.");
      const { accountId, companyId, clientId } = loadSettings();

      const itemUrl =
        `https://eu.fsm.cloud.sap/api/data/v4/Item?dtos=Item.24` +
        `&query=${encodeURIComponent(`code="${code}"`)}`;
      const itemRes = await fetch("/proxy-sc", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, url: itemUrl, accountId, companyId, clientId }),
      });
      const itemJson = await itemRes.json();
      if (!itemRes.ok) throw new Error(itemJson.error || `HTTP ${itemRes.status}`);
      const item = itemJson.data && itemJson.data[0] && itemJson.data[0].item;
      if (!item) throw new Error(`No Item found for code "${code}".`);
      const itemId = item.id;

      const matUrl =
        `https://eu.fsm.cloud.sap/api/data/v4/Material?dtos=Material.22` +
        `&query=${encodeURIComponent(`item="${itemId}"`)}`;
      const matRes = await fetch("/proxy-sc", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, url: matUrl, accountId, companyId, clientId }),
      });
      const matJson = await matRes.json();
      if (!matRes.ok) throw new Error(matJson.error || `HTTP ${matRes.status}`);
      const material = matJson.data && matJson.data[0] && matJson.data[0].material;
      if (!material) throw new Error(`No Material found for Item id "${itemId}".`);

      return {
        objectId: material.id,
        meta: {
          "Material ID": material.id,
          "Item Code": code,
          "Item Name": item.name || "—",
          "Item ID": itemId,
          "Unit Price": material.unitPrice
            ? `${material.unitPrice.amount} ${material.unitPrice.currency}`
            : "—",
          Quantity: material.quantity != null ? String(material.quantity) : "—",
          Status: material.syncStatus || "—",
        },
      };
    },
  },
  {
    key: "userSettings",
    label: "User Settings",
    icon: "⚙️",
    fields: [
      { key: "userName", label: "Username", placeholder: "e.g. 001030929659" },
    ],
    skipDates: true,
    resolveObjectId: async (token, values) => {
      const userName = values.userName && values.userName.trim();
      if (!userName) throw new Error("Please enter a Username.");
      const { accountId, clientId } = loadSettings();

      const userUrl = `https://eu.fsm.cloud.sap/api/user/v1/users?account=fresh.com_P1&name=${encodeURIComponent(userName)}`;
      const userRes = await fetch("/proxy-us", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, url: userUrl, accountId, clientId }),
      });
      const userJson = await userRes.json();
      if (!userRes.ok)
        throw new Error(userJson.error || `User lookup HTTP ${userRes.status}`);

      const userRecord = userJson.content && userJson.content[0];
      if (!userRecord)
        throw new Error(`No user found for username "${userName}".`);

      const userId = userRecord.id;
      const fullName =
        (`${userRecord.firstName || ""} ${userRecord.lastName || ""}`).trim() || "—";

      const auditUrl = `https://eu.fsm.cloud.sap/cloud-audit-logs-service/api/audit/v2/audit-logs?objectName=UserSettings&userId=${userId}`;
      const auditRes = await fetch("/proxy-us", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, url: auditUrl, accountId, clientId }),
      });
      const auditJson = await auditRes.json();
      if (!auditRes.ok)
        throw new Error(auditJson.error || `Audit lookup HTTP ${auditRes.status}`);

      const content = (
        auditJson.content || (Array.isArray(auditJson) ? auditJson : [])
      ).map((item) => item._source || item);

      return {
        objectId: String(userId),
        meta: {
          "User ID": String(userId),
          Username: userRecord.name || userName,
          "Full Name": fullName,
          Email: userRecord.email || "—",
          Phone: userRecord.phone || "—",
          Active: userRecord.active ? "Yes" : "No",
        },
        _directData: {
          content,
          totalElements: auditJson.totalElements || content.length,
          totalPages: auditJson.totalPages || 1,
        },
      };
    },
  },
  {
    key: "address",
    label: "Address",
    icon: "📍",
    fields: [
      { key: "id", label: "Address ID", placeholder: "e.g. A1B2C3D4E5F6…" },
    ],
    resolveObjectId: async (token, values) => {
      const addressId = values.id && values.id.trim();
      if (!addressId) throw new Error("Please enter an Address ID.");
      const { accountId, companyId, clientId } = loadSettings();
      const url = `https://eu.fsm.cloud.sap/api/data/v4/Address/${addressId}?dtos=Address.22`;
      const res = await fetch("/proxy-sc", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, url, accountId, companyId, clientId }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
      const address = json.data && json.data[0] && json.data[0].address;
      if (!address) throw new Error(`No Address found for ID "${addressId}".`);
      return {
        objectId: address.id,
        meta: {
          "Address ID": address.id,
          Street: address.street || "—",
          City: address.city || "—",
          Country: address.country || "—",
          latitude: address.location.latitude || "—",
          longitude: address.location.longitude || "—",
        },
      };
    },
  },
  {
    key: "businessPartner",
    label: "Business Partner",
    icon: "🤝",
    fields: [
      {
        key: "id",
        label: "ID",
        placeholder: "e.g. E9BC3C00E0C6498A9074C8CD6AF36A5C",
      },
      {
        key: "code",
        label: "Code",
        placeholder: "e.g. 3932010",
      },
    ],
    skipDates: true,
    resolveObjectId: async (token, values) => {
      const bpId = values.id && values.id.trim();
      const bpCode = values.code && values.code.trim();
      if (!bpId && !bpCode)
        throw new Error("Please enter a Business Partner ID or Code.");
      const { accountId, companyId, clientId } = loadSettings();

      let bp;
      if (bpId) {
        // Direct lookup by ID
        const url = `https://eu.fsm.cloud.sap/api/data/v4/BusinessPartner/${bpId}?dtos=BusinessPartner.25`;
        const res = await fetch("/proxy-sc", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ token, url, accountId, companyId, clientId }),
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
        bp = json.data && json.data[0] && json.data[0].businessPartner;
        if (!bp) throw new Error(`No Business Partner found for ID "${bpId}".`);
      } else {
        // Lookup by code
        const url =
          `https://eu.fsm.cloud.sap/api/data/v4/BusinessPartner?dtos=BusinessPartner.25` +
          `&query=${encodeURIComponent(`code="${bpCode}"`)}`;
        const res = await fetch("/proxy-sc", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ token, url, accountId, companyId, clientId }),
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
        bp = json.data && json.data[0] && json.data[0].businessPartner;
        if (!bp) throw new Error(`No Business Partner found for code "${bpCode}".`);
      }

      return {
        objectId: bp.id,
        meta: {
          "BP ID": bp.id,
          "BP Code": bp.code || "—",
          Name: bp.name || "—",
          Type: bp.type || "—",
          Status: bp.inactive ? "Inactive" : "Active",
        },
      };
    },
  },
];