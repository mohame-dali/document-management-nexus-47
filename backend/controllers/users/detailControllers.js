
const User = require('../../models/User');
const ErrorResponse = require('../../utils/errorResponse');
const { isRHAdminDepartment } = require('../../utils/rhAuthHelper');

// @desc    Get single user
// @route   GET /api/users/:id
// @access  Private/Admin/AdminDepartment
exports.getUser = async (req, res, next) => {
  try {
    const user = await User.findOne({ _id: req.params.id, isDeleted: { $ne: true } })
      .populate('departments')
      .populate('activeDepartment')
      .populate('createdBy', 'username');
    
    if (!user) {
      return next(
        new ErrorResponse(`User not found with id of ${req.params.id}`, 404)
      );
    }
    
    // Check if AdminDepartment has access to this user
    if (req.user.role === 'AdminDepartment') {
      const isRHManager = await isRHAdminDepartment(req.user);
      if (isRHManager) {
        if (user.role === 'Admin') {
          return next(
            new ErrorResponse(`Not authorized to access Admin account`, 403)
          );
        }
      } else {
        const activeDeptId = (req.user.activeDepartment?._id || req.user.activeDepartment)?.toString();
        if (!activeDeptId) {
          return next(new ErrorResponse('No active department selected', 403));
        }

        // Get the ids of the user's departments
        const userDeptIds = (user.departments || []).map(dept => (dept._id || dept).toString());

        // Check if the AdminDepartment's active department is in the user's departments
        const hasAccess = userDeptIds.includes(activeDeptId);

        if (!hasAccess) {
          return next(
            new ErrorResponse(`Not authorized to access this user`, 403)
          );
        }
      }
    }
    
    res.status(200).json({
      success: true,
      data: user
    });
  } catch (err) {
    next(err);
  }
};
