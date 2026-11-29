'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const mongoose = require('mongoose');

process.env.NODE_ENV = 'test';

const User = require('../models/User');
const IncomingDocument = require('../models/IncomingDocument');
const OutgoingDocument = require('../models/OutgoingDocument');
const OrganizationSettings = require('../models/OrganizationSettings');
const SemanticIndex = require('../models/SemanticIndex');
const { unlockUser } = require('../controllers/users/accountControllers');
const {
  getIncomingDocument,
} = require('../controllers/incomingDocuments/detailControllers');
const {
  getOutgoingDocument,
} = require('../controllers/outgoingDocuments/detailControllers');
const {
  buildIndexingInfo,
  resolveSafeScannedFilePath,
  reindexDocumentRecord,
} = require('../utils/documentIndexingHelper');

function createChainableQuery(resolvedValue) {
  const query = {
    populate() { return query; },
    select() { return query; },
    sort() { return query; },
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

function makeRes() {
  return {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
}

function runController(fn, req, res) {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (err) => {
      if (settled) return;
      settled = true;
      resolve(err || null);
    };
    Promise.resolve(fn(req, res, finish))
      .then(() => {
        if (!settled) {
          settled = true;
          resolve(null);
        }
      })
      .catch(finish);
  });
}

test('Admin Account Unlock (unlockUser) & RBAC Safeguards', async (t) => {
  const ADMIN_ID = new mongoose.Types.ObjectId();
  const TARGET_ID = new mongoose.Types.ObjectId();
  const DELETED_ID = new mongoose.Types.ObjectId();

  const originals = {
    findOne: User.findOne,
    findOneAndUpdate: User.findOneAndUpdate,
  };

  let capturedUpdateCalls = [];
  let userStore = new Map();

  t.beforeEach(() => {
    capturedUpdateCalls = [];
    userStore = new Map();

    userStore.set(String(TARGET_ID), {
      _id: TARGET_ID,
      username: 'locked.agent',
      role: 'User',
      isActive: true,
      isDeleted: false,
      failedLoginAttempts: 5,
      lockUntil: new Date(Date.now() + 15 * 60 * 1000),
    });

    userStore.set(String(DELETED_ID), {
      _id: DELETED_ID,
      username: 'deleted.user',
      role: 'User',
      isActive: false,
      isDeleted: true,
      failedLoginAttempts: 5,
      lockUntil: new Date(Date.now() + 15 * 60 * 1000),
    });

    User.findOne = (filter) => {
      const target = userStore.get(String(filter._id));
      if (!target || target.isDeleted) {
        return createChainableQuery(null);
      }
      return createChainableQuery(target);
    };

    User.findOneAndUpdate = (filter, update) => {
      capturedUpdateCalls.push({ filter, update });
      const target = userStore.get(String(filter._id));
      if (!target || target.isDeleted) {
        return createChainableQuery(null);
      }
      const next = {
        ...target,
        ...(update.$set || {}),
      };
      userStore.set(String(filter._id), next);
      return createChainableQuery(next);
    };
  });

  t.after(() => {
    User.findOne = originals.findOne;
    User.findOneAndUpdate = originals.findOneAndUpdate;
  });

  await t.test('Admin unlocks an active locked user and resets failedLoginAttempts=0 and lockUntil=null', async () => {
    const req = {
      user: { _id: ADMIN_ID, role: 'Admin' },
      params: { id: String(TARGET_ID) },
    };
    const res = makeRes();

    const err = await runController(unlockUser, req, res);
    assert.equal(err, null);
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.success, true);
    assert.equal(res.body.data.failedLoginAttempts, 0);
    assert.equal(res.body.data.lockUntil, null);

    assert.equal(capturedUpdateCalls.length, 1);
    assert.deepEqual(capturedUpdateCalls[0].update, {
      $set: { failedLoginAttempts: 0, lockUntil: null },
    });
  });

  await t.test('rejects non-Admin callers with 403 Forbidden', async () => {
    for (const role of ['AdminDepartment', 'AdminTuningDesk', 'Director', 'User']) {
      const req = {
        user: { _id: ADMIN_ID, role },
        params: { id: String(TARGET_ID) },
      };
      const err = await runController(unlockUser, req, makeRes());
      assert.ok(err);
      assert.equal(err.statusCode, 403);
    }
    assert.equal(capturedUpdateCalls.length, 0);
  });

  await t.test('rejects invalid ObjectId with 400 Bad Request', async () => {
    const req = {
      user: { _id: ADMIN_ID, role: 'Admin' },
      params: { id: 'not-a-valid-object-id' },
    };
    const err = await runController(unlockUser, req, makeRes());
    assert.ok(err);
    assert.equal(err.statusCode, 400);
    assert.equal(capturedUpdateCalls.length, 0);
  });

  await t.test('returns 404 for non-existent or soft-deleted users', async () => {
    const missingId = new mongoose.Types.ObjectId();
    const errMissing = await runController(
      unlockUser,
      { user: { _id: ADMIN_ID, role: 'Admin' }, params: { id: String(missingId) } },
      makeRes()
    );
    assert.ok(errMissing);
    assert.equal(errMissing.statusCode, 404);

    const errDeleted = await runController(
      unlockUser,
      { user: { _id: ADMIN_ID, role: 'Admin' }, params: { id: String(DELETED_ID) } },
      makeRes()
    );
    assert.ok(errDeleted);
    assert.equal(errDeleted.statusCode, 404);
    assert.equal(capturedUpdateCalls.length, 0);
  });
});

test('Document OCR / RAG Indexing Helpers & Re-Index Security', async (t) => {
  const DEPT_A = new mongoose.Types.ObjectId();
  const DEPT_B = new mongoose.Types.ObjectId();
  const DOC_IN_ID = new mongoose.Types.ObjectId();
  const DOC_OUT_ID = new mongoose.Types.ObjectId();
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'dms-reindex-test-'));
  const uploadsDir = path.join(tempRoot, 'uploads');
  fs.mkdirSync(uploadsDir, { recursive: true });
  const validPdfRel = 'uploads/sample-courrier.pdf';
  const validPdfAbs = path.join(tempRoot, validPdfRel);
  fs.writeFileSync(validPdfAbs, '%PDF-1.4\nSample scanned PDF bytes');

  const originals = {
    incFindById: IncomingDocument.findById,
    incUpdateOne: IncomingDocument.updateOne,
    outFindById: OutgoingDocument.findById,
    outUpdateOne: OutgoingDocument.updateOne,
    settingsFindOne: OrganizationSettings.findOne,
    semanticFindOne: SemanticIndex.findOne,
  };

  let incomingStore = new Map();
  let outgoingStore = new Map();
  let semanticStore = new Map();

  t.beforeEach(() => {
    incomingStore = new Map();
    outgoingStore = new Map();
    semanticStore = new Map();

    OrganizationSettings.findOne = () => createChainableQuery({ bureauOrdreDepartmentId: DEPT_B });

    SemanticIndex.findOne = (filter) => {
      const key = `${filter.documentType}:${String(filter.documentId)}`;
      return createChainableQuery(semanticStore.get(key) || null);
    };

    IncomingDocument.findById = (id) => createChainableQuery(incomingStore.get(String(id)) || null);
    IncomingDocument.updateOne = async (filter, update) => {
      const existing = incomingStore.get(String(filter._id));
      if (!existing) return { modifiedCount: 0 };
      const next = {
        ...existing,
        ...(update.$set || {}),
        indexAttempts: (existing.indexAttempts || 0) + (update.$inc?.indexAttempts || 0),
      };
      incomingStore.set(String(filter._id), next);
      return { modifiedCount: 1 };
    };

    OutgoingDocument.findById = (id) => createChainableQuery(outgoingStore.get(String(id)) || null);
    OutgoingDocument.updateOne = async (filter, update) => {
      const existing = outgoingStore.get(String(filter._id));
      if (!existing) return { modifiedCount: 0 };
      const next = {
        ...existing,
        ...(update.$set || {}),
        indexAttempts: (existing.indexAttempts || 0) + (update.$inc?.indexAttempts || 0),
      };
      outgoingStore.set(String(filter._id), next);
      return { modifiedCount: 1 };
    };
  });

  t.after(() => {
    IncomingDocument.findById = originals.incFindById;
    IncomingDocument.updateOne = originals.incUpdateOne;
    OutgoingDocument.findById = originals.outFindById;
    OutgoingDocument.updateOne = originals.outUpdateOne;
    OrganizationSettings.findOne = originals.settingsFindOne;
    SemanticIndex.findOne = originals.semanticFindOne;
    fs.rmSync(tempRoot, { recursive: true, force: true });
  });

  await t.test('buildIndexingInfo reports indexed, pending, and failed states accurately', () => {
    const indexed = buildIndexingInfo(
      {
        scannedDocument: 'uploads/a.pdf',
        ocrText: 'Texte extrait valide',
        ocrStatus: 'completed',
        isIndexed: true,
        indexError: null,
      },
      {
        indexedAt: new Date('2026-04-01T10:00:00Z'),
        embeddingModel: 'gemini-embedding-001',
        embeddingDimension: 768,
      }
    );
    assert.equal(indexed.overallStatus, 'indexed');
    assert.equal(indexed.ragIndexed, true);
    assert.equal(indexed.hasOcrText, true);
    assert.equal(indexed.embeddingDimension, 768);

    const pending = buildIndexingInfo(
      {
        scannedDocument: 'uploads/b.pdf',
        ocrText: '',
        ocrStatus: 'pending',
        isIndexed: false,
      },
      null
    );
    assert.equal(pending.overallStatus, 'pending');
    assert.equal(pending.ocrStatus, 'pending');
    assert.equal(pending.ragIndexed, false);

    const failedOcr = buildIndexingInfo(
      {
        scannedDocument: 'uploads/c.pdf',
        ocrStatus: 'failed',
        ocrError: 'Tesseract timeout',
        isIndexed: true,
      },
      null
    );
    assert.equal(failedOcr.overallStatus, 'failed');
    assert.equal(failedOcr.ocrError, 'Tesseract timeout');

    const failedIndex = buildIndexingInfo(
      {
        scannedDocument: 'uploads/d.pdf',
        ocrText: 'Some OCR text',
        ocrStatus: 'completed',
        isIndexed: false,
        indexError: 'Embedding service unavailable',
      },
      null
    );
    assert.equal(failedIndex.overallStatus, 'failed');
    assert.equal(failedIndex.indexError, 'Embedding service unavailable');
  });

  await t.test('resolveSafeScannedFilePath blocks path traversal, absolute escapes, and null bytes while resolving valid paths', () => {
    const traversal = resolveSafeScannedFilePath('../../etc/passwd', { backendRoot: tempRoot });
    assert.equal(traversal.safe, false);
    assert.equal(traversal.reason, 'unsafe_path');

    const absEscape = resolveSafeScannedFilePath('/etc/passwd', { backendRoot: tempRoot });
    assert.equal(absEscape.safe, false);
    assert.equal(absEscape.reason, 'unsafe_path');

    const nullByte = resolveSafeScannedFilePath('uploads/test.pdf\0.png', { backendRoot: tempRoot });
    assert.equal(nullByte.safe, false);
    assert.equal(nullByte.reason, 'unsafe_path');

    const validRel = resolveSafeScannedFilePath(validPdfRel, { backendRoot: tempRoot });
    assert.equal(validRel.safe, true);
    assert.equal(validRel.exists, true);
    assert.equal(validRel.filePath, validPdfAbs);

    const missingRel = resolveSafeScannedFilePath('uploads/not-on-disk.pdf', { backendRoot: tempRoot });
    assert.equal(missingRel.safe, true);
    assert.equal(missingRel.exists, false);
  });

  await t.test('reindexDocumentRecord succeeds for Admin, AdminTuningDesk, and assigned AdminDepartment', async () => {
    incomingStore.set(String(DOC_IN_ID), {
      _id: DOC_IN_ID,
      subject: 'Note de service',
      scannedDocument: validPdfRel,
      assignedTo: [{ id: DEPT_A }],
      ocrStatus: 'failed',
      ocrError: 'Previous OCR error',
      isIndexed: false,
      indexAttempts: 0,
      isDeleted: false,
    });

    const mockOcr = async (filePath) => {
      assert.equal(filePath, validPdfAbs);
      return 'Contenu OCR extrait avec succès pour le courrier entrant.';
    };

    const mockIndexer = async (doc, docType) => {
      assert.equal(docType, 'incoming');
      assert.ok(doc.ocrText.includes('Contenu OCR extrait'));
      semanticStore.set(`incoming:${String(doc._id)}`, {
        indexedAt: new Date(),
        embeddingModel: 'gemini-embedding-001',
        embeddingDimension: 768,
      });
      return { success: true };
    };

    // 1. AdminDepartment assigned to DEPT_A succeeds
    const resDept = await reindexDocumentRecord({
      Model: IncomingDocument,
      SemanticIndexModel: SemanticIndex,
      ocrExtractor: mockOcr,
      indexer: mockIndexer,
      docType: 'incoming',
      documentId: String(DOC_IN_ID),
      user: { role: 'AdminDepartment', activeDepartment: DEPT_A },
      resolvePathOptions: { backendRoot: tempRoot },
    });

    assert.equal(resDept.indexingInfo.overallStatus, 'indexed');
    assert.equal(resDept.indexingInfo.ocrStatus, 'completed');
    assert.equal(resDept.indexingInfo.ocrError, null);
    assert.equal(resDept.indexingInfo.ragIndexed, true);
    assert.equal(incomingStore.get(String(DOC_IN_ID)).indexAttempts, 1);

    // 2. AdminTuningDesk (BO) succeeds
    const resBo = await reindexDocumentRecord({
      Model: IncomingDocument,
      SemanticIndexModel: SemanticIndex,
      ocrExtractor: mockOcr,
      indexer: mockIndexer,
      docType: 'incoming',
      documentId: String(DOC_IN_ID),
      user: { role: 'AdminTuningDesk' },
      resolvePathOptions: { backendRoot: tempRoot },
    });
    assert.equal(resBo.indexingInfo.overallStatus, 'indexed');
    assert.equal(incomingStore.get(String(DOC_IN_ID)).indexAttempts, 2);

    // 3. Admin succeeds on outgoing document
    outgoingStore.set(String(DOC_OUT_ID), {
      _id: DOC_OUT_ID,
      subject: 'Réponse officielle',
      source: { id: DEPT_A },
      scannedDocument: validPdfRel,
      isIndexed: false,
      indexAttempts: 0,
      isDeleted: false,
    });

    const resAdminOut = await reindexDocumentRecord({
      Model: OutgoingDocument,
      SemanticIndexModel: SemanticIndex,
      ocrExtractor: mockOcr,
      indexer: async (doc, docType) => {
        assert.equal(docType, 'outgoing');
        semanticStore.set(`outgoing:${String(doc._id)}`, {
          indexedAt: new Date(),
          embeddingModel: 'gemini-embedding-001',
          embeddingDimension: 768,
        });
        return { success: true };
      },
      docType: 'outgoing',
      documentId: String(DOC_OUT_ID),
      user: { role: 'Admin' },
      resolvePathOptions: { backendRoot: tempRoot },
    });
    assert.equal(resAdminOut.indexingInfo.overallStatus, 'indexed');
  });

  await t.test('reindexDocumentRecord enforces RBAC (403), ObjectId validation (400), and missing doc (404)', async () => {
    incomingStore.set(String(DOC_IN_ID), {
      _id: DOC_IN_ID,
      subject: 'Confidentiel DEPT A',
      scannedDocument: validPdfRel,
      assignedTo: [{ id: DEPT_A }],
      isDeleted: false,
    });

    // Wrong department AdminDepartment -> 403
    await assert.rejects(
      () =>
        reindexDocumentRecord({
          Model: IncomingDocument,
          docType: 'incoming',
          documentId: String(DOC_IN_ID),
          user: { role: 'AdminDepartment', activeDepartment: DEPT_B },
          resolvePathOptions: { backendRoot: tempRoot },
        }),
      (err) => err.statusCode === 403
    );

    // User and Director roles -> 403
    for (const role of ['User', 'Director']) {
      await assert.rejects(
        () =>
          reindexDocumentRecord({
            Model: IncomingDocument,
            docType: 'incoming',
            documentId: String(DOC_IN_ID),
            user: { role, activeDepartment: DEPT_A },
            resolvePathOptions: { backendRoot: tempRoot },
          }),
        (err) => err.statusCode === 403
      );
    }

    // Invalid ID -> 400
    await assert.rejects(
      () =>
        reindexDocumentRecord({
          Model: IncomingDocument,
          docType: 'incoming',
          documentId: 'invalid-id',
          user: { role: 'Admin' },
        }),
      (err) => err.statusCode === 400
    );

    // Soft-deleted doc -> 404
    const deletedDocId = new mongoose.Types.ObjectId();
    incomingStore.set(String(deletedDocId), {
      _id: deletedDocId,
      isDeleted: true,
    });
    await assert.rejects(
      () =>
        reindexDocumentRecord({
          Model: IncomingDocument,
          docType: 'incoming',
          documentId: String(deletedDocId),
          user: { role: 'Admin' },
        }),
      (err) => err.statusCode === 404
    );
  });

  await t.test('reindexDocumentRecord persists ocrStatus=failed when scanned file is missing on disk', async () => {
    incomingStore.set(String(DOC_IN_ID), {
      _id: DOC_IN_ID,
      subject: 'Courrier sans fichier présent',
      scannedDocument: 'uploads/missing-file.pdf',
      assignedTo: [{ id: DEPT_A }],
      isDeleted: false,
    });

    const result = await reindexDocumentRecord({
      Model: IncomingDocument,
      SemanticIndexModel: SemanticIndex,
      ocrExtractor: async () => {
        throw new Error('Should not invoke OCR when file does not exist');
      },
      indexer: async () => ({ skipped: true, reason: 'text_too_short' }),
      docType: 'incoming',
      documentId: String(DOC_IN_ID),
      user: { role: 'Admin' },
      resolvePathOptions: { backendRoot: tempRoot },
    });

    assert.equal(result.indexingInfo.ocrStatus, 'failed');
    assert.equal(result.indexingInfo.overallStatus, 'failed');
    assert.ok(result.indexingInfo.ocrError);
  });

  await t.test('getIncomingDocument and getOutgoingDocument attach indexingInfo payload', async () => {
    incomingStore.set(String(DOC_IN_ID), {
      _id: DOC_IN_ID,
      subject: 'Entrant indexé',
      scannedDocument: validPdfRel,
      ocrText: 'Texte OCR',
      ocrStatus: 'completed',
      isIndexed: true,
      isDeleted: false,
    });
    semanticStore.set(`incoming:${String(DOC_IN_ID)}`, {
      indexedAt: new Date('2026-04-02T09:00:00Z'),
      embeddingModel: 'gemini-embedding-001',
      embeddingDimension: 768,
    });

    const resIn = makeRes();
    const errIn = await runController(
      getIncomingDocument,
      { user: { role: 'Admin' }, params: { id: String(DOC_IN_ID) } },
      resIn
    );
    assert.equal(errIn, null);
    assert.equal(resIn.statusCode, 200);
    assert.equal(resIn.body.data.indexingInfo.overallStatus, 'indexed');
    assert.equal(resIn.body.data.indexingInfo.embeddingDimension, 768);

    outgoingStore.set(String(DOC_OUT_ID), {
      _id: DOC_OUT_ID,
      subject: 'Sortant en attente',
      scannedDocument: validPdfRel,
      ocrStatus: 'pending',
      isIndexed: false,
      isDeleted: false,
    });

    const resOut = makeRes();
    const errOut = await runController(
      getOutgoingDocument,
      { user: { role: 'Admin' }, params: { id: String(DOC_OUT_ID) } },
      resOut
    );
    assert.equal(errOut, null);
    assert.equal(resOut.statusCode, 200);
    assert.equal(resOut.body.data.indexingInfo.overallStatus, 'pending');
    assert.equal(resOut.body.data.indexingInfo.ocrStatus, 'pending');
  });
});
