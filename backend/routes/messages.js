
const express = require('express');
const path = require('path');
const fs = require('fs');
const Message = require('../models/Message');
const { 
  getMessages, 
  getInboxMessages,
  getSentMessages,
  searchMessages,
  getConversation,
  getMessage, 
  sendMessage, 
  deleteMessage, 
  markAsRead,
  markAllAsRead,
  getUnreadCount
} = require('../controllers/messages');
const { protect } = require('../middleware/auth');
const { upload } = require('../middleware/upload');

const router = express.Router();

// Memory cache for uploads/attachments file list to prevent synchronous disk scan on every request
let fileCache = null;
let fileCacheTime = 0;
const CACHE_TTL = 60 * 1000; // 1 minute

function getFilesList(uploadDir) {
  const now = Date.now();
  if (!fileCache || (now - fileCacheTime) > CACHE_TTL) {
    if (fs.existsSync(uploadDir)) {
      fileCache = fs.readdirSync(uploadDir);
    } else {
      fileCache = [];
    }
    fileCacheTime = now;
  }
  return fileCache;
}

// Protect all routes with authentication
router.use(protect);

// Collection & utility routes (Must be declared BEFORE /:id parameter)
router.get('/', getMessages);
router.get('/search', searchMessages);
router.get('/conversation/:userId', getConversation);
router.get('/unread/count', getUnreadCount);
router.get('/inbox', getInboxMessages);
router.get('/sent', getSentMessages);
router.put('/read-all', markAllAsRead);

// Route to serve attachment files (secured with access control)
router.get('/attachments/:filename', async (req, res) => {
  try {
    const { filename } = req.params;
    const baseUploadDir = path.resolve(
      process.env.UPLOAD_PATH || process.env.UPLOAD_DIR || path.join(__dirname, '..', 'uploads')
    );
    const UPLOAD_DIR = path.resolve(baseUploadDir, 'attachments');

    // Sécurité : nettoyer le nom pour éviter path traversal
    const safeName = path.basename(String(filename || ''));
    if (!safeName || safeName === '.' || safeName === '..') {
      return res.status(400).json({
        success: false,
        error: 'اسم الملف غير صالح'
      });
    }

    // 1. Chercher le message correspondant dans la base de données
    const escapedName = safeName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const message = await Message.findOne({
      $or: [
        { 'attachments.filename': safeName },
        { 'attachments.originalName': safeName },
        { 'attachments.path': { $regex: escapedName, $options: 'i' } }
      ]
    });

    if (!message) {
      return res.status(404).json({
        success: false,
        error: 'الملف أو الرسالة غير موجودة'
      });
    }

    // 2. Vérifier que req.user._id est soit l'expéditeur (sender), soit dans les destinataires (recipients.user)
    const currentUserId = (req.user._id || req.user.id)?.toString();
    const isSender = message.sender && (message.sender._id || message.sender).toString() === currentUserId;
    const isRecipient = Array.isArray(message.recipients) && message.recipients.some(r => {
      const rId = r.user?._id || r.user || r;
      return rId && rId.toString() === currentUserId;
    });
    const isSuperUser = req.user.role === 'Admin' || req.user.role === 'Director';

    if (!isSender && !isRecipient && !isSuperUser) {
      return res.status(403).json({
        success: false,
        error: 'غير مصرح لك بالوصول إلى هذه القطعة المرفقة'
      });
    }

    // 3. Servir le fichier avec confinement strict
    let filePath = path.resolve(UPLOAD_DIR, safeName);
    if (!filePath.startsWith(UPLOAD_DIR + path.sep)) {
      return res.status(400).json({
        success: false,
        error: 'مسار الملف غير صالح'
      });
    }

    // Cas 1 : fichier trouvé directement (nom réel Multer)
    if (fs.existsSync(filePath)) {
      return res.sendFile(filePath);
    }

    // Cas 2 : fallback — chercher par suffixe (ancien message avec originalName)
    if (fs.existsSync(UPLOAD_DIR)) {
      const files = getFilesList(UPLOAD_DIR);
      const matching = files.find(f =>
        f === safeName ||                    // exact
        f.endsWith(`-${safeName}`) ||        // msg-xxx-logo.webp
        f.endsWith(`_${safeName}`) ||        // msg-xxx_logo.webp
        f.toLowerCase().includes(safeName.toLowerCase()) // contient le nom
      );

      if (matching) {
        const candidatePath = path.resolve(UPLOAD_DIR, matching);
        if (candidatePath.startsWith(UPLOAD_DIR + path.sep) && fs.existsSync(candidatePath)) {
          return res.sendFile(candidatePath);
        }
      }
    }

    return res.status(404).json({
      success: false,
      error: 'الملف غير موجود'
    });
  } catch (error) {
    console.error('Download error:', error);
    return res.status(500).json({
      success: false,
      error: 'خطأ في التحميل'
    });
  }
});

// Individual message operations
router.get('/:id', getMessage);
router.post('/', upload.array('attachments'), sendMessage);
router.delete('/:id', deleteMessage);
router.put('/:id/read', markAsRead);

module.exports = router;

