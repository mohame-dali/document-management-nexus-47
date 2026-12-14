import React, { useCallback, useEffect, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { Database, RefreshCw, ShieldCheck, AlertTriangle, Loader2 } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from '@/contexts/LanguageProvider';
import { useDirection } from '@/i18n/useDirection';
import api from '@/services/apiService';
import { Button } from '@/components/ui/button';

const AccessMigrationPage: React.FC = () => {
  const { currentUser } = useAuth();
  const { language } = useLanguage();
  const { dir } = useDirection();
  const isFr = language === 'fr';

  const [sessionState, setSessionState] = useState<'initializing' | 'ready' | 'error'>('initializing');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [iframeKey, setIframeKey] = useState<number>(0);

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
            ? "Impossible d'initialiser la session sécurisée d'import Access."
            : 'تعذّر تهيئة جلسة الاستيراد الآمنة من Access.'
        );
      }
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { message?: string } }; message?: string })?.response?.data
          ?.message ||
        (err as { message?: string })?.message ||
        (isFr
          ? "Échec d'authentification auprès du proxy de migration Access."
          : 'فشل التحقق من صلاحية المدير لفتح بوابة الاستيراد من Access.');
      setErrorMessage(msg);
      setSessionState('error');
    }
  }, [isFr]);

  useEffect(() => {
    if (!isAdmin) return;
    void initMigrationSession();
  }, [isAdmin, initMigrationSession]);

  if (!isAdmin) {
    return <Navigate to="/403" replace />;
  }

  const handleRefresh = () => {
    if (sessionState === 'ready') {
      setIframeKey((prev) => prev + 1);
    } else {
      void initMigrationSession();
    }
  };

  return (
    <div dir={dir} className="space-y-4">
      {/* Header Card matching DMS Admin Design System */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="p-2.5 rounded-xl bg-[#2c5282]/10 dark:bg-blue-950/60 border border-[#2c5282]/20 dark:border-blue-800/60 text-[#2c5282] dark:text-blue-400 shrink-0">
              <Database className="w-6 h-6" />
            </div>
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-slate-100">
                  {isFr ? 'Importation depuis Microsoft Access' : 'استيراد من Access'}
                </h2>
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-xs font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800/60">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  {isFr ? 'Accès Administrateur' : 'صلاحية مدير النظام'}
                </span>
              </div>
              <p className="text-sm text-slate-600 dark:text-slate-300">
                {isFr
                  ? 'Bridge sécurisé vers le convertisseur local Python/Flask (127.0.0.1:5000) pour migrer les bases Access vers MongoDB.'
                  : 'بوابة آمنة متصلة بمحول قواعد البيانات المحلي (127.0.0.1:5000) لاستيراد وترحيل بيانات Access إلى MongoDB.'}
              </p>
            </div>
          </div>

          <Button
            type="button"
            variant="outline"
            onClick={handleRefresh}
            disabled={sessionState === 'initializing'}
            className="h-9 px-4 text-sm font-medium border-slate-300 dark:border-slate-700 rounded-lg gap-2 shrink-0"
          >
            <RefreshCw className={`w-4 h-4 ${sessionState === 'initializing' ? 'animate-spin' : ''}`} />
            <span>{isFr ? 'Actualiser' : 'تحديث'}</span>
          </Button>
        </div>
      </div>

      {/* Converter Iframe / Session State */}
      {sessionState === 'initializing' && (
        <div className="w-full min-h-[420px] rounded-xl border border-slate-300 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col items-center justify-center gap-3 p-8 text-center">
          <Loader2 className="w-8 h-8 animate-spin text-[#2c5282] dark:text-blue-400" />
          <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
            {isFr
              ? 'Initialisation de la session sécurisée avec le convertisseur Access...'
              : 'جاري تهيئة الجلسة الآمنة مع أداة التحويل من Access...'}
          </p>
        </div>
      )}

      {sessionState === 'error' && (
        <div className="w-full rounded-xl border border-red-200 dark:border-red-900/60 bg-white dark:bg-slate-900 p-6 space-y-4">
          <div className="flex items-start gap-3">
            <div className="p-2 rounded-lg bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-800 text-red-600 dark:text-red-400 shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                {isFr
                  ? 'Échec de connexion au pont Access'
                  : 'تعذّر الاتصال ببوابة الاستيراد من Access'}
              </h3>
              <p className="text-sm text-slate-600 dark:text-slate-300">{errorMessage}</p>
            </div>
          </div>
          <div>
            <Button
              type="button"
              onClick={() => void initMigrationSession()}
              className="bg-[#2c5282] hover:bg-[#234269] text-white rounded-lg text-sm"
            >
              {isFr ? 'Réessayer' : 'إعادة المحاولة'}
            </Button>
          </div>
        </div>
      )}

      {sessionState === 'ready' && (
        <iframe
          key={iframeKey}
          src="/api/admin/access-migration/"
          title={isFr ? 'Convertisseur Access vers MongoDB' : 'استيراد من Access'}
          className="w-full min-h-[820px] rounded-xl border border-slate-300 bg-white"
        />
      )}
    </div>
  );
};

export default AccessMigrationPage;
