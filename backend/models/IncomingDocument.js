
const mongoose = require('mongoose');

const documentVersionSchema = new mongoose.Schema({
  version: { type: Number, required: true },
  filePath: { type: String, required: true },
  ocrText: { type: String, default: null },
  ocrStatus: {
    type: String,
    enum: ['pending', 'processing', 'completed', 'failed', null],
    default: null,
  },
  ocrError: { type: String, default: null },
  sha256: { type: String, default: null },
  fileSize: { type: Number, default: null },
  uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  uploadedAt: { type: Date, default: Date.now },
  note: { type: String, default: null },
}, { _id: false });

const incomingDocumentSchema = new mongoose.Schema({
  serialNumber: { type: Number, required: true },
  year: { 
    type: Number, 
    required: true, 
    default: () => new Date().getFullYear() // Automatically set to the current year 
  },
  arrivalDate: { type: Date, required: true },
  correspondenceNumber: { type: String, required: true },
  correspondenceDate: { type: Date, required: true },
  typeDocument: { type: String, required: false },
  activity: { 
    type: String, 
    required: false, 
    default: null 
  },
  dateActivity: {
    type: Date,
    required: false,
    default: null
  },
  source: { type: String, required: false },
  subject: { type: String, required: true },
  scannedDocument: { type: String, required: false, default: null },
  currentVersion: { type: Number, default: 1, min: 1 },
  versions: { type: [documentVersionSchema], default: [] },
  ocrText: { // New field for storing OCR-extracted text
    type: String, 
    required: false, 
    default: null 
  },
  // ASYNC OCR FIX: Track background OCR lifecycle in MongoDB without blocking scan/save
  ocrStatus: {
    type: String,
    enum: ['pending', 'processing', 'completed', 'failed'],
    default: null,
  },
  ocrError: {
    type: String,
    default: null,
  },
  assignedTo: [{
    id: { type: mongoose.Schema.Types.ObjectId, ref: "Department" },
    name: { type: String }
  }], 
  answer: { 
    type: mongoose.Schema.Types.ObjectId, 
    ref: "OutgoingDocument", 
    default: null 
  }, // perform by AdminDepartment 
  responsibleUser: { 
    type: mongoose.Schema.Types.ObjectId, 
    ref: "User", 
    default: null, 
    required: false
  }, // perform by 'AdminDepartment
  folder: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Folder",
    default: null,
  }, // Classement du document
  createdBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: false
  },
  isDeleted: {
    type: Boolean,
    default: false,
    index: true
  },
  deletedAt: {
    type: Date,
    default: null
  },
  deletedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    default: null
  },
  isIndexed: {
    type: Boolean,
    default: false,
    index: true
  },
  indexError: {
    type: String,
    default: null
  },
  lastIndexAttempt: {
    type: Date,
    default: null
  },
  indexAttempts: {
    type: Number,
    default: 0
  },
  createdAt: { type: Date, default: Date.now },
});

// Ensure unique combination of serialNumber and year for active (non-deleted) documents
incomingDocumentSchema.index(
  { serialNumber: 1, year: 1 },
  { unique: true, partialFilterExpression: { isDeleted: false } }
);
incomingDocumentSchema.index({ "assignedTo.id": 1 });
incomingDocumentSchema.index({ dateActivity: 1 });
incomingDocumentSchema.index({ createdAt: -1 });

// Index composés pour la scalabilité massive (tri par date sur une année avec ou sans département)
incomingDocumentSchema.index({ year: 1, createdAt: -1, isDeleted: 1 });
incomingDocumentSchema.index({ "assignedTo.id": 1, year: 1, createdAt: -1 });

// ═══════════════════════════════════════════════════════════════
// HOOKS RAG — Auto-indexation vectorielle (non-bloquant)
// ═══════════════════════════════════════════════════════════════

incomingDocumentSchema.post('save', function (doc) {
  setImmediate(async () => {
    try {
      const { indexDocument, removeFromIndex } = require('../services/semanticIndexer');
      if (doc.isDeleted) {
        await removeFromIndex(doc._id, 'incoming');
        await doc.constructor.updateOne(
          { _id: doc._id },
          { $set: { isIndexed: false, indexError: null } }
        );
        console.log(`[RAG Auto-Index] 🗑️ Incoming #${doc._id} supprimé de l'index (soft-delete)`);
        return;
      }
      if (doc.ocrStatus === 'pending' || doc.ocrStatus === 'processing') {
        return;
      }
      const result = await indexDocument(doc, 'incoming');
      if (result && result.success) {
        await doc.constructor.updateOne(
          { _id: doc._id },
          { $set: { isIndexed: true, indexError: null, lastIndexAttempt: new Date() } }
        );
        console.log(`[RAG Auto-Index] ✅ Incoming #${doc._id} indexé`);
      } else {
        const errorMsg = (result && (result.error || result.reason)) || 'Unknown indexing error';
        await doc.constructor.updateOne(
          { _id: doc._id },
          {
            $set: { isIndexed: false, indexError: String(errorMsg), lastIndexAttempt: new Date() },
            $inc: { indexAttempts: 1 }
          }
        );
        console.error(`[RAG Auto-Index] ⚠️ Incoming #${doc._id} échec :`, errorMsg);
      }
    } catch (err) {
      try {
        await doc.constructor.updateOne(
          { _id: doc._id },
          {
            $set: { isIndexed: false, indexError: err.message, lastIndexAttempt: new Date() },
            $inc: { indexAttempts: 1 }
          }
        );
      } catch (innerErr) {
        // ignore
      }
      console.error(`[RAG Auto-Index] ⚠️ Incoming #${doc._id} :`, err.message);
    }
  });
});

incomingDocumentSchema.post('findOneAndUpdate', function (doc) {
  if (!doc) return;
  setImmediate(async () => {
    try {
      const { indexDocument, removeFromIndex } = require('../services/semanticIndexer');
      if (doc.isDeleted) {
        await removeFromIndex(doc._id, 'incoming');
        await doc.constructor.updateOne(
          { _id: doc._id },
          { $set: { isIndexed: false, indexError: null } }
        );
        console.log(`[RAG Auto-Index] 🗑️ Incoming #${doc._id} retiré après update soft-delete`);
        return;
      }
      if (doc.ocrStatus === 'pending' || doc.ocrStatus === 'processing') {
        return;
      }
      const result = await indexDocument(doc, 'incoming');
      if (result && result.success) {
        await doc.constructor.updateOne(
          { _id: doc._id },
          { $set: { isIndexed: true, indexError: null, lastIndexAttempt: new Date() } }
        );
        console.log(`[RAG Auto-Index] ✅ Incoming #${doc._id} réindexé`);
      } else {
        const errorMsg = (result && (result.error || result.reason)) || 'Unknown indexing error';
        await doc.constructor.updateOne(
          { _id: doc._id },
          {
            $set: { isIndexed: false, indexError: String(errorMsg), lastIndexAttempt: new Date() },
            $inc: { indexAttempts: 1 }
          }
        );
        console.error(`[RAG Auto-Index] ⚠️ Incoming #${doc._id} réindexation échec :`, errorMsg);
      }
    } catch (err) {
      try {
        await doc.constructor.updateOne(
          { _id: doc._id },
          {
            $set: { isIndexed: false, indexError: err.message, lastIndexAttempt: new Date() },
            $inc: { indexAttempts: 1 }
          }
        );
      } catch (innerErr) {
        // ignore
      }
      console.error(`[RAG Auto-Index] ⚠️ Incoming #${doc._id} :`, err.message);
    }
  });
});

incomingDocumentSchema.post('findOneAndDelete', function (doc) {
  if (!doc) return;
  setImmediate(async () => {
    try {
      const { removeFromIndex } = require('../services/semanticIndexer');
      await removeFromIndex(doc._id, 'incoming');
      console.log(`[RAG Auto-Index] 🗑️ Incoming #${doc._id} retiré`);
    } catch (err) {
      console.error(`[RAG Auto-Index] ⚠️ Delete :`, err.message);
    }
  });
});

const IncomingDocument = mongoose.model("IncomingDocument", incomingDocumentSchema);

module.exports = IncomingDocument;
