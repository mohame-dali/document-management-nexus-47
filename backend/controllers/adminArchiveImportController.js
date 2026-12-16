const fs = require('fs');
const path = require('path');
const multer = require('multer');
const mongoose = require('mongoose');
const IncomingDocument = require('../models/IncomingDocument');
const OutgoingDocument = require('../models/OutgoingDocument');
const AuditLog = require('../models/AuditLog');
const ErrorResponse = require('../utils/errorResponse');
const {
  resolveCourrierRoot,
  isPathInsideRoot,
  syncSerialCounter,
} = require('../utils/documentHelper');
const {
  inspectMagicBytes,
  hasDangerousDoubleExtension,
  removeFileSafe,
} = require('../utils/fileSecurity');
const { enqueueDocumentProcessing } = require('../services/documentProcessingQueue');

const MAX_JSON_IMPORT_BATCH = 2000;
const MAX_PDF_UPLOAD_BATCH = 2000;
const MAX_PDF_FILE_SIZE_BYTES = 100 * 1024 * 1024; // 100 MB per PDF
const JSON_FILE_MAX_BYTES = 500 * 1024 * 1024; // 500 MB .json archive file
const JSON_IMPORT_CHUNK_SIZE = 500;
const MAX_IMPORT_ERRORS = 500;

const ALLOWED_COLLECTIONS = new Set(['incomingdocuments', 'outgoingdocuments']);
const ALLOWED_DIRECTIONS = new Set(['Incoming-Doc', 'Outgoing-Doc']);
const YEAR_REGEX = /^\d{4}$/;

const DATE_FIELDS = [
  'arrivalDate',
  'correspondenceDate',
  'issueDate',
  'dateActivity',
  'createdAt',
  'deletedAt',
  'lastIndexAttempt',
];

const OBJECT_ID_FIELDS = [
  'folder',
  'responsibleUser',
  'createdBy',
  'deletedBy',
  'answer',
  'reference',
];

function extractExtendedOid(value) {
  if (!value) return null;
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return /^[a-fA-F0-9]{24}$/.test(trimmed) && mongoose.Types.ObjectId.isValid(trimmed)
      ? trimmed
      : null;
  }
  if (value instanceof mongoose.Types.ObjectId) {
    return value.toString();
  }
  if (typeof value === 'object') {
    const raw = value.$oid || value._oid || value._id || value.id;
    if (typeof raw === 'string') {
      const trimmed = raw.trim();
      return /^[a-fA-F0-9]{24}$/.test(trimmed) && mongoose.Types.ObjectId.isValid(trimmed)
        ? trimmed
        : null;
    }
  }
  return null;
}

function parseValidDate(value) {
  if (value === undefined || value === null || value === '') return null;
  let candidate = value;
  if (typeof value === 'object' && !(value instanceof Date)) {
    const rawDate = value.$date ?? value._date;
    if (rawDate !== undefined) {
      if (typeof rawDate === 'object' && rawDate !== null) {
        const numLong = rawDate.$numberLong ?? rawDate._numberLong;
        candidate = numLong !== undefined ? Number(numLong) : rawDate;
      } else {
        candidate = rawDate;
      }
    } else {
      return null;
    }
  }
  const parsed = candidate instanceof Date ? new Date(candidate.getTime()) : new Date(candidate);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function normalizeScannedDocumentPath(rawPath) {
  if (typeof rawPath !== 'string') return null;
  let normalized = rawPath.replace(/\0/g, '').trim().replace(/\\/g, '/').replace(/^\/+/, '');
  if (!normalized) return null;
  if (normalized.startsWith('backend/courrier/')) {
    normalized = normalized.slice('backend/'.length);
  }
  return normalized;
}

function isCourrierFilePresent(scannedDocument, courrierRoot) {
  if (!scannedDocument || typeof scannedDocument !== 'string') return true;
  const clean = normalizeScannedDocumentPath(scannedDocument);
  if (!clean || clean.includes('\0') || clean.includes('..')) return false;
  if (!clean.startsWith('courrier/')) return false;

  const relSubPath = clean.slice('courrier/'.length);
  if (!relSubPath) return false;

  const resolved = path.resolve(courrierRoot, relSubPath);
  if (!isPathInsideRoot(resolved, courrierRoot)) return false;

  try {
    return fs.existsSync(resolved) && fs.statSync(resolved).isFile();
  } catch {
    return false;
  }
}

function sanitizePdfFilename(originalName) {
  if (typeof originalName !== 'string') {
    return { valid: false, reason: 'Nom de fichier invalide.' };
  }
  const rawTrimmed = originalName.trim();
  if (!rawTrimmed || rawTrimmed.includes('\0')) {
    return { valid: false, reason: 'Nom de fichier invalide ou contenant un octet nul.' };
  }
  if (rawTrimmed.includes('..')) {
    return { valid: false, reason: 'Séquence de traversée de chemin interdite (..).' };
  }

  const normalized = path.basename(rawTrimmed.replace(/\\/g, '/')).normalize('NFC').trim();
  if (!normalized || normalized.startsWith('.') || normalized.includes('..')) {
    return { valid: false, reason: 'Nom de fichier non autorisé.' };
  }
  if (/[\x00-\x1f\x7f<>:"/\\|?*]/.test(normalized)) {
    return { valid: false, reason: 'Caractères dangereux détectés dans le nom de fichier.' };
  }
  if (hasDangerousDoubleExtension(normalized)) {
    return { valid: false, reason: 'Double extension potentiellement dangereuse détectée.' };
  }
  if (path.extname(normalized).toLowerCase() !== '.pdf') {
    return { valid: false, reason: 'Extension .pdf requise.' };
  }

  const stem = path.basename(normalized, path.extname(normalized)).trim();
  if (!stem) {
    return { valid: false, reason: 'Nom de fichier PDF vide.' };
  }

  return { valid: true, filename: normalized };
}

function normalizeArchiveDocument(rawDoc, targetCollection) {
  if (!rawDoc || typeof rawDoc !== 'object' || Array.isArray(rawDoc)) {
    return { valid: false, error: 'Enregistrement JSON invalide (objet attendu).' };
  }

  const doc = { ...rawDoc };
  delete doc.__v;
  delete doc['__proto__'];
  delete doc.constructor;
  delete doc.prototype;

  // Supprimer _id s'il est absent, vide ou non valide (évite E11000 / BSONError)
  const validObjectId = extractExtendedOid(doc._id);
  if (validObjectId) {
    doc._id = new mongoose.Types.ObjectId(validObjectId);
  } else {
    delete doc._id;
  }

  // Normaliser les dates
  for (const field of DATE_FIELDS) {
    if (doc[field] !== undefined) {
      const parsedDate = parseValidDate(doc[field]);
      if (parsedDate) {
        doc[field] = parsedDate;
      } else {
        delete doc[field];
      }
    }
  }

  // Normaliser les versions si présentes
  if (Array.isArray(doc.versions)) {
    doc.versions = doc.versions
      .filter((v) => v && typeof v === 'object')
      .map((v) => {
        const nextVersion = { ...v };
        if (nextVersion.filePath) {
          nextVersion.filePath = normalizeScannedDocumentPath(nextVersion.filePath) || nextVersion.filePath;
        }
        const parsedUpAt = parseValidDate(nextVersion.uploadedAt);
        if (parsedUpAt) {
          nextVersion.uploadedAt = parsedUpAt;
        } else {
          delete nextVersion.uploadedAt;
        }
        const uploaderId = extractExtendedOid(nextVersion.uploadedBy);
        nextVersion.uploadedBy = uploaderId ? new mongoose.Types.ObjectId(uploaderId) : null;
        return nextVersion;
      });
  }

  // Normaliser les références ObjectId
  for (const refField of OBJECT_ID_FIELDS) {
    if (doc[refField] !== undefined) {
      const oid = extractExtendedOid(doc[refField]);
      doc[refField] = oid ? new mongoose.Types.ObjectId(oid) : null;
    }
  }

  if (targetCollection === 'incomingdocuments' && Array.isArray(doc.assignedTo)) {
    doc.assignedTo = doc.assignedTo
      .filter((item) => item && typeof item === 'object')
      .map((item) => {
        const oid = extractExtendedOid(item.id);
        const entry = { name: item.name ? String(item.name) : '' };
        if (oid) {
          entry.id = new mongoose.Types.ObjectId(oid);
        }
        return entry;
      });
  }

  if (targetCollection === 'outgoingdocuments' && doc.source && typeof doc.source === 'object') {
    const nextSource = { ...doc.source };
    const sourceOid = extractExtendedOid(nextSource.id);
    if (sourceOid) {
      nextSource.id = new mongoose.Types.ObjectId(sourceOid);
    } else {
      delete nextSource.id;
    }
    doc.source = nextSource;
  }

  if (doc.serialNumber !== undefined && doc.serialNumber !== null && doc.serialNumber !== '') {
    const parsedSerial = Number(doc.serialNumber);
    if (Number.isFinite(parsedSerial)) {
      doc.serialNumber = parsedSerial;
    }
  }

  if (doc.year !== undefined && doc.year !== null && doc.year !== '') {
    const parsedYear = Number(doc.year);
    if (Number.isInteger(parsedYear)) {
      doc.year = parsedYear;
    }
  }

  if (doc.correspondenceNumber !== undefined && doc.correspondenceNumber !== null) {
    doc.correspondenceNumber = String(doc.correspondenceNumber).trim();
  }

  if (doc.scannedDocument !== undefined) {
    const normalizedPath = normalizeScannedDocumentPath(doc.scannedDocument);
    doc.scannedDocument = normalizedPath;
  }

  // Conserver isDeleted: false par défaut et réinitialiser l'état d'indexation
  doc.isDeleted = doc.isDeleted === true;
  doc.isIndexed = false;
  doc.indexError = null;
  doc.indexAttempts = 0;
  doc.lastIndexAttempt = null;

  if (doc.scannedDocument && (!doc.ocrText || !String(doc.ocrText).trim()) && !doc.ocrStatus) {
    doc.ocrStatus = 'pending';
  }

  return { valid: true, doc };
}

function getImportTempDir() {
  const uploadDir = path.resolve(
    process.env.UPLOAD_PATH || process.env.UPLOAD_DIR || path.join(__dirname, '..', 'uploads')
  );
  const importTempDir = path.join(uploadDir, 'temp', 'courrier-import');
  if (!fs.existsSync(importTempDir)) {
    fs.mkdirSync(importTempDir, { recursive: true });
  }
  return importTempDir;
}

const archivePdfMulter = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => {
      try {
        cb(null, getImportTempDir());
      } catch (err) {
        cb(err);
      }
    },
    filename: (_req, _file, cb) => {
      const unique = `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
      cb(null, `archive-${unique}.tmp`);
    },
  }),
  limits: {
    files: MAX_PDF_UPLOAD_BATCH,
    fileSize: MAX_PDF_FILE_SIZE_BYTES,
  },
}).array('files', MAX_PDF_UPLOAD_BATCH);

function uploadArchivePdfsMiddleware(req, res, next) {
  archivePdfMulter(req, res, (err) => {
    if (err) {
      if (Array.isArray(req.files)) {
        for (const f of req.files) {
          removeFileSafe(f?.path);
        }
      }
      if (err instanceof multer.MulterError) {
        if (err.code === 'LIMIT_FILE_COUNT' || err.code === 'LIMIT_UNEXPECTED_FILE') {
          return next(
            new ErrorResponse(
              `Nombre maximal de fichiers dépassé (maximum ${MAX_PDF_UPLOAD_BATCH} PDF par lot).`,
              400
            )
          );
        }
        if (err.code === 'LIMIT_FILE_SIZE') {
          return next(
            new ErrorResponse('Un fichier PDF dépasse la taille maximale autorisée (100 Mo).', 413)
          );
        }
      }
      return next(err);
    }
    return next();
  });
}

// Multer instance for large .json archive uploads (single file, up to 500 MB)
const archiveJsonMulter = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => {
      try {
        cb(null, getImportTempDir());
      } catch (err) {
        cb(err);
      }
    },
    filename: (_req, _file, cb) => {
      const unique = `${Date.now()}-${Math.round(Math.random() * 1e9)}`;
      cb(null, `archive-json-${unique}.tmp`);
    },
  }),
  limits: {
    files: 1,
    fileSize: JSON_FILE_MAX_BYTES,
  },
}).single('file');

function uploadArchiveJsonMiddleware(req, res, next) {
  archiveJsonMulter(req, res, (err) => {
    if (err) {
      removeFileSafe(req.file?.path);
      if (err instanceof multer.MulterError) {
        if (err.code === 'LIMIT_FILE_COUNT' || err.code === 'LIMIT_UNEXPECTED_FILE') {
          return next(new ErrorResponse('Un seul fichier JSON est autorisé par requête.', 400));
        }
        if (err.code === 'LIMIT_FILE_SIZE') {
          return next(
            new ErrorResponse('Le fichier JSON dépasse la taille maximale autorisée (500 Mo).', 413)
          );
        }
      }
      return next(err);
    }
    return next();
  });
}

function createArchiveImportHandlers(deps = {}) {
  const IncomingModel = deps.IncomingDocument || IncomingDocument;
  const OutgoingModel = deps.OutgoingDocument || OutgoingDocument;
  const AuditLogModel = deps.AuditLog || AuditLog;
  const resolveRootFn = deps.resolveCourrierRoot || resolveCourrierRoot;
  const syncCounterFn = deps.syncSerialCounter || syncSerialCounter;
  const inspectMagicFn = deps.inspectMagicBytes || inspectMagicBytes;
  const enqueueFn = deps.enqueueDocumentProcessing || enqueueDocumentProcessing;
  const isDbConnectedFn =
    deps.isDbConnected || (() => Number(mongoose.connection?.readyState) === 1);

  async function importDocumentsJson(req, res, next) {
    try {
      if (req.user?.role !== 'Admin') {
        return res.status(403).json({
          success: false,
          message: 'Accès strictement réservé aux administrateurs.',
        });
      }

      if (!isDbConnectedFn()) {
        return res.status(503).json({
          success: false,
          message: 'Base de données MongoDB déconnectée.',
        });
      }

      const rawTarget =
        typeof req.body?.targetCollection === 'string'
          ? req.body.targetCollection.trim().toLowerCase()
          : '';
      if (!ALLOWED_COLLECTIONS.has(rawTarget)) {
        return res.status(400).json({
          success: false,
          message:
            "Collection cible invalide. Utilisez 'incomingdocuments' ou 'outgoingdocuments'.",
        });
      }

      const documents = req.body?.documents;
      if (!Array.isArray(documents) || documents.length === 0) {
        return res.status(400).json({
          success: false,
          message: 'Le champ documents doit être un tableau JSON non vide.',
        });
      }

      if (documents.length > MAX_JSON_IMPORT_BATCH) {
        return res.status(400).json({
          success: false,
          message: `Le lot dépasse la limite maximale de ${MAX_JSON_IMPORT_BATCH} documents (${documents.length} reçus). Découpez l'import en plusieurs lots.`,
        });
      }

      const skipDuplicates =
        req.body?.skipDuplicates === true ||
        String(req.body?.skipDuplicates || '').toLowerCase() === 'true';

      const Model = rawTarget === 'incomingdocuments' ? IncomingModel : OutgoingModel;
      const docType = rawTarget === 'incomingdocuments' ? 'incoming' : 'outgoing';
      const courrierRoot = resolveRootFn({ ensureDir: false });

      let insertedCount = 0;
      let skippedCount = 0;
      let missingPdfCount = 0;
      const errors = [];
      const maxSerialByYear = new Map();

      for (let idx = 0; idx < documents.length; idx++) {
        const rawItem = documents[idx];
        const normalizedResult = normalizeArchiveDocument(rawItem, rawTarget);
        if (!normalizedResult.valid) {
          errors.push({ index: idx, message: normalizedResult.error });
          continue;
        }

        const docData = normalizedResult.doc;

        try {
          if (skipDuplicates) {
            let isDuplicate = false;

            if (docData._id) {
              const existingById = await Model.exists({ _id: docData._id });
              if (existingById) isDuplicate = true;
            }

            if (
              !isDuplicate &&
              docData.correspondenceNumber &&
              typeof docData.correspondenceNumber === 'string'
            ) {
              const dupQuery = {
                correspondenceNumber: docData.correspondenceNumber,
                isDeleted: { $ne: true },
              };
              if (Number.isInteger(docData.year)) {
                dupQuery.year = docData.year;
              }
              const existingByCorr = await Model.exists(dupQuery);
              if (existingByCorr) isDuplicate = true;
            }

            if (
              !isDuplicate &&
              Number.isFinite(docData.serialNumber) &&
              Number.isInteger(docData.year)
            ) {
              const existingBySerial = await Model.exists({
                serialNumber: docData.serialNumber,
                year: docData.year,
                isDeleted: { $ne: true },
              });
              if (existingBySerial) isDuplicate = true;
            }

            if (isDuplicate) {
              skippedCount += 1;
              continue;
            }
          }

          const hasPdfRef = Boolean(docData.scannedDocument && String(docData.scannedDocument).trim());
          const pdfExists = hasPdfRef ? isCourrierFilePresent(docData.scannedDocument, courrierRoot) : true;
          if (hasPdfRef && !pdfExists) {
            missingPdfCount += 1;
          }

          const insertedDocs = await Model.insertMany([docData], { ordered: true });
          const inserted = Array.isArray(insertedDocs) ? insertedDocs[0] : insertedDocs;
          insertedCount += 1;

          if (Number.isInteger(docData.year) && Number.isFinite(docData.serialNumber)) {
            const prevMax = maxSerialByYear.get(docData.year) || 0;
            if (docData.serialNumber > prevMax) {
              maxSerialByYear.set(docData.year, docData.serialNumber);
            }
          }

          if (hasPdfRef && pdfExists && (!docData.ocrText || !String(docData.ocrText).trim()) && inserted?._id) {
            try {
              enqueueFn({
                docType,
                documentId: String(inserted._id),
                reason: 'archive-json-import',
              });
            } catch (_) {
              // Non-blocking
            }
          }
        } catch (itemErr) {
          if (skipDuplicates && itemErr && itemErr.code === 11000) {
            skippedCount += 1;
            continue;
          }
          errors.push({
            index: idx,
            serialNumber: docData.serialNumber ?? null,
            correspondenceNumber: docData.correspondenceNumber || null,
            message: itemErr?.message || 'Erreur lors de l’insertion du document.',
          });
        }
      }

      for (const [yearVal, maxSerial] of maxSerialByYear.entries()) {
        try {
          await syncCounterFn(yearVal, docType, maxSerial);
        } catch (counterErr) {
          console.warn(
            `[AdminArchiveImport] Impossible de synchroniser le compteur ${docType}:${yearVal}:`,
            counterErr.message
          );
        }
      }

      try {
        await AuditLogModel.create({
          action: 'admin_documents_json_import',
          entityType: 'system',
          entityId: rawTarget,
          userId: req.user._id,
          userDetails: {
            username: req.user.username,
            role: req.user.role,
          },
          details: {
            targetCollection: rawTarget,
            totalReceived: documents.length,
            insertedCount,
            skippedCount,
            missingPdfCount,
            errorCount: errors.length,
            skipDuplicates,
          },
          ipAddress: req.ip || req.headers?.['x-forwarded-for'] || 'unknown',
        });
      } catch (auditErr) {
        console.error('[AdminArchiveImport] Échec AuditLog JSON import:', auditErr.message);
      }

      return res.status(200).json({
        success: true,
        targetCollection: rawTarget,
        insertedCount,
        skippedCount,
        missingPdfCount,
        errors,
      });
    } catch (err) {
      return next(err);
    }
  }

  async function uploadCourrierPdfs(req, res, next) {
    const files = Array.isArray(req.files) ? req.files : [];

    try {
      if (req.user?.role !== 'Admin') {
        return res.status(403).json({
          success: false,
          message: 'Accès strictement réservé aux administrateurs.',
        });
      }

      if (!isDbConnectedFn()) {
        return res.status(503).json({
          success: false,
          message: 'Base de données MongoDB déconnectée.',
        });
      }

      const year = typeof req.body?.year === 'string' ? req.body.year.trim() : String(req.body?.year || '').trim();
      if (!YEAR_REGEX.test(year)) {
        return res.status(400).json({
          success: false,
          message: "Année invalide. Veuillez saisir une année sur 4 chiffres (ex. '2023').",
        });
      }

      const direction = typeof req.body?.direction === 'string' ? req.body.direction.trim() : '';
      if (!ALLOWED_DIRECTIONS.has(direction)) {
        return res.status(400).json({
          success: false,
          message: "Type cible invalide. Utilisez 'Incoming-Doc' ou 'Outgoing-Doc'.",
        });
      }

      if (files.length === 0) {
        return res.status(400).json({
          success: false,
          message: 'Aucun fichier PDF fourni.',
        });
      }

      const overwrite =
        req.body?.overwrite === true ||
        String(req.body?.overwrite || '').toLowerCase() === 'true';

      const courrierRoot = resolveRootFn({ ensureDir: true });
      const targetDir = path.resolve(courrierRoot, year, direction);

      if (!isPathInsideRoot(targetDir, courrierRoot)) {
        return res.status(400).json({
          success: false,
          message: 'Chemin de destination non autorisé.',
        });
      }

      fs.mkdirSync(targetDir, { recursive: true });

      let savedCount = 0;
      let skippedCount = 0;
      const savedFiles = [];
      const skippedFiles = [];
      const errors = [];
      const savedRelPaths = [];
      const allValidRelPaths = [];

      for (const file of files) {
        const originalName = String(file?.originalname || 'inconnu.pdf');
        const nameCheck = sanitizePdfFilename(originalName);
        if (!nameCheck.valid) {
          errors.push({ filename: originalName, message: nameCheck.reason });
          continue;
        }

        const safeFilename = nameCheck.filename;
        const targetPath = path.resolve(targetDir, safeFilename);

        if (!isPathInsideRoot(targetPath, targetDir)) {
          errors.push({ filename: originalName, message: 'Chemin de fichier hors répertoire cible.' });
          continue;
        }

        try {
          const inspection = inspectMagicFn(file.path);
          if (inspection.dangerous) {
            errors.push({
              filename: originalName,
              message: `Fichier rejeté pour raison de sécurité : ${inspection.reason}`,
            });
            continue;
          }
          if (inspection.format !== 'pdf') {
            errors.push({
              filename: originalName,
              message: `Fichier rejeté : signature PDF (%PDF-) absente (détecté : ${inspection.format || 'inconnue'}).`,
            });
            continue;
          }
        } catch (inspectErr) {
          errors.push({
            filename: originalName,
            message: inspectErr?.message || 'Impossible de vérifier le contenu PDF.',
          });
          continue;
        }

        const relDbPath = `courrier/${year}/${direction}/${safeFilename}`;

        if (fs.existsSync(targetPath) && !overwrite) {
          skippedCount += 1;
          skippedFiles.push(safeFilename);
          allValidRelPaths.push(relDbPath);
          continue;
        }

        try {
          fs.copyFileSync(file.path, targetPath);
          savedCount += 1;
          savedFiles.push(safeFilename);
          savedRelPaths.push(relDbPath);
          allValidRelPaths.push(relDbPath);
        } catch (writeErr) {
          errors.push({
            filename: originalName,
            message: writeErr?.message || "Erreur lors de l'écriture du fichier PDF.",
          });
        }
      }

      const Model = direction === 'Incoming-Doc' ? IncomingModel : OutgoingModel;
      const docType = direction === 'Incoming-Doc' ? 'incoming' : 'outgoing';
      let linkedDocumentsCount = 0;

      if (allValidRelPaths.length > 0) {
        try {
          linkedDocumentsCount = await Model.countDocuments({
            scannedDocument: { $in: allValidRelPaths },
            isDeleted: { $ne: true },
          });

          if (savedRelPaths.length > 0 && typeof Model.find === 'function') {
            const linkedToEnqueue = await Model.find({
              scannedDocument: { $in: savedRelPaths },
              isDeleted: { $ne: true },
              $or: [{ ocrText: null }, { ocrText: '' }, { ocrText: { $exists: false } }],
            })
              .select('_id')
              .limit(MAX_PDF_UPLOAD_BATCH)
              .lean();

            if (Array.isArray(linkedToEnqueue)) {
              for (const docRow of linkedToEnqueue) {
                if (docRow?._id) {
                  try {
                    enqueueFn({
                      docType,
                      documentId: String(docRow._id),
                      reason: 'archive-pdf-upload',
                    });
                  } catch (_) {
                    // Non-blocking
                  }
                }
              }
            }
          }
        } catch (linkErr) {
          console.warn('[AdminArchiveImport] Erreur comptage documents liés:', linkErr.message);
        }
      }

      try {
        await AuditLogModel.create({
          action: 'admin_courrier_pdfs_upload',
          entityType: 'system',
          entityId: `${year}/${direction}`,
          userId: req.user._id,
          userDetails: {
            username: req.user.username,
            role: req.user.role,
          },
          details: {
            year,
            direction,
            targetDirectory: `courrier/${year}/${direction}`,
            totalReceived: files.length,
            savedCount,
            skippedCount,
            linkedDocumentsCount,
            errorCount: errors.length,
            overwrite,
          },
          ipAddress: req.ip || req.headers?.['x-forwarded-for'] || 'unknown',
        });
      } catch (auditErr) {
        console.error('[AdminArchiveImport] Échec AuditLog PDF upload:', auditErr.message);
      }

      return res.status(200).json({
        success: true,
        year,
        direction,
        targetDirectory: `courrier/${year}/${direction}`,
        savedCount,
        skippedCount,
        linkedDocumentsCount,
        savedFiles,
        skippedFiles,
        errors,
      });
    } catch (err) {
      return next(err);
    } finally {
      for (const file of files) {
        removeFileSafe(file?.path);
      }
    }
  }

  /**
   * POST /api/admin/import-documents-json-file (multipart, field "file")
   * Imports a large .json archive (up to 500 MB) in chunks of 500 documents
   * with bulk duplicate prefetch + insertMany(ordered:false).
   */
  async function importDocumentsJsonFile(req, res, next) {
    const uploadedFile = req.file;
    try {
      if (req.user?.role !== 'Admin') {
        return res.status(403).json({
          success: false,
          message: 'Accès strictement réservé aux administrateurs.',
        });
      }

      if (!isDbConnectedFn()) {
        return res.status(503).json({
          success: false,
          message: 'Base de données MongoDB déconnectée.',
        });
      }

      if (!uploadedFile || !uploadedFile.path) {
        return res.status(400).json({
          success: false,
          message: 'Aucun fichier JSON fourni.',
        });
      }

      const rawTarget =
        typeof req.body?.targetCollection === 'string'
          ? req.body.targetCollection.trim().toLowerCase()
          : '';
      if (!ALLOWED_COLLECTIONS.has(rawTarget)) {
        return res.status(400).json({
          success: false,
          message:
            "Collection cible invalide. Utilisez 'incomingdocuments' ou 'outgoingdocuments'.",
        });
      }

      const skipDuplicates =
        req.body?.skipDuplicates === true ||
        String(req.body?.skipDuplicates || '').toLowerCase() === 'true';

      const Model = rawTarget === 'incomingdocuments' ? IncomingModel : OutgoingModel;
      const docType = rawTarget === 'incomingdocuments' ? 'incoming' : 'outgoing';
      const courrierRoot = resolveRootFn({ ensureDir: false });

      // Read + parse the archive file from disk (single in-memory copy)
      let records = null;
      try {
        const rawText = await fs.promises.readFile(uploadedFile.path, 'utf8');
        const rawParsed = JSON.parse(rawText);
        if (Array.isArray(rawParsed)) {
          records = rawParsed;
        } else if (rawParsed && typeof rawParsed === 'object') {
          const obj = rawParsed;
          if (Array.isArray(obj.data)) records = obj.data;
          else if (Array.isArray(obj.documents)) records = obj.documents;
        }
      } catch (parseErr) {
        return res.status(400).json({
          success: false,
          message: `Fichier JSON invalide : ${parseErr?.message || 'erreur de parsing'}`,
        });
      }

      if (!Array.isArray(records) || records.length === 0) {
        return res.status(400).json({
          success: false,
          message:
            'Le fichier JSON doit contenir un tableau de documents ou un objet avec data/documents.',
        });
      }

      let insertedCount = 0;
      let skippedCount = 0;
      let missingPdfCount = 0;
      const errors = [];
      const maxSerialByYear = new Map();
      const pushError = (entry) => {
        if (errors.length < MAX_IMPORT_ERRORS) errors.push(entry);
      };

      // Process the archive in chunks to keep memory + event loop responsive
      for (let chunkStart = 0; chunkStart < records.length; chunkStart += JSON_IMPORT_CHUNK_SIZE) {
        const chunk = records.slice(chunkStart, chunkStart + JSON_IMPORT_CHUNK_SIZE);
        const chunkDocs = [];
        const chunkMeta = [];

        for (let i = 0; i < chunk.length; i++) {
          const idx = chunkStart + i;
          const normalizedResult = normalizeArchiveDocument(chunk[i], rawTarget);
          if (!normalizedResult.valid) {
            pushError({ index: idx, message: normalizedResult.error });
            continue;
          }
          const docData = normalizedResult.doc;
          // Assign _id upfront so bulk inserts return predictable ids for OCR enqueue
          if (!docData._id) {
            docData._id = new mongoose.Types.ObjectId();
          }
          const hasPdfRef = Boolean(docData.scannedDocument && String(docData.scannedDocument).trim());
          const pdfExists = hasPdfRef ? isCourrierFilePresent(docData.scannedDocument, courrierRoot) : true;
          if (hasPdfRef && !pdfExists) missingPdfCount += 1;
          chunkDocs.push(docData);
          chunkMeta.push({ idx, hasPdfRef, pdfExists });
        }

        if (chunkDocs.length === 0) continue;

        // ── Bulk duplicate prefetch (same semantics as the per-doc checks) ──
        let docsToInsert = chunkDocs;
        let metaToInsert = chunkMeta;
        if (skipDuplicates) {
          try {
            const ids = [];
            const corrNums = new Set();
            const serialNums = new Set();
            const years = new Set();
            for (const d of chunkDocs) {
              if (d._id) ids.push(d._id);
              if (typeof d.correspondenceNumber === 'string' && d.correspondenceNumber.trim()) {
                corrNums.add(d.correspondenceNumber);
              }
              if (Number.isFinite(d.serialNumber) && Number.isInteger(d.year)) {
                serialNums.add(d.serialNumber);
                years.add(d.year);
              }
            }

            const orConds = [];
            if (ids.length) orConds.push({ _id: { $in: ids } });
            if (corrNums.size) {
              orConds.push({
                correspondenceNumber: { $in: Array.from(corrNums) },
                isDeleted: { $ne: true },
              });
            }
            if (serialNums.size && years.size) {
              orConds.push({
                serialNumber: { $in: Array.from(serialNums) },
                year: { $in: Array.from(years) },
                isDeleted: { $ne: true },
              });
            }

            const existing = orConds.length
              ? await Model.find({ $or: orConds })
                  .select('_id correspondenceNumber serialNumber year isDeleted')
                  .limit(10000)
                  .lean()
              : [];

            const existingIds = new Set(
              existing.filter((e) => e && e._id).map((e) => String(e._id))
            );
            const corrMap = new Map();
            const serialSet = new Set();
            for (const e of existing) {
              if (e && typeof e.correspondenceNumber === 'string' && e.correspondenceNumber) {
                const key = e.correspondenceNumber;
                if (!corrMap.has(key)) corrMap.set(key, []);
                corrMap.get(key).push(e.year);
              }
              if (
                e &&
                Number.isFinite(e.serialNumber) &&
                Number.isInteger(e.year)
              ) {
                serialSet.add(`${e.serialNumber}|${e.year}`);
              }
            }

            const keepIdx = [];
            for (let di = 0; di < chunkDocs.length; di++) {
              const d = chunkDocs[di];
              let isDup = false;

              if (d._id && existingIds.has(String(d._id))) isDup = true;

              if (
                !isDup &&
                typeof d.correspondenceNumber === 'string' &&
                d.correspondenceNumber.trim()
              ) {
                const entries = corrMap.get(d.correspondenceNumber) || [];
                if (entries.length > 0) {
                  const candYearInt = Number.isInteger(d.year);
                  isDup = !candYearInt || entries.some((y) => y === d.year);
                }
              }

              if (
                !isDup &&
                Number.isFinite(d.serialNumber) &&
                Number.isInteger(d.year)
              ) {
                isDup = serialSet.has(`${d.serialNumber}|${d.year}`);
              }

              if (isDup) {
                skippedCount += 1;
              } else {
                keepIdx.push(di);
              }
            }
            docsToInsert = keepIdx.map((i) => chunkDocs[i]);
            metaToInsert = keepIdx.map((i) => chunkMeta[i]);
          } catch (dupErr) {
            console.warn(
              '[AdminArchiveImport] Préfiltre doublons impossible, insertion directe :',
              dupErr.message
            );
          }
        }

        if (docsToInsert.length === 0) continue;

        // ── Bulk insert chunk ──
        let insertedDocs = [];
        try {
          insertedDocs = await Model.insertMany(docsToInsert, { ordered: false });
          insertedCount += Array.isArray(insertedDocs) ? insertedDocs.length : docsToInsert.length;
        } catch (bulkErr) {
          const partial = Array.isArray(bulkErr?.insertedDocs)
            ? bulkErr.insertedDocs
            : [];
          const nInserted =
            partial.length ||
            (bulkErr?.result && typeof bulkErr.result.nInserted === 'number'
              ? bulkErr.result.nInserted
              : 0) ||
            (bulkErr?.writeErrors && Array.isArray(bulkErr.writeErrors)
              ? Math.max(0, docsToInsert.length - bulkErr.writeErrors.length)
              : 0);
          insertedCount += nInserted;

          if (skipDuplicates && bulkErr && bulkErr.code === 11000) {
            // Duplicate-key bulk error: treat remaining as skipped where possible
            skippedCount += Math.max(0, docsToInsert.length - nInserted);
          } else {
            const writeErrors = Array.isArray(bulkErr?.writeErrors) ? bulkErr.writeErrors : [];
            if (writeErrors.length > 0) {
              for (const we of writeErrors.slice(0, MAX_IMPORT_ERRORS)) {
                pushError({
                  index: chunkStart,
                  message: we?.errmsg || we?.message || 'Erreur bulk insert.',
                });
              }
            } else {
              pushError({
                index: chunkStart,
                message: bulkErr?.message || 'Erreur lors de l’insertion groupée.',
              });
            }
          }
          // Best-effort: enqueue OCR for docs we know were inserted
          insertedDocs = partial.length
            ? partial
            : docsToInsert.slice(0, nInserted);
        }

        // Track serial counters + enqueue OCR for inserted docs with PDFs
        const insertedIdSet = new Set(
          (Array.isArray(insertedDocs) ? insertedDocs : []).map((d) => String(d?._id || d?.id || ''))
        );
        for (let di = 0; di < docsToInsert.length; di++) {
          const d = docsToInsert[di];
          const meta = metaToInsert[di];
          const wasInserted = insertedIdSet.has(String(d._id));

          if (Number.isInteger(d.year) && Number.isFinite(d.serialNumber)) {
            const prevMax = maxSerialByYear.get(d.year) || 0;
            if (d.serialNumber > prevMax) maxSerialByYear.set(d.year, d.serialNumber);
          }

          if (
            wasInserted &&
            meta &&
            meta.hasPdfRef &&
            meta.pdfExists &&
            (!d.ocrText || !String(d.ocrText).trim()) &&
            d._id
          ) {
            try {
              enqueueFn({
                docType,
                documentId: String(d._id),
                reason: 'archive-json-file-import',
              });
            } catch (_) {
              // Non-blocking
            }
          }
        }
      }

      for (const [yearVal, maxSerial] of maxSerialByYear.entries()) {
        try {
          await syncCounterFn(yearVal, docType, maxSerial);
        } catch (counterErr) {
          console.warn(
            `[AdminArchiveImport] Impossible de synchroniser le compteur ${docType}:${yearVal}:`,
            counterErr.message
          );
        }
      }

      try {
        await AuditLogModel.create({
          action: 'admin_documents_json_import',
          entityType: 'system',
          entityId: rawTarget,
          userId: req.user._id,
          userDetails: {
            username: req.user.username,
            role: req.user.role,
          },
          details: {
            targetCollection: rawTarget,
            importMode: 'json-file',
            totalReceived: records.length,
            insertedCount,
            skippedCount,
            missingPdfCount,
            errorCount: errors.length,
            skipDuplicates,
            fileName: uploadedFile.originalname || null,
            fileSizeBytes: uploadedFile.size || null,
          },
          ipAddress: req.ip || req.headers?.['x-forwarded-for'] || 'unknown',
        });
      } catch (auditErr) {
        console.error('[AdminArchiveImport] Échec AuditLog JSON file import:', auditErr.message);
      }

      return res.status(200).json({
        success: true,
        targetCollection: rawTarget,
        insertedCount,
        skippedCount,
        missingPdfCount,
        errors,
      });
    } catch (err) {
      return next(err);
    } finally {
      removeFileSafe(uploadedFile?.path);
    }
  }

  return {
    importDocumentsJson,
    importDocumentsJsonFile,
    uploadCourrierPdfs,
  };
}

const defaultHandlers = createArchiveImportHandlers();

module.exports = {
  MAX_JSON_IMPORT_BATCH,
  MAX_PDF_UPLOAD_BATCH,
  JSON_FILE_MAX_BYTES,
  JSON_IMPORT_CHUNK_SIZE,
  normalizeArchiveDocument,
  sanitizePdfFilename,
  normalizeScannedDocumentPath,
  uploadArchivePdfsMiddleware,
  uploadArchiveJsonMiddleware,
  createArchiveImportHandlers,
  importDocumentsJson: defaultHandlers.importDocumentsJson,
  importDocumentsJsonFile: defaultHandlers.importDocumentsJsonFile,
  uploadCourrierPdfs: defaultHandlers.uploadCourrierPdfs,
};
