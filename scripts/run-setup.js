import fs from 'fs';
import path from 'path';

const dirs = [
  'backend/courrier',
  'backend/uploads',
  'backend/uploads/attachments',
  'backend/uploads/usersphoto',
  'backend/uploads/personnelphoto',
  'backend/uploads/documents',
  'backend/uploads/templates',
  'backend/uploads/temp',
  'backend/uploads/backups',
  'logs',
  'models',
];

for (const dir of dirs) {
  const fullPath = path.join(process.cwd(), dir);
  if (!fs.existsSync(fullPath)) {
    fs.mkdirSync(fullPath, { recursive: true });
  }
}

console.log('[setup] Environnement initialisé avec succès.');
process.exit(0);
