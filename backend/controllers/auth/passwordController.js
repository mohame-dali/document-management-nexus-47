
const mongoose = require('mongoose');
const User = require('../../models/User');
const ErrorResponse = require('../../utils/errorResponse');
const { sendTokenResponse } = require('./utils');

const PASSWORD_REGEX = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,}$/;
const PASSWORD_POLICY_MSG =
  'Le mot de passe doit contenir au moins 8 caractères, une majuscule et un chiffre.';

// @desc    Update password
// @route   PUT /api/auth/updatepassword
// @access  Private
exports.updatePassword = async (req, res, next) => {
  try {
    const { currentPassword, newPassword } = req.body || {};

    // Require currentPassword explicitly
    if (typeof currentPassword !== 'string' || currentPassword.length === 0) {
      return next(new ErrorResponse('Current password is required', 400));
    }

    // Validate new password
    if (typeof newPassword !== 'string' || newPassword.length < 8) {
      return next(new ErrorResponse('Password must be at least 8 characters', 400));
    }

    if (!PASSWORD_REGEX.test(newPassword)) {
      return next(new ErrorResponse(PASSWORD_POLICY_MSG, 400));
    }

    const user = await User.findById(req.user.id).select('+password');
    if (!user || user.isDeleted === true) {
      return next(new ErrorResponse('User not found', 404));
    }

    // Always verify current password
    const isMatch = await user.matchPassword(currentPassword);
    if (!isMatch) {
      return next(new ErrorResponse('Current password is incorrect', 401));
    }

    // Assign plaintext password once; User pre('save') handles single bcrypt hashing
    user.password = newPassword;
    user.passwordChangedAt = new Date();
    user.failedLoginAttempts = 0;
    user.lockUntil = null;
    await user.save();

    sendTokenResponse(user, 200, res);
  } catch (err) {
    next(err);
  }
};

// @desc    Admin update user password
// @route   PUT /api/users/:id/password
// @access  Private/Admin
exports.updateUserPassword = async (req, res, next) => {
  try {
    // Authorization check - strictly Admin only
    if (!req.user || req.user.role !== 'Admin') {
      return next(new ErrorResponse('Not authorized to update user passwords', 403));
    }

    if (!req.params.id || !mongoose.Types.ObjectId.isValid(req.params.id)) {
      return next(new ErrorResponse('User ID is required and must be valid', 400));
    }

    const body = req.body || {};
    const rawPassword =
      typeof body.newPassword === 'string'
        ? body.newPassword
        : typeof body.password === 'string'
          ? body.password
          : '';

    if (!rawPassword || rawPassword.length < 8) {
      return next(new ErrorResponse('Password must be at least 8 characters', 400));
    }

    if (!PASSWORD_REGEX.test(rawPassword)) {
      return next(new ErrorResponse(PASSWORD_POLICY_MSG, 400));
    }

    const user = await User.findOne({ _id: req.params.id, isDeleted: { $ne: true } });

    if (!user) {
      return next(new ErrorResponse(`User not found with id of ${req.params.id}`, 404));
    }

    // Assign plaintext password once; User pre('save') handles single bcrypt hashing
    user.password = rawPassword;
    user.passwordChangedAt = new Date();
    user.failedLoginAttempts = 0;
    user.lockUntil = null;
    await user.save();

    res.status(200).json({
      success: true,
      message: 'Password updated successfully'
    });
  } catch (err) {
    next(err);
  }
};
