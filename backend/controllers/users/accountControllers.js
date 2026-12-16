
const mongoose = require('mongoose');
const User = require('../../models/User');
const Personnel = require('../../models/Personnel');
const ErrorResponse = require('../../utils/errorResponse');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');

// @desc    Deactivate user (soft delete)
// @route   PUT /api/users/:id/deactivate
// @access  Private/Admin/AdminDepartment
exports.deactivateUser = async (req, res, next) => {
  try {
    // Validate that id is provided and is a valid ObjectId format
    if (!req.params.id || req.params.id === 'undefined') {
      return next(
        new ErrorResponse('User ID is required and must be valid', 400)
      );
    }
    
    if (!req.user || req.user.role !== 'Admin') {
      return next(
        new ErrorResponse('Not authorized to deactivate users', 403)
      );
    }

    let user = await User.findOne({ _id: req.params.id, isDeleted: { $ne: true } }).populate('departments');
    
    if (!user) {
      return next(
        new ErrorResponse(`User not found with id of ${req.params.id}`, 404)
      );
    }
    
    // Prevent deactivating Director user
    if (user.role === 'Director' && req.body.isActive === false) {
      return next(
        new ErrorResponse('Impossible de désactiver le compte Directeur', 400)
      );
    }

    // Update user activation status based on request
    const newStatus = req.body.isActive !== undefined ? Boolean(req.body.isActive) : false;

    // Prevent deactivating the last active Admin user
    if (user.role === 'Admin' && newStatus === false) {
      const activeAdminCount = await User.countDocuments({
        role: 'Admin',
        isActive: true,
        isDeleted: { $ne: true }
      });

      if (activeAdminCount <= 1) {
        return next(
          new ErrorResponse('Cannot deactivate the last active Admin user', 400)
        );
      }
    }

    const originalPersonnelId = user.personnelId;
    // Préserver impérativement le lien User.personnelId <-> Personnel.userId lors de la désactivation / réactivation
    const userUpdateFields = { isActive: newStatus };

    user = await User.findByIdAndUpdate(
      req.params.id,
      userUpdateFields,
      { new: true }
    ).populate('departments')
     .populate('activeDepartment')
     .populate('createdBy', 'username');

    try {
      if (originalPersonnelId || user?._id) {
        const personnelFilter = originalPersonnelId
          ? { $or: [{ userId: user._id }, { _id: originalPersonnelId }], isDeleted: { $ne: true } }
          : { userId: user._id, isDeleted: { $ne: true } };

        if (newStatus === false) {
          await Personnel.updateMany(
            personnelFilter,
            { $set: { statut: 'inactif' } }
          );
        } else {
          await Personnel.updateMany(
            personnelFilter,
            { $set: { statut: 'actif' } }
          );
        }
      }
    } catch (syncErr) {
      console.warn('Erreur lors de la synchronisation du statut Personnel pour utilisateur désactivé/réactivé:', syncErr.message);
    }

    console.log(`User ${newStatus ? 'activated' : 'deactivated'} successfully: ${user.username}`);
    
    res.status(200).json({
      success: true,
      data: user
    });
  } catch (err) {
    console.error('Deactivate user error:', err);
    next(err);
  }
};

// @desc    Reset user password
// @route   PUT /api/users/:id/resetpassword
// @access  Private/Admin/AdminDepartment
exports.resetPassword = async (req, res, next) => {
  try {
    if (!req.user || req.user.role !== 'Admin') {
      return next(
        new ErrorResponse('Not authorized to reset passwords', 403)
      );
    }

    // Validate that id is provided and is a valid ObjectId format
    if (!req.params.id || req.params.id === 'undefined' || !mongoose.Types.ObjectId.isValid(req.params.id)) {
      return next(
        new ErrorResponse('User ID is required and must be valid', 400)
      );
    }

    const user = await User.findOne({ _id: req.params.id, isDeleted: { $ne: true } }).populate('departments');
    
    if (!user) {
      return next(
        new ErrorResponse(`User not found with id of ${req.params.id}`, 404)
      );
    }
    
    // Set new password (randomly generated strong password or from request)
    const passwordRegex = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,}$/;
    const body = req.body || {};
    let newPassword = typeof body.newPassword === 'string' ? body.newPassword : body.password;
    
    if (typeof newPassword === 'string' && newPassword.length > 0) {
      if (!passwordRegex.test(newPassword)) {
        return next(
          new ErrorResponse('Le mot de passe doit contenir au moins 8 caractères, une majuscule et un chiffre.', 400)
        );
      }
    } else {
      // Génération aléatoire d'un mot de passe fort
      newPassword = crypto.randomBytes(4).toString('hex') + 'Aa1!';
    }
    
    // Hash password once (findByIdAndUpdate does not trigger pre('save'))
    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(newPassword, salt);
    
    // Update user with new password, session invalidation timestamp, and unlocked counters
    await User.findByIdAndUpdate(
      req.params.id,
      {
        $set: {
          password: hashedPassword,
          passwordChangedAt: new Date(),
          failedLoginAttempts: 0,
          lockUntil: null
        }
      },
      { new: true }
    );
    
    console.log(`Password reset successfully for user: ${user.username}`);
    
    res.status(200).json({
      success: true,
      message: 'Password reset successful',
      newPassword: newPassword // Include the new password in response for admin reference
    });
  } catch (err) {
    console.error('Reset password error:', err);
    next(err);
  }
};

// @desc    Unlock a user account locked after consecutive failed login attempts
// @route   PUT /api/users/:id/unlock
// @access  Private/Admin
exports.unlockUser = async (req, res, next) => {
  try {
    if (!req.user || req.user.role !== 'Admin') {
      return next(
        new ErrorResponse('Not authorized to unlock user accounts', 403)
      );
    }

    const targetId = String(req.params.id || '');
    if (!targetId || !mongoose.Types.ObjectId.isValid(targetId)) {
      return next(new ErrorResponse('Invalid user ID format', 400));
    }

    const existing = await User.findOne({
      _id: targetId,
      isDeleted: { $ne: true },
    });

    if (!existing) {
      return next(
        new ErrorResponse(`User not found with id of ${targetId}`, 404)
      );
    }

    const updatedUser = await User.findOneAndUpdate(
      { _id: targetId, isDeleted: { $ne: true } },
      { $set: { failedLoginAttempts: 0, lockUntil: null } },
      { new: true }
    )
      .select('-password')
      .populate('departments')
      .populate('activeDepartment')
      .populate('createdBy', 'username');

    return res.status(200).json({
      success: true,
      data: updatedUser,
      message: 'User account unlocked successfully',
    });
  } catch (err) {
    console.error('Unlock user error:', err);
    next(err);
  }
};

/**
 * GET /api/users/me/favorites
 * Returns the authenticated user's favorite folder IDs (MongoDB-synced).
 */
exports.getMyFavoriteFolders = async (req, res, next) => {
  try {
    const user = await User.findById(req.user._id).select('favoriteFolders').lean();
    if (!user) {
      return next(new ErrorResponse('User not found', 404));
    }
    return res.status(200).json({
      success: true,
      favoriteFolders: Array.isArray(user.favoriteFolders) ? user.favoriteFolders : [],
    });
  } catch (err) {
    next(err);
  }
};

/**
 * PUT /api/users/me/favorites
 * Replaces the authenticated user's favorite folder ID list.
 * Body: { favoriteFolders: string[] }
 */
exports.updateMyFavoriteFolders = async (req, res, next) => {
  try {
    const raw = req.body?.favoriteFolders;
    if (!Array.isArray(raw)) {
      return next(new ErrorResponse('favoriteFolders must be an array of folder IDs', 400));
    }

    const ids = Array.from(
      new Set(
        raw
          .filter((id) => typeof id === 'string' && id.trim().length > 0)
          .map((id) => id.trim())
          .slice(0, 500)
      )
    );

    const user = await User.findByIdAndUpdate(
      req.user._id,
      { $set: { favoriteFolders: ids } },
      { new: true, select: 'favoriteFolders' }
    );

    if (!user) {
      return next(new ErrorResponse('User not found', 404));
    }

    return res.status(200).json({
      success: true,
      favoriteFolders: user.favoriteFolders || [],
    });
  } catch (err) {
    next(err);
  }
};
