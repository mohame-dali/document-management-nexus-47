#!/usr/bin/env node
/**
 * ==============================================================================
 * deploy/scripts/pre-deploy-check.mjs
 * Contrôle préalable de conformité avant déploiement (poste de développement)
 * ==============================================================================
 * Rôle :
 *   1. Détecte toute signature de hook Mongoose incompatible avec Mongoose 9.x
 *      dans backend/models/** (ex. pre('save', async function(next)) ou function(next))
 *   2. Vérifie la présence et la validité de package-lock.json
 *   3. Vérifie la validité du build frontend dist/index.html (sauf --skip-build-check)
 *   4. Vérifie l'absence de secrets en dur dans le code source et dans dist/
 *
 * Utilisation :
 *   node deploy/scripts/pre-deploy-check.mjs [--skip-build-check]
 *
 * Codes de sortie :
 *   0 = Prêt pour la synchronisation vers la production
 *   1 = Anomalie bloquante détectée
 * ==============================================================================
 */

import fs from 'fs';
import path from 'path';

const args = process.argv.slice(2);
const skipBuildCheck = args.includes('--skip-build-check');
const rootDir = process.cwd();

let errors = 0;
let warnings = 0;

function logOk(msg) {
  console.log(`  ✅ ${msg}`);
}
function logWarn(msg) {
  warnings += 1;
  console.warn(`  ⚠️  ${msg}`);
}
function logErr(msg) {
  errors += 1;
  console.error(`  ❌ ${msg}`);
}

function walkFiles(dir, { extensions = null, ignoreDirs = new Set() } = {}) {
  const results = [];
  if (!fs.existsSync(dir)) return results;

  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (ignoreDirs.has(entry.name)) continue;
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(fullPath, { extensions, ignoreDirs }));
    } else if (entry.isFile()) {
      if (!extensions || extensions.some((ext) => entry.name.endsWith(ext))) {
        results.push(fullPath);
      }
    }
  }
  return results;
}

console.log('═'.repeat(78));
console.log('🛡️  DMS — CONTRÔLE PRÉ-DÉPLOIEMENT (BUILD ONCE, DEPLOY ANYWHERE)');
console.log(`📂 Répertoire analysé : ${rootDir}`);
console.log('═'.repeat(78));

// 1. Vérification compatibilité hooks Mongoose 9.x dans backend/models/
console.log('\n[1/4] 🧬 Audit compatibilité Mongoose 9.x (backend/models/**/*.js)...');
const modelsDir = path.join(rootDir, 'backend', 'models');
const modelFiles = walkFiles(modelsDir, { extensions: ['.js', '.mjs', '.cjs'] });

if (modelFiles.length === 0) {
  logErr(`Aucun fichier modèle trouvé dans ${modelsDir}`);
} else {
  const hookPatterns = [
    {
      label: "hook async avec paramètre 'next' (TypeError sous Mongoose 9)",
      regex: /\.(pre|post)\(\s*['"`][^'"`]+['"`]\s*,\s*async\s+(?:function\s*\(\s*next\b|\(\s*next\b)/,
    },
    {
      label: "hook pre(...) déclarant le callback 'next' (supprimé sous Mongoose 9)",
      regex: /\.pre\(\s*['"`][^'"`]+['"`]\s*,\s*(?:async\s+)?(?:function\s*\(\s*next\b|\(\s*next\b)/,
    },
    {
      label: "appel explicite à next() dans un fichier modèle",
      regex: /\bnext\s*\(/,
    },
  ];

  let modelIssues = 0;
  for (const file of modelFiles) {
    const rel = path.relative(rootDir, file);
    const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
    lines.forEach((line, idx) => {
      const trimmed = line.trim();
      if (trimmed.startsWith('//') || trimmed.startsWith('*')) return;
      for (const pattern of hookPatterns) {
        if (pattern.regex.test(line)) {
          logErr(`${rel}:${idx + 1} — ${pattern.label} : "${trimmed}"`);
          modelIssues += 1;
          break;
        }
      }
    });
  }

  if (modelIssues === 0) {
    logOk(`${modelFiles.length} fichier(s) modèle(s) conforme(s) Mongoose 9.x (aucun callback next()).`);
  }
}

// 2. Vérification de package-lock.json
console.log('\n[2/4] 📦 Contrôle de package-lock.json...');
const lockPath = path.join(rootDir, 'package-lock.json');
if (!fs.existsSync(lockPath)) {
  logErr("package-lock.json absent à la racine (requis pour 'npm ci' reproductible).");
} else {
  try {
    const lockStats = fs.statSync(lockPath);
    const lockJson = JSON.parse(fs.readFileSync(lockPath, 'utf8'));
    if (!lockJson.lockfileVersion || lockStats.size < 1024) {
      logErr('package-lock.json invalide ou incomplet.');
    } else {
      logOk(`package-lock.json présent (lockfileVersion=${lockJson.lockfileVersion}, ${(lockStats.size / 1024).toFixed(1)} Ko).`);
    }
  } catch (err) {
    logErr(`package-lock.json illisible (JSON invalide) : ${err.message}`);
  }
}

// 3. Vérification du build frontend dist/index.html
console.log('\n[3/4] 🏗️  Contrôle du build frontend (dist/index.html)...');
if (skipBuildCheck) {
  logWarn('Contrôle dist/index.html ignoré (--skip-build-check activé).');
} else {
  const distDir = path.join(rootDir, 'dist');
  const distIndex = path.join(distDir, 'index.html');
  const distAssets = path.join(distDir, 'assets');

  if (!fs.existsSync(distIndex)) {
    logErr("dist/index.html absent. Exécutez 'npm run build' avant le déploiement.");
  } else {
    const html = fs.readFileSync(distIndex, 'utf8');
    const hasRoot = html.includes('id="root"') || html.includes("id='root'");
    const hasScript = html.includes('<script');
    if (!hasRoot || !hasScript) {
      logErr('dist/index.html semble corrompu (balise #root ou <script> manquante).');
    } else if (!fs.existsSync(distAssets) || fs.readdirSync(distAssets).length === 0) {
      logErr('dist/assets est absent ou vide.');
    } else {
      const assetCount = fs.readdirSync(distAssets).length;
      logOk(`dist/index.html valide (${assetCount} fichier(s) dans dist/assets).`);
    }
  }

  // S'assurer qu'aucun fichier .env n'a été copié dans dist/
  for (const envName of ['.env', '.env.production', '.env.local']) {
    if (fs.existsSync(path.join(distDir, envName))) {
      logErr(`Fichier sensible détecté dans le répertoire public dist/${envName} !`);
    }
  }
}

// 4. Scan de sécurité : absence de secrets en dur dans le code source
console.log('\n[4/4] 🔐 Recherche de secrets codés en dur dans le code...');
const scanTargets = ['src', 'backend', 'deploy', 'scripts', 'server.ts', 'ecosystem.config.cjs'];
const ignoreDirs = new Set(['node_modules', 'dist', 'dist.bak', '.git', 'tests', 'courrier', 'uploads', 'models', 'logs', 'backups']);
const secretRules = [
  {
    name: 'Clé privée PEM intégrée',
    regex: /-----BEGIN (?:RSA |EC |DSA |OPENSSH )?PRIVATE KEY-----/,
  },
  {
    name: 'URI MongoDB contenant un mot de passe en clair',
    regex: /mongodb(?:\+srv)?:\/\/[^'"`\s/:<>]+:[^'"`\s/@<>]+@(?!127\.0\.0\.1.*<)/,
  },
  {
    name: 'Clé API Google (AIza...)',
    regex: /AIza[0-9A-Za-z_-]{35}/,
  },
  {
    name: 'Clé secrète Stripe (sk_live_...)',
    regex: /sk_live_[0-9a-zA-Z]{16,}/,
  },
  {
    name: 'Jeton GitHub (ghp_...)',
    regex: /ghp_[0-9a-zA-Z]{36}/,
  },
  {
    name: 'Clé AWS Access Key (AKIA...)',
    regex: /AKIA[0-9A-Z]{16}/,
  },
];

let filesToScan = [];
for (const target of scanTargets) {
  const full = path.join(rootDir, target);
  if (!fs.existsSync(full)) continue;
  const stat = fs.statSync(full);
  if (stat.isDirectory()) {
    filesToScan.push(
      ...walkFiles(full, {
        extensions: ['.js', '.mjs', '.cjs', '.ts', '.tsx', '.sh', '.ps1', '.json', '.conf'],
        ignoreDirs,
      })
    );
  } else if (stat.isFile()) {
    filesToScan.push(full);
  }
}

let secretHits = 0;
for (const file of filesToScan) {
  const rel = path.relative(rootDir, file);
  // Ne pas scanner ce script lui-même sur ses motifs regex
  if (rel === path.join('deploy', 'scripts', 'pre-deploy-check.mjs')) continue;
  const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
  lines.forEach((line, idx) => {
    for (const rule of secretRules) {
      if (rule.regex.test(line)) {
        // Tolérer les exemples génériques documentés avec placeholders ou variables shell/env (${VAR})
        if (
          line.includes('<MOT_DE_PASSE') ||
          line.includes('<ADMIN_PWD') ||
          line.includes('<APP_PWD') ||
          line.includes('CHANGE_ME') ||
          /mongodb(?:\+srv)?:\/\/[^'"`\s/:]+:\$\{[A-Za-z0-9_.]+\}@/.test(line)
        ) {
          continue;
        }
        logErr(`${rel}:${idx + 1} — ${rule.name} détectée`);
        secretHits += 1;
      }
    }
  });
}

if (secretHits === 0) {
  logOk(`${filesToScan.length} fichier(s) analysé(s) : aucun secret critique en dur détecté.`);
}

// Bilan
console.log('\n' + '═'.repeat(78));
if (errors > 0) {
  console.error(`❌ ÉCHEC DU PRÉ-CONTRÔLE : ${errors} erreur(s) bloquante(s), ${warnings} avertissement(s).`);
  console.log('═'.repeat(78) + '\n');
  process.exit(1);
}
console.log(`✅ PRÉ-CONTRÔLE RÉUSSI (${warnings} avertissement(s)) — Dépôt prêt pour le déploiement.`);
console.log('═'.repeat(78) + '\n');
process.exit(0);
