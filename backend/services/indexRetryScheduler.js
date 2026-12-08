const cron = require('node-cron');
const mongoose = require('mongoose');
const IncomingDocument = require('../models/IncomingDocument');
const OutgoingDocument = require('../models/OutgoingDocument');
const { indexDocument } = require('./semanticIndexer');
const { checkOllamaHealth } = require('./ollamaService');
const {
  processDocumentExtractionAndIndexing,
  isDocumentQueuedOrProcessing,
} = require('./documentProcessingQueue');

let scheduledTask = null;
let startupRecoveryTimer = null;
let isJobRunning = false;

function hasActiveScannerJob(documentId) {
  try {
    const scannerService = require('../utils/scanner');
    const statusManager = scannerService?.getStatusManager?.();
    if (!statusManager || typeof statusManager.getAllJobs !== 'function') {
      return false;
    }
    const jobs = statusManager.getAllJobs();
    const targetId = String(documentId);
    return Array.isArray(jobs)
      ? jobs.some((job) => job && String(job.targetDocumentId) === targetId && job.ocrInProgress)
      : false;
  } catch (_) {
    return false;
  }
}

async function recoverPendingOcrForModel({
  Model,
  docType,
  maxAttempts,
  force,
  limit,
  skipIndexing,
  processFn,
  isQueuedFn,
}) {
  const summary = { found: 0, succeeded: 0, failed: 0 };
  const statusClauses = [
    { ocrStatus: { $in: ['pending', 'processing'] } },
    { ocrStatus: null, ocrText: { $in: [null, ''] } },
  ];

  if (force) {
    statusClauses.push({ ocrStatus: 'failed' });
  } else {
    statusClauses.push({
      ocrStatus: 'failed',
      $or: [{ indexAttempts: { $lt: maxAttempts } }, { indexAttempts: { $exists: false } }],
    });
  }

  const query = {
    isDeleted: { $ne: true },
    scannedDocument: { $nin: [null, ''] },
    $or: statusClauses,
  };

  const docs = await Model.find(query).limit(limit);
  summary.found = docs.length;

  for (const doc of docs) {
    if (isQueuedFn(docType, doc._id) || hasActiveScannerJob(doc._id)) {
      continue;
    }

    try {
      const result = await processFn({
        docType,
        documentId: doc._id,
        forceOcr: doc.ocrStatus === 'failed',
        Model,
        skipIndexing,
      });

      if (result && result.ocrStatus === 'completed') {
        summary.succeeded++;
      } else if (!result?.skipped) {
        summary.failed++;
        if (skipIndexing) {
          await Model.updateOne({ _id: doc._id }, { $inc: { indexAttempts: 1 } }).catch(() => {});
        }
      }
    } catch (err) {
      summary.failed++;
      console.error(
        `[RAG Retry] ❌ Récupération OCR ${docType}#${doc.serialNumber || doc._id} :`,
        err.message
      );
    }

    await new Promise((r) => setTimeout(r, 200));
  }

  return summary;
}

/**
 * Exécute une session de rattrapage OCR et d'indexation vectorielle
 * @param {object} options
 * @param {number} options.maxAttempts - Nombre max de tentatives (défaut: 3)
 * @param {boolean} options.force - Forcer même si maxAttempts dépassé
 * @param {number} options.limit - Limite par type de document (défaut: 100)
 */
async function retryFailedIndexes(options = {}) {
  const maxAttempts = options.maxAttempts !== undefined ? options.maxAttempts : 3;
  const force = Boolean(options.force);
  const limit = options.limit || 100;
  const checkHealthFn = options.checkOllamaHealth || checkOllamaHealth;
  const processFn = options.processDocument || processDocumentExtractionAndIndexing;
  const isQueuedFn = options.isQueued || isDocumentQueuedOrProcessing;
  const indexFn = options.indexDocument || indexDocument;
  const IncomingModel = options.IncomingModel || IncomingDocument;
  const OutgoingModel = options.OutgoingModel || OutgoingDocument;

  if (!options.skipConnectionCheck && mongoose.connection.readyState !== 1) {
    return {
      status: 'db_disconnected',
      message: 'MongoDB is not connected.',
    };
  }

  if (isJobRunning) {
    console.warn('[RAG Retry] ⚠️ Une tâche de rattrapage est déjà en cours. Requête ignorée.');
    return {
      status: 'already_running',
      message: 'Indexing retry job is already running.',
    };
  }

  isJobRunning = true;
  const startTime = Date.now();

  const stats = {
    incoming: { found: 0, succeeded: 0, failed: 0 },
    outgoing: { found: 0, succeeded: 0, failed: 0 },
    ocrRecovery: {
      incoming: { found: 0, succeeded: 0, failed: 0 },
      outgoing: { found: 0, succeeded: 0, failed: 0 },
    },
  };

  try {
    console.log('\n[RAG Retry] 🔄 Démarrage du rattrapage OCR et indexation...');

    // 1. Vérification préalable de la disponibilité du service IA local
    let aiHealthy = false;
    try {
      const health = await checkHealthFn();
      aiHealthy = Boolean(health && health.ok);
    } catch (healthErr) {
      console.warn('[RAG Retry] ⚠️ Erreur lors du check de santé IA :', healthErr.message);
      aiHealthy = false;
    }

    // 2. Récupération OCR des documents bloqués en pending / failed / processing interrompu
    stats.ocrRecovery.incoming = await recoverPendingOcrForModel({
      Model: IncomingModel,
      docType: 'incoming',
      maxAttempts,
      force,
      limit,
      skipIndexing: !aiHealthy,
      processFn,
      isQueuedFn,
    });
    stats.ocrRecovery.outgoing = await recoverPendingOcrForModel({
      Model: OutgoingModel,
      docType: 'outgoing',
      maxAttempts,
      force,
      limit,
      skipIndexing: !aiHealthy,
      processFn,
      isQueuedFn,
    });

    if (!aiHealthy) {
      console.warn('[RAG Retry] ⚠️ Service IA local indisponible. Indexation différée (OCR récupéré).');
      return {
        status: 'service_down',
        message: 'Local AI engine is currently unreachable. Retry aborted.',
        stats,
      };
    }

    // 3. Recherche des courriers entrants non indexés (hors OCR en cours)
    const incomingQuery = {
      isDeleted: { $ne: true },
      isIndexed: false,
      ocrStatus: { $nin: ['pending', 'processing'] },
    };
    if (!force) {
      incomingQuery.$or = [
        { indexAttempts: { $lt: maxAttempts } },
        { indexAttempts: { $exists: false } },
      ];
    }

    const incomingDocs = await IncomingModel.find(incomingQuery).limit(limit);
    stats.incoming.found = incomingDocs.length;

    if (incomingDocs.length > 0) {
      console.log(`[RAG Retry] 📥 ${incomingDocs.length} courrier(s) entrant(s) à rattraper...`);
      for (const doc of incomingDocs) {
        if (isQueuedFn('incoming', doc._id)) {
          continue;
        }
        try {
          const result = await indexFn(doc, 'incoming');
          if (result && result.success) {
            await IncomingModel.updateOne(
              { _id: doc._id },
              {
                $set: {
                  isIndexed: true,
                  indexError: null,
                  lastIndexAttempt: new Date(),
                },
              }
            );
            stats.incoming.succeeded++;
            console.log(`[RAG Retry] ✅ Incoming #${doc.serialNumber || doc._id} réindexé avec succès`);
          } else {
            const errReason = (result && (result.error || result.reason)) || 'Unknown indexing failure';
            await IncomingModel.updateOne(
              { _id: doc._id },
              {
                $set: {
                  isIndexed: false,
                  indexError: String(errReason),
                  lastIndexAttempt: new Date(),
                },
                $inc: { indexAttempts: 1 },
              }
            );
            stats.incoming.failed++;
            console.warn(`[RAG Retry] ❌ Incoming #${doc.serialNumber || doc._id} échec : ${errReason}`);
          }
        } catch (docErr) {
          await IncomingModel.updateOne(
            { _id: doc._id },
            {
              $set: {
                isIndexed: false,
                indexError: docErr.message,
                lastIndexAttempt: new Date(),
              },
              $inc: { indexAttempts: 1 },
            }
          ).catch(() => {});
          stats.incoming.failed++;
          console.error(`[RAG Retry] ❌ Incoming #${doc.serialNumber || doc._id} exception :`, docErr.message);
        }
        await new Promise((r) => setTimeout(r, 200));
      }
    }

    // 4. Recherche des courriers sortants non indexés (hors OCR en cours)
    const outgoingQuery = {
      isDeleted: { $ne: true },
      isIndexed: false,
      ocrStatus: { $nin: ['pending', 'processing'] },
    };
    if (!force) {
      outgoingQuery.$or = [
        { indexAttempts: { $lt: maxAttempts } },
        { indexAttempts: { $exists: false } },
      ];
    }

    const outgoingDocs = await OutgoingModel.find(outgoingQuery).limit(limit);
    stats.outgoing.found = outgoingDocs.length;

    if (outgoingDocs.length > 0) {
      console.log(`[RAG Retry] 📤 ${outgoingDocs.length} courrier(s) sortant(s) à rattraper...`);
      for (const doc of outgoingDocs) {
        if (isQueuedFn('outgoing', doc._id)) {
          continue;
        }
        try {
          const result = await indexFn(doc, 'outgoing');
          if (result && result.success) {
            await OutgoingModel.updateOne(
              { _id: doc._id },
              {
                $set: {
                  isIndexed: true,
                  indexError: null,
                  lastIndexAttempt: new Date(),
                },
              }
            );
            stats.outgoing.succeeded++;
            console.log(`[RAG Retry] ✅ Outgoing #${doc.serialNumber || doc._id} réindexé avec succès`);
          } else {
            const errReason = (result && (result.error || result.reason)) || 'Unknown indexing failure';
            await OutgoingModel.updateOne(
              { _id: doc._id },
              {
                $set: {
                  isIndexed: false,
                  indexError: String(errReason),
                  lastIndexAttempt: new Date(),
                },
                $inc: { indexAttempts: 1 },
              }
            );
            stats.outgoing.failed++;
            console.warn(`[RAG Retry] ❌ Outgoing #${doc.serialNumber || doc._id} échec : ${errReason}`);
          }
        } catch (docErr) {
          await OutgoingModel.updateOne(
            { _id: doc._id },
            {
              $set: {
                isIndexed: false,
                indexError: docErr.message,
                lastIndexAttempt: new Date(),
              },
              $inc: { indexAttempts: 1 },
            }
          ).catch(() => {});
          stats.outgoing.failed++;
          console.error(`[RAG Retry] ❌ Outgoing #${doc.serialNumber || doc._id} exception :`, docErr.message);
        }
        await new Promise((r) => setTimeout(r, 200));
      }
    }

    const durationSeconds = ((Date.now() - startTime) / 1000).toFixed(2);
    const totalFound = stats.incoming.found + stats.outgoing.found;
    const totalSucceeded = stats.incoming.succeeded + stats.outgoing.succeeded;
    const totalFailed = stats.incoming.failed + stats.outgoing.failed;

    console.log(
      `[RAG Retry] 🏁 Rattrapage terminé en ${durationSeconds}s : ` +
      `${totalSucceeded}/${totalFound} réussis, ${totalFailed} échecs.\n`
    );

    return {
      status: 'completed',
      durationSeconds,
      totalFound,
      totalSucceeded,
      totalFailed,
      stats,
    };
  } catch (error) {
    console.error('[RAG Retry] ❌ Erreur globale pendant le rattrapage :', error.message);
    return {
      status: 'error',
      message: error.message,
      stats,
    };
  } finally {
    isJobRunning = false;
  }
}

/**
 * Démarre le scheduler node-cron (toutes les heures par défaut : '0 * * * *')
 * et planifie une passe légère de reprise au démarrage.
 * @param {string} cronExpression - Expression cron (défaut: '0 * * * *')
 */
function startIndexRetryScheduler(cronExpression = '0 * * * *') {
  if (scheduledTask) {
    console.log('[RAG Retry] Scheduler déjà actif.');
    return scheduledTask;
  }

  const expression = process.env.INDEX_RETRY_CRON || cronExpression;
  console.log(`[RAG Retry] ⏱️ Initialisation du cron de rattrapage (expression: "${expression}")`);

  scheduledTask = cron.schedule(expression, async () => {
    console.log(`[RAG Retry] ⏰ Déclenchement automatique du cron de rattrapage (${new Date().toISOString()})`);
    try {
      await retryFailedIndexes({ maxAttempts: 3 });
    } catch (err) {
      console.error('[RAG Retry] Erreur d\'exécution du cron :', err.message);
    }
  });

  if (process.env.NODE_ENV !== 'test' && !startupRecoveryTimer) {
    startupRecoveryTimer = setTimeout(async () => {
      startupRecoveryTimer = null;
      try {
        await retryFailedIndexes({ maxAttempts: 3, limit: 25 });
      } catch (err) {
        console.error('[RAG Retry] Erreur lors de la reprise au démarrage :', err.message);
      }
    }, 5000);
    if (typeof startupRecoveryTimer.unref === 'function') {
      startupRecoveryTimer.unref();
    }
  }

  return scheduledTask;
}

/**
 * Arrête le scheduler
 */
function stopIndexRetryScheduler() {
  if (startupRecoveryTimer) {
    clearTimeout(startupRecoveryTimer);
    startupRecoveryTimer = null;
  }
  if (scheduledTask) {
    scheduledTask.stop();
    scheduledTask = null;
    console.log('[RAG Retry] Scheduler arrêté.');
  }
}

module.exports = {
  retryFailedIndexes,
  startIndexRetryScheduler,
  stopIndexRetryScheduler,
};
