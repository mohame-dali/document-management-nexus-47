const express = require('express');
const {
  createPersonnel,
  getPersonnelList,
  getPersonnelById,
  updatePersonnel,
  deletePersonnel,
  restorePersonnel,
  getPersonnelEnAttente,
  getMyProfile,
  getMyDocuments,
  linkUserToPersonnel,
  uploadPersonnelPhotoFile
} = require('../controllers/personnelController');

const {
  getPersonnelAnnualCalendar,
  planPersonnelLeaveRange,
  clearPersonnelLeaveRange
} = require('../controllers/hr/annualCalendarController');

const { protect, authorize, checkRHAccess } = require('../middleware/auth');
const { uploadPersonnelPhoto } = require('../middleware/upload');

const router = express.Router();

// Toutes les routes de ce module nécessitent une authentification
router.use(protect);

// Profil et documents de l'utilisateur connecté (accessible à tous les utilisateurs authentifiés)
router.get('/my-profile', getMyProfile);
router.get('/my-documents', getMyDocuments);

// Fiches de personnel en attente de compte utilisateur (réservé RH)
router.get('/personnel/en-attente', checkRHAccess, getPersonnelEnAttente);

// Lier un compte utilisateur à une fiche de personnel (LOT 7bis)
router.post('/personnel/:personnelId/link-user', authorize('Admin', 'AdminDepartment'), checkRHAccess, linkUserToPersonnel);

// Calendrier annuel et planification multi-jours d'un employé (contrôle périmètre RH/département dans le contrôleur)
router.get(
  '/personnel/:id/annual-calendar',
  authorize('Admin', 'Director', 'Directeur', 'AdminDepartment'),
  getPersonnelAnnualCalendar
);
router
  .route('/personnel/:id/plan-leave')
  .post(authorize('Admin', 'Director', 'Directeur', 'AdminDepartment'), planPersonnelLeaveRange)
  .delete(authorize('Admin', 'Director', 'Directeur', 'AdminDepartment'), clearPersonnelLeaveRange);

// Téléversement de photo pour une fiche de personnel (réservé RH - placé avant /personnel/:id)
router.put(
  '/personnel/:id/photo',
  authorize('Admin', 'AdminDepartment'),
  checkRHAccess,
  uploadPersonnelPhoto.single('photo'),
  (err, req, res, next) => {
    if (err) {
      const isLimit = err.code === 'LIMIT_FILE_SIZE';
      const status = err.statusCode || (isLimit ? 413 : 400);
      return res.status(status).json({
        success: false,
        message: isLimit ? 'Le fichier dépasse la taille maximale autorisée (2 Mo)' : (err.message || 'Fichier image non valide')
      });
    }
    next();
  },
  uploadPersonnelPhotoFile
);

// Routes CRUD du personnel
router.route('/personnel')
  .get(authorize('Director', 'Admin', 'AdminDepartment', 'AdminTuningDesk'), checkRHAccess, getPersonnelList)
  .post(authorize('Admin', 'AdminDepartment'), checkRHAccess, createPersonnel);

router.route('/personnel/:id')
  .get(checkRHAccess, getPersonnelById)
  .put(authorize('Admin', 'AdminDepartment'), checkRHAccess, updatePersonnel)
  .delete(authorize('Admin', 'AdminDepartment'), checkRHAccess, deletePersonnel);

// Restauration d'une fiche supprimée (soft delete)
router.put('/personnel/:id/restore', authorize('Admin', 'AdminDepartment'), checkRHAccess, restorePersonnel);

module.exports = router;
