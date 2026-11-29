
const express = require('express');
const {
  getIncomingDocuments,
  getIncomingDocument,
  reindexIncomingDocument,
  createIncomingDocument,
  updateIncomingDocument,
  deleteIncomingDocument,
  assignToFolder,
  assignResponsible,
  addAnswer,
  searchIncomingDocuments,
  getPendingCount
} = require('../controllers/incomingDocuments');

const { protect, authorize, checkDepartmentAccess } = require('../middleware/auth');
const { uploadDocument } = require('../middleware/upload');
const { auditDocumentActivity } = require('../middleware/auditMiddleware');

const router = express.Router();

// Protect all routes
router.use(protect);

// Search route - MUST come before /:id route
router.get('/search', searchIncomingDocuments);

// Available years route - MUST come before /:id route
router.get('/years/available', async (req, res) => {
  try {
    const IncomingDocument = require('../models/IncomingDocument');
    const years = await IncomingDocument.distinct('year', { isDeleted: { $ne: true } });
    const sorted = years.filter(y => y != null && !isNaN(y)).sort((a, b) => b - a);
    res.json({ success: true, data: sorted });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

// Pending count route - MUST come before /:id route
router.get('/pending/count', protect, getPendingCount);

// Routes accessible to all authenticated users
router.route('/')
  .get(auditDocumentActivity('document_view'), getIncomingDocuments)
  .post(
    protect,
    authorize('Admin', 'AdminTuningDesk'), 
    uploadDocument,
    auditDocumentActivity('document_create'), 
    createIncomingDocument
  );

// Routes for specific documents
router.route('/:id')
  .get(auditDocumentActivity('document_view'), getIncomingDocument)
  .put(
    authorize('Admin', 'AdminTuningDesk', 'AdminDepartment'), 
    uploadDocument,
    auditDocumentActivity('document_update'), 
    updateIncomingDocument
  )
  .delete(
    authorize('Admin', 'AdminTuningDesk'),
    auditDocumentActivity('document_delete'), 
    deleteIncomingDocument
  );

// AdminDepartment routes  
router.put('/:id/folder', 
  authorize('AdminDepartment'), 
  checkDepartmentAccess(),
  auditDocumentActivity('document_moved_to_folder'),
  assignToFolder
);

router.put('/:id/responsible', 
  authorize('AdminDepartment', 'Admin'), 
  checkDepartmentAccess(),
  auditDocumentActivity('document_update'),
  assignResponsible
);

// Answer routes - Updated to support POST method
router.post('/:id/answer', 
  authorize('AdminDepartment', 'User'), 
  checkDepartmentAccess(), 
  uploadDocument,
  auditDocumentActivity('document_update'), 
  addAnswer
);

router.post('/:id/reindex',
  authorize('Admin', 'AdminDepartment', 'AdminTuningDesk'),
  auditDocumentActivity('document_update'),
  reindexIncomingDocument
);

module.exports = router;
