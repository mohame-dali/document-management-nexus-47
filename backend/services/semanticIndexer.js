const mongoose = require('mongoose');
const SemanticIndex = require('../models/SemanticIndex');
const ollamaService = require('./ollamaService');
const {
  resolveOrganizationDeptContext,
  isIncomingDocAssignedToDirector,
  isBureauDirecteurDept,
} = require('../utils/incomingVisibilityHelper');

const DEFAULT_CHUNK_SIZE = 900;
const DEFAULT_CHUNK_OVERLAP = 150;
const DEFAULT_MAX_CHUNKS = 25;

let indexMigrationChecked = false;

/**
 * Supprime l'ancien index unique mono-vecteur (documentType, documentId) si présent
 * afin d'autoriser le stockage multi-chunks (documentId, documentType, chunkIndex).
 */
async function ensureChunkedIndexCompatibility() {
  if (indexMigrationChecked) return;
  if (mongoose.connection.readyState !== 1 || !mongoose.connection.db) return;

  try {
    const indexes = await SemanticIndex.collection.indexes();
    const legacyUnique = indexes.find(
      (idx) =>
        idx.name === 'unique_doc_idx' &&
        idx.unique === true &&
        !Object.prototype.hasOwnProperty.call(idx.key || {}, 'chunkIndex')
    );

    if (legacyUnique) {
      await SemanticIndex.collection.dropIndex('unique_doc_idx');
      console.log('[Index] ♻️ Ancien index unique_doc_idx supprimé pour activer le multi-chunking');
    }

    await SemanticIndex.createIndexes();
    indexMigrationChecked = true;
  } catch (err) {
    // Non-bloquant en environnement test ou sans droits admin index
    console.warn('[Index] Vérification index multi-chunk différée:', err.message);
  }
}

/**
 * Découpe un texte long en segments chevauchants (~900 car., chevauchement ~150 car., max 25 chunks)
 */
function splitIntoChunks(rawText, options = {}) {
  const chunkSize = Math.max(200, Number(options.chunkSize) || DEFAULT_CHUNK_SIZE);
  const overlap = Math.min(Math.floor(chunkSize / 2), Math.max(0, Number(options.overlap) ?? DEFAULT_CHUNK_OVERLAP));
  const maxChunks = Math.max(1, Number(options.maxChunks) || DEFAULT_MAX_CHUNKS);

  const normalized = String(rawText || '')
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  if (!normalized) return [];
  if (normalized.length <= chunkSize) return [normalized];

  const chunks = [];
  let start = 0;

  while (start < normalized.length && chunks.length < maxChunks) {
    let end = Math.min(start + chunkSize, normalized.length);

    // Essayer de couper proprement sur une limite de phrase ou de mot vers la fin de la fenêtre
    if (end < normalized.length) {
      const searchWindowStart = Math.max(start + Math.floor(chunkSize * 0.65), start + 1);
      const slice = normalized.slice(searchWindowStart, end);
      const breakCandidates = [
        slice.lastIndexOf('\n'),
        slice.lastIndexOf('. '),
        slice.lastIndexOf('، '),
        slice.lastIndexOf(' '),
      ];
      const bestBreak = Math.max(...breakCandidates);
      if (bestBreak > 0) {
        end = searchWindowStart + bestBreak + 1;
      }
    }

    const chunk = normalized.slice(start, end).trim();
    if (chunk) {
      chunks.push(chunk);
    }

    if (end >= normalized.length) break;

    const nextStart = Math.max(start + 100, end - overlap);
    start = nextStart;
  }

  return chunks;
}

/**
 * Extrait le texte utile d'un document pour l'embedding
 */
function extractSearchableText(doc) {
  const parts = [];
  if (doc.subject) parts.push(doc.subject);
  if (doc.source) {
    const src = typeof doc.source === 'object' ? doc.source.name : doc.source;
    if (src) parts.push(src);
  }
  if (doc.correspondenceNumber) parts.push(doc.correspondenceNumber);
  if (doc.serialNumber) parts.push(doc.serialNumber);
  if (doc.description) parts.push(doc.description);
  if (doc.notes) parts.push(doc.notes);
  if (doc.ocrText) parts.push(doc.ocrText);
  return parts.filter(Boolean).join(' | ').trim();
}

/**
 * Extrait les department IDs d'un document selon son type
 */
function extractDepartmentIds(doc, type) {
  const ids = [];
  const unwrapId = (val) => {
    if (!val) return null;
    if (typeof val === 'string') return val;
    if (val._bsontype === 'ObjectId' || val.constructor?.name === 'ObjectId') return val;
    if (typeof val === 'object') {
      if (val._id && val._id !== val) return unwrapId(val._id);
      if (val.id && val.id !== val) return unwrapId(val.id);
    }
    return val;
  };
  
  if (type === 'incoming') {
    // assignedTo est un array de { id, name }
    if (Array.isArray(doc.assignedTo)) {
      doc.assignedTo.forEach((item) => {
        const id = unwrapId(item?.departmentId || item?.id || item?._id || item);
        if (id && mongoose.Types.ObjectId.isValid(id)) {
          ids.push(id);
        }
      });
    }
    // Fallback : un seul champ departmentId
    if (ids.length === 0 && doc.departmentId) {
      const fallbackId = unwrapId(doc.departmentId);
      if (fallbackId && mongoose.Types.ObjectId.isValid(fallbackId)) {
        ids.push(fallbackId);
      }
    }
  } else if (type === 'outgoing') {
    // source.id est un ObjectId unique
    const srcId = unwrapId(doc.source?.id || doc.source?._id || doc.source);
    if (srcId && mongoose.Types.ObjectId.isValid(srcId)) {
      ids.push(srcId);
    }
    if (ids.length === 0 && doc.departmentId) {
      const fallbackId = unwrapId(doc.departmentId);
      if (fallbackId && mongoose.Types.ObjectId.isValid(fallbackId)) {
        ids.push(fallbackId);
      }
    }
  }
  
  return ids;
}

/**
 * Détermine si le document relève du périmètre confidentiel (flag explicite ou Bureau Directeur uniquement)
 */
async function resolveDocumentConfidentiality(doc, type, deptIds = []) {
  if (!doc) return false;
  if (doc.isConfidential === true) return true;

  try {
    const orgCtx = await resolveOrganizationDeptContext();
    const bdDeptIds = orgCtx?.bdDeptIds || new Set();

    if (type === 'incoming') {
      if (deptIds.length > 0 && bdDeptIds.size > 0) {
        const allBd = deptIds.every((id) => bdDeptIds.has(String(id)));
        if (allBd) return true;
      }
      if (deptIds.length === 0 && isIncomingDocAssignedToDirector(doc, orgCtx)) {
        return true;
      }
      return false;
    }

    if (type === 'outgoing') {
      const primaryDeptId = deptIds[0] ? String(deptIds[0]) : null;
      if (primaryDeptId && bdDeptIds.has(primaryDeptId)) {
        return true;
      }
      if (doc.source && typeof doc.source === 'object' && isBureauDirecteurDept(doc.source, orgCtx?.orgSettings)) {
        return true;
      }
    }
  } catch (_) {
    // Fallback silencieux si contexte org indisponible en test isolé
  }

  return false;
}

/**
 * Indexe UN document (create ou update) avec découpage en chunks chevauchants
 */
async function indexDocument(doc, type) {
  try {
    if (!doc || !doc._id) {
      return { skipped: true, reason: 'invalid_document' };
    }

    if (doc.isDeleted === true) {
      await removeFromIndex(doc._id, type);
      return { skipped: true, removed: true, reason: 'document_deleted' };
    }

    const text = extractSearchableText(doc);
    
    if (!text || text.length < 20) {
      return { skipped: true, reason: 'text_too_short' };
    }

    await ensureChunkedIndexCompatibility();

    let sourceVal = '';
    if (doc.source) {
      sourceVal = typeof doc.source === 'object' ? (doc.source.name || '') : String(doc.source);
    }

    const deptIds = extractDepartmentIds(doc, type);
    const primaryDepartment = deptIds[0] || null;
    const isConfidential = await resolveDocumentConfidentiality(doc, type, deptIds);
    const yearVal = doc.year || (doc.createdAt ? new Date(doc.createdAt).getFullYear() : new Date().getFullYear());
    const serialVal = doc.serialNumber ? String(doc.serialNumber) : '';

    const chunks = splitIntoChunks(text, {
      chunkSize: DEFAULT_CHUNK_SIZE,
      overlap: DEFAULT_CHUNK_OVERLAP,
      maxChunks: DEFAULT_MAX_CHUNKS,
    });

    if (chunks.length === 0) {
      return { skipped: true, reason: 'text_too_short' };
    }

    const headerContext = [
      doc.subject ? String(doc.subject).trim() : '',
      serialVal ? `${serialVal}/${yearVal}` : '',
      sourceVal ? sourceVal.trim() : '',
    ].filter(Boolean).join(' — ');

    let lastModel = ollamaService.MODELS.embedding;
    let lastDim = 0;

    for (let chunkIndex = 0; chunkIndex < chunks.length; chunkIndex++) {
      const chunkText = chunks[chunkIndex];
      const embeddingInput =
        chunkIndex > 0 && headerContext
          ? `[${headerContext}] ${chunkText}`
          : chunkText;

      const embResult = await ollamaService.getEmbeddingWithMeta(embeddingInput);
      const embedding = Array.isArray(embResult) ? embResult : embResult.vector;
      const embeddingModel = (!Array.isArray(embResult) && embResult.model) || ollamaService.MODELS.embedding;
      const embeddingDimension =
        (!Array.isArray(embResult) && embResult.dimension) ||
        (Array.isArray(embedding) ? embedding.length : 0);

      lastModel = embeddingModel;
      lastDim = embeddingDimension;

      await SemanticIndex.findOneAndUpdate(
        { documentType: type, documentId: doc._id, chunkIndex },
        {
          documentType: type,
          documentId: doc._id,
          chunkIndex,
          chunkText,
          sourceText: chunkText,
          isConfidential,
          department: primaryDepartment,
          embedding,
          metadata: {
            subject: doc.subject || '',
            serialNumber: serialVal,
            year: yearVal,
            source: sourceVal,
            status: doc.status || '',
            documentDate: doc.arrivalDate || doc.issueDate || doc.createdAt || new Date(),
            createdAt: doc.createdAt || new Date(),
            // 🆕 RBAC : département(s)
            ...(type === 'incoming'
              ? { departmentIds: deptIds }
              : { departmentId: primaryDepartment }
            ),
          },
          embeddingModel,
          embeddingDimension,
          indexedAt: new Date(),
        },
        { upsert: true, new: true }
      );
    }

    // Supprimer les anciens chunks excédentaires si le document a été raccourci
    await SemanticIndex.deleteMany({
      documentType: type,
      documentId: doc._id,
      chunkIndex: { $gte: chunks.length },
    });

    console.log(
      `[Index] Doc #${doc.serialNumber} → ${chunks.length} chunk(s), depts: ${deptIds.length > 0 ? deptIds.join(', ') : 'N/A'}, confidential=${isConfidential} (${lastModel}, ${lastDim}d)`
    );

    return {
      success: true,
      documentId: doc._id.toString(),
      chunksCount: chunks.length,
    };
  } catch (error) {
    const errorDetails = error.ollamaError || error.original || error.message;
    console.error(
      `[Index] Erreur pour ${doc._id}:`,
      error.message,
      error.ollamaError ? `(Ollama: ${error.ollamaError})` : '',
      error.original ? `(${error.original})` : ''
    );
    return { success: false, error: errorDetails, code: error.code };
  }
}

/**
 * Supprime tous les chunks d'un document de l'index
 */
async function removeFromIndex(documentId, type) {
  try {
    await SemanticIndex.deleteMany({
      documentType: type,
      documentId,
    });
    return { success: true };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

module.exports = {
  splitIntoChunks,
  extractSearchableText,
  extractDepartmentIds,
  resolveDocumentConfidentiality,
  ensureChunkedIndexCompatibility,
  indexDocument,
  removeFromIndex,
};
