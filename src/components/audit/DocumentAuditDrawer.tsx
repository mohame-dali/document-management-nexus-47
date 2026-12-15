import React, { useMemo, useState } from 'react';
import {
  Archive,
  CheckCircle2,
  Clock,
  Download,
  Edit3,
  Eye,
  FileInput,
  FileOutput,
  FilePlus2,
  FolderInput,
  FolderOutput,
  History,
  Link2,
  RotateCcw,
  ScanLine,
  ShieldCheck,
  Trash2,
  UserCheck,
} from 'lucide-react';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Skeleton } from '@/components/ui/skeleton';
import { AuditLog } from '@/services/auditService';
import { useLanguage } from '@/contexts/LanguageProvider';
import { useDirection } from '@/i18n/useDirection';
import { formatDateTime } from '@/utils/formatDate';
import { cn } from '@/lib/utils';

export interface LifecycleFallbackStep {
  id: string;
  title: string;
  description: string;
  timestamp?: string | Date;
  variant?: 'default' | 'success' | 'warning';
}

interface DocumentAuditDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  auditTimeline: AuditLog[];
  isLoading?: boolean;
  documentReference: string;
  documentSubject?: string;
  lifecycleSteps?: LifecycleFallbackStep[];
}

interface ActionMeta {
  labelKey: string;
  fallbackAr: string;
  fallbackFr: string;
  icon: React.ComponentType<{ className?: string }>;
  badgeClass: string;
  dotClass: string;
  isViewOnly: boolean;
}

const ACTION_META_MAP: Record<string, ActionMeta> = {
  document_create: {
    labelKey: 'documents.auditDrawer.actions.document_create',
    fallbackAr: 'إنشاء المراسلة',
    fallbackFr: 'Création du courrier',
    icon: FilePlus2,
    badgeClass:
      'bg-emerald-50 text-emerald-800 border-emerald-300',
    dotClass: 'bg-emerald-600',
    isViewOnly: false,
  },
  document_update: {
    labelKey: 'documents.auditDrawer.actions.document_update',
    fallbackAr: 'تحديث البيانات',
    fallbackFr: 'Mise à jour des données',
    icon: Edit3,
    badgeClass:
      'bg-blue-50 text-primary border-blue-300',
    dotClass: 'bg-primary',
    isViewOnly: false,
  },
  document_assign: {
    labelKey: 'documents.auditDrawer.actions.document_assign',
    fallbackAr: 'إحالة / توجيه',
    fallbackFr: 'Affectation / Orientation',
    icon: UserCheck,
    badgeClass:
      'bg-purple-50 text-purple-800 border-purple-200/80',
    dotClass: 'bg-purple-600',
    isViewOnly: false,
  },
  document_archive: {
    labelKey: 'documents.auditDrawer.actions.document_archive',
    fallbackAr: 'أرشفة المراسلة',
    fallbackFr: 'Archivage du courrier',
    icon: Archive,
    badgeClass:
      'bg-amber-50 text-amber-900 border-amber-300',
    dotClass: 'bg-amber-600',
    isViewOnly: false,
  },
  document_moved_to_folder: {
    labelKey: 'documents.auditDrawer.actions.document_moved_to_folder',
    fallbackAr: 'تصنيف في مجلد',
    fallbackFr: 'Classé dans un dossier',
    icon: FolderInput,
    badgeClass:
      'bg-indigo-50 text-indigo-800 border-indigo-300',
    dotClass: 'bg-indigo-600',
    isViewOnly: false,
  },
  document_removed_from_folder: {
    labelKey: 'documents.auditDrawer.actions.document_removed_from_folder',
    fallbackAr: 'إزالة من المجلد',
    fallbackFr: 'Retiré du dossier',
    icon: FolderOutput,
    badgeClass:
      'bg-orange-50 text-orange-800 border-orange-200/80',
    dotClass: 'bg-orange-600',
    isViewOnly: false,
  },
  document_answer_linked: {
    labelKey: 'documents.auditDrawer.actions.document_answer_linked',
    fallbackAr: 'ربط رد رسمي',
    fallbackFr: 'Réponse officielle associée',
    icon: Link2,
    badgeClass:
      'bg-teal-50 text-teal-800 border-teal-300',
    dotClass: 'bg-teal-600',
    isViewOnly: false,
  },
  document_scan: {
    labelKey: 'documents.auditDrawer.actions.document_scan',
    fallbackAr: 'مسح ضوئي وإرفاق',
    fallbackFr: 'Numérisation et pièce jointe',
    icon: ScanLine,
    badgeClass:
      'bg-sky-50 text-sky-800 border-sky-200/80',
    dotClass: 'bg-sky-600',
    isViewOnly: false,
  },
  document_delete: {
    labelKey: 'documents.auditDrawer.actions.document_delete',
    fallbackAr: 'نقل إلى سلة المهملات',
    fallbackFr: 'Mise à la corbeille',
    icon: Trash2,
    badgeClass:
      'bg-red-50 text-red-700 border-red-300',
    dotClass: 'bg-red-600',
    isViewOnly: false,
  },
  document_restore: {
    labelKey: 'documents.auditDrawer.actions.document_restore',
    fallbackAr: 'استرجاع من المهملات',
    fallbackFr: 'Restauré depuis la corbeille',
    icon: RotateCcw,
    badgeClass:
      'bg-emerald-50 text-emerald-800 border-emerald-300',
    dotClass: 'bg-emerald-600',
    isViewOnly: false,
  },
  PERMANENT_DELETE: {
    labelKey: 'documents.auditDrawer.actions.PERMANENT_DELETE',
    fallbackAr: 'حذف نهائي',
    fallbackFr: 'Suppression définitive',
    icon: Trash2,
    badgeClass:
      'bg-red-100 text-red-800 border-red-300',
    dotClass: 'bg-red-700',
    isViewOnly: false,
  },
  document_download: {
    labelKey: 'documents.auditDrawer.actions.document_download',
    fallbackAr: 'تحميل نسخة PDF',
    fallbackFr: 'Téléchargement du PDF',
    icon: Download,
    badgeClass:
      'bg-slate-100 text-slate-700 border-slate-300',
    dotClass: 'bg-slate-500',
    isViewOnly: false,
  },
  document_view: {
    labelKey: 'documents.auditDrawer.actions.document_view',
    fallbackAr: 'معاينة المراسلة',
    fallbackFr: 'Consultation du courrier',
    icon: Eye,
    badgeClass:
      'bg-slate-100 text-slate-600 border-slate-300',
    dotClass: 'bg-slate-400',
    isViewOnly: true,
  },
};

export const DocumentAuditDrawer: React.FC<DocumentAuditDrawerProps> = ({
  open,
  onOpenChange,
  auditTimeline,
  isLoading = false,
  documentReference,
  documentSubject,
  lifecycleSteps = [],
}) => {
  const { t, language } = useLanguage();
  const { isRTL, dir } = useDirection();
  const isFr = language === 'fr';
  const dateLang = isFr ? 'fr' : 'ar';
  const dateDir = isFr ? 'ltr' : 'rtl';

  const [filterMode, setFilterMode] = useState<'admin' | 'all'>('admin');

  const isViewAction = (action: string) => action === 'document_view';

  const adminLogs = useMemo(
    () => auditTimeline.filter((item) => !isViewAction(item.action)),
    [auditTimeline]
  );

  interface GroupedAuditEntry {
    item: AuditLog;
    count: number;
    latestCreatedAt: string | Date;
    actorKey: string;
    dayKey: string;
  }

  const getActorKey = (item: AuditLog): string => {
    const rawUser = item.userId as unknown;
    if (rawUser && typeof rawUser === 'object' && '_id' in rawUser) {
      return String((rawUser as { _id?: string })._id || '');
    }
    if (typeof rawUser === 'string' && rawUser) {
      return rawUser;
    }
    return item.userDetails?.username || 'system';
  };

  const getDayKey = (value: string | Date): string => {
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return '';
    return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
  };

  const groupedAllLogs = useMemo<GroupedAuditEntry[]>(() => {
    const groups: GroupedAuditEntry[] = [];
    for (const entry of auditTimeline) {
      const actorKey = getActorKey(entry);
      const dayKey = getDayKey(entry.createdAt);

      if (entry.action === 'document_view' && groups.length > 0) {
        const prev = groups[groups.length - 1];
        if (
          prev.item.action === 'document_view' &&
          prev.actorKey === actorKey &&
          prev.dayKey !== '' &&
          prev.dayKey === dayKey
        ) {
          prev.count += 1;
          if (new Date(entry.createdAt).getTime() > new Date(prev.latestCreatedAt).getTime()) {
            prev.latestCreatedAt = entry.createdAt;
            prev.item = entry;
          }
          continue;
        }
      }

      groups.push({
        item: entry,
        count: 1,
        latestCreatedAt: entry.createdAt,
        actorKey,
        dayKey,
      });
    }
    return groups;
  }, [auditTimeline]);

  const visibleGroups: GroupedAuditEntry[] = useMemo(
    () =>
      filterMode === 'admin'
        ? adminLogs.map((entry) => ({
            item: entry,
            count: 1,
            latestCreatedAt: entry.createdAt,
            actorKey: getActorKey(entry),
            dayKey: getDayKey(entry.createdAt),
          }))
        : groupedAllLogs,
    [filterMode, adminLogs, groupedAllLogs]
  );

  const getActionMeta = (action: string) => {
    const mapped = ACTION_META_MAP[action];
    if (mapped) {
      const translated = t(mapped.labelKey);
      const label =
        translated && translated !== mapped.labelKey
          ? translated
          : isFr
            ? mapped.fallbackFr
            : mapped.fallbackAr;
      return { ...mapped, label };
    }

    return {
      labelKey: '',
      fallbackAr: action.replace(/_/g, ' '),
      fallbackFr: action.replace(/_/g, ' '),
      label: action ? action.replace(/_/g, ' ') : t('documents.auditDrawer.fallbackAction'),
      icon: ShieldCheck,
      badgeClass:
        'bg-slate-100 text-slate-700 border-slate-300',
      dotClass: 'bg-primary',
      isViewOnly: false,
    };
  };

  const renderDetailLine = (item: AuditLog) => {
    if (!item.details || typeof item.details !== 'object') return null;
    const details = item.details as Record<string, unknown>;
    const folderName = details.folderName ? String(details.folderName) : null;
    const responsible = details.responsibleUsername ? String(details.responsibleUsername) : null;
    const answerSerial = details.answerSerialNumber ? String(details.answerSerialNumber) : null;

    const parts: string[] = [];
    if (folderName) {
      parts.push(isFr ? `Dossier : ${folderName}` : `المجلد: ${folderName}`);
    }
    if (responsible) {
      parts.push(isFr ? `Responsable : ${responsible}` : `المسؤول: ${responsible}`);
    }
    if (answerSerial) {
      parts.push(isFr ? `Réponse : #${answerSerial}` : `الرد: #${answerSerial}`);
    }

    if (parts.length === 0) return null;

    return (
      <p className="text-xs text-slate-600 mt-1 truncate">
        {parts.join(' · ')}
      </p>
    );
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side={isRTL ? 'left' : 'right'}
        dir={dir}
        className="w-[95vw] sm:max-w-lg p-0 flex flex-col bg-white border-slate-300 shadow-xl"
      >
        {/* Header */}
        <SheetHeader className="px-5 py-4 border-b border-slate-300 bg-slate-100 text-start shrink-0 space-y-2">
          <div className="flex items-center gap-2.5 pe-8">
            <div className="w-9 h-9 rounded-lg bg-blue-50 border border-blue-300 text-primary flex items-center justify-center shrink-0">
              <History className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <SheetTitle className="text-lg font-bold text-slate-900 leading-tight">
                {t('documents.auditDrawer.title')}
              </SheetTitle>
              <SheetDescription className="text-xs sm:text-sm text-slate-600 mt-0.5 flex items-center gap-2 flex-wrap">
                <span className="font-bold text-primary tabular-nums">
                  <bdi dir="ltr">{documentReference}</bdi>
                </span>
                {documentSubject && (
                  <span className="truncate max-w-[260px]" title={documentSubject}>
                    · {documentSubject}
                  </span>
                )}
              </SheetDescription>
            </div>
          </div>

          {/* Segmented Filter Pill */}
          <div
            role="tablist"
            aria-label={t('documents.auditDrawer.filterAria')}
            className="grid grid-cols-2 p-1 rounded-lg bg-slate-200 border border-slate-300 gap-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={filterMode === 'admin'}
              onClick={() => setFilterMode('admin')}
              className={cn(
                'h-8 px-2.5 rounded-md text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap',
                filterMode === 'admin'
                  ? 'bg-white text-primary shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              )}
            >
              <span>{t('documents.auditDrawer.filterAdminOnly')}</span>
              <span className="px-1.5 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 text-slate-700 tabular-nums">
                {adminLogs.length}
              </span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={filterMode === 'all'}
              onClick={() => setFilterMode('all')}
              className={cn(
                'h-8 px-2.5 rounded-md text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap',
                filterMode === 'all'
                  ? 'bg-white text-primary shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              )}
            >
              <span>{t('documents.auditDrawer.filterAll')}</span>
              <span className="px-1.5 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 text-slate-700 tabular-nums">
                {auditTimeline.length}
              </span>
            </button>
          </div>
        </SheetHeader>

        {/* Scrollable Body */}
        <ScrollArea className="flex-1 px-5 py-4">
          {isLoading ? (
            <div className="space-y-3 py-2">
              {Array.from({ length: 5 }).map((_, idx) => (
                <div
                  key={idx}
                  className="p-3 rounded-lg border border-slate-300 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <Skeleton className="h-5 w-28 rounded-full" />
                    <Skeleton className="h-4 w-24" />
                  </div>
                  <Skeleton className="h-4 w-44" />
                </div>
              ))}
            </div>
          ) : visibleGroups.length > 0 ? (
            <div className="relative border-s border-slate-200 ps-5 ms-2.5 space-y-2.5 pb-4">
              {visibleGroups.map((group, index) => {
                const { item, count, latestCreatedAt } = group;
                const meta = getActionMeta(item.action);
                const ActionIcon = meta.icon;
                const showViewCount = item.action === 'document_view' && count > 1;

                return (
                  <div key={item._id || index} className="relative">
                    <span
                      className={cn(
                        'absolute -start-[25px] top-3.5 w-2.5 h-2.5 rounded-full ring-4 ring-white',
                        meta.dotClass
                      )}
                    />
                    <div
                      className={cn(
                        'rounded-lg border py-2.5 px-3 transition-colors',
                        meta.isViewOnly
                          ? 'bg-slate-100 border-slate-300'
                          : 'bg-white border-slate-300 shadow-2xs'
                      )}
                    >
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span
                            className={cn(
                              'inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-xs font-semibold border',
                              meta.badgeClass
                            )}
                          >
                            <ActionIcon className="h-3.5 w-3.5 shrink-0" />
                            <span>{meta.label}</span>
                          </span>
                          {showViewCount && (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold bg-slate-200 text-slate-700 border border-slate-300 tabular-nums">
                              <bdi dir={isFr ? 'ltr' : 'rtl'}>
                                ({t('documents.auditDrawer.actions.document_view_count', { count })})
                              </bdi>
                            </span>
                          )}
                        </div>

                        <span className="text-xs text-slate-600 font-medium tabular-nums flex items-center gap-1">
                          <Clock className="h-3 w-3 shrink-0 opacity-75" />
                          <bdi dir={dateDir}>{formatDateTime(latestCreatedAt, dateLang)}</bdi>
                        </span>
                      </div>

                      <p className="text-xs sm:text-sm text-slate-600 mt-1.5">
                        {t('documents.auditDrawer.performedBy')}{' '}
                        <span className="font-semibold text-slate-900">
                          {item.userDetails?.username || t('documents.auditDrawer.systemUser')}
                        </span>
                      </p>

                      {renderDetailLine(item)}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : filterMode === 'admin' && auditTimeline.length > 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-slate-100 p-6 text-center space-y-3 my-4">
              <div className="w-11 h-11 rounded-lg bg-white border border-slate-300 flex items-center justify-center mx-auto text-slate-600">
                <Eye className="h-5 w-5" />
              </div>
              <div className="space-y-1">
                <p className="text-sm font-bold text-slate-900">
                  {t('documents.auditDrawer.onlyViewsTitle')}
                </p>
                <p className="text-xs text-slate-600 leading-relaxed">
                  {t('documents.auditDrawer.onlyViewsDesc', { count: auditTimeline.length })}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setFilterMode('all')}
                className="inline-flex items-center justify-center h-9 px-3.5 rounded-lg text-xs font-semibold bg-primary hover:bg-primary-dark text-white transition-colors"
              >
                {t('documents.auditDrawer.showAllButton')}
              </button>
            </div>
          ) : lifecycleSteps.length > 0 ? (
            <div className="space-y-3 pb-4">
              <p className="text-xs font-semibold text-slate-600">
                {t('documents.auditDrawer.lifecycleFallbackHeading')}
              </p>
              <div className="relative border-s border-slate-200 ps-5 ms-2.5 space-y-2.5">
                {lifecycleSteps.map((step) => (
                  <div key={step.id} className="relative">
                    <span
                      className={cn(
                        'absolute -start-[25px] top-3.5 w-2.5 h-2.5 rounded-full ring-4 ring-white',
                        step.variant === 'success'
                          ? 'bg-emerald-600'
                          : step.variant === 'warning'
                            ? 'bg-amber-500'
                            : 'bg-primary'
                      )}
                    />
                    <div
                      className={cn(
                        'rounded-lg border py-2.5 px-3 space-y-1',
                        step.variant === 'success'
                          ? 'bg-emerald-50 border-emerald-300'
                          : step.variant === 'warning'
                            ? 'bg-amber-50 border-amber-300'
                            : 'bg-slate-100 border-slate-300'
                      )}
                    >
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <span className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-bold text-slate-900">
                          <CheckCircle2 className="h-3.5 w-3.5 text-primary shrink-0" />
                          <span>{step.title}</span>
                        </span>
                        {step.timestamp && (
                          <span className="text-xs text-slate-600 tabular-nums">
                            <bdi dir={dateDir}>{formatDateTime(step.timestamp, dateLang)}</bdi>
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-600 leading-relaxed">
                        {step.description}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-slate-300 bg-slate-100 p-8 text-center space-y-2 my-4">
              <History className="h-8 w-8 mx-auto text-slate-500" />
              <p className="text-sm font-bold text-slate-900">
                {t('documents.auditDrawer.emptyTitle')}
              </p>
              <p className="text-xs text-slate-600">
                {t('documents.auditDrawer.emptyDesc')}
              </p>
            </div>
          )}
        </ScrollArea>
      </SheetContent>
    </Sheet>
  );
};

export default DocumentAuditDrawer;
