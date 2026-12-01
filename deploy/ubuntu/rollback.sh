#!/usr/bin/env bash
# ==============================================================================
# deploy/ubuntu/rollback.sh
# Procédure de retour arrière (Rollback) d'urgence pour Ubuntu Server
# ==============================================================================
# Rôle :
#   1. Charge .env et protège NO_PROXY pour les requêtes locales
#   2. Restaure le dossier 'dist' précédent depuis 'dist.bak' si disponible
#   3. Recharge le processus PM2 avec la configuration précédente
#   4. Attend activement /api/health pour confirmer la remise en service
# ==============================================================================

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
APP_DIR="$(cd "${SCRIPT_DIR}/../.." && pwd)"

printf '=%.0s' {1..78}; echo ""
echo "⚠️  DMS — PROCÉDURE DE ROLLBACK D'URGENCE"
echo "  Répertoire de l'application : ${APP_DIR}"
echo "  Date & Heure                : $(date +'%Y-%m-%d %H:%M:%S')"
printf '=%.0s' {1..78}; echo ""

cd "${APP_DIR}"

if [ -f "${APP_DIR}/.env" ]; then
  set -a
  # shellcheck source=/dev/null
  source "${APP_DIR}/.env"
  set +a
elif [ -f "${APP_DIR}/backend/.env" ]; then
  set -a
  # shellcheck source=/dev/null
  source "${APP_DIR}/backend/.env"
  set +a
fi

export NO_PROXY="127.0.0.1,localhost,${NO_PROXY:-}"
export no_proxy="${NO_PROXY}"
APP_PORT="${PORT:-5000}"

# 1. Restauration du build frontend précédent
if [ -d "${APP_DIR}/dist.bak" ] && [ -f "${APP_DIR}/dist.bak/index.html" ]; then
  echo "[1/3] 🔙 Restauration du dossier frontend 'dist' précédent..."
  rm -rf "${APP_DIR}/dist"
  cp -a "${APP_DIR}/dist.bak" "${APP_DIR}/dist"
  echo "  ✅ Frontend restauré depuis dist.bak."
else
  echo "[1/3] ℹ️  Aucune sauvegarde dist.bak valide trouvée — conservation de dist/ courant."
fi

# 2. Redémarrage de secours sous PM2
echo "[2/3] 🔄 Redémarrage du processus PM2..."
pm2 reload dms-backend --update-env \
  || pm2 restart dms-backend --update-env \
  || pm2 start "${APP_DIR}/ecosystem.config.cjs"
pm2 save || true

# 3. Contrôle de santé actif (max 20s)
echo "[3/3] 🔍 Vérification de la disponibilité du serveur (port ${APP_PORT})..."
HEALTH_OK=0
for _ in $(seq 1 20); do
  if curl --noproxy '*' -sf "http://127.0.0.1:${APP_PORT}/api/health" >/dev/null 2>&1; then
    HEALTH_OK=1
    break
  fi
  sleep 1
done

if [ "${HEALTH_OK}" -eq 1 ]; then
  echo "  ✅ Serveur opérationnel sur http://127.0.0.1:${APP_PORT}/api/health."
  echo "🎉 ROLLBACK TERMINÉ : Le service a été rétabli dans son état antérieur."
else
  echo "  ❌ ATTENTION : Le serveur ne répond pas sur /api/health après rollback !" >&2
  echo "     Consultez les journaux d'erreurs : pm2 logs dms-backend --lines 50" >&2
  exit 1
fi
printf '=%.0s' {1..78}; echo ""
