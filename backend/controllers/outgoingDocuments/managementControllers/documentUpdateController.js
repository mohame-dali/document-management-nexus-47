
const mongoose = require('mongoose');
const OutgoingDocument = require('../../../models/OutgoingDocument');
const IncomingDocument = require('../../../models/IncomingDocument');
const Department = require('../../../models/Department');
const ErrorResponse = require('../../../utils/errorResponse');
const { handleUploadedFile } = require('../../../utils/fileUploadHandler');
const { handleScannedDocument } = require('../../../utils/scannedDocumentHandler');
const { getDocumentPath, createYearFolder, resolveCourrierFilePath } = require('../../../utils/documentHelper');
const { isSameDocumentPath, prepareNextVersionState, appendNewVersion } = require('../../../utils/documentVersionHelper');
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

function extractId(value) {
  if (!value) return null;
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed && trimmed !== 'null' && trimmed !== 'undefined' ? trimmed : null;
  }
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

async function syncBidirectionalReference(outgoingId, previousReferenceId, newReferenceId) {
  const prevId = extractId(previousReferenceId);
  const nextId = extractId(newReferenceId);
  const outIdStr = extractId(outgoingId);

  if (prevId && prevId !== nextId) {
    await IncomingDocument.updateOne(
      { _id: prevId, answer: outIdStr },
      { $set: { answer: null } }
    );
  }

  if (nextId) {
    if (prevId !== nextId) {
      await OutgoingDocument.updateMany(
        { _id: { $ne: outIdStr }, reference: nextId },
        { $set: { reference: null } }
      );
    }
    await IncomingDocument.findByIdAndUpdate(
      nextId,
      { $set: { answer: outIdStr } }
    );
  }
}

// @desc    Update outgoing document
// @route   PUT /api/outgoing-documents/:id
// @access  Private/Admin/AdminTuningDesk/AdminDepartment
exports.updateOutgoingDocument = async (req, res, next) => {
  let newlyStoredFileAbsPath = null;
  let documentSaved = false;
  try {
    let document = await OutgoingDocument.findById(req.params.id);

    if (!document || document.isDeleted) {
      return next(
        new ErrorResponse(`Document not found with id of ${req.params.id}`, 404)
      );
    }

    // Lire l'ancienne référence AVANT la mise à jour et AVANT tout populate
    const previousReferenceId = extractId(document.reference);

    // Check if AdminDepartment has access to this document
    if (req.user.role === 'AdminDepartment') {
      const userDepartmentId = extractId(req.user.activeDepartment);
      if (!userDepartmentId) {
        return next(new ErrorResponse('No active department selected', 403));
      }

      const sourceDepartmentId = document.source ? extractId(document.source.id) : null;
      if (!sourceDepartmentId || sourceDepartmentId !== userDepartmentId) {
        return next(
          new ErrorResponse(`Not authorized to update this document`, 403)
        );
      }

      // AdminDepartment can only update the reference field
      const { referenceId } = req.body;

      if (referenceId === undefined) {
        return next(
          new ErrorResponse(`AdminDepartment can only update the reference field`, 400)
        );
      }

      const normalizedReferenceId = extractId(referenceId);
      let reference = null;

      if (normalizedReferenceId) {
        if (!mongoose.Types.ObjectId.isValid(normalizedReferenceId)) {
          return next(
            new ErrorResponse(`Invalid referenced incoming document ID`, 400)
          );
        }

        const incomingDocument = await IncomingDocument.findById(normalizedReferenceId);

        if (!incomingDocument || incomingDocument.isDeleted) {
          return next(
            new ErrorResponse(`Referenced incoming document not found`, 404)
          );
        }

        // Check if the incoming document is assigned to this department
        const isAssigned = Array.isArray(incomingDocument.assignedTo) && incomingDocument.assignedTo.some(
          dept => {
            const deptId = extractId(dept.id !== undefined ? dept.id : dept);
            return deptId === userDepartmentId;
          }
        );

        if (!isAssigned) {
          return next(
            new ErrorResponse(`Incoming document is not assigned to your department`, 403)
          );
        }

        reference = normalizedReferenceId;
      }

      // Update only the reference field
      document = await OutgoingDocument.findByIdAndUpdate(
        req.params.id,
        { reference },
        { new: true, runValidators: true }
      ).populate('folder')
        .populate('reference')
        .populate('createdBy', 'username');

      // Synchroniser les références bidirectionnelles en comparant les ObjectIds sous forme de string
      await syncBidirectionalReference(document._id, previousReferenceId, reference);

      res.status(200).json({
        success: true,
        data: document
      });
      return;
    }

    // Only AdminTuningDesk and Admin can fully update documents
    if (req.user.role !== 'AdminTuningDesk' && req.user.role !== 'Admin') {
      return next(
        new ErrorResponse(`Not authorized to update this document`, 403)
      );
    }

    // For Admin and AdminTuningDesk, allow full update
    const {
      serialNumber,
      year,
      issueDate,
      typeDocument,
      departmentId,
      assignedTo,
      pourInfo,
      subject,
      referenceId,
      scannedDocumentPath,
      ocrText
    } = req.body;

    // Create update object
    const updateData = {};

    // Add fields if they exist
    if (serialNumber) updateData.serialNumber = serialNumber;
    if (year) updateData.year = year;
    if (issueDate) updateData.issueDate = issueDate;
    if (typeDocument !== undefined) updateData.typeDocument = typeDocument;
    if (subject) updateData.subject = subject;

    // Update department if provided
    if (departmentId) {
      const department = await Department.findById(departmentId);

      if (!department) {
        return next(
          new ErrorResponse(`Department not found with id of ${departmentId}`, 404)
        );
      }

      updateData.source = {
        id: department._id,
        name: department.name
      };
    }

    // Update assignedTo and pourInfo if provided
    if (assignedTo) {
      const assignedToArray = Array.isArray(assignedTo) ? assignedTo :
        assignedTo.includes(',') ? assignedTo.split(',') : [assignedTo];
      updateData.assignedTo = assignedToArray;
    }

    if (pourInfo) {
      const pourInfoArray = Array.isArray(pourInfo) ? pourInfo :
        pourInfo.includes(',') ? pourInfo.split(',') : [pourInfo];
      updateData.pourInfo = pourInfoArray;
    }

    // Update reference if provided
    let normalizedReferenceId = null;
    if (referenceId !== undefined) {
      normalizedReferenceId = extractId(referenceId);
      if (normalizedReferenceId) {
        if (!mongoose.Types.ObjectId.isValid(normalizedReferenceId)) {
          return next(
            new ErrorResponse(`Invalid referenced incoming document ID`, 400)
          );
        }

        const incomingDocument = await IncomingDocument.findById(normalizedReferenceId);

        if (!incomingDocument || incomingDocument.isDeleted) {
          return next(
            new ErrorResponse(`Referenced incoming document not found`, 404)
          );
        }

        updateData.reference = normalizedReferenceId;
      } else {
        updateData.reference = null;
      }
    }

    // Handle document updates (upload or scan) with immutable versioning
    const hasNewScannedPath = Boolean(
      scannedDocumentPath &&
      scannedDocumentPath.trim() !== '' &&
      !isSameDocumentPath(scannedDocumentPath, document.scannedDocument)
    );

    let hasNewFileAttached = false;
    let needsBackgroundOcr = false;

    if (req.file || hasNewScannedPath) {
      // Get year and serial number from document or updated data
      const docYear = updateData.year || document.year;
      const docSerialNumber = updateData.serialNumber || document.serialNumber;
      const { seededVersions, nextVersion } = prepareNextVersionState(document);

      // Define the final folder path
      const finalFolderPath = getDocumentPath('outgoing', docYear);
      await createYearFolder(finalFolderPath);

      let documentPath = null;
      let docOcrText = null;
      let docOcrStatus = null;
      let docOcrError = null;
      const scanId = req.body.scanId ? String(req.body.scanId).trim() : '';

      if (req.file) {
        // Handle file upload with next version suffix
        const result = await handleUploadedFile(req.file, docSerialNumber, finalFolderPath, 'outgoing', { version: nextVersion });
        documentPath = result.finalDocumentPath;
        newlyStoredFileAbsPath = result.absoluteFilePath || resolveCourrierFilePath(documentPath);
        docOcrText = result.ocrText;
        docOcrStatus = result.ocrStatus || (docOcrText ? 'completed' : null);
        docOcrError = result.ocrError || null;
        needsBackgroundOcr = Boolean(result.needsBackgroundOcr) && !docOcrText;
      } else if (hasNewScannedPath) {
        // Handle scanned document with next version suffix
        const result = await handleScannedDocument(
          req.user._id,
          docSerialNumber,
          finalFolderPath,
          'outgoing',
          scannedDocumentPath,
          ocrText,
          { scanId, version: nextVersion }
        );
        documentPath = result.finalDocumentPath;
        if (result.copiedToDisk && result.absoluteFilePath) {
          newlyStoredFileAbsPath = result.absoluteFilePath;
        }
        docOcrText = result.ocrText || ocrText;
        docOcrStatus = result.ocrStatus || (docOcrText ? 'completed' : null);
        docOcrError = result.ocrError || null;
        needsBackgroundOcr = Boolean(result.needsBackgroundOcr) && !docOcrText;
      }

      if (documentPath) {
        hasNewFileAttached = true;
        let sha256 = null;
        let fileSize = null;
        try {
          const absFilePath = newlyStoredFileAbsPath || resolveCourrierFilePath(documentPath);
          if (absFilePath && fs.existsSync(absFilePath) && fs.statSync(absFilePath).isFile()) {
            fileSize = fs.statSync(absFilePath).size;
            sha256 = computeFileSha256(absFilePath);
          }
        } catch (_) {}

        const versionState = appendNewVersion(seededVersions, nextVersion, documentPath, {
          ocrText: docOcrText,
          ocrStatus: docOcrStatus,
          ocrError: docOcrError,
          sha256,
          fileSize,
          uploadedBy: req.user._id,
        });

        updateData.scannedDocument = documentPath;
        updateData.currentVersion = versionState.currentVersion;
        updateData.versions = versionState.versions;
        updateData.ocrText = docOcrText || null;
        updateData.ocrStatus = docOcrStatus;
        updateData.ocrError = docOcrError;
        updateData.isIndexed = false;
        updateData.indexError = null;
      }
    }

    // Update the document
    document = await OutgoingDocument.findByIdAndUpdate(
      req.params.id,
      updateData,
      { new: true, runValidators: true }
    ).populate('folder')
      .populate('reference')
      .populate('createdBy', 'username');

    if (!document) {
      cleanupFileOnRollback(newlyStoredFileAbsPath);
      return next(new ErrorResponse(`Document not found with id of ${req.params.id}`, 404));
    }
    documentSaved = true;

    // ASYNC OCR FIX: Link updated document to background OCR job if still running
    const updateScanId = req.body.scanId ? String(req.body.scanId).trim() : '';
    let scanOcrInProgress = false;
    if (updateScanId) {
      const scannerService = require('../../../utils/scanner');
      const statusManager = scannerService.getStatusManager();
      const job = statusManager.getJob(updateScanId);
      if (job) {
        if (job.ocrStatus === 'completed' && !updateData.ocrText && job.ocrText) {
          document = await OutgoingDocument.findByIdAndUpdate(
            document._id,
            { ocrText: job.ocrText, ocrStatus: 'completed', ocrError: null },
            { new: true }
          ).populate('folder')
            .populate('reference')
            .populate('createdBy', 'username');
        } else if (job.ocrInProgress || job.ocrStatus === 'processing') {
          scanOcrInProgress = true;
          statusManager.attachDocumentToJob(updateScanId, {
            targetDocumentId: document._id,
            targetDocumentType: 'outgoing',
          });
        }
      }
    }

    if (!scanOcrInProgress && hasNewFileAttached && document.scannedDocument) {
      enqueueDocumentProcessing({
        docType: 'outgoing',
        documentId: document._id,
        forceOcr: needsBackgroundOcr || !document.ocrText,
        forceIndex: true,
        reason: 'update-file',
      });
    }

    // Update the incoming document references if referenceId was provided
    if (referenceId !== undefined) {
      await syncBidirectionalReference(document._id, previousReferenceId, normalizedReferenceId);
    }

    res.status(200).json({
      success: true,
      data: document
    });
  } catch (err) {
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
