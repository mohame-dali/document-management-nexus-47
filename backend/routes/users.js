
const express = require('express');
const { 
  getUsers, 
  getAssignableUsers,
  getUser, 
  createUser, 
  updateUser, 
  deleteUser,
  restoreUser,
  permanentDeleteUser,
  deactivateUser,
  resetPassword,
  unlockUser,
  uploadPhoto,
  getMyFavoriteFolders,
  updateMyFavoriteFolders
} = require('../controllers/users');
const { getOnlineUsers, heartbeat } = require('../controllers/users/onlineControllers');
const { updateUserPassword } = require('../controllers/auth/passwordController');
const { protect, authorize, checkDepartmentAccess } = require('../middleware/auth');
const { uploadUserPhoto } = require('../middleware/upload');
const { auditDocumentActivity } = require('../middleware/auditMiddleware');

const router = express.Router();

// Protect all routes
router.use(protect);

// Online presence routes
router.get('/online', getOnlineUsers);
router.post('/heartbeat', heartbeat);

// Current-user favorites (must precede /:id routes)
router.get('/me/favorites', getMyFavoriteFolders);
router.put('/me/favorites', updateMyFavoriteFolders);

// IMPORTANT: Place specific routes BEFORE parameterized routes
// Messaging route - accessible to ALL authenticated users for cross-role messaging
router.get('/messaging', getUsers);

// Assignable department users route - restricted to department managers, Admin, and Director
router.get('/assignable', authorize('Director', 'Admin', 'AdminDepartment'), getAssignableUsers);

// Main users management routes - restricted EXCLUSIVELY to Admin
router.route('/')
  .get(authorize('Admin'), getUsers)
  .post(
    authorize('Admin'),
    auditDocumentActivity('user_create'), 
    createUser
  );

// User-specific management routes (/:id must come after specific routes like /messaging)
router.route('/:id')
  .get(authorize('Admin'), getUser)
  .put(
    authorize('Admin'),
    auditDocumentActivity('user_update'), 
    updateUser
  )
  .delete(
    authorize('Admin'),
    auditDocumentActivity('user_delete'), 
    deleteUser
  );

// Additional user management routes - Admin only
router.route('/:id/restore')
  .patch(
    authorize('Admin'),
    auditDocumentActivity('user_update'),
    restoreUser
  )
  .put(
    authorize('Admin'),
    auditDocumentActivity('user_update'),
    restoreUser
  );

router.delete('/:id/permanent',
  authorize('Admin'),
  auditDocumentActivity('user_delete'),
  permanentDeleteUser
);

router.put('/:id/deactivate', 
  authorize('Admin'),
  auditDocumentActivity('user_update'), 
  deactivateUser
);

router.put('/:id/resetpassword', 
  authorize('Admin'),
  auditDocumentActivity('user_update'), 
  resetPassword
);

router.put('/:id/unlock',
  authorize('Admin'),
  auditDocumentActivity('user_update'),
  unlockUser
);

router.put('/:id/password', 
  authorize('Admin'),
  auditDocumentActivity('user_update'), 
  updateUserPassword
);

router.put('/:id/photo', 
  authorize('Admin', 'Director', 'AdminDepartment', 'AdminTuningDesk', 'User'), 
  uploadUserPhoto.single('photo'),
  auditDocumentActivity('user_update'), 
  uploadPhoto
);

module.exports = router;
