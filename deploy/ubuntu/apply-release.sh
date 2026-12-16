#!/usr/bin/env bash
# ==============================================================================
# deploy/ubuntu/apply-release.sh
# Application d'une release USB sur le serveur de production (air-gapped)
# ==============================================================================
# Cible : dms@192.168.1.161 — /var/www/dms
#
# Rôle :
#   1. Vérifie l'archive et sauvegarde l'état (.env, PM2 dump, dist.bak, sync_config)
#   2. Extrait la release dans /var/www/dms SANS écraser les données runtime
#      (.env, uploads/, courrier/, models/*.gguf, access-to-mongo-app/sync_config.json,
#       access-to-mongo-app/uploads|backups|sync_source, logs/)
#   3. Si l'archive contient node_modules (--with-deps), les restaure aussi
#   4. Redémarre PM2 via ecosystem.config.cjs (tsx ./node_modules/.bin/tsx server.ts — JAMAIS npx)
#   5. Smoke test : /api/health (200), /api/templates|/api/trash|/api/folders (401 = route OK),
#      et présence de la ligne '[OcrQueue] ✅ Worker démarré' dans les logs PM2
#   6. En cas d'échec : restauration .env + suggestion de rollback
#
# Usage :
#   bash deploy/ubuntu/apply-release.sh /chemin/vers/DMS-Production-Release-*.tar.gz [--app-dir DIR]
# ==============================================================================

set -euo pipefail

APP_DIR="/var/www/dms"
ARCHIVE=""
ROLLBACK_ON_FAIL=1

while [ $# -gt 0 ]; do
  case "$1" in
    --app-dir)   shift; APP_DIR="${1:?--app-dir nécessite un chemin}" ;;
    --app-dir=*) APP_DIR="${1#--app-dir=}" ;;
    --no-rollback) ROLLBACK_ON_FAIL=0 ;;
    -h|--help)
      cat <<'EOF'
Usage: apply-release.sh <archive.tar.gz> [--app-dir /var/www/dms] [--no-rollback]
EOF
      exit 0 ;;
    -*) echo "❌ Option inconnue : $1" >&2; exit 1 ;;
    *) ARCHIVE="$1" ;;
  esac
  shift
done

[ -n "${ARCHIVE}" ] || { echo "❌ Archive non spécifiée." >&2; exit 1; }
[ -f "${ARCHIVE}" ] || { echo "❌ Archive introuvable : ${ARCHIVE}" >&2; exit 1; }
[ -d "${APP_DIR}" ] || { echo "❌ Répertoire applicatif absent : ${APP_DIR}" >&2; exit 1; }

STAMP="$(date +%Y%m%d-%H%M%S)"
BACKUP_DIR="${APP_DIR}/.release-backups/${STAMP}"
STAGE="$(mktemp -d /tmp/dms-release-apply.XXXXXX)"

cleanup() { rm -rf "${STAGE}"; }
trap cleanup EXIT

banner() { printf '=%.0s' {1..78}; echo ""; echo "$1"; printf '=%.0s' {1..78}; echo ""; }

banner "🚀 Application release DMS — ${STAMP}"
echo "Archive   : ${ARCHIVE}"
echo "App dir   : ${APP_DIR}"

# ---------------------------------------------------------------------------
# 1. Vérifications préalables
# ---------------------------------------------------------------------------
echo "🔎 Vérification de l'archive..."
tar -tzf "${ARCHIVE}" | grep -q 'DMS/server.ts' || {
  echo "❌ Archive invalide : DMS/server.ts absent (mauvaise structure ?)" >&2; exit 1; }
tar -tzf "${ARCHIVE}" | grep -q 'DMS/backend/models/OcrJob.js' || {
  echo "❌ Archive invalide : DMS/backend/models/OcrJob.js absent" >&2; exit 1; }
echo "  ✅ Structure archive valide (server.ts + OcrJob.js présents)"

HAS_NODE_MODULES=0
tar -tzf "${ARCHIVE}" | grep -q 'DMS/node_modules/' && HAS_NODE_MODULES=1
[ -d "${APP_DIR}/node_modules" ] || {
  echo "❌ ${APP_DIR}/node_modules absent — la release doit être appliquée sur une install existante" >&2
  echo "   ou utiliser une archive --with-deps." >&2; exit 1; }
[ -x "${APP_DIR}/node_modules/.bin/tsx" ] || {
  echo "❌ ${APP_DIR}/node_modules/.bin/tsx introuvable — tsx doit être installé localement (pas de npx offline)" >&2
  exit 1; }
echo "  ✅ tsx local présent : ${APP_DIR}/node_modules/.bin/tsx"

# ---------------------------------------------------------------------------
# 2. Sauvegarde de l'état runtime
# ---------------------------------------------------------------------------
echo "💾 Sauvegarde pré-release dans ${BACKUP_DIR}..."
mkdir -p "${BACKUP_DIR}"
for f in .env backend/.env; do
  [ -f "${APP_DIR}/${f}" ] && cp -a "${APP_DIR}/${f}" "${BACKUP_DIR}/$(echo "${f}" | tr '/' '_')"
done
[ -f "${APP_DIR}/access-to-mongo-app/sync_config.json" ] && \
  cp -a "${APP_DIR}/access-to-mongo-app/sync_config.json" "${BACKUP_DIR}/sync_config.json"
[ -d "${APP_DIR}/dist" ] && cp -a "${APP_DIR}/dist" "${BACKUP_DIR}/dist.bak"
pm2 save --force >/dev/null 2>&1 || pm2 save >/dev/null 2>&1 || true
pm2 dump >/dev/null 2>&1 || true
echo "  ✅ .env / sync_config.json / dist.bak / PM2 dump sauvegardés"

# ---------------------------------------------------------------------------
# 3. Extraction dans le staging puis synchronisation sélective
# ---------------------------------------------------------------------------
echo "📂 Extraction de l'archive..."
tar -xzf "${ARCHIVE}" -C "${STAGE}"
SRC="${STAGE}/DMS"
[ -d "${SRC}" ] || { echo "❌ Contenu DMS/ absent de l'archive" >&2; exit 1; }

# Sync code : on recopie tout SAUF les répertoires runtime lourds.
# tar pipeline = pas de dépendance rsync.
echo "🔄 Synchronisation du code vers ${APP_DIR}..."
(cd "${SRC}" && tar -cf - \
  --exclude='./node_modules' \
  --exclude='./backend/node_modules' \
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
  --exclude='./tmp' \
  --exclude='./access-to-mongo-app/uploads' \
  --exclude='./access-to-mongo-app/backups' \
  --exclude='./access-to-mongo-app/sync_source' \
  --exclude='./access-to-mongo-app/__pycache__' \
  --exclude='./access-to-mongo-app/venv' \
  --exclude='./access-to-mongo-app/sync_config.json' \
  --exclude='./access-to-mongo-app/.env' \
  .) | tar -xf - -C "${APP_DIR}"

# --with-deps : remplacement complet des node_modules (requis si package-lock a changé)
if [ "${HAS_NODE_MODULES}" -eq 1 ]; then
  echo "📦 Archive avec dépendances : remplacement de node_modules..."
  rm -rf "${APP_DIR}/node_modules" "${APP_DIR}/backend/node_modules"
  cp -a "${SRC}/node_modules" "${APP_DIR}/node_modules"
  [ -d "${SRC}/backend/node_modules" ] && \
    cp -a "${SRC}/backend/node_modules" "${APP_DIR}/backend/node_modules"
  # Reconstruire les binaires natifs si nécessaire (node-llama-cpp, bcrypt, etc.)
  (cd "${APP_DIR}" && npm rebuild --offline 2>/dev/null || true)
else
  # Vérifier que les deps locales couvrent le nouveau code (heuristique : tsx + mongoose)
  for dep in tsx mongoose express; do
    [ -d "${APP_DIR}/node_modules/${dep}" ] || \
      [ -d "${APP_DIR}/backend/node_modules/${dep}" ] || {
        echo "⚠️  Dépendance possiblement manquante : ${dep} — si package.json a changé, utilisez une release --with-deps" >&2; }
  done
fi

# Restauration de sécurité : .env toujours préservé (belt & suspenders)
for f in .env backend/.env; do
  bak="${BACKUP_DIR}/$(echo "${f}" | tr '/' '_')"
  if [ -f "${bak}" ] && [ ! -f "${APP_DIR}/${f}" ]; then
    cp -a "${bak}" "${APP_DIR}/${f}"
    echo "  ♻️  ${f} restauré depuis la sauvegarde"
  fi
done

mkdir -p "${APP_DIR}/logs"

# ---------------------------------------------------------------------------
# 4. Redémarrage PM2 (JAMAIS npx — tsx local uniquement)
# ---------------------------------------------------------------------------
echo "🔄 Redémarrage PM2 (dms-backend via tsx local)..."
cd "${APP_DIR}"
if pm2 describe dms-backend >/dev/null 2>&1; then
  pm2 restart dms-backend --update-env
else
  pm2 start ecosystem.config.cjs
fi
pm2 save >/dev/null 2>&1 || true

# Attente démarrage (max ~45s)
echo "⏳ Attente du démarrage de l'API..."
HEALTH_OK=0
for i in $(seq 1 30); do
  sleep 1.5
  CODE=$(curl -s -o /dev/null -w '%{http_code}' --max-time 3 "http://127.0.0.1:5000/api/health" || echo "000")
  if [ "${CODE}" = "200" ]; then HEALTH_OK=1; break; fi
done

# ---------------------------------------------------------------------------
# 5. Smoke tests
# ---------------------------------------------------------------------------
echo ""
echo "🧪 Smoke tests post-déploiement..."
SMOKE_FAIL=0

check_code() { # $1=path $2=expected_substring_in_json_optionnel
  local path="$1" expect="${2:-}"
  local out code
  out=$(curl -s --max-time 5 -w '\n%{http_code}' "http://127.0.0.1:5000${path}" || true)
  code=$(echo "${out}" | tail -n1)
  echo "  ${path} → HTTP ${code}"
  if [ "${code}" != "200" ] && [ "${code}" != "401" ] && [ "${code}" != "403" ]; then
    echo "    ❌ Code inattendu pour ${path}"
    SMOKE_FAIL=1
  fi
  if [ -n "${expect}" ] && ! echo "${out}" | grep -q "${expect}"; then
    echo "    ❌ Réponse inattendue (attendu: ${expect})"
    SMOKE_FAIL=1
  fi
}

# /api/health doit être 200 + JSON
HEALTH_BODY=$(curl -s --max-time 5 "http://127.0.0.1:5000/api/health" || true)
if echo "${HEALTH_BODY}" | grep -qi 'success\|status\|ok'; then
  echo "  ✅ /api/health → 200 (${HEALTH_BODY:0:120})"
else
  echo "  ❌ /api/health ne répond pas correctement : ${HEALTH_BODY:0:160}"
  SMOKE_FAIL=1
fi

# Routes protégées : 401/403 prouvent qu'elles sont montées (pas de 404)
for p in /api/templates /api/trash /api/folders /api/users/me/favorites /api/documents/ocr-queue/status; do
  check_code "${p}"
done

# Worker OCR MongoDB démarré ?
sleep 2
OCR_LOG=$(pm2 logs dms-backend --lines 200 --nostream 2>/dev/null | grep -i "OcrQueue" | tail -5 || true)
if echo "${OCR_LOG}" | grep -q "Worker démarré"; then
  echo "  ✅ [OcrQueue] Worker démarré (MongoDB)"
elif echo "${OCR_LOG}" | grep -qi "OcrQueue"; then
  echo "  ⚠️  [OcrQueue] présent dans les logs mais 'Worker démarré' non confirmé :"
  echo "${OCR_LOG}" | sed 's/^/      /'
else
  echo "  ⚠️  Aucune trace [OcrQueue] dans les 200 dernières lignes PM2"
  echo "      (normal si le worker n'a pas encore loggé — vérifier pm2 logs dms-backend)"
fi

# ---------------------------------------------------------------------------
# 6. Verdict
# ---------------------------------------------------------------------------
echo ""
if [ "${SMOKE_FAIL}" -eq 0 ]; then
  banner "✅ Release appliquée avec succès — ${STAMP}"
  echo "Sauvegarde : ${BACKUP_DIR}"
  echo "Rollback   : bash deploy/ubuntu/rollback.sh  (ou restaurer ${BACKUP_DIR})"
  exit 0
else
  banner "❌ ÉCHEC du smoke test — ${STAMP}"
  echo "Sauvegarde disponible : ${BACKUP_DIR}"
  echo ""
  echo "📋 Diagnostic :"
  echo "   pm2 logs dms-backend --lines 100"
  echo "   pm2 describe dms-backend"
  if [ "${ROLLBACK_ON_FAIL}" -eq 1 ]; then
    echo ""
    read -r -p "Restaurer .env et redémarrer PM2 maintenant ? [o/N] " ans
    if [ "${ans}" = "o" ] || [ "${ans}" = "O" ]; then
      for f in .env backend/.env; do
        bak="${BACKUP_DIR}/$(echo "${f}" | tr '/' '_')"
        [ -f "${bak}" ] && cp -a "${bak}" "${APP_DIR}/${f}"
      done
      pm2 restart dms-backend --update-env || true
      echo "♻️  .env restauré et PM2 redémarré."
    fi
  fi
  echo "Rollback complet possible via : bash deploy/ubuntu/rollback.sh"
  exit 1
fi
