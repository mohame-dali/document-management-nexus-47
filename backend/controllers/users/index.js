
// Main entry point that re-exports all user controllers
const listControllers = require('./listControllers');
const detailControllers = require('./detailControllers');
const managementControllers = require('./managementControllers');
const accountControllers = require('./accountControllers');
const photoControllers = require('./photoControllers');

module.exports = {
  // List controllers
  getUsers: listControllers.getUsers,
  getAssignableUsers: listControllers.getAssignableUsers,
  
  // Detail controllers
  getUser: detailControllers.getUser,
  
  // Management controllers
  createUser: managementControllers.createUser,
  updateUser: managementControllers.updateUser,
  deleteUser: managementControllers.deleteUser,
  restoreUser: managementControllers.restoreUser,
  permanentDeleteUser: managementControllers.permanentDeleteUser,
  
  // Account controllers
  deactivateUser: accountControllers.deactivateUser,
  resetPassword: accountControllers.resetPassword,
  unlockUser: accountControllers.unlockUser,
  getMyFavoriteFolders: accountControllers.getMyFavoriteFolders,
  updateMyFavoriteFolders: accountControllers.updateMyFavoriteFolders,
  
  // Photo controllers
  uploadPhoto: photoControllers.uploadPhoto
};
