import React, { useMemo } from 'react';
import { Check } from 'lucide-react';
import { AttendanceRecord } from '@/services/attendanceService';
import { LeaveReason } from '@/services/leaveReasonService';
import { useDirection } from '@/i18n/useDirection';
import { localizeLeaveReason, localizeMonthName } from '@/utils/hrLocalization';

export type DayCategory =
  | 'present'
  | 'late'
  | 'leave_monthly'
  | 'leave_annual'
  | 'mission'
  | 'absent'
  | 'weekend'
  | 'holiday'
  | 'unrecorded';

export function classifyAttendanceDay(
  record: AttendanceRecord | undefined,
  isWeekend: boolean,
  isHoliday: boolean
): DayCategory {
  if (!record) {
    if (isHoliday) return 'holiday';
    if (isWeekend) return 'weekend';
    return 'unrecorded';
  }
  if (record.statut === 'present') {
    return record.heureArrivee && record.heureArrivee.trim() !== '' ? 'late' : 'present';
  }
  const motif = (record.motif || '').toLowerCase();
  if (motif === 'conge_mensuel') return 'leave_monthly';
  if (['mission', 'service', 'formation'].includes(motif)) return 'mission';
  if (['absence_injustifiee', 'greve'].includes(motif) || !motif) return 'absent';
  return 'leave_annual';
}

const DAY_STYLE_MAP: Record<DayCategory, string> = {
  present:
    'bg-emerald-100/90 text-emerald-900 border-emerald-300/90 hover:bg-emerald-200/80 dark:bg-emerald-950/75 dark:text-emerald-200 dark:border-emerald-800/80 print:bg-emerald-100 print:text-emerald-900',
  late:
    'bg-amber-100/90 text-amber-900 border-amber-300/90 hover:bg-amber-200/80 dark:bg-amber-950/75 dark:text-amber-200 dark:border-amber-800/80 print:bg-amber-100 print:text-amber-900',
  leave_monthly:
    'bg-violet-100/90 text-violet-900 border-violet-300/90 hover:bg-violet-200/80 dark:bg-violet-950/75 dark:text-violet-200 dark:border-violet-800/80 print:bg-violet-100 print:text-violet-900',
  leave_annual:
    'bg-indigo-100/90 text-indigo-900 border-indigo-300/90 hover:bg-indigo-200/80 dark:bg-indigo-950/75 dark:text-indigo-200 dark:border-indigo-800/80 print:bg-indigo-100 print:text-indigo-900',
  mission:
    'bg-cyan-100/90 text-cyan-900 border-cyan-300/90 hover:bg-cyan-200/80 dark:bg-cyan-950/75 dark:text-cyan-200 dark:border-cyan-800/80 print:bg-cyan-100 print:text-cyan-900',
  absent:
    'bg-rose-100/90 text-rose-900 border-rose-300/90 hover:bg-rose-200/80 dark:bg-rose-950/75 dark:text-rose-200 dark:border-rose-800/80 print:bg-rose-100 print:text-rose-900',
  holiday:
    'bg-teal-50 text-teal-800 border-teal-200/80 hover:bg-teal-100 dark:bg-teal-950/40 dark:text-teal-300 dark:border-teal-800/60 print:bg-teal-50',
  weekend:
    'bg-slate-100/90 text-slate-400 border-transparent hover:bg-slate-200/70 dark:bg-slate-800/50 dark:text-slate-500 dark:hover:bg-slate-800 print:bg-slate-100',
  unrecorded:
    'bg-white text-slate-700 border-slate-200/70 hover:bg-sky-50/70 hover:border-sky-300 dark:bg-slate-900 dark:text-slate-300 dark:border-slate-800 dark:hover:bg-slate-800 print:bg-white',
};

const WEEKDAYS_AR_SHORT = ['أح', 'إث', 'ثل', 'أر', 'خم', 'جم', 'سب'];
const WEEKDAYS_FR_SHORT = ['D', 'L', 'M', 'M', 'J', 'V', 'S'];

interface EmployeeYearCalendarGridProps {
  year: number;
  records: AttendanceRecord[];
  leaveReasons: LeaveReason[];
  weekendDays: number[];
  holidays: Array<{ date: string; libelle?: string; description?: string }>;
  anchorDate: string | null;
  hoverDate: string | null;
  onHoverDate: (iso: string | null) => void;
  onDayClick: (iso: string) => void;
  checkboxMode?: boolean;
  selectedDates?: string[];
  onToggleDate?: (iso: string) => void;
}

export const EmployeeYearCalendarGrid: React.FC<EmployeeYearCalendarGridProps> = ({
  year,
  records,
  leaveReasons,
  weekendDays,
  holidays,
  anchorDate,
  hoverDate,
  onHoverDate,
  onDayClick,
  checkboxMode = false,
  selectedDates = [],
  onToggleDate,
}) => {
  const { isRTL } = useDirection();
  const lang = isRTL ? 'ar' : 'fr';
  const weekdayLabels = isRTL ? WEEKDAYS_AR_SHORT : WEEKDAYS_FR_SHORT;
  const effectiveWeekendDays = useMemo(
    () => (weekendDays.length > 0 ? weekendDays : [0, 6]),
    [weekendDays]
  );

  const selectedDatesSet = useMemo(() => new Set(selectedDates), [selectedDates]);

  const todayIso = useMemo(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
      d.getDate()
    ).padStart(2, '0')}`;
  }, []);

  const recordMap = useMemo(() => {
    const map = new Map<string, AttendanceRecord>();
    (records || []).forEach((r) => {
      if (!r?.date) return;
      const key = String(r.date).split('T')[0];
      if (key) map.set(key, r);
    });
    return map;
  }, [records]);

  const holidayMap = useMemo(() => {
    const map = new Map<string, string>();
    (holidays || []).forEach((h) => {
      if (!h?.date) return;
      const key = String(h.date).split('T')[0];
      if (key) map.set(key, h.libelle || h.description || (isRTL ? 'يوم عطلة رسمية' : 'Jour férié'));
    });
    return map;
  }, [holidays, isRTL]);

  const reasonByCode = useMemo(() => {
    const map = new Map<string, LeaveReason>();
    (leaveReasons || []).forEach((lr) => {
      if (lr.code) map.set(lr.code.trim().toLowerCase(), lr);
    });
    return map;
  }, [leaveReasons]);

  const [previewStart, previewEnd] = useMemo(() => {
    if (checkboxMode || !anchorDate) return [null, null] as const;
    const target = hoverDate || anchorDate;
    return anchorDate <= target ? [anchorDate, target] : [target, anchorDate];
  }, [checkboxMode, anchorDate, hoverDate]);

  const months = useMemo(() => {
    return Array.from({ length: 12 }, (_, mIdx) => {
      const monthNum = mIdx + 1;
      const firstDay = new Date(Date.UTC(year, mIdx, 1));
      const daysInMonth = new Date(Date.UTC(year, mIdx + 1, 0)).getUTCDate();
      const startWeekday = firstDay.getUTCDay(); // 0 = Sun

      let presentCount = 0;
      let leaveCount = 0;
      let missionCount = 0;

      const cells: Array<{
        key: string;
        dayNum: number | null;
        iso: string | null;
        category: DayCategory;
        tooltip: string;
        isWeekend: boolean;
        isHoliday: boolean;
        record?: AttendanceRecord;
      }> = [];

      for (let i = 0; i < startWeekday; i++) {
        cells.push({
          key: `empty-start-${mIdx}-${i}`,
          dayNum: null,
          iso: null,
          category: 'unrecorded',
          tooltip: '',
          isWeekend: false,
          isHoliday: false,
        });
      }

      for (let d = 1; d <= daysInMonth; d++) {
        const iso = `${year}-${String(monthNum).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
        const weekday = new Date(Date.UTC(year, mIdx, d)).getUTCDay();
        const isWeekend = effectiveWeekendDays.includes(weekday);
        const holidayName = holidayMap.get(iso);
        const isHoliday = Boolean(holidayName);
        const record = recordMap.get(iso);
        const category = classifyAttendanceDay(record, isWeekend, isHoliday);

        if (category === 'present' || category === 'late') presentCount++;
        else if (category === 'leave_monthly' || category === 'leave_annual') leaveCount++;
        else if (category === 'mission') missionCount++;

        let tooltip = iso;
        if (record) {
          if (record.statut === 'present') {
            tooltip = record.heureArrivee
              ? `${iso} · ${isRTL ? `متأخر (${record.heureArrivee})` : `En retard (${record.heureArrivee})`}`
              : `${iso} · ${isRTL ? 'حاضر' : 'Présent'}`;
          } else {
            const code = (record.motif || '').toLowerCase();
            const lr = reasonByCode.get(code);
            const reasonLabel = localizeLeaveReason(
              code,
              { labelAr: lr?.labelAr, labelFr: lr?.labelFr },
              lang
            );
            tooltip = `${iso} · ${reasonLabel}`;
          }
          if (record.detailsMotif?.commentaire) {
            tooltip += ` — ${record.detailsMotif.commentaire}`;
          }
        } else if (holidayName) {
          tooltip = `${iso} · ${holidayName}`;
        } else if (isWeekend) {
          tooltip = `${iso} · ${isRTL ? 'عطلة نهاية الأسبوع' : 'Week-end'}`;
        }

        cells.push({
          key: iso,
          dayNum: d,
          iso,
          category,
          tooltip,
          isWeekend,
          isHoliday,
          record,
        });
      }

      return {
        monthNum,
        title: localizeMonthName(monthNum, lang),
        presentCount,
        leaveCount,
        missionCount,
        cells,
      };
    });
  }, [year, effectiveWeekendDays, holidayMap, recordMap, reasonByCode, lang, isRTL]);

  return (
    <div
      className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5 print:grid-cols-3 print:gap-2"
      onMouseLeave={() => onHoverDate(null)}
    >
      {months.map((month) => (
        <div
          key={month.monthNum}
          className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-xl p-3 shadow-xs print:shadow-none print:rounded-md print:p-2 break-inside-avoid"
        >
          {/* Month Header */}
          <div className="flex items-center justify-between gap-2 pb-2 mb-2 border-b border-slate-100 dark:border-slate-800">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              {month.title}
            </h3>
            <div className="flex items-center gap-2 text-[11px] font-semibold tabular-nums">
              {month.presentCount > 0 && (
                <span className="text-emerald-700 dark:text-emerald-400">
                  {month.presentCount}{isRTL ? 'ح' : 'P'}
                </span>
              )}
              {month.leaveCount > 0 && (
                <span className="text-indigo-700 dark:text-indigo-400">
                  {month.leaveCount}{isRTL ? 'إ' : 'C'}
                </span>
              )}
              {month.missionCount > 0 && (
                <span className="text-cyan-700 dark:text-cyan-400">
                  {month.missionCount}{isRTL ? 'م' : 'M'}
                </span>
              )}
            </div>
          </div>

          {/* Weekday Headers */}
          <div className="grid grid-cols-7 gap-1 mb-1 text-center">
            {weekdayLabels.map((lbl, idx) => (
              <div
                key={`${month.monthNum}-wd-${idx}`}
                className={`text-[11px] font-semibold py-0.5 ${
                  effectiveWeekendDays.includes(idx)
                    ? 'text-slate-400 dark:text-slate-500'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {lbl}
              </div>
            ))}
          </div>

          {/* Days Grid */}
          <div className="grid grid-cols-7 gap-1">
            {month.cells.map((cell) => {
              if (!cell.dayNum || !cell.iso) {
                return <div key={cell.key} className="h-8 sm:h-9" />;
              }

              const isToday = cell.iso === todayIso;
              const isChecked = selectedDatesSet.has(cell.iso);
              const isAnchor = !checkboxMode && anchorDate === cell.iso;
              const isInRange = Boolean(
                !checkboxMode &&
                  previewStart &&
                  previewEnd &&
                  cell.iso >= previewStart &&
                  cell.iso <= previewEnd
              );
              const isWorkday = !cell.isWeekend && !cell.isHoliday;
              const showUncheckedBox = checkboxMode && !isChecked;

              return (
                <button
                  key={cell.key}
                  type="button"
                  title={cell.tooltip}
                  data-date={cell.iso}
                  data-selected={isChecked ? 'true' : 'false'}
                  aria-pressed={checkboxMode ? isChecked : undefined}
                  onMouseEnter={() => {
                    if (!checkboxMode && anchorDate) onHoverDate(cell.iso);
                  }}
                  onClick={() => {
                    if (checkboxMode && onToggleDate) {
                      onToggleDate(cell.iso!);
                    } else {
                      onDayClick(cell.iso!);
                    }
                  }}
                  className={`group relative h-8 sm:h-9 w-full rounded-md border text-xs font-semibold tabular-nums flex items-center justify-center transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2c5282] ${
                    isChecked
                      ? 'ring-2 ring-blue-600 bg-blue-50 text-blue-900 border-blue-400 dark:bg-blue-950/70 dark:text-blue-100 dark:ring-blue-400 dark:border-blue-500 z-10'
                      : DAY_STYLE_MAP[cell.category]
                  } ${
                    isInRange
                      ? 'ring-2 ring-[#2c5282] dark:ring-sky-400 ring-offset-1 ring-offset-white dark:ring-offset-slate-900 z-10'
                      : ''
                  } ${
                    isAnchor
                      ? 'bg-[#2c5282] text-white border-[#2c5282] dark:bg-sky-600 dark:border-sky-500'
                      : ''
                  } ${
                    isToday && !isAnchor && !isChecked
                      ? 'outline outline-2 outline-slate-900 dark:outline-white -outline-offset-2 font-extrabold'
                      : ''
                  }`}
                >
                  <span>{cell.dayNum}</span>

                  {/* Checked checkmark badge */}
                  {isChecked && (
                    <span
                      aria-hidden="true"
                      className="print:hidden absolute top-0.5 end-0.5 w-3.5 h-3.5 rounded-[3px] bg-blue-600 text-white flex items-center justify-center shadow-xs"
                    >
                      <Check className="h-2.5 w-2.5 stroke-[3]" />
                    </span>
                  )}

                  {/* Subtle interactive checkbox cue in Direct Checkbox Mode */}
                  {showUncheckedBox && (
                    <span
                      aria-hidden="true"
                      className={`print:hidden absolute top-0.5 end-0.5 w-3 h-3 rounded-[3px] border bg-white/90 dark:bg-slate-900/90 transition-opacity ${
                        isWorkday
                          ? 'border-slate-300 dark:border-slate-600 opacity-85 group-hover:opacity-100 group-hover:border-blue-500'
                          : 'border-slate-300/70 dark:border-slate-600/70 opacity-0 group-hover:opacity-100 group-hover:border-blue-500'
                      }`}
                    />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
};

export default EmployeeYearCalendarGrid;
