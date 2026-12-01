'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const express = require('express');
const cookieParser = require('cookie-parser');
const jwt = require('jsonwebtoken');

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'user_photo_upload_test_secret_2026';
process.env.CLAMAV_ENABLED = 'false';

const TEST_TEMP_ROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'dms-user-photo-test-'));
const TEST_UPLOAD_ROOT = path.join(TEST_TEMP_ROOT, 'uploads');
fs.mkdirSync(path.join(TEST_UPLOAD_ROOT, 'usersphoto'), { recursive: true });
fs.mkdirSync(path.join(TEST_UPLOAD_ROOT, 'attachments'), { recursive: true });
process.env.UPLOAD_PATH = TEST_UPLOAD_ROOT;
process.env.UPLOAD_DIR = TEST_UPLOAD_ROOT;

const BACKEND_ROOT = path.resolve(__dirname, '..');
const mongoose = require(require.resolve('mongoose', { paths: [BACKEND_ROOT] }));
const User = require('../models/User');
const AuditLog = require('../models/AuditLog');
const errorHandler = require('../middleware/error');

function createChainableQuery(resolvedValue) {
  const query = {
    populate() { return query; },
    select() { return query; },
    lean() { return Promise.resolve(resolvedValue); },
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
const OTHER_USER_ID = 'c'.repeat(24);
const DEPT_ID = '1'.repeat(24);

// Minimal valid 1x1 PNG buffer
const VALID_PNG_BYTES = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082',
  'hex'
);

const usersDb = {
  [ADMIN_ID]: {
    _id: ADMIN_ID,
    id: ADMIN_ID,
    username: 'admin_avatar',
    role: 'Admin',
    isActive: true,
    isDeleted: false,
    photo: '',
    departments: [{ _id: DEPT_ID, name: 'Direction' }],
    activeDepartment: { _id: DEPT_ID, name: 'Direction' },
  },
  [USER_ID]: {
    _id: USER_ID,
    id: USER_ID,
    username: 'user_avatar',
    role: 'User',
    isActive: true,
    isDeleted: false,
    photo: '',
    departments: [{ _id: DEPT_ID, name: 'Direction' }],
    activeDepartment: { _id: DEPT_ID, name: 'Direction' },
  },
  [OTHER_USER_ID]: {
    _id: OTHER_USER_ID,
    id: OTHER_USER_ID,
    username: 'other_avatar',
    role: 'User',
    isActive: true,
    isDeleted: false,
    photo: '',
    departments: [{ _id: DEPT_ID, name: 'Direction' }],
    activeDepartment: { _id: DEPT_ID, name: 'Direction' },
  },
};

const originals = {
  readyStateDescriptor: Object.getOwnPropertyDescriptor(mongoose.connection, 'readyState'),
  userFindById: User.findById,
  userFindOne: User.findOne,
  userFindByIdAndUpdate: User.findByIdAndUpdate,
  auditCreate: AuditLog.create,
};

let server;
let baseUrl;

function signToken(id) {
  return jwt.sign({ id }, process.env.JWT_SECRET, { expiresIn: '1h' });
}

test.before(async () => {
  Object.defineProperty(mongoose.connection, 'readyState', {
    configurable: true,
    get: () => 1,
  });

  User.findById = (id) => createChainableQuery(usersDb[String(id)] || null);
  User.findOne = (query) => {
    const id = query?._id ? String(query._id) : null;
    return createChainableQuery(id ? usersDb[id] || null : null);
  };
  User.findByIdAndUpdate = (id, updateData) => {
    const key = String(id);
    if (!usersDb[key]) return createChainableQuery(null);
    usersDb[key] = { ...usersDb[key], ...updateData };
    return createChainableQuery(usersDb[key]);
  };
  AuditLog.create = async (doc) => doc;

  const app = express();
  app.use(express.json());
  app.use(cookieParser());

  app.use('/uploads/attachments', (_req, res) => {
    res.status(403).json({ success: false, message: 'Accès direct refusé' });
  });
  app.use('/uploads/usersphoto', express.static(path.join(TEST_UPLOAD_ROOT, 'usersphoto'), { index: false }));

  app.use('/api/users', require('../routes/users'));
  app.use(errorHandler);

  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

test.after(async () => {
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
  if (originals.readyStateDescriptor) {
    Object.defineProperty(mongoose.connection, 'readyState', originals.readyStateDescriptor);
  }
  User.findById = originals.userFindById;
  User.findOne = originals.userFindOne;
  User.findByIdAndUpdate = originals.userFindByIdAndUpdate;
  AuditLog.create = originals.auditCreate;

  fs.rmSync(TEST_TEMP_ROOT, { recursive: true, force: true });
});

test('PUT /api/users/:id/photo saves valid PNG, serves it statically, and replaces old photo safely', async () => {
  const userToken = signToken(USER_ID);

  // 1. First upload
  const form1 = new FormData();
  form1.append('photo', new Blob([VALID_PNG_BYTES], { type: 'image/png' }), 'avatar1.png');

  const res1 = await fetch(`${baseUrl}/api/users/${USER_ID}/photo`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${userToken}` },
    body: form1,
  });

  assert.equal(res1.status, 200);
  const body1 = await res1.json();
  assert.equal(body1.success, true);
  assert.match(body1.data.photo, /^\/uploads\/usersphoto\/user-.*\.png$/);

  const firstFilename = path.basename(body1.data.photo);
  const firstDiskPath = path.join(TEST_UPLOAD_ROOT, 'usersphoto', firstFilename);
  assert.equal(fs.existsSync(firstDiskPath), true, 'First uploaded photo must exist on disk');

  // Verify browser <img> GET on /uploads/usersphoto/<filename> succeeds
  const imgRes = await fetch(`${baseUrl}${body1.data.photo}`);
  assert.equal(imgRes.status, 200);
  const imgBytes = Buffer.from(await imgRes.arrayBuffer());
  assert.deepEqual(imgBytes, VALID_PNG_BYTES);

  // 2. Second upload replaces first photo safely
  const form2 = new FormData();
  form2.append('photo', new Blob([VALID_PNG_BYTES], { type: 'image/png' }), 'avatar2.png');

  const res2 = await fetch(`${baseUrl}/api/users/${USER_ID}/photo`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${userToken}` },
    body: form2,
  });

  assert.equal(res2.status, 200);
  const body2 = await res2.json();
  assert.equal(body2.success, true);
  assert.notEqual(body2.data.photo, body1.data.photo);
  assert.equal(fs.existsSync(firstDiskPath), false, 'Old photo inside usersphoto must be removed');
});

test('PUT /api/users/:id/photo blocks path traversal deletion outside usersphoto', async () => {
  const adminToken = signToken(ADMIN_ID);
  const outsideFile = path.join(TEST_UPLOAD_ROOT, 'attachments', 'keep-me.txt');
  fs.writeFileSync(outsideFile, 'do-not-delete', 'utf8');

  // Simulate tampered DB photo pointing outside usersphoto
  usersDb[OTHER_USER_ID].photo = '/uploads/usersphoto/../../attachments/keep-me.txt';

  const form = new FormData();
  form.append('photo', new Blob([VALID_PNG_BYTES], { type: 'image/png' }), 'safe.png');

  const res = await fetch(`${baseUrl}/api/users/${OTHER_USER_ID}/photo`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${adminToken}` },
    body: form,
  });

  assert.equal(res.status, 200);
  assert.equal(fs.existsSync(outsideFile), true, 'Files outside usersphoto must never be deleted');
});

test('PUT /api/users/:id/photo rejects spoofed images (415) and unauthorized cross-user uploads (403)', async () => {
  const userToken = signToken(USER_ID);

  // Spoofed HTML masquerading as PNG
  const spoofForm = new FormData();
  spoofForm.append(
    'photo',
    new Blob([Buffer.from('<script>alert(1)</script>', 'utf8')], { type: 'image/png' }),
    'xss.png'
  );
  const spoofRes = await fetch(`${baseUrl}/api/users/${USER_ID}/photo`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${userToken}` },
    body: spoofForm,
  });
  assert.equal(spoofRes.status, 415);

  // Non-Admin uploading another user's photo
  const beforeFiles = new Set(fs.readdirSync(path.join(TEST_UPLOAD_ROOT, 'usersphoto')));
  const unauthForm = new FormData();
  unauthForm.append('photo', new Blob([VALID_PNG_BYTES], { type: 'image/png' }), 'unauth.png');
  const unauthRes = await fetch(`${baseUrl}/api/users/${OTHER_USER_ID}/photo`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${userToken}` },
    body: unauthForm,
  });
  assert.equal(unauthRes.status, 403);
  const afterFiles = fs.readdirSync(path.join(TEST_UPLOAD_ROOT, 'usersphoto'));
  assert.equal(afterFiles.length, beforeFiles.size, 'Rejected unauthorized upload must clean up temp file');
});
