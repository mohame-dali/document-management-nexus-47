const path = require('path');
const mongoose = require('mongoose');
const IncomingDocument = require('../models/IncomingDocument');
const OutgoingDocument = require('../models/OutgoingDocument');
const SemanticIndex = require('../models/SemanticIndex');
const { extractTextFromPDF } = require('../utils/ocrProcessor');
const { indexDocument } = require('../services/semanticIndexer');
const { resolveSafeScannedFilePath } = require('../utils/documentIndexingHelper');

const MAX_CONCURRENCY = Math.max(1, Number(process.env.OCR_INDEX_CONCURRENCY) || 1);

const queue = [];
const queuedKeys = new Set();
const activeKeys = new Set();
const pendingRerun = new Map();
let runningCount = 0;

function getModelByType(docType) {
  if (docType === 'incoming') return IncomingDocument;
  if (docType === 'outgoing') return OutgoingDocument;
  return null;
}

// Lazy accessor — avoids a circular require with backend/jobs/ocrQueue.js
function getOcrQueue() {
  try {
    return require('../jobs/ocrQueue');
  } catch {
    return null;
  }
}

function buildJobKey(docType, documentId) {
  return `${docType}:${String(documentId)}`;
}

function buildVersionUpdateSets(doc, fields) {
  const sets = { ...fields };
  if (Array.isArray(doc?.versions) && doc.versions.length > 0) {
    const targetVersion = Number(doc.currentVersion) || doc.versions[doc.versions.length - 1]?.version;
    const idx = doc.versions.findIndex((v) => Number(v?.version) === targetVersion);
    const resolvedIdx = idx >= 0 ? idx : doc.versions.length - 1;
    if (resolvedIdx >= 0) {
      if (fields.ocrText !== undefined) {
        sets[`versions.${resolvedIdx}.ocrText`] = fields.ocrText;
      }
      if (fields.ocrStatus !== undefined) {
        sets[`versions.${resolvedIdx}.ocrStatus`] = fields.ocrStatus;
      }
      if (fields.ocrError !== undefined) {
        sets[`versions.${resolvedIdx}.ocrError`] = fields.ocrError;
      }
    }
  }
  return sets;
}

/**
 * Execute OCR extraction (if a PDF needs it) and semantic RAG indexing for a single document.
 * Dependencies can be injected for deterministic testing.
 */
async function processDocumentExtractionAndIndexing({
  docType,
  documentId,
  forceOcr = false,
  forceIndex = false,
  languages = 'ara+fra+eng',
  Model = getModelByType(docType),
  SemanticIndexModel = SemanticIndex,
  ocrExtractor = extractTextFromPDF,
  indexer = indexDocument,
  resolvePathOptions = {},
  skipIndexing = false,
} = {}) {
  const cleanId = String(
    typeof documentId === 'object' ? documentId?.id || documentId?._id || documentId : documentId
  );

  if (!Model || !mongoose.Types.ObjectId.isValid(cleanId)) {
    return { skipped: true, reason: 'invalid_target' };
  }

  const doc = await Model.findById(cleanId);
  if (!doc || doc.isDeleted) {
    return { skipped: true, reason: 'not_found_or_deleted' };
  }

  const hasScannedFile = Boolean(doc.scannedDocument && String(doc.scannedDocument).trim());
  const fileExt = hasScannedFile ? path.extname(String(doc.scannedDocument).trim()).toLowerCase() : '';
  const isPdfFile = hasScannedFile && (fileExt === '.pdf' || fileExt === '');
  const hasOcrText = Boolean(doc.ocrText && String(doc.ocrText).trim().length > 0);
  const needsOcr =
    isPdfFile &&
    (forceOcr ||
      !hasOcrText ||
      doc.ocrStatus === 'pending' ||
      doc.ocrStatus === 'failed' ||
      doc.ocrStatus === 'processing');

  let nextOcrText = doc.ocrText || null;
  let nextOcrStatus = doc.ocrStatus || null;
  let nextOcrError = doc.ocrError || null;

  if (hasScannedFile && !isPdfFile && (!nextOcrStatus || nextOcrStatus === 'pending')) {
    nextOcrStatus = 'completed';
    nextOcrError = null;
    await Model.updateOne(
      { _id: doc._id },
      { $set: buildVersionUpdateSets(doc, { ocrStatus: nextOcrStatus, ocrError: null }) }
    );
  } else if (needsOcr) {
    await Model.updateOne(
      { _id: doc._id },
      { $set: buildVersionUpdateSets(doc, { ocrStatus: 'processing', ocrError: null }) }
    );

    const pathCheck = resolveSafeScannedFilePath(doc.scannedDocument, resolvePathOptions);
    if (!pathCheck.safe) {
      nextOcrStatus = 'failed';
      nextOcrError = 'Chemin du fichier numérisé invalide.';
    } else if (!pathCheck.exists) {
      nextOcrStatus = 'failed';
      nextOcrError = 'Fichier PDF numérisé introuvable sur le serveur.';
    } else {
      try {
        const extracted = await ocrExtractor(pathCheck.filePath, languages);
        nextOcrText = extracted && String(extracted).trim() ? String(extracted) : '';
        nextOcrStatus = 'completed';
        nextOcrError = null;
      } catch (ocrErr) {
        nextOcrStatus = 'failed';
        nextOcrError = ocrErr?.message || 'Erreur lors de l’extraction OCR.';
      }
    }

    await Model.updateOne(
      { _id: doc._id },
      {
        $set: buildVersionUpdateSets(doc, {
          ocrText: nextOcrText,
          ocrStatus: nextOcrStatus,
          ocrError: nextOcrError,
        }),
      }
    );
  } else if (hasOcrText && nextOcrStatus !== 'completed') {
    nextOcrStatus = 'completed';
    nextOcrError = null;
    await Model.updateOne(
      { _id: doc._id },
      { $set: buildVersionUpdateSets(doc, { ocrStatus: 'completed', ocrError: null }) }
    );
  }

  if (skipIndexing) {
    return {
      documentId: cleanId,
      docType,
      ocrStatus: nextOcrStatus,
      ocrError: nextOcrError,
      isIndexed: Boolean(doc.isIndexed),
      indexSkipped: true,
    };
  }

  // Only run semantic indexing if needed (not yet indexed, forceIndex, or OCR just ran)
  const shouldIndex = forceIndex || needsOcr || !doc.isIndexed;
  let nextIsIndexed = Boolean(doc.isIndexed);
  let nextIndexError = doc.indexError || null;
  let ragResult = null;

  if (shouldIndex) {
    const plainDoc = doc.toObject ? doc.toObject() : { ...doc };
    const docForIndexing = {
      ...plainDoc,
      ocrText: nextOcrText,
      ocrStatus: nextOcrStatus,
      ocrError: nextOcrError,
    };

    try {
      ragResult = await indexer(docForIndexing, docType);
      if (ragResult && ragResult.success) {
        nextIsIndexed = true;
        nextIndexError = null;
      } else if (ragResult && ragResult.skipped) {
        nextIsIndexed = false;
        nextIndexError =
          ragResult.reason === 'text_too_short'
            ? 'Texte insuffisant pour la vectorisation sémantique.'
            : ragResult.reason || 'Indexation ignorée.';
      } else {
        nextIsIndexed = false;
        nextIndexError = ragResult?.error || 'Échec de l’indexation sémantique.';
      }
    } catch (idxErr) {
      nextIsIndexed = false;
      nextIndexError = idxErr?.message || 'Échec de l’indexation sémantique.';
    }

    await Model.updateOne(
      { _id: doc._id },
      {
        $set: {
          isIndexed: nextIsIndexed,
          indexError: nextIndexError,
          lastIndexAttempt: new Date(),
        },
        $inc: { indexAttempts: 1 },
      }
    );
  }

  // Touch SemanticIndexModel only if caller needs it verified (kept lightweight)
  void SemanticIndexModel;

  return {
    documentId: cleanId,
    docType,
    ocrStatus: nextOcrStatus,
    ocrError: nextOcrError,
    isIndexed: nextIsIndexed,
    indexError: nextIndexError,
    ragResult,
  };
}

const idleResolvers = [];

function notifyIdleIfEmpty() {
  if (runningCount === 0 && queue.length === 0) {
    while (idleResolvers.length > 0) {
      const resolve = idleResolvers.shift();
      resolve();
    }
  }
}

function drainQueue() {
  while (runningCount < MAX_CONCURRENCY && queue.length > 0) {
    const job = queue.shift();
    const key = buildJobKey(job.docType, job.documentId);
    queuedKeys.delete(key);
    activeKeys.add(key);
    runningCount += 1;

    setImmediate(async () => {
      try {
        console.log(
          `[DocQueue] ▶️ Traitement en arrière-plan (${job.docType}#${job.documentId}, reason=${job.reason || 'auto'})`
        );
        // Persist 'processing' marker so the Mongo fallback worker skips this job
        getOcrQueue()?.markOcrJobProcessing?.(job.docType, job.documentId);
        const result = await processDocumentExtractionAndIndexing(job);
        console.log(
          `[DocQueue] ✅ Terminé (${job.docType}#${job.documentId}, ocr=${result?.ocrStatus || 'n/a'}, indexed=${result?.isIndexed})`
        );
        const ocrOk = !result || result.ocrStatus !== 'failed';
        getOcrQueue()?.settleOcrJob?.(job.docType, job.documentId, {
          success: ocrOk,
          error: ocrOk ? null : result?.ocrError || 'OCR extraction failed',
        });
      } catch (err) {
        console.error(
          `[DocQueue] ❌ Erreur (${job.docType}#${job.documentId}):`,
          err?.message || err
        );
        getOcrQueue()?.settleOcrJob?.(job.docType, job.documentId, {
          success: false,
          error: err?.message || 'Unexpected processing error',
        });
      } finally {
        activeKeys.delete(key);
        runningCount = Math.max(0, runningCount - 1);

        const rerunJob = pendingRerun.get(key);
        if (rerunJob) {
          pendingRerun.delete(key);
          queuedKeys.add(key);
          queue.push(rerunJob);
        }

        drainQueue();
        notifyIdleIfEmpty();
      }
    });
  }
}

/**
 * Enqueue non-blocking background OCR + semantic indexing for an incoming/outgoing document.
 * Deduplicates concurrent requests for the same document and limits concurrency.
 */
function enqueueDocumentProcessing({
  docType,
  documentId,
  forceOcr = false,
  forceIndex = false,
  languages = 'ara+fra+eng',
  reason = 'auto',
} = {}) {
  if (!docType || !documentId) {
    return { enqueued: false, reason: 'missing_params' };
  }
  const cleanId = String(documentId);
  if (!mongoose.Types.ObjectId.isValid(cleanId)) {
    return { enqueued: false, reason: 'invalid_id' };
  }

  const key = buildJobKey(docType, cleanId);
  const jobPayload = {
    docType,
    documentId: cleanId,
    forceOcr,
    forceIndex,
    languages,
    reason,
  };

  if (activeKeys.has(key)) {
    // Coalesce follow-up request (e.g. document updated with new PDF version while previous OCR was running)
    const existingRerun = pendingRerun.get(key);
    pendingRerun.set(key, {
      ...jobPayload,
      forceOcr: Boolean(existingRerun?.forceOcr || forceOcr),
      forceIndex: Boolean(existingRerun?.forceIndex || forceIndex),
    });
    return { enqueued: true, coalesced: true, key };
  }

  if (queuedKeys.has(key)) {
    const queuedItem = queue.find((item) => buildJobKey(item.docType, item.documentId) === key);
    if (queuedItem) {
      queuedItem.forceOcr = Boolean(queuedItem.forceOcr || forceOcr);
      queuedItem.forceIndex = Boolean(queuedItem.forceIndex || forceIndex);
    }
    return { enqueued: true, deduplicated: true, key };
  }

  queuedKeys.add(key);
  queue.push(jobPayload);
  setImmediate(drainQueue);

  // Persist the job in MongoDB so it survives PM2 restarts — the persistent
  // worker (jobs/ocrQueue.js) picks up anything still 'pending' on boot.
  try {
    Promise.resolve(
      getOcrQueue()?.enqueueOcrJob?.({
        docType,
        documentId: cleanId,
        language,
        reason,
        forceOcr,
        forceIndex,
      })
    ).catch(() => {
      /* persistence is best-effort; in-memory queue still works */
    });
  } catch {
    /* persistence is best-effort; in-memory queue still works */
  }

  return { enqueued: true, key };
}

function isDocumentQueuedOrProcessing(docType, documentId) {
  const key = buildJobKey(docType, documentId);
  return activeKeys.has(key) || queuedKeys.has(key);
}

function getQueueStatus() {
  return {
    maxConcurrency: MAX_CONCURRENCY,
    runningCount,
    queuedCount: queue.length,
    activeKeys: Array.from(activeKeys),
  };
}

function waitForQueueIdle() {
  if (runningCount === 0 && queue.length === 0) {
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    idleResolvers.push(resolve);
  });
}

module.exports = {
  enqueueDocumentProcessing,
  processDocumentExtractionAndIndexing,
  isDocumentQueuedOrProcessing,
  getQueueStatus,
  waitForQueueIdle,
};
