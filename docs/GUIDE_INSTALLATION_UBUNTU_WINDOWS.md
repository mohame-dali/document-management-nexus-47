# Guide d'installation et de déploiement DMS — Ubuntu 24.04 LTS (`noble`) & Windows Server

> **AVERTISSEMENT CRITIQUE DE RECETTE, DE SÉCURITÉ ET DE DISCIPLINE CODE-FIRST**  
> - **Données fictives uniquement en recette** : ne pas exposer l'application en production réelle ni importer de données réelles (courriers, pièces jointes, dossiers RH, comptes nominatifs réels) tant que vous n'avez pas validé `check-env.mjs`, `smoke-test.mjs` et la matrice RBAC sur **`https://<SERVER_IP>`** (ou `https://dms-server.local`).  
> - **Règle stricte Code-First (serveur de production immuable)** : **ne jamais modifier manuellement un fichier applicatif dans `/var/www/dms/` sur le serveur cible**. Tout correctif (modèle Mongoose, contrôleur, configuration) doit être validé dans le dépôt source, versionné, puis redéployé proprement via `rsync` et `deploy/ubuntu/deploy.sh`.  
> - **Convention des marqueurs de statut dans ce guide** :
>   - **`[INTÉGRÉ DANS LE DÉPÔT]`** : code, correctif ou script présent et vérifié dans les fichiers sources actuels du dépôt.
>   - **`[VALIDÉ SUR UBUNTU 24.04]`** : comportement confirmé sur le terrain lors du déploiement Ubuntu 24.04 LTS (`noble`) (architecture KVM, proxy, `.env`, Mongoose 9 / MongoDB 8.0, PM2, Nginx).
>   - **`[À VALIDER]`** : étape, script automatisé ou recette devant être exécutée et validée de bout en bout sur la VM cible (ou sur Windows Server).
> - **Convention IP agnostique** : `<SERVER_IP>` désigne l'adresse IP statique attribuée au moment du déploiement (et `dms-server.local` le nom mDNS/local optionnel). Dès que `<SERVER_IP>` est assignée, mettez à jour `ALLOWED_ORIGINS`, `CORS_ORIGINS`, `CLIENT_URL` et `FRONTEND_URL` dans `/var/www/dms/.env` ainsi que `server_name` dans `/etc/nginx/sites-available/dms`.

---

## Environnement cible Ubuntu 24.04 LTS (`noble`)

| Paramètre | Valeur cible | Impact direct dans ce guide |
|---|---|---|
| **OS & Hyperviseur** | **Ubuntu 24.04 LTS (`noble`)** sous **QEMU/KVM** (`virt-manager`, domaine `dms-Ubuntu-24-04-PC-Q35-ICH9-2009`) | `[VALIDÉ SUR UBUNTU 24.04]` : gestion veille GNOME / `multi-user.target`, IP fixe Netplan `/etc/netplan/*.yaml`, verrous `apt`, proxy d'entreprise éventuel dès l'**Étape 0**. |
| **Compte système / emplacement** | Utilisateur **`dms`** — dossier **`/var/www/dms`** (`dms:dms`) | `[VALIDÉ SUR UBUNTU 24.04]` : déploiement **strictement sous `/var/www/dms`** — **ne jamais déployer dans `/home/dms/Desktop`**. |
| **Interface réseau & IP** | Interface LAN (ex. `enp1s0`), IP fixe **`<SERVER_IP>/24`** | `[À VALIDER]` : épinglage en **IP fixe `<SERVER_IP>/24`** via `/etc/netplan/*.yaml` + `sudo netplan apply` à l'**Étape 0**, impérativement **avant** la génération du certificat TLS (Étape 6). |
| **Base de données** | **MongoDB 8.0** (`noble`) + `mongodb-database-tools` | `[INTÉGRÉ DANS LE DÉPÔT]` / `[VALIDÉ SUR UBUNTU 24.04]` : installée et durcie via `deploy/ubuntu/install-mongodb.sh` (`document-management`, `?authSource=document-management`, `bindIp: 127.0.0.1`, commandes `mongosh --eval` avec `db.getSiblingDB(...)`). |
| **Runtime, Port & Reverse Proxy** | **Node.js 22 LTS**, **Express 5**, **Mongoose 9**, runtime unifié sur **`PORT=5000`** via **PM2 (`dms-backend`)** derrière **Nginx** | `[INTÉGRÉ DANS LE DÉPÔT]` : `https://<SERVER_IP>` (et `https://dms-server.local`), certificat SAN `IP:<SERVER_IP>` + `DNS:dms-server.local` sous `/etc/ssl/dms/`, UFW bloque `3000`, `5000`, `27017`. |
| **Modèles IA locaux (GGUF)** | `/var/www/dms/models/` | `[INTÉGRÉ DANS LE DÉPÔT]` : `ALLaM-AI_ALLaM-7B-Instruct-preview-Q4_K_M.gguf` + `bge-m3-q4_k_m.gguf` exécutés en worker IPC isolé (`node-llama-cpp`). |

---

## Sommaire du guide

- **Partie 1 — Prérequis communs, référence technique, audit Mongoose 9 & matrice RBAC**
- **Partie 2 — Déploiement linéaire sur Ubuntu 24.04 LTS (`noble`) : Étape 0 → Étape 7**
  - **Étape 0** : Préparation VM QEMU/KVM, IP fixe `<SERVER_IP>/24` via Netplan, proxy d'entreprise (`apt`/`npm`/caractères spéciaux), énergie/GNOME, SSH & verrous `apt`
  - **Étape 1** : Initialisation système via `deploy/ubuntu/setup-system.sh`
  - **Étape 2** : Installation et sécurisation de MongoDB 8.0 (`noble`), attente `mongod` et vérifications `db.getSiblingDB(...)`
  - **Étape 3** : Pré-contrôle code (hooks Mongoose 9), synchronisation `rsync` vers `/var/www/dms/`, installation `npm ci` (ou repli `rsync node_modules` + `npm rebuild` sous proxy `407`) et `.env` unique (`chmod 600`, cron quoté `INDEX_RETRY_CRON='*/10 * * * *'`)
  - **Étape 4** : Modèles `.gguf` (téléchargement ou `rsync`), `npm run build` et initialisation des données (**Scénario A : base vierge + `create-superadmin.js`** vs **Scénario B : migration `mongodump`/`mongorestore`**)
  - **Étape 5** : Supervision PM2 (`dms-backend` via `ecosystem.config.cjs`), `pm2 startup` et validation reboot sans session GNOME
  - **Étape 6** : Nginx (`/etc/nginx/sites-available/dms`), certificat auto-signé SAN `IP:<SERVER_IP>`, import sur poste client et pare-feu `ufw`
  - **Étape 7** : `logrotate`, sauvegarde `/var/backups/dms`, test de restauration, scanner USB QEMU/KVM et recette `smoke-test.mjs` / HTTPS / RBAC
- **Partie 3 — Bonnes pratiques de déploiement (Deployment Best Practices), exploitation & dépannage**
- **Partie 4 — Déploiement sur Windows Server & recette Windows** (`[À VALIDER]`)

---

# PARTIE 1 : PRÉREQUIS COMMUNS, RÉFÉRENCE TECHNIQUE & RBAC

## 1. Matériel requis (`[INTÉGRÉ DANS LE DÉPÔT]` / `[VALIDÉ SUR UBUNTU 24.04]`)

| Ressource | Exigence déduite du code | Source vérifiée (`fichier:ligne`) | Recommandation VM cible (`dms-Ubuntu-24-04-PC-Q35-ICH9-2009`) |
|---|---|---|---|
| **RAM** | **16 Go minimum** sans bureau ; **18 à 24 Go recommandés** avec GNOME Desktop actif | `ecosystem.config.cjs:34` (`max_memory_restart: '6G'`) ; `server.ts:82` (~5 Go préchargés) ; `MODELS.md:18` | Allouer **18 à 24 Go** tant que GNOME est actif (ou **16 Go** en basculant en `multi-user.target` à l'Étape 0), plus 2–4 Go de swap de secours. |
| **CPU** | **4 cœurs physiques minimum** (`LLAMA_THREADS` calculé à `os.cpus().length / 2`) | `server.ts:43-48` ; `MODELS.md:18,76` | **4 à 8 vCPU** en mode KVM **`host-passthrough`** (expose AVX/AVX2 pour `node-llama-cpp`), sans surallouer par rapport aux cœurs physiques de l'hôte. |
| **GPU** | Optionnel (`LLAMA_GPU_LAYERS=0` = 100 % CPU ; `>0` = CUDA/Vulkan) | `backend/workers/aiWorker.js` ; `MODELS.md:78-79` | **`LLAMA_GPU_LAYERS=0`** (inférence CPU pure en VM sans GPU PCI passthrough VFIO). |
| **Disque (`qcow2`)** | ~5 Go pour les 2 `.gguf` + `node_modules` + build C++ + OS + MongoDB + `courrier/` + `uploads/` + `/var/backups/dms` | `scripts/download-models.js` ; `MODELS.md:11-12` ; `deploy/scripts/backup-all.sh:98-117` | **120 Go à 250 Go+ `qcow2`** (`preallocation=metadata` recommandé) selon volumétrie PDF et 14 jours de rétention backup. |

---

## 2. Système, Node.js 22, Express 5, Mongoose 9.x et MongoDB 8.0

- **OS cible Ubuntu (`[VALIDÉ SUR UBUNTU 24.04]`)** : **Ubuntu 24.04 LTS (`noble`)** sous QEMU/KVM (`dms-Ubuntu-24-04-PC-Q35-ICH9-2009`).
- **OS cible Windows Server (`[À VALIDER]`)** : **Windows Server 2019 / 2022** (traité en Partie 4).
- **Runtime Node.js (`[INTÉGRÉ DANS LE DÉPÔT]`)** : `deploy/scripts/check-env.mjs:59-67` exige **Node.js `>= 22.x`**. `deploy/ubuntu/setup-system.sh:112-121` installe **Node.js 22.x LTS** via NodeSource (ne jamais installer Node via Snap).
- **Alignement Express 5 & Mongoose 9 (`[INTÉGRÉ DANS LE DÉPÔT]`)** : `package.json:70,81` et `backend/package.json:15,21` utilisent **`"express": "^5.2.1"`** et **`"mongoose": "^9.10.2"`**. Toutes les installations NPM s'exécutent **uniquement à la racine** (`/var/www/dms`) pour conserver un unique `node_modules/`.
- **Point d'audit critique Mongoose 9.x (`[VALIDÉ SUR UBUNTU 24.04]`)** :
  - Sous **Mongoose 9**, les hooks `async` (`pre('save', async function () { ... })`) **ne reçoivent plus de callback `next`** : appeler `next()` dans un hook `async` lève **`TypeError: next is not a function`**.
  - **Constat vérifié dans le dépôt** : `backend/models/User.js:103-113` contient encore `userSchema.pre('save', async function(next) { ... next(); })` (qui échoue lors de `User.create(...)` dans `backend/scripts/create-superadmin.js:155`), tandis que les hooks synchrones (`backend/models/User.js:92,132` et `backend/models/Template.js:51`) conservent `function(next)`.
  - **Action obligatoire avant déploiement (Code-First)** : corriger tout hook `async pre('save')` dans le dépôt source (retirer le paramètre `next` et les appels `next()`, utiliser `return;` sur sortie anticipée), vérifier avec la commande de pré-contrôle de l'Étape 3.1, puis déployer par `rsync`.
- **Version MongoDB (`[INTÉGRÉ DANS LE DÉPÔT]` / `[VALIDÉ SUR UBUNTU 24.04]`)** : sur Ubuntu 24.04 (`noble`), `deploy/ubuntu/install-mongodb.sh:48-61` détecte `noble` et installe **MongoDB 8.0 Community** + `mongodb-database-tools` (`mongodump`, `mongorestore`).

---

## 3. Ports réseau, URL cible et stratégie TLS (`[INTÉGRÉ DANS LE DÉPÔT]`)

| Paramètre réseau | Valeur / Règle | Preuve vérifiée (`fichier:ligne`) |
|---|---|---|
| **Port interne Node.js (`PORT`)** | **`5000`** (écoute sur `0.0.0.0:5000`, `server.ts:518`) | `ecosystem.config.cjs:42` (`PORT: 5000`), `deploy/ubuntu/dms.nginx.conf:7,73,83,94,114,130`, `deploy/ubuntu/deploy.sh:53`, `deploy/ubuntu/rollback.sh:36`, `deploy/scripts/check-env.mjs:49` (`EXPECTED_PORT = '5000'`), `deploy/windows/web.config:30`. *(Note : `server.ts:447` utilise `3000` uniquement si `PORT` est absent ou vaut `8080`.)* |
| **Ports exposés via Nginx / IIS** | **`80/tcp`** (redirection `301` → HTTPS) et **`443/tcp`** (HTTPS) | `deploy/ubuntu/dms.nginx.conf:17-36`, `deploy/ubuntu/setup-system.sh:145-146`. |
| **Ports bloqués de l'extérieur** | **`3000/tcp`**, **`5000/tcp`** et **`27017/tcp`** (MongoDB sur `127.0.0.1`) | `deploy/ubuntu/setup-system.sh:148-150`, `deploy/ubuntu/install-mongodb.sh:121`. |
| **Adresse et origine HTTPS** | **`https://<SERVER_IP>`** (et optionnellement `https://dms-server.local` ; `server_name <SERVER_IP> dms-server.local;`, SAN `IP:<SERVER_IP>`, `DNS:dms-server.local`) | `deploy/ubuntu/scripts/gen-selfsigned-cert.sh:18,48-59`, `server.ts:129-167,170-183,226-240`. Obligatoire en HTTPS car `NODE_ENV=production` force `cookie.secure = true` (`backend/controllers/auth/utils.js:17-19`). |

---

## 4. Dépendances système selon l'architecture réelle (`[INTÉGRÉ DANS LE DÉPÔT]`)

| Rôle dans le DMS | Preuve code (`fichier:ligne`) | Composants Ubuntu 24.04 (`setup-system.sh` / `install-mongodb.sh`) | Composants Windows Server (`install-prereqs.ps1`) |
|---|---|---|---|
| **Runtime JS/TS** | `package.json:7,9,137` ; `ecosystem.config.cjs:15-27` | `nodejs` (`22.x` NodeSource), `pm2` (`npm i -g pm2`), `git`, `curl` (`setup-system.sh:66-127`) | `nodejs-lts` (`22.14.0`), `git`, `nssm` (`install-prereqs.ps1:42-43,71`) |
| **Compilation native IA (`node-llama-cpp`)** | `package.json:85` ; `backend/workers/aiWorker.js` | `build-essential`, `cmake`, `pkg-config` (`setup-system.sh:72-74`) | `visualstudio2022buildtools` (`VCTools`), `cmake` (`install-prereqs.ps1:47-48`) |
| **Base de données & dump/restore** | `backend/config/db.js:58-62` ; `backup-all.sh:65` ; `restore-all.sh:141-144` | **`mongodb-org` 8.0**, `mongodb-database-tools` (`install-mongodb.sh:53-55,73`) | `mongodb`, `mongodb-database-tools` (`install-prereqs.ps1:52-53`) |
| **OCR & conversion PDF** | `backend/utils/ocrProcessor.js:11,64` | `tesseract-ocr`, `tesseract-ocr-ara`, `tesseract-ocr-fra`, `poppler-utils`, `imagemagick` (`setup-system.sh:81-86`) + `tesseract-ocr-eng` | `tesseract` (`ara`, `fra`, `eng` dans `tessdata`), `poppler`, `imagemagick` (optionnel) |
| **Numérisation physique (Scanner)** | `backend/utils/scanner/index.js` ; `linux/scannerDetection.js` ; `windows/scannerDetection.js` | **SANE** : `sane-utils`, `img2pdf`, utilisateur **`dms`** dans **`scanner,lp`** (`setup-system.sh:87-103`) | **WIA via PowerShell** : service `stisvc` + pilote WIA constructeur |
| **Reverse Proxy HTTPS & rotation** | `deploy/ubuntu/dms.nginx.conf` ; `deploy/windows/web.config` | `nginx`, `ufw`, `openssl` (`setup-system.sh:75-76`, `gen-selfsigned-cert.sh`), `logrotate` | IIS (`Web-Server`, `Web-WebSockets`), **URL Rewrite 2.1**, **ARR 3.0** |
| **Redis / Bull** | `backend/jobs/ocrQueue.js` ; `package.json` | **NON REQUIS** (files non branchées dans `server.ts`) | **NON REQUIS** |

---

## 5. Variables d'environnement (`.env` racine unique) (`[INTÉGRÉ DANS LE DÉPÔT]` / `[VALIDÉ SUR UBUNTU 24.04]`)

> **Règles impératives** :
> 1. `server.ts:39-40` lit `backend/.env` puis `.env` racine en fallback, tandis que `deploy/ubuntu/deploy.sh:33-51`, `rollback.sh:25-35`, `backup-all.sh:24-34` et `restore-all.sh:49-59` chargent `.env` racine via **`source`**. Conservez **un unique fichier `/var/www/dms/.env`** (`chmod 600`, `dms:dms`) et supprimez tout `backend/.env`.
> 2. **Quoter impérativement les expressions cron (`INDEX_RETRY_CRON='*/10 * * * *'`)** : sans guillemets simples, `source .env` sous `bash` déclenche une expansion glob (`*`) qui corrompt la variable en liste de fichiers du répertoire courant !
> 3. **Encoder les caractères spéciaux (`$`, `@`, `:`, `/`, `?`, `#`, `%`)** dans `MONGODB_URI`, `HTTP_PROXY` et `HTTPS_PROXY` (ex. `$` → `%24`) ou privilégier des mots de passe applicatifs générés en hexadécimal (`openssl rand -hex 24`).

### Tableau de référence des variables `.env`

| Variable | Obligatoire | Rôle vérifié dans le code (`fichier:ligne`) | Valeur cible Ubuntu (`<SERVER_IP>`) |
|---|---|---|---|
| `NODE_ENV` | **Oui** | Sert `dist/` (`server.ts:506-511`), exige `JWT_SECRET` (`server.ts:54-58`), exige MongoDB au boot (`server.ts:475-491`), active `cookie.secure=true` (`auth/utils.js:17-19`) et HSTS (`server.ts:197-201`). | `production` |
| `PORT` | **Oui** | Port d'écoute Express (`server.ts:447,518`) et contrôle `check-env.mjs:49,80-87`. | `5000` |
| `MONGODB_URI` | **Oui** | Connexion Mongoose (`backend/config/db.js:27-62`) + `mongodump`/`mongorestore`. **`authSource` doit correspondre à `document-management`** (`install-mongodb.sh:106-113,141`). | `mongodb://dms_app_user:<MOT_DE_PASSE_HEX>@127.0.0.1:27017/document-management?authSource=document-management` |
| `JWT_SECRET` | **Oui** | Signature/vérification JWT (`server.ts:54-58`, `auth.js`, `sockets/index.js`). Minimum 32 car. (`check-env.mjs:48`), recommandé 96 car. hex (`openssl rand -hex 48`). | `<SORTIE_OPENSSL_RAND_HEX_48>` |
| `JWT_EXPIRE` | Recommandée | Durée du jeton JWT (`server.ts:64`, `User.js` ; défaut code `30d`). | `8h` |
| `JWT_COOKIE_EXPIRE` | Recommandée | Durée du cookie HTTP-only en jours (`server.ts:65`, `auth/utils.js:8` ; défaut code `30`). | `1` |
| `ALLOWED_ORIGINS` / `CORS_ORIGINS` | **Oui** | Liste blanche CORS Express & Socket.IO séparée par virgules (`server.ts:129-167,170-183,226-240`). Également compléter `CLIENT_URL` et `FRONTEND_URL`. | `https://<SERVER_IP>,https://dms-server.local` |
| `DOCUMENT_PATH` | Recommandée | Lecture fichiers (`fileController.js`), `check-env.mjs:159`, `backup-all.sh:75`, `restore-all.sh:157`. | `/var/www/dms/backend/courrier` |
| `UPLOAD_DIR` | Recommandée | Téléversements & avatars (`server.ts:280-282`, `middleware/upload.js:12-14`, `check-env.mjs:160`, `backup-all.sh:76`). | `/var/www/dms/backend/uploads` |
| `UPLOAD_PATH` | Recommandée | Module scanner (`scannerConfig.js:11`) et avatars (`server.ts:281`). Aligner sur `UPLOAD_DIR`. | `/var/www/dms/backend/uploads` |
| `BACKUP_DIR` / `BACKUP_PATH` / `BACKUP_ROOT` | **Oui (aligner)** | Utilisées par `backupScheduler.js`, `check-env.mjs:161`, `deploy.sh:54`, `backend/controllers/backup.js` et `scripts/backup-mongo.sh`. **Strictement identiques.** | `/var/backups/dms` |
| `LLAMA_CHAT_MODEL_PATH` | Recommandée | Modèle GGUF Chat (`ollamaService.js`, `server.ts:455`, `check-env.mjs:184`). | `/var/www/dms/models/ALLaM-AI_ALLaM-7B-Instruct-preview-Q4_K_M.gguf` |
| `LLAMA_EMBEDDING_MODEL_PATH` | Recommandée | Modèle GGUF Embedding (`ollamaService.js`, `server.ts:456`, `check-env.mjs:185`). | `/var/www/dms/models/bge-m3-q4_k_m.gguf` |
| `LLAMA_THREADS` / `LLAMA_GPU_LAYERS` | Non | Cœurs CPU (`server.ts:43-48`) et couches GPU (`0` = CPU pur, `aiWorker.js`). | `4` / `0` |
| `LLAMA_CONTEXT_SIZE` / `AI_WORKER_*` | Non | Contexte GGUF (`2048`), concurrence (`1`), timeout démarrage (`10000` ms). | `2048` / `1` / `10000` |
| `DISABLE_AI_WARMUP` | Non | Si `true`, désactive le préchargement IA 5s après boot (`server.ts:68`). | `false` |
| `INDEX_RETRY_CRON` | Non | Planification rattrapage RAG (`indexRetryScheduler.js`). **Guillemets simples obligatoires** contre globbing `bash` ! | `'*/10 * * * *'` |
| `OCR_MAX_PAGES` / `OCR_PAGE_TIMEOUT_MS` | Non | Limite pages PDF (`50`) et timeout par page (`60000` ms) (`ocrProcessor.js:12-13`). | `50` / `60000` |
| `SCANNER_ENABLED` / `SCANNER_*` | Non | Pilotage SANE/WIA côté serveur (`scannerConfig.js:15-18`). Laisser `false` sans scanner USB passthrough. | `false` / *(vide)* / `300` / `pdf` |
| `CLAMAV_ENABLED` | Non | Scan antivirus optionnel ClamAV (`false` par défaut, `fileSecurity.js:392`). | `false` |
| `HTTP_PROXY` / `HTTPS_PROXY` / `NO_PROXY` | Si proxy | Proxy d'entreprise encodé (`$` → `%24`) pour `curl` / `scripts/download-models.js` ; **`NO_PROXY` obligatoire** pour exclure `127.0.0.1,localhost,<SERVER_IP>`. | `http://user:pass%24@proxy.domaine:port` / `127.0.0.1,localhost,<SERVER_IP>` |
| `VITE_API_URL` | Non | Compilé dans Vite (`src/services/apiService.ts`, défaut `/api`). Laisser vide derrière Nginx même origine. | *(vide)* |

### Note d'exécution : `tsx` vs `npm start` (`node server.ts`)
- **`[INTÉGRÉ DANS LE DÉPÔT]`** : `ecosystem.config.cjs:15-27` et `deploy/windows/install-service.ps1` démarrent `server.ts` via **`tsx`** (`./node_modules/.bin/tsx server.ts`). `package.json:9` définit `"start": "node server.ts"`, mais `server.ts` contient des annotations TypeScript (`err: Error`, `interface AppError`, `server.ts:34,381`). En production, **toujours exécuter `server.ts` via `tsx` (`ecosystem.config.cjs`)**, et installer toutes les dépendances (`npm ci` sans `--omit=dev`) afin que `tsx` et `vite` (pour `npm run build`) restent présents.

---

## 6. Matrice finale des rôles RBAC (`[INTÉGRÉ DANS LE DÉPÔT]`)

| Rôle (`user.role` / attribut) | Périmètre et droits effectifs | Restrictions strictes |
|---|---|---|
| **`Admin`** | Gestion **exclusive** des **Utilisateurs** (`/dashboard/admin/users*`), des **Départements**, des **Paramètres de l'organisation** (`/dashboard/organization`), de la **Piste d'audit** (`/dashboard/admin/audit-logs`), de Swagger `/api-docs` et de l'administration globale. | Seul rôle autorisé à créer, modifier, verrouiller/déverrouiller, désactiver, restaurer ou supprimer des comptes utilisateurs. N'accède pas aux onglets Modèles, Organigramme ni Options de documents. |
| **`rh_manager`** *(rôle `AdminDepartment` rattaché au département RH)* | Gestion RH et Pointage **inter-départements** (`/dashboard/hr/*` : Personnel, Pointage quotidien & fiche A4 Portrait, Situation globale / Congés, Motifs d'absence, Stages, Rapport mensuel A4 Paysage). | **Aucun accès** à la Gestion des Utilisateurs (`/dashboard/admin/users*`) ni aux paramètres système réservés à `Admin`. |
| **`AdminTuningDesk`** | Gestion des **Options de courrier et de numérotation** (`/dashboard/organization/document-options`), modèles et flux courrier autorisés. | **Aucun accès** à la Gestion des Utilisateurs, aux paramètres globaux ni au module RH inter-départements. |
| **`Directeur`** *(ou `Director`)* | **Visibilité exécutive** sur le tableau de bord de direction (`/dashboard`) et supervision des courriers/départements. | **Aucun accès** à la Gestion des Utilisateurs ni à la modification des paramètres système. |
| **`AdminDepartment` (hors RH) / `BO` / `User`** | Périmètre limité à leur département et aux opérations courrier / archives / messagerie interne assignées (`/dashboard/mail/*`, `/dashboard/folders`, `/dashboard/messages`). | Pas d'accès au tableau de bord exécutif ni aux consoles `Admin` / `rh_manager`. |

---

# PARTIE 2 : DÉPLOIEMENT LINÉAIRE SUR UBUNTU 24.04 LTS (`noble`)

> **Convention stricte** : Exécuter les étapes dans l'ordre exact **Étape 0 → Étape 7**. L'application vit **exclusivement dans `/var/www/dms`** sous **`dms:dms`** — **jamais dans `/home/dms/Desktop`**.

---

## Étape 0 — Préparation VM QEMU/KVM, IP fixe `<SERVER_IP>`, Proxy d'entreprise, énergie & verrous `apt` (`[VALIDÉ SUR UBUNTU 24.04]` / `[À VALIDER]`)

### 0.1 Réglages hyperviseur QEMU/KVM (sur l'hôte physique) (`[INTÉGRÉ DANS LE DÉPÔT]`)
1. **CPU, RAM, Disque & Réseau (`virt-manager` / `virsh`)** :
   - **CPU** : mode **`host-passthrough`** (expose AVX/AVX2 pour `node-llama-cpp`), **4 à 8 vCPU** sans dépasser les cœurs physiques de l'hôte.
   - **RAM** : **18 à 24 Go** si GNOME reste actif (ou **16 Go** si bascule en `multi-user.target` au §0.4), et désactiver le *Memory Ballooning* (`<memballoon model='none'/>` via `sudo virsh edit dms-Ubuntu-24-04-PC-Q35-ICH9-2009`).
   - **Disque** : **`qcow2`** sur bus **VirtIO** (`/dev/vda`).
   - **Réseau KVM** : mode **Bridge** sur le LAN pour joindre `<SERVER_IP>` depuis les postes clients.
2. **Démarrage automatique de la VM** :
   ```bash
   sudo virsh autostart dms-Ubuntu-24-04-PC-Q35-ICH9-2009
   virsh dominfo dms-Ubuntu-24-04-PC-Q35-ICH9-2009 | grep -iE 'Name|State|Autostart|CPU|Max memory'
   ```

### 0.2 Configurer une IP statique `<SERVER_IP>/24` via Netplan (`/etc/netplan/*.yaml`) (`[À VALIDER]`)
> Un changement d'IP DHCP casserait `ALLOWED_ORIGINS`, `CORS_ORIGINS`, `server_name` Nginx et le SAN du certificat TLS.

```bash
# 1) Identifier l'interface (<INTERFACE>, ex. enp1s0), passerelle (<GATEWAY_IP>) et DNS (<DNS_IP>) :
ip -br link && ip -br addr && ip route show default
resolvectl status | grep -E 'DNS Servers|Current DNS'
ls -la /etc/netplan/

# 2) Sauvegarder Netplan puis créer /etc/netplan/01-dms-static.yaml :
sudo cp -a /etc/netplan /etc/netplan.bak.$(date +%Y%m%d)

sudo tee /etc/netplan/01-dms-static.yaml > /dev/null <<'EOF'
network:
  version: 2
  # Sur Ubuntu Desktop géré par NetworkManager, décommenter la ligne suivante :
  # renderer: NetworkManager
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
sudo netplan try
sudo netplan apply
ip -br addr show dev <INTERFACE>
```
*(Optionnel — nom local `dms-server.local`)* :
```bash
sudo hostnamectl set-hostname dms-server
grep -q "dms-server.local" /etc/hosts || echo "<SERVER_IP> dms-server dms-server.local" | sudo tee -a /etc/hosts
sudo apt-get update && sudo apt-get install -y avahi-daemon
sudo systemctl enable --now avahi-daemon
```

### 0.3 Environnement derrière un Proxy d'entreprise (HTTP/HTTPS avec authentification) (`[VALIDÉ SUR UBUNTU 24.04]`)
> **Si votre serveur est connecté directement à Internet sans proxy, ignorez le §0.3.**  
> **Règle critique d'encodage des caractères spéciaux** : si le mot de passe du proxy contient `$`, `@`, `:`, `/`, `?`, `#`, `%` ou `!`, vous **devez** l'encoder en pourcentage (ex. `$` → **`%24`**, `@` → **`%40`**) et toujours encadrer les URLs de proxy par des **guillemets simples `'...'`** pour empêcher `bash` d'interpréter `$var` comme une variable vide !

1. **Configurer `apt` via `/etc/apt/apt.conf.d/99proxy`** *(recommandé plutôt que de dépendre de `sudo -E`)* :
   ```bash
   sudo tee /etc/apt/apt.conf.d/99proxy > /dev/null <<'EOF'
   Acquire::http::Proxy "http://<PROXY_USER>:<PROXY_PASS_URL_ENCODED>@<PROXY_HOST>:<PROXY_PORT>/";
   Acquire::https::Proxy "http://<PROXY_USER>:<PROXY_PASS_URL_ENCODED>@<PROXY_HOST>:<PROXY_PORT>/";
   EOF
   sudo chmod 600 /etc/apt/apt.conf.d/99proxy
   ```
2. **Exporter le proxy dans l'environnement système (`/etc/environment`) et exclure le trafic local (`no_proxy`)** :
   ```bash
   sudo tee -a /etc/environment > /dev/null <<'EOF'
   HTTP_PROXY="http://<PROXY_USER>:<PROXY_PASS_URL_ENCODED>@<PROXY_HOST>:<PROXY_PORT>"
   HTTPS_PROXY="http://<PROXY_USER>:<PROXY_PASS_URL_ENCODED>@<PROXY_HOST>:<PROXY_PORT>"
   NO_PROXY="127.0.0.1,localhost,<SERVER_IP>,dms-server.local"
   http_proxy="http://<PROXY_USER>:<PROXY_PASS_URL_ENCODED>@<PROXY_HOST>:<PROXY_PORT>"
   https_proxy="http://<PROXY_USER>:<PROXY_PASS_URL_ENCODED>@<PROXY_HOST>:<PROXY_PORT>"
   no_proxy="127.0.0.1,localhost,<SERVER_IP>,dms-server.local"
   EOF
   ```
   *(Toujours vérifier `NO_PROXY` avant de lancer `curl` ou `smoke-test.mjs` sur `http://127.0.0.1:5000`, sinon la requête locale traverse le proxy d'entreprise et échoue !)*
3. **Tester `curl` et configurer `npm` sous l'utilisateur `dms`** :
   ```bash
   curl -fsSI --noproxy '' -x 'http://<PROXY_USER>:<PROXY_PASS_URL_ENCODED>@<PROXY_HOST>:<PROXY_PORT>' https://registry.npmjs.org/ | head -n 5

   sudo -u dms -H bash -c '
     npm config set proxy '\''http://<PROXY_USER>:<PROXY_PASS_URL_ENCODED>@<PROXY_HOST>:<PROXY_PORT>'\''
     npm config set https-proxy '\''http://<PROXY_USER>:<PROXY_PASS_URL_ENCODED>@<PROXY_HOST>:<PROXY_PORT>'\''
     npm config set noproxy "127.0.0.1,localhost,<SERVER_IP>"
   '
   ```
   *(Remarque terrain : certains proxys NTLM/Kerberos d'entreprise rejettent Node/`npm` avec **HTTP `407 Proxy Authentication Required`** même lorsque `apt` et `curl` passent. Dans ce cas, utilisez la **procédure de repli fiable par synchronisation `rsync` de `node_modules` + `npm rebuild`** documentée à l'Étape 3.3.)*

### 0.4 Énergie (veille/GNOME), agents KVM, locales, SSH, verrous `apt` et snapshot (`[VALIDÉ SUR UBUNTU 24.04]` / `[À VALIDER]`)
1. **Empêcher toute veille ou hibernation** :
   ```bash
   sudo systemctl mask sleep.target suspend.target hibernate.target hybrid-sleep.target

   sudo mkdir -p /etc/systemd/logind.conf.d
   sudo tee /etc/systemd/logind.conf.d/99-dms-no-sleep.conf > /dev/null <<'EOF'
   [Login]
   HandleSuspendKey=ignore
   HandleSuspendKeyLongPress=ignore
   HandleHibernateKey=ignore
   HandleHibernateKeyLongPress=ignore
   HandleLidSwitch=ignore
   HandleLidSwitchExternalPower=ignore
   HandleLidSwitchDocked=ignore
   IdleAction=ignore
   EOF
   sudo systemctl restart systemd-logind
   ```
   Dans une session terminal GNOME :
   ```bash
   gsettings set org.gnome.settings-daemon.plugins.power sleep-inactive-ac-type 'nothing'
   gsettings set org.gnome.settings-daemon.plugins.power sleep-inactive-battery-type 'nothing'
   gsettings set org.gnome.desktop.session idle-delay 0
   gsettings set org.gnome.desktop.screensaver lock-enabled false
   ```
   *(Option RAM si VM ≤ 16 Go : `sudo systemctl set-default multi-user.target && sudo reboot` après configuration initiale.)*
2. **Agents KVM, fuseau horaire & locales `fr`/`ar`** :
   ```bash
   sudo apt-get update
   sudo apt-get install -y qemu-guest-agent spice-vdagent locales
   sudo systemctl enable --now qemu-guest-agent
   sudo timedatectl set-timezone Africa/Tunis && sudo timedatectl set-ntp true
   sudo sed -i 's/^# *\(fr_FR.UTF-8 UTF-8\)/\1/' /etc/locale.gen
   sudo sed -i 's/^# *\(ar_TN.UTF-8 UTF-8\)/\1/' /etc/locale.gen
   sudo locale-gen && sudo update-locale LANG=fr_FR.UTF-8
   ```
3. **SSH durci, absence de Snap `node`/`mongo` et libération des verrous `apt`** :
   ```bash
   sudo apt-get install -y openssh-server && sudo systemctl enable --now ssh
   # Depuis le poste d'admin : ssh-copy-id dms@<SERVER_IP> && ssh dms@<SERVER_IP>
   # Une fois la connexion par clé validée :
   sudo tee /etc/ssh/sshd_config.d/99-dms-hardening.conf > /dev/null <<'EOF'
   PermitRootLogin no
   PasswordAuthentication no
   KbdInteractiveAuthentication no
   PubkeyAuthentication yes
   EOF
   sudo sshd -t && sudo systemctl restart ssh

   snap list 2>/dev/null | grep -iE 'node|mongo' && echo "ALERTE : purger snap node/mongo" || echo "OK : aucun snap node/mongo"
   while sudo fuser /var/lib/dpkg/lock-frontend >/dev/null 2>&1; do sleep 5; done
   sudo systemctl stop unattended-upgrades apt-daily.timer apt-daily-upgrade.timer 2>/dev/null || true
   sudo systemctl disable apt-daily.timer apt-daily-upgrade.timer 2>/dev/null || true
   sudo apt-get check
   ```
4. **Snapshot KVM à froid avant installation applicative** (sur l'hôte physique) :
   ```bash
   sudo virsh shutdown dms-Ubuntu-24-04-PC-Q35-ICH9-2009
   watch -n 2 virsh domstate dms-Ubuntu-24-04-PC-Q35-ICH9-2009   # Attendre "shut off"
   sudo virsh snapshot-create-as --domain dms-Ubuntu-24-04-PC-Q35-ICH9-2009 \
     --name "etape0-vm-prete-$(date +%Y%m%d-%H%M)" \
     --description "Ubuntu 24.04 pret, IP statique <SERVER_IP> figee, SSH durci"
   sudo virsh start dms-Ubuntu-24-04-PC-Q35-ICH9-2009
   ```

---

## Étape 1 — Initialisation système (`deploy/ubuntu/setup-system.sh`) (`[INTÉGRÉ DANS LE DÉPÔT]` / `[VALIDÉ SUR UBUNTU 24.04]`)

- **Fichier source** : `deploy/ubuntu/setup-system.sh:1-157`.
- **Fonctions intégrées (`[INTÉGRÉ DANS LE DÉPÔT]`)** :
  - Attente des verrous APT/DPKG (`wait_for_apt_lock()`, `:29-45`).
  - Fuseau `Africa/Tunis`, `apt-get update && apt-get upgrade -y`, outils C++ (`build-essential cmake pkg-config`), `nginx`, `ufw`.
  - Outils OCR/PDF/scan : `tesseract-ocr`, `tesseract-ocr-ara`, `tesseract-ocr-fra`, `poppler-utils`, `imagemagick`, `sane-utils`, `img2pdf` (`:81-88`).
  - Compte `dms` + groupes `scanner,lp` (`:92-104`), **Node.js 22.x LTS** NodeSource (`:112-121`) + **`pm2`** (`:124-127`).
  - Arborescence `/var/www/dms/{backend/courrier,backend/uploads/...,models,backups,logs}` et `/var/backups/dms` (`dms:dms`, `chmod 750`, `:131-138`).
  - Pare-feu **UFW** (`:142-151`) : autorise `22/tcp`, `80/tcp`, `443/tcp` ; bloque `3000/tcp`, `5000/tcp`, `27017/tcp`.
- **Compléments recommandés** : `tesseract-ocr-eng` (OCR trilingue `ara+fra+eng`) et `logrotate` (Étape 7).

```bash
# Transférer les sources (ou cloner) dans /var/www/dms, puis :
cd /var/www/dms
# Note : si derrière un proxy, conserver l'environnement ou s'appuyer sur /etc/apt/apt.conf.d/99proxy :
sudo -E bash deploy/ubuntu/setup-system.sh
sudo apt-get install -y tesseract-ocr-eng logrotate
```

### Vérification
```bash
node -v && npm -v && pm2 -v
id dms
tesseract --list-langs | grep -E 'ara|fra|eng'
command -v pdftoppm convert img2pdf scanimage
sudo ufw status verbose
ls -ld /var/www/dms /var/backups/dms
```
Attendu : `node` `v22.x`, `dms` dans `scanner` et `lp`, `ara`/`fra`/`eng` présents, `ufw` `active`.

---

## Étape 2 — Installation et sécurisation de MongoDB 8.0 (`noble`) (`[INTÉGRÉ DANS LE DÉPÔT]` / `[VALIDÉ SUR UBUNTU 24.04]`)

- **Fichier source** : `deploy/ubuntu/install-mongodb.sh:1-144` (détecte `noble` → **MongoDB 8.0** + `mongodb-database-tools`, verrouille `bindIp: 127.0.0.1`, active `security.authorization: enabled`, crée `admin_dms` sur `admin` et `dms_app_user` sur `document-management`).
- **Règles terrain critiques (`[VALIDÉ SUR UBUNTU 24.04]`)** :
  1. Utiliser des mots de passe **hexadécimaux purs** (`openssl rand -hex 24`) sans `@ / : ? # % $` pour éviter toute corruption d'URI dans `MONGODB_URI`.
  2. **Ne jamais utiliser `use <db>;` dans `mongosh --eval "..."`** : la commande interactive `use` échoue en mode `--eval`. Toujours passer par `db.getSiblingDB('document-management')` ou `db.getSiblingDB('admin')`.
  3. **Attendre que `mongod` accepte les connexions** après tout `systemctl restart mongod` avant d'exécuter une commande `mongosh` ou un script Node.

```bash
cd /var/www/dms
sudo -E bash deploy/ubuntu/install-mongodb.sh

# Attendre activement que mongod soit prêt après le redémarrage sécurisé :
until mongosh --quiet --eval "db.runCommand({ ping: 1 }).ok" 2>/dev/null | grep -q 1; do
  echo "Attente disponibilité mongod..."
  sleep 1
done
```

### Vérification (sans `use` dans `--eval`)
```bash
sudo systemctl is-active mongod && sudo systemctl is-enabled mongod
ss -ltnp | grep 27017
grep -nE 'bindIp|authorization' /etc/mongod.conf

mongosh "mongodb://dms_app_user@127.0.0.1:27017/document-management?authSource=document-management" \
  --password --quiet \
  --eval "JSON.stringify(db.getSiblingDB('document-management').runCommand({ connectionStatus: 1 }))"
```
Attendu : `active`, `enabled`, écoute exclusivement sur `127.0.0.1:27017`, `ok: 1` et `authenticatedUsers` contient `dms_app_user`.

---

## Étape 3 — Pré-contrôle du code, `rsync` vers `/var/www/dms/`, dépendances NPM et `.env` unique (`[VALIDÉ SUR UBUNTU 24.04]`)

### 3.1 Pré-contrôle dans le dépôt source (avant tout transfert — règle Code-First)
> **Règle d'or** : vérifiez la compatibilité **Mongoose 9.x** et la propreté TypeScript **dans votre dépôt source** avant de synchroniser vers le serveur. **Ne modifiez jamais `/var/www/dms/` directement en SSH.**

```bash
# Sur le poste source / CI, avant rsync :
# 1) Détecter tout hook async pre('save') qui déclarerait encore (next) — bloquant sous Mongoose 9.10.2 :
grep -rnE "pre\(['\"]save['\"],[[:space:]]*async[[:space:]]+function[[:space:]]*\([[:space:]]*next" backend/models/ && \
  echo "❌ ERREUR MONGOOSE 9 : retirer (next) et next() des hooks async dans le dépôt source !" || \
  echo "✅ OK : aucun hook async pre('save') avec next()"

# 2) Contrôle TypeScript, clés i18n et tests avant publication :
npx tsc --noEmit && node scripts/check-i18n-keys.mjs && node --test backend/tests/*.test.js
```
*(Si `backend/models/User.js:103` est signalé avec `async function(next)`, corrigez-le d'abord dans le dépôt source en `async function()` avec `return;` au lieu de `return next();` / `next();`, commitez, puis seulement lancez le transfert `rsync`.)*

### 3.2 Synchronisation propre vers `dms@<SERVER_IP>:/var/www/dms/`
```bash
# Depuis le poste source :
rsync -avz --delete \
  --exclude='.git/' --exclude='node_modules/' --exclude='backend/node_modules/' \
  --exclude='dist/' --exclude='.env' --exclude='.env.*' --exclude='backend/.env*' \
  --exclude='models/*.gguf' --exclude='backend/courrier/' --exclude='backend/uploads/' \
  --exclude='backups/' --exclude='logs/' --exclude='*.log' \
  ./ dms@<SERVER_IP>:/var/www/dms/

# Sur la VM : garantir l'arborescence, supprimer tout backend/.env concurrent et appliquer dms:dms :
sudo mkdir -p /var/www/dms/{backend/courrier,backend/uploads/attachments,backend/uploads/usersphoto,backend/uploads/personnelphoto,backend/uploads/templates,backend/uploads/temp,models,backups,logs}
sudo rm -f /var/www/dms/backend/.env
sudo chown -R dms:dms /var/www/dms
```

### 3.3 Installation des dépendances NPM (`npm ci` ou repli proxy `407` par `rsync node_modules` + `npm rebuild`)
**Option A — Standard (`npm ci` direct ou via proxy configuré) :**
```bash
sudo -u dms -H bash -c '
  cd /var/www/dms
  if [ ! -f package-lock.json ]; then
    npm install --package-lock-only
  fi
  npm ci
  npm ls mongoose
'
```

**Option B — Repli fiable si le proxy d'entreprise renvoie `407 Proxy Authentication Required` (`[VALIDÉ SUR UBUNTU 24.04]`) :**
1. Sur un poste/VM Linux **x86_64** ayant la même architecture CPU/glibc et **Node.js 22.x**, exécutez `npm ci` dans le dépôt source.
2. Synchronisez `node_modules/` vers la VM cible, puis exécutez `npm rebuild --offline` pour compiler les binaires natifs (notamment `node-llama-cpp`) pour le processeur exact de la VM :
   ```bash
   # Depuis le poste Linux x64 source :
   rsync -avz --delete ./node_modules/ dms@<SERVER_IP>:/var/www/dms/node_modules/

   # Sur la VM Ubuntu 24.04 cible :
   sudo -u dms -H bash -c '
     cd /var/www/dms
     npm rebuild --offline
     ./node_modules/.bin/tsx --version
     npm ls mongoose
   '
   ```

### 3.4 Création du `.env` unique (`/var/www/dms/.env`, `chmod 600`)
```bash
# Générer une clé JWT_SECRET forte (96 car. hex) :
JWT_GEN="$(openssl rand -hex 48)"
echo "JWT_SECRET généré (à copier dans .env) : ${JWT_GEN}"
```

```bash
sudo -u dms -H tee /var/www/dms/.env > /dev/null <<'EOF'
NODE_ENV=production
PORT=5000

# Remplacer <MOT_DE_PASSE_APP> (sans @/:?#$% non encodé) et <JWT_SECRET_HEX> :
MONGODB_URI='mongodb://dms_app_user:<MOT_DE_PASSE_APP>@127.0.0.1:27017/document-management?authSource=document-management'

JWT_SECRET=<JWT_SECRET_HEX>
JWT_EXPIRE=8h
JWT_COOKIE_EXPIRE=1

# Mettre à jour <SERVER_IP> dès attribution de l'IP statique (puis pm2 reload dms-backend --update-env) :
CLIENT_URL=https://<SERVER_IP>
FRONTEND_URL=https://<SERVER_IP>
CORS_ORIGINS=https://<SERVER_IP>,https://dms-server.local
ALLOWED_ORIGINS=https://<SERVER_IP>,https://dms-server.local

DOCUMENT_PATH=/var/www/dms/backend/courrier
UPLOAD_DIR=/var/www/dms/backend/uploads
UPLOAD_PATH=/var/www/dms/backend/uploads

BACKUP_DIR=/var/backups/dms
BACKUP_PATH=/var/backups/dms
BACKUP_ROOT=/var/backups/dms

LLAMA_CHAT_MODEL_PATH=/var/www/dms/models/ALLaM-AI_ALLaM-7B-Instruct-preview-Q4_K_M.gguf
LLAMA_EMBEDDING_MODEL_PATH=/var/www/dms/models/bge-m3-q4_k_m.gguf
LLAMA_THREADS=4
LLAMA_GPU_LAYERS=0
LLAMA_CONTEXT_SIZE=2048
DISABLE_AI_WARMUP=false
AI_WORKER_MAX_CONCURRENCY=1
AI_WORKER_STARTUP_TIMEOUT_MS=10000

# OBLIGATOIRE : guillemets simples autour de l'expression cron pour éviter le globbing bash lors de 'source .env' !
INDEX_RETRY_CRON='*/10 * * * *'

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

### Vérification
```bash
ls -la /var/www/dms/.env
test ! -f /var/www/dms/backend/.env && echo "OK : aucun backend/.env concurrent"
sudo -u dms -H bash -c 'cd /var/www/dms && set -a && source .env && set +a && printf "INDEX_RETRY_CRON=%s\n" "$INDEX_RETRY_CRON" && node deploy/scripts/check-env.mjs'
```
Attendu : `-rw------- 1 dms dms`, `INDEX_RETRY_CRON=*/10 * * * *` (jamais étendu en noms de fichiers), et `check-env.mjs` valide l'environnement (seuls les `.gguf` émettent un avertissement avant l'Étape 4).

---

## Étape 4 — Modèles `.gguf`, `npm run build` et initialisation des données (Base vierge vs Migration) (`[INTÉGRÉ DANS LE DÉPÔT]` / `[À VALIDER]`)

### 4.1 Installation des modèles GGUF (~4,26 Go + ~417 Mo)
- **Option A — Téléchargement résilient via `scripts/download-models.js`** *(gère `HTTPS_PROXY`/`HTTP_PROXY` et reprise `curl -C -`)* :
  ```bash
  sudo -u dms -H bash -c 'cd /var/www/dms && set -a && source .env && set +a && npm run download-models && npm run check-models'
  ```
- **Option B — Transfert local `rsync` (recommandé derrière proxy filtrant ou hors-ligne)** :
  ```bash
  # Depuis un poste disposant déjà des deux modèles .gguf :
  rsync -avz --progress \
    ./models/ALLaM-AI_ALLaM-7B-Instruct-preview-Q4_K_M.gguf \
    ./models/bge-m3-q4_k_m.gguf \
    dms@<SERVER_IP>:/var/www/dms/models/

  # Vérification sur la VM :
  sudo -u dms -H bash -c 'cd /var/www/dms && set -a && source .env && set +a && npm run check-models'
  ```

### 4.2 Compilation frontend Vite (`dist/`) et re-contrôle `check-env.mjs`
```bash
sudo -u dms -H bash -c 'cd /var/www/dms && npm run build'
sudo -u dms -H bash -c 'cd /var/www/dms && set -a && source .env && set +a && node deploy/scripts/check-env.mjs'
```
Attendu : `0` erreur et `0` avertissement sur `check-env.mjs`, présence de `/var/www/dms/dist/index.html`.

### 4.3 Initialisation de la base : choisir impérativement votre scénario

#### Scénario A — Déploiement neuf (base MongoDB vierge)
> **Obligatoire sur base vierge** : aucun compte utilisateur ni mot de passe par défaut n'existe dans le code source (`create-superadmin.js:106-163`). Vous devez créer le premier compte **`Admin`** (rôle maximal dans `backend/models/User.js:25`).

```bash
# Terminal TTY interactif requis (mot de passe masqué >= 12 caractères, minuscule + majuscule + chiffre) :
cd /var/www/dms && sudo -u dms -H bash -c 'set -a && source .env && set +a && node backend/scripts/create-superadmin.js'
```

#### Scénario B — Migration depuis une base existante (`mongodump` / `mongorestore` ou `restore-all.sh`)
> Utilisez ce scénario si vous reprenez une base existante ou restaurez une archive DMS complète (dans ce cas, **ne lancez pas** `create-superadmin.js` car le compte `Admin` existe déjà dans la base restaurée).

```bash
# 1) Sur le serveur source (export MongoDB compressé) :
mongodump --uri="mongodb://<SRC_USER>:<SRC_PWD>@127.0.0.1:27017/document-management?authSource=document-management" \
  --archive=/tmp/dms_migration.archive.gz --gzip

# 2) Transférer l'archive (plus courrier/ et uploads/ si migration complète) vers la nouvelle VM :
scp /tmp/dms_migration.archive.gz dms@<SERVER_IP>:/tmp/
rsync -avz /chemin/source/backend/courrier/ dms@<SERVER_IP>:/var/www/dms/backend/courrier/
rsync -avz /chemin/source/backend/uploads/ dms@<SERVER_IP>:/var/www/dms/backend/uploads/

# 3) Sur la nouvelle VM Ubuntu (restauration MongoDB vers document-management) :
sudo -u dms -H bash -c '
  cd /var/www/dms && set -a && source .env && set +a
  mongorestore --uri="$MONGODB_URI" --archive=/tmp/dms_migration.archive.gz --gzip --drop
'
rm -f /tmp/dms_migration.archive.gz
# (Ou pour restaurer une archive générée par backup-all.sh : bash deploy/scripts/restore-all.sh /chemin/archive.tar.gz --target-prod)
```

### Vérification (sans `use` dans `--eval`)
```bash
ls -lh /var/www/dms/models/*.gguf
test -f /var/www/dms/dist/index.html && echo "dist/index.html OK"
mongosh "mongodb://dms_app_user@127.0.0.1:27017/document-management?authSource=document-management" \
  --password --quiet \
  --eval "printjson(db.getSiblingDB('document-management').users.find({role:'Admin', isDeleted:{ \$ne: true }}, {username:1, role:1, isActive:1}).toArray())"
```
Attendu : au moins un document `role: 'Admin'`, `isActive: true`.

---

## Étape 5 — Supervision PM2 (`ecosystem.config.cjs`), `pm2 startup` et validation reboot (`[INTÉGRÉ DANS LE DÉPÔT]` / `[À VALIDER]`)

- **Fichier source** : `ecosystem.config.cjs:15-50` exécute `server.ts` via `./node_modules/.bin/tsx` en mode **`fork`**, **`instances: 1`**, `max_memory_restart: '6G'`, `PORT: 5000`, logs dans `/var/www/dms/logs/`.

```bash
# 1) Démarrer dms-backend sous l'utilisateur dms et sauvegarder la configuration PM2 :
sudo -u dms -H bash -c 'cd /var/www/dms && set -a && source .env && set +a && pm2 start ecosystem.config.cjs && pm2 save'

# 2) Installer et activer le service systemd au boot (indépendant de toute session GNOME) :
sudo env PATH=$PATH:/usr/bin pm2 startup systemd -u dms --hp /var/www/dms
sudo systemctl enable pm2-dms
```

### Vérification immédiate puis validation après reboot SANS session GNOME
```bash
sudo systemctl status pm2-dms --no-pager
sudo -u dms -H pm2 status
ss -ltnp | grep ':5000'
curl --noproxy '*' -sf http://127.0.0.1:5000/api/health

# Test obligatoire : redémarrer la VM, NE PAS ouvrir de session GNOME, puis vérifier en SSH :
sudo reboot
```
Après reconnexion SSH uniquement :
```bash
systemctl is-active mongod pm2-dms
sudo -u dms -H pm2 status
curl --noproxy '*' -sf http://127.0.0.1:5000/api/health
```
Attendu : `mongod` et `pm2-dms` `active`, `dms-backend` `online` (`1` instance `fork`), `/api/health` retourne `"database":"connected"`.

---

## Étape 6 — Nginx, certificat auto-signé SAN `IP:<SERVER_IP>`, import client et `ufw` (`[INTÉGRÉ DANS LE DÉPÔT]` / `[À VALIDER]`)

- **Fichiers sources** : `deploy/ubuntu/scripts/gen-selfsigned-cert.sh:1-74`, `deploy/ubuntu/dms.nginx.conf:1-148`.
- **Points clés** : `dms.nginx.conf` configure `client_max_body_size 100M`, WebSockets `/socket.io/`, timeouts IA `300s`, et le modificateur **`^~`** devant `/courrier/` et `/uploads/` (`:72,82`) afin que toutes les requêtes passent par `server.ts` et non par la règle statique regex (`:142`).

```bash
# 1) Générer le certificat auto-signé SAN (IP:<SERVER_IP> et DNS:dms-server.local) sous /etc/ssl/dms/ :
sudo bash /var/www/dms/deploy/ubuntu/scripts/gen-selfsigned-cert.sh <SERVER_IP>
openssl x509 -in /etc/ssl/dms/dms-selfsigned.crt -noout -text | grep -A4 "Subject Alternative Name"

# 2) Installer Nginx avec server_name <SERVER_IP> dms-server.local :
sudo cp /var/www/dms/deploy/ubuntu/dms.nginx.conf /etc/nginx/sites-available/dms
sudo sed -i 's|server_name dms.local;.*|server_name <SERVER_IP> dms-server.local;|g' /etc/nginx/sites-available/dms

sudo ln -sf /etc/nginx/sites-available/dms /etc/nginx/sites-enabled/dms
sudo rm -f /etc/nginx/sites-enabled/default

sudo nginx -t && sudo systemctl enable --now nginx && sudo systemctl reload nginx
sudo ufw status verbose
```

### Import du certificat sur chaque poste client (`[À VALIDER]`)
> `NODE_ENV=production` force `cookie.secure = true` (`backend/controllers/auth/utils.js:17-19`). Sans confiance TLS, le navigateur bloquera les cookies et WebSockets (`wss://<SERVER_IP>`).

- Copier **uniquement** `/etc/ssl/dms/dms-selfsigned.crt` (jamais `.key`) vers le poste client (`scp dms@<SERVER_IP>:/etc/ssl/dms/dms-selfsigned.crt ./`).
- **Windows client (PowerShell Administrateur)** :
  ```powershell
  certutil -addstore -f "Root" .\dms-selfsigned.crt
  ```
  *(Firefox Windows : activer `security.enterprise_roots.enabled = true` dans `about:config` ou importer dans Certificats → Autorités.)*
- **Linux / Ubuntu client** :
  ```bash
  sudo cp dms-selfsigned.crt /usr/local/share/ca-certificates/dms-selfsigned.crt
  sudo update-ca-certificates
  ```

### Vérification
```bash
sudo nginx -t
ss -ltnp | grep -E ':(80|443)\b'
curl --noproxy '*' -skI https://<SERVER_IP>/api/health
curl --noproxy '*' -sk -o /dev/null -w "%{http_code}\n" https://<SERVER_IP>/uploads/attachments/test.jpg
curl --noproxy '*' -sk -i "https://<SERVER_IP>/socket.io/?EIO=4&transport=polling" | head -n 5
```
Attendu : `/api/health` → `200`, `/uploads/attachments/test.jpg` → `403`, `/socket.io/` répond sans `502`/`404`.

---

## Étape 7 — `logrotate`, sauvegarde `/var/backups/dms`, restauration, scanner USB et recette (`[INTÉGRÉ DANS LE DÉPÔT]` / `[À VALIDER]`)

### 7.1 Rotation des journaux (`logrotate`)
```bash
sudo cp /var/www/dms/deploy/ubuntu/logrotate/dms /etc/logrotate.d/dms
sudo sed -i '1i su dms dms' /etc/logrotate.d/dms
sudo chown root:root /etc/logrotate.d/dms && sudo chmod 644 /etc/logrotate.d/dms
sudo logrotate -d /etc/logrotate.d/dms
```

### 7.2 Sauvegarde quotidienne `systemd` (`/var/backups/dms`) et test de restauration
```bash
# 1) Activer le timer quotidien (02:00) et déclencher une première sauvegarde :
sudo cp /var/www/dms/deploy/ubuntu/systemd/dms-backup.service /etc/systemd/system/dms-backup.service
sudo cp /var/www/dms/deploy/ubuntu/systemd/dms-backup.timer /etc/systemd/system/dms-backup.timer
sudo systemctl daemon-reload
sudo systemctl enable --now dms-backup.timer
sudo systemctl start dms-backup.service

systemctl list-timers --all | grep dms-backup
ls -lh /var/backups/dms/

# 2) Test de restauration non destructif vers document-management-test :
LATEST_BKP=$(ls -t /var/backups/dms/dms_full_backup_*.tar.gz | head -n 1)
sudo -u dms -H bash -c "
  cd /var/www/dms && set -a && source .env && set +a
  MONGODB_URI='mongodb://admin_dms:<MOT_DE_PASSE_ADMIN>@127.0.0.1:27017/document-management-test?authSource=admin' \
    bash deploy/scripts/restore-all.sh '${LATEST_BKP}'
"
```
> **Sauvegarde hors VM** : répliquer régulièrement `/var/backups/dms/*.tar.gz` (et les snapshots `.qcow2`) vers un stockage externe (NAS ou serveur distant).

### 7.3 Scanner USB en VM QEMU/KVM *(uniquement si un scanner physique est raccordé)*
Si aucun scanner n'est raccordé, conserver `SCANNER_ENABLED=false` dans `.env`. Sinon, attacher le périphérique USB en passthrough dans `virt-manager` (`nec-xhci` / USB 2+), puis vérifier dans la VM :
```bash
lsusb && id dms && sudo -u dms -H scanimage -L
# Si détecté sous dms, activer dans .env puis redémarrer pm2-dms :
sudo sed -i 's/^SCANNER_ENABLED=.*/SCANNER_ENABLED=true/' /var/www/dms/.env
sudo systemctl restart pm2-dms
```

### 7.4 Suite automatisée `smoke-test.mjs` & matrice de recette (`[À VALIDER]`)
```bash
# 1) Test direct sur Express (PORT=5000) :
NO_PROXY="127.0.0.1,localhost,<SERVER_IP>" node /var/www/dms/deploy/scripts/smoke-test.mjs http://127.0.0.1:5000

# 2) Test derrière Nginx HTTPS (--strict-security échoue uniquement sur secFails, pas sur secWarns) :
NO_PROXY="127.0.0.1,localhost,<SERVER_IP>" NODE_TLS_REJECT_UNAUTHORIZED=0 \
  node /var/www/dms/deploy/scripts/smoke-test.mjs "https://<SERVER_IP>" --strict-security
```
*Précisions d'interprétation (`server.ts:243-305`, `smoke-test.mjs:232-279`)* :
- **`SEC-06` (`/uploads/usersphoto/test.jpg`)** : dans `server.ts:300-301`, `/uploads/usersphoto` et `/uploads/personnelphoto` sont servis en `express.static(..., { index: false })` afin que les balises `<img src="/uploads/usersphoto/...">` s'affichent dans le navigateur sans en-tête `Authorization`, tandis que `/uploads/attachments`, `/uploads/temp` et `/uploads/templates` renvoient `403` (`server.ts:290-298`) et `/uploads` racine ainsi que `/courrier` exigent `protect` (`401`/`403`). `smoke-test.mjs` affiche donc un `WARN` sur `SEC-06` sans bloquer `--strict-security`.
- **`SEC-08` (`loginLimiter`)** : déclenche volontairement la limite de 5 échecs / 15 min depuis l'IP de test ; recharger PM2 (`sudo -u dms -H pm2 reload dms-backend`) si vous testez immédiatement le login depuis la même IP.

| Contrôle à valider avant toute donnée réelle | Commande / Action de vérification | Résultat attendu |
|---|---|---|
| **R-01 : Protection fichiers (`/courrier/`, `/uploads/`)** | `for p in /courrier/2026/test.pdf /uploads/attachments/test.pdf /uploads/temp/test.pdf /uploads/templates/test.docx /uploads/autre.pdf; do printf "$p -> "; curl --noproxy '*' -sk -o /dev/null -w "%{http_code}\n" "https://<SERVER_IP>$p"; done` | HTTP **`401` ou `403`** sur les 5 chemins sensibles (et `200`/`404` sans listing sur `/uploads/usersphoto/` & `/uploads/personnelphoto/`). |
| **R-02 : Swagger Admin-only (`/api-docs`)** | `curl --noproxy '*' -sk -o /dev/null -w "%{http_code}\n" https://<SERVER_IP>/api-docs` *(sans jeton puis avec jeton `User`)* | `401` sans jeton ; `403` pour `User` ; `200` pour `Admin` (`server.ts:309`). |
| **R-03 : Coupure MongoDB → refus strict** | `sudo systemctl stop mongod && sleep 2 && curl --noproxy '*' -sk https://<SERVER_IP>/api/health` puis `POST /api/auth/login` *(puis `sudo systemctl start mongod`)* | `/api/health` indique `"database":"disconnected"` ; `POST /api/auth/login` retourne **`503`** (`server.ts:429-432`). |
| **R-04 : Recette fonctionnelle & RBAC (données fictives)** | Sur `https://<SERVER_IP>`, se connecter avec le compte `Admin`, tester création d'utilisateurs fictifs (`rh_manager`, `AdminTuningDesk`, `Directeur`, `User`), upload photo profil (mise à jour immédiate sur `MyProfile` et `Header`), courrier/versioning et messagerie. | Cadenas HTTPS vert, cookie `Secure` conservé, cloisonnement RBAC conforme, `pm2 logs dms-backend` sans erreur critique. |
| **R-05 : Isolation réseau externe** | Depuis un poste du LAN : `curl -sI http://<SERVER_IP>/` et `nc -zv <SERVER_IP> 5000` / `27017` / `3000` | Port `80` → `301` HTTPS ; ports `3000`, `5000`, `27017` bloqués par UFW. |

---

# PARTIE 3 : BONNES PRATIQUES DE DÉPLOIEMENT (DEPLOYMENT BEST PRACTICES), EXPLOITATION & DÉPANNAGE

## 3.1 Gouvernance & cycle de vie du déploiement (`[INTÉGRÉ DANS LE DÉPÔT]` / `[VALIDÉ SUR UBUNTU 24.04]`)

1. **Séparation stricte Dev / Recette / Production (règle Code-First)** :
   - **Interdiction absolue d'éditer `/var/www/dms/` à la main sur le serveur** (y compris `User.js`, `server.ts`, `nginx.conf`). Toute modification passe par le dépôt Git, les tests (`npx tsc --noEmit`, `check-i18n-keys.mjs`, `node --test backend/tests/*.test.js`, `npm run test:run`, `npm run build`), puis une synchronisation `rsync` contrôlée.
2. **Idempotence des scripts d'infrastructure** :
   - `setup-system.sh`, `install-mongodb.sh`, `deploy.sh` et `backup-all.sh` sont conçus pour être relancés sans effet de bord destructif (vérification d'existence avant création utilisateur/répertoire, attente des verrous `apt`, conservation de la dernière sauvegarde valide).
3. **Sauvegarde atomique préalable & fenêtre de mise à jour** :
   - `deploy/ubuntu/deploy.sh:59-68` exécute systématiquement `backup-all.sh` dans `/var/backups/dms` **et** copie `/var/www/dms/dist` vers `dist.bak` avant d'exécuter `npm ci` et `npm run build`.
4. **Validation pré- et post-déploiement obligatoire** :
   - Pré-vol : `node deploy/scripts/check-env.mjs` (bloque le déploiement si `NODE_ENV`, `JWT_SECRET`, `MONGODB_URI` ou les droits d'écriture sont invalides).
   - Post-vol : `node deploy/scripts/smoke-test.mjs http://127.0.0.1:5000` exécuté automatiquement par `deploy.sh:96`, suivi du contrôle HTTPS `--strict-security`.
5. **Stratégie de Rollback multi-niveaux** :
   - **Niveau 1 (Automatique / applicatif)** : en cas d'échec de `smoke-test.mjs`, `deploy.sh:100-104` appelle automatiquement `deploy/ubuntu/rollback.sh` (restaure `dist.bak`, recharge `pm2-dms`, vérifie `/api/health`).
   - **Niveau 2 (Données MongoDB + fichiers)** : `bash deploy/scripts/restore-all.sh /var/backups/dms/<archive>.tar.gz --target-prod` (avec confirmation `OUI`).
   - **Niveau 3 (VM complète)** : restauration du snapshot QEMU/KVM (`virsh snapshot-revert`).
6. **Gestion des secrets et rotation** :
   - `/var/www/dms/.env` reste en `chmod 600` (`dms:dms`), exclu de `rsync`, Git et des journaux (`backup-all.sh:57` masque `MONGODB_URI`).
   - Rotation planifiée : renouveler `JWT_SECRET` (impact : déconnexion des sessions actives), les mots de passe MongoDB et le certificat `/etc/ssl/dms/dms-selfsigned.crt` avant échéance (validité 3 ans).

### Commandes d'exploitation courantes (`deploy.sh` & `rollback.sh`)
```bash
# Mise à jour applicative standard (après rsync du dépôt validé) :
sudo -u dms -H bash /var/www/dms/deploy/ubuntu/deploy.sh

# Retour arrière d'urgence :
sudo -u dms -H bash /var/www/dms/deploy/ubuntu/rollback.sh
```
*(Note proxy `407` : si le serveur cible ne peut pas exécuter `npm ci` derrière un proxy `407`, synchronisez d'abord `node_modules/` depuis le poste Linux x64 identique, puis exécutez `npm rebuild --offline && npm run build && sudo -u dms -H pm2 reload ecosystem.config.cjs --update-env` et `smoke-test.mjs`.)*

---

## 3.2 Dépannage spécifique Ubuntu 24.04 LTS (`noble`)

| Symptôme | Cause probable vérifiée | Diagnostic et résolution |
|---|---|---|
| **`TypeError: next is not a function`** lors de `create-superadmin.js` | Hook `async pre('save', async function(next) ...)` incompatible avec **Mongoose 9.x** (`backend/models/User.js:103`). | Corriger dans le dépôt source (supprimer `(next)` et `next()` dans le hook `async`), re-tester localement, puis redéployer via `rsync`. **Ne pas patcher sur le serveur.** |
| **`npm ci` échoue avec HTTP `407`** derrière proxy | Proxy d'entreprise authentifié (NTLM/caractères spéciaux non encodés). | Vérifier encodage URL (`$` → `%24`) + `npm config set proxy/https-proxy`. En cas de blocage persistant, utiliser le repli `rsync node_modules` + `npm rebuild --offline` (Étape 3.3 Option B). |
| **Erreur `SyntaxError` dans `mongosh --eval`** | Utilisation de `use admin;` / `use document-management;` dans `--eval`. | Remplacer par `db.getSiblingDB('admin')` / `db.getSiblingDB('document-management')` dans `--eval` (Étape 2 & 4). |
| **`INDEX_RETRY_CRON` corrompu après `source .env`** | `*/10 * * * *` non quoté dans `.env` (expansion `*` par `bash`). | Encadrer par des guillemets simples : `INDEX_RETRY_CRON='*/10 * * * *'` (Étape 3.4) puis `pm2 reload dms-backend --update-env`. |
| **Erreur `apt` / `dpkg` verrouillé** | `unattended-upgrades` ou `packagekitd` détient `/var/lib/dpkg/lock-frontend`. | `sudo lsof /var/lib/dpkg/lock-frontend` ; attendre ou stopper `unattended-upgrades` ; si interrompu : `sudo dpkg --configure -a`. |
| **HTTP `502 Bad Gateway` sur `https://<SERVER_IP>`** | `dms-backend` arrêté (`JWT_SECRET` absent, MongoDB arrêté, OOM) ou désaccord de port (`5000`). | `sudo -u dms -H pm2 status && tail -n 50 /var/www/dms/logs/err.log` ; `ss -ltnp \| grep ':5000'` ; `sudo systemctl status mongod`. |
| **CORS bloqué (`Origine non autorisée par CORS`)** | Requête depuis une origine absente de `ALLOWED_ORIGINS` / `CORS_ORIGINS` (`server.ts:129-167`). | Mettre à jour `/var/www/dms/.env` puis `sudo -u dms -H pm2 reload dms-backend --update-env`. |
| **OOM / PM2 redémarre (`↺` augmente)** | GNOME Desktop + `.gguf` (~5 Go) + build Vite dépassent la RAM VM. | `free -h && sudo dmesg -T \| grep -iE 'oom|killed process'`. Basculer en `multi-user.target` ou allouer 24 Go de RAM. |
| **Scanner USB non vu sous `dms`** | Passthrough absent, droits `/dev/bus/usb`, ou conflit *Simple Scan* / `ipp-usb`. | `lsusb`, `sudo -u dms -H scanimage -L`, fermer *Simple Scan*, vérifier `id dms` (`scanner,lp`) et `SCANNER_ENABLED=true`. |

---

# PARTIE 4 : DÉPLOIEMENT SUR WINDOWS SERVER & RECETTE WINDOWS (`[À VALIDER]`)

> **Statut global de la Partie 4** : **`[À VALIDER]`** (scripts fournis dans `deploy/windows/` et `deploy/backup/backup-mongo.ps1`, non encore exécutés sur un serveur Windows cible).

### Étape 4.1 — Prérequis système Windows (`deploy/windows/install-prereqs.ps1`) (`[INTÉGRÉ DANS LE DÉPÔT]` / `[À VALIDER]`)
- Installe Chocolatey, `nodejs-lts` (`22.14.0`), `git`, `visualstudio2022buildtools` (`VCTools`), `cmake`, `mongodb`, `mongodb-database-tools`, `tesseract`, `poppler`, `nssm`, et configure `bindIp: 127.0.0.1` dans `mongod.cfg`.
- **Éléments manuels requis** : installeurs IIS, URL Rewrite 2.1, ARR 3.0, présence de `ara/fra/eng.traineddata` dans `tessdata`, et `choco install imagemagick -y` (optionnel).
```powershell
Set-ExecutionPolicy Bypass -Scope Process -Force
.\deploy\windows\install-prereqs.ps1
```

### Étape 4.2 — MongoDB authentifié sur `127.0.0.1` (`[À VALIDER]`)
> Comme sur Linux, **`use <db>;` ne doit jamais être utilisé dans `mongosh --eval`** : utiliser `db.getSiblingDB(...)`, puis attendre que le service `MongoDB` réponde au `ping`.

```powershell
$cfg = (Resolve-Path "C:\Program Files\MongoDB\Server\*\bin\mongod.cfg")[0].Path
Select-String -Path $cfg -Pattern "bindIp"

mongosh --quiet --eval @"
db.getSiblingDB('admin').createUser({ user: 'admin_dms', pwd: '<ADMIN_PWD_HEX>', roles: [ { role: 'userAdminAnyDatabase', db: 'admin' }, { role: 'readWriteAnyDatabase', db: 'admin' } ] });
db.getSiblingDB('document-management').createUser({ user: 'dms_app_user', pwd: '<APP_PWD_HEX>', roles: [ { role: 'readWrite', db: 'document-management' }, { role: 'dbAdmin', db: 'document-management' } ] });
"@

Add-Content -Path $cfg -Value "`r`nsecurity:`r`n  authorization: enabled"
Restart-Service -Name "MongoDB"
while (-not (mongosh --quiet --eval "db.runCommand({ ping: 1 }).ok" 2>$null | Select-String -Pattern "^1$")) { Start-Sleep -Seconds 1 }
```
Vérification :
```powershell
mongosh "mongodb://dms_app_user@127.0.0.1:27017/document-management?authSource=document-management" --password --quiet --eval "JSON.stringify(db.getSiblingDB('document-management').runCommand({ connectionStatus: 1 }))"
```

### Étape 4.3 — Code source, `npm ci`, `.env`, ACL (`icacls`), modèles IA, build et initialisation (`[À VALIDER]`)
- **Chemin recommandé** : `C:\dms` (seul `dist\` doit être lisible par `IIS_IUSRS`, jamais `.env`, `backend\courrier`, `backend\uploads` ni `C:\backups\dms`).
```powershell
Set-Location C:\dms
New-Item -ItemType Directory -Path ".\backend\courrier", ".\backend\uploads\attachments", ".\backend\uploads\usersphoto", ".\backend\uploads\personnelphoto", ".\models", ".\logs", "C:\backups\dms" -Force | Out-Null

if (-not (Test-Path ".\package-lock.json")) { npm install --package-lock-only }
npm ci
npm ls mongoose

# Créer C:\dms\.env (NODE_ENV=production, PORT=5000, MONGODB_URI ?authSource=document-management,
# JWT_SECRET >= 32 car., ALLOWED_ORIGINS=https://<DOMAINE_OU_IP>, INDEX_RETRY_CRON='*/10 * * * *',
# BACKUP_DIR=BACKUP_PATH=BACKUP_ROOT=C:\backups\dms)

icacls "C:\dms\.env" /inheritance:r /grant:r "Administrators:(F)" "SYSTEM:(F)"
icacls "C:\dms\backend\courrier" /inheritance:r /grant:r "Administrators:(OI)(CI)(F)" "SYSTEM:(OI)(CI)(F)"
icacls "C:\dms\backend\uploads" /inheritance:r /grant:r "Administrators:(OI)(CI)(F)" "SYSTEM:(OI)(CI)(F)"
icacls "C:\backups\dms" /inheritance:r /grant:r "Administrators:(OI)(CI)(F)" "SYSTEM:(OI)(CI)(F)"
New-Item -ItemType Directory -Path ".\dist" -Force | Out-Null
icacls "C:\dms\dist" /grant "IIS_IUSRS:(OI)(CI)(RX)"

Get-Content .\.env | Where-Object { $_ -match '^\s*[^#=]+=' } | ForEach-Object {
  $parts = $_ -split '=', 2
  $val = $parts[1].Trim().Trim("'").Trim('"')
  [Environment]::SetEnvironmentVariable($parts[0].Trim(), $val, 'Process')
}
node .\deploy\scripts\check-env.mjs

npm run download-models
npm run check-models
npm run build
node .\deploy\scripts\check-env.mjs

# Scénario A (base vierge) : créer le premier compte Admin interactivement
node .\backend\scripts\create-superadmin.js
# Scénario B (migration) : restaurer via mongorestore --uri="%MONGODB_URI%" --archive=...\dump.archive.gz --gzip --drop
```

### Étape 4.4 — Service Windows via NSSM (`deploy/windows/install-service.ps1`) (`[INTÉGRÉ DANS LE DÉPÔT]` / `[À VALIDER]`)
```powershell
Set-Location C:\dms
Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass
.\deploy\windows\install-service.ps1
Get-Service DMSBackend
Invoke-RestMethod -Uri "http://127.0.0.1:5000/api/health"
```

### Étape 4.5 — IIS, URL Rewrite, ARR, `web.config`, HTTPS et Pare-feu Windows (`[INTÉGRÉ DANS LE DÉPÔT]` / `[À VALIDER]`)
```powershell
Install-WindowsFeature -Name Web-Server, Web-WebSockets, Web-Http-Redirect, Web-Mgmt-Tools
# Installer manuellement URL Rewrite 2.1 et ARR 3.0, puis :
Set-WebConfigurationProperty -pspath 'MACHINE/WEBROOT/APPHOST' -filter 'system.webServer/proxy' -name 'enabled' -value 'True'
Add-WebConfigurationProperty -pspath 'MACHINE/WEBROOT/APPHOST' -filter 'system.webServer/rewrite/allowedServerVariables' -name '.' -value @{name='HTTP_X_FORWARDED_PROTO'}

Copy-Item "C:\dms\deploy\windows\web.config" "C:\dms\dist\web.config" -Force

Import-Module WebAdministration
New-Website -Name "DMS" -PhysicalPath "C:\dms\dist" -Port 80 -HostHeader "<VOTRE_DOMAINE_OU_IP>"

$cert = New-SelfSignedCertificate -DnsName "<VOTRE_DOMAINE>", "dms.local", "localhost" -CertStoreLocation "cert:\LocalMachine\My" -NotAfter (Get-Date).AddYears(3)
New-WebBinding -Name "DMS" -Protocol "https" -Port 443 -IPAddress "*" -SslFlags 0
Get-WebBinding -Name "DMS" -Protocol "https" | ForEach-Object { $_.AddSslCertificate($cert.Thumbprint, "My") }

New-NetFirewallRule -DisplayName "DMS HTTP (80)" -Direction Inbound -Protocol TCP -LocalPort 80 -Action Allow
New-NetFirewallRule -DisplayName "DMS HTTPS (443)" -Direction Inbound -Protocol TCP -LocalPort 443 -Action Allow
New-NetFirewallRule -DisplayName "DMS Block Direct Node" -Direction Inbound -Protocol TCP -LocalPort 5000 -Action Block
New-NetFirewallRule -DisplayName "DMS Block Direct MongoDB" -Direction Inbound -Protocol TCP -LocalPort 27017 -Action Block
```

### Étape 4.6 — Scanner WIA sous Windows (`[À VALIDER]`)
```powershell
Set-Service -Name "stisvc" -StartupType Automatic
Start-Service -Name "stisvc"
$dm = New-Object -ComObject WIA.DeviceManager
$dm.DeviceInfos | Where-Object { $_.Type -eq 1 } | ForEach-Object {
  [PSCustomObject]@{ ID = $_.DeviceID; Name = $_.Properties("Name").Value }
}
```

### Étape 4.7 — Sauvegarde planifiée et recette Windows (`[INTÉGRÉ DANS LE DÉPÔT]` / `[À VALIDER]`)
```powershell
$Action = New-ScheduledTaskAction -Execute "PowerShell.exe" -Argument "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File C:\dms\deploy\backup\backup-mongo.ps1"
$Trigger = New-ScheduledTaskTrigger -Daily -At "02:00"
Register-ScheduledTask -TaskName "DMS_Daily_Backup" -Action $Action -Trigger $Trigger -User "SYSTEM" -RunLevel Highest -Force
Start-ScheduledTask -TaskName "DMS_Daily_Backup"

node C:\dms\deploy\scripts\smoke-test.mjs "https://<DOMAINE_OU_IP>" --strict-security
```
