import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Card, CardContent } from '@/components/ui/card';
import {
  Shield,
  FileText,
  Folder,
  Activity,
} from 'lucide-react';
import { getAuditLogs } from '@/services/auditService';
import { useAuth } from '@/contexts/AuthContext';
import { useDirection } from '@/i18n/useDirection';

export type AuditStatKey = 'today' | 'week' | 'document' | 'folder';

interface AuditStatsProps {
  activeStat?: AuditStatKey | null;
  onSelectStat?: (statKey: AuditStatKey) => void;
}

const AuditStats: React.FC<AuditStatsProps> = ({ activeStat = null, onSelectStat }) => {
  const { currentUser } = useAuth();
  const { lang, dir } = useDirection();
  const isAr = lang === 'ar';
  const enabled = currentUser?.role === 'Director' || currentUser?.role === 'Admin';

  const { data: todayLogs } = useQuery({
    queryKey: ['auditLogs', 'stats', 'today'],
    queryFn: () => {
      const start = new Date();
      start.setHours(0, 0, 0, 0);
      return getAuditLogs({
        startDate: start,
        endDate: new Date(),
        limit: 1,
      });
    },
    enabled,
    staleTime: 30000,
  });

  const { data: weekLogs } = useQuery({
    queryKey: ['auditLogs', 'stats', 'week'],
    queryFn: () => {
      const weekAgo = new Date();
      weekAgo.setDate(weekAgo.getDate() - 7);
      weekAgo.setHours(0, 0, 0, 0);
      return getAuditLogs({
        startDate: weekAgo,
        endDate: new Date(),
        limit: 1,
      });
    },
    enabled,
    staleTime: 30000,
  });

  const { data: docLogs } = useQuery({
    queryKey: ['auditLogs', 'stats', 'document'],
    queryFn: () => {
      const weekAgo = new Date();
      weekAgo.setDate(weekAgo.getDate() - 7);
      weekAgo.setHours(0, 0, 0, 0);
      return getAuditLogs({
        startDate: weekAgo,
        endDate: new Date(),
        entityType: 'document',
        limit: 1,
      });
    },
    enabled,
    staleTime: 30000,
  });

  const { data: folderLogs } = useQuery({
    queryKey: ['auditLogs', 'stats', 'folder'],
    queryFn: () => {
      const weekAgo = new Date();
      weekAgo.setDate(weekAgo.getDate() - 7);
      weekAgo.setHours(0, 0, 0, 0);
      return getAuditLogs({
        startDate: weekAgo,
        endDate: new Date(),
        entityType: 'folder',
        limit: 1,
      });
    },
    enabled,
    staleTime: 30000,
  });

  if (!enabled) {
    return null;
  }

  const todayCount = todayLogs?.pagination?.total ?? todayLogs?.data?.length ?? 0;
  const weekCount = weekLogs?.pagination?.total ?? weekLogs?.data?.length ?? 0;
  const documentActions =
    docLogs?.pagination?.total ??
    docLogs?.data?.length ??
    weekLogs?.data?.filter((log) => log.entityType === 'document').length ??
    0;
  const folderActions =
    folderLogs?.pagination?.total ??
    folderLogs?.data?.length ??
    weekLogs?.data?.filter((log) => log.entityType === 'folder').length ??
    0;

  const stats: Array<{
    key: AuditStatKey;
    title: string;
    subtitle: string;
    value: number;
    icon: typeof Activity;
    color: string;
    bgColor: string;
    accent: string;
    activeRing: string;
  }> = [
    {
      key: 'today',
      title: isAr ? 'أنشطة اليوم' : 'Activités du jour',
      subtitle: isAr ? 'منذ منتصف الليل' : 'Depuis minuit',
      value: todayCount,
      icon: Activity,
      color: 'text-[#2c5282] dark:text-blue-400',
      bgColor: 'bg-blue-50/90 dark:bg-blue-950/50 border-blue-200/70 dark:border-blue-800/60',
      accent: 'border-t-[#2c5282] dark:border-t-blue-500',
      activeRing: 'ring-2 ring-[#2c5282] dark:ring-blue-400 bg-blue-50/30 dark:bg-blue-950/20',
    },
    {
      key: 'week',
      title: isAr ? 'أنشطة الأسبوع' : 'Activités (7 jours)',
      subtitle: isAr ? 'آخر 7 أيام' : '7 derniers jours',
      value: weekCount,
      icon: Shield,
      color: 'text-indigo-700 dark:text-indigo-400',
      bgColor: 'bg-indigo-50/90 dark:bg-indigo-950/50 border-indigo-200/70 dark:border-indigo-800/60',
      accent: 'border-t-indigo-500',
      activeRing: 'ring-2 ring-indigo-600 dark:ring-indigo-400 bg-indigo-50/30 dark:bg-indigo-950/20',
    },
    {
      key: 'document',
      title: isAr ? 'عمليات المستندات' : 'Actions documents',
      subtitle: isAr ? 'خلال هذا الأسبوع' : 'Cette semaine',
      value: documentActions,
      icon: FileText,
      color: 'text-emerald-700 dark:text-emerald-400',
      bgColor: 'bg-emerald-50/90 dark:bg-emerald-950/50 border-emerald-200/70 dark:border-emerald-800/60',
      accent: 'border-t-emerald-500',
      activeRing: 'ring-2 ring-emerald-600 dark:ring-emerald-400 bg-emerald-50/30 dark:bg-emerald-950/20',
    },
    {
      key: 'folder',
      title: isAr ? 'عمليات المجلدات' : 'Actions dossiers',
      subtitle: isAr ? 'خلال هذا الأسبوع' : 'Cette semaine',
      value: folderActions,
      icon: Folder,
      color: 'text-amber-700 dark:text-amber-400',
      bgColor: 'bg-amber-50/90 dark:bg-amber-950/50 border-amber-200/70 dark:border-amber-800/60',
      accent: 'border-t-amber-500',
      activeRing: 'ring-2 ring-amber-600 dark:ring-amber-400 bg-amber-50/30 dark:bg-amber-950/20',
    },
  ];

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 print:hidden" dir={dir}>
      {stats.map((stat) => {
        const isActive = activeStat === stat.key;
        const isInteractive = typeof onSelectStat === 'function';

        const cardContent = (
          <Card
            className={`w-full text-start bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 border-t-2 ${stat.accent} rounded-lg shadow-sm transition-all duration-200 ${
              isInteractive ? 'hover:shadow-md hover:-translate-y-0.5 cursor-pointer' : 'hover:shadow'
            } ${isActive ? stat.activeRing : ''}`}
          >
            <CardContent className="p-4">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-0.5 truncate">
                    {stat.title}
                  </p>
                  <p className="text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
                    {stat.value}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                    {isActive
                      ? isAr
                        ? 'مرشح نشط — انقر للإلغاء'
                        : 'Filtre actif — cliquer pour retirer'
                      : stat.subtitle}
                  </p>
                </div>
                <div className={`p-2.5 rounded-lg border shrink-0 ${stat.bgColor}`}>
                  <stat.icon className={`h-5 w-5 ${stat.color}`} />
                </div>
              </div>
            </CardContent>
          </Card>
        );

        if (isInteractive) {
          return (
            <button
              key={stat.key}
              type="button"
              onClick={() => onSelectStat(stat.key)}
              aria-pressed={isActive}
              className="text-start rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2c5282]"
            >
              {cardContent}
            </button>
          );
        }

        return <div key={stat.key}>{cardContent}</div>;
      })}
    </div>
  );
};

export default AuditStats;
