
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
const {
  normalizeUploadedFilename,
  getFilenameQueryVariants,
} = require('../utils/fileSecurity');

const router = express.Router();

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

const MIME_BY_EXT = {
  '.pdf': 'application/pdf',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.bmp': 'image/bmp',
  '.doc': 'application/msword',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xls': 'application/vnd.ms-excel',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.ppt': 'application/vnd.ms-powerpoint',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  '.txt': 'text/plain; charset=utf-8',
  '.csv': 'text/csv; charset=utf-8',
};

function isUserAuthorizedForMessage(message, user) {
  const currentUserId = (user._id || user.id)?.toString();
  const isSender = message.sender && (message.sender._id || message.sender).toString() === currentUserId;
  const isRecipient = Array.isArray(message.recipients) && message.recipients.some(r => {
    const rId = r.user?._id || r.user || r;
    return rId && rId.toString() === currentUserId;
  });
  const isSuperUser = user.role === 'Admin' || user.role === 'Director' || user.role === 'Directeur';
  return isSender || isRecipient || isSuperUser;
}

function findMatchingAttachmentSubdoc(message, safeName) {
  if (!Array.isArray(message?.attachments)) return null;
  const variants = getFilenameQueryVariants(safeName);
  const lowerVariants = new Set(variants.map((v) => v.toLowerCase()));
  return (
    message.attachments.find((att) => variants.includes(att?.filename)) ||
    message.attachments.find((att) => variants.includes(path.basename(String(att?.path || '')))) ||
    message.attachments.find((att) => variants.includes(att?.originalName)) ||
    message.attachments.find((att) =>
      att?.originalName ? variants.includes(normalizeUploadedFilename(att.originalName)) : false
    ) ||
    message.attachments.find((att) => lowerVariants.has(String(att?.filename || '').toLowerCase())) ||
    null
  );
}

// Route to serve attachment files (secured with access control)
router.get('/attachments/:filename', async (req, res) => {
  try {
    const { filename } = req.params;
    const baseUploadDir = path.resolve(
      process.env.UPLOAD_PATH || process.env.UPLOAD_DIR || path.join(__dirname, '..', 'uploads')
    );
    const UPLOAD_DIR = path.resolve(baseUploadDir, 'attachments');
    const LEGACY_UPLOAD_DIR = path.resolve(__dirname, '..', 'uploads', 'attachments');

    // Sécurité : nettoyer le nom pour éviter path traversal
    const safeName = path.basename(String(filename || ''));
    if (!safeName || safeName === '.' || safeName === '..') {
      return res.status(400).json({
        success: false,
        error: 'اسم الملف غير صالح'
      });
    }

    // 1. Chercher en priorité un message correspondant auquel l'utilisateur est autorisé
    const nameVariants = getFilenameQueryVariants(safeName);
    const pathRegexes = nameVariants.map((variant) => {
      const escaped = variant.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      return { 'attachments.path': { $regex: `(?:^|[/\\\\])${escaped}$`, $options: 'i' } };
    });
    const nameMatchQuery = {
      $or: [
        { 'attachments.filename': { $in: nameVariants } },
        { 'attachments.originalName': { $in: nameVariants } },
        ...pathRegexes
      ]
    };

    const currentUserId = req.user._id || req.user.id;
    const isSuperUser = req.user.role === 'Admin' || req.user.role === 'Director' || req.user.role === 'Directeur';

    let authorizedMessage = await Message.findOne(
      isSuperUser
        ? nameMatchQuery
        : {
            $and: [
              nameMatchQuery,
              {
                $or: [
                  { sender: currentUserId },
                  { 'recipients.user': currentUserId }
                ]
              }
            ]
          }
    ).select('sender recipients attachments');

    if (!authorizedMessage) {
      const anyMatching = await Message.findOne(nameMatchQuery).select('sender recipients attachments');
      if (!anyMatching) {
        return res.status(404).json({
          success: false,
          notFound: true,
          error: 'الملف أو الرسالة غير موجودة'
        });
      }
      if (!isUserAuthorizedForMessage(anyMatching, req.user)) {
        return res.status(403).json({
          success: false,
          error: 'غير مصرح لك بالوصول إلى هذه القطعة المرفقة'
        });
      }
      authorizedMessage = anyMatching;
    }

    const matchedAttachment = findMatchingAttachmentSubdoc(authorizedMessage, safeName);
    const allowedRoots = Array.from(
      new Set([
        UPLOAD_DIR,
        LEGACY_UPLOAD_DIR,
        path.resolve(process.cwd(), 'uploads', 'attachments'),
        path.resolve(process.cwd(), 'backend', 'uploads', 'attachments'),
      ])
    );
    const isConfinedToAllowedRoot = (candidate) => {
      const resolved = path.resolve(candidate);
      return allowedRoots.some((root) => resolved.startsWith(root + path.sep));
    };

    const candidateNames = Array.from(
      new Set(
        [
          matchedAttachment?.filename ? path.basename(String(matchedAttachment.filename)) : null,
          matchedAttachment?.path ? path.basename(String(matchedAttachment.path)) : null,
          ...nameVariants,
        ].filter(Boolean)
      )
    );

    let resolvedFilePath = null;

    // Cas 0 : chemin exact stocké en base, strictement confiné dans les dossiers autorisés
    if (matchedAttachment?.path) {
      const dbPathCandidates = path.isAbsolute(matchedAttachment.path)
        ? [path.resolve(matchedAttachment.path)]
        : [
            path.resolve(baseUploadDir, matchedAttachment.path),
            path.resolve(path.dirname(baseUploadDir), matchedAttachment.path),
            path.resolve(__dirname, '..', matchedAttachment.path),
            path.resolve(process.cwd(), matchedAttachment.path),
          ];
      for (const dbPathCandidate of dbPathCandidates) {
        if (isConfinedToAllowedRoot(dbPathCandidate) && fs.existsSync(dbPathCandidate) && fs.statSync(dbPathCandidate).isFile()) {
          resolvedFilePath = dbPathCandidate;
          break;
        }
      }
    }

    // Cas 1 : recherche directe dans UPLOAD_DIR puis LEGACY_UPLOAD_DIR
    if (!resolvedFilePath) {
      for (const root of allowedRoots) {
        for (const nameCandidate of candidateNames) {
          const directPath = path.resolve(root, nameCandidate);
          if (directPath.startsWith(root + path.sep) && fs.existsSync(directPath) && fs.statSync(directPath).isFile()) {
            resolvedFilePath = directPath;
            break;
          }
        }
        if (resolvedFilePath) break;
      }
    }

    // Cas 2 : fallback sans cache périmé — recherche par suffixe (anciens messages)
    if (!resolvedFilePath) {
      for (const root of allowedRoots) {
        if (!fs.existsSync(root)) continue;
        const files = fs.readdirSync(root);
        const matching = files.find((f) =>
          candidateNames.some(
            (nameCandidate) =>
              f === nameCandidate ||
              f.endsWith(`-${nameCandidate}`) ||
              f.endsWith(`_${nameCandidate}`)
          )
        );
        if (matching) {
          const candidatePath = path.resolve(root, matching);
          if (candidatePath.startsWith(root + path.sep) && fs.existsSync(candidatePath) && fs.statSync(candidatePath).isFile()) {
            resolvedFilePath = candidatePath;
            break;
          }
        }
      }
    }

    if (!resolvedFilePath) {
      return res.status(404).json({
        success: false,
        notFound: true,
        error: 'الملف غير موجود'
      });
    }

    const normalizedOriginalName = matchedAttachment?.originalName
      ? normalizeUploadedFilename(matchedAttachment.originalName)
      : '';
    const ext = path.extname(normalizedOriginalName || resolvedFilePath).toLowerCase();
    const resolvedMime =
      (matchedAttachment?.mimetype && matchedAttachment.mimetype !== 'application/octet-stream'
        ? matchedAttachment.mimetype
        : null) ||
      MIME_BY_EXT[ext] ||
      'application/octet-stream';

    const displayName = normalizeUploadedFilename(
      path.basename(
        String(normalizedOriginalName || matchedAttachment?.filename || path.basename(resolvedFilePath))
      )
    );
    const asciiFallbackName = displayName.replace(/[^\x20-\x7E]/g, '_').replace(/["\\]/g, '_') || `attachment${ext}`;

    res.setHeader('Content-Type', resolvedMime);
    res.setHeader(
      'Content-Disposition',
      `inline; filename="${asciiFallbackName}"; filename*=UTF-8''${encodeURIComponent(displayName)}`
    );
    res.setHeader('Cache-Control', 'private, max-age=3600');

    return res.sendFile(resolvedFilePath);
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

