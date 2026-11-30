
const User = require('../../models/User');
const ErrorResponse = require('../../utils/errorResponse');
const fs = require('fs');
const path = require('path');

// @desc    Upload user photo
// @route   PUT /api/users/:id/photo
// @access  Private/Admin/AdminDepartment
exports.uploadPhoto = async (req, res, next) => {
  try {
    let user = await User.findOne({ _id: req.params.id, isDeleted: { $ne: true } });
    
    if (!user) {
      return next(
        new ErrorResponse(`User not found with id of ${req.params.id}`, 404)
      );
    }
    
    // Check authorization: Admin can update any user's photo; other roles can only update their own photo
    const requesterId = (req.user?._id || req.user?.id || '').toString();
    if (!req.user || (req.user.role !== 'Admin' && requesterId !== String(req.params.id))) {
      return next(
        new ErrorResponse(`Not authorized to update this user's photo`, 403)
      );
    }
    
    // Check if file was uploaded
    if (!req.file) {
      return next(new ErrorResponse('Please upload a file', 400));
    }
    
    // Delete old photo if exists
    if (user.photo) {
      const oldPhotoPath = path.join(__dirname, '../..', user.photo);
      if (fs.existsSync(oldPhotoPath)) {
        fs.unlinkSync(oldPhotoPath);
      }
    }
    
    // Update user with new photo path
    user = await User.findByIdAndUpdate(
      req.params.id,
      { photo: `/uploads/usersphoto/${req.file.filename}` },
      { new: true }
    ).populate('departments')
     .populate('activeDepartment')
     .populate('createdBy', 'username');
    
    res.status(200).json({
      success: true,
      data: user
    });
  } catch (err) {
    next(err);
  }
};
