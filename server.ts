import express from 'express';
import path from 'path';
import fs from 'fs';
import os from 'os';
import { fileURLToPath } from 'url'; // ✅ IMPORT AJOUTÉ
import { createServer } from 'http';
import { Server as SocketIOServer } from 'socket.io';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import dotenv from 'dotenv';
import { createServer as createViteServer } from 'vite';
import { createRequire } from 'module';

// ✅ CORRECTION POUR LES MODULES ES (Node 20+)
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const require = createRequire(import.meta.url);
const { connectDB, mongoose } = require('./backend/config/db');

// Désactivation du buffering des commandes Mongoose pour fail-fast immédiat
mongoose.set('bufferCommands', false);

// Journalisation d'une ligne à chaque changement d'état de connexion MongoDB (sans donnée sensible)
mongoose.connection.on('connected', () => {
  console.log('[Database] MongoDB connecté (readyState: 1)');
});
mongoose.connection.on('disconnected', () => {
  console.warn('[Database] MongoDB déconnecté (readyState: 0)');
});
mongoose.connection.on('reconnected', () => {
  console.log('[Database] MongoDB reconnecté (readyState: 1)');
});
mongoose.connection.on('error', (err: Error) => {
  console.error('[Database] Erreur connexion MongoDB:', err.message);
});

const externalPortEnv = process.env.PORT;
dotenv.config({ path: path.join(__dirname, 'backend', '.env') });
dotenv.config(); // Fallback vers .env racine si présent

// Configuration automatique des threads IA pour préserver le CPU
if (!process.env.LLAMA_THREADS) {
  // Utiliser les cœurs physiques (souvent la moitié des cœurs logiques)
  const physicalCores = Math.max(1, Math.floor(os.cpus().length / 2));
  process.env.LLAMA_THREADS = physicalCores.toString();
  console.log(`[AI] LLAMA_THREADS configuré sur ${physicalCores} (cœurs physiques)`);
}

// Instance unique connectDB et mongoose déjà importée depuis ./backend/config/db
const errorHandler = require('./backend/middleware/error');

// Check JWT_SECRET
if (!process.env.JWT_SECRET) {
  if (process.env.NODE_ENV === 'production') {
    console.error('🔴 FATAL: JWT_SECRET absent du .env');
    console.error('   Générer : node -e "console.log(require(\'crypto\').randomBytes(64).toString(\'hex\'))"');
    process.exit(1);
  } else {
    console.warn('⚠️ AVERTISSEMENT: JWT_SECRET absent du .env — utilisation d\'une clé sécurisée pour le développement.');
    process.env.JWT_SECRET = 'dms_dev_jwt_secret_key_64_bytes_secure_random_fallback_token_2026';
  }
}
process.env.JWT_EXPIRE = process.env.JWT_EXPIRE || '30d';
process.env.JWT_COOKIE_EXPIRE = process.env.JWT_COOKIE_EXPIRE || '30';

// Warm-up de l'IA (non-bloquant)
if (process.env.DISABLE_AI_WARMUP !== 'true' && process.env.NODE_ENV !== 'test') {
  setTimeout(async () => {
    try {
      console.log('[AI Warm-up] Préchargement des modèles en cours...');
      const { checkOllamaHealth } = require('./backend/services/ollamaService');
      const health = await checkOllamaHealth();
      if (health?.ok) {
        console.log('[AI Warm-up] ✅ Modèles chargés en mémoire.');
      } else {
        console.log('[AI Warm-up] ℹ️ Modèles IA non téléchargés (mode hors ligne).');
      }
    } catch (err: unknown) {
      console.warn('[AI Warm-up] Erreur de préchargement:', (err as Error).message);
    }
  }, 5000); // Attendre 5 secondes que le serveur soit stable avant de charger les 5 Go
}

// Démarrer les schedulers de backup et de rattrapage RAG si MongoDB est connecté
try {
  const { startBackupScheduler } = require('./backend/services/backupScheduler');
  const { startIndexRetryScheduler } = require('./backend/services/indexRetryScheduler');
  const startDbSchedulers = () => {
    startBackupScheduler().catch((e: Error) => console.warn('[Backup Scheduler] Notice:', e.message));
    startIndexRetryScheduler();
    // Persistent MongoDB-backed OCR queue: recover interrupted jobs and start worker
    try {
      const ocrQueue = require('./backend/jobs/ocrQueue');
      ocrQueue.recoverStaleProcessingJobs()
        .catch((e: Error) => console.warn('[OcrQueue] Recovery notice:', e.message))
        .finally(() => {
          try { ocrQueue.startOcrWorker(); } catch (e: unknown) {
            console.warn('[OcrQueue] Worker non démarré:', (e as Error).message);
          }
        });
    } catch (err: unknown) {
      console.warn('[OcrQueue] File OCR non démarrée:', (err as Error).message);
    }
  };
  mongoose.connection.on('connected', startDbSchedulers);
  if (mongoose.connection.readyState === 1) {
    startDbSchedulers();
  }
} catch (err: unknown) {
  console.warn('[Server] Schedulers DB non démarrés:', (err as Error).message);
}

// Démarrer le scheduler de nettoyage des fichiers temporaires (>24h)
try {
  const { startCleanupScheduler } = require('./backend/services/cleanupScheduler');
  startCleanupScheduler();
} catch (err: unknown) {
  console.warn('[Server] Cleanup scheduler non démarré:', (err as Error).message);
}

// Cron quotidien à 8h pour le rattrapage des notifications d'activité
try {
  const cron = require('node-cron');
  const { checkDailyNotifications } = require('./backend/utils/activityNotificationHelper');
  cron.schedule('0 8 * * *', () => {
    if (mongoose.connection.readyState !== 1) {
      return;
    }
    console.log('[Cron] Exécution du rattrapage quotidien des notifications d\'activité');
    checkDailyNotifications().catch((e: Error) => console.warn('[Cron Notifications] Error:', e.message));
  });
} catch (err: unknown) {
  console.warn('[Server] Cron notification activité non démarré:', (err as Error).message);
}

const app = express();
app.set('trust proxy', 1);
const httpServer = createServer(app);

// CORS Allowed Origins allowlist (Express & Socket.IO)
const allowedOrigins = new Set<string>([
  'http://localhost:3000',
  'http://localhost:5173',
  'http://127.0.0.1:3000',
  'http://127.0.0.1:5173',
  'http://192.168.1.161',
  'https://192.168.1.161',
]);
for (const envOrigin of [
  process.env.CLIENT_URL,
  process.env.FRONTEND_URL,
  process.env.APP_URL,
  process.env.SHARED_APP_URL,
]) {
  if (envOrigin && typeof envOrigin === 'string') {
    allowedOrigins.add(envOrigin.trim().replace(/\/+$/, ''));
  }
}
for (const rawList of [process.env.CORS_ORIGINS, process.env.CORS_ORIGIN, process.env.ALLOWED_ORIGINS]) {
  if (rawList && typeof rawList === 'string') {
    for (const item of rawList.split(',')) {
      const trimmed = item.trim().replace(/\/+$/, '');
      if (trimmed) allowedOrigins.add(trimmed);
    }
  }
}

function isOriginAllowed(origin: string | undefined, requestHost?: string): boolean {
  // No Origin header (same-origin, curl, server-to-server) or the literal
  // "null" origin sent by sandboxed/proxied iframes (e.g. Access Migration).
  // All API routes remain protected by JWT/cookie auth regardless.
  if (!origin) return true;
  const normalized = origin.trim().replace(/\/+$/, '');
  if (normalized === 'null') return true;
  if (allowedOrigins.has(normalized)) return true;
  if (requestHost) {
    // Exact same-host origin: http(s)://<Host header>
    if (normalized === `http://${requestHost}` || normalized === `https://${requestHost}`) {
      return true;
    }
    try {
      const parsed = new URL(normalized);
      if (parsed.host === requestHost) return true;
      // Same hostname regardless of port/scheme (LAN/IP deployments, e.g. the
      // Access Migration iframe served behind a reverse proxy on another port).
      const requestHostname = requestHost.split(':')[0];
      if (parsed.hostname === requestHostname) return true;
    } catch {
      return false;
    }
  }
  return false;
}

// Socket.io setup with strict CORS allowlist
const io = new SocketIOServer(httpServer, {
  cors: {
    origin: (origin, callback) => {
      if (isOriginAllowed(origin)) {
        callback(null, true);
      } else {
        callback(new Error('Origine non autorisée par CORS'));
      }
    },
    methods: ['GET', 'POST'],
    credentials: true,
    allowedHeaders: ['Content-Type', 'Authorization', 'Cache-Control', 'Pragma', 'Expires', 'X-Requested-With', 'Accept', 'Origin'],
  },
});

try {
  require('./backend/sockets/index')(io);
} catch (e: unknown) {
  console.warn('Socket handler initialization notice:', (e as Error).message);
}

// Security headers (Helmet)
const helmet = require('helmet');
app.use(helmet({
  contentSecurityPolicy: false,
  crossOriginResourcePolicy: { policy: 'cross-origin' },
  crossOriginEmbedderPolicy: false,
  hsts: process.env.NODE_ENV === 'production' ? {
    maxAge: 31536000,
    includeSubDomains: true,
    preload: true,
  } : false,
  frameguard: false,
}));

// Body & Cookie parsers
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));
app.use(cookieParser());

// Sanitize NoSQL operator injection in req.body, req.params, req.query (compatible with Express 5)
const mongoSanitize = require('express-mongo-sanitize');
app.use((req, _res, next) => {
  if (req.body) {
    mongoSanitize.sanitize(req.body, { replaceWith: '_', allowDots: false });
  }
  if (req.params) {
    mongoSanitize.sanitize(req.params, { replaceWith: '_', allowDots: false });
  }
  if (req.query) {
    mongoSanitize.sanitize(req.query, { replaceWith: '_', allowDots: false });
  }
  next();
});

// Enable strict dynamic CORS allowlist
app.use(cors((req, callback) => {
  const origin = req.headers.origin as string | undefined;
  const requestHost = ((req.headers['x-forwarded-host'] as string) || req.headers.host || '').split(',')[0].trim();
  const allowed = isOriginAllowed(origin, requestHost);
  if (allowed) {
    callback(null, {
      origin: true,
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'Cache-Control', 'Pragma', 'Expires', 'X-Requested-With', 'Accept', 'Origin'],
    });
  } else {
    callback(new Error('Origine non autorisée par CORS'));
  }
}));

// Global & auth rate limiting
const rateLimit = require('express-rate-limit');
const jwt = require('jsonwebtoken');
const globalLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 500,
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req: express.Request) => {
    // High-volume chunked archive imports (Admin-only routes) are exempt so
    // sequential PDF batches / large JSON uploads never hit HTTP 429.
    const reqUrl = String(req.originalUrl || '');
    const isArchiveImport =
      reqUrl.includes('/admin/upload-courrier-pdfs') ||
      reqUrl.includes('/admin/import-documents-json');
    if (req.method !== 'GET' && !isArchiveImport) return false;
    if ((req as express.Request & { user?: unknown }).user) return true;

    let token: string | null = null;
    if (req.headers.authorization && req.headers.authorization.startsWith('Bearer ')) {
      token = req.headers.authorization.split(' ')[1];
    } else if (req.cookies && req.cookies.token) {
      token = req.cookies.token;
    }

    if (!token || !process.env.JWT_SECRET) return false;
    try {
      const decoded = jwt.verify(token, process.env.JWT_SECRET) as { id?: string } | null;
      return Boolean(decoded && decoded.id);
    } catch {
      return false;
    }
  },
  message: {
    success: false,
    message: 'Trop de requêtes. Réessayez dans une minute.',
  },
});

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 50,
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  message: {
    success: false,
    message: 'Trop de tentatives de connexion. Réessayez dans 15 minutes.',
  },
});

app.use('/api', globalLimiter);
app.use('/api/auth/login', loginLimiter);

// Static & Protected document files
const backendDir = path.join(process.cwd(), 'backend');
const uploadRoot = path.resolve(
  process.env.UPLOAD_PATH || process.env.UPLOAD_DIR || path.join(backendDir, 'uploads')
);
const { protect, authorize } = require('./backend/middleware/auth');
const fileController = require('./backend/controllers/fileController');

// Protected document endpoint
app.get('/api/files/:type/:id/:filename', protect, fileController.serveProtectedFile);

// Protect /courrier against unauthenticated access
app.use('/courrier', protect, fileController.serveCourrierStatic);

// Explicitly block direct static access to sensitive internal upload folders
app.use('/uploads/attachments', (_req: express.Request, res: express.Response) => {
  res.status(403).json({ success: false, message: 'Accès direct refusé' });
});
app.use('/uploads/temp', (_req: express.Request, res: express.Response) => {
  res.status(403).json({ success: false, message: 'Accès direct refusé' });
});
app.use('/uploads/templates', (_req: express.Request, res: express.Response) => {
  res.status(403).json({ success: false, message: 'Accès direct refusé' });
});

// Serve profile photos (avatars) via static handler without directory listing; protect remaining uploads
app.use('/uploads/usersphoto', express.static(path.join(uploadRoot, 'usersphoto'), { index: false }));
app.use('/uploads/personnelphoto', express.static(path.join(uploadRoot, 'personnelphoto'), { index: false }));
app.use('/uploads', protect, express.static(uploadRoot, { index: false }));

// Swagger API Documentation (strictly Admin-only)
try {
  const swaggerUi = require('swagger-ui-express');
  const swaggerSpec = require('./backend/config/swagger');
  app.use('/api-docs', protect, authorize('Admin'), swaggerUi.serve, swaggerUi.setup(swaggerSpec));
  app.get('/api-docs.json', protect, authorize('Admin'), (_req: express.Request, res: express.Response) => {
    res.setHeader('Content-Type', 'application/json');
    res.send(swaggerSpec);
  });
} catch (err: unknown) {
  console.warn('Swagger docs initialization notice:', (err as Error).message);
}

// Log warning when API is accessed with offline database
app.use('/api', (req: express.Request, _res: express.Response, next: express.NextFunction) => {
  if (mongoose.connection.readyState !== 1 && !req.path.startsWith('/test') && !req.path.startsWith('/health')) {
    console.log(`[API Notice] Route: ${req.method} ${req.originalUrl} (DB offline, fallback mode active)`);
  }
  next();
});

// Real backend routes (used when MongoDB is connected)
try {
  app.use('/api/auth', require('./backend/routes/auth'));
  // Scheduled Access <-> MongoDB sync control (Admin-only). Mounted before the
  // generic access-migration iframe proxy so /sync/* routes are never intercepted.
  app.use('/api/access-migration', require('./backend/routes/accessMigration').syncRouter);
  app.use('/api/admin/access-migration', require('./backend/routes/accessMigration'));
  app.use('/api/admin', require('./backend/routes/adminRoutes'));
  app.use('/api/dashboard', require('./backend/routes/dashboardRoutes'));
  app.use('/api/users', require('./backend/routes/users'));
  app.use('/api/departments', require('./backend/routes/departments'));
  app.use('/api/incoming-documents', require('./backend/routes/incomingDocuments'));
  app.use('/api/outgoing-documents', require('./backend/routes/outgoingDocuments'));
  app.use('/api/documents', require('./backend/routes/documentOcrQueue'));
  app.use('/api/folders', require('./backend/routes/folders'));
  app.use('/api/messages', require('./backend/routes/messages'));
  app.use('/api/document-options', require('./backend/routes/documentOptions'));
  // Authenticated download of the zero-dependency Windows USB scanner bridge
  app.get(['/api/scanner/windows-agent.zip', '/api/scan/windows-agent.zip'], protect, (_req: express.Request, res: express.Response) => {
    const agentDir = path.resolve(process.cwd(), 'deploy', 'windows-scanner-agent');
    const allowedFiles = [
      'dms-local-scanner.ps1',
      'install-scanner-agent.bat',
      'start-scanner-agent.vbs',
      'README.md',
    ];

    try {
      const filesToPack: Array<{ filePath: string; name: string }> = [];
      for (const fileName of allowedFiles) {
        const resolved = path.resolve(agentDir, fileName);
        if (!resolved.startsWith(agentDir + path.sep)) {
          return res.status(403).json({ success: false, message: 'Chemin non autorisé' });
        }
        if (fs.existsSync(resolved) && fs.statSync(resolved).isFile()) {
          filesToPack.push({ filePath: resolved, name: fileName });
        }
      }

      if (filesToPack.length === 0) {
        return res.status(404).json({
          success: false,
          message: 'Fichiers de l’agent Windows introuvables sur le serveur.',
        });
      }

      const archiver = require('archiver');
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', 'attachment; filename="dms-windows-scanner-agent.zip"');
      res.setHeader('Cache-Control', 'no-store');

      const archive = archiver('zip', { zlib: { level: 9 } });
      archive.on('error', (err: Error) => {
        console.error('[Windows Scanner Agent ZIP] Archive error:', err.message);
        if (!res.headersSent) {
          res.status(500).json({
            success: false,
            message: 'Impossible de générer l’archive de l’agent scanner Windows.',
          });
        } else {
          res.end();
        }
      });

      archive.pipe(res);
      for (const entry of filesToPack) {
        archive.file(entry.filePath, { name: entry.name });
      }
      archive.finalize();
    } catch (err: unknown) {
      console.error('[Windows Scanner Agent ZIP] Error:', (err as Error).message);
      if (!res.headersSent) {
        return res.status(500).json({
          success: false,
          message: 'Erreur lors de la préparation de l’agent scanner Windows.',
        });
      }
    }
  });

  app.use('/api/scan', require('./backend/routes/scan'));
  app.use('/api/serial-number', require('./backend/routes/serialNumber'));
  app.use('/api/templates', require('./backend/routes/templates'));
  app.use('/api/responsible-notifications', require('./backend/routes/responsibleNotifications'));
  app.use('/api/audit-logs', require('./backend/routes/auditLogs'));
  app.use('/api/activity-notifications', require('./backend/routes/activityNotifications'));
  app.use('/api/message-settings', require('./backend/routes/messageSettings'));
  app.use('/api/backup', require('./backend/routes/backup'));
  app.use('/api/organization-settings', require('./backend/routes/organizationSettingsRoutes'));
  app.use('/api/hr', require('./backend/routes/personnelRoutes'));
  app.use('/api/hr', require('./backend/routes/personnelDocumentRoutes'));
  app.use('/api/hr/stages', require('./backend/routes/rhStageRoutes'));
  app.use('/api/hr/references', require('./backend/routes/rhReferenceRoutes'));
  app.use('/api/hr', require('./backend/routes/rhStagePersonnelRoutes'));
  app.use('/api/hr', require('./backend/routes/rhPersonnelHistoryRoutes'));
  app.use('/api/attendance', require('./backend/routes/attendanceRoutes'));
  app.use('/api/attendance', require('./backend/routes/attendanceDeclarationRoutes'));
  app.use('/api/hr/leave-reasons', require('./backend/routes/leaveReasonRoutes'));
  app.use('/api/hr/attendance/monthly-report', require('./backend/routes/hr/monthlyReportRoutes'));
  app.use('/api/trash', require('./backend/routes/trashRoutes'));
  app.use('/api/organization-chart', require('./backend/routes/organizationChartRoutes'));
  app.use('/api/ai', require('./backend/routes/aiRoutes'));
  app.use('/api/search', require('./backend/routes/globalSearchRoutes'));
} catch (err: unknown) {
  console.warn('Notice loading backend routes:', (err as Error).message);
}

// Health check endpoints for proxy and connectivity diagnostics
app.get(['/api/test', '/api/health'], (_req: express.Request, res: express.Response) => {
  res.json({
    success: true,
    message: 'API is working',
    status: 'healthy',
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
    database: mongoose.connection.readyState === 1 ? 'connected' : 'disconnected',
  });
});

// Global DB offline error fallback (per AI Studio Web Migration guidelines)
interface AppError extends Error {
  name: string;
  message: string;
  code?: string | number;
}
app.use((err: AppError, req: express.Request, res: express.Response, next: express.NextFunction) => {
  if (
    err.name === 'MongooseError' ||
    err.name === 'MongoNetworkError' ||
    err.name === 'MongooseServerSelectionError' ||
    err.message?.includes('buffering timed out') ||
    err.message?.includes('before initial connection is complete') ||
    err.message?.includes('connect ECONNREFUSED')
  ) {
    console.warn(`[AI Studio] Database offline — error for ${req.method} ${req.originalUrl}`);
    if (process.env.NODE_ENV !== 'production' && req.method === 'GET') {
      if (req.path.includes('/organization-settings')) {
        return res.json({
          success: true,
          data: {
            nomAdministration: 'Système de Gestion du Courrier',
            logoAdministration: '',
            rhDepartmentId: null,
            typesAssociationPersonnel: ['Stage', 'Formation', 'Diplôme', 'Autre'],
          }
        });
      }
      if (req.path.includes('/dashboard/stats')) {
        return res.json({
          success: true,
          data: {
            year: new Date().getFullYear(),
            incomingTotal: 0,
            outgoingTotal: 0,
            pending: 0,
            totalDocuments: 0,
          }
        });
      }
      if (req.path.includes('unread-count') || req.path.includes('/count')) {
        return res.json({ success: true, count: 0, data: { count: 0 } });
      }
      return res.json({
        success: true,
        data: req.path.endsWith('s') || req.path.endsWith('s/') ? [] : {},
        count: 0
      });
    }
    return res.status(503).json({
      success: false,
      error: 'Service temporarily unavailable (database offline)'
    });
  }
  next(err);
});

// Error handler middleware
app.use(errorHandler);

const portArg = process.argv.find((arg) => arg.startsWith('--port='));
const portArgIndex = process.argv.indexOf('--port');
const portFromArgs = portArg
  ? parseInt(portArg.split('=')[1], 10)
  : portArgIndex !== -1
  ? parseInt(process.argv[portArgIndex + 1], 10)
  : undefined;
const PORT = Number(portFromArgs || (externalPortEnv && externalPortEnv !== '8080' ? externalPortEnv : 3000));

// Vérification de la disponibilité des modèles IA GGUF (ALLaM 7B & BGE-M3) au démarrage
function checkAIModels() {
  const modelsDir = path.join(process.cwd(), 'models');
  const chatModelName = 'ALLaM-AI_ALLaM-7B-Instruct-preview-Q4_K_M.gguf';
  const embedModelName = 'bge-m3-q4_k_m.gguf';

  const chatPath = process.env.LLAMA_CHAT_MODEL_PATH || path.join(modelsDir, chatModelName);
  const embedPath = process.env.LLAMA_EMBEDDING_MODEL_PATH || path.join(modelsDir, embedModelName);

  const hasChat = fs.existsSync(chatPath) || fs.existsSync(path.join(modelsDir, 'qwen2.5-7b-instruct-q4_k_m.gguf'));
  const hasEmbed = fs.existsSync(embedPath) || fs.existsSync(path.join(modelsDir, 'nomic-embed-text-v1.5.Q8_0.gguf'));

  if (!hasChat || !hasEmbed) {
    console.warn('\n' + '═'.repeat(78));
    console.warn("⚠️ MODÈLE IA MANQUANT. Lancez 'npm run download-models' ou 'npm run setup' pour télécharger ALLaM et BGE-M3.");
    if (!hasChat) console.warn(`   ❌ Modèle Chat absent : ${path.basename(chatPath)}`);
    if (!hasEmbed) console.warn(`   ❌ Modèle Embedding absent : ${path.basename(embedPath)}`);
    console.warn('═'.repeat(78) + '\n');
  } else {
    console.log('[AI] ✅ Modèles GGUF détectés et prêts pour l\'inférence.');
  }
}

let viteServer: Awaited<ReturnType<typeof createViteServer>> | null = null;

async function start() {
  const isProduction = process.env.NODE_ENV === 'production';
  try {
    try {
      const conn = await connectDB();
      if (conn && conn.connection.readyState === 1) {
        console.log('[Database] ✅ Connexion MongoDB établie (readyState: 1), démarrage du serveur HTTP...');
      } else if (isProduction) {
        console.error('🔴 FATAL: Impossible de démarrer le serveur HTTP en production sans connexion MongoDB active.');
        process.exit(1);
      } else {
        console.log('[Database] ⚠️ Démarrage HTTP hors production sans MongoDB (readyState: ' + mongoose.connection.readyState + ')...');
      }
    } catch (err: unknown) {
      if (isProduction) {
        console.error('🔴 FATAL: Échec de connexion MongoDB en production. Arrêt du serveur HTTP.');
        process.exit(1);
      }
      console.warn('[Database] Avertissement initialisation MongoDB:', (err as Error).message);
    }

    if (process.env.NODE_ENV !== 'production') {
      viteServer = await createViteServer({
        server: {
          middlewareMode: true,
          hmr: false,
          ws: false,
          proxy: {},
        },
        appType: 'spa',
      });
      app.use(viteServer.middlewares);
    } else {
      const distPath = path.join(process.cwd(), 'dist');
      app.use(express.static(distPath));
      app.use((req, res, next) => {
        if (req.method !== 'GET' && req.method !== 'HEAD') {
          return next();
        }
        if (req.path === '/api' || req.path.startsWith('/api/')) {
          return next();
        }
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }

    let listenRetries = 0;
    const maxListenRetries = 5;

    const listenOnPort = () => {
      httpServer.listen(PORT, '0.0.0.0', () => {
        console.log(`Server running on http://0.0.0.0:${PORT}`);
        checkAIModels();
      });
    };

    httpServer.on('error', (err: NodeJS.ErrnoException) => {
      if (err.code === 'EADDRINUSE' && listenRetries < maxListenRetries) {
        listenRetries += 1;
        console.warn(`⚠️ Port ${PORT} already in use. Retrying (${listenRetries}/${maxListenRetries})...`);
        setTimeout(listenOnPort, 1000);
      } else if (err.code === 'EADDRINUSE') {
        console.error(`🔴 Port ${PORT} still in use after ${maxListenRetries} attempts. Exiting.`);
        process.exit(1);
      } else {
        console.error('Server error:', err);
        process.exit(1);
      }
    });

    listenOnPort();
  } catch (err: unknown) {
    console.error('Fatal startup error:', err);
    process.exit(1);
  }
}

start();

// Graceful shutdown
let isShuttingDown = false;
async function shutdown(signal: string) {
  if (isShuttingDown) return;
  isShuttingDown = true;
  console.log(`${signal} reçu, arrêt propre...`);
  const forceExitTimer = setTimeout(() => process.exit(0), 1500);
  forceExitTimer.unref();
  try {
    try {
      const { stopIndexRetryScheduler } = require('./backend/services/indexRetryScheduler');
      stopIndexRetryScheduler();
    } catch (stopErr) {
      console.warn('[Shutdown] Index retry scheduler stop warning:', (stopErr as Error).message);
    }
    try {
      const { shutdownAIWorker } = require('./backend/services/ollamaService');
      await shutdownAIWorker();
    } catch (aiStopErr) {
      console.warn('[Shutdown] AI worker stop warning:', (aiStopErr as Error).message);
    }
    if (viteServer) {
      await viteServer.close();
      viteServer = null;
    }
    io.close();
    await mongoose.connection.close();
    httpServer.closeAllConnections?.();
    httpServer.close(() => process.exit(0));
  } catch (err) {
    console.error('Erreur lors de la fermeture:', err);
    process.exit(1);
  }
}

process.on('SIGTERM', () => {
  void shutdown('SIGTERM');
});

if (process.platform === 'win32') {
  require('readline').createInterface({
    input: process.stdin,
    output: process.stdout
  }).on('SIGINT', () => {
    process.emit('SIGINT');
  });
}

process.on('SIGINT', () => {
  void shutdown('SIGINT');
});