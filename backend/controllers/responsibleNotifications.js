
const mongoose = require('mongoose');
const ResponsibleNotification = require('../models/ResponsibleNotification');
const IncomingDocument = require('../models/IncomingDocument');
const User = require('../models/User');
const ErrorResponse = require('../utils/errorResponse');
const { canUserAccessIncomingDocument } = require('../utils/incomingVisibilityHelper');

// @desc    Get unread responsible notifications for current user
// @route   GET /api/responsible-notifications/unread
// @access  Private
exports.getUnreadNotifications = async (req, res, next) => {
  try {
    const currentTime = new Date();
    
    const notifications = await ResponsibleNotification.find({
      assignedUserId: req.user.id,
      isRead: false,
      $or: [
        { isDismissed: false },
        { 
          isDismissed: true,
          dismissedUntil: { $lte: currentTime }
        }
      ]
    })
    .populate('documentId', 'subject serialNumber year')
    .populate('assignedBy', 'username')
    .sort({ createdAt: -1 });

    res.status(200).json({
      success: true,
      data: notifications
    });
  } catch (err) {
    next(err);
  }
};

// @desc    Mark notification as read
// @route   PUT /api/responsible-notifications/:id/read
// @access  Private
exports.markAsRead = async (req, res, next) => {
  try {
    const notification = await ResponsibleNotification.findOneAndUpdate(
      { 
        _id: req.params.id,
        assignedUserId: req.user.id
      },
      { 
        isRead: true,
        readAt: new Date()
      },
      { new: true }
    );

    if (!notification) {
      return next(
        new ErrorResponse('Notification not found', 404)
      );
    }

    res.status(200).json({
      success: true,
      data: notification
    });
  } catch (err) {
    next(err);
  }
};

// @desc    Temporarily dismiss notification
// @route   PUT /api/responsible-notifications/:id/dismiss
// @access  Private
exports.dismissNotification = async (req, res, next) => {
  try {
    const rawMinutes = Number(req.body?.dismissMinutes);
    const safeMinutes = Number.isFinite(rawMinutes)
      ? Math.min(Math.max(1, Math.round(rawMinutes)), 1440 * 30)
      : 60;
    
    const dismissedUntil = new Date();
    dismissedUntil.setMinutes(dismissedUntil.getMinutes() + safeMinutes);

    const notification = await ResponsibleNotification.findOneAndUpdate(
      { 
        _id: req.params.id,
        assignedUserId: req.user.id
      },
      { 
        isDismissed: true,
        dismissedUntil: dismissedUntil
      },
      { new: true }
    );

    if (!notification) {
      return next(
        new ErrorResponse('Notification not found', 404)
      );
    }

    res.status(200).json({
      success: true,
      data: notification
    });
  } catch (err) {
    next(err);
  }
};

// @desc    Create responsible notification (internal/authorized assignment only)
// @route   POST /api/responsible-notifications
// @access  Private (Admin, Director, AdminDepartment, AdminTuningDesk)
exports.createNotification = async (req, res, next) => {
  try {
    if (!['Admin', 'Director', 'Directeur', 'AdminDepartment', 'AdminTuningDesk'].includes(req.user?.role)) {
      return next(new ErrorResponse('Not authorized to assign responsible notifications', 403));
    }

    const { documentId, assignedUserId } = req.body || {};
    if (!mongoose.Types.ObjectId.isValid(documentId) || !mongoose.Types.ObjectId.isValid(assignedUserId)) {
      return next(new ErrorResponse('Invalid documentId or assignedUserId', 400));
    }

    const doc = await IncomingDocument.findOne({ _id: documentId, isDeleted: { $ne: true } }).lean();
    if (!doc) {
      return next(new ErrorResponse('Document not found', 404));
    }

    const access = await canUserAccessIncomingDocument(req.user, doc, { useAllUserDepts: true });
    if (!access.allowed) {
      return next(new ErrorResponse('Not authorized to access this document', 403));
    }

    const targetUser = await User.findOne({ _id: assignedUserId, isActive: true, isDeleted: { $ne: true } })
      .select('_id')
      .lean();
    if (!targetUser) {
      return next(new ErrorResponse('Assigned user not found or inactive', 404));
    }

    const assignedBy = req.user._id || req.user.id;

    // Check if notification already exists for this document and user
    const existingNotification = await ResponsibleNotification.findOne({
      documentId,
      assignedUserId,
      isRead: false
    });

    if (existingNotification) {
      return res.status(200).json({
        success: true,
        data: existingNotification,
        message: 'Notification already exists'
      });
    }

    const notification = await ResponsibleNotification.create({
      documentId,
      assignedUserId,
      assignedBy
    });

    const populatedNotification = await ResponsibleNotification.findById(notification._id)
      .populate('documentId', 'subject serialNumber year')
      .populate('assignedBy', 'username');

    res.status(201).json({
      success: true,
      data: populatedNotification
    });
  } catch (err) {
    next(err);
  }
};
