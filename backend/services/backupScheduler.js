const cron = require('node-cron');
const BackupPolicy = require('../models/BackupPolicy');
const BackupHistory = require('../models/BackupHistory');
const fs = require('fs');
const fsp = require('fs').promises;
const mongoose = require('mongoose');
const { execFile } = require('child_process');
const path = require('path');

async function directoryContainsBson(dirPath) {
  if (!dirPath || !fs.existsSync(dirPath)) return false;
  let entries;
  try {
    entries = await fsp.readdir(dirPath, { withFileTypes: true });
  } catch {
    return false;
  }

  for (const entry of entries) {
    if (entry.isSymbolicLink()) continue;
    const fullPath = path.join(dirPath, entry.name);
    if (entry.isFile() && entry.name.endsWith('.bson')) {
      try {
        const st = await fsp.stat(fullPath);
        if (st.size >= 0) return true;
      } catch {
        // Ignorer
      }
    } else if (entry.isDirectory()) {
      if (await directoryContainsBson(fullPath)) {
        return true;
      }
    }
  }
  return false;
}

async function dumpMongoDB() {
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupBase = path.resolve(
    process.env.BACKUP_PATH || process.env.BACKUP_DIR || path.join(process.cwd(), 'backups')
  );
  const dumpDir = path.join(backupBase, `mongo-${timestamp}-${process.pid}`);
  await fsp.mkdir(dumpDir, { recursive: true });

  const uri = process.env.MONGODB_URI || 'mongodb://localhost:27017/document-management';

  return new Promise((resolve) => {
    execFile(
      'mongodump',
      [`--uri=${uri}`, `--out=${dumpDir}`],
      { timeout: 300000, maxBuffer: 10 * 1024 * 1024 },
      async (err, _stdout, stderr) => {
        const stderrText = typeof stderr === 'string' ? stderr.trim() : '';

        if (err) {
          const errorDetail = stderrText || err.message || 'Échec de mongodump';
          console.error('[Backup] Échec mongodump:', errorDetail);
          await fsp.rm(dumpDir, { recursive: true, force: true }).catch(() => {});
          return resolve({ dir: null, success: false, error: errorDetail });
        }

        const hasBson = await directoryContainsBson(dumpDir);
        if (!hasBson) {
          const emptyErr =
            stderrText || 'mongodump s\'est terminé sans générer de fichier .bson dans mongodb-dump/';
          console.error('[Backup] Dump MongoDB vide:', emptyErr);
          await fsp.rm(dumpDir, { recursive: true, force: true }).catch(() => {});
          return resolve({ dir: null, success: false, error: emptyErr });
        }

        console.log('[Backup] ✅ MongoDB dump OK:', dumpDir);
        return resolve({ dir: dumpDir, success: true });
      }
    );
  });
}

let scheduledTask = null;

async function startBackupScheduler() {
  try {
    if (mongoose.connection.readyState !== 1) {
      console.log('[Backup Scheduler] MongoDB non connecté, planificateur en attente.');
      return;
    }
    const policy = await BackupPolicy.findOne().sort({ updatedAt: -1 });
    if (!policy || !policy.enabled) {
      console.log('[Backup Scheduler] Désactivé');
      return;
    }
    if (scheduledTask) {
      scheduledTask.stop();
      scheduledTask = null;
    }

    const minute = Number.isInteger(policy.minute) ? policy.minute : 0;
    const hour = Number.isInteger(policy.hour) ? policy.hour : 2;
    const dayOfWeek = Number.isInteger(policy.dayOfWeek) ? policy.dayOfWeek : 0;
    const dayOfMonth = Number.isInteger(policy.dayOfMonth) ? policy.dayOfMonth : 1;

    let cronExpression = `${minute} ${hour} * * *`;
    if (policy.frequency === 'weekly') {
      cronExpression = `${minute} ${hour} * * ${dayOfWeek}`;
    } else if (policy.frequency === 'monthly') {
      cronExpression = `${minute} ${hour} ${dayOfMonth} * *`;
    }

    console.log('[Backup Scheduler] Démarrage : ' + cronExpression);

    scheduledTask = cron.schedule(cronExpression, async () => {
      console.log('[Backup Scheduler] Exécution automatique...');
      try {
        if (mongoose.connection.readyState !== 1) {
          console.log('[Backup Scheduler] MongoDB non connecté, saut de sauvegarde automatique.');
          return;
        }

        const backupController = require('../controllers/backup');
        const completedBackup = await backupController.createBackup({
          user: { _id: policy.createdBy, id: policy.createdBy, role: 'Admin' },
          isAutomatic: true,
          awaitCompletion: true,
          body: {},
        });

        // Appliquer la rétention uniquement après fermeture effective du flux archiver et statut completed
        if (completedBackup && completedBackup.status === 'completed') {
          const latestPolicy = (await BackupPolicy.findOne().sort({ updatedAt: -1 })) || policy;
          await applyRetentionPolicy(latestPolicy);
          console.log('[Backup Scheduler] Backup réussi et politique de rétention appliquée');
        }
      } catch (error) {
        console.error('[Backup Scheduler] Erreur:', error.message);
        if (!error.backupRecorded) {
          try {
            await BackupHistory.create({
              status: 'failed',
              errorMessage: error.message,
              type: 'automatic',
              fileName: 'auto-backup-failed-' + Date.now() + '.zip',
              filePath: 'none',
              createdAt: new Date(),
            });
          } catch (err) {
            console.error('[Backup Scheduler] Erreur enregistrement:', err.message);
          }
        }
      }
    });

    console.log('[Backup Scheduler] Cron actif');
  } catch (error) {
    console.error('[Backup Scheduler] Erreur démarrage:', error.message);
  }
}

async function applyRetentionPolicy(policy) {
  const rawCount = Number(policy?.retentionCount);
  const retentionCount = Number.isInteger(rawCount) && rawCount >= 1 ? rawCount : 10;

  const allBackups = await BackupHistory.find({ status: 'completed' }).sort({ createdAt: -1 });

  if (allBackups.length <= retentionCount) return;

  const { isPathWithinAllowedBackupDirs } = require('../controllers/backup');
  const toDelete = allBackups.slice(retentionCount);

  for (const backup of toDelete) {
    try {
      if (backup.filePath) {
        const resolvedPath = path.resolve(backup.filePath);
        if (
          isPathWithinAllowedBackupDirs(resolvedPath, backup.exportPath) &&
          fs.existsSync(resolvedPath)
        ) {
          fs.unlinkSync(resolvedPath);
        }
      }
      await BackupHistory.findByIdAndDelete(backup._id);
      console.log('[Backup Scheduler] Ancien backup supprimé: ' + backup._id);
    } catch (err) {
      console.error('[Backup Scheduler] Erreur suppression:', err.message);
    }
  }
}

async function reloadBackupScheduler() {
  if (scheduledTask) {
    scheduledTask.stop();
    scheduledTask = null;
  }
  await startBackupScheduler();
}

module.exports = {
  startBackupScheduler,
  reloadBackupScheduler,
  applyRetentionPolicy,
  dumpMongoDB,
  directoryContainsBson,
};
