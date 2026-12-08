const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const IncomingDocument = require('../models/IncomingDocument');
const OutgoingDocument = require('../models/OutgoingDocument');
const Personnel = require('../models/Personnel');
const AuditLog = require('../models/AuditLog');
const SemanticIndex = require('../models/SemanticIndex');
const AttendanceDeclaration = require('../models/AttendanceDeclaration');
const Department = require('../models/Department');
const User = require('../models/User');
const { getWorkerRuntimeStatus } = require('../services/ollamaService');
const { isExecutiveDashboardUser } = require('../middleware/auth');
const { resolveCourrierRoot } = require('../utils/documentHelper');

const CRITICAL_AUDIT_ACTIONS = [
  'user_create',
  'user_update',
  'user_delete',
  'PERMANENT_DELETE',
  'EMPTY_TRASH',
  'document_delete',
  'personnel_create',
  'personnel_delete',
  'personnel_restore',
  'personnel_link_user',
  'presence_settings_balance_change',
];

const PRIORITY_RANK = {
  overdue: 0,
  urgent: 1,
  unassigned: 2,
};

async function buildExecutiveBottleneckData({ startOfToday, tomorrowEnd }) {
  const pendingAnswerOr = [{ answer: null }, { answer: { $exists: false } }];

  if (mongoose.connection.readyState === 1) {
    try {
      const deletedAnswerIds = await OutgoingDocument.distinct('_id', { isDeleted: true });
      if (Array.isArray(deletedAnswerIds) && deletedAnswerIds.length > 0) {
        pendingAnswerOr.push({ answer: { $in: deletedAnswerIds } });
      }
    } catch {
      // Fallback safely to null/missing answers if distinct fails
    }
  }

  const urgentCriteria = {
    activity: { $nin: [null, ''] },
    dateActivity: { $ne: null, $lte: tomorrowEnd },
  };
  const unassignedCriteria = {
    $or: [{ responsibleUser: null }, { responsibleUser: { $exists: false } }],
  };

  const [
    urgentOrOverdueCount,
    unassignedResponsibleCount,
    pendingHrRequestsCount,
    rawFollowUpDocs,
  ] = await Promise.all([
    IncomingDocument.countDocuments({
      isDeleted: { $ne: true },
      $or: pendingAnswerOr,
      ...urgentCriteria,
    }),
    IncomingDocument.countDocuments({
      isDeleted: { $ne: true },
      $and: [{ $or: pendingAnswerOr }, unassignedCriteria],
    }),
    AttendanceDeclaration.countDocuments({ validationStatus: 'en_attente' }),
    IncomingDocument.find({
      isDeleted: { $ne: true },
      $and: [
        { $or: pendingAnswerOr },
        { $or: [urgentCriteria, unassignedCriteria] },
      ],
    })
      .select('serialNumber year subject arrivalDate activity dateActivity correspondenceNumber assignedTo responsibleUser')
      .populate('assignedTo.id', 'name code')
      .sort({ dateActivity: 1, arrivalDate: -1, createdAt: -1 })
      .limit(40)
      .lean(),
  ]);

  const mappedDocs = (Array.isArray(rawFollowUpDocs) ? rawFollowUpDocs : []).map((doc) => {
    const hasActivityDeadline = Boolean(doc.activity && String(doc.activity).trim() !== '' && doc.dateActivity);
    const deadlineDate = hasActivityDeadline ? new Date(doc.dateActivity) : null;
    const isValidDeadline = Boolean(deadlineDate && !Number.isNaN(deadlineDate.getTime()));
    const isOverdue = Boolean(isValidDeadline && deadlineDate < startOfToday);
    const isUrgent = Boolean(isValidDeadline && deadlineDate >= startOfToday && deadlineDate <= tomorrowEnd);
    const isUnassigned = !doc.responsibleUser;

    let urgencyStatus = 'unassigned';
    if (isOverdue) {
      urgencyStatus = 'overdue';
    } else if (isUrgent) {
      urgencyStatus = 'urgent';
    }

    const departments = Array.isArray(doc.assignedTo)
      ? doc.assignedTo
          .map((dept) => (dept?.id && typeof dept.id === 'object' ? dept.id.name : dept?.name) || '')
          .filter(Boolean)
      : [];

    return {
      _id: String(doc._id),
      serialNumber: doc.serialNumber,
      year: doc.year,
      subject: doc.subject || '',
      correspondenceNumber: doc.correspondenceNumber || '',
      arrivalDate: doc.arrivalDate || null,
      activity: doc.activity || '',
      dateActivity: doc.dateActivity || null,
      departments,
      hasResponsible: !isUnassigned,
      isUrgentOrOverdue: isOverdue || isUrgent,
      urgencyStatus,
    };
  });

  mappedDocs.sort((a, b) => {
    const rankDiff = (PRIORITY_RANK[a.urgencyStatus] ?? 9) - (PRIORITY_RANK[b.urgencyStatus] ?? 9);
    if (rankDiff !== 0) return rankDiff;
    if (a.dateActivity && b.dateActivity) {
      const deadlineDiff = new Date(a.dateActivity).getTime() - new Date(b.dateActivity).getTime();
      if (deadlineDiff !== 0) return deadlineDiff;
    }
    const arrivalA = a.arrivalDate ? new Date(a.arrivalDate).getTime() : 0;
    const arrivalB = b.arrivalDate ? new Date(b.arrivalDate).getTime() : 0;
    return arrivalB - arrivalA;
  });

  return {
    urgentOrOverdueCount,
    unassignedResponsibleCount,
    pendingHrRequestsCount,
    followUpDocuments: mappedDocs.slice(0, 20),
  };
}

/**
 * @desc    Obtenir les statistiques réelles et précises du dashboard (KPIs)
 * @route   GET /api/dashboard/stats?year=2024
 * @access  Private (Admin & Director only)
 */
exports.getDashboardStats = async (req, res, next) => {
  try {
    if (!isExecutiveDashboardUser(req.user)) {
      return res.status(403).json({
        success: false,
        message: 'Dashboard access is restricted to Admin and Director roles',
      });
    }

    const currentYear = req.query.year
      ? parseInt(req.query.year, 10)
      : new Date().getFullYear();

    const incomingFilter = {
      isDeleted: false,
      year: currentYear,
    };

    const outgoingFilter = {
      isDeleted: false,
      year: currentYear,
    };

    const pendingFilter = {
      ...incomingFilter,
      answer: null,
    };

    const [incomingTotal, outgoingTotal, pending] = await Promise.all([
      IncomingDocument.countDocuments(incomingFilter),
      OutgoingDocument.countDocuments(outgoingFilter),
      IncomingDocument.countDocuments(pendingFilter),
    ]);

    res.status(200).json({
      success: true,
      data: {
        year: currentYear,
        incomingTotal,
        outgoingTotal,
        pending,
        totalDocuments: incomingTotal + outgoingTotal,
      },
    });
  } catch (err) {
    next(err);
  }
};

/**
 * @desc    Obtenir le résumé exécutif de suivi opérationnel (Admin et Directeur uniquement)
 * @route   GET /api/dashboard/summary?year=2026
 * @access  Private (Admin & Director only)
 */
exports.getDashboardSummary = async (req, res, next) => {
  try {
    if (!isExecutiveDashboardUser(req.user)) {
      return res.status(403).json({
        success: false,
        message: 'Dashboard access is restricted to Admin and Director roles',
      });
    }

    const role = req.user?.role || 'Director';
    const normalizedRole = String(role).trim().toLowerCase();
    const isAdminRole = normalizedRole === 'admin';
    const currentYear = req.query.year
      ? parseInt(req.query.year, 10) || new Date().getFullYear()
      : new Date().getFullYear();

    const now = new Date();
    const startOfToday = new Date(now);
    startOfToday.setHours(0, 0, 0, 0);
    const tomorrowEnd = new Date(startOfToday.getTime() + 2 * 24 * 60 * 60 * 1000 - 1);

    const summary = {
      role,
      isRHAdmin: false,
      year: currentYear,
      timestamp: now.toISOString(),
    };

    const executivePromise = buildExecutiveBottleneckData({ startOfToday, tomorrowEnd });

    if (isAdminRole) {
      const failedIndexFilter = {
        isDeleted: { $ne: true },
        isIndexed: false,
        $or: [
          { indexError: { $ne: null } },
          { indexAttempts: { $gt: 0 } },
        ],
      };

      const [
        executiveData,
        indexedIncoming,
        indexedOutgoing,
        failedIncoming,
        failedOutgoing,
        totalVectors,
        pendingPersonnelCount,
        criticalLogs,
      ] = await Promise.all([
        executivePromise,
        IncomingDocument.countDocuments({ isDeleted: { $ne: true }, isIndexed: true }),
        OutgoingDocument.countDocuments({ isDeleted: { $ne: true }, isIndexed: true }),
        IncomingDocument.countDocuments(failedIndexFilter),
        OutgoingDocument.countDocuments(failedIndexFilter),
        SemanticIndex.countDocuments({}),
        Personnel.countDocuments({
          isDeleted: { $ne: true },
          statut: 'en_attente',
          userId: null,
        }),
        AuditLog.find({ action: { $in: CRITICAL_AUDIT_ACTIONS } })
          .sort({ createdAt: -1 })
          .limit(5)
          .populate('userId', 'username role')
          .lean(),
      ]);

      summary.executive = executiveData;
      summary.admin = {
        system: {
          mongodb: mongoose.connection.readyState === 1 ? 'connected' : 'disconnected',
          aiWorker: getWorkerRuntimeStatus(),
          semanticIndex: {
            indexedDocs: indexedIncoming + indexedOutgoing,
            failedDocs: failedIncoming + failedOutgoing,
            totalVectors,
          },
        },
        pendingPersonnelCount,
        recentCriticalAudit: (criticalLogs || []).map((log) => ({
          _id: String(log._id),
          action: log.action,
          entityType: log.entityType,
          entityId: log.entityId || '',
          username: log.userId?.username || log.userDetails?.username || 'System',
          role: log.userId?.role || log.userDetails?.role || '',
          createdAt: log.createdAt,
        })),
      };
    } else {
      const unansweredFilter = {
        isDeleted: { $ne: true },
        $or: [{ answer: null }, { answer: { $exists: false } }],
      };

      const [
        executiveData,
        incomingTotal,
        outgoingTotal,
        unansweredIncoming,
        unansweredUrgentIncoming,
        activeDepartments,
      ] = await Promise.all([
        executivePromise,
        IncomingDocument.countDocuments({ isDeleted: { $ne: true }, year: currentYear }),
        OutgoingDocument.countDocuments({ isDeleted: { $ne: true }, year: currentYear }),
        IncomingDocument.countDocuments(unansweredFilter),
        IncomingDocument.countDocuments({
          ...unansweredFilter,
          activity: { $nin: [null, ''] },
          dateActivity: { $ne: null, $lte: tomorrowEnd },
        }),
        Department.countDocuments({ isActive: true }),
      ]);

      summary.executive = executiveData;
      summary.director = {
        incomingTotal,
        outgoingTotal,
        unansweredIncoming,
        unansweredUrgentIncoming,
        activeDepartments,
      };
    }

    res.status(200).json({
      success: true,
      data: summary,
    });
  } catch (err) {
    next(err);
  }
};

const READY_STATE_LABELS = {
  0: 'disconnected',
  1: 'connected',
  2: 'connecting',
  3: 'disconnecting',
};

const ADMIN_COLLECTIONS = [
  { name: 'incomingdocuments', model: IncomingDocument, select: '-__v' },
  { name: 'outgoingdocuments', model: OutgoingDocument, select: '-__v' },
  { name: 'personnels', model: Personnel, select: '-__v' },
  { name: 'users', model: User, select: '-password -__v' },
  { name: 'departments', model: Department, select: '-__v' },
  { name: 'auditlogs', model: AuditLog, select: '-__v' },
  { name: 'semanticindexes', model: SemanticIndex, select: '-embedding -__v' },
];

const ADMIN_COLLECTION_MAP = ADMIN_COLLECTIONS.reduce((acc, item) => {
  acc[item.name] = item;
  return acc;
}, Object.create(null));

function toGb(bytes) {
  return Number((Number(bytes || 0) / (1024 ** 3)).toFixed(2));
}

async function resolveStatfsDirectory(targetDir) {
  try {
    await fs.promises.mkdir(targetDir, { recursive: true });
    return targetDir;
  } catch {
    let cursor = path.resolve(targetDir);
    while (cursor && cursor !== path.dirname(cursor)) {
      if (fs.existsSync(cursor)) return cursor;
      cursor = path.dirname(cursor);
    }
    return process.cwd();
  }
}

async function inspectDiskSpace(id, dirPath) {
  const resolvedPath = path.resolve(dirPath);
  try {
    const inspectTarget = await resolveStatfsDirectory(resolvedPath);
    if (typeof fs.promises.statfs !== 'function') {
      return {
        id,
        path: resolvedPath,
        available: false,
        totalBytes: 0,
        usedBytes: 0,
        freeBytes: 0,
        totalGb: 0,
        usedGb: 0,
        freeGb: 0,
        usedPercent: 0,
        freePercent: 0,
        lowSpaceAlert: false,
        error: 'fs.promises.statfs non disponible dans cet environnement Node.js',
      };
    }

    const st = await fs.promises.statfs(inspectTarget);
    const bsize = Number(st.bsize || 0);
    const blocks = Number(st.blocks || 0);
    const bfree = Number(st.bfree || 0);
    const bavail = Number(st.bavail !== undefined ? st.bavail : bfree);

    const totalBytes = blocks * bsize;
    const freeBytes = bavail * bsize;
    const usedBytes = Math.max(0, totalBytes - bfree * bsize);

    const freePercent = totalBytes > 0 ? Number(((freeBytes / totalBytes) * 100).toFixed(1)) : 0;
    const usedPercent = totalBytes > 0 ? Number(Math.min(100, Math.max(0, 100 - freePercent)).toFixed(1)) : 0;

    return {
      id,
      path: resolvedPath,
      available: true,
      totalBytes,
      usedBytes,
      freeBytes,
      totalGb: toGb(totalBytes),
      usedGb: toGb(usedBytes),
      freeGb: toGb(freeBytes),
      usedPercent,
      freePercent,
      lowSpaceAlert: totalBytes > 0 && freePercent < 15,
    };
  } catch (err) {
    return {
      id,
      path: resolvedPath,
      available: false,
      totalBytes: 0,
      usedBytes: 0,
      freeBytes: 0,
      totalGb: 0,
      usedGb: 0,
      freeGb: 0,
      usedPercent: 0,
      freePercent: 0,
      lowSpaceAlert: false,
      error: err?.message || 'Impossible de lire les statistiques disque',
    };
  }
}

/**
 * @desc    Santé détaillée MongoDB, collections et stockage disque (Admin uniquement)
 * @route   GET /api/admin/system-health
 * @access  Private/Admin
 */
exports.getAdminSystemHealth = async (req, res, next) => {
  try {
    if (req.user?.role !== 'Admin') {
      return res.status(403).json({
        success: false,
        message: 'Accès réservé aux administrateurs',
      });
    }

    const readyState = Number(mongoose.connection?.readyState ?? 0);
    const readyStateLabel = READY_STATE_LABELS[readyState] || 'unknown';
    const isConnected = readyState === 1 && Boolean(mongoose.connection?.db);
    const dbName =
      mongoose.connection?.name ||
      mongoose.connection?.db?.databaseName ||
      'document-management';

    let serverVersion = null;
    let dbStats = {
      dataSizeBytes: 0,
      storageSizeBytes: 0,
      indexSizeBytes: 0,
      totalSizeBytes: 0,
      objects: 0,
      collectionsCount: 0,
    };

    if (isConnected) {
      const db = mongoose.connection.db;

      try {
        const buildInfo = await db.admin().command({ buildInfo: 1 });
        serverVersion = buildInfo?.version || null;
      } catch {
        try {
          const info = await db.admin().serverInfo();
          serverVersion = info?.version || null;
        } catch {
          serverVersion = null;
        }
      }

      try {
        const rawStats = await db.stats();
        const dataSizeBytes = Number(rawStats?.dataSize || 0);
        const indexSizeBytes = Number(rawStats?.indexSize || 0);
        const storageSizeBytes = Number(rawStats?.storageSize || 0);
        const totalSizeBytes =
          rawStats?.totalSize !== undefined
            ? Number(rawStats.totalSize || 0)
            : dataSizeBytes + indexSizeBytes;

        dbStats = {
          dataSizeBytes,
          storageSizeBytes,
          indexSizeBytes,
          totalSizeBytes,
          objects: Number(rawStats?.objects || 0),
          collectionsCount: Number(rawStats?.collections || 0),
        };
      } catch {
        // Keep zero defaults if db.stats() fails
      }
    }

    const collections = await Promise.all(
      ADMIN_COLLECTIONS.map(async (item) => {
        if (!isConnected) {
          return { name: item.name, count: 0 };
        }
        try {
          const count = await item.model.countDocuments({});
          return { name: item.name, count: Number(count || 0) };
        } catch {
          return { name: item.name, count: 0 };
        }
      })
    );

    const courrierDir = resolveCourrierRoot();
    const backupDir = path.resolve(
      process.env.BACKUP_PATH || process.env.BACKUP_DIR || path.join(process.cwd(), 'backups')
    );

    const disks = await Promise.all([
      inspectDiskSpace('courrier', courrierDir),
      inspectDiskSpace('backup', backupDir),
    ]);

    const lowDiskSpaceAlert = disks.some((disk) => disk.lowSpaceAlert === true);

    return res.status(200).json({
      success: true,
      data: {
        timestamp: new Date().toISOString(),
        mongodb: {
          readyState,
          readyStateLabel,
          connected: readyState === 1,
          dbName,
          serverVersion,
          stats: dbStats,
        },
        collections,
        disks,
        lowDiskSpaceAlert,
      },
    });
  } catch (err) {
    next(err);
  }
};

/**
 * @desc    Export JSON propre d'une collection métier autorisée (Admin uniquement + AuditLog)
 * @route   GET /api/admin/collections/:name/export
 * @access  Private/Admin
 */
exports.exportAdminCollection = async (req, res, next) => {
  try {
    if (req.user?.role !== 'Admin') {
      return res.status(403).json({
        success: false,
        message: 'Accès réservé aux administrateurs',
      });
    }

    const rawName = typeof req.params?.name === 'string' ? req.params.name.trim().toLowerCase() : '';
    if (!rawName || !Object.prototype.hasOwnProperty.call(ADMIN_COLLECTION_MAP, rawName)) {
      return res.status(400).json({
        success: false,
        message: 'Collection non autorisée pour l’export.',
      });
    }

    if (mongoose.connection?.readyState !== 1) {
      return res.status(503).json({
        success: false,
        message: 'Base de données MongoDB déconnectée.',
      });
    }

    const entry = ADMIN_COLLECTION_MAP[rawName];
    const records = await entry.model.find({}).select(entry.select).lean();

    const sanitizedRecords = Array.isArray(records)
      ? records.map((row) => {
          if (rawName === 'users' && row && typeof row === 'object') {
            const copy = { ...row };
            delete copy.password;
            return copy;
          }
          return row;
        })
      : [];

    const dbName =
      mongoose.connection?.name ||
      mongoose.connection?.db?.databaseName ||
      'document-management';

    try {
      await AuditLog.create({
        action: 'admin_collection_export',
        entityType: 'system',
        entityId: rawName,
        userId: req.user._id,
        userDetails: {
          username: req.user.username,
          role: req.user.role,
        },
        details: {
          collection: rawName,
          recordCount: sanitizedRecords.length,
        },
        ipAddress: req.ip || req.headers['x-forwarded-for'] || 'unknown',
      });
    } catch (auditErr) {
      console.error('[Admin] Échec journalisation AuditLog export collection :', auditErr.message);
    }

    const dateStamp = new Date().toISOString().slice(0, 10);
    const filename = `${rawName}-export-${dateStamp}.json`;
    const payload = {
      collection: rawName,
      database: dbName,
      exportedAt: new Date().toISOString(),
      count: sanitizedRecords.length,
      data: sanitizedRecords,
    };

    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    return res.status(200).send(JSON.stringify(payload, null, 2));
  } catch (err) {
    next(err);
  }
};

