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
process.env.JWT_SECRET = process.env.JWT_SECRET || 'archive_import_test_secret_2026';

const TEST_TEMP_ROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'dms-archive-import-test-'));
const TEST_UPLOAD_ROOT = path.join(TEST_TEMP_ROOT, 'uploads');
const TEST_COURRIER_ROOT = path.join(TEST_TEMP_ROOT, 'courrier');
fs.mkdirSync(TEST_UPLOAD_ROOT, { recursive: true });
fs.mkdirSync(TEST_COURRIER_ROOT, { recursive: true });
process.env.UPLOAD_PATH = TEST_UPLOAD_ROOT;
process.env.UPLOAD_DIR = TEST_UPLOAD_ROOT;
process.env.DOCUMENT_PATH = TEST_COURRIER_ROOT;

const BACKEND_ROOT = path.resolve(__dirname, '..');
const mongoose = require(require.resolve('mongoose', { paths: [BACKEND_ROOT] }));
const User = require('../models/User');
const AuditLog = require('../models/AuditLog');
const IncomingDocument = require('../models/IncomingDocument');
const OutgoingDocument = require('../models/OutgoingDocument');
const errorHandler = require('../middleware/error');
const {
  createArchiveImportHandlers,
  uploadArchivePdfsMiddleware,
  normalizeArchiveDocument,
  sanitizePdfFilename,
} = require('../controllers/adminArchiveImportController');
const { protect, authorize } = require('../middleware/auth');

function createChainableQuery(resolvedValue) {
  const query = {
    populate() { return query; },
    select() { return query; },
    limit() { return query; },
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
const DIRECTOR_ID = 'd'.repeat(24);
const DEPT_ID = '1'.repeat(24);

const usersDb = {
  [ADMIN_ID]: {
    _id: ADMIN_ID,
    id: ADMIN_ID,
    username: 'sysadmin',
    role: 'Admin',
    isActive: true,
    isDeleted: false,
    departments: [{ _id: DEPT_ID, name: 'Direction' }],
    activeDepartment: { _id: DEPT_ID, name: 'Direction' },
  },
  [DIRECTOR_ID]: {
    _id: DIRECTOR_ID,
    id: DIRECTOR_ID,
    username: 'director_user',
    role: 'Director',
    isActive: true,
    isDeleted: false,
    departments: [{ _id: DEPT_ID, name: 'Direction' }],
    activeDepartment: { _id: DEPT_ID, name: 'Direction' },
  },
};

const VALID_PDF_BYTES = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n', 'utf8');

const originals = {
  readyStateDescriptor: Object.getOwnPropertyDescriptor(mongoose.connection, 'readyState'),
  userFindById: User.findById,
};

let server;
let baseUrl;
let incomingStore = [];
let outgoingStore = [];
let auditLogs = [];
let syncedCounters = [];
let enqueuedJobs = [];

function makeFakeModel(storeRef) {
  return {
    async exists(query) {
      return storeRef.some((doc) => {
        if (query._id && String(doc._id) === String(query._id)) return true;
        if (
          query.correspondenceNumber &&
          doc.correspondenceNumber === query.correspondenceNumber &&
          (query.year === undefined || doc.year === query.year)
        ) {
          return true;
        }
        if (
          query.serialNumber !== undefined &&
          doc.serialNumber === query.serialNumber &&
          doc.year === query.year
        ) {
          return true;
        }
        return false;
      })
        ? { _id: 'found' }
        : null;
    },
    async insertMany(docs) {
      return docs.map((doc) => {
        const record = {
          ...doc,
          _id: doc._id || new mongoose.Types.ObjectId(),
        };
        storeRef.push(record);
        return record;
      });
    },
    async countDocuments(query) {
      const allowed = Array.isArray(query?.scannedDocument?.$in) ? query.scannedDocument.$in : [];
      return storeRef.filter(
        (doc) => doc.isDeleted !== true && allowed.includes(doc.scannedDocument)
      ).length;
    },
    find(query) {
      const allowed = Array.isArray(query?.scannedDocument?.$in) ? query.scannedDocument.$in : [];
      const matches = storeRef.filter(
        (doc) =>
          doc.isDeleted !== true &&
          allowed.includes(doc.scannedDocument) &&
          (!doc.ocrText || String(doc.ocrText).trim() === '')
      );
      return createChainableQuery(matches.map((m) => ({ _id: m._id })));
    },
  };
}

function signToken(id) {
  return jwt.sign({ id }, process.env.JWT_SECRET, { expiresIn: '1h' });
}

test.before(async () => {
  Object.defineProperty(mongoose.connection, 'readyState', {
    configurable: true,
    get: () => 1,
  });

  User.findById = (id) => createChainableQuery(usersDb[String(id)] || null);

  const handlers = createArchiveImportHandlers({
    IncomingDocument: makeFakeModel(incomingStore),
    OutgoingDocument: makeFakeModel(outgoingStore),
    AuditLog: {
      async create(entry) {
        auditLogs.push(entry);
        return entry;
      },
    },
    syncSerialCounter: async (year, docType, maxSerial) => {
      syncedCounters.push({ year, docType, maxSerial });
    },
    enqueueDocumentProcessing: (job) => {
      enqueuedJobs.push(job);
    },
    isDbConnected: () => true,
  });

  const router = express.Router();
  router.post('/import-documents-json', protect, authorize('Admin'), handlers.importDocumentsJson);
  router.post(
    '/upload-courrier-pdfs',
    protect,
    authorize('Admin'),
    uploadArchivePdfsMiddleware,
    handlers.uploadCourrierPdfs
  );

  const app = express();
  app.use(express.json({ limit: '5mb' }));
  app.use(cookieParser());
  app.use('/api/admin', router);
  app.use(errorHandler);

  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

test.beforeEach(() => {
  incomingStore.length = 0;
  outgoingStore.length = 0;
  auditLogs.length = 0;
  syncedCounters.length = 0;
  enqueuedJobs.length = 0;
});

test.after(async () => {
  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }
  if (originals.readyStateDescriptor) {
    Object.defineProperty(mongoose.connection, 'readyState', originals.readyStateDescriptor);
  }
  User.findById = originals.userFindById;
  fs.rmSync(TEST_TEMP_ROOT, { recursive: true, force: true });
});

test('Non-Admin users receive 403 on both archive import endpoints', async () => {
  const directorToken = signToken(DIRECTOR_ID);

  const jsonRes = await fetch(`${baseUrl}/api/admin/import-documents-json`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${directorToken}`,
    },
    body: JSON.stringify({
      targetCollection: 'incomingdocuments',
      documents: [{ serialNumber: 1, year: 2023, subject: 'Test' }],
    }),
  });
  assert.equal(jsonRes.status, 403);

  const pdfForm = new FormData();
  pdfForm.append('year', '2023');
  pdfForm.append('direction', 'Incoming-Doc');
  pdfForm.append('files', new Blob([VALID_PDF_BYTES], { type: 'application/pdf' }), '1.pdf');

  const pdfRes = await fetch(`${baseUrl}/api/admin/upload-courrier-pdfs`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${directorToken}` },
    body: pdfForm,
  });
  assert.equal(pdfRes.status, 403);
});

test('Validation rejects invalid targetCollection, over-limit batch, invalid year, and invalid direction', async () => {
  const adminToken = signToken(ADMIN_ID);

  const badCollectionRes = await fetch(`${baseUrl}/api/admin/import-documents-json`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
    },
    body: JSON.stringify({
      targetCollection: 'users',
      documents: [{ subject: 'Nope' }],
    }),
  });
  assert.equal(badCollectionRes.status, 400);

  const tooManyDocs = Array.from({ length: 2001 }, (_, i) => ({ serialNumber: i + 1, year: 2023 }));
  const overLimitRes = await fetch(`${baseUrl}/api/admin/import-documents-json`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
    },
    body: JSON.stringify({
      targetCollection: 'incomingdocuments',
      documents: tooManyDocs,
    }),
  });
  assert.equal(overLimitRes.status, 400);

  const badYearForm = new FormData();
  badYearForm.append('year', '202X');
  badYearForm.append('direction', 'Incoming-Doc');
  badYearForm.append('files', new Blob([VALID_PDF_BYTES], { type: 'application/pdf' }), '1.pdf');

  const badYearRes = await fetch(`${baseUrl}/api/admin/upload-courrier-pdfs`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}` },
    body: badYearForm,
  });
  assert.equal(badYearRes.status, 400);

  const badDirForm = new FormData();
  badDirForm.append('year', '2023');
  badDirForm.append('direction', '../../etc');
  badDirForm.append('files', new Blob([VALID_PDF_BYTES], { type: 'application/pdf' }), '1.pdf');

  const badDirRes = await fetch(`${baseUrl}/api/admin/upload-courrier-pdfs`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}` },
    body: badDirForm,
  });
  assert.equal(badDirRes.status, 400);
});

test('POST /api/admin/upload-courrier-pdfs validates %PDF- magic bytes, prevents traversal, handles overwrite, links docs, and cleans temp files', async () => {
  const adminToken = signToken(ADMIN_ID);

  // Pre-seed linked incoming document matching courrier/2023/Incoming-Doc/12.pdf
  incomingStore.push({
    _id: new mongoose.Types.ObjectId(),
    serialNumber: 12,
    year: 2023,
    correspondenceNumber: '12/2023',
    scannedDocument: 'courrier/2023/Incoming-Doc/12.pdf',
    ocrText: '',
    isDeleted: false,
  });

  const form1 = new FormData();
  form1.append('year', '2023');
  form1.append('direction', 'Incoming-Doc');
  form1.append('overwrite', 'false');
  form1.append('files', new Blob([VALID_PDF_BYTES], { type: 'application/pdf' }), '12.pdf');
  form1.append('files', new Blob([Buffer.from('<html>not pdf</html>', 'utf8')], { type: 'application/pdf' }), 'fake.pdf');
  form1.append('files', new Blob([VALID_PDF_BYTES], { type: 'application/pdf' }), 'bad.pdf.exe');

  const res1 = await fetch(`${baseUrl}/api/admin/upload-courrier-pdfs`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}` },
    body: form1,
  });

  assert.equal(res1.status, 200);
  const body1 = await res1.json();
  assert.equal(body1.success, true);
  assert.equal(body1.targetDirectory, 'courrier/2023/Incoming-Doc');
  assert.equal(body1.savedCount, 1);
  assert.equal(body1.skippedCount, 0);
  assert.equal(body1.linkedDocumentsCount, 1);
  assert.deepEqual(body1.savedFiles, ['12.pdf']);
  assert.equal(body1.errors.length, 2);

  const savedFilePath = path.join(TEST_COURRIER_ROOT, '2023', 'Incoming-Doc', '12.pdf');
  assert.equal(fs.existsSync(savedFilePath), true);
  assert.equal(enqueuedJobs.length, 1);
  assert.equal(auditLogs.at(-1)?.action, 'admin_courrier_pdfs_upload');

  // Verify temp folder has no leftover files
  const importTempDir = path.join(TEST_UPLOAD_ROOT, 'temp', 'courrier-import');
  const tempLeftovers = fs.existsSync(importTempDir) ? fs.readdirSync(importTempDir) : [];
  assert.equal(tempLeftovers.length, 0);

  // Re-upload same filename with overwrite=false -> skipped
  const form2 = new FormData();
  form2.append('year', '2023');
  form2.append('direction', 'Incoming-Doc');
  form2.append('overwrite', 'false');
  form2.append('files', new Blob([VALID_PDF_BYTES], { type: 'application/pdf' }), '12.pdf');

  const res2 = await fetch(`${baseUrl}/api/admin/upload-courrier-pdfs`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}` },
    body: form2,
  });
  assert.equal(res2.status, 200);
  const body2 = await res2.json();
  assert.equal(body2.savedCount, 0);
  assert.equal(body2.skippedCount, 1);
  assert.deepEqual(body2.skippedFiles, ['12.pdf']);

  // Re-upload same filename with overwrite=true -> saved
  const form3 = new FormData();
  form3.append('year', '2023');
  form3.append('direction', 'Incoming-Doc');
  form3.append('overwrite', 'true');
  form3.append('files', new Blob([VALID_PDF_BYTES], { type: 'application/pdf' }), '12.pdf');

  const res3 = await fetch(`${baseUrl}/api/admin/upload-courrier-pdfs`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}` },
    body: form3,
  });
  assert.equal(res3.status, 200);
  const body3 = await res3.json();
  assert.equal(body3.savedCount, 1);
  assert.equal(body3.skippedCount, 0);
});

test('POST /api/admin/import-documents-json normalizes records, skips duplicates, detects missing PDFs, and logs AuditLog', async () => {
  const adminToken = signToken(ADMIN_ID);

  // Put one PDF on disk so record #1 finds it and record #2 counts as missingPdfCount
  const diskDir = path.join(TEST_COURRIER_ROOT, '2023', 'Outgoing-Doc');
  fs.mkdirSync(diskDir, { recursive: true });
  fs.writeFileSync(path.join(diskDir, '100.pdf'), VALID_PDF_BYTES);

  // Pre-seed one duplicate in outgoingStore
  outgoingStore.push({
    _id: new mongoose.Types.ObjectId(),
    serialNumber: 99,
    year: 2023,
    correspondenceNumber: '99/2023',
    subject: 'Existing duplicate',
    isDeleted: false,
  });

  const res = await fetch(`${baseUrl}/api/admin/import-documents-json`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
    },
    body: JSON.stringify({
      targetCollection: 'outgoingdocuments',
      skipDuplicates: true,
      documents: [
        {
          _id: '',
          serialNumber: 100,
          year: 2023,
          correspondenceNumber: '100/2023',
          subject: 'Courrier avec PDF présent',
          issueDate: { $date: '2023-05-10T00:00:00.000Z' },
          scannedDocument: 'backend\\courrier\\2023\\Outgoing-Doc\\100.pdf',
        },
        {
          _id: 'invalid-id',
          serialNumber: 101,
          year: 2023,
          correspondenceNumber: '101/2023',
          subject: 'Courrier sans PDF sur disque',
          scannedDocument: 'courrier/2023/Outgoing-Doc/missing.pdf',
          isIndexed: true,
        },
        {
          serialNumber: 99,
          year: 2023,
          correspondenceNumber: '99/2023',
          subject: 'Doublon ignoré',
        },
      ],
    }),
  });

  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.success, true);
  assert.equal(body.targetCollection, 'outgoingdocuments');
  assert.equal(body.insertedCount, 2);
  assert.equal(body.skippedCount, 1);
  assert.equal(body.missingPdfCount, 1);
  assert.deepEqual(body.errors, []);

  // Verify normalization on inserted documents (pre-existing + 2 new = 3)
  assert.equal(outgoingStore.length, 3);
  const insertedOne = outgoingStore.find((d) => d.correspondenceNumber === '100/2023');
  assert.equal(insertedOne.scannedDocument, 'courrier/2023/Outgoing-Doc/100.pdf');
  assert.equal(insertedOne.isDeleted, false);
  assert.equal(insertedOne.isIndexed, false);
  assert.ok(insertedOne.issueDate instanceof Date);

  const insertedTwo = outgoingStore.find((d) => d.correspondenceNumber === '101/2023');
  assert.equal(insertedTwo.isIndexed, false);
  assert.equal(enqueuedJobs.length, 1); // Only record #1 has its PDF present on disk
  assert.deepEqual(syncedCounters, [{ year: 2023, docType: 'outgoing', maxSerial: 101 }]);
  assert.equal(auditLogs.at(-1)?.action, 'admin_documents_json_import');
});

test('normalizeArchiveDocument and sanitizePdfFilename enforce strict sanitization', () => {
  assert.equal(sanitizePdfFilename('doc.pdf.exe').valid, false);
  assert.equal(sanitizePdfFilename('..\\\\12.pdf').valid, false);
  assert.equal(sanitizePdfFilename('rapport_2023.pdf').valid, true);

  const normalized = normalizeArchiveDocument(
    {
      _id: 'not-an-oid',
      scannedDocument: '/backend/courrier/2022/Incoming-Doc\\42.pdf\0',
      arrivalDate: '2022-03-14T10:00:00Z',
      isIndexed: true,
    },
    'incomingdocuments'
  );
  assert.equal(normalized.valid, true);
  assert.equal(normalized.doc._id, undefined);
  assert.equal(normalized.doc.scannedDocument, 'courrier/2022/Incoming-Doc/42.pdf');
  assert.equal(normalized.doc.isDeleted, false);
  assert.equal(normalized.doc.isIndexed, false);
  assert.ok(normalized.doc.arrivalDate instanceof Date);
});
