const mongoose = require('mongoose');

/**
 * Persistent OCR background job.
 * One job per (docType, documentId) — survives PM2 restarts so queued OCR work
 * is never lost. The in-memory documentProcessingQueue remains the fast path;
 * this collection is the durable record + fallback worker source.
 */
const ocrJobSchema = new mongoose.Schema(
  {
    docType: {
      type: String,
      enum: ['incoming', 'outgoing'],
      required: true,
      index: true,
    },
    documentId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
    },
    filePath: { type: String, default: null },
    language: { type: String, default: 'ara+fra+eng' },
    status: {
      type: String,
      enum: ['pending', 'processing', 'completed', 'failed'],
      default: 'pending',
      index: true,
    },
    reason: { type: String, default: 'auto' },
    forceOcr: { type: Boolean, default: false },
    forceIndex: { type: Boolean, default: false },
    attempts: { type: Number, default: 0 },
    maxAttempts: { type: Number, default: 3 },
    error: { type: String, default: null },
    startedAt: { type: Date, default: null },
    completedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

ocrJobSchema.index({ docType: 1, documentId: 1 }, { unique: true });
ocrJobSchema.index({ status: 1, createdAt: 1 });

module.exports = mongoose.model('OcrJob', ocrJobSchema);
