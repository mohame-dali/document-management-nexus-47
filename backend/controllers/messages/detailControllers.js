
const mongoose = require('mongoose');
const Message = require('../../models/Message');
const ErrorResponse = require('../../utils/errorResponse');
const { normalizeUploadedFilename } = require('../../utils/fileSecurity');

// @desc    Get single message
// @route   GET /api/messages/:id
// @access  Private
exports.getMessage = async (req, res, next) => {
  try {
    const userId = req.user._id;
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return next(new ErrorResponse('معرّف الرسالة غير صالح', 400));
    }

    const message = await Message.findById(req.params.id)
      .populate('sender', 'username photo role activeDepartment')
      .populate('recipients.user', 'username photo role activeDepartment');

    if (!message) {
      return next(
        new ErrorResponse('الرسالة غير موجودة', 404)
      );
    }

    // Check if user has deleted or permanently purged this message for themselves
    const isHiddenForUser =
      (message.deletedBy && message.deletedBy.some(id => id.toString() === userId.toString())) ||
      (message.permanentlyDeletedBy && message.permanentlyDeletedBy.some(id => id.toString() === userId.toString()));
    if (isHiddenForUser) {
      return next(
        new ErrorResponse('الرسالة غير موجودة', 404)
      );
    }

    // Check if user has access to this message
    const senderId = message.sender ? (message.sender._id || message.sender).toString() : null;
    const isSender = senderId === userId.toString();
    const isRecipient = Boolean(
      message.recipients &&
      message.recipients.some(r => {
        const rId = r.user ? (r.user._id || r.user).toString() : null;
        return rId === userId.toString();
      })
    );

    const hasAdminAccess = ['Admin', 'AdminTuningDesk', 'Director'].includes(req.user.role);
    const hasAccess = isSender || isRecipient || hasAdminAccess;

    if (!hasAccess) {
      return next(
        new ErrorResponse('غير مصرح لك بالوصول إلى هذه الرسالة', 403)
      );
    }

    // Mark as read if user is a recipient and unread
    if (isRecipient) {
      let messageUpdated = false;
      message.recipients.forEach(recipient => {
        const rId = recipient.user ? (recipient.user._id || recipient.user).toString() : null;
        if (rId === userId.toString() && !recipient.read) {
          recipient.read = true;
          recipient.readAt = new Date();
          messageUpdated = true;
        }
      });

      if (messageUpdated) {
        await message.save();
      }
    }

    const messageObj = message.toObject ? message.toObject() : { ...message };
    const recipient = messageObj.recipients?.find(
      r => r.user && (r.user._id ? r.user._id.toString() : r.user.toString()) === userId.toString()
    );
    messageObj.isRead = recipient ? recipient.read : true;
    messageObj.isSender = isSender;

    if (Array.isArray(messageObj.attachments)) {
      messageObj.attachments = messageObj.attachments.map(att => ({
        ...att,
        originalName: att?.originalName ? normalizeUploadedFilename(att.originalName) : att?.originalName,
      }));
    }

    res.status(200).json({
      success: true,
      data: messageObj
    });
  } catch (err) {
    console.error('Error in getMessage:', err);
    next(err);
  }
};

