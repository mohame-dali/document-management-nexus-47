#!/usr/bin/env bash
# ==============================================================================
# deploy/ubuntu/deploy.sh
# Script de déploiement et mise à jour automatisée de DMS sur Ubuntu Server
# ==============================================================================
# Rôle (Idempotent) :
#   1. Charge /var/www/dms/.env (dont HTTP_PROXY/HTTPS_PROXY) et protège NO_PROXY local
#   2. Valide l'environnement via deploy/scripts/check-env.mjs
#   3. Exécute une sauvegarde pré-déploiement (backup-all.sh + copie dist.bak)
#   4. Installe/met à jour les dépendances ('npm ci' ou repli '--skip-npm-ci' + 'npm rebuild')
#   5. Compile le frontend Vite ou réutilise le build pré-compilé ('--prebuilt')
#   6. Recharge PM2 (ecosystem.config.cjs --update-env), attend /api/health,
#      puis exécute smoke-test.mjs — avec ROLLBACK AUTOMATIQUE en cas d'échec
#
# Utilisation :
#   bash deploy/ubuntu/deploy.sh [--prebuilt] [--skip-npm-ci] [--strict-security]
# ==============================================================================

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
APP_DIR="$(cd "${SCRIPT_DIR}/../.." && pwd)"

PREBUILT_DIST="${PREBUILT_DIST:-0}"
SKIP_NPM_CI="${SKIP_NPM_CI:-0}"
STRICT_SECURITY=""

for arg in "$@"; do
  case "${arg}" in
    --prebuilt)
      PREBUILT_DIST=1
      ;;
    --skip-npm-ci|--offline)
      SKIP_NPM_CI=1
      ;;
    --strict-security)
      STRICT_SECURITY="--strict-security"
      ;;
    -h|--help)
      echo "Usage: $0 [--prebuilt] [--skip-npm-ci] [--strict-security]"
      exit 0
      ;;
    *)
      echo "❌ Option inconnue : ${arg}" >&2
      exit 1
      ;;
  esac
done

printf '=%.0s' {1..78}; echo ""
echo "🚀 DMS — DÉPLOIEMENT DE PRODUCTION UBUNTU"
echo "  Répertoire de l'application : ${APP_DIR}"
echo "  Mode artefact pré-compilé   : $([ "${PREBUILT_DIST}" -eq 1 ] && echo 'OUI (--prebuilt)' || echo 'NON (build local serveur)')"
echo "  Mode dépendances NPM        : $([ "${SKIP_NPM_CI}" -eq 1 ] && echo 'OFFLINE (npm rebuild --offline)' || echo 'STANDARD (npm ci + rebuild)')"
echo "  Date & Heure                : $(date +'%Y-%m-%d %H:%M:%S')"
printf '=%.0s' {1..78}; echo ""

cd "${APP_DIR}"

# Sécurité PM2 : ne pas exécuter sous root si le compte système 'dms' existe
if [ "$(id -u)" -eq 0 ] && id "dms" >/dev/null 2>&1; then
  echo "❌ ERREUR : Ne pas exécuter deploy.sh en tant que root (cela créerait un démon PM2 root séparé)." >&2
  echo "   Relancez avec : sudo -u dms -H bash $0 $*" >&2
  exit 1
fi

# 1. Chargement unique du .env, gestion proxy et contrôle check-env.mjs
echo -e "\n[1/6] 🔍 Contrôle préalable de l'environnement..."
ENV_FILE=""
if [ -f "${APP_DIR}/.env" ]; then
  ENV_FILE="${APP_DIR}/.env"
  if [ -f "${APP_DIR}/backend/.env" ]; then
    echo "⚠️  AVERTISSEMENT : ${APP_DIR}/backend/.env existe et peut entrer en conflit avec ${APP_DIR}/.env."
    echo "    Supprimez backend/.env pour conserver un unique .env racine."
  fi
elif [ -f "${APP_DIR}/backend/.env" ]; then
  ENV_FILE="${APP_DIR}/backend/.env"
  echo "ℹ️  Fallback : utilisation de ${APP_DIR}/backend/.env (recommandé : unifier vers ${APP_DIR}/.env)."
else
  echo "❌ ERREUR : Fichier .env absent dans ${APP_DIR}." >&2
  echo "   Exécutez d'abord deploy/ubuntu/bootstrap-server.sh ou créez /var/www/dms/.env." >&2
  exit 1
fi

set -a
# shellcheck source=/dev/null
source "${ENV_FILE}"
set +a

# Toujours exclure le trafic loopback du proxy d'entreprise pour les tests locaux
LOCAL_NOPROXY="127.0.0.1,localhost"
if [ -n "${NO_PROXY:-}" ]; then
  export NO_PROXY="${LOCAL_NOPROXY},${NO_PROXY}"
else
  export NO_PROXY="${LOCAL_NOPROXY}"
fi
export no_proxy="${NO_PROXY}"

if [ -n "${HTTP_PROXY:-}" ] || [ -n "${HTTPS_PROXY:-}" ]; then
  echo "  🌐 Proxy détecté dans .env (trafic local exclu via NO_PROXY=${NO_PROXY})."
fi

APP_PORT="${PORT:-5000}"
TARGET_BACKUP_DIR="${BACKUP_DIR:-${BACKUP_PATH:-${BACKUP_ROOT:-/var/backups/dms}}}"

CHECK_ENV_DEFERRED=0
if [ -d "${APP_DIR}/node_modules/dotenv" ]; then
  node "${APP_DIR}/deploy/scripts/check-env.mjs"
else
  echo "  ℹ️  node_modules/dotenv absent (premier déploiement) : check-env.mjs sera exécuté après npm ci."
  CHECK_ENV_DEFERRED=1
fi

# 2. Sauvegarde de sécurité préalable
echo -e "\n[2/6] 📦 Sauvegarde préalable (${TARGET_BACKUP_DIR} + dist.bak)..."
if [ -f "${APP_DIR}/deploy/scripts/backup-all.sh" ]; then
  bash "${APP_DIR}/deploy/scripts/backup-all.sh" "${TARGET_BACKUP_DIR}" 14 || echo "⚠️ Sauvegarde préalable avec avertissement, poursuite du déploiement."
fi

if [ -d "${APP_DIR}/dist" ]; then
  # En mode --prebuilt, dist/ contient déjà le nouvel artefact synchronisé :
  # on ne crée dist.bak qu'à partir d'un build antérieur s'il n'existe pas encore,
  # ou avant de recompiler localement.
  if [ "${PREBUILT_DIST}" -eq 0 ] || [ ! -d "${APP_DIR}/dist.bak" ]; then
    rm -rf "${APP_DIR}/dist.bak"
    cp -a "${APP_DIR}/dist" "${APP_DIR}/dist.bak"
  fi
fi

# 3. Dépendances NPM (standard npm ci ou repli proxy 407)
echo -e "\n[3/6] 📥 Préparation des dépendances Node.js..."
if [ "${SKIP_NPM_CI}" -eq 1 ]; then
  if [ ! -d "${APP_DIR}/node_modules" ]; then
    echo "❌ ERREUR : --skip-npm-ci activé mais ${APP_DIR}/node_modules est absent !" >&2
    exit 1
  fi
  echo "  Exécution de 'npm rebuild --offline' sur node_modules synchronisé..."
  npm rebuild --offline
else
  if [ ! -f "${APP_DIR}/package-lock.json" ]; then
    echo "⚠️  package-lock.json absent : génération avant installation..."
    npm install --package-lock-only
  fi
  npm ci
fi

# Vérification rapide que tsx est exécutable
if [ ! -x "${APP_DIR}/node_modules/.bin/tsx" ]; then
  echo "❌ ERREUR : ./node_modules/.bin/tsx introuvable (requis par ecosystem.config.cjs)." >&2
  exit 1
fi

if [ "${CHECK_ENV_DEFERRED}" -eq 1 ]; then
  echo "  🔍 Exécution différée de check-env.mjs après installation des dépendances..."
  node "${APP_DIR}/deploy/scripts/check-env.mjs"
fi

# 4. Artefact Frontend Vite (pré-compilé depuis dev ou build serveur)
echo -e "\n[4/6] 🏗️  Préparation du frontend Vite React (dist/)..."
if [ "${PREBUILT_DIST}" -eq 1 ]; then
  if [ ! -f "${APP_DIR}/dist/index.html" ]; then
    echo "❌ ERREUR : --prebuilt spécifié mais ${APP_DIR}/dist/index.html est introuvable !" >&2
    exit 1
  fi
  echo "  ✅ Artefact pré-compilé dist/index.html détecté — aucune recompilation sur le serveur."
else
  echo "  Compilation locale sur le serveur (npm run build)..."
  npm run build
fi

# 5. Démarrage ou Rechargement PM2 sans interruption
echo -e "\n[5/6] 🔄 Rechargement du service dms-backend sous PM2..."
if pm2 describe dms-backend >/dev/null 2>&1; then
  echo "  Rechargement de l'instance existante (pm2 reload --update-env)..."
  pm2 reload "${APP_DIR}/ecosystem.config.cjs" --update-env
else
  echo "  Démarrage initial sous PM2..."
  pm2 start "${APP_DIR}/ecosystem.config.cjs"
fi
pm2 save

# Attente active de disponibilité /api/health (max 30s)
echo "  Attente de disponibilité de http://127.0.0.1:${APP_PORT}/api/health..."
HEALTH_OK=0
for _ in $(seq 1 30); do
  if curl --noproxy '*' -sf "http://127.0.0.1:${APP_PORT}/api/health" >/dev/null 2>&1; then
    HEALTH_OK=1
    break
  fi
  sleep 1
done

if [ "${HEALTH_OK}" -ne 1 ]; then
  echo "❌ ERREUR : /api/health ne répond pas après 30 secondes." >&2
  bash "${APP_DIR}/deploy/ubuntu/rollback.sh"
  exit 1
fi

# 6. Exécution du Smoke Test Post-Déploiement
echo -e "\n[6/6] 🧪 Exécution de la suite de validation (smoke-test sur port ${APP_PORT})..."
set +e
node "${APP_DIR}/deploy/scripts/smoke-test.mjs" "http://127.0.0.1:${APP_PORT}" ${STRICT_SECURITY}
TEST_EXIT_CODE=$?
set -e

if [ "${TEST_EXIT_CODE}" -ne 0 ]; then
  echo -e "\n🚨 ALERTE CRITIQUE : Échec du Smoke Test après déploiement !" >&2
  echo "   Déclenchement immédiat de la procédure de ROLLBACK..." >&2
  bash "${APP_DIR}/deploy/ubuntu/rollback.sh"
  exit 1
fi

echo ""
printf '=%.0s' {1..78}; echo ""
echo "🎉 DÉPLOIEMENT ACHEVÉ AVEC SUCCÈS SUR UBUNTU !"
printf '=%.0s' {1..78}; echo ""
