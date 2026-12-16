const crypto = require('crypto');
const http = require('http');
const https = require('https');
const zlib = require('zlib');
const express = require('express');
const { protect, authorize } = require('../middleware/auth');
const { logAuditAction } = require('../utils/auditLogger');
const { retryFailedIndexes } = require('../services/indexRetryScheduler');

const router = express.Router();

const PROXY_PREFIX = '/api/admin/access-migration';
const PROXY_COOKIE_NAME = 'dms_access_migration';
const SESSION_TTL_MS = 30 * 60 * 1000; // 30 minutes
const UPSTREAM_TIMEOUT_MS = 5 * 60 * 1000; // 5 minutes for large Access conversions

const RUNTIME_FALLBACK_SECRET = crypto.randomBytes(32).toString('hex');

function getSigningSecret() {
  return (
    process.env.ACCESS_MIGRATION_COOKIE_SECRET ||
    process.env.JWT_SECRET ||
    RUNTIME_FALLBACK_SECRET
  );
}

function getUpstreamBaseUrl() {
  const raw = process.env.ACCESS_CONVERTER_URL || 'http://127.0.0.1:5005';
  const parsed = new URL(raw);
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('ACCESS_CONVERTER_URL must use http or https protocol');
  }
  return parsed;
}

function signProxyPayload(payload) {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

function verifyProxyCookie(cookieValue) {
  if (!cookieValue || typeof cookieValue !== 'string') return null;
  const parts = cookieValue.split('.');
  if (parts.length !== 2) return null;

  const [encoded, providedSig] = parts;
  if (!encoded || !providedSig) return null;

  const expectedSig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(encoded)
    .digest('base64url');

  const providedBuf = Buffer.from(providedSig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (providedBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(providedBuf, expectedBuf)) return null;

  try {
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
    if (
      !payload ||
      payload.role !== 'Admin' ||
      typeof payload.sub !== 'string' ||
      !payload.sub ||
      typeof payload.exp !== 'number' ||
      payload.exp <= Date.now()
    ) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

function isSameOriginBrowserRequest(req) {
  const expectedHost = String(req.headers['x-forwarded-host'] || req.headers.host || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  if (!expectedHost) return false;

  const origin = req.headers.origin;
  if (origin) {
    // "null" is sent by browsers for opaque origins (sandboxed/proxied iframes).
    // Safe to allow here: the proxy cookie is SameSite=Strict, HMAC-signed and
    // path-scoped, so it cannot be attached to genuine cross-site requests.
    if (origin.trim().toLowerCase() === 'null') {
      return true;
    }
    try {
      return new URL(origin).host.toLowerCase() === expectedHost;
    } catch {
      return false;
    }
  }

  const referer = req.headers.referer;
  if (referer) {
    try {
      return new URL(referer).host.toLowerCase() === expectedHost;
    } catch {
      return false;
    }
  }

  return true;
}

function authenticateBearerAdmin(req, res) {
  return new Promise((resolve) => {
    let settled = false;
    const done = (ok) => {
      if (settled) return;
      settled = true;
      resolve(ok);
    };

    const mockRes = {
      status() {
        return this;
      },
      json() {
        done(false);
        return this;
      },
    };

    protect(req, mockRes, (err) => {
      if (err || !req.user || req.user.role !== 'Admin') {
        done(false);
        return;
      }
      done(true);
    });
  });
}

function rewriteLocationHeader(locationValue, upstreamOrigin) {
  if (!locationValue || typeof locationValue !== 'string') return locationValue;
  const trimmed = locationValue.trim();

  if (trimmed.startsWith(`${PROXY_PREFIX}/`) || trimmed === PROXY_PREFIX) {
    return trimmed;
  }

  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return `${PROXY_PREFIX}${trimmed}`;
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.origin === upstreamOrigin) {
      return `${PROXY_PREFIX}${parsed.pathname}${parsed.search}${parsed.hash}`;
    }
  } catch {
    // Keep relative or malformed values untouched
  }

  return trimmed;
}

function rewriteHtmlDocument(html) {
  if (!html || typeof html !== 'string') return html;

  let out = html;

  if (!/<base\b/i.test(out)) {
    if (/<head\b[^>]*>/i.test(out)) {
      out = out.replace(/<head\b[^>]*>/i, (match) => `${match}<base href="${PROXY_PREFIX}/">`);
    } else {
      out = `<base href="${PROXY_PREFIX}/">${out}`;
    }
  }

  out = out.replace(
    /([\s])(action|href|src)\s*=\s*(["'])\/(?!\/|api\/admin\/access-migration(?:\/|$))([^"']*)\3/gi,
    (_match, ws, attr, quote, rest) => `${ws}${attr}=${quote}${PROXY_PREFIX}/${rest}${quote}`
  );

  // JS-side navigations / form actions / fetch calls using root-relative URLs
  // (e.g. `form.action = "/convert/..."`, `fetch("/api/...")`) are not HTML
  // attributes, so rewrite them explicitly.
  out = out.replace(
    /((?:\.action|\.href|location(?:\.href)?|window\.location|fetch\(\s*)\s*=\s*|fetch\(\s*)(["'])\/(?!\/|api\/admin\/access-migration(?:\/|$))([^"']*)\2/gi,
    (_match, pre, quote, rest) => `${pre}${quote}${PROXY_PREFIX}/${rest}${quote}`
  );

  return out;
}

function decodeHtmlBuffer(buffer, contentEncoding) {
  const enc = String(contentEncoding || '').toLowerCase();
  try {
    if (enc.includes('gzip')) {
      return zlib.gunzipSync(buffer).toString('utf8');
    }
    if (enc.includes('deflate')) {
      return zlib.inflateSync(buffer).toString('utf8');
    }
    if (enc.includes('br') && typeof zlib.brotliDecompressSync === 'function') {
      return zlib.brotliDecompressSync(buffer).toString('utf8');
    }
  } catch {
    // Fallback to raw UTF-8 decoding
  }
  return buffer.toString('utf8');
}

function buildUnavailableHtml() {
  return `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>خدمة استيراد Access غير متصلة</title>
  <style>
    body { margin: 0; font-family: system-ui, -apple-system, sans-serif; background: #f8fafc; color: #0f172a; display: flex; align-items: center; justify-content: center; min-height: 100vh; padding: 24px; }
    .card { max-width: 560px; width: 100%; background: #ffffff; border: 1px solid #cbd5e1; border-radius: 14px; padding: 28px; box-shadow: 0 4px 20px rgba(15, 23, 42, 0.06); }
    .badge { display: inline-block; background: #fef2f2; color: #b91c1c; border: 1px solid #fecaca; font-size: 12px; font-weight: 700; padding: 4px 10px; border-radius: 6px; margin-bottom: 14px; }
    h1 { margin: 0 0 10px; font-size: 20px; color: #1e293b; }
    p { margin: 0 0 12px; font-size: 14px; line-height: 1.65; color: #334155; }
    code { background: #f1f5f9; border: 1px solid #e2e8f0; border-radius: 5px; padding: 2px 6px; font-size: 13px; direction: ltr; display: inline-block; }
    .btn { margin-top: 10px; display: inline-block; background: #2c5282; color: #ffffff; border: none; border-radius: 8px; padding: 10px 18px; font-size: 14px; font-weight: 600; cursor: pointer; }
    .btn:hover { background: #234269; }
  </style>
</head>
<body>
  <div class="card">
    <div class="badge">503 — Service Unavailable</div>
    <h1>خدمة التحويل المحلية (Python / Flask) غير مشغّلة</h1>
    <p>تعذّر الاتصال بمحول قواعد بيانات Access المحلي على العنوان <code>127.0.0.1:5005</code>.</p>
    <p>Le service local de conversion Python (<code>127.0.0.1:5005</code>) n'est pas démarré ou est inaccessible.</p>
    <button class="btn" type="button" onclick="window.location.reload()">إعادة المحاولة / Réessayer</button>
  </div>
</body>
</html>`;
}

/**
 * POST /api/admin/access-migration/session
 * Issues a short-lived signed HttpOnly; SameSite=Strict cookie scoped to /api/admin/access-migration
 * for Admin users only.
 */
router.post('/session', protect, authorize('Admin'), (req, res) => {
  const payload = {
    sub: String(req.user._id),
    role: 'Admin',
    exp: Date.now() + SESSION_TTL_MS,
  };
  const signedCookie = signProxyPayload(payload);
  const isHttps = Boolean(
    req.secure ||
      String(req.headers['x-forwarded-proto'] || '')
        .split(',')[0]
        .trim()
        .toLowerCase() === 'https'
  );

  res.cookie(PROXY_COOKIE_NAME, signedCookie, {
    httpOnly: true,
    sameSite: 'strict',
    path: PROXY_PREFIX,
    maxAge: SESSION_TTL_MS,
    ...(isHttps ? { secure: true } : {}),
  });

  return res.status(200).json({ success: true });
});

/**
 * Admin-only reverse proxy for /api/admin/access-migration/* -> http://127.0.0.1:5005/*
 */
router.use(async (req, res) => {
  let authorized = false;
  let authViaCookie = false;

  const hasBearer = Boolean(
    req.headers.authorization && req.headers.authorization.startsWith('Bearer ')
  );

  if (hasBearer) {
    authorized = await authenticateBearerAdmin(req, res);
  } else {
    const cookiePayload = verifyProxyCookie(req.cookies?.[PROXY_COOKIE_NAME]);
    if (cookiePayload) {
      authorized = true;
      authViaCookie = true;
    }
  }

  if (!authorized) {
    return res.status(403).json({
      success: false,
      message: 'Forbidden: Admin privileges or valid Admin migration session required',
    });
  }

  // Defense-in-depth origin check for cookie-authenticated state-changing requests
  if (
    authViaCookie &&
    ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method.toUpperCase()) &&
    !isSameOriginBrowserRequest(req)
  ) {
    return res.status(403).json({
      success: false,
      message: 'Forbidden: Cross-origin request rejected',
    });
  }

  let targetBase;
  try {
    targetBase = getUpstreamBaseUrl();
  } catch (err) {
    return res.status(500).json({
      success: false,
      message: err.message || 'Invalid converter upstream configuration',
    });
  }

  const rawRelativeUrl = req.url || '/';
  const cleanRelativePath = '/' + rawRelativeUrl.replace(/^\/+/, '');
  const targetUrl = new URL(cleanRelativePath, targetBase.origin);

  // Strictly enforce upstream origin match
  if (targetUrl.origin !== targetBase.origin) {
    return res.status(403).json({
      success: false,
      message: 'Forbidden: Invalid upstream path',
    });
  }

  const hopByHop = new Set([
    'host',
    'connection',
    'keep-alive',
    'proxy-authenticate',
    'proxy-authorization',
    'te',
    'trailers',
    'transfer-encoding',
    'upgrade',
    'authorization',
  ]);

  const upstreamHeaders = {};
  for (const [key, value] of Object.entries(req.headers)) {
    const lower = key.toLowerCase();
    if (hopByHop.has(lower) || value === undefined) continue;
    if (lower === 'cookie') {
      const filteredCookies = String(value)
        .split(';')
        .map((part) => part.trim())
        .filter(
          (part) =>
            part &&
            !part.startsWith(`${PROXY_COOKIE_NAME}=`) &&
            !part.startsWith('token=')
        )
        .join('; ');
      if (filteredCookies) {
        upstreamHeaders[lower] = filteredCookies;
      }
      continue;
    }
    upstreamHeaders[lower] = value;
  }

  upstreamHeaders.host = targetBase.host;
  upstreamHeaders['accept-encoding'] = 'identity';
  upstreamHeaders['x-forwarded-prefix'] = PROXY_PREFIX;
  if (!upstreamHeaders['x-forwarded-host'] && req.headers.host) {
    upstreamHeaders['x-forwarded-host'] = req.headers.host;
  }
  const syncSecret = process.env.ACCESS_SYNC_SECRET ? String(process.env.ACCESS_SYNC_SECRET).trim() : '';
  if (syncSecret) {
    upstreamHeaders['x-internal-sync-token'] = syncSecret;
  }

  // Handle cases where global express.json() / express.urlencoded() already consumed the stream;
  // multipart/form-data requests remain unconsumed streams and pipe directly below.
  let preBufferedBody = null;
  if (
    req.method !== 'GET' &&
    req.method !== 'HEAD' &&
    req.readableEnded &&
    req.body !== undefined
  ) {
    const reqCt = String(req.headers['content-type'] || '').toLowerCase();
    if (reqCt.includes('application/json')) {
      preBufferedBody = Buffer.from(JSON.stringify(req.body), 'utf8');
      delete upstreamHeaders['transfer-encoding'];
      upstreamHeaders['content-length'] = String(preBufferedBody.length);
    } else if (reqCt.includes('application/x-www-form-urlencoded')) {
      const params = new URLSearchParams();
      if (req.body && typeof req.body === 'object') {
        for (const [k, v] of Object.entries(req.body)) {
          if (Array.isArray(v)) {
            for (const item of v) params.append(k, String(item));
          } else if (v !== undefined && v !== null) {
            params.append(k, String(v));
          }
        }
      }
      preBufferedBody = Buffer.from(params.toString(), 'utf8');
      delete upstreamHeaders['transfer-encoding'];
      upstreamHeaders['content-length'] = String(preBufferedBody.length);
    }
  }

  const client = targetUrl.protocol === 'https:' ? https : http;

  const proxyReq = client.request(
    targetUrl,
    {
      method: req.method,
      headers: upstreamHeaders,
      timeout: UPSTREAM_TIMEOUT_MS,
    },
    (proxyRes) => {
      const responseHeaders = {};
      for (const [key, value] of Object.entries(proxyRes.headers)) {
        const lower = key.toLowerCase();
        if (lower === 'x-frame-options' || lower === 'transfer-encoding' || value === undefined) {
          continue;
        }
        if (lower === 'location') {
          responseHeaders[lower] = rewriteLocationHeader(String(value), targetBase.origin);
          continue;
        }
        if (lower === 'set-cookie') {
          const cookies = Array.isArray(value) ? value : [value];
          responseHeaders[lower] = cookies.map((c) =>
            String(c).replace(/Path=\/([^;]*)/gi, `Path=${PROXY_PREFIX}/$1`)
          );
          continue;
        }
        responseHeaders[lower] = value;
      }

      const contentType = String(proxyRes.headers['content-type'] || '').toLowerCase();
      const isHtml = contentType.includes('text/html');

      if (!isHtml) {
        res.writeHead(proxyRes.statusCode || 200, responseHeaders);
        proxyRes.pipe(res);
        return;
      }

      const chunks = [];
      proxyRes.on('data', (chunk) => chunks.push(chunk));
      proxyRes.on('end', () => {
        if (res.headersSent) return;
        const rawBuf = Buffer.concat(chunks);
        const decodedHtml = decodeHtmlBuffer(rawBuf, proxyRes.headers['content-encoding']);
        const rewrittenHtml = rewriteHtmlDocument(decodedHtml);
        const outBuf = Buffer.from(rewrittenHtml, 'utf8');

        delete responseHeaders['content-encoding'];
        responseHeaders['content-length'] = String(outBuf.length);
        res.writeHead(proxyRes.statusCode || 200, responseHeaders);
        res.end(outBuf);
      });
      proxyRes.on('error', () => {
        if (!res.headersSent) {
          res.status(502).json({
            success: false,
            message: 'Error reading response from local Python converter service (127.0.0.1:5005)',
          });
        }
      });
    }
  );

  proxyReq.on('timeout', () => {
    proxyReq.destroy(new Error('Upstream converter timeout'));
  });

  proxyReq.on('error', (err) => {
    if (res.headersSent) return;

    const isUnavailable =
      err.code === 'ECONNREFUSED' ||
      err.code === 'ECONNRESET' ||
      err.code === 'ENOTFOUND' ||
      err.code === 'EHOSTUNREACH';

    const status = isUnavailable ? 503 : 503;
    const acceptHeader = String(req.headers.accept || '').toLowerCase();
    const wantsHtml =
      acceptHeader.includes('text/html') && !acceptHeader.includes('application/json');

    if (wantsHtml) {
      return res.status(status).type('text/html; charset=utf-8').send(buildUnavailableHtml());
    }

    return res.status(status).json({
      success: false,
      code: 'ACCESS_CONVERTER_UNAVAILABLE',
      message:
        "Le service local de conversion Python (127.0.0.1:5005) n'est pas démarré ou est inaccessible.",
    });
  });

  req.on('aborted', () => {
    proxyReq.destroy();
  });

  if (preBufferedBody !== null) {
    proxyReq.end(preBufferedBody);
  } else if (req.method === 'GET' || req.method === 'HEAD') {
    proxyReq.end();
  } else {
    req.pipe(proxyReq);
  }
});

/**
 * Admin-only scheduled Access <-> MongoDB sync endpoints.
 * Mounted separately at /api/access-migration in server.js so these routes are
 * never intercepted by the iframe reverse proxy above.
 * All requests are forwarded to the local Flask converter (127.0.0.1:5005)
 * with the shared X-Access-Sync-Secret header.
 */
const syncRouter = express.Router();

const SYNC_UPSTREAM_TIMEOUT_MS = 15000;
// Larger uploads (.mdb/.accdb) need a longer upstream timeout.
const SYNC_UPLOAD_TIMEOUT_MS = 10 * 60 * 1000;
// Delay before kicking off the semantic-indexer catch-up so the async Flask
// sync cycle has time to write the freshly synced documents.
const SYNC_INDEX_CATCHUP_DELAY_MS = 45 * 1000;

function getSyncUpstreamUrl(pathname) {
  const base = getUpstreamBaseUrl(); // ACCESS_CONVERTER_URL, default http://127.0.0.1:5005
  const url = new URL(pathname, base.origin);
  if (url.origin !== base.origin) {
    throw new Error('Invalid sync upstream path');
  }
  return url;
}

function getSyncSecretHeader() {
  const secret = process.env.ACCESS_SYNC_SECRET ? String(process.env.ACCESS_SYNC_SECRET).trim() : '';
  return secret ? { 'x-access-sync-secret': secret } : {};
}

function proxySyncRequest({ req, res, method, pathname, body }) {
  return new Promise((resolve) => {
    let targetUrl;
    try {
      targetUrl = getSyncUpstreamUrl(pathname);
    } catch (err) {
      res.status(500).json({ success: false, message: err.message || 'Invalid sync upstream configuration' });
      return resolve();
    }

    const client = targetUrl.protocol === 'https:' ? https : http;
    const payload = body !== undefined ? JSON.stringify(body) : null;

    const headers = {
      accept: 'application/json',
      host: targetUrl.host,
      ...getSyncSecretHeader(),
    };
    if (payload !== null) {
      headers['content-type'] = 'application/json';
      headers['content-length'] = Buffer.byteLength(payload);
    }

    const proxyReq = client.request(
      targetUrl,
      { method, headers, timeout: SYNC_UPSTREAM_TIMEOUT_MS },
      (proxyRes) => {
        let data = '';
        proxyRes.on('data', (chunk) => (data += chunk));
        proxyRes.on('end', () => {
          let jsonData;
          try {
            jsonData = JSON.parse(data);
          } catch {
            jsonData = { success: false, message: 'Invalid JSON response from converter' };
          }
          res.status(proxyRes.statusCode || 200).json(jsonData);
          resolve({ statusCode: proxyRes.statusCode || 200, body: jsonData });
        });
      }
    );

    proxyReq.on('timeout', () => {
      proxyReq.destroy(new Error('Sync upstream timeout'));
    });

    proxyReq.on('error', (err) => {
      if (res.headersSent) return resolve();
      res.status(502).json({
        success: false,
        code: 'ACCESS_CONVERTER_UNAVAILABLE',
        message: 'Le service local de synchronisation Access (127.0.0.1:5005) est indisponible.',
        error: err.message,
      });
      resolve();
    });

    if (payload !== null) proxyReq.write(payload);
    proxyReq.end();
  });
}

function scheduleSemanticIndexCatchUp() {
  setTimeout(() => {
    retryFailedIndexes({ limit: 250 })
      .then((result) => {
        console.log('[AccessSync] Semantic index catch-up finished:', result && result.status);
      })
      .catch((err) => {
        console.error('[AccessSync] Semantic index catch-up failed:', err && err.message);
      });
  }, SYNC_INDEX_CATCHUP_DELAY_MS);
}

/**
 * GET /api/access-migration/sync/status
 */
syncRouter.get('/sync/status', protect, authorize('Admin'), async (req, res) => {
  try {
    await proxySyncRequest({ req, res, method: 'GET', pathname: '/api/sync/status' });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message || 'Internal server error' });
  }
});

/**
 * POST /api/access-migration/sync/config
 * Body: { enabled: boolean, mdbPath: string, intervalSeconds: number >= 30 }
 */
syncRouter.post('/sync/config', protect, authorize('Admin'), async (req, res) => {
  try {
    const { enabled, mdbPath, intervalSeconds } = req.body || {};

    if (typeof enabled !== 'boolean') {
      return res.status(400).json({ success: false, message: 'enabled must be a boolean' });
    }
    if (typeof mdbPath !== 'string' || !mdbPath.trim()) {
      return res.status(400).json({ success: false, message: 'mdbPath must be a non-empty string' });
    }
    if (mdbPath.includes('..')) {
      return res.status(400).json({ success: false, message: 'mdbPath must not contain path traversal (..)' });
    }
    const interval = Number(intervalSeconds);
    if (!Number.isFinite(interval) || interval < 30) {
      return res.status(400).json({ success: false, message: 'intervalSeconds must be a number >= 30' });
    }

    const result = await proxySyncRequest({
      req,
      res,
      method: 'POST',
      pathname: '/api/sync/config',
      body: { enabled, mdbPath: mdbPath.trim(), intervalSeconds: interval },
    });

    if (result && result.statusCode && result.statusCode < 300) {
      const auditAction = enabled ? 'ACCESS_SYNC_ENABLED' : 'ACCESS_SYNC_DISABLED';
      await logAuditAction(
        auditAction,
        'system',
        'access-sync',
        req.user._id,
        { username: req.user.username, role: req.user.role },
        { mdbPath: mdbPath.trim(), intervalSeconds: interval },
        req.ip
      ).catch(() => {});
    }
  } catch (err) {
    if (!res.headersSent) {
      res.status(500).json({ success: false, message: err.message || 'Internal server error' });
    }
  }
});

/**
 * GET /api/access-migration/sync/browse?dir=...
 * Proxies directory listing to the Flask converter's secure file browser.
 */
syncRouter.get('/sync/browse', protect, authorize('Admin'), async (req, res) => {
  try {
    const dir = typeof req.query.dir === 'string' ? req.query.dir : '';
    const qs = dir ? `?dir=${encodeURIComponent(dir)}` : '';
    await proxySyncRequest({ req, res, method: 'GET', pathname: `/api/sync/browse${qs}` });
  } catch (err) {
    if (!res.headersSent) {
      res.status(500).json({ success: false, message: err.message || 'Internal server error' });
    }
  }
});

/**
 * Streams a multipart .mdb/.accdb upload to the Flask converter.
 * The upstream response (small JSON) is piped back to the client.
 */
function proxySyncUpload(req, res) {
  return new Promise((resolve) => {
    let targetUrl;
    try {
      targetUrl = getSyncUpstreamUrl('/api/sync/upload');
    } catch (err) {
      res.status(500).json({ success: false, message: err.message || 'Invalid sync upstream configuration' });
      return resolve();
    }

    const contentType = String(req.headers['content-type'] || '');
    if (!contentType.toLowerCase().includes('multipart/form-data')) {
      res.status(400).json({ success: false, message: 'Expected a multipart/form-data file upload' });
      return resolve();
    }

    const client = targetUrl.protocol === 'https:' ? https : http;
    const headers = {
      accept: 'application/json',
      host: targetUrl.host,
      'content-type': contentType,
      ...getSyncSecretHeader(),
    };
    // Forward content-length when present; otherwise Node uses chunked encoding.
    const contentLength = req.headers['content-length'];
    if (contentLength) {
      headers['content-length'] = contentLength;
    }

    const proxyReq = client.request(
      targetUrl,
      { method: 'POST', headers, timeout: SYNC_UPLOAD_TIMEOUT_MS },
      (proxyRes) => {
        const responseHeaders = {};
        for (const [key, value] of Object.entries(proxyRes.headers)) {
          const lower = key.toLowerCase();
          if (lower === 'transfer-encoding' || lower === 'connection' || value === undefined) continue;
          responseHeaders[lower] = value;
        }
        res.writeHead(proxyRes.statusCode || 200, responseHeaders);
        proxyRes.pipe(res);
        proxyRes.on('end', () => resolve({ statusCode: proxyRes.statusCode || 200 }));
        proxyRes.on('error', () => {
          if (!res.headersSent) {
            res.status(502).json({
              success: false,
              code: 'ACCESS_CONVERTER_UNAVAILABLE',
              message: 'Erreur lors de la lecture de la réponse du convertisseur Access.',
            });
          }
          resolve();
        });
      }
    );

    proxyReq.on('timeout', () => {
      proxyReq.destroy(new Error('Sync upload upstream timeout'));
    });

    proxyReq.on('error', (err) => {
      if (res.headersSent) return resolve();
      res.status(502).json({
        success: false,
        code: 'ACCESS_CONVERTER_UNAVAILABLE',
        message: 'Le service local de synchronisation Access (127.0.0.1:5005) est indisponible.',
        error: err.message,
      });
      resolve();
    });

    req.on('aborted', () => {
      proxyReq.destroy();
    });

    req.pipe(proxyReq);
  });
}

/**
 * POST /api/access-migration/sync/upload
 * Multipart file field: "file" (.mdb / .accdb)
 */
syncRouter.post('/sync/upload', protect, authorize('Admin'), async (req, res) => {
  try {
    await proxySyncUpload(req, res);
  } catch (err) {
    if (!res.headersSent) {
      res.status(500).json({ success: false, message: err.message || 'Internal server error' });
    }
  }
});

/**
 * POST /api/access-migration/sync/run-now
 */
syncRouter.post('/sync/run-now', protect, authorize('Admin'), async (req, res) => {
  try {
    const result = await proxySyncRequest({
      req,
      res,
      method: 'POST',
      pathname: '/api/sync/run-now',
    });

    if (result && result.statusCode && result.statusCode < 300) {
      await logAuditAction(
        'ACCESS_SYNC_MANUAL_RUN',
        'system',
        'access-sync',
        req.user._id,
        { username: req.user.username, role: req.user.role },
        {},
        req.ip
      ).catch(() => {});

      // Kick off the semantic-indexer catch-up so freshly synced records get embedded.
      scheduleSemanticIndexCatchUp();
    }
  } catch (err) {
    if (!res.headersSent) {
      res.status(500).json({ success: false, message: err.message || 'Internal server error' });
    }
  }
});

module.exports = router;
module.exports.syncRouter = syncRouter;
