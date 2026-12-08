const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const mongoose = require('mongoose');

const { buildIndexingInfo } = require('../utils/documentIndexingHelper');
const {
  processDocumentExtractionAndIndexing,
  enqueueDocumentProcessing,
  isDocumentQueuedOrProcessing,
  getQueueStatus,
  waitForQueueIdle,
} = require('../services/documentProcessingQueue');
const { retryFailedIndexes } = require('../services/indexRetryScheduler');
const { handleUploadedFile } = require('../utils/fileUploadHandler');
const { handleScannedDocument } = require('../utils/scannedDocumentHandler');
const IncomingDocument = require('../models/IncomingDocument');
const OutgoingDocument = require('../models/OutgoingDocument');
const ocrProcessor = require('../utils/ocrProcessor');

function cloneDoc(doc) {
  return doc ? JSON.parse(JSON.stringify(doc)) : null;
}

function applyUpdate(store, id, update) {
  const key = String(id);
  const existing = store.get(key);
  if (!existing) return null;

  const next = cloneDoc(existing);
  if (update.$set) {
    for (const [k, v] of Object.entries(update.$set)) {
      if (k.includes('.')) {
        const parts = k.split('.');
        let cursor = next;
        for (let i = 0; i < parts.length - 1; i++) {
          const part = parts[i];
          const idx = Number.isInteger(Number(part)) ? Number(part) : part;
          cursor = cursor[idx];
        }
        const last = parts[parts.length - 1];
        cursor[last] = v;
      } else {
        next[k] = v;
      }
    }
  }
  if (update.$inc) {
    for (const [k, v] of Object.entries(update.$inc)) {
      next[k] = (next[k] || 0) + v;
    }
  }
  store.set(key, next);
  return next;
}

function makeMockModel(store) {
  return {
    async findById(id) {
      const item = store.get(String(id));
      return cloneDoc(item);
    },
    async updateOne(filter, update) {
      const updated = applyUpdate(store, filter._id, update);
      return { modifiedCount: updated ? 1 : 0 };
    },
    find(query) {
      const results = Array.from(store.values())
        .filter((doc) => {
          if (query.isDeleted?.$ne === true && doc.isDeleted === true) return false;
          if (query.isIndexed === false && doc.isIndexed !== false) return false;
          if (query.scannedDocument?.$nin) {
            if (!doc.scannedDocument || query.scannedDocument.$nin.includes(doc.scannedDocument)) {
              return false;
            }
          }
          if (query.ocrStatus?.$nin && query.ocrStatus.$nin.includes(doc.ocrStatus)) {
            return false;
          }
          if (Array.isArray(query.$or)) {
            const matchedOr = query.$or.some((clause) => {
              if (clause.ocrStatus?.$in) {
                return clause.ocrStatus.$in.includes(doc.ocrStatus);
              }
              if (clause.ocrStatus === null && clause.ocrText?.$in) {
                return doc.ocrStatus == null && (!doc.ocrText || doc.ocrText === '');
              }
              if (clause.ocrStatus === 'failed') {
                if (doc.ocrStatus !== 'failed') return false;
                if (Array.isArray(clause.$or)) {
                  return clause.$or.some((sub) => {
                    if (sub.indexAttempts?.$lt !== undefined) {
                      return (doc.indexAttempts || 0) < sub.indexAttempts.$lt;
                    }
                    if (sub.indexAttempts?.$exists === false) {
                      return doc.indexAttempts === undefined;
                    }
                    return false;
                  });
                }
                return true;
              }
              if (clause.indexAttempts?.$lt !== undefined) {
                return (doc.indexAttempts || 0) < clause.indexAttempts.$lt;
              }
              if (clause.indexAttempts?.$exists === false) {
                return doc.indexAttempts === undefined;
              }
              return false;
            });
            if (!matchedOr) return false;
          }
          return true;
        })
        .map((doc) => cloneDoc(doc));

      return {
        limit(n) {
          return Promise.resolve(results.slice(0, n));
        },
      };
    },
  };
}

test('Automatic Background OCR Extraction & Semantic Indexing Queue', async (t) => {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'dms-bg-queue-'));
  const uploadsDir = path.join(tempRoot, 'uploads');
  const courrierYearDir = path.join(tempRoot, 'courrier', '2026', 'Incoming-Doc');
  fs.mkdirSync(uploadsDir, { recursive: true });
  fs.mkdirSync(courrierYearDir, { recursive: true });

  const samplePdfRel = 'uploads/sample.pdf';
  const samplePdfAbs = path.join(tempRoot, samplePdfRel);
  fs.writeFileSync(samplePdfAbs, '%PDF-1.4\n%Mock PDF content\n', 'utf8');

  const store = new Map();
  const MockIncomingModel = makeMockModel(store);

  t.after(() => {
    fs.rmSync(tempRoot, { recursive: true, force: true });
  });

  await t.test('buildIndexingInfo treats processing/pending OCR as pending even if stale indexError existed', () => {
    const processingWithOldErr = buildIndexingInfo(
      {
        scannedDocument: samplePdfRel,
        ocrText: null,
        ocrStatus: 'processing',
        isIndexed: false,
        indexError: 'Old transient error',
      },
      null
    );
    assert.equal(processingWithOldErr.overallStatus, 'pending');
    assert.equal(processingWithOldErr.ocrStatus, 'processing');
  });

  await t.test('processDocumentExtractionAndIndexing updates pending -> processing -> completed, versions, and RAG index', async () => {
    const docId = new mongoose.Types.ObjectId();
    store.set(String(docId), {
      _id: docId,
      subject: 'مذكرة إدارية',
      scannedDocument: samplePdfRel,
      currentVersion: 1,
      versions: [
        {
          version: 1,
          filePath: samplePdfRel,
          ocrText: null,
          ocrStatus: 'pending',
          ocrError: null,
        },
      ],
      ocrText: null,
      ocrStatus: 'pending',
      ocrError: null,
      isIndexed: false,
      indexAttempts: 0,
      isDeleted: false,
    });

    const observedStatuses = [];
    const origUpdateOne = MockIncomingModel.updateOne.bind(MockIncomingModel);
    const wrappedModel = {
      ...MockIncomingModel,
      async updateOne(filter, update) {
        if (update?.$set?.ocrStatus) {
          observedStatuses.push(update.$set.ocrStatus);
        }
        return origUpdateOne(filter, update);
      },
    };

    const result = await processDocumentExtractionAndIndexing({
      docType: 'incoming',
      documentId: String(docId),
      Model: wrappedModel,
      ocrExtractor: async (filePath) => {
        assert.equal(filePath, samplePdfAbs);
        return 'نص الوثيقة المستخرج آلياً بنجاح';
      },
      indexer: async (doc, type) => {
        assert.equal(type, 'incoming');
        assert.equal(doc.ocrText, 'نص الوثيقة المستخرج آلياً بنجاح');
        return { success: true };
      },
      resolvePathOptions: { backendRoot: tempRoot },
    });

    assert.deepEqual(observedStatuses, ['processing', 'completed']);
    assert.equal(result.ocrStatus, 'completed');
    assert.equal(result.isIndexed, true);

    const saved = store.get(String(docId));
    assert.equal(saved.ocrStatus, 'completed');
    assert.equal(saved.ocrText, 'نص الوثيقة المستخرج آلياً بنجاح');
    assert.equal(saved.versions[0].ocrStatus, 'completed');
    assert.equal(saved.versions[0].ocrText, 'نص الوثيقة المستخرج آلياً بنجاح');
    assert.equal(saved.isIndexed, true);
    assert.equal(saved.indexAttempts, 1);
  });

  await t.test('processDocumentExtractionAndIndexing records ocrStatus=failed and ocrError on missing PDF', async () => {
    const docId = new mongoose.Types.ObjectId();
    store.set(String(docId), {
      _id: docId,
      subject: 'مراسلة بدون ملف',
      scannedDocument: 'uploads/nonexistent.pdf',
      ocrStatus: 'pending',
      isIndexed: false,
      indexAttempts: 0,
      isDeleted: false,
    });

    const result = await processDocumentExtractionAndIndexing({
      docType: 'incoming',
      documentId: String(docId),
      Model: MockIncomingModel,
      ocrExtractor: async () => {
        throw new Error('Should not run when file is missing');
      },
      indexer: async () => ({ skipped: true, reason: 'text_too_short' }),
      resolvePathOptions: { backendRoot: tempRoot },
    });

    assert.equal(result.ocrStatus, 'failed');
    assert.ok(result.ocrError);
    assert.equal(store.get(String(docId)).ocrStatus, 'failed');
  });

  await t.test('enqueueDocumentProcessing enforces concurrency limit, deduplicates, and coalesces reruns', async () => {
    const docA = new mongoose.Types.ObjectId();
    const docB = new mongoose.Types.ObjectId();

    const origInFind = IncomingDocument.findById;
    const origInUpdate = IncomingDocument.updateOne;

    store.set(String(docA), {
      _id: docA,
      subject: 'Doc A',
      scannedDocument: samplePdfRel,
      ocrText: 'Existing OCR A',
      ocrStatus: 'completed',
      isIndexed: false,
      isDeleted: false,
    });
    store.set(String(docB), {
      _id: docB,
      subject: 'Doc B',
      scannedDocument: samplePdfRel,
      ocrText: 'Existing OCR B',
      ocrStatus: 'completed',
      isIndexed: false,
      isDeleted: false,
    });

    IncomingDocument.findById = () => Promise.resolve(null);
    IncomingDocument.updateOne = () => Promise.resolve({ modifiedCount: 1 });

    try {
      const first = enqueueDocumentProcessing({
        docType: 'incoming',
        documentId: String(docA),
        reason: 'test-1',
      });
      const dup = enqueueDocumentProcessing({
        docType: 'incoming',
        documentId: String(docA),
        forceOcr: true,
        reason: 'test-dup',
      });
      const second = enqueueDocumentProcessing({
        docType: 'incoming',
        documentId: String(docB),
        reason: 'test-2',
      });

      assert.equal(first.enqueued, true);
      assert.equal(dup.enqueued, true);
      assert.equal(dup.deduplicated, true);
      assert.equal(second.enqueued, true);
      assert.equal(isDocumentQueuedOrProcessing('incoming', docA), true);

      const statusBefore = getQueueStatus();
      assert.ok(statusBefore.maxConcurrency >= 1);

      await waitForQueueIdle();
      assert.equal(isDocumentQueuedOrProcessing('incoming', docA), false);
      assert.equal(isDocumentQueuedOrProcessing('incoming', docB), false);
    } finally {
      IncomingDocument.findById = origInFind;
      IncomingDocument.updateOne = origInUpdate;
    }
  });

  await t.test('fileUploadHandler and scannedDocumentHandler defer PDF OCR to background by default', async () => {
    const tempUpload = path.join(tempRoot, 'upload-temp.pdf');
    fs.writeFileSync(tempUpload, '%PDF-1.4\n%Uploaded PDF\n', 'utf8');

    const origExtract = ocrProcessor.extractTextFromPDF;
    let syncOcrCalled = false;
    ocrProcessor.extractTextFromPDF = async () => {
      syncOcrCalled = true;
      return 'sync text';
    };

    try {
      const uploadRes = await handleUploadedFile(
        { path: tempUpload },
        '101',
        courrierYearDir,
        'incoming'
      );
      assert.equal(syncOcrCalled, false);
      assert.equal(uploadRes.ocrStatus, 'pending');
      assert.equal(uploadRes.needsBackgroundOcr, true);
      assert.equal(uploadRes.ocrText, null);
      assert.ok(uploadRes.finalDocumentPath.startsWith('courrier/2026/Incoming-Doc/'));

      const scanTemp = path.join(tempRoot, 'scan-temp.pdf');
      fs.writeFileSync(scanTemp, '%PDF-1.4\n%Scanned PDF\n', 'utf8');

      const scanRes = await handleScannedDocument(
        'user-1',
        '102',
        courrierYearDir,
        'incoming',
        scanTemp,
        null
      );
      assert.equal(syncOcrCalled, false);
      assert.equal(scanRes.ocrStatus, 'pending');
      assert.equal(scanRes.needsBackgroundOcr, true);
      assert.equal(scanRes.ocrText, null);
    } finally {
      ocrProcessor.extractTextFromPDF = origExtract;
    }
  });

  await t.test('retryFailedIndexes recovers stuck pending/failed documents and indexes them', async () => {
    const incomingStore = new Map();
    const outgoingStore = new Map();
    const stuckInId = new mongoose.Types.ObjectId();
    const stuckOutId = new mongoose.Types.ObjectId();

    incomingStore.set(String(stuckInId), {
      _id: stuckInId,
      serialNumber: 55,
      subject: 'وارد معلق',
      scannedDocument: samplePdfRel,
      ocrText: null,
      ocrStatus: 'pending',
      isIndexed: false,
      indexAttempts: 0,
      isDeleted: false,
    });
    outgoingStore.set(String(stuckOutId), {
      _id: stuckOutId,
      serialNumber: 77,
      subject: 'صادر متعثر',
      scannedDocument: samplePdfRel,
      ocrText: null,
      ocrStatus: 'failed',
      ocrError: 'Previous crash',
      isIndexed: false,
      indexAttempts: 0,
      isDeleted: false,
    });

    const MockIn = makeMockModel(incomingStore);
    const MockOut = makeMockModel(outgoingStore);

    const retrySummary = await retryFailedIndexes({
      skipConnectionCheck: true,
      IncomingModel: MockIn,
      OutgoingModel: MockOut,
      checkOllamaHealth: async () => ({ ok: true }),
      isQueued: () => false,
      processDocument: async ({ docType, documentId, Model }) =>
        processDocumentExtractionAndIndexing({
          docType,
          documentId,
          Model,
          ocrExtractor: async () => `Extracted ${docType}`,
          indexer: async () => ({ success: true }),
          resolvePathOptions: { backendRoot: tempRoot },
        }),
      indexDocument: async () => ({ success: true }),
    });

    assert.equal(retrySummary.status, 'completed');
    assert.equal(retrySummary.stats.ocrRecovery.incoming.succeeded, 1);
    assert.equal(retrySummary.stats.ocrRecovery.outgoing.succeeded, 1);
    assert.equal(incomingStore.get(String(stuckInId)).ocrStatus, 'completed');
    assert.equal(incomingStore.get(String(stuckInId)).isIndexed, true);
    assert.equal(outgoingStore.get(String(stuckOutId)).ocrStatus, 'completed');
    assert.equal(outgoingStore.get(String(stuckOutId)).isIndexed, true);
  });
});
