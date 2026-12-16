const mongoose = require('mongoose');
const OcrJob = require('../models/OcrJob');
const { processDocumentExtractionAndIndexing } = require('../services/documentProcessingQueue');

/**
 * Execute a single claimed OcrJob: runs OCR extraction + semantic indexing
 * through the shared documentProcessingQueue worker logic, then settles the
 * job record (completed / retry-pending / failed).
 *
 * NOTE: documentProcessingQueue requires this module lazily is NOT needed —
 * ocrQueue requires ocrProcessor lazily inside the worker tick to avoid a
 * circular require at module load time.
 */
async function processOcrJob(job) {
  const docType = job.docType;
  const documentId = String(job.documentId);

  if (!mongoose.Types.ObjectId.isValid(documentId)) {
    await OcrJob.updateOne(
      { _id: job._id },
      { $set: { status: 'failed', error: 'Invalid documentId', completedAt: new Date() } }
    );
    return { settled: 'failed', reason: 'invalid_document_id' };
  }

  const startedAt = new Date();
  await OcrJob.updateOne(
    { _id: job._id },
    { $set: { status: 'processing', startedAt, error: null } }
  );

  try {
    const result = await processDocumentExtractionAndIndexing({
      docType,
      documentId,
      forceOcr: Boolean(job.forceOcr),
      forceIndex: Boolean(job.forceIndex),
      languages: job.language || 'ara+fra+eng',
      reason: job.reason || 'ocr-job',
    });

    const ocrFailed = result?.ocrStatus === 'failed';
    const attempts = Number(job.attempts || 0) + 1;
    const maxAttempts = Number(job.maxAttempts || 3);

    if (ocrFailed && attempts < maxAttempts) {
      // Retryable OCR failure — put the job back to pending for the next poll.
      await OcrJob.updateOne(
        { _id: job._id },
        {
          $set: {
            status: 'pending',
            attempts,
            error: result?.ocrError || 'OCR extraction failed',
            startedAt: null,
            completedAt: null,
          },
        }
      );
      return { settled: 'retry', attempts };
    }

    await OcrJob.updateOne(
      { _id: job._id },
      {
        $set: {
          status: ocrFailed ? 'failed' : 'completed',
          attempts,
          error: ocrFailed ? result?.ocrError || 'OCR extraction failed' : null,
          completedAt: new Date(),
        },
      }
    );
    return { settled: ocrFailed ? 'failed' : 'completed', result };
  } catch (err) {
    const attempts = Number(job.attempts || 0) + 1;
    const maxAttempts = Number(job.maxAttempts || 3);
    const message = err?.message || 'Unexpected OCR job error';

    if (attempts < maxAttempts) {
      await OcrJob.updateOne(
        { _id: job._id },
        {
          $set: {
            status: 'pending',
            attempts,
            error: message,
            startedAt: null,
            completedAt: null,
          },
        }
      );
      return { settled: 'retry', attempts, error: message };
    }

    await OcrJob.updateOne(
      { _id: job._id },
      {
        $set: {
          status: 'failed',
          attempts,
          error: message,
          completedAt: new Date(),
        },
      }
    );
    return { settled: 'failed', attempts, error: message };
  }
}

module.exports = { processOcrJob };
