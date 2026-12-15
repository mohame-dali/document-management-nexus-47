
const fs = require('fs');
const path = require('path');
const { extractTextFromPDF } = require('./ocrProcessor');
const { resolveCourrierRoot, isPathInsideRoot } = require('./documentHelper');

/**
 * Handle scanned document processing with enhanced Arabic text support
 * @param {string} userId - User ID who initiated the scan
 * @param {string} serialNumber - Document serial number
 * @param {string} finalFolderPath - Destination folder path
 * @param {string} documentType - Type of document (incoming/outgoing)
 * @param {string} providedScannedDocumentPath - Optional scanned document path
 * @param {string} providedOcrText - Optional OCR text
 * @returns {Object} - { finalDocumentPath, ocrText }
 */
exports.handleScannedDocument = async (
  userId,
  serialNumber,
  finalFolderPath,
  documentType,
  providedScannedDocumentPath,
  providedOcrText,
  options = {}
) => {
  console.log('Processing scanned document with Arabic text support - serial number:', serialNumber);
  console.log('Provided scanned document path:', providedScannedDocumentPath);
  console.log('Final folder path:', finalFolderPath);

  const os = require('os');
  const scanId = options?.scanId ? String(options.scanId).trim() : '';
  const scannerService = require('./scanner');
  const statusManager = scannerService.getStatusManager();
  const activeJob = scanId ? statusManager.getJob(scanId) : null;
  if (scanId && activeJob?.ownerId && userId && String(activeJob.ownerId) !== String(userId)) {
    throw new Error('Forbidden scan job ownership');
  }

  let finalDocumentPath = null;
  let absoluteFilePath = null;
  let copiedToDisk = false;
  let ocrText = providedOcrText || null;
  // ASYNC OCR FIX: Inherit completed or in-progress OCR state from active scan job when available
  let ocrStatus = ocrText ? 'completed' : 'pending';
  let ocrError = null;
  let needsBackgroundOcr = false;
  const runSyncOcr = options?.syncOcr === true;

  if (!ocrText && activeJob) {
    if (activeJob.ocrStatus === 'completed' && activeJob.ocrText) {
      ocrText = activeJob.ocrText;
      ocrStatus = 'completed';
    } else if (activeJob.ocrStatus === 'processing' || activeJob.ocrInProgress) {
      ocrStatus = 'processing';
    } else if (activeJob.ocrStatus === 'failed') {
      ocrStatus = 'failed';
      ocrError = activeJob.ocrError || null;
    }
  }

  const ocrLanguages = documentType === 'incoming' ? 'ara' : 'ara+fra+eng';

  if (providedScannedDocumentPath && providedScannedDocumentPath.trim() !== '') {
    // Check if the provided path is already a relative database path
    if (providedScannedDocumentPath.startsWith('courrier/')) {
      console.log('Path appears to be a relative database path already:', providedScannedDocumentPath);

      const courrierRoot = resolveCourrierRoot({ ensureDir: false });
      const cleanRel = providedScannedDocumentPath.replace(/\\/g, '/').replace(/^\/+/, '');
      const primaryPath = path.resolve(courrierRoot, cleanRel.slice('courrier/'.length));
      const legacyCourrierRoot = path.resolve(__dirname, '..', 'courrier');
      const legacyPath = path.resolve(__dirname, '..', cleanRel);

      const fullPath =
        isPathInsideRoot(primaryPath, courrierRoot) && fs.existsSync(primaryPath)
          ? primaryPath
          : isPathInsideRoot(legacyPath, legacyCourrierRoot) && fs.existsSync(legacyPath)
            ? legacyPath
            : null;

      if (fullPath) {
        console.log('File exists at database path, using as-is');
        finalDocumentPath = providedScannedDocumentPath;
        absoluteFilePath = fullPath;

        // ASYNC OCR FIX: Defer PDF OCR to background queue unless syncOcr is explicitly requested
        if (!ocrText && ocrStatus !== 'processing' && ocrStatus !== 'failed' && path.extname(fullPath).toLowerCase() === '.pdf') {
          if (runSyncOcr) {
            try {
              console.log('Extracting Arabic OCR text from existing file:', fullPath);
              ocrText = await extractTextFromPDF(fullPath, ocrLanguages);
              ocrStatus = 'completed';
              console.log('Enhanced Arabic OCR extraction completed successfully');
            } catch (ocrErr) {
              ocrStatus = 'failed';
              ocrError = ocrErr.message;
              console.error('Arabic OCR processing failed for existing scanned document:', ocrErr);
            }
          } else {
            ocrStatus = 'pending';
            needsBackgroundOcr = true;
          }
        } else if (path.extname(fullPath).toLowerCase() !== '.pdf' && ocrStatus === 'pending') {
          ocrStatus = 'completed';
        }

        return { finalDocumentPath, absoluteFilePath, copiedToDisk: false, ocrText, ocrStatus, ocrError, needsBackgroundOcr };
      }
    }

    // Handle temporary file path - preserve real scanned format extension
    const sourceExt = path.extname(providedScannedDocumentPath).toLowerCase();
    const normalizedExt = ['.pdf', '.jpg', '.jpeg', '.png'].includes(sourceExt)
      ? (sourceExt === '.jpeg' ? '.jpg' : sourceExt)
      : '.pdf';
    const requestedVersion = Number(options?.version) || 1;
    const versionSuffix = requestedVersion > 1 ? `_v${requestedVersion}` : '';
    let newFilename = `${serialNumber}${versionSuffix}${normalizedExt}`;
    let newFilePath = path.join(finalFolderPath, newFilename);

    // Ensure destination directory exists
    if (!fs.existsSync(finalFolderPath)) {
      fs.mkdirSync(finalFolderPath, { recursive: true });
      console.log('Created directory:', finalFolderPath);
    }

    if (fs.existsSync(newFilePath)) {
      newFilename = `${serialNumber}${versionSuffix}_${Date.now()}${normalizedExt}`;
      newFilePath = path.join(finalFolderPath, newFilename);
    }

    console.log('Target file path:', newFilePath);

    // Constrained temporary path resolution (scanner temp roots only, never arbitrary uploads/)
    const allowedScanTempRoot = path.resolve(scannerService.getConfig().tempDir);
    const legacyScanTempRoot = path.resolve(__dirname, '..', 'temp', 'scan');
    const osTmpRoot = path.resolve(os.tmpdir());

    let sourcePath = null;
    const rawCandidate = providedScannedDocumentPath.trim();
    if (rawCandidate && !rawCandidate.includes('\0')) {
      if (path.isAbsolute(rawCandidate)) {
        const resolvedAbs = path.resolve(rawCandidate);
        if (
          isPathInsideRoot(resolvedAbs, allowedScanTempRoot) ||
          isPathInsideRoot(resolvedAbs, legacyScanTempRoot) ||
          isPathInsideRoot(resolvedAbs, osTmpRoot)
        ) {
          sourcePath = resolvedAbs;
        }
      } else {
        const baseName = path.basename(rawCandidate);
        const candidates = [
          path.resolve(allowedScanTempRoot, baseName),
          path.resolve(legacyScanTempRoot, baseName),
        ];
        sourcePath = candidates.find((candidate) => fs.existsSync(candidate)) || null;
      }
    }

    if (!sourcePath) {
      throw new Error('Scanned document source path is outside allowed temp directories');
    }

    console.log('Final source file path:', sourcePath);

    // Check if the source file exists and process it
    if (fs.existsSync(sourcePath) && fs.statSync(sourcePath).isFile()) {
      try {
        // Copy the scanned document to the final location
        fs.copyFileSync(sourcePath, newFilePath);
        console.log(`Successfully copied scanned document from ${sourcePath} to ${newFilePath}`);

        if (fs.existsSync(newFilePath)) {
          console.log('File copied successfully, verifying size...');
          const sourceStats = fs.statSync(sourcePath);
          const targetStats = fs.statSync(newFilePath);
          console.log(`Source size: ${sourceStats.size}, Target size: ${targetStats.size}`);
        }

        // Create relative path for the database - ensure consistent format
        const year = path.basename(path.dirname(finalFolderPath));
        const docTypeFolder = documentType === 'incoming' ? 'Incoming-Doc' : 'Outgoing-Doc';
        finalDocumentPath = `courrier/${year}/${docTypeFolder}/${newFilename}`;
        absoluteFilePath = newFilePath;
        copiedToDisk = true;
        console.log('Generated relative path for database:', finalDocumentPath);

        if (activeJob) {
          statusManager.updateJob(scanId, { finalFilePath: newFilePath });
        }

        // ASYNC OCR FIX: Do NOT block document creation with synchronous OCR
        if (ocrStatus === 'processing' && activeJob?.ocrInProgress) {
          console.log(`[ASYNC OCR] Conservation de l'OCR en arrière-plan pour scanId=${scanId}`);
        } else if (
          !ocrText &&
          ocrStatus !== 'completed' &&
          ocrStatus !== 'failed' &&
          path.extname(newFilePath).toLowerCase() === '.pdf'
        ) {
          if (runSyncOcr) {
            try {
              console.log('Extracting Arabic OCR text from:', newFilePath);
              ocrText = await extractTextFromPDF(newFilePath, ocrLanguages);
              ocrStatus = 'completed';
              console.log('Enhanced Arabic OCR extraction completed successfully');
            } catch (ocrErr) {
              ocrStatus = 'failed';
              ocrError = ocrErr.message;
              console.error('Enhanced Arabic OCR processing failed for scanned document:', ocrErr);
            }
          } else {
            ocrStatus = 'pending';
            needsBackgroundOcr = true;
            console.log(`[ASYNC OCR] Extraction différée en file d'attente pour ${finalDocumentPath}`);
          }
        } else if (path.extname(newFilePath).toLowerCase() !== '.pdf' && ocrStatus === 'pending') {
          ocrStatus = 'completed';
        }

        // Clean up temporary file if it's different from the final location
        if (path.resolve(sourcePath) !== path.resolve(newFilePath) && fs.existsSync(sourcePath)) {
          if (sourcePath.includes('temp') || sourcePath.includes('uploads')) {
            if (activeJob && activeJob.ocrInProgress) {
              // ASYNC OCR FIX: Defer temp file cleanup until background OCR finishes reading it
              statusManager.updateJob(scanId, { pendingTempCleanupPath: sourcePath });
              console.log(`[ASYNC OCR] Suppression différée du fichier temporaire: ${sourcePath}`);
            } else {
              try {
                fs.unlinkSync(sourcePath);
                console.log(`Cleaned up temporary file: ${sourcePath}`);
              } catch (cleanupErr) {
                console.warn('Could not clean up temporary file:', cleanupErr);
              }
            }
          }
        }
      } catch (copyErr) {
        console.error('Error copying scanned document:', copyErr);
        throw new Error(`Failed to copy scanned document: ${copyErr.message}`);
      }
    } else {
      console.error('Provided scanned document path does not exist:', sourcePath);
      throw new Error(`Scanned document file not found: ${sourcePath}`);
    }
  } else {
    console.log('No scanned document path provided or path is empty');
  }

  console.log('Returning final document path:', finalDocumentPath);
  console.log('Returning Arabic OCR text length:', ocrText ? ocrText.length : 0);

  return { finalDocumentPath, absoluteFilePath, copiedToDisk, ocrText, ocrStatus, ocrError, needsBackgroundOcr };
};
