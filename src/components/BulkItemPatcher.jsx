import { useState } from "react";
import { loadSettings } from "../utils/helpers.js";

export function BulkItemPatcher({ token, theme }) {
    const [itemIds, setItemIds] = useState("");
    const [patchBody, setPatchBody] = useState("");
    const [isProcessing, setIsProcessing] = useState(false);
    const [results, setResults] = useState([]);
    const [showResults, setShowResults] = useState(false);

    const handlePatchAll = async () => {
        const ids = itemIds
            .split(/[\n,;]/)
            .map((id) => id.trim())
            .map((id) => id.replace(/^["']|["']$/g, "")) // Remove surrounding quotes
            .filter((id) => id.length > 0);

        if (ids.length === 0) {
            alert("Please enter at least one Item ID");
            return;
        }

        const body = patchBody.trim();
        if (!body) {
            alert("Please enter a request body (JSON)");
            return;
        }

        let parsed;
        try {
            parsed = JSON.parse(body);
        } catch (e) {
            alert(`Invalid JSON: ${e.message}`);
            return;
        }

        const settings = loadSettings();
        if (!settings.clientId) {
            alert("⚠️ Client ID is required but not set in Settings. Go to Settings and save your Client ID first.");
            return;
        }

        setIsProcessing(true);
        setResults([]);
        setShowResults(true);

        const batchResults = [];

        for (const itemId of ids) {
            try {
                const url = `https://eu.fsm.cloud.sap/api/data/v4/Item/${itemId}?dtos=Item.24&forceUpdate=true`;
                const response = await fetch("/proxy-generic", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        token,
                        method: "PATCH",
                        url,
                        body: parsed,
                        accountId: settings.accountId || undefined,
                        companyId: settings.companyId || undefined,
                        clientId: settings.clientId || undefined,
                    }),
                });

                const result = await response.json();

                if (response.ok) {
                    batchResults.push({
                        id: itemId,
                        status: "success",
                        message: "✓ Patched successfully",
                    });
                } else {
                    batchResults.push({
                        id: itemId,
                        status: "error",
                        message: `✕ ${result.error || `HTTP ${response.status}`}`,
                    });
                }
            } catch (e) {
                batchResults.push({
                    id: itemId,
                    status: "error",
                    message: `✕ ${e.message}`,
                });
            }
        }

        setResults(batchResults);
        setIsProcessing(false);
    };

    const successCount = results.filter((r) => r.status === "success").length;
    const errorCount = results.filter((r) => r.status === "error").length;

    return (
        <div
            style={{
                background: theme.bg.secondary,
                border: `1px solid ${theme.border}`,
                borderRadius: 14,
                padding: 28,
                marginBottom: 20,
            }}
        >
            <div style={{ marginBottom: 20, paddingBottom: 12, borderBottom: `1px solid ${theme.border}` }}>
                <div style={{ fontSize: 15, fontWeight: 700, color: theme.text.primary, marginBottom: 4 }}>
                    🔧 Bulk Item Patcher
                </div>
                <div style={{ fontSize: 12, color: theme.text.muted }}>
                    Patch multiple items with a single PATCH request. Enter item IDs (one per line or comma-separated) and a JSON body.
                </div>
            </div>

            {/* Item IDs Input */}
            <div style={{ marginBottom: 18 }}>
                <label
                    style={{
                        fontSize: 11,
                        color: theme.text.muted,
                        textTransform: "uppercase",
                        letterSpacing: 1.5,
                        fontFamily: "monospace",
                        display: "block",
                        marginBottom: 8,
                    }}
                >
                    Item IDs (one per line or comma-separated)
                </label>
                <textarea
                    value={itemIds}
                    onChange={(e) => setItemIds(e.target.value)}
                    placeholder="e.g.&#10;ABC123&#10;ABC124&#10;ABC125"
                    rows={5}
                    style={{
                        width: "100%",
                        boxSizing: "border-box",
                        background: theme.bg.tertiary,
                        border: `1px solid ${theme.border}`,
                        borderRadius: 8,
                        padding: "12px 14px",
                        color: theme.text.tertiary,
                        fontSize: 12,
                        fontFamily: "monospace",
                        resize: "vertical",
                        outline: "none",
                    }}
                />
            </div>

            {/* Request Body Input */}
            <div style={{ marginBottom: 18 }}>
                <label
                    style={{
                        fontSize: 11,
                        color: theme.text.muted,
                        textTransform: "uppercase",
                        letterSpacing: 1.5,
                        fontFamily: "monospace",
                        display: "block",
                        marginBottom: 8,
                    }}
                >
                    Request Body (JSON)
                </label>
                <textarea
                    value={patchBody}
                    onChange={(e) => setPatchBody(e.target.value)}
                    placeholder={'{\n  "status": "Completed",\n  "notes": "Bulk update"\n}'}
                    rows={4}
                    style={{
                        width: "100%",
                        boxSizing: "border-box",
                        background: theme.bg.tertiary,
                        border: `1px solid ${theme.border}`,
                        borderRadius: 8,
                        padding: "12px 14px",
                        color: theme.text.tertiary,
                        fontSize: 12,
                        fontFamily: "monospace",
                        resize: "vertical",
                        outline: "none",
                    }}
                />
            </div>

            {/* Action Button */}
            <div style={{ display: "flex", gap: 12, marginBottom: showResults ? 20 : 0, alignItems: "center", flexWrap: "wrap" }}>
                <button
                    onClick={handlePatchAll}
                    disabled={isProcessing || !token || itemIds.trim().length === 0 || patchBody.trim().length === 0 || !loadSettings().clientId}
                    style={{
                        border: `1px solid ${theme.text.tertiary}`,
                        background: `${theme.text.tertiary}11`,
                        color: theme.text.tertiary,
                        borderRadius: 8,
                        padding: "10px 20px",
                        cursor: isProcessing ? "default" : "pointer",
                        fontSize: 14,
                        fontWeight: 600,
                        fontFamily: "monospace",
                        opacity: isProcessing || !token || itemIds.trim().length === 0 || patchBody.trim().length === 0 || !loadSettings().clientId ? 0.6 : 1,
                        display: "flex",
                        alignItems: "center",
                        gap: 6,
                    }}
                >
                    {isProcessing ? (
                        <>
                            <span
                                style={{
                                    width: 11,
                                    height: 11,
                                    border: `2px solid ${theme.text.tertiary}44`,
                                    borderTop: `2px solid ${theme.text.tertiary}`,
                                    borderRadius: "50%",
                                    display: "inline-block",
                                    animation: "spin 0.7s linear infinite",
                                }}
                            />{" "}
                            Processing...
                        </>
                    ) : (
                        <>⚡ Patch All ({itemIds.split(/[\n,;]/).filter((id) => id.trim().length > 0).length})</>
                    )}
                </button>
                {!loadSettings().clientId && (
                    <span style={{ fontSize: 12, color: theme.text.error, fontFamily: "monospace" }}>
                        ⚠️ Client ID required in Settings
                    </span>
                )}
            </div>

            {/* Results Section */}
            {showResults && results.length > 0 && (
                <div
                    style={{
                        background: theme.bg.tertiary,
                        border: `1px solid ${theme.border}`,
                        borderRadius: 8,
                        padding: 16,
                        marginBottom: 0,
                    }}
                >
                    <div style={{ display: "flex", gap: 20, marginBottom: 14, paddingBottom: 12, borderBottom: `1px solid ${theme.border}` }}>
                        <div>
                            <span
                                style={{
                                    fontSize: 10,
                                    color: theme.text.muted,
                                    textTransform: "uppercase",
                                    letterSpacing: 1,
                                    marginRight: 6,
                                }}
                            >
                                Total:
                            </span>
                            <span style={{ color: theme.text.tertiary, fontWeight: 700, fontFamily: "monospace" }}>
                                {results.length}
                            </span>
                        </div>
                        <div>
                            <span
                                style={{
                                    fontSize: 10,
                                    color: theme.text.muted,
                                    textTransform: "uppercase",
                                    letterSpacing: 1,
                                    marginRight: 6,
                                }}
                            >
                                Success:
                            </span>
                            <span style={{ color: theme.text.success, fontWeight: 700, fontFamily: "monospace" }}>
                                {successCount}
                            </span>
                        </div>
                        <div>
                            <span
                                style={{
                                    fontSize: 10,
                                    color: theme.text.muted,
                                    textTransform: "uppercase",
                                    letterSpacing: 1,
                                    marginRight: 6,
                                }}
                            >
                                Errors:
                            </span>
                            <span style={{ color: theme.text.error, fontWeight: 700, fontFamily: "monospace" }}>
                                {errorCount}
                            </span>
                        </div>
                    </div>

                    <div style={{ maxHeight: 300, overflowY: "auto" }}>
                        {results.map((result, idx) => (
                            <div
                                key={idx}
                                style={{
                                    display: "flex",
                                    alignItems: "center",
                                    gap: 12,
                                    padding: "8px 10px",
                                    borderBottom: idx < results.length - 1 ? `1px solid ${theme.border}` : "none",
                                    fontSize: 12,
                                    fontFamily: "monospace",
                                }}
                            >
                                <span
                                    style={{
                                        color: result.status === "success" ? theme.text.success : theme.text.error,
                                        fontWeight: 600,
                                        minWidth: 40,
                                    }}
                                >
                                    {result.status === "success" ? "✓" : "✕"}
                                </span>
                                <span style={{ color: theme.text.secondary, flex: 1 }}>
                                    <span style={{ color: theme.text.tertiary, fontWeight: 600 }}>{result.id}</span>
                                    {" — "}
                                    {result.message}
                                </span>
                            </div>
                        ))}
                    </div>

                    <button
                        onClick={() => setShowResults(false)}
                        style={{
                            border: `1px solid ${theme.border}`,
                            background: "transparent",
                            color: theme.text.muted,
                            borderRadius: 6,
                            padding: "6px 12px",
                            cursor: "pointer",
                            fontSize: 11,
                            fontFamily: "monospace",
                            marginTop: 12,
                        }}
                    >
                        Hide Results
                    </button>
                </div>
            )}
        </div>
    );
}
