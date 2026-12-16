const mongoose = require('mongoose');
const OcrJob = require('../models/OcrJob');

/**
 * Persistent OCR job queue.
 *
 * - Primary backend: MongoDB `OcrJob` collection (zero external dependencies).
 *   A polling worker claims pending jobs atomically and processes them with
 *   bounded concurrency (OCR_CONCURRENCY, default 2).
 * - Optional backend: when REDIS_URL is explicitly set AND bullmq/ioredis are
 *   installed, jobs can additionally be mirrored to BullMQ. If the packages are
 *   missing, the queue silently falls back to MongoDB — Redis is NEVER required
 *   for startup.
 */

const OCR_CONCURRENCY = Math.max(1, Number(process.env.OCR_CONCURRENCY) || 2);
const OCR_POLL_INTERVAL_MS = Math.max(500, Number(process.env.OCR_POLL_INTERVAL_MS) || 3000);
const OCR_JOB_TTL_MS = 7 * 24 * 60 * 60 * 1000; // keep settled jobs 7 days

let workerTimer = null;
let workerRunning = false;
let redisQueue = null;
let redisChecked = false;

function jobKey(docType, documentId) {
  return { docType, documentId: new mongoose.Types.ObjectId(String(documentId)) };
}

/**
 * Persist (or refresh) a pending OCR job. Idempotent per (docType, documentId):
 * - If a job is already pending/processing, only merge flags — never duplicate.
 * - If the previous job completed/failed, reset it to pending for reprocessing.
 */
async function enqueueOcrJob({
  docType,
  documentId,
  filePath = null,
  language = 'ara+fra+eng',
  reason = 'auto',
  forceOcr = false,
  forceIndex = false,
} = {}) {
  if (!docType || !documentId || !mongoose.Types.ObjectId.isValid(String(documentId))) {
    return { enqueued: false, reason: 'invalid_params' };
  }

  const filter = jobKey(docType, documentId);
  const now = new Date();

  const existing = await OcrJob.findOne(filter)
    .select('status attempts maxAttempts forceOcr forceIndex')
    .lean();

  if (existing && (existing.status === 'pending' || existing.status === 'processing')) {
    // Merge flags onto the active job — never duplicate
    await OcrJob.updateOne(filter, {
      $set: {
        forceOcr: Boolean(existing.forceOcr) || Boolean(forceOcr),
        forceIndex: Boolean(existing.forceIndex) || Boolean(forceIndex),
        ...(filePath ? { filePath } : {}),
        ...(language ? { language } : {}),
      },
    });
    return { enqueued: true, deduplicated: true };
  }

  const attempts = existing ? Math.min(Number(existing.attempts || 0), 3) : 0;
  const maxAttempts = existing ? Number(existing.maxAttempts || 3) : 3;

  await OcrJob.updateOne(
    filter,
    {
      $set: {
        docType,
        documentId: filter.documentId,
        filePath,
        language: language || 'ara+fra+eng',
        status: 'pending',
        reason: reason || 'auto',
        forceOcr: Boolean(forceOcr),
        forceIndex: Boolean(forceIndex),
        attempts,
        maxAttempts,
        error: null,
        startedAt: null,
        completedAt: null,
      },
      $setOnInsert: { createdAt: now },
    },
    { upsert: true }
  );

  // Opportunistic Redis mirror — never blocks or fails the Mongo path.
  void mirrorToRedisIfAvailable({
    docType,
    documentId: String(documentId),
    filePath,
    language,
    reason,
    forceOcr,
    forceIndex,
  });

  return { enqueued: true };
}

/** Mark the persistent job as processing (called by the fast in-memory path). */
async function markOcrJobProcessing(docType, documentId) {
  try {
    await OcrJob.updateOne(jobKey(docType, documentId), {
      $set: { status: 'processing', startedAt: new Date(), error: null },
      $inc: { attempts: 1 },
    });
  } catch {
    /* best-effort */
  }
}

/** Mark the persistent job settled after the in-memory worker finishes. */
async function settleOcrJob(docType, documentId, { success, error = null } = {}) {
  try {
    const filter = jobKey(docType, documentId);
    if (success) {
      await OcrJob.updateOne(filter, {
        $set: { status: 'completed', completedAt: new Date(), error: null },
      });
    } else {
      // Return to pending so the Mongo worker retries (bounded by maxAttempts),
      // or mark failed once attempts are exhausted.
      const job = await OcrJob.findOne(filter).select('attempts maxAttempts').lean();
      const attempts = Number(job?.attempts || 0);
      const maxAttempts = Number(job?.maxAttempts || 3);
      if (attempts < maxAttempts) {
        await OcrJob.updateOne(filter, {
          $set: { status: 'pending', error, startedAt: null, completedAt: null },
        });
      } else {
        await OcrJob.updateOne(filter, {
          $set: { status: 'failed', error, completedAt: new Date() },
        });
      }
    }
  } catch {
    /* best-effort */
  }
}

/** On startup: jobs stuck in 'processing' were interrupted — requeue them. */
async function recoverStaleProcessingJobs() {
  try {
    const result = await OcrJob.updateMany(
      { status: 'processing' },
      { $set: { status: 'pending', startedAt: null } }
    );
    if (result.modifiedCount > 0) {
      console.log(`[OcrQueue] ♻️ ${result.modifiedCount} job(s) 'processing' récupérés → pending`);
    }
    return result.modifiedCount;
  } catch (err) {
    console.warn('[OcrQueue] recoverStaleProcessingJobs failed:', err?.message);
    return 0;
  }
}

/** Atomically claim up to `limit` pending jobs (oldest first). */
async function claimPendingJobs(limit) {
  const claimed = [];
  for (let i = 0; i < limit; i++) {
    const job = await OcrJob.findOneAndUpdate(
      { status: 'pending' },
      {
        $set: { status: 'processing', startedAt: new Date(), error: null },
        $inc: { attempts: 1 },
      },
      { sort: { createdAt: 1 }, new: true }
    );
    if (!job) break;
    claimed.push(job);
  }
  return claimed;
}

async function processClaimedJobs() {
  if (workerRunning) return;
  workerRunning = true;
  try {
    const { processOcrJob } = require('./ocrProcessor');
    const claimed = await claimPendingJobs(OCR_CONCURRENCY);
    await Promise.allSettled(claimed.map((job) => processOcrJob(job)));
  } catch (err) {
    console.error('[OcrQueue] Worker tick error:', err?.message || err);
  } finally {
    workerRunning = false;
  }
}

/** Start the background polling worker. Idempotent. */
function startOcrWorker() {
  if (workerTimer) return { started: false, reason: 'already_running' };
  workerTimer = setInterval(() => {
    processClaimedJobs().catch(() => {});
    cleanupSettledJobs().catch(() => {});
  }, OCR_POLL_INTERVAL_MS);
  if (typeof workerTimer.unref === 'function') workerTimer.unref();
  // First tick shortly after startup
  setTimeout(() => processClaimedJobs().catch(() => {}), 1500).unref?.();
  console.log(
    `[OcrQueue] ✅ Worker démarré (MongoDB, concurrence=${OCR_CONCURRENCY}, poll=${OCR_POLL_INTERVAL_MS}ms${process.env.REDIS_URL ? ' + Redis mirror' : ''})`
  );
  return { started: true };
}

function stopOcrWorker() {
  if (workerTimer) {
    clearInterval(workerTimer);
    workerTimer = null;
  }
}

/** Delete settled jobs older than TTL to keep the collection small. */
async function cleanupSettledJobs() {
  try {
    const cutoff = new Date(Date.now() - OCR_JOB_TTL_MS);
    await OcrJob.deleteMany({
      status: { $in: ['completed', 'failed'] },
      updatedAt: { $lt: cutoff },
    });
  } catch {
    /* best-effort */
  }
}

async function getOcrQueueStatus() {
  const [counts, recent] = await Promise.all([
    OcrJob.aggregate([
      { $group: { _id: '$status', count: { $sum: 1 } } },
    ]),
    OcrJob.find({ status: { $in: ['pending', 'processing'] } })
      .select('docType documentId status attempts createdAt')
      .sort({ createdAt: 1 })
      .limit(50)
      .lean(),
  ]);

  const byStatus = { pending: 0, processing: 0, completed: 0, failed: 0 };
  for (const row of counts) {
    if (row._id && row._id in byStatus) byStatus[row._id] = row.count;
  }

  return {
    backend: redisQueue ? 'redis+bullmq+mongo' : 'mongodb',
    concurrency: OCR_CONCURRENCY,
    pollIntervalMs: OCR_POLL_INTERVAL_MS,
    counts: byStatus,
    activeJobs: recent.map((j) => ({
      docType: j.docType,
      documentId: String(j.documentId),
      status: j.status,
      attempts: j.attempts,
      createdAt: j.createdAt,
    })),
  };
}

// ── Optional Redis / BullMQ mirror (never required) ──────────────────────
async function getRedisQueue() {
  if (redisChecked) return redisQueue;
  redisChecked = true;
  const redisUrl = process.env.REDIS_URL;
  if (!redisUrl) return null;
  try {
    // Lazy require: bullmq/ioredis may not be installed — fall back silently.
    const { Queue } = require('bullmq');
    const IORedis = require('ioredis');
    const connection = new IORedis(redisUrl, { maxRetriesPerRequest: null });
    redisQueue = new Queue('ocr-jobs', { connection });
    console.log('[OcrQueue] Redis/BullMQ mirror activé (REDIS_URL défini)');
  } catch (err) {
    console.warn(
      '[OcrQueue] REDIS_URL défini mais bullmq/ioredis indisponible — file MongoDB utilisée :',
      err?.message
    );
    redisQueue = null;
  }
  return redisQueue;
}

async function mirrorToRedisIfAvailable(payload) {
  try {
    const queue = await getRedisQueue();
    if (queue) {
      await queue.add('ocr', payload, {
        jobId: `${payload.docType}:${payload.documentId}`,
        removeOnComplete: 100,
        removeOnFail: 50,
        attempts: 3,
        backoff: { type: 'exponential', delay: 2000 },
      });
    }
  } catch (err) {
    console.warn('[OcrQueue] Redis mirror failed (Mongo queue unaffected):', err?.message);
  }
}

module.exports = {
  enqueueOcrJob,
  markOcrJobProcessing,
  settleOcrJob,
  recoverStaleProcessingJobs,
  claimPendingJobs,
  startOcrWorker,
  stopOcrWorker,
  cleanupSettledJobs,
  getOcrQueueStatus,
  getRedisQueue,
};
