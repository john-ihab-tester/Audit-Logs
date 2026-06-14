/**
 * server.js — Production proxy server for SAP FSM Audit Log Viewer
 *
 * Replaces the Vite dev-only `inlineProxy` plugin from vite.config.js.
 * Run with:  node server.js
 *
 * Serves:
 *   • Static built files from ./dist  (output of `vite build`)
 *   • All /proxy-* API routes that forward to SAP FSM cloud APIs
 *
 * Environment variables (optional — defaults shown):
 *   PORT=3000          HTTP port to listen on
 */

import http from 'http';
import https from 'https';
import fs from 'fs';
import path from 'path';
import { URL, fileURLToPath } from 'url';

const PORT = process.env.PORT || 3000;
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST_DIR = path.join(__dirname, 'dist');

/* ─── MIME types for static file serving ─── */
const MIME = {
  '.html': 'text/html',
  '.js':   'application/javascript',
  '.mjs':  'application/javascript',
  '.css':  'text/css',
  '.svg':  'image/svg+xml',
  '.png':  'image/png',
  '.ico':  'image/x-icon',
  '.json': 'application/json',
  '.woff': 'font/woff',
  '.woff2':'font/woff2',
  '.ttf':  'font/ttf',
};

/* ─── Shared helpers (ported from vite.config.js) ─── */

function proxyFetch(method, url, headers, bodyStr) {
  return new Promise((resolve, reject) => {
    const parsed = new URL(url);
    const protocol = parsed.protocol === 'https:' ? https : http;
    const options = {
      hostname: parsed.hostname,
      port: parsed.port || (parsed.protocol === 'https:' ? 443 : 80),
      path: parsed.pathname + parsed.search,
      method: method.toUpperCase(),
      headers,
    };
    const req = protocol.request(options, (res) => {
      let data = '';
      res.on('data', (c) => { data += c; });
      res.on('end', () => resolve({ status: res.statusCode, text: data }));
    });
    req.on('error', reject);
    if (bodyStr) req.write(bodyStr);
    req.end();
  });
}

function readBody(req) {
  return new Promise((resolve) => {
    let s = '';
    req.on('data', (c) => { s += c.toString(); });
    req.on('end', () => resolve(s));
  });
}

function send(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(body);
}

/* ─── Proxy route handlers ─── */

async function handleProxyLogin(req, res) {
  const body = JSON.parse(await readBody(req));
  const { username, password, authorization } = body;
  if (!username || !password || !authorization) {
    send(res, 400, { error: 'username, password and authorization are required' });
    return;
  }
  const form = new URLSearchParams({ grant_type: 'password', username, password }).toString();
  const result = await proxyFetch(
    'POST',
    'https://eu.fsm.cloud.sap/api/oauth2/v1/token',
    {
      'Content-Type': 'application/x-www-form-urlencoded',
      'Content-Length': Buffer.byteLength(form),
      'Authorization': authorization,
      'User-Agent': 'Audit Log Viewer',
    },
    form,
  );
  let parsed;
  try { parsed = JSON.parse(result.text); } catch { parsed = { raw: result.text }; }
  if (result.status >= 200 && result.status < 300 && parsed.access_token) {
    send(res, 200, {
      access_token: parsed.access_token,
      token_type: parsed.token_type,
      expires_in: parsed.expires_in,
    });
  } else {
    send(res, 401, {
      error: parsed.error_description || parsed.error || parsed.raw || `OAuth2 failed (HTTP ${result.status})`,
    });
  }
}

async function handleProxy(req, res) {
  const {
    token, apiUrl, pageNumber = 0, pageSize = 25,
    fromDate, toDate, objectId, objectName, userId,
    accountId, companyId, clientId,
  } = JSON.parse(await readBody(req));

  if (!token || !apiUrl) { send(res, 400, { error: 'Missing token or apiUrl' }); return; }

  const target = new URL(apiUrl);
  if (fromDate)   target.searchParams.set('fromDate',   fromDate);
  if (toDate)     target.searchParams.set('toDate',     toDate);
  if (objectName) target.searchParams.set('objectName', objectName);
  if (objectId)   target.searchParams.set('objectId',   `id:${objectId}`);
  if (userId)     target.searchParams.set('userId',     userId);
  target.searchParams.set('pageNumber', String(pageNumber));
  target.searchParams.set('pageSize',   String(pageSize));

  const headers = { Authorization: `Bearer ${token}`, 'User-Agent': 'Audit Log Viewer' };
  if (accountId) headers['X-Account-ID'] = accountId;
  if (companyId) headers['X-Company-ID'] = companyId;
  if (clientId)  headers['X-Client-ID']  = clientId;

  const result = await proxyFetch('GET', target.toString(), headers, null);
  if (result.status < 200 || result.status >= 300) {
    send(res, result.status, { error: `API returned ${result.status}: ${result.text.slice(0, 300)}` });
    return;
  }
  const json = JSON.parse(result.text);
  const content = (json.content || (Array.isArray(json) ? json : [])).map((item) => item._source || item);
  send(res, 200, {
    content,
    totalElements: json.totalElements ?? content.length,
    totalPages:    json.totalPages ?? 1,
    number:        json.number ?? pageNumber,
    size:          json.size ?? pageSize,
  });
}

async function handleProxySc(req, res) {
  const { token, url: apiUrl, accountId, companyId, clientId } = JSON.parse(await readBody(req));
  if (!token || !apiUrl) { send(res, 400, { error: 'Missing token or url' }); return; }

  const headers = {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
    'X-Client-Version': '1.0',
    'User-Agent': 'Audit Log Viewer',
  };
  if (accountId) headers['X-Account-ID'] = accountId;
  if (companyId) headers['X-Company-ID'] = companyId;
  if (clientId)  headers['X-Client-ID']  = clientId;

  const result = await proxyFetch('GET', apiUrl, headers, null);
  if (result.status < 200 || result.status >= 300) {
    send(res, result.status, { error: `ServiceCall API returned ${result.status}: ${result.text.slice(0, 300)}` });
    return;
  }
  send(res, 200, JSON.parse(result.text));
}

async function handleProxyUs(req, res) {
  // UserSettings: intentionally no X-Company-ID
  const { token, url: apiUrl, accountId, clientId } = JSON.parse(await readBody(req));
  if (!token || !apiUrl) { send(res, 400, { error: 'Missing token or url' }); return; }

  const headers = {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
    'X-Client-Version': '1.0',
    'User-Agent': 'Audit Log Viewer',
  };
  if (accountId) headers['X-Account-ID'] = accountId;
  if (clientId)  headers['X-Client-ID']  = clientId;

  const result = await proxyFetch('GET', apiUrl, headers, null);
  if (result.status < 200 || result.status >= 300) {
    send(res, result.status, { error: `API returned ${result.status}: ${result.text.slice(0, 300)}` });
    return;
  }
  send(res, 200, JSON.parse(result.text));
}

async function handleProxyGeneric(req, res) {
  const {
    token, method, url: apiUrl, body: reqBody,
    accountId, companyId, clientId,
  } = JSON.parse(await readBody(req));

  if (!token || !method || !apiUrl) {
    send(res, 400, { error: 'Missing token, method, or url' });
    return;
  }

  const headers = {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
    'X-Client-Version': '1.0',
    'User-Agent': 'Audit Log Viewer',
  };
  if (accountId) headers['X-Account-ID'] = accountId;
  if (companyId) headers['X-Company-ID'] = companyId;
  headers['X-Client-ID'] = clientId || '';

  const bodyStr = reqBody ? JSON.stringify(reqBody) : undefined;
  if (bodyStr) headers['Content-Length'] = Buffer.byteLength(bodyStr);

  const result = await proxyFetch(method, apiUrl, headers, bodyStr);
  if (result.status < 200 || result.status >= 300) {
    send(res, result.status, { error: `API returned ${result.status}: ${result.text.slice(0, 300)}` });
    return;
  }
  let parsed;
  try { parsed = JSON.parse(result.text); } catch { parsed = { success: true, text: result.text }; }
  send(res, 200, parsed);
}

/* ─── Static file server ─── */

function serveStatic(req, res) {
  // SPA fallback: any non-asset path → index.html
  let filePath = path.join(DIST_DIR, req.url === '/' ? 'index.html' : req.url);
  const ext = path.extname(filePath);

  // If no extension or file doesn't exist, fall back to index.html (client-side routing)
  if (!ext || !fs.existsSync(filePath)) {
    filePath = path.join(DIST_DIR, 'index.html');
  }

  const mimeType = MIME[path.extname(filePath)] || 'application/octet-stream';
  const content = fs.readFileSync(filePath);
  res.writeHead(200, { 'Content-Type': mimeType });
  res.end(content);
}

/* ─── Main HTTP server ─── */

const server = http.createServer(async (req, res) => {
  // CORS headers (for development / mixed setups)
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

  if (req.method === 'OPTIONS') {
    res.writeHead(200);
    res.end();
    return;
  }

  try {
    // ── Proxy routes (POST only) ──
    if (req.method === 'POST') {
      if (req.url === '/proxy-login')   { await handleProxyLogin(req, res);   return; }
      if (req.url === '/proxy')         { await handleProxy(req, res);         return; }
      if (req.url === '/proxy-sc')      { await handleProxySc(req, res);       return; }
      if (req.url === '/proxy-us')      { await handleProxyUs(req, res);       return; }
      if (req.url === '/proxy-generic') { await handleProxyGeneric(req, res);  return; }
    }

    // ── Static files ──
    serveStatic(req, res);

  } catch (err) {
    console.error('Server error:', err);
    send(res, 500, { error: err.message });
  }
});

server.listen(PORT, () => {
  console.log(`✅  Audit Log Viewer running on http://localhost:${PORT}`);
  console.log(`   Serving static files from: ${DIST_DIR}`);
});