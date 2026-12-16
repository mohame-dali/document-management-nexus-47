#!/usr/bin/env bash
# ==============================================================================
# deploy/ubuntu/pack-usb-release.sh
# Packaging de release production "air-gapped" (clé USB) depuis le poste dev
# ==============================================================================
# Rôle :
#   1. Vérifie le code (tsc --noEmit) et compile le frontend (npm run build)
#   2. Vérifie la présence des fichiers runtime critiques (server.ts,
#      backend/models/OcrJob.js, routes, jobs, ecosystem, dist/, ...)
#   3. Produit DMS-Production-Release-YYYYMMDD[-HHMMSS].tar.gz à copier sur USB
#
# IMPORTANT : l'archive NE CONTIENT JAMAIS :
#   .env / backend/.env / uploads/ / courrier/ / backend/courrier/ (7+ Go de PDF) /
#   models/*.gguf / venv/ / logs/ / .git / node_modules (sauf --with-deps) /
#   access-to-mongo-app/{uploads,backups,sync_source,sync_config.json,
#   __pycache__} / fichiers temporaires
#
# Usage :
#   bash deploy/ubuntu/pack-usb-release.sh [--with-deps] [--skip-build] [--out DIR]
# ==============================================================================

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "${SCRIPT_DIR}/../.." && pwd)"
cd "${ROOT}"

WITH_DEPS=0
SKIP_BUILD=0
OUT_DIR="${ROOT}/release-out"

while [ $# -gt 0 ]; do
  case "$1" in
    --with-deps)   WITH_DEPS=1 ;;
    --skip-build)  SKIP_BUILD=1 ;;
    --out)
      shift
      OUT_DIR="${1:?--out nécessite un répertoire}"
      ;;
    --out=*)       OUT_DIR="${1#--out=}" ;;
    -h|--help)
      echo "Usage: $0 [--with-deps] [--skip-build] [--out DIR]"
      exit 0 ;;
    *) echo "❌ Option inconnue : $1" >&2; exit 1 ;;
  esac
  shift
done

STAMP="$(date +%Y%m%d-%H%M%S)"
PKG_NAME="DMS-Production-Release-${STAMP}"
STAGE="$(mktemp -d /tmp/${PKG_NAME}.XXXXXX)"
ARCHIVE="${OUT_DIR}/${PKG_NAME}.tar.gz"

cleanup() { rm -rf "${STAGE}"; }
trap cleanup EXIT

printf '=%.0s' {1..78}; echo ""
echo "📦 DMS USB Release Packaging — ${STAMP}"
printf '=%.0s' {1..78}; echo ""

# ---------------------------------------------------------------------------
# 1. Typecheck + build frontend
# ---------------------------------------------------------------------------
if [ "${SKIP_BUILD}" -eq 0 ]; then
  echo "🔎 Typecheck (tsc --noEmit)..."
  npx tsc --noEmit
  echo "🏗️  Build frontend (npm run build)..."
  npm run build
else
  echo "⏩ --skip-build : vérification de dist/ existant uniquement"
  [ -f dist/index.html ] || { echo "❌ dist/index.html absent — lancez npm run build"; exit 1; }
fi

# ---------------------------------------------------------------------------
# 2. Vérification des fichiers runtime critiques
# ---------------------------------------------------------------------------
echo "🧾 Vérification des fichiers requis..."
REQUIRED_FILES=(
  "server.ts"
  "package.json"
  "package-lock.json"
  "ecosystem.config.cjs"
  "vite.config.ts"
  "index.html"
  "tsconfig.json"
  "backend/config/db.js"
  "backend/server.js"
  "backend/models/OcrJob.js"
  "backend/models/User.js"
  "backend/models/IncomingDocument.js"
  "backend/models/OutgoingDocument.js"
  "backend/routes/adminRoutes.js"
  "backend/routes/accessMigration.js"
  "backend/routes/documentOcrQueue.js"
  "backend/routes/users.js"
  "backend/routes/departments.js"
  "backend/jobs/ocrQueue.js"
  "backend/jobs/ocrProcessor.js"
  "backend/services/documentProcessingQueue.js"
  "backend/middleware/auth.js"
  "backend/middleware/upload.js"
  "dist/index.html"
  "deploy/ubuntu/dms.nginx.conf"
  "access-to-mongo-app/app.py"
  "access-to-mongo-app/requirements.txt"
)

MISSING=0
for f in "${REQUIRED_FILES[@]}"; do
  if [ ! -f "${f}" ]; then
    echo "  ❌ MANQUANT : ${f}"
    MISSING=1
  fi
done

# Répertoires backend requis (routes/models/jobs/utils/controllers/services/sockets)
for d in backend/models backend/routes backend/jobs backend/utils backend/controllers backend/services backend/sockets backend/middleware backend/config; do
  if [ ! -d "${d}" ]; then
    echo "  ❌ DOSSIER MANQUANT : ${d}/"
    MISSING=1
  fi
done

# node-llama-cpp / bindings natifs : avertissement si absents (modèles GGUF optionnels)
if [ ! -d "models" ] || ! ls models/*.gguf >/dev/null 2>&1; then
  echo "  ⚠️  models/*.gguf absent — l'IA locale sera désactivée sur la cible"
fi

if [ "${MISSING}" -ne 0 ]; then
  echo "❌ Fichiers requis manquants — packaging annulé."
  exit 1
fi

# Dépendances : node_modules racine (obligatoire pour tsx + backend via résolution montante)
if [ ! -x "node_modules/.bin/tsx" ]; then
  echo "❌ node_modules/.bin/tsx introuvable — lancez 'npm ci' d'abord."
  exit 1
fi
echo "  ✅ node_modules/.bin/tsx présent"

# backend/node_modules : requis pour reproduire exactement l'environnement dev
# (attention : la résolution Node depuis backend/ utilise backend/node_modules EN PREMIER —
#  le doublon mongoose 8.x vs 9.x racine doit être préservé pour la parité dev/prod).
if [ -d "backend/node_modules" ]; then
  echo "  ✅ backend/node_modules détecté (sera inclus seulement avec --with-deps)"
else
  echo "  ℹ️  backend/node_modules absent localement — backend/* résoudra via node_modules racine"
fi

# ---------------------------------------------------------------------------
# 3. Copie en staging avec exclusions strictes
# ---------------------------------------------------------------------------
echo "📂 Copie vers staging (${STAGE})..."
mkdir -p "${STAGE}/DMS"

# Liste noire : fichiers/dossiers runtime et lourds JAMAIS embarqués
tar -cf - \
  --exclude='./.git' \
  --exclude='./node_modules' \
  --exclude='./backend/node_modules' \
  --exclude='./dist' \
  --exclude='./.env' \
  --exclude='./backend/.env' \
  --exclude='./.env.*' \
  --exclude='./backend/.env.*' \
  --exclude='./uploads' \
  --exclude='./backend/uploads' \
  --exclude='./courrier' \
  --exclude='./backend/courrier' \
  --exclude='./venv' \
  --exclude='./models/*.gguf' \
  --exclude='./logs' \
  --exclude='./release-out' \
  --exclude='./tmp' \
  --exclude='./access-to-mongo-app/uploads' \
  --exclude='./access-to-mongo-app/backups' \
  --exclude='./access-to-mongo-app/sync_source' \
  --exclude='./access-to-mongo-app/__pycache__' \
  --exclude='./access-to-mongo-app/venv' \
  --exclude='./access-to-mongo-app/sync_config.json' \
  --exclude='./access-to-mongo-app/.env' \
  --exclude='*.log' \
  --exclude='./.DS_Store' \
  . | tar -xf - -C "${STAGE}/DMS"

# dist/ : build frais TOUJOURS inclus (jamais de dist périmé)
mkdir -p "${STAGE}/DMS/dist"
cp -a dist/. "${STAGE}/DMS/dist/"

# --with-deps : bundle node_modules quand package-lock.json a changé
if [ "${WITH_DEPS}" -eq 1 ]; then
  echo "📦 --with-deps : copie de node_modules (peut prendre plusieurs minutes)..."
  mkdir -p "${STAGE}/DMS/node_modules"
  cp -a node_modules/. "${STAGE}/DMS/node_modules/"
  if [ -d "backend/node_modules" ]; then
    mkdir -p "${STAGE}/DMS/backend/node_modules"
    cp -a backend/node_modules/. "${STAGE}/DMS/backend/node_modules/"
  fi
fi

# Fichier manifeste
cat > "${STAGE}/DMS/RELEASE-MANIFEST.txt" <<EOF
DMS Production Release — ${STAMP}
=================================
Packed on : $(hostname) — $(date -Is)
Commit    : $(git rev-parse --short HEAD 2>/dev/null || echo 'n/a')
Branch    : $(git rev-parse --abbrev-ref HEAD 2>/dev/null || echo 'n/a')
With deps : $([ "${WITH_DEPS}" -eq 1 ] && echo 'yes (node_modules + backend/node_modules)' || echo 'no')
Build     : vite $(node -e "console.log(require('./node_modules/vite/package.json').version)" 2>/dev/null || echo '?')
EOF

# ---------------------------------------------------------------------------
# 4. Archivage
# ---------------------------------------------------------------------------
mkdir -p "${OUT_DIR}"
echo "🗜️  Création de ${ARCHIVE}..."
tar -czf "${ARCHIVE}" -C "${STAGE}" DMS

SIZE_MB=$(du -m "${ARCHIVE}" | cut -f1)
echo ""
echo "✅ Release prête : ${ARCHIVE} (${SIZE_MB} Mo)"
echo ""
echo "📋 Prochaines étapes sur le poste déconnecté :"
echo "   1. Copier l'archive sur clé USB"
echo "   2. Sur 192.168.1.161 : bash deploy/ubuntu/apply-release.sh /chemin/vers/${PKG_NAME}.tar.gz"
echo ""
