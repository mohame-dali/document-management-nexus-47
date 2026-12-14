const mongoose = require('mongoose');
const SemanticIndex = require('../models/SemanticIndex');
const { getEmbeddingWithMeta, MODELS } = require('./ollamaService');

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
 * Indexe UN document (create ou update)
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

    const embResult = await getEmbeddingWithMeta(text);
    const embedding = Array.isArray(embResult) ? embResult : embResult.vector;
    const embeddingModel = (!Array.isArray(embResult) && embResult.model) || MODELS.embedding;
    const embeddingDimension = (!Array.isArray(embResult) && embResult.dimension) || (Array.isArray(embedding) ? embedding.length : 0);

    let sourceVal = '';
    if (doc.source) {
      sourceVal = typeof doc.source === 'object' ? (doc.source.name || '') : String(doc.source);
    }

    const deptIds = extractDepartmentIds(doc, type);
    console.log(`[Index] Doc #${doc.serialNumber} → depts: ${deptIds.length > 0 ? deptIds.join(', ') : 'N/A'} (${embeddingModel}, ${embeddingDimension}d)`);

    await SemanticIndex.findOneAndUpdate(
      { documentType: type, documentId: doc._id },
      {
        documentType: type,
        documentId: doc._id,
        sourceText: text.substring(0, 4000),
        embedding,
        metadata: {
          subject: doc.subject || '',
          serialNumber: doc.serialNumber ? String(doc.serialNumber) : '',
          year: doc.year || (doc.createdAt ? new Date(doc.createdAt).getFullYear() : new Date().getFullYear()),
          source: sourceVal,
          status: doc.status || '',
          documentDate: doc.arrivalDate || doc.issueDate || doc.createdAt || new Date(),
          createdAt: doc.createdAt || new Date(),
          // 🆕 RBAC : département(s)
          ...(type === 'incoming' 
            ? { departmentIds: extractDepartmentIds(doc, 'incoming') }
            : { departmentId: extractDepartmentIds(doc, 'outgoing')[0] || null }
          ),
        },
        embeddingModel,
        embeddingDimension,
        indexedAt: new Date(),
      },
      { upsert: true, new: true }
    );

    return { success: true, documentId: doc._id.toString() };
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
 * Supprime un document de l'index
 */
async function removeFromIndex(documentId, type) {
  try {
    await SemanticIndex.deleteOne({ 
      documentType: type, 
      documentId 
    });
    return { success: true };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

module.exports = {
  extractSearchableText,
  extractDepartmentIds,
  indexDocument,
  removeFromIndex,
};
