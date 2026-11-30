# Document Management System (DMS)

Full-stack bilingual (**Arabic RTL / French LTR**) Electronic Document Management, Hybrid Mail Routing, Human Resources & Attendance, Local OCR/Semantic Search (RAG), and Internal Messaging platform.

---

## Core Modules & Capabilities

1. **Executive Operations Dashboard (`/dashboard`)**
   - Restricted to `Admin` and `Directeur` roles (backend-enforced RBAC; operational roles land directly on `/dashboard/mail/incoming`).
   - Actionable bottleneck telemetry: overdue/pending mail, unassigned items, critical audit alerts, and department workloads.
2. **Hybrid Mail & Document Processing (`/dashboard/mail/*`)**
   - Incoming, Outgoing, Internal, and Confidential correspondence workflows with progressive-disclosure forms, organization autocomplete, expandable PDF viewer drawer, one-click reference copy, and folder filing.
   - Asynchronous OCR (`tesseract-ocr` `ara`/`fra`/`eng`, `poppler-utils`) and local GGUF semantic vector indexing (`node-llama-cpp`) with status badges and manual re-index triggers (`Admin`, `AdminDepartment`, `BO`).
3. **Archives & Master-Detail Explorer (`/dashboard/folders`)**
   - Dual-pane folder hierarchy, dynamic filters, batch filing, and protected document streaming through authenticated Express routes.
4. **Human Resources & Attendance (`/dashboard/hr/*`)**
   - **Personnel**, **Daily Attendance**, **Employee Status / Leave Tracking**, **Internships**, and **Monthly Attendance Report**.
   - Interactive daily summary KPI strip with instant status filtering, full-organization visibility for `RH` managers (`rh_manager` / HR `AdminDepartment`), and department-scoped visibility for other department heads.
   - Dedicated **A4 Print Previews**: Daily Attendance Sheet (A4 Portrait) and Monthly Attendance Sheet (A4 Landscape) with full Arabic/French bilingual localization.
   - **Employee Annual Calendar & Leave Planner** (`/dashboard/hr/personnel/:id/calendar`) with 12-month heatmap grid, leave balance summary, and multi-day range leave planning.
5. **Organization, Templates & Administration (`/dashboard/organization`, `/dashboard/admin/*`)**
   - Unified hub for administrative templates, interactive organization chart, document numbering options, dynamic organization settings (branding, header name, logos), user management (including failed-login account unlock), department management, and audit logs.
6. **Internal Messaging & Persistent Trash (`/dashboard/messages`, `/dashboard/trash`)**
   - Real-time Socket.IO messaging with file attachments, reply/thread workflows, read receipts, and per-user soft-delete/restore trash isolation.

---

## Tech Stack

- **Frontend**: React 18, TypeScript, Vite 5, Tailwind CSS, React Router 6, TanStack Query, i18next (`ar` / `fr`).
- **Backend (`server.ts` + `backend/`)**: Node.js >= 22.x (`tsx`), Express 5, Mongoose 9, MongoDB 8.0, Socket.IO 4, `node-cron`.
- **OCR & Local AI**: `tesseract.js` / system `tesseract-ocr`, `pdf-parse`, `poppler-utils`, `node-llama-cpp` (`ALLaM-AI_ALLaM-7B-Instruct-preview-Q4_K_M.gguf` + `bge-m3-q4_k_m.gguf` in isolated IPC worker).

---

## Local Development Quickstart

```bash
# 1. Install dependencies from the repository root (Node.js >= 22.x recommended)
npm ci

# 2. Configure local environment variables
cp .env.example .env

# 3. (Optional) Download & verify local GGUF AI models
npm run download-models
npm run check-models

# 4. Start the unified dev server (Express API + Vite middlewares on port 3000)
npm run dev
```

---

## Verification & Test Commands

```bash
# TypeScript type-check
npx tsc --noEmit

# ESLint check
npm run lint

# Frontend unit/component tests (Vitest)
npm run test:run

# Backend integration/guard tests
node --test backend/tests/*.test.js

# Production frontend bundle (outputs to dist/)
npm run build
```

---

## Production Deployment

For complete Ubuntu 24.04 LTS production setup—including static IP Netplan configuration, optional `.local` mDNS hostname, `scp`/`rsync` deployment commands, PM2 (`ecosystem.config.cjs`), Nginx reverse proxy + TLS, automated daily backups (`cron` + 14-day retention), and post-deployment verification—see **[`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md)**.
