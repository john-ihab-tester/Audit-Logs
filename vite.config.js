import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import https from 'https';
import http from 'http';
import { URL } from 'url';

/* ─── shared helpers ─── */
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

/* ─── Vite plugin: inline proxy middleware ─── */
const inlineProxy = {
  name: 'fsm-inline-proxy',
  configureServer(server) {
    server.middlewares.use(async (req, res, next) => {
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
      if (req.method === 'OPTIONS') { res.writeHead(200); res.end(); return; }
      if (req.method !== 'POST') { next(); return; }

      const url = req.url;

      try {
        /* ── /proxy-login ── */
        if (url === '/proxy-login') {
          const body = JSON.parse(await readBody(req));
          const { username, password, authorization } = body;
          if (!username || !password || !authorization) {
            send(res, 400, { error: 'username, password and authorization are required' }); return;
          }
          const form = new URLSearchParams({ grant_type: 'password', username, password }).toString();
          const result = await proxyFetch('POST', 'https://eu.fsm.cloud.sap/api/oauth2/v1/token', {
            'Content-Type': 'application/x-www-form-urlencoded',
            'Content-Length': Buffer.byteLength(form),
            'Authorization': authorization,
            'User-Agent': 'Audit Log Viewer',
          }, form);
          let parsed;
          try { parsed = JSON.parse(result.text); } catch { parsed = { raw: result.text }; }
          if (result.status >= 200 && result.status < 300 && parsed.access_token) {
            send(res, 200, { access_token: parsed.access_token, token_type: parsed.token_type, expires_in: parsed.expires_in });
          } else {
            send(res, 401, { error: parsed.error_description || parsed.error || parsed.raw || `OAuth2 failed (HTTP ${result.status})` });
          }
          return;
        }

        /* ── /proxy ── */
        if (url === '/proxy') {
          const { token, apiUrl, pageNumber = 0, pageSize = 25, fromDate, toDate, objectId, objectName, userId, accountId, companyId, clientId } = JSON.parse(await readBody(req));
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
          if (result.status < 200 || result.status >= 300) { send(res, result.status, { error: `API returned ${result.status}: ${result.text.slice(0, 300)}` }); return; }
          const json = JSON.parse(result.text);
          const content = (json.content || (Array.isArray(json) ? json : [])).map((item) => item._source || item);
          send(res, 200, { content, totalElements: json.totalElements ?? content.length, totalPages: json.totalPages ?? 1, number: json.number ?? pageNumber, size: json.size ?? pageSize });
          return;
        }

        /* ── /proxy-sc ── */
        if (url === '/proxy-sc') {
          const { token, url: apiUrl, accountId, companyId, clientId } = JSON.parse(await readBody(req));
          if (!token || !apiUrl) { send(res, 400, { error: 'Missing token or url' }); return; }
          const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', 'X-Client-Version': '1.0', 'User-Agent': 'Audit Log Viewer' };
          if (accountId) headers['X-Account-ID'] = accountId;
          if (companyId) headers['X-Company-ID'] = companyId;
          if (clientId)  headers['X-Client-ID']  = clientId;
          const result = await proxyFetch('GET', apiUrl, headers, null);
          if (result.status < 200 || result.status >= 300) { send(res, result.status, { error: `ServiceCall API returned ${result.status}: ${result.text.slice(0, 300)}` }); return; }
          send(res, 200, JSON.parse(result.text));
          return;
        }

        /* ── /proxy-us ── */
        if (url === '/proxy-us') {
          const { token, url: apiUrl, accountId, clientId } = JSON.parse(await readBody(req));
          if (!token || !apiUrl) { send(res, 400, { error: 'Missing token or url' }); return; }
          const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', 'X-Client-Version': '1.0', 'User-Agent': 'Audit Log Viewer' };
          if (accountId) headers['X-Account-ID'] = accountId;
          if (clientId)  headers['X-Client-ID']  = clientId;
          const result = await proxyFetch('GET', apiUrl, headers, null);
          if (result.status < 200 || result.status >= 300) { send(res, result.status, { error: `API returned ${result.status}: ${result.text.slice(0, 300)}` }); return; }
          send(res, 200, JSON.parse(result.text));
          return;
        }

        /* ── /proxy-generic ── */
        if (url === '/proxy-generic') {
          const { token, method, url: apiUrl, body: reqBody, accountId, companyId, clientId } = JSON.parse(await readBody(req));
          if (!token || !method || !apiUrl) { send(res, 400, { error: 'Missing token, method, or url' }); return; }
          const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', 'X-Client-Version': '1.0', 'User-Agent': 'Audit Log Viewer' };
          if (accountId) headers['X-Account-ID'] = accountId;
          if (companyId) headers['X-Company-ID'] = companyId;
          headers['X-Client-ID'] = clientId || '';
          const bodyStr = reqBody ? JSON.stringify(reqBody) : undefined;
          if (bodyStr) headers['Content-Length'] = Buffer.byteLength(bodyStr);
          const result = await proxyFetch(method, apiUrl, headers, bodyStr);
          if (result.status < 200 || result.status >= 300) { send(res, result.status, { error: `API returned ${result.status}: ${result.text.slice(0, 300)}` }); return; }
          let parsed;
          try { parsed = JSON.parse(result.text); } catch { parsed = { success: true, text: result.text }; }
          send(res, 200, parsed);
          return;
        }

        next();

      } catch (err) {
        // Catch any unhandled error (network failure, JSON parse error, etc.)
        // and return it as a proper JSON error instead of an empty response
        console.error('[proxy error]', err.message);
        send(res, 500, { error: `Proxy error: ${err.message}` });
      }
    });
  },
};

export default defineConfig({
  plugins: [react(), inlineProxy],
  server: { port: 5173 },
});