
const mongoose = require('mongoose');
const Message = require('../../models/Message');
const User = require('../../models/User');
const ErrorResponse = require('../../utils/errorResponse');
const { removeFileSafe, normalizeUploadedFilename } = require('../../utils/fileSecurity');

function cleanupUploadedFiles(files) {
  if (!Array.isArray(files)) return;
  files.forEach((file) => {
    if (file && file.path) {
      removeFileSafe(file.path);
    }
  });
}

// @desc    Send message (supports one-to-one and one-to-many, priority, attachments)
// @route   POST /api/messages
// @access  Private - All authenticated users
exports.sendMessage = async (req, res, next) => {
  try {
    const { recipientIds, subject, content, priority = 'normal' } = req.body;

    if (subject !== undefined && typeof subject !== 'string') {
      cleanupUploadedFiles(req.files);
      return next(new ErrorResponse('البيانات المدخلة غير صحيحة', 400));
    }
    if (content !== undefined && typeof content !== 'string') {
      cleanupUploadedFiles(req.files);
      return next(new ErrorResponse('البيانات المدخلة غير صحيحة', 400));
    }

    // Validation adaptée (chat + email)
    // - recipientIds : obligatoire
    // - content OU fichiers : au moins l'un des deux
    // - subject : optionnel (auto-généré si absent)
    const trimmedContent = typeof content === 'string' ? content.trim() : '';
    const hasContent = trimmedContent.length > 0;
    const hasFiles = Array.isArray(req.files) && req.files.length > 0;

    if (!recipientIds || (!hasContent && !hasFiles)) {
      cleanupUploadedFiles(req.files);
      return next(
        new ErrorResponse('يرجى تحديد المستلمين ونص الرسالة أو مرفق', 400)
      );
    }

    const trimmedSubject = typeof subject === 'string' ? subject.trim() : '';
    if (trimmedSubject.length > 200) {
      cleanupUploadedFiles(req.files);
      return next(new ErrorResponse('لا يمكن أن يتجاوز الموضوع 200 حرف', 400));
    }

    // Auto-générer subject si absent
    const finalSubject = trimmedSubject
      ? trimmedSubject
      : hasContent
        ? trimmedContent.substring(0, 60) + (trimmedContent.length > 60 ? '...' : '')
        : 'مرفق';

    // Normaliser content
    const finalContent = trimmedContent;

    // Parse and validate recipient IDs
    let rawIds = [];
    if (Array.isArray(recipientIds)) {
      rawIds = recipientIds;
    } else if (typeof recipientIds === 'string') {
      try {
        const parsed = JSON.parse(recipientIds);
        rawIds = Array.isArray(parsed) ? parsed : [recipientIds];
      } catch {
        rawIds = recipientIds.includes(',')
          ? recipientIds.split(',').map(id => id.trim())
          : [recipientIds];
      }
    }

    const ids = Array.from(
      new Set(
        rawIds
          .map(id => String(id || '').trim())
          .filter(id => Boolean(id) && mongoose.Types.ObjectId.isValid(id))
      )
    );

    if (ids.length === 0) {
      cleanupUploadedFiles(req.files);
      return next(
        new ErrorResponse('يجب تحديد مستلم واحد على الأقل', 400)
      );
    }

    // Fetch all active non-deleted recipients
    const recipients = await User.find({
      _id: { $in: ids },
      isActive: true,
      isDeleted: { $ne: true }
    }).populate('activeDepartment', 'name');

    if (!recipients || recipients.length === 0) {
      cleanupUploadedFiles(req.files);
      return next(
        new ErrorResponse('لم يتم العثور على مستلمين صالحين', 400)
      );
    }

    // Deduplicate recipientsData by user ID
    const seenRecipientIds = new Set();
    const recipientsData = [];
    recipients.forEach((recipient) => {
      const idStr = recipient._id.toString();
      if (!seenRecipientIds.has(idStr)) {
        seenRecipientIds.add(idStr);
        recipientsData.push({
          user: recipient._id,
          read: false
        });
      }
    });

    // Handle file attachments
    let attachments = [];
    if (hasFiles) {
      attachments = req.files.map(file => ({
        filename: file.filename,               // ✅ nom réel sur disque (msg-xxx.ext)
        originalName: normalizeUploadedFilename(file.originalname || file.originalName || ''), // ✅ nom lisible UTF-8
        path: file.path.replace(/\\/g, '/'),
        size: file.size,
        mimetype: file.mimetype
      }));
    }

    // Check if cross-department
    const senderDeptId = req.user.activeDepartment
      ? (req.user.activeDepartment._id || req.user.activeDepartment).toString()
      : null;
    const isCrossDepartment = recipients.some(r => {
      const rDeptId = r.activeDepartment
        ? (r.activeDepartment._id || r.activeDepartment).toString()
        : null;
      return rDeptId !== senderDeptId;
    });

    // Valid priority values
    const validPriority = ['normal', 'high', 'urgent'].includes(priority) ? priority : 'normal';

    // Create message
    const message = await Message.create({
      sender: req.user._id,
      recipients: recipientsData,
      subject: finalSubject,
      content: finalContent,
      priority: validPriority,
      attachments,
      messageType: recipientsData.length === 1 ? 'one-to-one' : 'one-to-many',
      crossDepartment: isCrossDepartment,
      deletedBy: [],
      permanentlyDeletedBy: []
    });

    // Populate message for response
    const populatedMessage = await Message.findById(message._id)
      .populate({
        path: 'sender',
        select: 'username photo role activeDepartment',
        populate: {
          path: 'activeDepartment',
          select: 'name'
        }
      })
      .populate({
        path: 'recipients.user',
        select: 'username photo role activeDepartment',
        populate: {
          path: 'activeDepartment',
          select: 'name'
        }
      });

    const messageObj = populatedMessage.toObject ? populatedMessage.toObject() : populatedMessage;
    messageObj.isRead = true;
    messageObj.isSender = true;
    messageObj.recipientCount = recipientsData.length;

    res.status(201).json({
      success: true,
      data: messageObj
    });
  } catch (err) {
    cleanupUploadedFiles(req.files);
    console.error('Error sending message:', err);
    next(err);
  }
};

// @desc    Soft delete message for current user only (hides via deletedBy; purge happens from Trash)
// @route   DELETE /api/messages/:id
// @access  Private
exports.deleteMessage = async (req, res, next) => {
  try {
    const userId = req.user._id;
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return next(new ErrorResponse('معرّف الرسالة غير صالح', 400));
    }

    const message = await Message.findById(req.params.id);

    if (!message) {
      return next(
        new ErrorResponse('الرسالة غير موجودة', 404)
      );
    }

    const senderId = message.sender ? (message.sender._id || message.sender).toString() : null;
    const isSender = senderId === userId.toString();
    const isRecipient = Array.isArray(message.recipients) && message.recipients.some(r => {
      const rId = r.user ? (r.user._id || r.user).toString() : (r ? r.toString() : null);
      return rId === userId.toString();
    });
    // TODO (DÉCISION PROPRIÉTAIRE): L'accès Admin/AdminTuningDesk aux messages privés d'autrui est désactivé par défaut.
    // Ne pas autoriser sans décision explicite du propriétaire.
    if (!isSender && !isRecipient) {
      return next(
        new ErrorResponse('غير مصرح لك بحذف هذه الرسالة', 403)
      );
    }

    // Soft delete strictly per-user via $addToSet on deletedBy.
    // Hard deletion (and physical attachment removal) occurs ONLY via Trash purge
    // once all active participants have permanently deleted the message.
    await Message.findByIdAndUpdate(
      req.params.id,
      { $addToSet: { deletedBy: userId } },
      { new: true }
    );

    res.status(200).json({
      success: true,
      message: 'تم نقل الرسالة إلى سلة المهملات',
      data: {}
    });
  } catch (err) {
    next(err);
  }
};

// @desc    Mark single message as read
// @route   PUT /api/messages/:id/read
// @access  Private
exports.markAsRead = async (req, res, next) => {
  try {
    const userId = req.user._id;
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return next(new ErrorResponse('معرّف الرسالة غير صالح', 400));
    }

    const message = await Message.findById(req.params.id);

    if (!message) {
      return next(
        new ErrorResponse('الرسالة غير موجودة', 404)
      );
    }

    const isHiddenForUser =
      (message.deletedBy && message.deletedBy.some(id => id.toString() === userId.toString())) ||
      (message.permanentlyDeletedBy && message.permanentlyDeletedBy.some(id => id.toString() === userId.toString()));
    if (isHiddenForUser) {
      return next(new ErrorResponse('الرسالة غير موجودة', 404));
    }

    const recipient = Array.isArray(message.recipients) && message.recipients.find(r => {
      const rId = r.user ? (r.user._id || r.user).toString() : null;
      return rId === userId.toString();
    });

    // TODO (DÉCISION PROPRIÉTAIRE): L'accès Admin/AdminTuningDesk aux messages privés d'autrui est désactivé par défaut.
    // Ne pas autoriser sans décision explicite du propriétaire.
    if (recipient) {
      if (!recipient.read) {
        recipient.read = true;
        recipient.readAt = new Date();
        await message.save();
      }
    } else {
      return next(
        new ErrorResponse('غير مصرح لك بتعديل حالة هذه الرسالة', 403)
      );
    }

    const populated = await Message.findById(req.params.id)
      .populate({
        path: 'sender',
        select: 'username photo role activeDepartment',
        populate: {
          path: 'activeDepartment',
          select: 'name'
        }
      })
      .populate({
        path: 'recipients.user',
        select: 'username photo role activeDepartment',
        populate: {
          path: 'activeDepartment',
          select: 'name'
        }
      });

    const messageObj = populated.toObject ? populated.toObject() : populated;
    messageObj.isRead = true;
    messageObj.isSender = Boolean(
      messageObj.sender &&
      (messageObj.sender._id ? messageObj.sender._id.toString() : messageObj.sender.toString()) === userId.toString()
    );

    res.status(200).json({
      success: true,
      data: messageObj
    });
  } catch (err) {
    console.error('Error marking message as read:', err);
    next(err);
  }
};

// @desc    Mark all unread messages as read for current user
// @route   PUT /api/messages/read-all
// @access  Private
exports.markAllAsRead = async (req, res, next) => {
  try {
    const userId = req.user._id;
    
    const result = await Message.updateMany(
      {
        'recipients': {
          $elemMatch: {
            'user': userId,
            'read': false
          }
        },
        deletedBy: { $ne: userId },
        permanentlyDeletedBy: { $ne: userId }
      },
      {
        $set: {
          'recipients.$[elem].read': true,
          'recipients.$[elem].readAt': new Date()
        }
      },
      {
        arrayFilters: [{ 'elem.user': userId, 'elem.read': false }]
      }
    );
    
    res.status(200).json({
      success: true,
      updated: result.modifiedCount || 0
    });
  } catch (err) {
    console.error('Error marking all as read:', err);
    next(err);
  }
};

