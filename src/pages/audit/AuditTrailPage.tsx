import React from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { Card, CardContent } from '@/components/ui/card';
import { Lock } from 'lucide-react';
import AuditTrailViewer from '@/components/audit/AuditTrailViewer';
import { useDirection } from '@/i18n/useDirection';

const AuditTrailPage = () => {
  const { currentUser } = useAuth();
  const { lang, dir } = useDirection();
  const isAr = lang === 'ar';

  if (currentUser?.role !== 'Admin' && currentUser?.role !== 'Director') {
    return (
      <div className="max-w-7xl mx-auto p-4 sm:p-6" dir={dir}>
        <Card className="bg-white dark:bg-slate-900 border border-[#e2e8f0] dark:border-slate-800 rounded-lg shadow-sm">
          <CardContent className="p-8 text-center space-y-4">
            <Lock className="h-12 w-12 mx-auto text-slate-600 dark:text-slate-300" />
            <div className="space-y-2">
              <h2 className="text-lg font-bold text-[#1a202c] dark:text-slate-100">
                {isAr ? 'ليس لديك صلاحية' : 'Accès refusé'}
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                {isAr
                  ? 'ليس لديك الصلاحية لعرض سجل التدقيق والمراجعة'
                  : 'Vous n’avez pas les autorisations nécessaires pour consulter le journal d’audit'}
              </p>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto p-4 sm:p-6 print:p-0 print:max-w-none" dir={dir}>
      <AuditTrailViewer />
    </div>
  );
};

export default AuditTrailPage;
