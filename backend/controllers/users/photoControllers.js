const mongoose = require('mongoose');
const User = require('../../models/User');
const ErrorResponse = require('../../utils/errorResponse');
const path = require('path');
const { isPathInsideDir, removeFileSafe } = require('../../utils/fileSecurity');

function getUsersPhotoDir() {
  const uploadRoot = path.resolve(
    process.env.UPLOAD_PATH || process.env.UPLOAD_DIR || path.join(__dirname, '../..', 'uploads')
  );
  return path.join(uploadRoot, 'usersphoto');
}

// @desc    Upload user photo
// @route   PUT /api/users/:id/photo
// @access  Private/Admin/Self
exports.uploadPhoto = async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      removeFileSafe(req.file?.path);
      return next(new ErrorResponse(`Invalid user id of ${req.params.id}`, 400));
    }

    let user = await User.findOne({ _id: req.params.id, isDeleted: { $ne: true } });

    if (!user) {
      removeFileSafe(req.file?.path);
      return next(
        new ErrorResponse(`User not found with id of ${req.params.id}`, 404)
      );
    }

    // Check authorization: Admin can update any user's photo; other roles can only update their own photo
    const requesterId = (req.user?._id || req.user?.id || '').toString();
    if (!req.user || (req.user.role !== 'Admin' && requesterId !== String(req.params.id))) {
      removeFileSafe(req.file?.path);
      return next(
        new ErrorResponse(`Not authorized to update this user's photo`, 403)
      );
    }

    // Check if file was uploaded
    if (!req.file) {
      return next(new ErrorResponse('Please upload a file', 400));
    }

    const usersPhotoDir = getUsersPhotoDir();
    const newPhotoUrl = `/uploads/usersphoto/${req.file.filename}`;
    const newPhotoDiskPath = req.file.path
      ? path.resolve(req.file.path)
      : path.resolve(usersPhotoDir, path.basename(req.file.filename));

    // Safely delete old photo only if confined inside usersPhotoDir
    if (user.photo && typeof user.photo === 'string') {
      const cleanOldPhoto = user.photo.split('?')[0].trim();
      if (cleanOldPhoto.startsWith('/uploads/usersphoto/') || cleanOldPhoto.startsWith('uploads/usersphoto/')) {
        const oldFilename = path.basename(cleanOldPhoto);
        if (oldFilename) {
          const oldPhotoPath = path.resolve(usersPhotoDir, oldFilename);
          if (isPathInsideDir(oldPhotoPath, usersPhotoDir) && oldPhotoPath !== newPhotoDiskPath) {
            removeFileSafe(oldPhotoPath);
          }
        }
      }
    }

    // Update user with new photo path
    user = await User.findByIdAndUpdate(
      req.params.id,
      { photo: newPhotoUrl },
      { new: true }
    )
      .select('-password')
      .populate('departments')
      .populate('activeDepartment')
      .populate('createdBy', 'username');

    res.status(200).json({
      success: true,
      data: user
    });
  } catch (err) {
    removeFileSafe(req.file?.path);
    next(err);
  }
};
