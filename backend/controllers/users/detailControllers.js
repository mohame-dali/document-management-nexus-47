
const User = require('../../models/User');
const ErrorResponse = require('../../utils/errorResponse');

// @desc    Get single user
// @route   GET /api/users/:id
// @access  Private/Admin
exports.getUser = async (req, res, next) => {
  try {
    if (!req.user || req.user.role !== 'Admin') {
      return next(
        new ErrorResponse('Not authorized to access this user', 403)
      );
    }

    const user = await User.findOne({ _id: req.params.id, isDeleted: { $ne: true } })
      .populate('departments')
      .populate('activeDepartment')
      .populate('createdBy', 'username');
    
    if (!user) {
      return next(
        new ErrorResponse(`User not found with id of ${req.params.id}`, 404)
      );
    }
    
    res.status(200).json({
      success: true,
      data: user
    });
  } catch (err) {
    next(err);
  }
};
