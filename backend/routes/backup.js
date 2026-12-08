const express = require('express');
const fs = require('fs');
const path = require('path');
const multer = require('multer');
const {
  getBackupStats,
  getBackupPolicy,
  updateBackupPolicy,
  createBackup,
  getBackupStatus,
  getBackupHistory,
  restoreBackup,
  downloadBackup,
  deleteBackup,
  uploadBackup,
  getDefaultBackupDir,
} = require('../controllers/backup');

const router = express.Router();

const { protect, authorize } = require('../middleware/auth');
const { auditDocumentActivity } = require('../middleware/auditMiddleware');
const { sanitizeExtension, hasDangerousDoubleExtension } = require('../utils/fileSecurity');

const ALLOWED_ZIP_MIMES = new Set([
  'application/zip',
  'application/x-zip-compressed',
  'application/x-zip',
  'multipart/x-zip',
  'application/octet-stream',
]);

const backupZipStorage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    const backupDir = getDefaultBackupDir();
    fs.mkdir(backupDir, { recursive: true }, (err) => {
      if (err) return cb(err);
      cb(null, backupDir);
    });
  },
  filename: (_req, _file, cb) => {
    const uniqueSuffix = `${Date.now()}-${Math.round(Math.random() * 1e6)}`;
    cb(null, `imported-backup-${uniqueSuffix}.zip`);
  },
});

const uploadBackupZipMiddleware = multer({
  storage: backupZipStorage,
  limits: {
    fileSize: 2 * 1024 * 1024 * 1024, // 2 Go max
    files: 1,
  },
  fileFilter: (_req, file, cb) => {
    const originalName = String(file?.originalname || '');
    const ext = sanitizeExtension(originalName);
    const mime = String(file?.mimetype || '').toLowerCase().split(';')[0].trim();

    if (ext !== '.zip' || hasDangerousDoubleExtension(originalName) || !ALLOWED_ZIP_MIMES.has(mime)) {
      const err = new Error('Type de fichier invalide : seule une archive .zip est autorisée.');
      err.statusCode = 415;
      return cb(err, false);
    }
    cb(null, true);
  },
});

const handleBackupUploadMulter = (req, res, next) => {
  const runner = uploadBackupZipMiddleware.fields([
    { name: 'backup', maxCount: 1 },
    { name: 'file', maxCount: 1 },
  ]);

  runner(req, res, (err) => {
    if (err) {
      const status = err.statusCode || (err.code === 'LIMIT_FILE_SIZE' ? 413 : 400);
      return res.status(status).json({
        success: false,
        message: err.message || 'Échec lors du téléversement de l\'archive ZIP',
      });
    }
    if (!req.file && req.files) {
      req.file = req.files.backup?.[0] || req.files.file?.[0] || null;
    }
    next();
  });
};

// All routes require authentication and admin roles
router.use(protect);
router.use(authorize('Admin'));

router.route('/stats').get(getBackupStats);
router.route('/policy')
  .get(getBackupPolicy)
  .put(auditDocumentActivity('backup_policy_update'), updateBackupPolicy);
router.route('/create').post(auditDocumentActivity('backup_create'), createBackup);
router.route('/status/:id').get(getBackupStatus);
router.route('/history').get(getBackupHistory);

router.post('/upload', handleBackupUploadMulter, uploadBackup);

router.post('/reload-scheduler', async (_req, res) => {
  try {
    const { reloadBackupScheduler } = require('../services/backupScheduler');
    await reloadBackupScheduler();
    res.json({ success: true, message: 'Scheduler rechargé' });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
});

router.post('/restore', restoreBackup);

// Télécharger un backup
router.get('/download/:id', downloadBackup);

// Supprimer un backup
router.delete('/:id', deleteBackup);

module.exports = router;