import React, { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import {
  Download,
  FileText,
  FileSpreadsheet,
  Calendar,
  Clock,
} from 'lucide-react';
import { exportAuditLogs, type AuditLogFilters } from '@/services/auditService';
import { toast } from 'sonner';
import { format } from 'date-fns';
import { formatShortDate } from '@/utils/formatDate';
import { useDirection } from '@/i18n/useDirection';

interface AuditExportProps {
  filters: AuditLogFilters;
  totalRecords?: number;
}

const AuditExport: React.FC<AuditExportProps> = ({ filters, totalRecords = 0 }) => {
  const { lang, dir } = useDirection();
  const isAr = lang === 'ar';
  const [isExporting, setIsExporting] = useState(false);
  const [exportFormat, setExportFormat] = useState<'csv' | 'pdf'>('csv');

  const handleExport = async () => {
    try {
      setIsExporting(true);

      const blob = await exportAuditLogs(exportFormat, filters);

      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;

      const timestamp = format(new Date(), 'yyyy-MM-dd_HH-mm-ss');
      link.download = `audit-logs_${timestamp}.${exportFormat}`;

      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(url);

      toast.success(
        isAr
          ? `تم تصدير سجل التدقيق بصيغة ${exportFormat.toUpperCase()} بنجاح`
          : `Journal d’audit exporté en ${exportFormat.toUpperCase()} avec succès`
      );
    } catch (error) {
      console.error('Export error:', error);
      toast.error(
        isAr
          ? 'فشل في تصدير سجل التدقيق. يرجى المحاولة مرة أخرى.'
          : 'Échec de l’exportation du journal d’audit. Veuillez réessayer.'
      );
    } finally {
      setIsExporting(false);
    }
  };

  const getActiveFiltersCount = () => {
    let count = 0;
    if (filters.startDate) count++;
    if (filters.endDate) count++;
    if (filters.action) count++;
    if (filters.entityType) count++;
    if (filters.userId) count++;
    return count;
  };

  const activeFiltersCount = getActiveFiltersCount();

  return (
    <Card className="bg-white dark:bg-slate-900 border border-[#e2e8f0] dark:border-slate-800 shadow-sm print:hidden" dir={dir}>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base text-[#2c5282] dark:text-blue-400">
          <Download className="h-4 w-4" />
          {isAr ? 'تصدير سجل التدقيق' : 'Exporter le journal'}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="bg-[#f8fafc] dark:bg-slate-800/60 rounded-lg p-3.5 border border-[#e2e8f0] dark:border-slate-800">
          <div className="flex items-center justify-between mb-2.5">
            <h4 className="text-xs font-semibold text-slate-800 dark:text-slate-200">
              {isAr ? 'ملخص التصدير' : 'Résumé de l’export'}
            </h4>
            <Badge variant="outline" className="bg-[#ebf4ff] dark:bg-blue-950/60 text-[#2c5282] dark:text-blue-300 border-blue-200 dark:border-blue-800 tabular-nums">
              {totalRecords} {isAr ? 'سجل' : 'entrée(s)'}
            </Badge>
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="flex items-center gap-1.5">
              <Calendar className="h-3.5 w-3.5 text-slate-500 shrink-0" />
              <span className="text-slate-600 dark:text-slate-300 tabular-nums truncate">
                {isAr ? 'من:' : 'Du:'}{' '}
                {filters.startDate ? (
                  <bdi dir="ltr">{formatShortDate(filters.startDate)}</bdi>
                ) : (
                  isAr ? 'البداية' : 'Début'
                )}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <Calendar className="h-3.5 w-3.5 text-slate-500 shrink-0" />
              <span className="text-slate-600 dark:text-slate-300 tabular-nums truncate">
                {isAr ? 'إلى:' : 'Au:'}{' '}
                {filters.endDate ? (
                  <bdi dir="ltr">{formatShortDate(filters.endDate)}</bdi>
                ) : (
                  isAr ? 'النهاية' : 'Fin'
                )}
              </span>
            </div>
          </div>

          {activeFiltersCount > 0 && (
            <div className="mt-2.5 pt-2.5 border-t border-slate-200/80 dark:border-slate-700 flex items-center justify-between text-xs">
              <span className="text-slate-600 dark:text-slate-400">
                {isAr ? 'المرشحات النشطة:' : 'Filtres actifs :'}
              </span>
              <Badge variant="secondary" className="tabular-nums">
                {activeFiltersCount} {isAr ? 'مرشح' : 'actif(s)'}
              </Badge>
            </div>
          )}
        </div>

        <div className="space-y-1.5">
          <label className="text-xs font-semibold block text-slate-700 dark:text-slate-300">
            {isAr ? 'تنسيق التصدير' : 'Format d’export'}
          </label>
          <Select value={exportFormat} onValueChange={(value: 'csv' | 'pdf') => setExportFormat(value)}>
            <SelectTrigger className="h-9">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="csv">
                <div className="flex items-center gap-2">
                  <FileSpreadsheet className="h-4 w-4 text-emerald-600" />
                  <span>{isAr ? 'CSV - جدول بيانات' : 'CSV - Tableur Excel'}</span>
                </div>
              </SelectItem>
              <SelectItem value="pdf">
                <div className="flex items-center gap-2">
                  <FileText className="h-4 w-4 text-rose-600" />
                  <span>{isAr ? 'PDF - تقرير رسمي' : 'PDF - Rapport officiel'}</span>
                </div>
              </SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="bg-slate-50/70 dark:bg-slate-800/40 rounded-lg p-3 border border-slate-200/70 dark:border-slate-800">
          <div className="flex items-start gap-2">
            <Clock className="h-4 w-4 text-blue-500 mt-0.5 shrink-0" />
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              {exportFormat === 'csv'
                ? isAr
                  ? 'سيتم تصدير البيانات كملف CSV متوافق مع Excel لتحليل البيانات وتصفيتها.'
                  : 'Exporte les données au format CSV compatible Excel pour analyse et filtrage.'
                : isAr
                ? 'سيتم إنشاء تقرير PDF مفصل مناسب للأرشفة والمراجعة الرسمية.'
                : 'Génère un rapport PDF structuré adapté à l’archivage officiel.'}
            </p>
          </div>
        </div>

        <Button
          onClick={handleExport}
          disabled={isExporting || totalRecords === 0}
          className="w-full flex items-center gap-2 bg-[#2c5282] hover:bg-[#234269] text-white"
        >
          {isExporting ? (
            <>
              <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white" />
              {isAr ? 'جاري التصدير...' : 'Exportation...'}
            </>
          ) : (
            <>
              <Download className="h-4 w-4" />
              {isAr
                ? `تصدير بصيغة ${exportFormat.toUpperCase()}`
                : `Exporter en ${exportFormat.toUpperCase()}`}
            </>
          )}
        </Button>

        {totalRecords === 0 && (
          <p className="text-xs text-slate-500 dark:text-slate-400 text-center">
            {isAr
              ? 'لا توجد سجلات للتصدير وفق المعايير الحالية.'
              : 'Aucun enregistrement à exporter selon les filtres actuels.'}
          </p>
        )}
      </CardContent>
    </Card>
  );
};

export default AuditExport;
