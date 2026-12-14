const IncomingDocument = require('../../models/IncomingDocument');
const SemanticIndex = require('../../models/SemanticIndex');
const ErrorResponse = require('../../utils/errorResponse');
const { buildIndexingInfo, reindexDocumentRecord } = require('../../utils/documentIndexingHelper');
const { canUserAccessIncomingDocument } = require('../../utils/incomingVisibilityHelper');
const mongoose = require('mongoose');

async function findPopulatedIncomingById(id) {
  return IncomingDocument.findById(id)
    .populate('assignedTo.id')
    .populate({
      path: 'responsibleUser',
      select: 'username role photo personnelId',
      populate: { path: 'personnelId', select: 'nom prenom poste' }
    })
    .populate('answer')
    .populate('folder');
}

async function attachIncomingIndexingInfo(document) {
  const plain = document.toObject ? document.toObject() : { ...document };
  const semanticRecord = await SemanticIndex.findOne({
    documentType: 'incoming',
    documentId: document._id,
  })
    .select('indexedAt embeddingDimension embeddingModel')
    .lean();
  plain.indexingInfo = buildIndexingInfo(plain, semanticRecord);
  return plain;
}

// @desc    Get single incoming document
// @route   GET /api/incoming-documents/:id
// @access  Private
exports.getIncomingDocument = async (req, res, next) => {
  try {
    let documentId = req.params.id;
    
    // Handle case where id might be an object or invalid format
    if (typeof documentId === 'object') {
      documentId = documentId.id || documentId._id || documentId;
    }
    
    // Ensure we have a string
    documentId = String(documentId);
    
    // Validate ObjectId format
    if (!mongoose.Types.ObjectId.isValid(documentId)) {
      return next(
        new ErrorResponse(`Invalid document ID format: ${documentId}`, 400)
      );
    }
    
    const document = await findPopulatedIncomingById(documentId);
    
    if (!document || document.isDeleted) {
      return next(
        new ErrorResponse(`Document not found with id of ${documentId}`, 404)
      );
    }
    
    const access = await canUserAccessIncomingDocument(req.user, document);
    if (!access.allowed) {
      const msg =
        access.reason === 'no_active_department'
          ? 'No active department selected'
          : access.reason === 'unassigned'
            ? 'Not authorized to access unassigned document'
            : 'Not authorized to access this document';
      return next(new ErrorResponse(msg, 403));
    }

    const payload = await attachIncomingIndexingInfo(document);
    return res.status(200).json({
      success: true,
      data: payload
    });
  } catch (err) {
    console.error('Error in getIncomingDocument:', err);
    next(err);
  }
};

// @desc    Retry OCR extraction and semantic RAG indexing on an incoming document
// @route   POST /api/incoming-documents/:id/reindex
// @access  Private (Admin, AdminDepartment, AdminTuningDesk)
exports.reindexIncomingDocument = async (req, res, next) => {
  try {
    const result = await reindexDocumentRecord({
      Model: IncomingDocument,
      docType: 'incoming',
      documentId: req.params.id,
      user: req.user,
      fetchUpdatedDoc: findPopulatedIncomingById,
    });

    return res.status(200).json({
      success: true,
      data: result.document,
      indexingInfo: result.indexingInfo,
    });
  } catch (err) {
    console.error('Error in reindexIncomingDocument:', err);
    next(err);
  }
};
