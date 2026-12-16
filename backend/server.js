const path = require('path');
const dotenv = require('dotenv');

// Load env vars AVANT les autres imports
dotenv.config({ path: path.join(__dirname, '.env') });
dotenv.config(); // Fallback pour .env à la racine

const express = require('express');
const mongoose = require('mongoose');
const connectDB = require('./config/db');
const cors = require('cors');
const { createServer } = require('http');
const { Server } = require('socket.io');
const errorHandler = require('./middleware/error');
const cookieParser = require('cookie-parser');
const os = require('os');

// Configuration automatique des threads IA pour préserver le CPU
if (!process.env.LLAMA_THREADS) {
  // Utiliser les cœurs physiques (souvent la moitié des cœurs logiques)
  const physicalCores = Math.max(1, Math.floor(os.cpus().length / 2));
  process.env.LLAMA_THREADS = physicalCores.toString();
  console.log(`[AI] LLAMA_THREADS configuré sur ${physicalCores} (cœurs physiques)`);
}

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

// Fallback JWT_EXPIRE
process.env.JWT_EXPIRE = process.env.JWT_EXPIRE || '30d';

// Set default JWT cookie expiration if not provided
if (!process.env.JWT_COOKIE_EXPIRE) {
  process.env.JWT_COOKIE_EXPIRE = 30; // Default to 30 days
}

// Connect to database
connectDB();

// Warm-up de l'IA (non-bloquant)
setTimeout(async () => {
  try {
    console.log('[AI Warm-up] Préchargement des modèles en cours...');
    const { checkOllamaHealth } = require('./services/ollamaService');
    await checkOllamaHealth();
    console.log('[AI Warm-up] ✅ Modèles chargés en mémoire.');
  } catch (err) {
    console.warn('[AI Warm-up] Erreur de préchargement:', err.message);
  }
}, 5000); // Attendre 5 secondes que le serveur soit stable avant de charger les 5 Go

const app = express();
const httpServer = createServer(app);

// CORS Allowed Origins (IP-agnostic: loaded dynamically from backend/.env or root .env)
const allowedOrigins = new Set([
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

function isOriginAllowed(origin, requestHost) {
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

// Socket.io setup
const io = new Server(httpServer, {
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
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'Cache-Control',
      'Pragma',
      'Expires',
      'X-Requested-With',
      'Accept',
      'Origin'
    ]
  }
});

// Socket.io connection handler
require('./sockets/index')(io);

// Body parser - Augmenter la limite pour supporter les images base64 (vision IA)
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

// Cookie parser
app.use(cookieParser());

// Sanitize NoSQL operator injection in req.body, req.params, req.query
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

// Enable CORS dynamically
app.use(cors((req, callback) => {
  const origin = req.headers.origin;
  const requestHost = (req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
  if (isOriginAllowed(origin, requestHost)) {
    callback(null, {
      origin: true,
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: [
        'Content-Type',
        'Authorization',
        'Cache-Control',
        'Pragma',
        'Expires',
        'X-Requested-With',
        'Accept',
        'Origin'
      ]
    });
  } else {
    callback(new Error('Origine non autorisée par CORS'));
  }
}));

const helmet = require('helmet');

app.use(helmet({
  contentSecurityPolicy: false,           // Nécessaire pour React/Axios
  crossOriginResourcePolicy: { policy: 'cross-origin' },  // Autorise les images /uploads
  crossOriginEmbedderPolicy: false,       // Évite les blocages d'embed
  
  // HSTS uniquement en production HTTPS
  // En dev local (HTTP), le désactiver pour éviter la redirection https://localhost:5000
  hsts: process.env.NODE_ENV === 'production' ? {
    maxAge: 31536000,
    includeSubDomains: true,
    preload: true
  } : false,
  
  // Autoriser l'affichage dans une iframe (pour l'aperçu PDF)
  // En production, remplacer par : frameguard: { action: 'sameorigin' } si tout est sur le même domaine
  frameguard: false
}));

const rateLimit = require('express-rate-limit');
const jwt = require('jsonwebtoken');

// Trust proxy si derrière un reverse proxy (Nginx, Heroku, etc.)
// app.set('trust proxy', 1);   // Décommenter si nécessaire

// Limiteur global pour toutes les APIs
const globalLimiter = rateLimit({
  windowMs: 1 * 60 * 1000,        // Fenêtre de 1 minute
  max: 500,                         // 500 requêtes max par IP
  standardHeaders: true,            // Retourne les headers RateLimit-*
  legacyHeaders: false,
  skip: (req) => {
    // High-volume chunked archive imports (Admin-only routes) are exempt so
    // sequential PDF batches / large JSON uploads never hit HTTP 429.
    const reqUrl = String(req.originalUrl || '');
    const isArchiveImport =
      reqUrl.includes('/admin/upload-courrier-pdfs') ||
      reqUrl.includes('/admin/import-documents-json');
    if (req.method !== 'GET' && !isArchiveImport) return false;
    if (req.user) return true;

    let token = null;
    if (req.headers.authorization && req.headers.authorization.startsWith('Bearer ')) {
      token = req.headers.authorization.split(' ')[1];
    } else if (req.cookies && req.cookies.token) {
      token = req.cookies.token;
    }

    if (!token || !process.env.JWT_SECRET) return false;
    try {
      const decoded = jwt.verify(token, process.env.JWT_SECRET);
      return Boolean(decoded && decoded.id);
    } catch {
      return false;
    }
  },
  message: {
    success: false,
    message: 'Trop de requêtes. Réessayez dans une minute.'
  }
});

// Limiteur strict pour le login (anti brute-force)
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 50,                          // Plafond IP anti-flood (la politique maxLoginAttempts est appliquée par loginController)
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: true,     // Ne compte pas les logins réussis
  message: {
    success: false,
    message: 'Trop de tentatives de connexion. Réessayez dans 15 minutes.'
  }
});

// Appliquer les limiteurs
app.use('/api', globalLimiter);
app.use('/api/auth/login', loginLimiter);

// Strict production check: si MongoDB est déconnecté, renvoyer une erreur 503 (sauf pour auth, setup, test, health)
app.use('/api', (req, res, next) => {
  if (
    req.path.startsWith('/auth/') ||
    req.path.startsWith('/setup') ||
    req.path === '/test' ||
    req.path === '/health'
  ) {
    return next();
  }
  if (mongoose.connection.readyState !== 1) {
    return res.status(503).json({
      success: false,
      message: 'Service temporairement indisponible (Base de données hors ligne)'
    });
  }
  next();
});

// Protected file routes with authentication & RBAC
const { protect } = require('./middleware/auth');
const fileController = require('./controllers/fileController');

// Route sécurisée pour les documents (RBAC + Path Traversal check)
app.get('/api/files/:type/:id/:filename', protect, fileController.serveProtectedFile);

// Protect /courrier against unauthenticated access
app.use('/courrier', protect, fileController.serveCourrierStatic);

const uploadRoot = path.resolve(
  process.env.UPLOAD_PATH || process.env.UPLOAD_DIR || path.join(__dirname, 'uploads')
);

// Explicitly block direct static access to sensitive internal upload folders
app.use('/uploads/attachments', (_req, res) => {
  res.status(403).json({ success: false, message: 'Accès direct refusé' });
});
app.use('/uploads/temp', (_req, res) => {
  res.status(403).json({ success: false, message: 'Accès direct refusé' });
});
app.use('/uploads/templates', (_req, res) => {
  res.status(403).json({ success: false, message: 'Accès direct refusé' });
});

// Profile photos (avatars) without directory listing; protect remaining uploads
app.use('/uploads/usersphoto', express.static(path.join(uploadRoot, 'usersphoto'), { index: false }));
app.use('/uploads/personnelphoto', express.static(path.join(uploadRoot, 'personnelphoto'), { index: false }));

// Protect sensitive uploads and templates
app.use('/uploads', protect, express.static(uploadRoot, { index: false }));

// Route files
const auth = require('./routes/auth');
const users = require('./routes/users');
const departments = require('./routes/departments');
const incomingDocuments = require('./routes/incomingDocuments');
const outgoingDocuments = require('./routes/outgoingDocuments');
const folders = require('./routes/folders');
const messages = require('./routes/messages');
const documentOptions = require('./routes/documentOptions');
const scan = require('./routes/scan');
const serialNumber = require('./routes/serialNumber');
const templates = require('./routes/templates');
const responsibleNotifications = require('./routes/responsibleNotifications');
const auditLogs = require('./routes/auditLogs');
const activityNotifications = require('./routes/activityNotifications');
const messageSettings = require('./routes/messageSettings');
const backup = require('./routes/backup');
const organizationSettings = require('./routes/organizationSettingsRoutes');
const hrPersonnel = require('./routes/personnelRoutes');
const hrPersonnelDocuments = require('./routes/personnelDocumentRoutes');
const organizationChart = require('./routes/organizationChartRoutes');
const trash = require('./routes/trashRoutes');
const attendanceRoutes = require('./routes/attendanceRoutes');
const attendanceDeclarationRoutes = require('./routes/attendanceDeclarationRoutes');
const leaveReasonRoutes = require('./routes/leaveReasonRoutes');
const rhReferenceRoutes = require('./routes/rhReferenceRoutes');
const rhStageRoutes = require('./routes/rhStageRoutes');
const rhStagePersonnelRoutes = require('./routes/rhStagePersonnelRoutes');
const rhPersonnelHistoryRoutes = require('./routes/rhPersonnelHistoryRoutes');
const aiRoutes = require('./routes/aiRoutes');
const adminRoutes = require('./routes/adminRoutes');
const swaggerUi = require('swagger-ui-express');
const swaggerSpec = require('./config/swagger');
const { startIndexRetryScheduler } = require('./services/indexRetryScheduler');
const { startBackupScheduler } = require('./services/backupScheduler');
const { startCleanupScheduler } = require('./services/cleanupScheduler');

// Mount Swagger Documentation
app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerSpec));
app.get('/api-docs.json', (req, res) => {
  res.setHeader('Content-Type', 'application/json');
  res.send(swaggerSpec);
});

// Mount routers
app.use('/api/auth', auth);
app.use('/api/users', users);
app.use('/api/departments', departments);
app.use('/api/incoming-documents', incomingDocuments);
app.use('/api/outgoing-documents', outgoingDocuments);
app.use('/api/documents', require('./routes/documentOcrQueue'));
app.use('/api/folders', folders);
app.use('/api/messages', messages);
app.use('/api/document-options', documentOptions);
app.use('/api/scan', scan);
app.use('/api/serial-number', serialNumber);
app.use('/api/templates', templates);
app.use('/api/responsible-notifications', responsibleNotifications);
app.use('/api/audit-logs', auditLogs);
app.use('/api/activity-notifications', activityNotifications);
app.use('/api/message-settings', messageSettings);
app.use('/api/backup', backup);
app.use('/api/organization-settings', organizationSettings);
app.use('/api/hr', hrPersonnel);
app.use('/api/hr', hrPersonnelDocuments);
app.use('/api/organization-chart', organizationChart);
app.use('/api/trash', trash);
app.use('/api/attendance', attendanceRoutes);
app.use('/api/attendance', attendanceDeclarationRoutes);
app.use('/api/hr/leave-reasons', leaveReasonRoutes);
app.use('/api/hr/references', rhReferenceRoutes);
app.use('/api/hr/stages', rhStageRoutes);
app.use('/api/hr', rhStagePersonnelRoutes);
app.use('/api/hr', rhPersonnelHistoryRoutes);
app.use('/api/ai', aiRoutes);
// Scheduled Access <-> MongoDB sync control (Admin-only). Mounted before the
// generic access-migration iframe proxy so /sync/* routes are never intercepted.
app.use('/api/access-migration', require('./routes/accessMigration').syncRouter);
app.use('/api/admin/access-migration', require('./routes/accessMigration'));
app.use('/api/admin', adminRoutes);
app.use('/api/dashboard', require('./routes/dashboardRoutes'));
app.use('/api/search', require('./routes/globalSearchRoutes'));

// Démarrer les crons d'arrière-plan (rattrapage RAG, politique de sauvegarde, purge fichiers temp)
startIndexRetryScheduler();
startBackupScheduler();
startCleanupScheduler();

// File OCR persistante (MongoDB) : récupérer les jobs interrompus et démarrer le worker
try {
  const ocrQueue = require('./jobs/ocrQueue');
  const { mongoose: ocrMongoose } = require('./config/db');
  const startOcrWorkerWhenReady = () => {
    ocrQueue.recoverStaleProcessingJobs()
      .catch((e) => console.warn('[OcrQueue] Recovery notice:', e.message))
      .finally(() => {
        try { ocrQueue.startOcrWorker(); } catch (err) {
          console.warn('[OcrQueue] Worker non démarré:', err.message);
        }
      });
  };
  if (ocrMongoose && ocrMongoose.connection && ocrMongoose.connection.readyState === 1) {
    startOcrWorkerWhenReady();
  } else if (ocrMongoose && ocrMongoose.connection) {
    ocrMongoose.connection.once('connected', startOcrWorkerWhenReady);
  } else {
    startOcrWorkerWhenReady();
  }
} catch (err) {
  console.warn('[OcrQueue] File OCR non démarrée:', err.message);
}

// Cron quotidien à 8h pour le rattrapage des notifications d'activité
try {
  const cron = require('node-cron');
  const { checkDailyNotifications } = require('./utils/activityNotificationHelper');
  cron.schedule('0 8 * * *', () => {
    if (mongoose.connection.readyState !== 1) {
      return;
    }
    console.log('[Cron] Exécution du rattrapage quotidien des notifications d\'activité');
    checkDailyNotifications().catch(err => console.warn('[Cron Notifications] Error:', err.message));
  });
} catch (err) {
  console.warn('[Server] Cron notification activité non démarré:', err.message);
}

// Simple test / health routes
app.get(['/api/test', '/api/health'], (req, res) => {
  res.json({
    success: true,
    message: 'API is working',
    status: 'healthy',
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
    database: mongoose.connection.readyState === 1 ? 'connected' : 'disconnected',
  });
});

// Error handler middleware
app.use(errorHandler);

const PORT = process.env.PORT || 5000;

// Try to start the server, if port is in use, increment and try again
const startServer = (port) => {
  httpServer.listen(port, () => {
    console.log(`Server running on port ${port}`);
    console.log(`Access the API at http://localhost:${port}/api`);
  }).on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
      console.log(`Port ${port} is busy, trying ${port + 1}...`);
      startServer(port + 1);
    } else {
      console.error(err);
    }
  });
};

startServer(PORT);

// Scanner service integration with sockets
const scannerService = require('./utils/scanner');

// Check scanner hardware on server startup
console.log('\n===== CHECKING FOR SCANNER HARDWARE =====');
console.log('Checking for connected scanners...');

// List available scanners and display in console
scannerService.listScanners()
  .then(scanners => {
    console.log('\nScanner Hardware Status:');
    console.log('---------------------------');
    if (scanners && scanners.length > 0) {
      console.log(`Found ${scanners.length} scanner(s):`);
      scanners.forEach((scanner, index) => {
        console.log(`\n[Scanner ${index + 1}]`);
        console.log(`ID: ${scanner.id || 'N/A'}`);
        console.log(`Name: ${scanner.name || 'Unknown'}`);
        console.log(`Status: ${scanner.status || 'N/A'}`);
      });
    } else {
      console.log('No physical scanners detected.');
      console.log('Please make sure your scanner is properly connected and drivers are installed.');
    }
    console.log('---------------------------\n');
  })
  .catch(error => {
    console.error('\nScanner Hardware Error:');
    console.error('---------------------------');
    console.error(`Error: ${error.message}`);
    console.error('Check scanner connections and drivers.');
    console.error('---------------------------\n');
  });

// Forward scanner events to connected clients
scannerService.on('scanStart', (data) => {
  io.emit('scan:started', data);
});

scannerService.on('scanComplete', (data) => {
  io.emit('scan:completed', data);
});

scannerService.on('scanError', (error) => {
  io.emit('scan:error', { message: error.message });
});

// Handle unhandled promise rejections
process.on('unhandledRejection', (err, promise) => {
  console.log(`Error: ${err.message}`);
  // Close server & exit process
  httpServer.close(() => process.exit(1));
});

// Graceful shutdown
process.on('SIGTERM', async () => {
  console.log('SIGTERM reçu, arrêt propre...');
  try {
    await mongoose.connection.close();
    httpServer.close(() => process.exit(0));
  } catch (err) {
    console.error('Erreur lors de la fermeture:', err);
    process.exit(1);
  }
});

if (process.platform === 'win32') {
  require('readline').createInterface({
    input: process.stdin,
    output: process.stdout
  }).on('SIGINT', () => {
    process.emit('SIGINT');
  });
}

process.on('SIGINT', async () => {
  console.log('SIGINT reçu, arrêt propre...');
  try {
    await mongoose.connection.close();
    httpServer.close(() => process.exit(0));
  } catch (err) {
    console.error('Erreur lors de la fermeture:', err);
    process.exit(1);
  }
});

