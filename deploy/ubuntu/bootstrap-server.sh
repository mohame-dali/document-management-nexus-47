#!/usr/bin/env bash
# ==============================================================================
# deploy/ubuntu/bootstrap-server.sh
# Initialisation idempotente d'un serveur Ubuntu 24.04 LTS vierge pour DMS
# ==============================================================================
# Prérequis :
#   - setup-system.sh et install-mongodb.sh déjà exécutés
#   - Sources (ou artefact initial) déjà présentes dans /var/www/dms
#   - Exécuté en tant que root (sudo)
#
# Rôle (Idempotent) :
#   1. Vérifie le compte 'dms', les répertoires de données et supprime backend/.env
#   2. Crée /var/www/dms/.env (chmod 600) avec INDEX_RETRY_CRON='*/10 * * * *'
#      et origines HTTPS <SERVER_IP> + <DOMAIN> (sans écraser un .env existant)
#   3. Génère le certificat TLS auto-signé SAN (/etc/ssl/dms/)
#   4. Configure Nginx (/etc/nginx/sites-available/dms) et teste nginx -t
#   5. Configure logrotate (/etc/logrotate.d/dms avec 'su dms dms')
#   6. Installe et active dms-backup.service & dms-backup.timer (systemd)
#   7. Vérifie / applique les règles pare-feu UFW
#
# Utilisation :
#   sudo bash deploy/ubuntu/bootstrap-server.sh --ip <SERVER_IP> [OPTIONS]
# ==============================================================================

set -euo pipefail

if [ "$(id -u)" -ne 0 ]; then
  echo "❌ Ce script doit être exécuté avec sudo / root." >&2
  exit 1
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DEFAULT_APP_DIR="$(cd "${SCRIPT_DIR}/../.." && pwd)"

SERVER_IP=""
SERVER_DOMAIN="dms-server.local"
APP_DIR="${DEFAULT_APP_DIR}"
BACKUP_DIR="/var/backups/dms"
MONGO_URI_ARG=""
PROXY_URL_ARG=""
NO_PROXY_ARG=""
FORCE_ENV=0
FORCE_CERT=0

usage() {
  cat <<EOF
Usage: sudo bash $0 --ip <SERVER_IP> [OPTIONS]

Options obligatoires :
  --ip <SERVER_IP>       Adresse IP statique du serveur (ex: 192.168.100.131)

Options facultatives :
  --domain <nom>         Nom DNS local (défaut : dms-server.local)
  --app-dir <chemin>     Répertoire applicatif (défaut : ${DEFAULT_APP_DIR})
  --backup-dir <chemin>  Répertoire de sauvegardes (défaut : /var/backups/dms)
  --mongo-uri <uri>      Chaîne MONGODB_URI complète (sinon saisie interactive du mot de passe)
  --proxy <url>          URL proxy HTTP/HTTPS encodée (ex: http://user:pass%24@proxy:8080)
  --force-env            Régénère .env (en sauvegardant l'ancien vers .env.bak.<ts>)
  --force-cert           Régénère le certificat TLS auto-signé
  -h, --help             Affiche cette aide
EOF
}

while [ $# -gt 0 ]; do
  case "$1" in
    --ip)
      SERVER_IP="${2:?Argument manquant pour --ip}"
      shift 2
      ;;
    --domain)
      SERVER_DOMAIN="${2:?Argument manquant pour --domain}"
      shift 2
      ;;
    --app-dir)
      APP_DIR="${2:?Argument manquant pour --app-dir}"
      shift 2
      ;;
    --backup-dir)
      BACKUP_DIR="${2:?Argument manquant pour --backup-dir}"
      shift 2
      ;;
    --mongo-uri)
      MONGO_URI_ARG="${2:?Argument manquant pour --mongo-uri}"
      shift 2
      ;;
    --proxy)
      PROXY_URL_ARG="${2:?Argument manquant pour --proxy}"
      shift 2
      ;;
    --no-proxy)
      NO_PROXY_ARG="${2:?Argument manquant pour --no-proxy}"
      shift 2
      ;;
    --force-env)
      FORCE_ENV=1
      shift
      ;;
    --force-cert)
      FORCE_CERT=1
      shift
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      echo "❌ Option inconnue : $1" >&2
      usage
      exit 1
      ;;
  esac
done

if [ -z "${SERVER_IP}" ]; then
  echo "❌ ERREUR : L'option --ip <SERVER_IP> est obligatoire." >&2
  usage
  exit 1
fi

printf '=%.0s' {1..78}; echo ""
echo "🛠️  DMS — INITIALISATION SERVEUR UBUNTU 24.04 (${SERVER_IP})"
echo "  Répertoire applicatif : ${APP_DIR}"
echo "  Domaine local         : ${SERVER_DOMAIN}"
echo "  Répertoire backup     : ${BACKUP_DIR}"
printf '=%.0s' {1..78}; echo ""

# 1. Vérification du compte dms et de l'arborescence
echo -e "\n[1/7] 👤 Vérification du compte 'dms' et de l'arborescence..."
if ! id "dms" >/dev/null 2>&1; then
  echo "❌ ERREUR : L'utilisateur 'dms' n'existe pas. Exécutez d'abord deploy/ubuntu/setup-system.sh." >&2
  exit 1
fi

mkdir -p \
  "${APP_DIR}/backend/courrier" \
  "${APP_DIR}/backend/uploads/attachments" \
  "${APP_DIR}/backend/uploads/usersphoto" \
  "${APP_DIR}/backend/uploads/personnelphoto" \
  "${APP_DIR}/backend/uploads/templates" \
  "${APP_DIR}/backend/uploads/temp" \
  "${APP_DIR}/models" \
  "${APP_DIR}/backups" \
  "${APP_DIR}/logs" \
  "${BACKUP_DIR}"

if [ -f "${APP_DIR}/backend/.env" ]; then
  echo "  🧹 Suppression de ${APP_DIR}/backend/.env pour conserver un .env racine unique..."
  rm -f "${APP_DIR}/backend/.env"
fi

chown -R dms:dms "${APP_DIR}" "${BACKUP_DIR}"
chmod 750 "${APP_DIR}" "${BACKUP_DIR}"

# 2. Génération idempotente du fichier .env racine
echo -e "\n[2/7] 🔐 Configuration du fichier ${APP_DIR}/.env..."
ENV_FILE="${APP_DIR}/.env"
if [ -f "${ENV_FILE}" ] && [ "${FORCE_ENV}" -ne 1 ]; then
  echo "  ℹ️  ${ENV_FILE} existe déjà — conservé intact (utilisez --force-env pour régénérer)."
  chmod 600 "${ENV_FILE}"
  chown dms:dms "${ENV_FILE}"
else
  if [ -f "${ENV_FILE}" ]; then
    cp -a "${ENV_FILE}" "${ENV_FILE}.bak.$(date +%Y%m%d%H%M%S)"
  fi

  FINAL_MONGO_URI="${MONGO_URI_ARG}"
  if [ -z "${FINAL_MONGO_URI}" ]; then
    echo "  Saisissez le mot de passe MongoDB de 'dms_app_user' (sans caractères spéciaux non encodés) :"
    read -rs APP_MONGO_PWD
    echo ""
    if [ -z "${APP_MONGO_PWD}" ]; then
      echo "❌ ERREUR : Le mot de passe MongoDB ne peut pas être vide." >&2
      exit 1
    fi
    FINAL_MONGO_URI="mongodb://dms_app_user:${APP_MONGO_PWD}@127.0.0.1:27017/document-management?authSource=document-management"
    unset APP_MONGO_PWD
  fi

  JWT_GENERATED="$(openssl rand -hex 48)"
  PHYSICAL_CORES="$(nproc 2>/dev/null || echo 4)"
  LLAMA_THREADS_CALC=$(( PHYSICAL_CORES > 1 ? PHYSICAL_CORES / 2 : 1 ))
  EFFECTIVE_NO_PROXY="${NO_PROXY_ARG:-127.0.0.1,localhost,${SERVER_IP},${SERVER_DOMAIN}}"

  cat <<EOF > "${ENV_FILE}"
NODE_ENV=production
PORT=5000

MONGODB_URI='${FINAL_MONGO_URI}'

JWT_SECRET=${JWT_GENERATED}
JWT_EXPIRE=8h
JWT_COOKIE_EXPIRE=1

CLIENT_URL=https://${SERVER_IP}
FRONTEND_URL=https://${SERVER_IP}
CORS_ORIGINS=https://${SERVER_IP},https://${SERVER_DOMAIN}
ALLOWED_ORIGINS=https://${SERVER_IP},https://${SERVER_DOMAIN}

DOCUMENT_PATH=${APP_DIR}/backend/courrier
UPLOAD_DIR=${APP_DIR}/backend/uploads
UPLOAD_PATH=${APP_DIR}/backend/uploads

BACKUP_DIR=${BACKUP_DIR}
BACKUP_PATH=${BACKUP_DIR}
BACKUP_ROOT=${BACKUP_DIR}

LLAMA_CHAT_MODEL_PATH=${APP_DIR}/models/ALLaM-AI_ALLaM-7B-Instruct-preview-Q4_K_M.gguf
LLAMA_EMBEDDING_MODEL_PATH=${APP_DIR}/models/bge-m3-q4_k_m.gguf
LLAMA_THREADS=${LLAMA_THREADS_CALC}
LLAMA_GPU_LAYERS=0
LLAMA_CONTEXT_SIZE=2048
DISABLE_AI_WARMUP=false
AI_WORKER_MAX_CONCURRENCY=1
AI_WORKER_STARTUP_TIMEOUT_MS=10000

# Guillemets simples obligatoires pour empêcher l'expansion '*' sous bash (source .env)
INDEX_RETRY_CRON='*/10 * * * *'

OCR_MAX_PAGES=50
OCR_PAGE_TIMEOUT_MS=60000

SCANNER_ENABLED=false
SCANNER_DEVICE_ID=
SCANNER_RESOLUTION=300
SCANNER_FORMAT=pdf

CLAMAV_ENABLED=false
EOF

  if [ -n "${PROXY_URL_ARG}" ]; then
    cat <<EOF >> "${ENV_FILE}"

HTTP_PROXY='${PROXY_URL_ARG}'
HTTPS_PROXY='${PROXY_URL_ARG}'
NO_PROXY='${EFFECTIVE_NO_PROXY}'
EOF
  fi

  unset FINAL_MONGO_URI JWT_GENERATED
  chown dms:dms "${ENV_FILE}"
  chmod 600 "${ENV_FILE}"
  echo "  ✅ ${ENV_FILE} créé (chmod 600, propriétaire dms:dms)."
fi

# 3. Génération du certificat TLS SAN
echo -e "\n[3/7] 🔒 Certificat TLS auto-signé SAN (/etc/ssl/dms/)..."
if [ -f /etc/ssl/dms/dms-selfsigned.crt ] && [ -f /etc/ssl/dms/dms-selfsigned.key ] && [ "${FORCE_CERT}" -ne 1 ]; then
  echo "  ℹ️  Certificat TLS déjà présent sous /etc/ssl/dms/ (utilisez --force-cert pour régénérer)."
else
  bash "${APP_DIR}/deploy/ubuntu/scripts/gen-selfsigned-cert.sh" "${SERVER_IP}"
fi

# 4. Configuration Nginx
echo -e "\n[4/7] 🌐 Configuration du reverse proxy Nginx..."
NGINX_AVAIL="/etc/nginx/sites-available/dms"
cp "${APP_DIR}/deploy/ubuntu/dms.nginx.conf" "${NGINX_AVAIL}"
sed -i "s|server_name dms\.local;.*|server_name ${SERVER_IP} ${SERVER_DOMAIN};|g" "${NGINX_AVAIL}"
sed -i "s|root /var/www/dms/dist;|root ${APP_DIR}/dist;|g" "${NGINX_AVAIL}"

ln -sf "${NGINX_AVAIL}" /etc/nginx/sites-enabled/dms
rm -f /etc/nginx/sites-enabled/default

nginx -t
systemctl enable --now nginx
systemctl reload nginx
echo "  ✅ Nginx configuré pour https://${SERVER_IP} et https://${SERVER_DOMAIN}."

# 5. Configuration Logrotate
echo -e "\n[5/7] 🪵 Configuration de logrotate (/etc/logrotate.d/dms)..."
cp "${APP_DIR}/deploy/ubuntu/logrotate/dms" /etc/logrotate.d/dms
if ! grep -qE '^\s*su\s+dms\s+dms' /etc/logrotate.d/dms; then
  sed -i '1i su dms dms' /etc/logrotate.d/dms
fi
chown root:root /etc/logrotate.d/dms
chmod 644 /etc/logrotate.d/dms
logrotate -d /etc/logrotate.d/dms >/dev/null
echo "  ✅ logrotate configuré et validé."

# 6. Sauvegarde quotidienne systemd
echo -e "\n[6/7] ⏱️  Activation du timer de sauvegarde systemd (dms-backup.timer)..."
cp "${APP_DIR}/deploy/ubuntu/systemd/dms-backup.service" /etc/systemd/system/dms-backup.service
sed -i "s|/var/www/dms|${APP_DIR}|g" /etc/systemd/system/dms-backup.service
sed -i "s|/var/backups/dms|${BACKUP_DIR}|g" /etc/systemd/system/dms-backup.service
cp "${APP_DIR}/deploy/ubuntu/systemd/dms-backup.timer" /etc/systemd/system/dms-backup.timer
systemctl daemon-reload
systemctl enable --now dms-backup.timer
echo "  ✅ dms-backup.timer activé."

# 7. Vérification UFW
echo -e "\n[7/7] 🛡️  Vérification du pare-feu UFW..."
ufw allow 22/tcp comment 'SSH' >/dev/null || true
ufw allow 80/tcp comment 'HTTP Nginx' >/dev/null || true
ufw allow 443/tcp comment 'HTTPS Nginx' >/dev/null || true
ufw deny 3000/tcp comment 'Block direct Express dev access' >/dev/null || true
ufw deny 5000/tcp comment 'Block direct Express prod access' >/dev/null || true
ufw deny 27017/tcp comment 'Block direct MongoDB access' >/dev/null || true
ufw --force enable >/dev/null || true
ufw status verbose

printf '=%.0s' {1..78}; echo ""
echo "✅ SERVEUR UBUNTU PRÊT POUR DMS !"
echo "   Prochaines étapes :"
echo "   1. Copier les modèles .gguf dans ${APP_DIR}/models/"
echo "   2. Depuis le poste dev : bash deploy/ubuntu/deploy-from-dev.sh ${SERVER_IP}"
echo "   3. Initialiser la base (base vierge: create-superadmin.js | migration: mongorestore)"
printf '=%.0s' {1..78}; echo ""
