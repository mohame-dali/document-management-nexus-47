import React, { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Download, Printer, RefreshCw, Shield } from 'lucide-react';
import { exportAuditLogs, getAuditLogs, type AuditLogFilters } from '@/services/auditService';
import { useAuth } from '@/contexts/AuthContext';
import { useDirection } from '@/i18n/useDirection';
import { toast } from 'sonner';
import { format } from 'date-fns';
import { formatShortDate } from '@/utils/formatDate';
import AuditStats, { type AuditStatKey } from '@/components/dashboard/AuditStats';
import AuditTable from './AuditTable';
import AuditFilters, { type AuditActorOption } from './AuditFilters';
import AuditExport from './AuditExport';
import { getAuditActionMeta, getAuditEntityMeta } from '@/utils/auditFormatter';

const AuditTrailViewer: React.FC = () => {
  const { currentUser } = useAuth();
  const { lang, dir } = useDirection();
  const isAr = lang === 'ar';
  const queryClient = useQueryClient();

  const [filters, setFilters] = useState<AuditLogFilters>({
    page: 1,
    limit: 50,
  });
  const [activeStat, setActiveStat] = useState<AuditStatKey | null>(null);
  const [isCsvExporting, setIsCsvExporting] = useState(false);

  const canViewAudit = currentUser?.role === 'Director' || currentUser?.role === 'Admin';

  const { data: auditResponse, isLoading, refetch, isFetching } = useQuery({
    queryKey: ['auditLogs', filters],
    queryFn: () => getAuditLogs(filters),
    enabled: canViewAudit,
    staleTime: 30000,
    placeholderData: (previousData) => previousData,
  });

  const auditLogs = useMemo(
    () => (Array.isArray(auditResponse) ? auditResponse : auditResponse?.data || []),
    [auditResponse]
  );
  const pagination = auditResponse?.pagination;

  const knownActors = useMemo<AuditActorOption[]>(() => {
    const map = new Map<string, AuditActorOption>();
    for (const log of auditLogs) {
      const id =
        typeof log.userId === 'object' && log.userId !== null
          ? log.userId._id
          : typeof log.userId === 'string'
          ? log.userId
          : '';
      const username =
        (typeof log.userId === 'object' && log.userId?.username) || log.userDetails?.username;
      const role =
        (typeof log.userId === 'object' && log.userId?.role) || log.userDetails?.role;

      if (id && username && username !== 'Unknown User') {
        map.set(String(id), {
          _id: String(id),
          username,
          role,
        });
      }
    }
    return Array.from(map.values());
  }, [auditLogs]);

  const handleFiltersChange = (nextFilters: AuditLogFilters) => {
    setFilters(nextFilters);
    // Keep active stat card synchronized when filters are changed manually
    if (!nextFilters.startDate && !nextFilters.endDate && (activeStat === 'today' || activeStat === 'week')) {
      setActiveStat(null);
    }
    if (nextFilters.entityType !== 'document' && activeStat === 'document') {
      setActiveStat(null);
    }
    if (nextFilters.entityType !== 'folder' && activeStat === 'folder') {
      setActiveStat(null);
    }
  };

  const handleSelectStatCard = (statKey: AuditStatKey) => {
    const isTogglingOff = activeStat === statKey;

    if (isTogglingOff) {
      setActiveStat(null);
      if (statKey === 'today' || statKey === 'week') {
        setFilters((prev) => ({ ...prev, startDate: undefined, endDate: undefined, page: 1 }));
      } else {
        setFilters((prev) => ({ ...prev, entityType: undefined, page: 1 }));
      }
      return;
    }

    setActiveStat(statKey);
    const now = new Date();

    if (statKey === 'today') {
      const start = new Date();
      start.setHours(0, 0, 0, 0);
      setFilters((prev) => ({
        ...prev,
        startDate: start,
        endDate: now,
        entityType: undefined,
        page: 1,
      }));
    } else if (statKey === 'week') {
      const weekAgo = new Date();
      weekAgo.setDate(weekAgo.getDate() - 7);
      weekAgo.setHours(0, 0, 0, 0);
      setFilters((prev) => ({
        ...prev,
        startDate: weekAgo,
        endDate: now,
        entityType: undefined,
        page: 1,
      }));
    } else if (statKey === 'document') {
      const weekAgo = new Date();
      weekAgo.setDate(weekAgo.getDate() - 7);
      weekAgo.setHours(0, 0, 0, 0);
      setFilters((prev) => ({
        ...prev,
        startDate: weekAgo,
        endDate: now,
        entityType: 'document',
        page: 1,
      }));
    } else if (statKey === 'folder') {
      const weekAgo = new Date();
      weekAgo.setDate(weekAgo.getDate() - 7);
      weekAgo.setHours(0, 0, 0, 0);
      setFilters((prev) => ({
        ...prev,
        startDate: weekAgo,
        endDate: now,
        entityType: 'folder',
        page: 1,
      }));
    }
  };

  const handleApplyFilters = async () => {
    try {
      await refetch();
      toast.success(isAr ? 'تم تطبيق المرشحات بنجاح' : 'Filtres appliqués avec succès');
    } catch (error) {
      console.error('Filter error:', error);
      toast.error(isAr ? 'فشل في تطبيق المرشحات' : 'Échec de l’application des filtres');
    }
  };

  const handleResetFilters = () => {
    setActiveStat(null);
    setFilters({
      page: 1,
      limit: 50,
    });
    toast.success(isAr ? 'تم إعادة تعيين المرشحات' : 'Filtres réinitialisés');
  };

  const handleRefresh = async () => {
    try {
      await Promise.all([
        refetch(),
        queryClient.invalidateQueries({ queryKey: ['auditLogs', 'stats'] }),
      ]);
      toast.success(isAr ? 'تم تحديث البيانات' : 'Données actualisées');
    } catch (error) {
      console.error('Refresh error:', error);
      toast.error(isAr ? 'فشل في تحديث البيانات' : 'Échec de l’actualisation');
    }
  };

  const handleQuickCsvExport = async () => {
    try {
      setIsCsvExporting(true);
      const blob = await exportAuditLogs('csv', filters);
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      const timestamp = format(new Date(), 'yyyy-MM-dd_HH-mm-ss');
      link.download = `audit-logs_${timestamp}.csv`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(url);
      toast.success(isAr ? 'تم تصدير سجل التدقيق بصيغة CSV بنجاح' : 'Export CSV téléchargé avec succès');
    } catch (error) {
      console.error('CSV export error:', error);
      toast.error(isAr ? 'فشل في تصدير ملف CSV' : 'Échec de l’export CSV');
    } finally {
      setIsCsvExporting(false);
    }
  };

  const handlePrint = () => {
    window.print();
  };

  if (!canViewAudit) {
    return (
      <Card dir={dir}>
        <CardContent className="p-8 text-center">
          <Shield className="h-12 w-12 mx-auto mb-4 text-slate-500 dark:text-slate-400" />
          <h3 className="text-lg font-semibold text-slate-800 dark:text-slate-200 mb-2">
            {isAr ? 'غير مصرح' : 'Accès non autorisé'}
          </h3>
          <p className="text-slate-600 dark:text-slate-400">
            {isAr
              ? 'ليس لديك صلاحية لعرض سجل التدقيق'
              : 'Vous n’avez pas l’autorisation de consulter le journal d’audit'}
          </p>
        </CardContent>
      </Card>
    );
  }

  const totalCount = pagination?.total ?? auditLogs.length;

  return (
    <div className="space-y-5" dir={dir}>
      {/* Executive Header Toolbar */}
      <Card className="bg-white dark:bg-slate-900 border border-[#e2e8f0] dark:border-slate-800 shadow-sm print:hidden">
        <CardHeader className="py-4 px-5">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <div className="p-2.5 bg-[#2c5282] rounded-lg shadow-sm shrink-0">
                <Shield className="h-6 w-6 text-white" />
              </div>
              <div>
                <CardTitle className="text-xl sm:text-2xl font-bold text-[#1a202c] dark:text-slate-100">
                  {isAr ? 'سجل التدقيق والمراجعة' : 'Journal d’audit et traçabilité'}
                </CardTitle>
                <p className="text-sm text-slate-600 dark:text-slate-400 mt-0.5">
                  {isAr
                    ? 'مراقبة شاملة لجميع العمليات والأنشطة في النظام مع تحليل فوري وتصدير رسمي'
                    : 'Suivi détaillé des opérations système, événements de sécurité et actions utilisateurs'}
                </p>
                {pagination && (
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
                    {isAr
                      ? `عرض ${auditLogs.length} من أصل ${pagination.total} سجل (الصفحة ${pagination.current} من ${pagination.pages || 1})`
                      : `Affichage de ${auditLogs.length} sur ${pagination.total} entrée(s) (Page ${pagination.current} / ${pagination.pages || 1})`}
                  </p>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <Button
                type="button"
                onClick={handleQuickCsvExport}
                disabled={isCsvExporting || totalCount === 0}
                variant="outline"
                className="flex items-center gap-2 h-9 border-slate-300 dark:border-slate-700"
              >
                <Download className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                <span>{isAr ? 'تصدير CSV' : 'Exporter CSV'}</span>
              </Button>

              <Button
                type="button"
                onClick={handlePrint}
                disabled={auditLogs.length === 0}
                variant="outline"
                className="flex items-center gap-2 h-9 border-slate-300 dark:border-slate-700"
              >
                <Printer className="h-4 w-4 text-[#2c5282] dark:text-blue-400" />
                <span>{isAr ? 'طباعة السجل' : 'Imprimer'}</span>
              </Button>

              <Button
                type="button"
                onClick={handleRefresh}
                disabled={isFetching}
                variant="outline"
                className="flex items-center gap-2 h-9 border-slate-300 dark:border-slate-700"
              >
                <RefreshCw className={`h-4 w-4 ${isFetching ? 'animate-spin' : ''}`} />
                <span>{isAr ? 'تحديث' : 'Actualiser'}</span>
              </Button>
            </div>
          </div>
        </CardHeader>
      </Card>

      {/* Print-Only Official Report Header */}
      <div className="hidden print:block border-b-2 border-slate-800 pb-3 mb-4">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold text-slate-900">
              {isAr ? 'تقرير سجل التدقيق والمراجعة' : 'Rapport du journal d’audit'}
            </h1>
            <p className="text-xs text-slate-600 mt-1 tabular-nums">
              {isAr
                ? `عدد السجلات المعروضة: ${auditLogs.length} (الإجمالي: ${totalCount})`
                : `Entrées affichées : ${auditLogs.length} (Total : ${totalCount})`}
            </p>
          </div>
          <div className="text-xs text-slate-700 text-end tabular-nums">
            <div>
              {isAr ? 'تاريخ الطباعة:' : 'Imprimé le :'}{' '}
              <bdi dir="ltr">{formatShortDate(new Date())}</bdi>
            </div>
            {(filters.startDate || filters.endDate || filters.action || filters.entityType) && (
              <div className="mt-1 text-slate-600">
                {filters.action && (
                  <span className="me-2">
                    {isAr ? getAuditActionMeta(filters.action).labelAr : getAuditActionMeta(filters.action).labelFr}
                  </span>
                )}
                {filters.entityType && (
                  <span>
                    {isAr ? getAuditEntityMeta(filters.entityType).labelAr : getAuditEntityMeta(filters.entityType).labelFr}
                  </span>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Interactive KPI Stats */}
      <AuditStats activeStat={activeStat} onSelectStat={handleSelectStatCard} />

      {/* Main Content Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-4 gap-6 print:block">
        {/* Filters & Export Sidebar */}
        <div className="xl:col-span-1 space-y-4 print:hidden">
          <AuditFilters
            filters={filters}
            onFiltersChange={handleFiltersChange}
            onApplyFilters={handleApplyFilters}
            onResetFilters={handleResetFilters}
            knownActors={knownActors}
          />

          <AuditExport filters={filters} totalRecords={totalCount} />
        </div>

        {/* Audit Table */}
        <div className="xl:col-span-3 print:w-full">
          <Card className="border border-slate-200/80 dark:border-slate-800 shadow-sm print:border-0 print:shadow-none">
            <CardHeader className="py-3.5 px-5 border-b border-slate-100 dark:border-slate-800 print:hidden">
              <div className="flex items-center justify-between gap-2">
                <CardTitle className="text-base font-bold text-slate-900 dark:text-slate-100">
                  {isAr ? 'سجل العمليات المفصل' : 'Journal détaillé des opérations'}
                </CardTitle>
                <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  {isAr ? `${totalCount} سجل` : `${totalCount} entrée(s)`}
                </span>
              </div>
            </CardHeader>
            <CardContent className="p-0">
              <AuditTable auditLogs={auditLogs} isLoading={isLoading} />
            </CardContent>
          </Card>

          {/* Pagination */}
          {pagination && pagination.pages > 1 && (
            <Card className="mt-4 print:hidden border border-slate-200/80 dark:border-slate-800">
              <CardContent className="p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 tabular-nums">
                    {isAr
                      ? `الصفحة ${pagination.current} من ${pagination.pages} (${pagination.total} سجل إجمالي)`
                      : `Page ${pagination.current} sur ${pagination.pages} (${pagination.total} entrée(s) au total)`}
                  </div>
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      onClick={() =>
                        setFilters((prev) => ({ ...prev, page: Math.max(1, (prev.page || 1) - 1) }))
                      }
                      disabled={pagination.current <= 1}
                      variant="outline"
                      size="sm"
                    >
                      {isAr ? 'السابق' : 'Précédent'}
                    </Button>
                    <Button
                      type="button"
                      onClick={() => setFilters((prev) => ({ ...prev, page: (prev.page || 1) + 1 }))}
                      disabled={pagination.current >= pagination.pages}
                      variant="outline"
                      size="sm"
                    >
                      {isAr ? 'التالي' : 'Suivant'}
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
};

export default AuditTrailViewer;
