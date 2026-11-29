import React, { useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Printer, X } from 'lucide-react';
import {
  formatDateTime,
  formatDateWithWeekday,
  formatShortDate,
} from '@/utils/formatDate';
import {
  HrUiLanguage,
  localizeDepartmentName,
  localizeLeaveReason,
  localizeRoleOrPoste,
} from '@/utils/hrLocalization';
import { AttendanceEntryDetails } from '@/services/attendanceService';
import { LeaveReason } from '@/services/leaveReasonService';
import { OrganizationSettings } from '@/services/organizationSettingsService';
import './DailyAttendancePrintModal.css';

export type DailyPrintPillMode = 'present' | 'late' | 'absent' | 'leave_mission';

export interface DailyPrintableAttendanceRow {
  personnel: {
    _id: string;
    nom: string;
    prenom: string;
    cin?: string;
    poste?: string;
    posteActuel?: string;
    numeroUnite?: string;
    numeroArmee?: string;
    activeDepartment?: {
      _id: string;
      name: string;
      code?: string;
    };
  };
  statut: 'present' | 'absent';
  motif: string;
  heureArrivee: string;
  detailsMotif: AttendanceEntryDetails;
}

export interface DailyAttendanceSummaryCounts {
  total: number;
  presents: number;
  lates: number;
  absents: number;
  leaveMissions: number;
}

interface DailyAttendancePrintModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  selectedDate: string;
  departmentLabel: string;
  organization: OrganizationSettings | null;
  rows: DailyPrintableAttendanceRow[];
  summary: DailyAttendanceSummaryCounts;
  leaveReasons: LeaveReason[];
  language: HrUiLanguage;
  getRowPillMode: (row: DailyPrintableAttendanceRow) => DailyPrintPillMode;
}

const DAILY_PAGE_STYLE_ID = 'daily-attendance-page-rule';

export const DailyAttendancePrintModal: React.FC<DailyAttendancePrintModalProps> = ({
  open,
  onOpenChange,
  selectedDate,
  departmentLabel,
  organization,
  rows,
  summary,
  leaveReasons,
  language,
  getRowPillMode,
}) => {
  const isAr = language === 'ar';
  const dir = isAr ? 'rtl' : 'ltr';

  useEffect(() => {
    let styleEl = document.getElementById(DAILY_PAGE_STYLE_ID) as HTMLStyleElement | null;
    if (open) {
      document.body.classList.add('daily-attendance-print-active');
      if (!styleEl) {
        styleEl = document.createElement('style');
        styleEl.id = DAILY_PAGE_STYLE_ID;
        styleEl.textContent = '@page { size: A4 portrait; margin: 10mm; }';
        document.head.appendChild(styleEl);
      }
    } else {
      document.body.classList.remove('daily-attendance-print-active');
      styleEl?.remove();
    }
    return () => {
      document.body.classList.remove('daily-attendance-print-active');
      document.getElementById(DAILY_PAGE_STYLE_ID)?.remove();
    };
  }, [open]);

  const logoUrl = useMemo(() => {
    if (!organization?.logoAdministration) return null;
    const raw = organization.logoAdministration;
    if (raw.startsWith('http') || raw.startsWith('data:')) return raw;
    const apiUrl = import.meta.env.VITE_API_URL || '';
    const baseOrigin = apiUrl.replace(/\/api\/?$/, '');
    const cleanPath = raw.startsWith('/') ? raw : `/${raw}`;
    return `${baseOrigin}${cleanPath}`;
  }, [organization?.logoAdministration]);

  const orgDisplayName =
    organization?.nomAdministration?.trim() ||
    (isAr ? 'الإدارة العامة للمؤسسة' : 'Administration Générale');

  const printedAtLabel = useMemo(
    () => (open ? formatDateTime(new Date(), language) : ''),
    [language, open]
  );
  const fullFormattedDate = useMemo(
    () => formatDateWithWeekday(selectedDate, language),
    [selectedDate, language]
  );
  const shortNumericDate = useMemo(() => formatShortDate(selectedDate), [selectedDate]);

  const resolveRowStatusLabel = (
    row: DailyPrintableAttendanceRow
  ): { label: string; toneClass: string } => {
    const mode = getRowPillMode(row);
    if (mode === 'present') {
      return {
        label: isAr ? 'حاضر' : 'Présent',
        toneClass: 'text-emerald-900 bg-emerald-50/70',
      };
    }
    if (mode === 'late') {
      const timeSuffix = row.heureArrivee?.trim() ? ` (${row.heureArrivee.trim()})` : '';
      return {
        label: `${isAr ? 'متأخر' : 'En retard'}${timeSuffix}`,
        toneClass: 'text-amber-900 bg-amber-50/80',
      };
    }

    const matchedReason = leaveReasons.find(
      (lr) => lr.code.toLowerCase() === (row.motif || '').toLowerCase()
    );
    const localizedMotif = localizeLeaveReason(
      row.motif || (mode === 'absent' ? 'absence_injustifiee' : 'conge_annuel'),
      matchedReason ? { labelAr: matchedReason.labelAr, labelFr: matchedReason.labelFr } : undefined,
      language
    );

    if (mode === 'absent') {
      return {
        label: localizedMotif || (isAr ? 'غائب' : 'Absent'),
        toneClass: 'text-red-900 bg-red-50/70',
      };
    }

    return {
      label: localizedMotif || (isAr ? 'إجازة / مهمة' : 'Congé / Mission'),
      toneClass: 'text-indigo-900 bg-indigo-50/70',
    };
  };

  const resolveRowObservation = (row: DailyPrintableAttendanceRow): string => {
    const parts: string[] = [];
    const d = row.detailsMotif || {};
    if (d.serviceNom?.trim()) parts.push(d.serviceNom.trim());
    if (d.missionLieu?.trim()) parts.push(d.missionLieu.trim());
    if (d.missionObjet?.trim()) parts.push(d.missionObjet.trim());
    if (d.formationIntitule?.trim()) parts.push(d.formationIntitule.trim());
    if (d.commentaire?.trim()) parts.push(d.commentaire.trim());
    return parts.join(' — ');
  };

  const handlePrint = () => {
    window.print();
  };

  const renderSheetContent = () => (
    <>
      {/* Official Header */}
      <div className="daily-attendance-print-header border-b-2 border-[#0f172a] pb-3.5">
        <div className="grid grid-cols-3 items-start gap-4">
          <div className="text-start space-y-1 text-xs leading-relaxed">
            <p className="font-bold text-sm text-[#0f172a]">{orgDisplayName}</p>
            <p className="font-semibold text-slate-800">
              {isAr ? 'القسم / المصلحة :' : 'Département :'}{' '}
              <span className="underline decoration-dotted underline-offset-4">
                {departmentLabel}
              </span>
            </p>
          </div>

          <div className="text-center space-y-1">
            {logoUrl && (
              <img
                src={logoUrl}
                alt={orgDisplayName}
                className="h-10 mx-auto object-contain mb-1"
              />
            )}
            <h2 className="text-base sm:text-lg font-extrabold text-[#0f172a] leading-snug">
              {isAr
                ? 'ورقة الحضور اليومية للموظفين'
                : 'Fiche de Présence Journalière du Personnel'}
            </h2>
          </div>

          <div className="text-end text-xs">
            <div className="inline-block text-start border border-slate-700 rounded-sm px-3 py-1.5 bg-slate-50/70 space-y-0.5">
              <p>
                <span className="font-semibold">{isAr ? 'التاريخ :' : 'Date :'}</span>{' '}
                <bdi dir="ltr" className="font-mono font-bold tabular-nums">
                  {shortNumericDate}
                </bdi>
              </p>
              <p className="text-[11px] font-medium text-slate-700">
                <bdi dir={dir}>{fullFormattedDate}</bdi>
              </p>
              <p>
                <span className="font-semibold">{isAr ? 'العدد :' : 'Effectif :'}</span>{' '}
                <span className="font-mono font-bold tabular-nums">{summary.total}</span>
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Official Summary Strip */}
      <section
        aria-label={isAr ? 'ملخص الحضور اليومي' : 'Résumé journalier'}
        className="daily-attendance-print-summary grid grid-cols-5 border border-slate-700 divide-x rtl:divide-x-reverse divide-slate-400 bg-slate-50/80 text-center"
      >
        <div className="py-1.5 px-2">
          <div className="text-[11px] font-semibold text-slate-700">
            {isAr ? 'المجموع' : 'Effectif'}
          </div>
          <div className="text-base font-extrabold font-mono tabular-nums text-slate-900">
            {summary.total}
          </div>
        </div>
        <div className="py-1.5 px-2">
          <div className="text-[11px] font-semibold text-emerald-800">
            {isAr ? 'حاضر' : 'Présent'}
          </div>
          <div className="text-base font-extrabold font-mono tabular-nums text-emerald-900">
            {summary.presents}
          </div>
        </div>
        <div className="py-1.5 px-2">
          <div className="text-[11px] font-semibold text-amber-800">
            {isAr ? 'متأخر' : 'En retard'}
          </div>
          <div className="text-base font-extrabold font-mono tabular-nums text-amber-900">
            {summary.lates}
          </div>
        </div>
        <div className="py-1.5 px-2">
          <div className="text-[11px] font-semibold text-red-800">
            {isAr ? 'غائب' : 'Absent'}
          </div>
          <div className="text-base font-extrabold font-mono tabular-nums text-red-900">
            {summary.absents}
          </div>
        </div>
        <div className="py-1.5 px-2">
          <div className="text-[11px] font-semibold text-indigo-800">
            {isAr ? 'إجازة / مهمة' : 'Congé / Mission'}
          </div>
          <div className="text-base font-extrabold font-mono tabular-nums text-indigo-900">
            {summary.leaveMissions}
          </div>
        </div>
      </section>

      {/* Official Attendance Table */}
      <table className="daily-attendance-print-table text-xs">
        <thead>
          <tr className="bg-slate-100 text-[#0f172a] font-bold">
            <th className="w-[34px] py-2 px-1.5 text-center">#</th>
            <th className="py-2 px-2 text-start">
              {isAr ? 'الاسم واللقب' : 'Nom & Prénom'}
            </th>
            <th className="w-[92px] py-2 px-2 text-center">
              {isAr ? 'المعرّف' : 'Matricule'}
            </th>
            <th className="w-[110px] py-2 px-2 text-start">
              {isAr ? 'القسم' : 'Département'}
            </th>
            <th className="w-[105px] py-2 px-2 text-start">
              {isAr ? 'الوظيفة' : 'Poste'}
            </th>
            <th className="w-[130px] py-2 px-2 text-center">
              {isAr ? 'وضعية اليوم' : 'Statut du jour'}
            </th>
            <th className="w-[125px] py-2 px-2 text-start">
              {isAr ? 'ملاحظات' : 'Observations'}
            </th>
            <th className="w-[82px] py-2 px-2 text-center">
              {isAr ? 'الإمضاء' : 'Signature'}
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr>
              <td colSpan={8} className="py-10 text-center text-slate-600">
                {isAr
                  ? 'لا يوجد موظفون مسجلون في هذا القسم لهذا التاريخ'
                  : 'Aucun employé enregistré pour ce département et cette date'}
              </td>
            </tr>
          ) : (
            rows.map((row, idx) => {
              const p = row.personnel;
              const matricule = p.numeroUnite || p.numeroArmee || p.cin || '—';
              const deptName = p.activeDepartment?.name
                ? localizeDepartmentName(p.activeDepartment.name, language)
                : '—';
              const rawPoste = p.posteActuel || p.poste || '';
              const posteLabel = rawPoste ? localizeRoleOrPoste(rawPoste, language) : '—';
              const statusInfo = resolveRowStatusLabel(row);
              const observation = resolveRowObservation(row);

              return (
                <tr key={p._id} className="min-h-[30px]">
                  <td className="py-1.5 px-1.5 text-center font-mono tabular-nums font-semibold">
                    {idx + 1}
                  </td>
                  <td className="py-1.5 px-2 text-start font-bold text-[#0f172a]">
                    {p.nom} {p.prenom}
                  </td>
                  <td className="py-1.5 px-2 text-center font-mono tabular-nums text-[11px] text-slate-800">
                    <bdi dir="ltr">{matricule}</bdi>
                  </td>
                  <td className="py-1.5 px-2 text-start text-[11px] text-slate-800">
                    {deptName}
                  </td>
                  <td className="py-1.5 px-2 text-start text-[11px] text-slate-800">
                    {posteLabel}
                  </td>
                  <td
                    className={`py-1.5 px-2 text-center font-semibold text-[11px] tabular-nums ${statusInfo.toneClass}`}
                  >
                    {statusInfo.label}
                  </td>
                  <td className="py-1.5 px-2 text-start text-[11px] text-slate-700">
                    {observation || '—'}
                  </td>
                  <td className="py-2 px-2 h-7" />
                </tr>
              );
            })
          )}
        </tbody>
      </table>

      {/* Official Footer & Signatures */}
      <footer className="daily-attendance-print-footer pt-3 mt-3 border-t border-slate-300 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
          <span>
            {isAr ? 'تاريخ وساعة الطباعة :' : 'Imprimé le :'}{' '}
            <bdi dir={dir} className="font-medium tabular-nums text-slate-800">
              {printedAtLabel}
            </bdi>
          </span>
          <span className="tabular-nums">
            {departmentLabel} · {shortNumericDate}
          </span>
        </div>

        <div className="daily-attendance-print-signatures grid grid-cols-2 gap-8 pt-1 pb-6 text-xs text-center font-bold text-[#0f172a]">
          <div className="daily-attendance-print-signature-box border border-slate-300 rounded-sm p-3 min-h-[88px] flex flex-col justify-between">
            <p>{isAr ? 'رئيس مصلحة الموارد البشرية' : 'Chef de Service RH'}</p>
            <p className="text-[11px] font-medium text-slate-600">
              {isAr ? 'الإمضاء والختم' : 'Signature et cachet'}
            </p>
          </div>
          <div className="daily-attendance-print-signature-box border border-slate-300 rounded-sm p-3 min-h-[88px] flex flex-col justify-between">
            <p>{isAr ? 'تأشيرة المدير' : 'Visa de la Direction'}</p>
            <p className="text-[11px] font-medium text-slate-600">
              {isAr ? 'الختم والمصادقة' : 'Cachet et approbation'}
            </p>
          </div>
        </div>
      </footer>
    </>
  );

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent
          data-daily-print-dialog="true"
          dir={dir}
          className="print:hidden w-[96vw] sm:max-w-[920px] p-0 gap-0 overflow-hidden bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800"
        >
          {/* Modal Preview Toolbar (hidden when printing) */}
          <div className="print:hidden no-print flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 pe-14">
            <div className="min-w-0">
              <DialogTitle className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100">
                {isAr
                  ? 'معاينة ورقة الحضور اليومية للطباعة (A4)'
                  : 'Aperçu — Fiche de présence journalière (A4)'}
              </DialogTitle>
              <DialogDescription className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 flex flex-wrap items-center gap-2">
                <bdi dir={dir} className="font-medium">
                  {fullFormattedDate}
                </bdi>
                <span aria-hidden="true">·</span>
                <span>{departmentLabel}</span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">
                  {isAr ? `${rows.length} عون` : `${rows.length} agents`}
                </span>
              </DialogDescription>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => onOpenChange(false)}
                className="h-9 px-3.5 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 rounded-lg text-xs font-medium gap-1.5 whitespace-nowrap"
              >
                <X className="h-3.5 w-3.5" />
                <span>{isAr ? 'إغلاق' : 'Fermer'}</span>
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={handlePrint}
                className="h-9 px-4 bg-[#2c5282] hover:bg-[#1e3a5f] text-white rounded-lg text-xs font-bold gap-1.5 whitespace-nowrap"
              >
                <Printer className="h-3.5 w-3.5" />
                <span>{isAr ? 'طباعة الآن' : 'Imprimer'}</span>
              </Button>
            </div>
          </div>

          {/* Scrollable A4 Portrait Preview Canvas */}
          <div className="daily-attendance-print-viewport bg-slate-100 dark:bg-slate-950 p-4 sm:p-6 overflow-y-auto max-h-[78vh]">
            <div
              dir={dir}
              className="daily-attendance-print-preview bg-white text-[#0f172a] w-full max-w-[210mm] mx-auto min-h-[270mm] border border-slate-300 shadow-sm p-6 sm:p-8 space-y-5"
            >
              {renderSheetContent()}
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Isolated print-only root portal on document.body (completely outside modal backdrop & fixed overlay) */}
      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            id="daily-attendance-print-sheet"
            dir={dir}
            className="hidden print:block daily-attendance-print-sheet bg-white text-[#0f172a] w-full space-y-3"
          >
            {renderSheetContent()}
          </div>,
          document.body
        )}
    </>
  );
};

export default DailyAttendancePrintModal;
