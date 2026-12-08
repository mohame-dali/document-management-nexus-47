const fs = require('fs');
const path = require('path');
const Counter = require('../models/Counter');
const IncomingDocument = require('../models/IncomingDocument');
const OutgoingDocument = require('../models/OutgoingDocument');

function normalizeDocumentType(type = 'incoming') {
  if (type === 'incoming' || type === 'outgoing') {
    return type;
  }
  throw new Error(`Invalid document type for serial counter: ${type}`);
}

/**
 * Initialise le compteur pour (type, year) une seule fois à partir du max actif existant
 * sans jamais écraser un compteur déjà en place ($setOnInsert).
 */
async function ensureCounterInitialized(yearInt, normalizedType) {
  const counterId = `${normalizedType}:${yearInt}`;
  const existing = await Counter.findById(counterId).lean();
  if (existing) {
    return existing;
  }

  const Model = normalizedType === 'incoming' ? IncomingDocument : OutgoingDocument;
  const lastActiveDoc = await Model.findOne({
    year: yearInt,
    isDeleted: { $ne: true },
  })
    .sort({ serialNumber: -1 })
    .select('serialNumber')
    .lean();

  const baselineSeq =
    lastActiveDoc && Number.isFinite(lastActiveDoc.serialNumber) && lastActiveDoc.serialNumber > 0
      ? lastActiveDoc.serialNumber
      : 0;

  try {
    await Counter.updateOne(
      { _id: counterId },
      {
        $setOnInsert: {
          type: normalizedType,
          year: yearInt,
          seq: baselineSeq,
        },
      },
      { upsert: true }
    );
  } catch (err) {
    // En cas d'initialisation concurrente simultanée, l'index unique/upsert peut lever E11000 :
    // le compteur existe alors déjà et peut être incrémenté normalement.
    if (!err || err.code !== 11000) {
      throw err;
    }
  }
}

/**
 * Alloue atomiquement le prochain numéro de série séquentiel pour un type et une année.
 * Utilise Counter.findOneAndUpdate avec $inc et upsert (zéro findOne + 1).
 * @param {number|string} year - Année du courrier
 * @param {string} type - 'incoming' ou 'outgoing'
 * @returns {Promise<number>} Prochain numéro de série unique alloué
 */
exports.getNextSerialNumber = async (year, type = 'incoming') => {
  try {
    const yearInt = parseInt(year, 10);
    if (isNaN(yearInt) || yearInt <= 0) {
      throw new Error(`Invalid year provided for serial number: ${year}`);
    }

    const normalizedType = normalizeDocumentType(type);
    const counterId = `${normalizedType}:${yearInt}`;
    const Model = normalizedType === 'incoming' ? IncomingDocument : OutgoingDocument;

    await ensureCounterInitialized(yearInt, normalizedType);

    // Incrément atomique garanti sans doublon même sous forte concurrence.
    // La boucle protège uniquement contre une collision avec un numéro saisi manuellement.
    while (true) {
      const updatedCounter = await Counter.findOneAndUpdate(
        { _id: counterId },
        {
          $inc: { seq: 1 },
          $setOnInsert: { type: normalizedType, year: yearInt },
        },
        { new: true, upsert: true }
      );

      const candidate = updatedCounter.seq;
      const collision = await Model.exists({
        year: yearInt,
        serialNumber: candidate,
        isDeleted: { $ne: true },
      });

      if (!collision) {
        return candidate;
      }
    }
  } catch (err) {
    console.error(`Error getting next serial number: ${err.message}`);
    throw err;
  }
};

/**
 * Synchronise le compteur si un numéro manuel supérieur à seq a été enregistré.
 */
exports.syncSerialCounter = async (year, type, usedSerialNumber) => {
  const yearInt = parseInt(year, 10);
  const serialInt = parseInt(usedSerialNumber, 10);
  if (isNaN(yearInt) || isNaN(serialInt) || serialInt <= 0) return null;

  const normalizedType = normalizeDocumentType(type);
  const counterId = `${normalizedType}:${yearInt}`;

  return Counter.findOneAndUpdate(
    { _id: counterId },
    {
      $max: { seq: serialInt },
      $setOnInsert: { type: normalizedType, year: yearInt },
    },
    { new: true, upsert: true }
  );
};

/**
 * Create year and type folders if they don't exist
 * @param {string} folderPath - Full path to create
 * @returns {Promise<void>}
 */
exports.createYearFolder = async (folderPath) => {
  try {
    if (!fs.existsSync(folderPath)) {
      await fs.promises.mkdir(folderPath, { recursive: true });
      console.log(`Created directory: ${folderPath}`);
    }
  } catch (err) {
    console.error(`Error creating directory: ${err.message}`);
    throw err;
  }
};

const BACKEND_ROOT = path.resolve(__dirname, '..');
const PROJECT_ROOT = path.resolve(__dirname, '../..');

function isPathInsideRoot(candidatePath, rootPath) {
  const resolvedCandidate = path.resolve(candidatePath);
  const resolvedRoot = path.resolve(rootPath);
  return resolvedCandidate === resolvedRoot || resolvedCandidate.startsWith(resolvedRoot + path.sep);
}

/**
 * Resolve the shared root folder for courrier PDFs (DOCUMENT_PATH or backend/courrier)
 * and ensure the directory exists on disk.
 * @param {{ documentPath?: string, ensureDir?: boolean }} options
 * @returns {string} Absolute path to the courrier root directory
 */
function resolveCourrierRoot(options = {}) {
  const rawEnv = options.documentPath !== undefined ? options.documentPath : process.env.DOCUMENT_PATH;
  const trimmed = typeof rawEnv === 'string' ? rawEnv.trim() : '';

  let resolved;
  if (trimmed) {
    if (path.isAbsolute(trimmed)) {
      resolved = path.resolve(trimmed);
    } else {
      const normalizedRel = trimmed.replace(/\\/g, '/').replace(/^\.\//, '');
      if (normalizedRel === 'backend' || normalizedRel.startsWith('backend/')) {
        resolved = path.resolve(PROJECT_ROOT, normalizedRel);
      } else {
        const backendCandidate = path.resolve(BACKEND_ROOT, normalizedRel);
        const projectCandidate = path.resolve(PROJECT_ROOT, normalizedRel);
        resolved =
          !fs.existsSync(backendCandidate) && fs.existsSync(projectCandidate)
            ? projectCandidate
            : backendCandidate;
      }
    }
  } else {
    resolved = path.join(BACKEND_ROOT, 'courrier');
  }

  if (options.ensureDir !== false && !fs.existsSync(resolved)) {
    fs.mkdirSync(resolved, { recursive: true });
  }

  return resolved;
}

/**
 * Resolve a stored courrier file path (e.g. "courrier/2026/Incoming-Doc/1.pdf" or absolute)
 * safely against the active courrierRoot (with fallback to backend/courrier).
 * @param {string} inputPath
 * @param {{ documentPath?: string, backendRoot?: string, ensureDir?: boolean }} options
 * @returns {string | null}
 */
function resolveCourrierFilePath(inputPath, options = {}) {
  if (!inputPath || typeof inputPath !== 'string') return null;
  const trimmed = inputPath.trim();
  if (!trimmed || trimmed.includes('\0')) return null;

  const courrierRoot = resolveCourrierRoot({ ensureDir: false, ...options });
  const backendRoot = options.backendRoot ? path.resolve(options.backendRoot) : BACKEND_ROOT;

  if (path.isAbsolute(trimmed)) {
    return path.resolve(trimmed);
  }

  const cleanRel = trimmed.replace(/\\/g, '/').replace(/^\/+/, '');
  const candidates = [];

  const pushIfInside = (baseRoot, relSubPath) => {
    const candidate = path.resolve(baseRoot, relSubPath);
    if (isPathInsideRoot(candidate, baseRoot)) {
      candidates.push(candidate);
    }
  };

  if (cleanRel.startsWith('courrier/')) {
    pushIfInside(courrierRoot, cleanRel.slice('courrier/'.length));
    pushIfInside(backendRoot, cleanRel);
  } else if (cleanRel.startsWith('backend/courrier/')) {
    pushIfInside(courrierRoot, cleanRel.slice('backend/courrier/'.length));
    pushIfInside(PROJECT_ROOT, cleanRel);
  } else {
    pushIfInside(courrierRoot, cleanRel);
    pushIfInside(backendRoot, cleanRel);
  }

  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
        return candidate;
      }
    } catch (_) {}
  }

  return candidates[0] || null;
}

exports.isPathInsideRoot = isPathInsideRoot;
exports.resolveCourrierRoot = resolveCourrierRoot;
exports.resolveCourrierFilePath = resolveCourrierFilePath;

/**
 * Get the appropriate document path based on type and year
 * @param {string} type - Either 'incoming' or 'outgoing'
 * @param {number} year - The year for the document
 * @returns {string} The full path
 */
exports.getDocumentPath = (type, year) => {
  const docType = type === 'incoming' ? 'Incoming-Doc' : 'Outgoing-Doc';
  return path.join(resolveCourrierRoot(), `${year}`, docType);
};
