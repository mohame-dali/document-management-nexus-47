import React, { useState } from 'react';
import { formatShortDate, formatTime } from '@/utils/formatDate';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  Activity,
  Briefcase,
  Calendar,
  Camera,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Code2,
  Database,
  Download,
  Edit,
  Eye,
  FileText,
  Folder,
  FolderMinus,
  Link2,
  Lock,
  LogIn,
  LogOut,
  Mail,
  Plus,
  RefreshCw,
  RotateCcw,
  Shield,
  Sliders,
  Trash2,
  Unlock,
  Unlink,
  User,
  Users,
  X,
  type LucideIcon,
} from 'lucide-react';
import type { AuditLog } from '@/services/auditService';
import { useDirection } from '@/i18n/useDirection';
import {
  formatAuditSummary,
  getAuditActionMeta,
  getAuditEntityMeta,
  getToneBadgeClasses,
  localizeUserRole,
  type AuditIconKey,
} from '@/utils/auditFormatter';

interface AuditTableProps {
  auditLogs: AuditLog[];
  isLoading: boolean;
}

const ACTION_ICON_COMPONENTS: Record<AuditIconKey, LucideIcon> = {
  plus: Plus,
  edit: Edit,
  trash: Trash2,
  eye: Eye,
  download: Download,
  folder: Folder,
  'folder-minus': FolderMinus,
  user: User,
  login: LogIn,
  logout: LogOut,
  lock: Lock,
  unlock: Unlock,
  shield: Shield,
  calendar: Calendar,
  check: Check,
  x: X,
  refresh: RefreshCw,
  restore: RotateCcw,
  link: Link2,
  unlink: Unlink,
  camera: Camera,
  sliders: Sliders,
  database: Database,
};

const ENTITY_ICON_COMPONENTS = {
  document: FileText,
  folder: Folder,
  user: User,
  trash: Trash2,
  message: Mail,
  personnel: Users,
  calendar: Calendar,
  settings: Sliders,
  stage: Briefcase,
  shield: Shield,
} as const;

const AuditTable: React.FC<AuditTableProps> = ({ auditLogs, isLoading }) => {
  const { lang, dir } = useDirection();
  const isAr = lang === 'ar';
  const [expandedRows, setExpandedRows] = useState<Record<string, boolean>>({});

  const toggleRowDetails = (id: string) => {
    setExpandedRows((prev) => ({
      ...prev,
      [id]: !prev[id],
    }));
  };

  if (isLoading) {
    return (
      <div className="rounded-lg border border-slate-300 bg-white shadow-sm" dir={dir}>
        <div className="p-12 text-center">
          <div className="relative mx-auto mb-5 h-10 w-10">
            <div className="absolute inset-0 rounded-full border-4 border-slate-200" />
            <div className="absolute inset-0 animate-spin rounded-full border-4 border-transparent border-t-[#2c5282]" />
          </div>
          <div className="space-y-1.5">
            <h3 className="text-base font-semibold text-slate-800">
              {isAr ? 'جاري التحميل...' : 'Chargement en cours...'}
            </h3>
            <p className="text-sm text-slate-600">
              {isAr ? 'يتم تحميل سجل التدقيق، يرجى الانتظار' : 'Chargement du journal d’audit, veuillez patienter'}
            </p>
          </div>
        </div>
      </div>
    );
  }

  if (!auditLogs?.length) {
    return (
      <div className="rounded-lg border border-slate-300 bg-white shadow-sm" dir={dir}>
        <div className="p-12 text-center">
          <div className="mx-auto mb-5 rounded-full bg-slate-100 p-4 w-fit">
            <Shield className="h-8 w-8 text-slate-500" />
          </div>
          <div className="space-y-1.5">
            <h3 className="text-base font-semibold text-slate-800">
              {isAr ? 'لا توجد سجلات' : 'Aucun enregistrement'}
            </h3>
            <p className="text-sm text-slate-600">
              {isAr
                ? 'لم يتم العثور على سجلات تدقيق للمعايير المحددة'
                : 'Aucune entrée d’audit trouvée pour les critères sélectionnés'}
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className="min-w-0 rounded-xl border border-slate-300 bg-white shadow-xs overflow-hidden print:border-slate-300 print:shadow-none"
      dir={dir}
    >
      <div className="w-full max-h-[640px] overflow-auto custom-scrollbar print:max-h-none print:overflow-visible">
        <Table>
          <TableHeader className="sticky top-0 z-10 bg-slate-100 border-b border-slate-200 print:static print:bg-slate-100">
            <TableRow className="hover:bg-transparent">
              <TableHead className="text-start font-bold text-slate-800 py-2 px-2.5 xl:py-3.5 xl:px-4 text-xs xl:text-sm whitespace-nowrap">
                <div className="flex items-center gap-1.5">
                  <Clock className="h-3.5 w-3.5 text-slate-500" />
                  {isAr ? 'الوقت والتاريخ' : 'Date et heure'}
                </div>
              </TableHead>
              <TableHead className="text-start font-bold text-slate-800 py-2 px-2.5 xl:py-3.5 xl:px-4 text-xs xl:text-sm whitespace-nowrap">
                <div className="flex items-center gap-1.5">
                  <Activity className="h-3.5 w-3.5 text-slate-500" />
                  {isAr ? 'العملية' : 'Action'}
                </div>
              </TableHead>
              <TableHead className="text-start font-bold text-slate-800 py-2 px-2.5 xl:py-3.5 xl:px-4 text-xs xl:text-sm whitespace-nowrap">
                <div className="flex items-center gap-1.5">
                  <FileText className="h-3.5 w-3.5 text-slate-500" />
                  {isAr ? 'نوع الكيان' : 'Entité'}
                </div>
              </TableHead>
              <TableHead className="text-start font-bold text-slate-800 py-2 px-2.5 xl:py-3.5 xl:px-4 text-xs xl:text-sm whitespace-nowrap">
                <div className="flex items-center gap-1.5">
                  <User className="h-3.5 w-3.5 text-slate-500" />
                  {isAr ? 'المستخدم' : 'Utilisateur'}
                </div>
              </TableHead>
              <TableHead className="text-start font-bold text-slate-800 py-2 px-2.5 xl:py-3.5 xl:px-4 text-xs xl:text-sm min-w-[200px] max-w-[320px]">
                <div className="flex items-center gap-1.5">
                  <Shield className="h-3.5 w-3.5 text-slate-500" />
                  {isAr ? 'التفاصيل' : 'Détails'}
                </div>
              </TableHead>
              <TableHead className="text-start font-bold text-slate-800 py-2 px-2.5 xl:py-3.5 xl:px-4 text-xs xl:text-sm whitespace-nowrap">
                {isAr ? 'عنوان IP' : 'Adresse IP'}
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {auditLogs.map((log, index) => {
              const actionMeta = getAuditActionMeta(log.action);
              const entityMeta = getAuditEntityMeta(log.entityType);
              const ActionIcon = ACTION_ICON_COMPONENTS[actionMeta.icon] || Shield;
              const EntityIcon = ENTITY_ICON_COMPONENTS[entityMeta.icon] || Shield;

              const hasDetails =
                Boolean(log.details && Object.keys(log.details).length > 0) ||
                Boolean(log.entityId && log.entityId !== 'none' && log.entityId !== 'bulk');
              const isExpanded = Boolean(expandedRows[log._id]);
              const summaryText = formatAuditSummary(log, isAr ? 'ar' : 'fr');

              const rawPayload = {
                entityId: log.entityId,
                action: log.action,
                entityType: log.entityType,
                details: log.details || {},
              };

              return (
                <TableRow
                  key={log._id}
                  className={`transition-colors hover:bg-slate-100 ${
                    index % 2 === 0
                      ? 'bg-white'
                      : 'bg-slate-100'
                  } border-b border-slate-100`}
                >
                  <TableCell className="text-start py-2 px-2.5 xl:py-3.5 xl:px-4 align-top whitespace-nowrap">
                    <div className="space-y-0.5 tabular-nums">
                      <div className="font-semibold text-xs text-slate-900">
                        <bdi dir="ltr">{formatShortDate(log.createdAt)}</bdi>
                      </div>
                      <div className="text-xs text-slate-500">
                        <bdi dir="ltr">{formatTime(log.createdAt, true)}</bdi>
                      </div>
                    </div>
                  </TableCell>

                  <TableCell className="text-start py-2 px-2.5 xl:py-3.5 xl:px-4 align-top whitespace-nowrap">
                    <Badge
                      variant="outline"
                      className={`${getToneBadgeClasses(actionMeta.tone)} inline-flex items-center gap-1.5 font-medium px-2 py-0.5 xl:px-2.5 xl:py-1 text-xs`}
                    >
                      <ActionIcon className="h-3.5 w-3.5 shrink-0" />
                      <span>{isAr ? actionMeta.labelAr : actionMeta.labelFr}</span>
                    </Badge>
                  </TableCell>

                  <TableCell className="text-start py-2 px-2.5 xl:py-3.5 xl:px-4 align-top whitespace-nowrap">
                    <div className="flex flex-col items-start gap-1">
                      <Badge
                        variant="outline"
                        className={`${getToneBadgeClasses(entityMeta.tone)} inline-flex items-center gap-1.5 font-medium px-2 py-0.5 xl:px-2.5 xl:py-1 text-xs`}
                      >
                        <EntityIcon className="h-3.5 w-3.5 shrink-0" />
                        <span>{isAr ? entityMeta.labelAr : entityMeta.labelFr}</span>
                      </Badge>
                    </div>
                  </TableCell>

                  <TableCell className="text-start py-2 px-2.5 xl:py-3.5 xl:px-4 align-top whitespace-nowrap">
                    <div className="space-y-0.5">
                      <div className="text-xs xl:text-sm font-semibold text-slate-900">
                        {log.userDetails?.username || (isAr ? 'مستخدم غير معروف' : 'Utilisateur inconnu')}
                      </div>
                      <div className="text-xs text-slate-500">
                        {localizeUserRole(log.userDetails?.role, isAr ? 'ar' : 'fr')}
                      </div>
                    </div>
                  </TableCell>

                  <TableCell className="text-start py-2 px-2.5 xl:py-3.5 xl:px-4 align-top min-w-[200px] max-w-[320px]">
                    <div className="space-y-2 max-w-md">
                      <p className="text-xs xl:text-sm text-slate-800 leading-snug font-medium">
                        {summaryText}
                      </p>

                      {hasDetails && (
                        <div className="print:hidden">
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => toggleRowDetails(log._id)}
                            aria-expanded={isExpanded}
                            className="h-6 px-2 text-[11px] font-medium text-slate-600 hover:text-primary hover:bg-slate-100 inline-flex items-center gap-1.5"
                          >
                            <Code2 className="h-3 w-3" />
                            <span>
                              {isExpanded
                                ? isAr
                                  ? 'إخفاء التفاصيل التقنية'
                                  : 'Masquer JSON'
                                : isAr
                                ? 'عرض التفاصيل التقنية'
                                : 'JSON'}
                            </span>
                            {isExpanded ? (
                              <ChevronUp className="h-3 w-3" />
                            ) : (
                              <ChevronDown className="h-3 w-3" />
                            )}
                          </Button>

                          {isExpanded && (
                            <pre
                              dir="ltr"
                              className="mt-1.5 rounded-md border border-slate-200 bg-slate-950 text-slate-100 p-2.5 text-[11px] font-mono whitespace-pre-wrap break-words leading-relaxed overflow-x-auto"
                            >
                              {JSON.stringify(rawPayload, null, 2)}
                            </pre>
                          )}
                        </div>
                      )}
                    </div>
                  </TableCell>

                  <TableCell className="text-start py-2 px-2.5 xl:py-3.5 xl:px-4 align-top whitespace-nowrap">
                    <span
                      dir="ltr"
                      className="inline-block rounded bg-slate-100 px-2 py-1 text-xs font-mono text-slate-700 border border-slate-300 tabular-nums"
                    >
                      {log.ipAddress || (isAr ? 'غير متوفر' : 'N/A')}
                    </span>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
    </div>
  );
};

export default AuditTable;
