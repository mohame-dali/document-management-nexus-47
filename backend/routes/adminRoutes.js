const express = require('express');
const router = express.Router();
const { protect, authorize } = require('../middleware/auth');
const { retryFailedIndexes } = require('../services/indexRetryScheduler');
const {
  getAdminSystemHealth,
  exportAdminCollection,
} = require('../controllers/dashboardController');
const {
  importDocumentsJson,
  importDocumentsJsonFile,
  uploadCourrierPdfs,
  uploadArchivePdfsMiddleware,
  uploadArchiveJsonMiddleware,
} = require('../controllers/adminArchiveImportController');

/**
 * POST /api/admin/reindex-failed
 * Relance l'indexation des courriers entrants et sortants ayant échoué
 * @access Private/Admin/Director
 */
router.post('/reindex-failed', protect, authorize('Admin', 'Director'), async (req, res) => {
  try {
    const force = req.body?.force === true || req.query?.force === 'true';
    const maxAttempts = req.body?.maxAttempts ? Number(req.body.maxAttempts) : 3;
    const limit = req.body?.limit ? Number(req.body.limit) : 200;

    console.log(`[Admin] ⚡ Déclenchement manuel du rattrapage (force=${force}, maxAttempts=${maxAttempts}, limit=${limit})`);

    const result = await retryFailedIndexes({ force, maxAttempts, limit });

    if (result.status === 'service_down') {
      return res.status(503).json({
        success: false,
        message: 'Service IA local indisponible. Veuillez vérifier que le moteur est bien opérationnel.',
        data: result,
      });
    }

    if (result.status === 'already_running') {
      return res.status(409).json({
        success: false,
        message: 'Une tâche de rattrapage d\'indexation est déjà en cours.',
        data: result,
      });
    }

    return res.status(200).json({
      success: true,
      message: `Rattrapage terminé : ${result.totalSucceeded} document(s) indexé(s), ${result.totalFailed} échec(s).`,
      data: result,
    });
  } catch (error) {
    console.error('[Admin] Erreur lors du rattrapage d\'indexation :', error);
    return res.status(500).json({
      success: false,
      message: 'Erreur lors du rattrapage d\'indexation.',
      error: error.message,
    });
  }
});

/**
 * GET /api/admin/system-health
 * Métriques détaillées MongoDB, collections et espace disque Ubuntu/Linux
 * @access Private/Admin
 */
router.get('/system-health', protect, authorize('Admin'), getAdminSystemHealth);

/**
 * GET /api/admin/collections/:name/export
 * Export JSON propre d'une collection autorisée avec journalisation AuditLog
 * @access Private/Admin
 */
router.get('/collections/:name/export', protect, authorize('Admin'), exportAdminCollection);

/**
 * POST /api/admin/import-documents-json
 * Import JSON d'archives (incomingdocuments / outgoingdocuments) avec journalisation AuditLog
 * @access Private/Admin
 */
router.post('/import-documents-json', protect, authorize('Admin'), importDocumentsJson);

/**
 * POST /api/admin/import-documents-json-file
 * Import d'un fichier .json volumineux (jusqu'à 500 Mo) en multipart/form-data,
 * traité côté serveur par lots de 500 documents (bulkWrite) sans passer par
 * express.json ni une sérialisation JS côté navigateur.
 * @access Private/Admin
 */
router.post(
  '/import-documents-json-file',
  protect,
  authorize('Admin'),
  uploadArchiveJsonMiddleware,
  importDocumentsJsonFile
);

/**
 * POST /api/admin/upload-courrier-pdfs
 * Import en lot de fichiers PDF par année vers courrier/<année>/<Incoming-Doc|Outgoing-Doc>/
 * @access Private/Admin
 */
router.post(
  '/upload-courrier-pdfs',
  protect,
  authorize('Admin'),
  uploadArchivePdfsMiddleware,
  uploadCourrierPdfs
);

module.exports = router;
