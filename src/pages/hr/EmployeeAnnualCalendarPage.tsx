import React, { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  clearPersonnelLeaveRange,
  getOrganizationSettings,
  getPersonnelAnnualCalendar,
  planPersonnelLeaveRange,
  PlanLeaveRangePayload,
} from '@/services/hr/personnelApi';
import { useDirection } from '@/i18n/useDirection';
import { getErrorMessage } from '@/utils/errorMessages';
import { localizeDepartmentName, localizeRoleOrPoste } from '@/utils/hrLocalization';
import PersonnelAvatar from '@/components/hr/PersonnelAvatar';
import { EmployeeYearCalendarGrid } from '@/components/hr/EmployeeYearCalendarGrid';
import { EmployeeLeavePlanModal } from '@/components/hr/EmployeeLeavePlanModal';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { toast } from 'sonner';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Briefcase,
  Building2,
  CalendarDays,
  CalendarPlus,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Printer,
  RefreshCw,
  UserCheck,
  X,
} from 'lucide-react';

export const EmployeeAnnualCalendarPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { dir, isRTL } = useDirection();
  const lang = isRTL ? 'ar' : 'fr';

  const currentYear = new Date().getFullYear();
  const [selectedYear, setSelectedYear] = useState<number>(currentYear);

  // Direct calendar range selection state
  const [anchorDate, setAnchorDate] = useState<string | null>(null);
  const [hoverDate, setHoverDate] = useState<string | null>(null);

  // Planning modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [modalStartDate, setModalStartDate] = useState<string>(
    `${currentYear}-01-01`
  );
  const [modalEndDate, setModalEndDate] = useState<string>(
    `${currentYear}-01-01`
  );

  const {
    data: calendarData,
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery({
    queryKey: ['personnel-annual-calendar', id, selectedYear],
    queryFn: () => getPersonnelAnnualCalendar(id!, selectedYear),
    enabled: Boolean(id),
  });

  const { data: orgSettings } = useQuery({
    queryKey: ['organization-settings'],
    queryFn: getOrganizationSettings,
    staleTime: 5 * 60 * 1000,
  });

  const recordsByDate = useMemo(() => {
    const map = new Map<string, (typeof calendarData)['records'][number]>();
    (calendarData?.records || []).forEach((r) => {
      if (!r?.date) return;
      const iso = String(r.date).split('T')[0];
      if (iso) map.set(iso, r);
    });
    return map;
  }, [calendarData?.records]);

  const invalidateAttendanceQueries = () => {
    void queryClient.invalidateQueries({ queryKey: ['personnel-annual-calendar', id] });
    void queryClient.invalidateQueries({ queryKey: ['daily-attendance'] });
    void queryClient.invalidateQueries({ queryKey: ['all-personnel-situation'] });
    void queryClient.invalidateQueries({ queryKey: ['my-attendance'] });
    void queryClient.invalidateQueries({ queryKey: ['monthly-attendance-sheet'] });
  };

  const planMutation = useMutation({
    mutationFn: (payload: PlanLeaveRangePayload) => planPersonnelLeaveRange(id!, payload),
    onSuccess: (res) => {
      invalidateAttendanceQueries();
      setModalOpen(false);
      setAnchorDate(null);
      setHoverDate(null);
      toast.success(
        isRTL
          ? `تم حفظ التخطيط بنجاح (${res.count} يوم)`
          : `Planification enregistrée avec succès (${res.count} jour(s))`
      );
    },
    onError: (err: unknown) => {
      toast.error(
        getErrorMessage(
          err,
          isRTL ? 'تعذر حفظ التخطيط' : "Erreur lors de l'enregistrement",
          lang
        )
      );
    },
  });

  const clearMutation = useMutation({
    mutationFn: ({ startDate, endDate }: { startDate: string; endDate: string }) =>
      clearPersonnelLeaveRange(id!, startDate, endDate),
    onSuccess: (res) => {
      invalidateAttendanceQueries();
      setModalOpen(false);
      setAnchorDate(null);
      setHoverDate(null);
      toast.success(
        isRTL
          ? `تمت إزالة ${res.deletedCount} تسجيل`
          : `${res.deletedCount} enregistrement(s) supprimé(s)`
      );
    },
    onError: (err: unknown) => {
      toast.error(
        getErrorMessage(
          err,
          isRTL ? 'تعذر إزالة التسجيل' : 'Erreur lors de la suppression',
          lang
        )
      );
    },
  });

  const handleYearChange = (nextYear: number) => {
    setSelectedYear(nextYear);
    setAnchorDate(null);
    setHoverDate(null);
  };

  const openModalForRange = (startIso: string, endIso: string) => {
    const orderedStart = startIso <= endIso ? startIso : endIso;
    const orderedEnd = startIso <= endIso ? endIso : startIso;
    setModalStartDate(orderedStart);
    setModalEndDate(orderedEnd);
    setModalOpen(true);
  };

  const handleDayClick = (iso: string) => {
    if (!anchorDate) {
      setAnchorDate(iso);
      setHoverDate(iso);
      return;
    }
    const start = anchorDate <= iso ? anchorDate : iso;
    const end = anchorDate <= iso ? iso : anchorDate;
    setAnchorDate(null);
    setHoverDate(null);
    openModalForRange(start, end);
  };

  const handleOpenManualPlan = () => {
    if (anchorDate) {
      openModalForRange(anchorDate, anchorDate);
      setAnchorDate(null);
      setHoverDate(null);
      return;
    }
    const today = new Date();
    const fallbackIso =
      today.getFullYear() === selectedYear
        ? `${selectedYear}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(
            today.getDate()
          ).padStart(2, '0')}`
        : `${selectedYear}-01-01`;
    openModalForRange(fallbackIso, fallbackIso);
  };

  const existingRecordForModal = useMemo(() => {
    if (modalStartDate !== modalEndDate) return null;
    return recordsByDate.get(modalStartDate) || null;
  }, [modalStartDate, modalEndDate, recordsByDate]);

  const hasRecordsInModalRange = useMemo(() => {
    for (const key of recordsByDate.keys()) {
      if (key >= modalStartDate && key <= modalEndDate) {
        return true;
      }
    }
    return false;
  }, [recordsByDate, modalStartDate, modalEndDate]);

  const PrevIcon = isRTL ? ChevronRight : ChevronLeft;
  const NextIcon = isRTL ? ChevronLeft : ChevronRight;
  const BackIcon = isRTL ? ArrowRight : ArrowLeft;

  if (isLoading) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-xl p-12 flex flex-col items-center justify-center gap-3 shadow-xs" dir={dir}>
        <RefreshCw className="w-7 h-7 animate-spin text-[#2c5282] dark:text-sky-400" />
        <p className="text-sm text-slate-600 dark:text-slate-300">
          {isRTL ? 'جاري تحميل التقويم السنوي للموظف...' : 'Chargement du calendrier annuel...'}
        </p>
      </div>
    );
  }

  if (isError || !calendarData) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-xl p-8 shadow-xs" dir={dir}>
        <EmptyState
          icon={<AlertCircle className="h-6 w-6 text-red-600" />}
          title={isRTL ? 'تعذر عرض التقويم السنوي' : 'Impossible de charger le calendrier annuel'}
          description={getErrorMessage(
            error,
            isRTL
              ? 'تأكد من الصلاحيات أو أن بطاقة الموظف متوفرة.'
              : 'Vérifiez vos autorisations ou la disponibilité de la fiche.',
            lang
          )}
          action={
            <div className="flex items-center gap-2">
              <Button variant="outline" onClick={() => navigate('/dashboard/hr/personnel')}>
                {isRTL ? 'العودة للقائمة' : 'Retour à la liste'}
              </Button>
              <Button onClick={() => refetch()} className="bg-[#2c5282] hover:bg-[#1e3a5f] text-white">
                {isRTL ? 'إعادة المحاولة' : 'Réessayer'}
              </Button>
            </div>
          }
        />
      </div>
    );
  }

  const { personnel, summary, settings, leaveReasons, records } = calendarData;
  const fullName = `${personnel.nom} ${personnel.prenom}`.trim();
  const departmentLabel = personnel.activeDepartment?.name
    ? localizeDepartmentName(personnel.activeDepartment.name, lang)
    : '—';
  const posteLabel = personnel.posteActuel || personnel.poste
    ? localizeRoleOrPoste(personnel.posteActuel || personnel.poste, lang)
    : '—';
  const totalConsumedAndPlanned = summary.usedDays + summary.plannedDays;

  const legendItems = [
    {
      key: 'present',
      label: isRTL ? 'حاضر' : 'Présent',
      swatch: 'bg-emerald-100 border-emerald-300 dark:bg-emerald-950/75 dark:border-emerald-800',
    },
    {
      key: 'late',
      label: isRTL ? 'متأخر' : 'En retard',
      swatch: 'bg-amber-100 border-amber-300 dark:bg-amber-950/75 dark:border-amber-800',
    },
    {
      key: 'leave_monthly',
      label: isRTL ? 'إجازة شهرية' : 'Congé mensuel',
      swatch: 'bg-violet-100 border-violet-300 dark:bg-violet-950/75 dark:border-violet-800',
    },
    {
      key: 'leave_annual',
      label: isRTL ? 'إجازة سنوية / أخرى' : 'Congé annuel / autre',
      swatch: 'bg-indigo-100 border-indigo-300 dark:bg-indigo-950/75 dark:border-indigo-800',
    },
    {
      key: 'mission',
      label: isRTL ? 'مهمة / تكوين' : 'Mission / Formation',
      swatch: 'bg-cyan-100 border-cyan-300 dark:bg-cyan-950/75 dark:border-cyan-800',
    },
    {
      key: 'absent',
      label: isRTL ? 'غياب' : 'Absence',
      swatch: 'bg-rose-100 border-rose-300 dark:bg-rose-950/75 dark:border-rose-800',
    },
    {
      key: 'holiday',
      label: isRTL ? 'عطلة رسمية' : 'Jour férié',
      swatch: 'bg-teal-50 border-teal-200 dark:bg-teal-950/40 dark:border-teal-800',
    },
    {
      key: 'weekend',
      label: isRTL ? 'عطلة أسبوعية' : 'Week-end',
      swatch: 'bg-slate-100 border-slate-200 dark:bg-slate-800 dark:border-slate-700',
    },
  ];

  return (
    <div className="space-y-4 text-start" dir={dir}>
      {/* Print-Only Institutional Header */}
      <div className="hidden print:block border-b-2 border-slate-800 pb-3 mb-3">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-xs font-semibold text-slate-600">
              {orgSettings?.nomAdministration || (isRTL ? 'إدارة الموارد البشرية' : 'Ressources Humaines')}
            </p>
            <h1 className="text-lg font-bold text-slate-900 mt-0.5 tabular-nums">
              {isRTL
                ? `البطاقة السنوية للحضور والإجازات — ${selectedYear}`
                : `Planning annuel des présences et congés — ${selectedYear}`}
            </h1>
          </div>
          <div className="text-end text-xs text-slate-700 tabular-nums">
            <p>
              <strong>{fullName}</strong>
            </p>
            <p>
              {personnel.matricule ? `${isRTL ? 'المعرف:' : 'Matricule :'} ${personnel.matricule}` : ''}
              {personnel.matricule && personnel.cin ? ' · ' : ''}
              {personnel.cin ? `${isRTL ? 'ب.ت.و:' : 'CIN :'} ${personnel.cin}` : ''}
            </p>
            <p>{departmentLabel}</p>
          </div>
        </div>
      </div>

      {/* 1. Top Employee Header & Actions */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-xl px-4 sm:px-5 py-4 shadow-xs flex flex-col xl:flex-row xl:items-center justify-between gap-4 print:hidden">
        <div className="flex items-start sm:items-center gap-3.5 min-w-0">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => navigate('/dashboard/hr/personnel')}
            title={isRTL ? 'العودة إلى قائمة الموظفين' : 'Retour à la liste'}
            className="h-9 w-9 p-0 rounded-lg border-slate-300 dark:border-slate-700 shrink-0"
          >
            <BackIcon className="h-4 w-4" />
          </Button>

          <PersonnelAvatar
            photo={personnel.photo}
            nom={personnel.nom}
            prenom={personnel.prenom}
            size="md"
          />

          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-slate-100 truncate">
                {fullName}
              </h1>
              <Link
                to={`/dashboard/hr/personnel/${personnel._id}`}
                className="text-xs font-semibold text-[#2c5282] dark:text-sky-400 hover:underline whitespace-nowrap shrink-0"
              >
                {isRTL ? 'عرض البطاقة المهنية' : 'Fiche employé'}
              </Link>
            </div>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600 dark:text-slate-300">
              {personnel.matricule && (
                <span className="tabular-nums">
                  {isRTL ? 'المعرف:' : 'Matricule :'}{' '}
                  <strong className="font-mono text-slate-900 dark:text-slate-100">{personnel.matricule}</strong>
                </span>
              )}
              {personnel.cin && (
                <span className="tabular-nums">
                  {isRTL ? 'ب.ت.و:' : 'CIN :'}{' '}
                  <strong className="font-mono text-slate-900 dark:text-slate-100">{personnel.cin}</strong>
                </span>
              )}
              <span className="inline-flex items-center gap-1">
                <Building2 className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400 shrink-0" />
                <span>{departmentLabel}</span>
              </span>
              {posteLabel !== '—' && (
                <span className="inline-flex items-center gap-1">
                  <Briefcase className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400 shrink-0" />
                  <span>{posteLabel}</span>
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Year Switcher + Primary Actions */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="inline-flex items-center rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-0.5">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => handleYearChange(selectedYear - 1)}
              aria-label={isRTL ? 'السنة السابقة' : 'Année précédente'}
              className="h-8 w-8 p-0 rounded-md text-slate-700 dark:text-slate-200"
            >
              <PrevIcon className="h-4 w-4" />
            </Button>
            <span className="px-3 text-sm font-bold text-slate-900 dark:text-slate-100 tabular-nums">
              {selectedYear}
            </span>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => handleYearChange(selectedYear + 1)}
              aria-label={isRTL ? 'السنة الموالية' : 'Année suivante'}
              className="h-8 w-8 p-0 rounded-md text-slate-700 dark:text-slate-200"
            >
              <NextIcon className="h-4 w-4" />
            </Button>
          </div>

          <Button
            type="button"
            size="sm"
            onClick={handleOpenManualPlan}
            className="h-9 px-3.5 text-xs font-bold bg-[#2c5282] hover:bg-[#1e3a5f] text-white rounded-lg gap-1.5 whitespace-nowrap shrink-0"
          >
            <CalendarPlus className="h-4 w-4" />
            <span>{isRTL ? 'تخطيط إجازة / مهمة' : 'Planifier un congé'}</span>
          </Button>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => window.print()}
            className="h-9 px-3.5 text-xs font-semibold border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg gap-1.5 whitespace-nowrap shrink-0"
          >
            <Printer className="h-4 w-4" />
            <span>{isRTL ? 'طباعة البطاقة السنوية' : 'Imprimer le planning annuel'}</span>
          </Button>
        </div>
      </div>

      {/* 2. 4 Clean KPI Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 print:gap-2">
        {/* Card 1: Annual Allowance */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-xl px-4 py-3 shadow-xs print:shadow-none print:rounded-md">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-600 dark:text-slate-400">
              {isRTL ? 'الرصيد السنوي' : 'Solde annuel'}
            </span>
            <CalendarDays className="h-4 w-4 text-[#2c5282] dark:text-sky-400 shrink-0 print:hidden" />
          </div>
          <div className="mt-1.5 flex items-baseline gap-1.5 tabular-nums">
            <span className="text-2xl font-extrabold font-mono text-slate-900 dark:text-slate-100">
              {summary.totalDays}
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              {isRTL ? 'يوم' : 'jours'}
            </span>
          </div>
        </div>

        {/* Card 2: Used & Planned */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-xl px-4 py-3 shadow-xs print:shadow-none print:rounded-md">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-600 dark:text-slate-400">
              {isRTL ? 'الإجازات المبرمجة والمستهلكة' : 'Congés pris & planifiés'}
            </span>
            <Clock className="h-4 w-4 text-violet-600 dark:text-violet-400 shrink-0 print:hidden" />
          </div>
          <div className="mt-1.5 flex items-baseline justify-between gap-2 tabular-nums">
            <div className="flex items-baseline gap-1.5">
              <span className="text-2xl font-extrabold font-mono text-violet-700 dark:text-violet-300">
                {totalConsumedAndPlanned}
              </span>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                {isRTL ? 'يوم' : 'j'}
              </span>
            </div>
            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              {isRTL
                ? `مستهلكة ${summary.usedDays} · مبرمجة ${summary.plannedDays}`
                : `Pris ${summary.usedDays} · Prévus ${summary.plannedDays}`}
            </span>
          </div>
        </div>

        {/* Card 3: Remaining */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-xl px-4 py-3 shadow-xs print:shadow-none print:rounded-md">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-600 dark:text-slate-400">
              {isRTL ? 'الرصيد المتبقي' : 'Solde restant'}
            </span>
            <CheckCircle2
              className={`h-4 w-4 shrink-0 print:hidden ${
                summary.remainingDays <= 0
                  ? 'text-red-600 dark:text-red-400'
                  : summary.remainingDays <= 5
                  ? 'text-amber-600 dark:text-amber-400'
                  : 'text-emerald-600 dark:text-emerald-400'
              }`}
            />
          </div>
          <div className="mt-1.5 flex items-baseline gap-1.5 tabular-nums">
            <span
              className={`text-2xl font-extrabold font-mono ${
                summary.remainingDays <= 0
                  ? 'text-red-700 dark:text-red-400'
                  : summary.remainingDays <= 5
                  ? 'text-amber-700 dark:text-amber-400'
                  : 'text-emerald-700 dark:text-emerald-400'
              }`}
            >
              {summary.remainingDays}
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              {isRTL ? 'يوم متاح' : 'jours restants'}
            </span>
          </div>
        </div>

        {/* Card 4: Presence & Missions */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-xl px-4 py-3 shadow-xs print:shadow-none print:rounded-md">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-600 dark:text-slate-400">
              {isRTL ? 'أيام الحضور والمهام' : 'Présence & Missions'}
            </span>
            <UserCheck className="h-4 w-4 text-cyan-600 dark:text-cyan-400 shrink-0 print:hidden" />
          </div>
          <div className="mt-1.5 flex items-baseline justify-between gap-2 tabular-nums">
            <div className="flex items-baseline gap-1.5">
              <span className="text-2xl font-extrabold font-mono text-slate-900 dark:text-slate-100">
                {summary.presentDays + summary.missionDays}
              </span>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                {isRTL ? 'يوم' : 'j'}
              </span>
            </div>
            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              {isRTL
                ? `حضور ${summary.presentDays} · مهام ${summary.missionDays}`
                : `Prés. ${summary.presentDays} · Miss. ${summary.missionDays}`}
            </span>
          </div>
        </div>
      </div>

      {/* 3. Interactive Range Selection Hint / Active Selection Banner */}
      <div className="print:hidden">
        {anchorDate ? (
          <div className="bg-sky-50/90 dark:bg-sky-950/40 border border-[#2c5282]/40 dark:border-sky-600/50 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs font-semibold text-[#1e3a5f] dark:text-sky-200 tabular-nums">
              {isRTL
                ? `تم تحديد تاريخ البداية: ${anchorDate} — اضغط على تاريخ النهاية في التقويم، أو اضغط نفس اليوم للتعديل.`
                : `Date de début sélectionnée : ${anchorDate} — cliquez sur la date de fin, ou recliquez le même jour.`}
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <Button
                type="button"
                size="sm"
                onClick={handleOpenManualPlan}
                className="h-8 px-3 text-xs font-bold bg-[#2c5282] hover:bg-[#1e3a5f] text-white whitespace-nowrap"
              >
                {isRTL ? 'تخطيط هذا اليوم' : 'Planifier ce jour'}
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  setAnchorDate(null);
                  setHoverDate(null);
                }}
                className="h-8 px-2.5 text-xs text-slate-600 dark:text-slate-300 gap-1"
              >
                <X className="h-3.5 w-3.5" />
                <span>{isRTL ? 'إلغاء التحديد' : 'Annuler'}</span>
              </Button>
            </div>
          </div>
        ) : (
          <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs">
              <span className="font-semibold text-slate-600 dark:text-slate-400">
                {isRTL ? 'دليل الألوان:' : 'Légende :'}
              </span>
              {legendItems.map((item) => (
                <span key={item.key} className="inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-300">
                  <span className={`w-3 h-3 rounded border shrink-0 ${item.swatch}`} />
                  <span>{item.label}</span>
                </span>
              ))}
            </div>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              {isRTL
                ? 'انقر على يوم البداية ثم يوم النهاية لتخطيط فترة مباشرة'
                : 'Cliquez une date de début puis de fin pour planifier une plage'}
            </span>
          </div>
        )}
      </div>

      {/* Print-Only Legend */}
      <div className="hidden print:flex flex-wrap items-center gap-x-4 gap-y-1 text-[10px] border border-slate-300 rounded px-3 py-1.5">
        {legendItems.map((item) => (
          <span key={`print-${item.key}`} className="inline-flex items-center gap-1">
            <span className={`w-2.5 h-2.5 rounded border inline-block ${item.swatch}`} />
            <span>{item.label}</span>
          </span>
        ))}
      </div>

      {/* 4. 12-Month Calendar Grid */}
      <EmployeeYearCalendarGrid
        year={selectedYear}
        records={records}
        leaveReasons={leaveReasons}
        weekendDays={settings.joursWeekend}
        holidays={settings.joursFeries}
        anchorDate={anchorDate}
        hoverDate={hoverDate}
        onHoverDate={setHoverDate}
        onDayClick={handleDayClick}
      />

      {/* Print-Only Signature Footer */}
      <div className="hidden print:flex items-center justify-between pt-6 mt-4 border-t border-slate-300 text-xs text-slate-700">
        <span>
          {isRTL ? `تاريخ الطباعة: ${new Date().toLocaleDateString('ar-TN')}` : `Imprimé le : ${new Date().toLocaleDateString('fr-FR')}`}
        </span>
        <div className="flex items-center gap-16">
          <span>{isRTL ? 'تأشيرة مصلحة الموارد البشرية' : 'Visa Ressources Humaines'}</span>
          <span>{isRTL ? 'إمضاء المدير' : 'Signature de la Direction'}</span>
        </div>
      </div>

      {/* 5. Range Leave & Status Planning Modal */}
      <EmployeeLeavePlanModal
        open={modalOpen}
        onOpenChange={setModalOpen}
        personnelName={fullName}
        initialStartDate={modalStartDate}
        initialEndDate={modalEndDate}
        existingRecord={existingRecordForModal}
        hasRecordsInRange={hasRecordsInModalRange}
        leaveReasons={leaveReasons}
        weekendDays={settings.joursWeekend}
        holidays={settings.joursFeries}
        isSubmitting={planMutation.isPending || clearMutation.isPending}
        onSave={async (payload) => {
          await planMutation.mutateAsync(payload);
        }}
        onClear={async (startDate, endDate) => {
          await clearMutation.mutateAsync({ startDate, endDate });
        }}
      />
    </div>
  );
};

export default EmployeeAnnualCalendarPage;
