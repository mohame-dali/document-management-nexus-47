#!/usr/bin/env bash
# ==============================================================================
# deploy/ubuntu/deploy-from-dev.sh
# Déploiement "Build Once, Deploy Anywhere" depuis le poste de développement
# ==============================================================================
# Rôle :
#   1. Exécute pre-deploy-check.mjs (compatibilité Mongoose 9, secrets, lockfile)
#   2. Compile le frontend React/Vite localement (npm run build)
#   3. Valide l'artefact dist/index.html généré
#   4. Sauvegarde dist/ -> dist.bak/ sur le serveur avant bascule
#   5. Synchronise la release propre via rsync vers dms@<SERVER_IP>:/var/www/dms/
#      (option --with-node-modules si le serveur cible subit un proxy HTTP 407)
#   6. Déclenche deploy/ubuntu/deploy.sh --prebuilt sur le serveur cible
#
# Utilisation :
#   bash deploy/ubuntu/deploy-from-dev.sh <SERVER_IP> [OPTIONS]
#
# Exemples :
#   bash deploy/ubuntu/deploy-from-dev.sh 192.168.100.131
#   bash deploy/ubuntu/deploy-from-dev.sh 192.168.100.131 --with-node-modules
#   bash deploy/ubuntu/deploy-from-dev.sh 192.168.100.131 --dry-run
# ==============================================================================

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
LOCAL_ROOT="$(cd "${SCRIPT_DIR}/../.." && pwd)"

SERVER_IP="${DMS_SERVER_IP:-}"
REMOTE_USER="${DMS_REMOTE_USER:-dms}"
REMOTE_DIR="${DMS_REMOTE_DIR:-/var/www/dms}"
SSH_PORT="${DMS_SSH_PORT:-22}"
WITH_NODE_MODULES=0
SKIP_BUILD=0
DRY_RUN=0
STRICT_SECURITY=""

usage() {
  cat <<EOF
Usage: $0 <SERVER_IP> [OPTIONS]

Arguments :
  <SERVER_IP>           Adresse IP ou nom d'hôte du serveur cible (ex: 192.168.100.131)

Options :
  --user <utilisateur>  Utilisateur SSH distant (défaut : dms)
  --dir <chemin>        Répertoire applicatif distant (défaut : /var/www/dms)
  --port <port>         Port SSH (défaut : 22)
  --with-node-modules   Synchronise aussi ./node_modules/ (repli proxy 407)
                        et passe --skip-npm-ci au script distant deploy.sh
  --skip-build          Réutilise dist/ déjà compilé sans relancer npm run build
  --strict-security     Active --strict-security lors du smoke-test distant
  --dry-run             Simule rsync sans modifier le serveur ni relancer PM2
  -h, --help            Affiche cette aide
EOF
}

while [ $# -gt 0 ]; do
  case "$1" in
    --user)
      REMOTE_USER="${2:?Argument manquant pour --user}"
      shift 2
      ;;
    --dir)
      REMOTE_DIR="${2:?Argument manquant pour --dir}"
      shift 2
      ;;
    --port)
      SSH_PORT="${2:?Argument manquant pour --port}"
      shift 2
      ;;
    --with-node-modules)
      WITH_NODE_MODULES=1
      shift
      ;;
    --skip-build)
      SKIP_BUILD=1
      shift
      ;;
    --strict-security)
      STRICT_SECURITY="--strict-security"
      shift
      ;;
    --dry-run)
      DRY_RUN=1
      shift
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    -*)
      echo "❌ Option inconnue : $1" >&2
      usage
      exit 1
      ;;
    *)
      if [ -z "${SERVER_IP}" ]; then
        SERVER_IP="$1"
        shift
      else
        echo "❌ Argument inattendu : $1" >&2
        usage
        exit 1
      fi
      ;;
  esac
done

if [ -z "${SERVER_IP}" ]; then
  echo "❌ ERREUR : Vous devez fournir <SERVER_IP> (ex. 192.168.100.131)." >&2
  usage
  exit 1
fi

cd "${LOCAL_ROOT}"

printf '=%.0s' {1..78}; echo ""
echo "🚀 DMS — DÉPLOIEMENT DEPUIS LE POSTE DE DÉVELOPPEMENT"
echo "  Source locale     : ${LOCAL_ROOT}"
echo "  Cible SSH         : ${REMOTE_USER}@${SERVER_IP}:${REMOTE_DIR} (port ${SSH_PORT})"
echo "  Sync node_modules : $([ "${WITH_NODE_MODULES}" -eq 1 ] && echo 'OUI (mode repli proxy 407)' || echo 'NON')"
echo "  Mode simulation   : $([ "${DRY_RUN}" -eq 1 ] && echo 'OUI (--dry-run)' || echo 'NON')"
printf '=%.0s' {1..78}; echo ""

# 1. Pré-contrôle code source avant compilation
echo -e "\n[1/5] 🛡️  Contrôle code source (Mongoose 9, secrets, package-lock.json)..."
node "${LOCAL_ROOT}/deploy/scripts/pre-deploy-check.mjs" --skip-build-check

# 2. Build frontend local (Build Once)
if [ "${SKIP_BUILD}" -eq 1 ]; then
  echo -e "\n[2/5] ⏭️  Build frontend ignoré (--skip-build)."
else
  echo -e "\n[2/5] 🏗️  Compilation du frontend React/Vite en local (npm run build)..."
  npm run build
fi

# 3. Contrôle final incluant dist/index.html
echo -e "\n[3/5] ✅ Validation finale du package de release..."
node "${LOCAL_ROOT}/deploy/scripts/pre-deploy-check.mjs"

SSH_OPTS=(-p "${SSH_PORT}" -o StrictHostKeyChecking=accept-new)
RSYNC_DRY_FLAG=""
if [ "${DRY_RUN}" -eq 1 ]; then
  RSYNC_DRY_FLAG="--dry-run"
fi

# 4. Préservation de dist/ -> dist.bak/ puis synchronisation rsync
echo -e "\n[4/5] 📡 Synchronisation rsync vers ${REMOTE_USER}@${SERVER_IP}:${REMOTE_DIR}/..."
if [ "${DRY_RUN}" -eq 0 ]; then
  ssh "${SSH_OPTS[@]}" "${REMOTE_USER}@${SERVER_IP}" "
    mkdir -p '${REMOTE_DIR}'
    if [ -d '${REMOTE_DIR}/dist' ] && [ -f '${REMOTE_DIR}/dist/index.html' ]; then
      rm -rf '${REMOTE_DIR}/dist.bak'
      cp -a '${REMOTE_DIR}/dist' '${REMOTE_DIR}/dist.bak'
    fi
  "
fi

rsync -avz --delete ${RSYNC_DRY_FLAG} \
  -e "ssh -p ${SSH_PORT} -o StrictHostKeyChecking=accept-new" \
  --exclude='.git/' \
  --exclude='.gitignore' \
  --exclude='node_modules/' \
  --exclude='backend/node_modules/' \
  --exclude='dist.bak/' \
  --exclude='.env' \
  --exclude='.env.*' \
  --exclude='backend/.env*' \
  --exclude='models/*.gguf' \
  --exclude='backend/courrier/' \
  --exclude='backend/uploads/' \
  --exclude='backups/' \
  --exclude='logs/' \
  --exclude='*.log' \
  --exclude='coverage/' \
  --exclude='.vscode/' \
  ./ "${REMOTE_USER}@${SERVER_IP}:${REMOTE_DIR}/"

if [ "${WITH_NODE_MODULES}" -eq 1 ]; then
  if [ ! -d "${LOCAL_ROOT}/node_modules" ]; then
    echo "❌ ERREUR : --with-node-modules demandé mais ./node_modules est absent en local." >&2
    exit 1
  fi
  echo "  📦 Synchronisation de ./node_modules/ (repli proxy 407)..."
  rsync -avz --delete ${RSYNC_DRY_FLAG} \
    -e "ssh -p ${SSH_PORT} -o StrictHostKeyChecking=accept-new" \
    ./node_modules/ "${REMOTE_USER}@${SERVER_IP}:${REMOTE_DIR}/node_modules/"
fi

# 5. Exécution de deploy.sh à distance
if [ "${DRY_RUN}" -eq 1 ]; then
  echo -e "\n[5/5] 🧪 Mode --dry-run : aucune exécution distante effectuée."
  exit 0
fi

REMOTE_FLAGS="--prebuilt"
if [ "${WITH_NODE_MODULES}" -eq 1 ]; then
  REMOTE_FLAGS="${REMOTE_FLAGS} --skip-npm-ci"
fi
if [ -n "${STRICT_SECURITY}" ]; then
  REMOTE_FLAGS="${REMOTE_FLAGS} ${STRICT_SECURITY}"
fi

echo -e "\n[5/5] 🔄 Déclenchement de deploy/ubuntu/deploy.sh (${REMOTE_FLAGS}) sur ${SERVER_IP}..."
ssh "${SSH_OPTS[@]}" "${REMOTE_USER}@${SERVER_IP}" \
  "cd '${REMOTE_DIR}' && bash deploy/ubuntu/deploy.sh ${REMOTE_FLAGS}"

echo ""
printf '=%.0s' {1..78}; echo ""
echo "🎉 RELEASE DÉPLOYÉE ET VALIDÉE SUR ${SERVER_IP} !"
printf '=%.0s' {1..78}; echo ""
