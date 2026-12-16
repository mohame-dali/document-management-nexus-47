import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { Database, RefreshCw, ShieldCheck, AlertTriangle, Loader2, CalendarClock, Play, Save, CheckCircle2, XCircle, FolderOpen, Folder, FileSpreadsheet, Upload, ArrowUp, HardDrive } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from '@/contexts/LanguageProvider';
import { useDirection } from '@/i18n/useDirection';
import api from '@/services/apiService';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';

const AccessMigrationPage: React.FC = () => {
  const { currentUser } = useAuth();
  const { language } = useLanguage();
  const { dir } = useDirection();
  const isFr = language === 'fr';

  const [sessionState, setSessionState] = useState<'initializing' | 'ready' | 'error'>('initializing');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [iframeKey, setIframeKey] = useState<number>(0);
  const [iframeLoading, setIframeLoading] = useState<boolean>(true);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);

  // Scheduled Access <-> MongoDB sync state
  const [syncConfig, setSyncConfig] = useState({
    enabled: false,
    mdbPath: '/var/www/dms/access-to-mongo-app/sync_source/inpo_expo.mdb',
    intervalSeconds: 60,
    lastRun: null as string | null,
    lastStatus: 'idle' as 'idle' | 'running' | 'success' | 'error',
    lastError: null as string | null,
    stats: { inserted: 0, updated: 0, skipped: 0 },
    effectiveMdbPath: '',
    fileExists: false,
  });
  const [syncSaving, setSyncSaving] = useState(false);
  const [syncRunning, setSyncRunning] = useState(false);

  // Server file browser / upload state
  const [browseOpen, setBrowseOpen] = useState(false);
  const [browseLoading, setBrowseLoading] = useState(false);
  const [browseData, setBrowseData] = useState<{
    currentDir: string;
    parentDir: string | null;
    directories: string[];
    files: { name: string; path: string; sizeBytes: number; modifiedAt: string }[];
  } | null>(null);
  const [uploading, setUploading] = useState(false);
  const uploadInputRef = useRef<HTMLInputElement>(null);

  const isAdmin = currentUser?.role === 'Admin';

  const initMigrationSession = useCallback(async () => {
    setSessionState('initializing');
    setErrorMessage(null);
    try {
      const response = await api.post('/admin/access-migration/session');
      if (response.data?.success) {
        setSessionState('ready');
      } else {
        setSessionState('error');
        setErrorMessage(
          isFr
            ?"Impossible d'initialiser la session sécurisée d'import Access."
            : 'تعذّر تهيئة جلسة الاستيراد الآمنة من Access.'
        );
      }
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } }; message?: string })?.response?.data
          ?.message ||
        (err as { message?: string })?.message ||
        (isFr
          ?"Échec d'authentification auprès du proxy de migration Access."
          : 'فشل التحقق من صلاحية المدير لفتح بوابة الاستيراد من Access.');
      setErrorMessage(msg);
      setSessionState('error');
    }
  }, [isFr]);

  const fetchSyncStatus = useCallback(async () => {
    try {
      const response = await api.get('/access-migration/sync/status');
      if (response.data) {
        setSyncConfig((prev) => ({ ...prev, ...response.data }));
      }
    } catch (err) {
      console.error('Failed to fetch sync status:', err);
    }
  }, []);

  const postSyncConfig = useCallback(
    async (overrides?: { enabled?: boolean; mdbPath?: string; intervalSeconds?: number }) => {
      const payload = {
        enabled: overrides?.enabled ?? syncConfig.enabled,
        mdbPath: overrides?.mdbPath ?? syncConfig.mdbPath,
        intervalSeconds: overrides?.intervalSeconds ?? syncConfig.intervalSeconds,
      };
      const response = await api.post('/access-migration/sync/config', payload);
      if (response.data) {
        setSyncConfig((prev) => ({ ...prev, ...response.data }));
      }
      return response.data;
    },
    [syncConfig.enabled, syncConfig.mdbPath, syncConfig.intervalSeconds]
  );

  const handleSyncToggle = useCallback(
    async (enabled: boolean) => {
      setSyncSaving(true);
      try {
        await postSyncConfig({ enabled });
        toast.success(
          enabled
            ? isFr ? 'Synchronisation automatique activée' : 'تم تفعيل المزامنة التلقائية'
            : isFr ? 'Synchronisation automatique désactivée' : 'تم إيقاف المزامنة التلقائية'
        );
      } catch (err) {
        const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
        toast.error(msg || (isFr ? 'Échec de la mise à jour de la synchronisation' : 'فشل تحديث المزامنة'));
      } finally {
        setSyncSaving(false);
      }
    },
    [postSyncConfig, isFr]
  );

  const handleSaveSyncSettings = useCallback(async () => {
    setSyncSaving(true);
    try {
      await postSyncConfig();
      toast.success(isFr ? 'Paramètres de synchronisation enregistrés' : 'تم حفظ إعدادات المزامنة');
    } catch (err) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      toast.error(msg || (isFr ? 'Échec de l’enregistrement des paramètres' : 'فشل حفظ الإعدادات'));
    } finally {
      setSyncSaving(false);
    }
  }, [postSyncConfig, isFr]);

  const handleSyncNow = useCallback(async () => {
    setSyncRunning(true);
    try {
      await api.post('/access-migration/sync/run-now');
      toast.success(isFr ? 'Synchronisation lancée' : 'تم بدء المزامنة');
      await fetchSyncStatus();
    } catch (err) {
      const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
      toast.error(msg || (isFr ? 'Échec du déclenchement de la synchronisation' : 'فشل تشغيل المزامنة'));
    } finally {
      setSyncRunning(false);
    }
  }, [fetchSyncStatus, isFr]);

  const fetchBrowseDir = useCallback(
    async (dir?: string) => {
      setBrowseLoading(true);
      try {
        const response = await api.get('/access-migration/sync/browse', {
          params: dir ? { dir } : {},
        });
        if (response.data?.success) {
          setBrowseData(response.data);
        } else {
          toast.error(
            response.data?.message ||
              (isFr ? 'Impossible de parcourir le répertoire' : 'تعذّر استعراض المجلد')
          );
        }
      } catch (err) {
        const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
        toast.error(msg || (isFr ? 'Échec de la navigation dans les dossiers' : 'فشل استعراض المجلدات'));
      } finally {
        setBrowseLoading(false);
      }
    },
    [isFr]
  );

  const openBrowse = useCallback(() => {
    setBrowseOpen(true);
    setBrowseData(null);
    // Start from the directory containing the currently configured mdbPath
    const base = syncConfig.mdbPath || syncConfig.effectiveMdbPath || '';
    const slash = base.lastIndexOf('/');
    void fetchBrowseDir(slash > 0 ? base.slice(0, slash) : undefined);
  }, [fetchBrowseDir, syncConfig.mdbPath, syncConfig.effectiveMdbPath]);

  const handleBrowseSelectFile = useCallback(
    (filePath: string) => {
      setSyncConfig((prev) => ({ ...prev, mdbPath: filePath }));
      setBrowseOpen(false);
      toast.success(isFr ? 'Chemin du fichier Access mis à jour' : 'تم تحديث مسار ملف Access');
    },
    [isFr]
  );

  const handleUploadFile = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;
      const lower = file.name.toLowerCase();
      if (!lower.endsWith('.mdb') && !lower.endsWith('.accdb')) {
        toast.error(isFr ? 'Seuls les fichiers .mdb ou .accdb sont acceptés' : 'يُسمح فقط بملفات .mdb أو .accdb');
        return;
      }
      setUploading(true);
      try {
        const formData = new FormData();
        formData.append('file', file);
        const response = await api.post('/access-migration/sync/upload', formData, {
          timeout: 10 * 60 * 1000,
        });
        if (response.data?.mdbPath) {
          setSyncConfig((prev) => ({ ...prev, mdbPath: response.data.mdbPath }));
          toast.success(
            isFr
              ? `Fichier importé : ${response.data.filename}`
              : `تم رفع الملف: ${response.data.filename}`
          );
          void fetchSyncStatus();
        } else {
          toast.error(response.data?.message || (isFr ? "Échec de l'import" : 'فشل الرفع'));
        }
      } catch (err) {
        const msg = (err as { response?: { data?: { message?: string } } })?.response?.data?.message;
        toast.error(msg || (isFr ? "Échec de l'envoi du fichier" : 'فشل إرسال الملف'));
      } finally {
        setUploading(false);
      }
    },
    [fetchSyncStatus, isFr]
  );

  const formatFileSize = useCallback((bytes: number) => {
    if (!Number.isFinite(bytes) || bytes < 0) return '—';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  }, []);

  // Poll sync status: every 5s while a sync is running, otherwise every 15s
  useEffect(() => {
    if (!isAdmin) return;
    void fetchSyncStatus();
    const interval = setInterval(
      () => void fetchSyncStatus(),
      syncConfig.lastStatus === 'running' ? 5000 : 15000
    );
    return () => clearInterval(interval);
  }, [isAdmin, fetchSyncStatus, syncConfig.lastStatus]);

  useEffect(() => {
    if (!isAdmin) return;
    void initMigrationSession();
  }, [isAdmin, initMigrationSession]);

  if (!isAdmin) {
    return <Navigate to="/403" replace />;
  }

  const handleRefresh = () => {
    if (sessionState === 'ready') {
      setIframeLoading(true);
      setIframeKey((prev) => prev + 1);
    } else {
      void initMigrationSession();
    }
  };

  return (
    <div dir={dir} className="space-y-4">
      {/* Header Card matching DMS Admin Design System */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="p-2.5 rounded-xl bg-primary/10 border border-primary/20 text-primary shrink-0">
              <Database className="w-6 h-6" />
            </div>
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg sm:text-xl font-bold text-slate-900">
                  {isFr ? 'Importation depuis Microsoft Access' : 'استيراد من Access'}
                </h2>
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-xs font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  {isFr ? 'Accès Administrateur' : 'صلاحية مدير النظام'}
                </span>
              </div>
              <p className="text-sm text-slate-600">
                {isFr
                  ? 'Bridge sécurisé vers le convertisseur local Python/Flask (127.0.0.1:5005) pour migrer les bases Access vers MongoDB.'
                  : 'بوابة آمنة متصلة بمحول قواعد البيانات المحلي (127.0.0.1:5005) لاستيراد وترحيل بيانات Access إلى MongoDB.'}
              </p>
            </div>
          </div>

          <Button
            type="button"
            variant="outline"
            onClick={handleRefresh}
            disabled={sessionState === 'initializing'}
            className="h-9 px-4 text-sm font-medium border-slate-300 rounded-lg gap-2 shrink-0"
          >
            <RefreshCw className={`w-4 h-4 ${sessionState === 'initializing' ? 'animate-spin' : ''}`} />
            <span>{isFr ? 'Actualiser' : 'تحديث'}</span>
          </Button>
        </div>
      </div>

      {/* Scheduled Access Synchronization Card */}
      <div className="bg-card border border-border rounded-xl p-5 shadow-sm">
        <div className="flex items-start gap-3 mb-4">
          <div className="p-2.5 rounded-xl bg-primary/10 border border-primary/20 text-primary shrink-0">
            <CalendarClock className="w-6 h-6" />
          </div>
          <div className="flex-1">
            <div className="flex flex-wrap items-center gap-2 mb-1">
              <h3 className="text-lg font-bold text-slate-900">
                {isFr ? 'Synchronisation planifiée avec Access' : 'المزامنة المجدولة مع قاعدة Access'}
              </h3>
              {/* Live status badge */}
              <span
                className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-xs font-semibold border ${
                  syncConfig.lastStatus === 'running'
                    ? 'bg-blue-50 text-blue-700 border-blue-200'
                    : syncConfig.lastStatus === 'success'
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                    : syncConfig.lastStatus === 'error'
                    ? 'bg-red-50 text-red-700 border-red-200'
                    : 'bg-slate-100 text-slate-600 border-slate-200'
                }`}
              >
                {syncConfig.lastStatus === 'running' && <Loader2 className="w-3 h-3 animate-spin" />}
                {syncConfig.lastStatus === 'running'
                  ? (isFr ? 'Running' : 'قيد التشغيل')
                  : syncConfig.lastStatus === 'success'
                  ? (isFr ? 'Success' : 'نجاح')
                  : syncConfig.lastStatus === 'error'
                  ? (isFr ? 'Error' : 'خطأ')
                  : (isFr ? 'Idle' : 'خامل')}
              </span>
              {/* fileExists indicator */}
              <span
                className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-xs font-semibold border ${
                  syncConfig.fileExists
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                    : 'bg-amber-50 text-amber-800 border-amber-200'
                }`}
              >
                {syncConfig.fileExists ? (
                  <CheckCircle2 className="w-3 h-3" />
                ) : (
                  <XCircle className="w-3 h-3" />
                )}
                {syncConfig.fileExists
                  ? (isFr ? 'Fichier présent' : 'الملف موجود')
                  : (isFr ? 'Fichier absent' : 'الملف غير موجود')}
              </span>
            </div>
            <p className="text-sm text-slate-600">
              {isFr
                ? 'Synchronisation automatique planifiée de la base Access (.mdb/.accdb) vers MongoDB.'
                : 'مزامنة مجدولة تلقائية لقاعدة بيانات Access (.mdb/.accdb) مع MongoDB.'}
            </p>
          </div>
        </div>

        {/* Enable Auto-Sync toggle */}
        <div className="flex items-center justify-between p-3 mb-4 bg-slate-50 border border-border rounded-lg">
          <div className="flex items-center gap-2">
            <CalendarClock className="w-4 h-4 text-slate-500" />
            <span className="text-sm font-medium text-slate-700">
              {isFr ? 'Activer la synchronisation automatique' : 'تفعيل المزامنة التلقائية'}
            </span>
          </div>
          <Switch
            checked={syncConfig.enabled}
            onCheckedChange={handleSyncToggle}
            disabled={syncSaving}
          />
        </div>

        {/* lastError banner */}
        {syncConfig.lastError && (
          <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-lg flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
            <p className="text-xs text-red-700">
              {isFr ? 'Erreur de synchronisation :' : 'خطأ في المزامنة:'} {syncConfig.lastError}
            </p>
          </div>
        )}

        {/* Configuration inputs */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
          <div className="space-y-2">
            <Label htmlFor="syncMdbPath" className="text-sm font-medium text-slate-700">
              {isFr ? 'Chemin du fichier Access sur le serveur' : 'مسار ملف Access على الخادم'}
            </Label>
            <div className="flex gap-2">
              <Input
                id="syncMdbPath"
                type="text"
                value={syncConfig.mdbPath}
                onChange={(e) => setSyncConfig({ ...syncConfig, mdbPath: e.target.value })}
                placeholder="/var/www/dms/access-to-mongo-app/sync_source/inpo_expo.mdb"
                className="text-sm flex-1"
                dir="ltr"
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={openBrowse}
                className="shrink-0 border-slate-300 rounded-lg text-xs gap-1.5"
              >
                <FolderOpen className="w-3.5 h-3.5" />
                <span>{isFr ? 'Parcourir...' : 'استعراض...'}</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => uploadInputRef.current?.click()}
                disabled={uploading}
                className="shrink-0 border-slate-300 rounded-lg text-xs gap-1.5"
              >
                {uploading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                <span>{isFr ? 'Importer' : 'رفع ملف'}</span>
              </Button>
              <input
                ref={uploadInputRef}
                type="file"
                accept=".mdb,.accdb"
                className="hidden"
                onChange={(e) => void handleUploadFile(e)}
              />
            </div>
            {syncConfig.effectiveMdbPath && syncConfig.effectiveMdbPath !== syncConfig.mdbPath && (
              <p className="text-xs text-slate-500" dir="ltr">
                {isFr ? 'Chemin effectif :' : 'المسار الفعلي:'} {syncConfig.effectiveMdbPath}
              </p>
            )}
          </div>
          <div className="space-y-2">
            <Label htmlFor="syncInterval" className="text-sm font-medium text-slate-700">
              {isFr ? 'Intervalle de synchronisation' : 'فاصل المزامنة'}
            </Label>
            <select
              id="syncInterval"
              value={syncConfig.intervalSeconds}
              onChange={(e) => setSyncConfig({ ...syncConfig, intervalSeconds: parseInt(e.target.value, 10) })}
              className="w-full h-9 px-3 py-1 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-primary"
              dir="ltr"
            >
              <option value="30">30s</option>
              <option value="60">60s</option>
              <option value="300">5 min</option>
              <option value="900">15 min</option>
              <option value="3600">60 min</option>
            </select>
          </div>
        </div>

        {/* Action buttons */}
        <div className="flex flex-wrap items-center gap-3 mb-4">
          <Button
            type="button"
            onClick={handleSaveSyncSettings}
            disabled={syncSaving}
            className="bg-primary hover:bg-primary-dark text-white rounded-lg text-sm gap-2"
          >
            {syncSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            <span>{isFr ? 'Enregistrer la configuration' : 'حفظ الإعدادات'}</span>
          </Button>
          <Button
            type="button"
            onClick={handleSyncNow}
            disabled={syncRunning || !syncConfig.fileExists}
            variant="outline"
            className="border-slate-300 rounded-lg text-sm gap-2"
          >
            {syncRunning ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
            <span>{isFr ? 'Synchroniser maintenant' : 'مزامنة الآن'}</span>
          </Button>
        </div>

        {/* Telemetry: lastRun + stats */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="p-3 bg-slate-50 border border-border rounded-lg">
            <div className="text-xs text-slate-500 mb-1">{isFr ? 'Dernière exécution' : 'آخر تشغيل'}</div>
            <div className="text-sm font-semibold text-slate-700" dir="ltr">
              {syncConfig.lastRun ? new Date(syncConfig.lastRun).toLocaleString() : '—'}
            </div>
          </div>
          <div className="p-3 bg-slate-50 border border-border rounded-lg">
            <div className="text-xs text-slate-500 mb-1">{isFr ? 'Insérés' : 'تمت الإضافة'}</div>
            <div className="text-sm font-semibold text-emerald-700">{syncConfig.stats.inserted}</div>
          </div>
          <div className="p-3 bg-slate-50 border border-border rounded-lg">
            <div className="text-xs text-slate-500 mb-1">{isFr ? 'Mis à jour' : 'تم التحديث'}</div>
            <div className="text-sm font-semibold text-blue-700">{syncConfig.stats.updated}</div>
          </div>
          <div className="p-3 bg-slate-50 border border-border rounded-lg">
            <div className="text-xs text-slate-500 mb-1">{isFr ? 'Ignorés' : 'تم التخطي'}</div>
            <div className="text-sm font-semibold text-slate-600">{syncConfig.stats.skipped}</div>
          </div>
        </div>
      </div>

      {/* Server File Browser Dialog */}
      <Dialog open={browseOpen} onOpenChange={setBrowseOpen}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <HardDrive className="w-5 h-5 text-primary" />
              {isFr ? 'Parcourir les fichiers Access sur le serveur' : 'استعراض ملفات Access على الخادم'}
            </DialogTitle>
            <DialogDescription dir="ltr" className="truncate">
              {browseData?.currentDir || '…'}
            </DialogDescription>
          </DialogHeader>

          {/* Quick shortcuts + parent navigation */}
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void fetchBrowseDir('/var/www/dms/access-to-mongo-app')}
              className="border-slate-300 rounded-lg text-xs gap-1.5"
            >
              <Folder className="w-3.5 h-3.5" />
              <span dir="ltr">access-to-mongo-app</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void fetchBrowseDir('/var/www/dms/access-to-mongo-app/sync_source')}
              className="border-slate-300 rounded-lg text-xs gap-1.5"
            >
              <Folder className="w-3.5 h-3.5" />
              <span dir="ltr">sync_source</span>
            </Button>
            {browseData?.parentDir && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void fetchBrowseDir(browseData.parentDir || undefined)}
                disabled={browseLoading}
                className="border-slate-300 rounded-lg text-xs gap-1.5 ms-auto"
              >
                {browseLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ArrowUp className="w-3.5 h-3.5" />}
                <span>{isFr ? 'Dossier parent' : 'المجلد الأصل'}</span>
              </Button>
            )}
          </div>

          {/* Directory & file listing */}
          <div className="border border-border rounded-lg max-h-[50vh] overflow-y-auto">
            {browseLoading && !browseData ? (
              <div className="flex items-center justify-center gap-2 py-10 text-slate-500 text-sm">
                <Loader2 className="w-4 h-4 animate-spin" />
                {isFr ? 'Chargement…' : 'جارٍ التحميل…'}
              </div>
            ) : !browseData ? (
              <div className="py-10 text-center text-sm text-slate-500">
                {isFr ? 'Aucun dossier sélectionné' : 'لم يتم اختيار مجلد'}
              </div>
            ) : (
              <ul className="divide-y divide-slate-100">
                {browseData.directories.map((dirName) => (
                  <li key={dirName}>
                    <button
                      type="button"
                      onClick={() =>
                        void fetchBrowseDir(`${browseData.currentDir}/${dirName}`)
                      }
                      disabled={browseLoading}
                      className="w-full flex items-center gap-3 px-4 py-2.5 text-start hover:bg-slate-50 transition-colors disabled:opacity-60"
                    >
                      <Folder className="w-4 h-4 text-amber-500 shrink-0" />
                      <span className="text-sm font-medium text-slate-700 truncate" dir="ltr">
                        {dirName}/
                      </span>
                    </button>
                  </li>
                ))}
                {browseData.files.map((f) => (
                  <li key={f.path}>
                    <button
                      type="button"
                      onClick={() => handleBrowseSelectFile(f.path)}
                      className="w-full flex items-center gap-3 px-4 py-2.5 text-start hover:bg-primary/5 transition-colors"
                    >
                      <FileSpreadsheet className="w-4 h-4 text-emerald-600 shrink-0" />
                      <span className="flex-1 min-w-0">
                        <span className="block text-sm font-medium text-slate-800 truncate" dir="ltr">
                          {f.name}
                        </span>
                        <span className="block text-xs text-slate-500" dir="ltr">
                          {formatFileSize(f.sizeBytes)} · {new Date(f.modifiedAt).toLocaleString()}
                        </span>
                      </span>
                      <span className="text-xs font-semibold text-primary shrink-0">
                        {isFr ? 'Sélectionner' : 'اختيار'}
                      </span>
                    </button>
                  </li>
                ))}
                {browseData.directories.length === 0 && browseData.files.length === 0 && (
                  <li className="px-4 py-8 text-center text-sm text-slate-500">
                    {isFr ? 'Aucun fichier .mdb/.accdb dans ce dossier' : 'لا توجد ملفات .mdb/.accdb في هذا المجلد'}
                  </li>
                )}
              </ul>
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* Converter Iframe / Session State */}
      {sessionState === 'initializing' && (
        <div className="w-full min-h-[420px] rounded-xl border border-slate-300 bg-white flex flex-col items-center justify-center gap-3 p-8 text-center">
          <Loader2 className="w-8 h-8 animate-spin text-primary" />
          <p className="text-sm font-medium text-slate-700">
            {isFr
              ? 'Initialisation de la session sécurisée avec le convertisseur Access...'
              : 'جاري تهيئة الجلسة الآمنة مع أداة التحويل من Access...'}
          </p>
        </div>
      )}

      {sessionState === 'error' && (
        <div className="w-full rounded-xl border border-red-200 bg-white p-6 space-y-4">
          <div className="flex items-start gap-3">
            <div className="p-2 rounded-lg bg-red-50 border border-red-200 text-red-600 shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <h3 className="text-base font-bold text-slate-900">
                {isFr
                  ? 'Échec de connexion au pont Access'
                  : 'تعذّر الاتصال ببوابة الاستيراد من Access'}
              </h3>
              <p className="text-sm text-slate-600">{errorMessage}</p>
            </div>
          </div>
          <div>
            <Button
              type="button"
              onClick={() => void initMigrationSession()}
              className="bg-primary hover:bg-primary-dark text-white rounded-lg text-sm"
            >
              {isFr ? 'Réessayer' : 'إعادة المحاولة'}
            </Button>
          </div>
        </div>
      )}

      {sessionState === 'ready' && (
        <div className="relative w-full">
          {iframeLoading && (
            <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 rounded-xl border border-slate-300 bg-white p-8 text-center">
              <Loader2 className="w-8 h-8 animate-spin text-primary" />
              <p className="text-sm font-medium text-slate-700">
                {isFr
                  ? 'Chargement du convertisseur Access...'
                  : 'جاري تحميل أداة التحويل من Access...'}
              </p>
            </div>
          )}
          <iframe
            key={iframeKey}
            ref={iframeRef}
            src="/api/admin/access-migration/"
            title={isFr ? 'Convertisseur Access vers MongoDB' : 'استيراد من Access'}
            onLoad={() => {
              setIframeLoading(false);
              try {
                iframeRef.current?.contentWindow?.scrollTo(0, 0);
              } catch {
                /* cross-origin safety — same origin here, ignore */
              }
            }}
            className="w-full min-h-[820px] rounded-xl border border-slate-300 bg-white"
          />
        </div>
      )}
    </div>
  );
};

export default AccessMigrationPage;
