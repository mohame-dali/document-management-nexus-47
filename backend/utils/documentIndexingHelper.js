const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const SemanticIndex = require('../models/SemanticIndex');
const IncomingDocument = require('../models/IncomingDocument');
const OrganizationSettings = require('../models/OrganizationSettings');
const ErrorResponse = require('./errorResponse');
const { extractTextFromPDF } = require('./ocrProcessor');
const { indexDocument } = require('../services/semanticIndexer');
const { resolveCourrierRoot } = require('./documentHelper');

function extractId(value) {
  if (!value) return null;
  if (typeof value === 'string') return value.trim() || null;
  if (typeof value === 'object') {
    if (value._id) return value._id.toString();
    if (value.id) return String(value.id);
    if (typeof value.toString === 'function') {
      const str = value.toString();
      return str === '[object Object]' ? null : str;
    }
  }
  return String(value);
}

/**
 * Compute unified OCR + Semantic (RAG) indexing status for a document.
 */
function buildIndexingInfo(doc, semanticRecord = null) {
  const hasScannedFile = Boolean(doc?.scannedDocument && String(doc.scannedDocument).trim());
  const hasOcrText = Boolean(doc?.ocrText && String(doc.ocrText).trim().length > 0);
  const ocrStatus =
    doc?.ocrStatus || (hasOcrText ? 'completed' : hasScannedFile ? 'pending' : null);
  const ocrError = doc?.ocrError || null;
  const ragIndexed = Boolean(semanticRecord || doc?.isIndexed);
  const indexError = doc?.indexError || null;
  const lastIndexedAt = semanticRecord?.indexedAt || doc?.lastIndexAttempt || null;

  let overallStatus = 'pending';
  if (ocrStatus === 'processing' || ocrStatus === 'pending') {
    overallStatus = 'pending';
  } else if (ocrStatus === 'failed' || (Boolean(indexError) && !ragIndexed)) {
    overallStatus = 'failed';
  } else if (ragIndexed) {
    overallStatus = 'indexed';
  }

  return {
    overallStatus,
    ocrStatus,
    ocrError,
    hasOcrText,
    hasScannedFile,
    ragIndexed,
    indexError,
    lastIndexedAt,
    embeddingModel: semanticRecord?.embeddingModel || null,
    embeddingDimension: semanticRecord?.embeddingDimension || null,
  };
}

/**
 * Safely resolve scannedDocument path strictly within allowed storage roots.
 * Prevents path traversal and arbitrary file reads.
 */
function resolveSafeScannedFilePath(scannedDocument, options = {}) {
  if (!scannedDocument || typeof scannedDocument !== 'string') {
    return { safe: false, exists: false, reason: 'missing_path' };
  }

  const raw = scannedDocument.trim();
  if (!raw || raw.includes('\0')) {
    return { safe: false, exists: false, reason: 'unsafe_path' };
  }

  const backendRoot = path.resolve(options.backendRoot || path.join(__dirname, '..'));
  const courrierRoot = resolveCourrierRoot({ ensureDir: false });
  const allowedRoots = [
    backendRoot,
    courrierRoot,
    path.resolve(backendRoot, 'uploads'),
    path.resolve(backendRoot, 'courrier'),
    process.env.UPLOAD_PATH ? path.resolve(process.env.UPLOAD_PATH) : null,
    process.env.UPLOAD_DIR ? path.resolve(process.env.UPLOAD_DIR) : null,
    ...(Array.isArray(options.extraAllowedRoots)
      ? options.extraAllowedRoots.map((r) => path.resolve(r))
      : []),
  ].filter(Boolean);

  const normalizedInput = raw.replace(/\\/g, '/').replace(/^\/+/, '');
  const isInsideRoot = (candidate, root) =>
    candidate === root || candidate.startsWith(root + path.sep);

  if (path.isAbsolute(raw)) {
    const resolvedAbs = path.resolve(raw);
    const allowed = allowedRoots.some((root) => isInsideRoot(resolvedAbs, root));
    if (!allowed) {
      return { safe: false, exists: false, reason: 'unsafe_path' };
    }
    return { safe: true, exists: fs.existsSync(resolvedAbs), filePath: resolvedAbs };
  }

  // Try resolving relative path against allowed roots; require strict containment
  for (const root of allowedRoots) {
    const candidate = path.resolve(root, normalizedInput);
    if (!isInsideRoot(candidate, root)) {
      return { safe: false, exists: false, reason: 'unsafe_path' };
    }
    if (fs.existsSync(candidate)) {
      return { safe: true, exists: true, filePath: candidate };
    }

    if (root === courrierRoot && normalizedInput.startsWith('courrier/')) {
      const withinCourrier = path.resolve(courrierRoot, normalizedInput.slice('courrier/'.length));
      if (!isInsideRoot(withinCourrier, courrierRoot)) {
        return { safe: false, exists: false, reason: 'unsafe_path' };
      }
      if (fs.existsSync(withinCourrier)) {
        return { safe: true, exists: true, filePath: withinCourrier };
      }
    }
  }

  // Safe relative path inside backendRoot even if file is missing on disk
  const defaultCandidate = path.resolve(backendRoot, normalizedInput);
  if (!isInsideRoot(defaultCandidate, backendRoot)) {
    return { safe: false, exists: false, reason: 'unsafe_path' };
  }

  return { safe: true, exists: false, filePath: defaultCandidate };
}

async function canUserReindexDocument(user, doc, docType) {
  if (!user || !user.role) return false;
  if (user.role === 'Admin' || user.role === 'AdminTuningDesk') {
    return true;
  }
  if (user.role !== 'AdminDepartment') {
    return false;
  }

  const userActiveDeptId = extractId(user.activeDepartment);
  if (!userActiveDeptId) {
    return false;
  }

  if (docType === 'incoming') {
    if (!doc.assignedTo || doc.assignedTo.length === 0) {
      const settings = await OrganizationSettings.findOne()
        .select('bureauOrdreDepartmentId')
        .lean();
      const bureauOrdreId = settings?.bureauOrdreDepartmentId
        ? settings.bureauOrdreDepartmentId.toString()
        : null;
      return Boolean(bureauOrdreId && userActiveDeptId === bureauOrdreId);
    }

    return doc.assignedTo.some((dept) => {
      const deptId = extractId(dept?.id !== undefined ? dept.id : dept);
      return deptId === userActiveDeptId;
    });
  }

  if (docType === 'outgoing') {
    const sourceDeptId = doc.source ? extractId(doc.source.id) : null;
    if (sourceDeptId && sourceDeptId === userActiveDeptId) {
      return true;
    }

    const referenceIncomingId = extractId(doc.reference);
    if (referenceIncomingId) {
      const incomingDocument = await IncomingDocument.findById(referenceIncomingId).lean();
      if (
        incomingDocument &&
        !incomingDocument.isDeleted &&
        Array.isArray(incomingDocument.assignedTo)
      ) {
        return incomingDocument.assignedTo.some((dept) => {
          const deptId = extractId(dept?.id !== undefined ? dept.id : dept);
          return deptId === userActiveDeptId;
        });
      }
    }
  }

  return false;
}

/**
 * Re-extract OCR text (if scanned PDF exists) and rebuild SemanticIndex entry.
 */
async function reindexDocumentRecord({
  Model,
  SemanticIndexModel = SemanticIndex,
  ocrExtractor = extractTextFromPDF,
  indexer = indexDocument,
  docType,
  documentId,
  user,
  fetchUpdatedDoc,
  resolvePathOptions = {},
}) {
  const cleanId = String(
    typeof documentId === 'object' ? documentId?.id || documentId?._id || documentId : documentId
  );

  if (!mongoose.Types.ObjectId.isValid(cleanId)) {
    throw new ErrorResponse(`Invalid document ID format: ${cleanId}`, 400);
  }

  const doc = await Model.findById(cleanId);
  if (!doc || doc.isDeleted) {
    throw new ErrorResponse(`Document not found with id of ${cleanId}`, 404);
  }

  const allowed = await canUserReindexDocument(user, doc, docType);
  if (!allowed) {
    throw new ErrorResponse('Not authorized to reindex this document', 403);
  }

  let nextOcrText = doc.ocrText || null;
  let nextOcrStatus = doc.ocrStatus || null;
  let nextOcrError = null;

  if (doc.scannedDocument && String(doc.scannedDocument).trim()) {
    const pathCheck = resolveSafeScannedFilePath(doc.scannedDocument, resolvePathOptions);
    if (!pathCheck.safe) {
      nextOcrStatus = 'failed';
      nextOcrError = 'Chemin du fichier numérisé invalide.';
    } else if (!pathCheck.exists) {
      nextOcrStatus = 'failed';
      nextOcrError = 'Fichier PDF numérisé introuvable sur le serveur.';
    } else {
      try {
        const extracted = await ocrExtractor(pathCheck.filePath, 'ara+fra+eng');
        nextOcrText = extracted && String(extracted).trim() ? String(extracted) : '';
        nextOcrStatus = 'completed';
        nextOcrError = null;
      } catch (ocrErr) {
        nextOcrStatus = 'failed';
        nextOcrError = ocrErr?.message || 'Erreur lors de l’extraction OCR.';
      }
    }
  } else {
    nextOcrStatus = nextOcrText ? 'completed' : null;
  }

  const plainDoc = doc.toObject ? doc.toObject() : { ...doc };
  const docForIndexing = {
    ...plainDoc,
    ocrText: nextOcrText,
    ocrStatus: nextOcrStatus,
    ocrError: nextOcrError,
  };

  let ragResult = null;
  let nextIsIndexed = false;
  let nextIndexError = null;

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

  const updateSet = {
    ocrText: nextOcrText,
    ocrStatus: nextOcrStatus,
    ocrError: nextOcrError,
    isIndexed: nextIsIndexed,
    indexError: nextIndexError,
    lastIndexAttempt: new Date(),
  };

  if (Array.isArray(doc.versions) && doc.versions.length > 0) {
    const targetVer = Number(doc.currentVersion) || doc.versions[doc.versions.length - 1]?.version;
    const idx = doc.versions.findIndex((v) => Number(v?.version) === targetVer);
    const resolvedIdx = idx >= 0 ? idx : doc.versions.length - 1;
    if (resolvedIdx >= 0) {
      updateSet[`versions.${resolvedIdx}.ocrText`] = nextOcrText;
      updateSet[`versions.${resolvedIdx}.ocrStatus`] = nextOcrStatus;
      updateSet[`versions.${resolvedIdx}.ocrError`] = nextOcrError;
    }
  }

  await Model.updateOne(
    { _id: doc._id },
    {
      $set: updateSet,
      $inc: { indexAttempts: 1 },
    }
  );

  const activeVersion = Number(doc.currentVersion) || 1;
  if (Array.isArray(doc.versions) && doc.versions.length > 0) {
    await Model.updateOne(
      { _id: doc._id, 'versions.version': activeVersion },
      {
        $set: {
          'versions.$.ocrText': nextOcrText,
          'versions.$.ocrStatus': nextOcrStatus,
          'versions.$.ocrError': nextOcrError,
        },
      }
    ).catch(() => {});
  }

  const updatedDoc = fetchUpdatedDoc
    ? await fetchUpdatedDoc(doc._id)
    : await Model.findById(doc._id);
  const updatedPlain = updatedDoc?.toObject ? updatedDoc.toObject() : { ...(updatedDoc || docForIndexing) };

  const semanticRecord = await SemanticIndexModel.findOne({
    documentType: docType,
    documentId: doc._id,
  })
    .select('indexedAt embeddingDimension embeddingModel')
    .lean();

  const indexingInfo = buildIndexingInfo(updatedPlain, semanticRecord);
  updatedPlain.indexingInfo = indexingInfo;

  return {
    document: updatedPlain,
    indexingInfo,
    ocrStatus: nextOcrStatus,
    ragResult,
  };
}

module.exports = {
  extractId,
  buildIndexingInfo,
  resolveSafeScannedFilePath,
  canUserReindexDocument,
  reindexDocumentRecord,
};
