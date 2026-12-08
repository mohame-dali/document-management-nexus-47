
const IncomingDocument = require('../../../models/IncomingDocument');
const ErrorResponse = require('../../../utils/errorResponse');
const { getNextSerialNumber, createYearFolder, getDocumentPath, resolveCourrierFilePath } = require('../../../utils/documentHelper');
const { handleUploadedFile } = require('../../../utils/fileUploadHandler');
const { handleScannedDocument } = require('../../../utils/scannedDocumentHandler');
const { 
  validateIncomingDocumentFields, 
  processDepartmentAssignments 
} = require('../../../utils/documentValidation');
const { createActivityNotifications } = require('../../../utils/activityNotificationHelper');
const { buildInitialVersionState } = require('../../../utils/documentVersionHelper');
const { computeFileSha256 } = require('../../../utils/fileSecurity');
const { enqueueDocumentProcessing } = require('../../../services/documentProcessingQueue');
const fs = require('fs');

function cleanupFileOnRollback(filePath) {
  if (!filePath) return;
  try {
    if (fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
      fs.unlinkSync(filePath);
      console.log('[Rollback] Deleted orphan file after DB failure:', filePath);
    }
  } catch (cleanupErr) {
    console.warn('[Rollback] Failed to delete orphan file:', filePath, cleanupErr.message);
  }
}

// @desc    Create new incoming document
// @route   POST /api/incoming-documents
// @access  Private/Admin/AdminTuningDesk
exports.createIncomingDocument = async (req, res, next) => {
  let newlyStoredFileAbsPath = null;
  let documentSaved = false;
  try {
    console.log('Creating incoming document with body:', JSON.stringify(req.body, null, 2));
    console.log('File info:', req.file ? {
      filename: req.file.filename,
      originalname: req.file.originalname,
      path: req.file.path
    } : 'No file uploaded');
    
    // Get document data from request body
    const {
      arrivalDate,
      correspondenceNumber,
      correspondenceDate,
      typeDocument,
      activity,
      dateActivity,
      source,
      subject,
      departmentIds,
      serialNumber: providedSerialNumber,
      year: providedYear,
      scannedDocumentPath: providedScannedDocumentPath,
      ocrText: providedOcrText
    } = req.body;
    
    console.log('Scanned document path from request:', providedScannedDocumentPath);
    console.log('OCR text from request:', providedOcrText ? 'Present' : 'Not present');
    
    // Validate required fields
    validateIncomingDocumentFields(req.body);
    
    // Get the next serial number for the current year in arrivalDate
    const userDate = new Date(arrivalDate);
    const yearIncom = providedYear || userDate.getFullYear();
    const serialNumber = providedSerialNumber || await getNextSerialNumber(yearIncom, 'incoming');
    
    console.log('Generated serial number:', serialNumber, 'for year:', yearIncom);
    
    // Define the final folder path
    const finalFolderPath = getDocumentPath('incoming', yearIncom);
    await createYearFolder(finalFolderPath);
    console.log('Final folder path:', finalFolderPath);
    
    // Handle document upload or use scanned document
    let finalDocumentPath = null;
    let ocrText = providedOcrText || null;
    let ocrStatus = ocrText ? 'completed' : null;
    let ocrError = null;
    let needsBackgroundOcr = false;
    const scanId = req.body.scanId ? String(req.body.scanId).trim() : '';
    
    if (req.file) {
      // Handle file upload
      console.log('Processing uploaded file');
      const result = await handleUploadedFile(req.file, serialNumber, finalFolderPath, 'incoming');
      finalDocumentPath = result.finalDocumentPath;
      newlyStoredFileAbsPath = result.absoluteFilePath || resolveCourrierFilePath(finalDocumentPath);
      ocrText = result.ocrText || ocrText;
      ocrStatus = result.ocrStatus || (ocrText ? 'completed' : null);
      ocrError = result.ocrError || null;
      needsBackgroundOcr = Boolean(result.needsBackgroundOcr) && !ocrText;
      console.log('Handled uploaded file, path:', finalDocumentPath);
    } else if (providedScannedDocumentPath && providedScannedDocumentPath.trim() !== '') {
      // Handle scanned document - pass the full details
      console.log('Processing scanned document with path:', providedScannedDocumentPath);
      try {
        const result = await handleScannedDocument(
          req.user._id, 
          serialNumber, 
          finalFolderPath, 
          'incoming', 
          providedScannedDocumentPath, 
          providedOcrText,
          { scanId }
        );
        finalDocumentPath = result.finalDocumentPath;
        if (result.copiedToDisk && result.absoluteFilePath) {
          newlyStoredFileAbsPath = result.absoluteFilePath;
        }
        ocrText = result.ocrText || ocrText;
        ocrStatus = result.ocrStatus || (ocrText ? 'completed' : null);
        ocrError = result.ocrError || null;
        needsBackgroundOcr = Boolean(result.needsBackgroundOcr) && !ocrText;
        console.log('Handled scanned document successfully, final path:', finalDocumentPath);
      } catch (scanError) {
        console.error('Error processing scanned document:', scanError);
        return next(new ErrorResponse('Failed to process scanned document', 500));
      }
    } else {
      console.log('No file or scanned document provided');
    }
    
    console.log('Final document path before saving:', finalDocumentPath);
    
    // Process department assignments
    const assignedTo = await processDepartmentAssignments(departmentIds);
    
    let initialSha256 = null;
    let initialFileSize = null;
    if (finalDocumentPath) {
      try {
        const absFilePath = newlyStoredFileAbsPath || resolveCourrierFilePath(finalDocumentPath);
        if (absFilePath && fs.existsSync(absFilePath) && fs.statSync(absFilePath).isFile()) {
          initialFileSize = fs.statSync(absFilePath).size;
          initialSha256 = computeFileSha256(absFilePath);
        }
      } catch (_) {}
    }

    const versionState = buildInitialVersionState(finalDocumentPath, {
      ocrText,
      ocrStatus,
      ocrError,
      sha256: initialSha256,
      fileSize: initialFileSize,
      uploadedBy: req.user._id,
    });

    // Create document
    const documentData = {
      serialNumber,
      year: yearIncom,
      arrivalDate,
      correspondenceNumber,
      correspondenceDate,
      typeDocument,
      activity,
      source,
      subject,
      scannedDocument: finalDocumentPath,
      currentVersion: versionState.currentVersion,
      versions: versionState.versions,
      ocrText,
      ocrStatus,
      ocrError,
      assignedTo,
      createdBy: req.user._id
    };

    // Add dateActivity only if activity is provided
    if (activity && dateActivity) {
      documentData.dateActivity = new Date(dateActivity);
    }

    let document = await IncomingDocument.create(documentData);
    documentSaved = true;

    // ASYNC OCR FIX: Link newly created document to active scanId so background OCR persists ocrText to DB when finished
    let scanOcrInProgress = false;
    if (scanId) {
      const scannerService = require('../../../utils/scanner');
      const statusManager = scannerService.getStatusManager();
      const job = statusManager.getJob(scanId);
      if (job) {
        if (job.ocrStatus === 'completed' && !document.ocrText && job.ocrText) {
          document = await IncomingDocument.findByIdAndUpdate(
            document._id,
            { ocrText: job.ocrText, ocrStatus: 'completed', ocrError: null },
            { new: true }
          );
        } else if (job.ocrInProgress || job.ocrStatus === 'processing') {
          scanOcrInProgress = true;
          statusManager.attachDocumentToJob(scanId, {
            targetDocumentId: document._id,
            targetDocumentType: 'incoming',
          });
        }
      }
    }

    // Automatically enqueue non-blocking background OCR + indexing when a file/PDF is attached
    if (!scanOcrInProgress && document.scannedDocument && (needsBackgroundOcr || document.ocrStatus === 'pending' || !document.ocrText)) {
      enqueueDocumentProcessing({
        docType: 'incoming',
        documentId: document._id,
        forceOcr: !document.ocrText,
        forceIndex: true,
        reason: 'create',
      });
    }
    
    // Create activity notifications if both activity and dateActivity are provided
    if (activity && dateActivity) {
      try {
        await createActivityNotifications(document._id, activity, new Date(dateActivity), assignedTo);
      } catch (notificationError) {
        console.error('Error creating activity notifications:', notificationError);
        // Don't fail the document creation if notifications fail
      }
    }
    
    console.log(`Created incoming document with ID: ${document._id}, file: ${finalDocumentPath}`);
    
    res.status(201).json({
      success: true,
      data: document
    });
  } catch (err) {
    console.error('Error creating incoming document:', err);
    if (!documentSaved) {
      cleanupFileOnRollback(newlyStoredFileAbsPath);
      if (req.file?.path && req.file.path !== newlyStoredFileAbsPath) {
        cleanupFileOnRollback(req.file.path);
      }
    }
    // Handle duplicate serial number for the year
    if (err.code === 11000) {
      return next(
        new ErrorResponse('A document with this serial number already exists for this year', 400)
      );
    }
    next(err);
  }
};
