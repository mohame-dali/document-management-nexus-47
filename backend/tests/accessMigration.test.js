'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const path = require('node:path');
const express = require('express');
const cookieParser = require('cookie-parser');
const jwt = require('jsonwebtoken');

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'access_migration_test_secret_2026';

const BACKEND_ROOT = path.resolve(__dirname, '..');
const mongoose = require(require.resolve('mongoose', { paths: [BACKEND_ROOT] }));
const User = require('../models/User');
const accessMigrationRouter = require('../routes/accessMigration');

function createChainableQuery(resolvedValue) {
  const query = {
    populate() {
      return query;
    },
    select() {
      return query;
    },
    limit() {
      return query;
    },
    lean() {
      return Promise.resolve(resolvedValue);
    },
    then(onFulfilled, onRejected) {
      return Promise.resolve(resolvedValue).then(onFulfilled, onRejected);
    },
    catch(onRejected) {
      return Promise.resolve(resolvedValue).catch(onRejected);
    },
  };
  return query;
}

const ADMIN_ID = 'a'.repeat(24);
const USER_ID = 'b'.repeat(24);

const usersDb = {
  [ADMIN_ID]: {
    _id: ADMIN_ID,
    id: ADMIN_ID,
    username: 'sysadmin',
    role: 'Admin',
    isActive: true,
    isDeleted: false,
    departments: [],
    activeDepartment: null,
  },
  [USER_ID]: {
    _id: USER_ID,
    id: USER_ID,
    username: 'regular_user',
    role: 'User',
    isActive: true,
    isDeleted: false,
    departments: [],
    activeDepartment: null,
  },
};

function makeToken(userId) {
  return jwt.sign({ id: userId }, process.env.JWT_SECRET, { expiresIn: '1h' });
}

test('accessMigration proxy enforces Admin RBAC, issues scoped cookie, rewrites HTML/redirects, streams multipart, and handles 503', async () => {
  const originalReadyStateDescriptor = Object.getOwnPropertyDescriptor(
    mongoose.connection,
    'readyState'
  );
  const originalFindById = User.findById;

  Object.defineProperty(mongoose.connection, 'readyState', {
    configurable: true,
    get: () => 1,
  });
  User.findById = (id) => createChainableQuery(usersDb[String(id)] || null);

  // Mock local Python/Flask Access converter upstream server
  let lastUpstreamReq = null;
  const upstreamServer = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const body = Buffer.concat(chunks);
      lastUpstreamReq = {
        method: req.method,
        url: req.url,
        headers: req.headers,
        body,
      };

      if (req.url === '/' || req.url.startsWith('/?')) {
        res.writeHead(200, {
          'Content-Type': 'text/html; charset=utf-8',
          'X-Frame-Options': 'DENY',
        });
        res.end(
          '<!doctype html><html><head><title>Converter</title></head><body>' +
            '<link rel="stylesheet" href="/static/app.css" />' +
            '<script src="/static/app.js"></script>' +
            '<a href="//cdn.example.com/lib.js">CDN</a>' +
            '<form action="/upload" method="post" enctype="multipart/form-data"></form>' +
            '<a href="/status">Status</a>' +
            '</body></html>'
        );
        return;
      }

      if (req.url.startsWith('/redirect-test')) {
        res.writeHead(302, { Location: '/done?ok=1' });
        res.end();
        return;
      }

      if (req.url.startsWith('/upload')) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            contentType: req.headers['content-type'],
            receivedBytes: body.length,
            bodyText: body.toString('utf8'),
          })
        );
        return;
      }

      if (req.url.startsWith('/json-echo')) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(body);
        return;
      }

      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Not found' }));
    });
  });

  await new Promise((resolve) => upstreamServer.listen(0, '127.0.0.1', resolve));
  const upstreamAddr = upstreamServer.address();
  process.env.ACCESS_CONVERTER_URL = `http://127.0.0.1:${upstreamAddr.port}`;

  // Mount DMS Express app with global json/urlencoded/cookieParser like server.ts
  const app = express();
  app.use(express.json({ limit: '50mb' }));
  app.use(express.urlencoded({ extended: true, limit: '50mb' }));
  app.use(cookieParser());
  app.use('/api/admin/access-migration', accessMigrationRouter);

  const dmsServer = http.createServer(app);
  await new Promise((resolve) => dmsServer.listen(0, '127.0.0.1', resolve));
  const dmsAddr = dmsServer.address();
  const baseUrl = `http://127.0.0.1:${dmsAddr.port}`;

  try {
    const adminToken = makeToken(ADMIN_ID);
    const userToken = makeToken(USER_ID);

    // 1. Unauthenticated / non-Admin session creation rejected
    const unauthSession = await fetch(`${baseUrl}/api/admin/access-migration/session`, {
      method: 'POST',
    });
    assert.equal(unauthSession.status, 401);

    const userSession = await fetch(`${baseUrl}/api/admin/access-migration/session`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${userToken}` },
    });
    assert.equal(userSession.status, 403);

    // 2. Unauthenticated / tampered / non-Admin proxy requests return 403 Forbidden
    const noAuthProxy = await fetch(`${baseUrl}/api/admin/access-migration/`);
    assert.equal(noAuthProxy.status, 403);

    const userProxy = await fetch(`${baseUrl}/api/admin/access-migration/`, {
      headers: { Authorization: `Bearer ${userToken}` },
    });
    assert.equal(userProxy.status, 403);

    const badCookieProxy = await fetch(`${baseUrl}/api/admin/access-migration/`, {
      headers: { Cookie: 'dms_access_migration=tampered.signature' },
    });
    assert.equal(badCookieProxy.status, 403);

    // 3. Admin session endpoint issues signed HttpOnly; SameSite=Strict; Path=/api/admin/access-migration cookie
    const adminSessionRes = await fetch(`${baseUrl}/api/admin/access-migration/session`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(adminSessionRes.status, 200);
    const sessionJson = await adminSessionRes.json();
    assert.deepEqual(sessionJson, { success: true });

    const setCookieHeader = adminSessionRes.headers.get('set-cookie') || '';
    assert.match(setCookieHeader, /dms_access_migration=/);
    assert.match(setCookieHeader, /HttpOnly/i);
    assert.match(setCookieHeader, /SameSite=Strict/i);
    assert.match(setCookieHeader, /Path=\/api\/admin\/access-migration/i);

    const cookiePair = setCookieHeader.split(';')[0];

    // 4. HTML proxy request with valid cookie injects <base> & rewrites root-relative attributes
    const htmlRes = await fetch(`${baseUrl}/api/admin/access-migration/?lang=ar`, {
      headers: { Cookie: cookiePair },
    });
    assert.equal(htmlRes.status, 200);
    assert.equal(htmlRes.headers.get('x-frame-options'), null);
    const htmlText = await htmlRes.text();
    assert.match(htmlText, /<head><base href="\/api\/admin\/access-migration\/">/);
    assert.match(htmlText, /href="\/api\/admin\/access-migration\/static\/app\.css"/);
    assert.match(htmlText, /src="\/api\/admin\/access-migration\/static\/app\.js"/);
    assert.match(htmlText, /action="\/api\/admin\/access-migration\/upload"/);
    assert.match(htmlText, /href="\/api\/admin\/access-migration\/status"/);
    assert.match(htmlText, /href="\/\/cdn\.example\.com\/lib\.js"/);
    assert.equal(lastUpstreamReq.url, '/?lang=ar');
    // Internal DMS cookie should not leak to Flask
    assert.equal(lastUpstreamReq.headers.cookie || '', '');

    // 5. Redirect Location: /... rewritten to /api/admin/access-migration/...
    const redirectRes = await fetch(`${baseUrl}/api/admin/access-migration/redirect-test`, {
      headers: { Cookie: cookiePair },
      redirect: 'manual',
    });
    assert.equal(redirectRes.status, 302);
    assert.equal(
      redirectRes.headers.get('location'),
      '/api/admin/access-migration/done?ok=1'
    );

    // 6. Multipart file upload stream & boundary preserved verbatim
    const boundary = '----WebKitFormBoundaryAccessTest123';
    const multipartPayload =
      `--${boundary}\r\n` +
      `Content-Disposition: form-data; name="mdb"; filename="archive.mdb"\r\n` +
      `Content-Type: application/octet-stream\r\n\r\n` +
      `RAW_ACCESS_BYTES_12345\r\n` +
      `--${boundary}--\r\n`;

    const uploadRes = await fetch(`${baseUrl}/api/admin/access-migration/upload`, {
      method: 'POST',
      headers: {
        Cookie: cookiePair,
        'Content-Type': `multipart/form-data; boundary=${boundary}`,
      },
      body: multipartPayload,
    });
    assert.equal(uploadRes.status, 200);
    const uploadJson = await uploadRes.json();
    assert.equal(uploadJson.contentType, `multipart/form-data; boundary=${boundary}`);
    assert.ok(uploadJson.bodyText.includes('RAW_ACCESS_BYTES_12345'));

    // 7. JSON POST works via Bearer token even when global express.json() ran
    const jsonRes = await fetch(`${baseUrl}/api/admin/access-migration/json-echo`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ table: 'CourrierEntrant', dryRun: true }),
    });
    assert.equal(jsonRes.status, 200);
    assert.deepEqual(await jsonRes.json(), { table: 'CourrierEntrant', dryRun: true });

    // 8. When Python service is unreachable (ECONNREFUSED), return clean 503
    await new Promise((resolve) => upstreamServer.close(resolve));
    const downJsonRes = await fetch(`${baseUrl}/api/admin/access-migration/status`, {
      headers: {
        Cookie: cookiePair,
        Accept: 'application/json',
      },
    });
    assert.equal(downJsonRes.status, 503);
    const downPayload = await downJsonRes.json();
    assert.equal(downPayload.success, false);
    assert.match(downPayload.message, /127\.0\.0\.1:5005/);

    const downHtmlRes = await fetch(`${baseUrl}/api/admin/access-migration/`, {
      headers: {
        Cookie: cookiePair,
        Accept: 'text/html',
      },
    });
    assert.equal(downHtmlRes.status, 503);
    const downHtml = await downHtmlRes.text();
    assert.match(downHtml, /127\.0\.0\.1:5005/);
  } finally {
    delete process.env.ACCESS_CONVERTER_URL;
    if (originalReadyStateDescriptor) {
      Object.defineProperty(mongoose.connection, 'readyState', originalReadyStateDescriptor);
    }
    User.findById = originalFindById;
    await new Promise((resolve) => dmsServer.close(resolve));
    try {
      await new Promise((resolve) => upstreamServer.close(resolve));
    } catch {
      // already closed
    }
  }
});
