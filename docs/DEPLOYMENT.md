# DMS — Production Deployment & Operations Guide (Ubuntu 24.04 LTS)

This guide covers end-to-end installation, network hardening, code synchronization, PM2/Nginx orchestration, daily backups, and post-deployment verification for the **Document Management System (DMS)** on **Ubuntu 24.04 LTS (`noble`)**.

> **IP-Agnostic Convention**: All commands below use `<SERVER_IP>` (and optionally `dms-server.local` via mDNS). Replace `<SERVER_IP>` with your server's actual LAN IP address. Never hardcode server IP addresses into `src/`, `backend/`, or `.env.example`.

---

## 1. Architecture & System Prerequisites

| Component | Requirement / Verified Repository Reference |
|---|---|
| **OS** | Ubuntu 24.04 LTS (`noble`, Server or Desktop VM/bare-metal) |
| **Hardware** | **16 GB+ RAM** (18–24 GB recommended if GNOME Desktop is active), **4+ CPU cores** (KVM `host-passthrough` for AVX/AVX2), **120 GB+ disk** |
| **Node.js** | **Node.js >= 22.x LTS** via NodeSource (do **not** use Snap `node`) + global `pm2` |
| **Database** | **MongoDB 8.0 Community** + `mongodb-database-tools` (`mongodump`, `mongorestore`) |
| **OCR & PDF** | `tesseract-ocr`, `tesseract-ocr-ara`, `tesseract-ocr-fra`, `tesseract-ocr-eng`, `poppler-utils`, `imagemagick` |
| **Scanner (Optional)** | `sane-utils`, `img2pdf` (user `dms` in `scanner,lp` groups) |
| **AI Build Tools** | `build-essential`, `cmake`, `pkg-config` (for `node-llama-cpp` native GGUF inference) |
| **Reverse Proxy & Firewall** | `nginx`, `ufw`, `openssl` |
| **Unified Entry & PM2** | `ecosystem.config.cjs` runs `server.ts` via `./node_modules/.bin/tsx` in **`fork`** mode (`instances: 1`, `name: 'dms-backend'`, `PORT: 5000`, `max_memory_restart: '6G'`) |

> **Important Port Alignment**: `server.ts` defaults to `PORT=3000` when `PORT` is unset, whereas `ecosystem.config.cjs` sets `PORT: 5000` and `deploy/ubuntu/dms.nginx.conf` proxies to `http://127.0.0.1:5000`. Always set `PORT=5000` in your production `.env` so CLI scripts (`check-env.mjs`, `deploy.sh`), PM2, and Nginx align on port `5000`.

---

## 2. Server & Network Setup (IP-Agnostic)

### 2.1 Configure a Static IP on Ubuntu 24.04 via Netplan

Pinning a static LAN IP ensures HTTPS certificates (SAN), CORS allowlists, and client bookmarks remain valid across reboots.

1. Identify your active network interface (e.g., `enp1s0` or `eth0`), current gateway, and DNS servers:
   ```bash
   ip -br link
   ip -br addr
   ip route show default
   resolvectl status | grep -E 'DNS Servers|Current DNS'
   ```
2. Back up existing Netplan configs and create `/etc/netplan/01-dms-static.yaml` (replace `<INTERFACE>`, `<SERVER_IP>`, `<GATEWAY_IP>`, and `<DNS_IP>`):
   ```bash
   sudo cp -a /etc/netplan /etc/netplan.bak.$(date +%Y%m%d)

   sudo tee /etc/netplan/01-dms-static.yaml > /dev/null <<'EOF'
   network:
     version: 2
     ethernets:
       <INTERFACE>:
         dhcp4: false
         addresses:
           - <SERVER_IP>/24
         routes:
           - to: default
             via: <GATEWAY_IP>
         nameservers:
           addresses: [<DNS_IP>]
   EOF

   sudo chmod 600 /etc/netplan/01-dms-static.yaml
   ```
   *(If Ubuntu Desktop is using `NetworkManager`, add `renderer: NetworkManager` under `version: 2`.)*
3. Validate and apply safely (auto-rolls back after 120s if not confirmed):
   ```bash
   sudo netplan try
   sudo netplan apply
   ip -br addr show dev <INTERFACE>
   ```

### 2.2 Optional Local mDNS Hostname (`dms-server.local`)

Installing Avahi allows LAN clients (Windows 10/11, macOS, Ubuntu) to reach the server via `https://dms-server.local` even if the underlying IP ever changes:

```bash
sudo apt-get update
sudo apt-get install -y avahi-daemon
sudo hostnamectl set-hostname dms-server
sudo systemctl enable --now avahi-daemon
```

Verify from a client workstation:
```bash
ping dms-server.local
```

---

## 3. System Initialization & MongoDB Setup

Copy or clone the repository into `/var/www/dms` (see Section 5 for safe sync commands), then run the repository's idempotent setup scripts on the server:

```bash
cd /var/www/dms

# 1. Install OS packages, Node.js 22 LTS, PM2, Tesseract (ara/fra), Poppler, ImageMagick, SANE, Nginx, UFW
sudo bash deploy/ubuntu/setup-system.sh

# 2. Install English Tesseract training data + logrotate
sudo apt-get install -y tesseract-ocr-eng logrotate

# 3. Install & harden MongoDB 8.0 (binds to 127.0.0.1, enables auth, creates admin_dms & dms_app_user)
sudo bash deploy/ubuntu/install-mongodb.sh
```

Verify MongoDB listens exclusively on `127.0.0.1:27017` and authentication works:
```bash
sudo systemctl is-active mongod
ss -ltnp | grep 27017
mongosh "mongodb://dms_app_user@127.0.0.1:27017/document-management?authSource=document-management" --password --eval "db.runCommand({ connectionStatus: 1 })"
```

---

## 4. Environment Configuration (`/var/www/dms/.env`)

`server.ts` reads `backend/.env` first (if present) and falls back to root `.env`. Keep a **single** authoritative `/var/www/dms/.env` file (`chmod 600`, owned by `dms:dms`) and ensure no conflicting `backend/.env` exists:

```bash
sudo rm -f /var/www/dms/backend/.env
JWT_SECRET_HEX="$(openssl rand -hex 48)"

sudo -u dms -H tee /var/www/dms/.env > /dev/null <<EOF
NODE_ENV=production
PORT=5000

# MongoDB (escape special URL chars if used in password)
MONGODB_URI=mongodb://dms_app_user:<APP_DB_PASSWORD>@127.0.0.1:27017/document-management?authSource=document-management

# Authentication & Session Cookies
JWT_SECRET=${JWT_SECRET_HEX}
JWT_EXPIRE=8h
JWT_COOKIE_EXPIRE=1

# Dynamic CORS & Origin Allowlist (Express + Socket.IO)
CLIENT_URL=https://<SERVER_IP>
CORS_ORIGINS=https://<SERVER_IP>,https://dms-server.local
ALLOWED_ORIGINS=https://<SERVER_IP>,https://dms-server.local

# Document Storage & Backups
DOCUMENT_PATH=/var/www/dms/backend/courrier
UPLOAD_DIR=/var/www/dms/backend/uploads
UPLOAD_PATH=/var/www/dms/backend/uploads
BACKUP_DIR=/var/backups/dms
BACKUP_PATH=/var/backups/dms
BACKUP_ROOT=/var/backups/dms

# Local Sovereign AI Models (GGUF via node-llama-cpp)
LLAMA_CHAT_MODEL_PATH=/var/www/dms/models/ALLaM-AI_ALLaM-7B-Instruct-preview-Q4_K_M.gguf
LLAMA_EMBEDDING_MODEL_PATH=/var/www/dms/models/bge-m3-q4_k_m.gguf
LLAMA_THREADS=4
LLAMA_GPU_LAYERS=0
LLAMA_CONTEXT_SIZE=2048
DISABLE_AI_WARMUP=false
AI_WORKER_MAX_CONCURRENCY=1
AI_WORKER_STARTUP_TIMEOUT_MS=10000
INDEX_RETRY_CRON=*/10 * * * *

# OCR & Scanner
OCR_MAX_PAGES=50
OCR_PAGE_TIMEOUT_MS=60000
SCANNER_ENABLED=false
SCANNER_DEVICE_ID=
SCANNER_RESOLUTION=300
SCANNER_FORMAT=pdf
CLAMAV_ENABLED=false
EOF

sudo chown dms:dms /var/www/dms/.env
sudo chmod 600 /var/www/dms/.env
```

> **HTTP vs. HTTPS Cookie Note**: When `NODE_ENV=production`, auth cookies enforce `secure: true`. Access the application through Nginx HTTPS (`https://<SERVER_IP>` or `https://dms-server.local`).

### Download AI Models (Optional / Recommended for RAG & OCR Assist)

```bash
sudo -u dms -H bash -c 'cd /var/www/dms && set -a && source .env && set +a && npm run download-models && npm run check-models'
```
*(Alternative compatible models detected automatically by `server.ts`: `qwen2.5-7b-instruct-q4_k_m.gguf` and `nomic-embed-text-v1.5.Q8_0.gguf`.)*

Run the pre-flight environment check:
```bash
sudo -u dms -H bash -c 'cd /var/www/dms && set -a && source .env && set +a && node deploy/scripts/check-env.mjs'
```

---

## 5. Build & Safe Sync Commands

Always build locally first (`npm run build`), then transfer application files while **explicitly excluding** server-local directories (`node_modules/`, `backend/node_modules/`, `uploads/`, `backend/uploads/`, `backend/courrier/`, `.env`, `backend/.env`, `models/*.gguf`, `logs/`, and `backups/`).

### 5.1 Build Locally

```bash
npx tsc --noEmit
npm run build
```

### 5.2 Option A — Sync from Linux / macOS / WSL (`rsync`)

```bash
rsync -avz --delete \
  --exclude='.git/' \
  --exclude='node_modules/' \
  --exclude='backend/node_modules/' \
  --exclude='uploads/' \
  --exclude='backend/uploads/' \
  --exclude='backend/courrier/' \
  --exclude='models/*.gguf' \
  --exclude='.env' \
  --exclude='.env.*' \
  --exclude='backend/.env*' \
  --exclude='logs/' \
  --exclude='backups/' \
  ./ dms@<SERVER_IP>:/var/www/dms/
```

### 5.3 Option B — Sync from Windows PowerShell (`scp`)

`scp` does not support `--exclude` flags, so stage or copy the explicit application paths cleanly (never overwriting `.env`, `backend/uploads/`, `backend/courrier/`, or `node_modules/`):

```powershell
# Run from the repository root (e.g., D:\DMS\DMS)
npm run build

# 1. Copy top-level files
scp .\package.json .\package-lock.json .\tsconfig.json .\tsconfig.app.json .\tsconfig.node.json `
    .\vite.config.ts .\tailwind.config.ts .\postcss.config.js .\index.html .\server.ts `
    .\ecosystem.config.cjs .\README.md dms@<SERVER_IP>:/var/www/dms/

# 2. Copy frontend source, compiled dist/, scripts/, deploy/, and docs/
scp -r .\src .\public .\dist .\scripts .\deploy .\docs dms@<SERVER_IP>:/var/www/dms/

# 3. Safely copy backend/ code ONLY (excluding node_modules, uploads, courrier, and .env)
$tmpStage = Join-Path $env:TEMP "dms_backend_stage"
if (Test-Path $tmpStage) { Remove-Item $tmpStage -Recurse -Force }
robocopy ".\backend" $tmpStage /E /XD node_modules uploads courrier logs backups /XF .env .env.* *.log | Out-Null
scp -r "$tmpStage\*" dms@<SERVER_IP>:/var/www/dms/backend/
Remove-Item $tmpStage -Recurse -Force
```

### 5.4 Server-Side Dependency Install & Permissions

On the Ubuntu server (`dms@<SERVER_IP>`):
```bash
cd /var/www/dms
sudo mkdir -p /var/www/dms/{backend/courrier,backend/uploads/attachments,backend/uploads/usersphoto,backend/uploads/personnelphoto,backend/uploads/templates,backend/uploads/temp,models,backups,logs}
sudo chown -R dms:dms /var/www/dms
sudo -u dms -H bash -c 'cd /var/www/dms && npm ci'
```

---

## 6. PM2, Nginx Reverse Proxy, TLS & Firewall

### 6.1 Start / Restart PM2 (`dms-backend`)

```bash
# First launch
sudo -u dms -H bash -c 'cd /var/www/dms && pm2 start ecosystem.config.cjs && pm2 save'

# Configure auto-start on boot
sudo env PATH=$PATH:/usr/bin pm2 startup systemd -u dms --hp /var/www/dms
sudo systemctl enable pm2-dms
```

On subsequent code deployments:
```bash
cd /var/www/dms
sudo -u dms -H pm2 restart dms-backend && sudo -u dms -H pm2 save
```

### 6.2 Generate Self-Signed SAN TLS Certificate & Configure Nginx

```bash
# 1. Generate 4096-bit RSA certificate with SAN for <SERVER_IP> and dms.local
sudo bash /var/www/dms/deploy/ubuntu/scripts/gen-selfsigned-cert.sh <SERVER_IP>

# 2. Install Nginx virtual host
sudo cp /var/www/dms/deploy/ubuntu/dms.nginx.conf /etc/nginx/sites-available/dms.conf
sudo sed -i "s|server_name dms.local;|server_name <SERVER_IP> dms-server.local dms.local;|g" /etc/nginx/sites-available/dms.conf
sudo ln -sf /etc/nginx/sites-available/dms.conf /etc/nginx/sites-enabled/dms.conf
sudo rm -f /etc/nginx/sites-enabled/default

# 3. Validate and reload Nginx
sudo nginx -t && sudo systemctl enable --now nginx && sudo systemctl reload nginx
```

Verify Nginx security rules:
- `client_max_body_size 100M;` is active for large PDF scans.
- `/courrier/` and `/uploads/` use `location ^~` proxied through `http://127.0.0.1:5000` so Express JWT authentication protects all files.
- UFW allows `22`, `80`, `443` and denies direct external access to `3000`, `5000`, `27017` (`sudo ufw status verbose`).

*(Optional)* Distribute `/etc/ssl/dms/dms-selfsigned.crt` (never `.key`) to client PCs so browsers trust the certificate:
- **Windows (Admin PowerShell)**: `certutil -addstore -f "Root" .\dms-selfsigned.crt`
- **Ubuntu/Linux**: `sudo cp dms-selfsigned.crt /usr/local/share/ca-certificates/ && sudo update-ca-certificates`

---

## 7. Automated Daily Backups & Log Rotation

### 7.1 Logrotate

```bash
sudo cp /var/www/dms/deploy/ubuntu/logrotate/dms /etc/logrotate.d/dms
sudo sed -i '1i su dms dms' /etc/logrotate.d/dms
sudo chown root:root /etc/logrotate.d/dms && sudo chmod 644 /etc/logrotate.d/dms
sudo logrotate -d /etc/logrotate.d/dms
```

### 7.2 Daily Cron Backup (`mongodump` + `uploads/` + `courrier/`, 14-Day Retention)

The repository provides `deploy/scripts/backup-all.sh`, which runs `mongodump --gzip`, archives `backend/courrier/` and `backend/uploads/` into `/var/backups/dms/dms_full_backup_YYYYMMDD_HHMMSS.tar.gz`, records GGUF checksums, and safely purges archives older than 14 days (never deleting the latest valid backup).

Install a daily 02:00 `cron` job under user `dms`:
```bash
sudo -u dms crontab -e
```
Add:
```cron
0 2 * * * /usr/bin/bash /var/www/dms/deploy/scripts/backup-all.sh /var/backups/dms 14 >> /var/www/dms/logs/backup-cron.log 2>&1
```

*(Alternatively, enable the included `systemd` timer: `deploy/ubuntu/systemd/dms-backup.service` and `dms-backup.timer`.)*

Test backup and non-destructive restore (`document-management-test`):
```bash
sudo -u dms -H bash /var/www/dms/deploy/scripts/backup-all.sh /var/backups/dms 14
ls -lh /var/backups/dms/
```

---

## 8. Post-Deployment Verification Checklist

1. **Create First Administrator Account** *(interactive TTY required — no default password is seeded)*:
   ```bash
   cd /var/www/dms && sudo -u dms -H node backend/scripts/create-superadmin.js
   ```
2. **Verify Runtime Health & Logs**:
   ```bash
   sudo -u dms -H pm2 status
   sudo -u dms -H pm2 logs dms-backend --lines 50
   curl -sk https://<SERVER_IP>/api/health
   node /var/www/dms/deploy/scripts/smoke-test.mjs http://127.0.0.1:5000
   ```
3. **Verify Storage Permissions**:
   ```bash
   sudo -u dms test -w /var/www/dms/backend/uploads && sudo -u dms test -w /var/www/dms/backend/courrier && echo "Storage writable OK"
   ```
4. **Update Organization Settings & Security**:
   - Sign in at `https://<SERVER_IP>` with the newly created `Admin` account.
   - Change any temporary or initial user passwords immediately.
   - Open **Administration & Models -> Organization Settings** (`/dashboard/organization`) and set the Organization Name to **`Administration de Cryptage`** (and bilingual Arabic/French headers/logos as needed).
5. **Rebuild Semantic Search Index (if GGUF models are installed)**:
   ```bash
   sudo -u dms -H bash -c 'cd /var/www/dms && set -a && source .env && set +a && node backend/scripts/indexDocuments.js --force'
   ```
6. **Verify A4 Print Layouts**:
   - Open **HR -> Daily Attendance** (`/dashboard/hr/attendance`) and preview/print the **Daily Attendance Sheet (A4 Portrait)**.
   - Open **HR -> Monthly Attendance Report** (`/dashboard/hr/attendance/report`) and verify **A4 Landscape** alignment, bilingual localization, and clean print pagination in both `AR` (RTL) and `FR` (LTR).
