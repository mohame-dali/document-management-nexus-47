import React, { useMemo } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  ChevronLeft,
  ChevronRight,
  Search,
  Building2,
  Calendar,
  Users,
} from 'lucide-react';
import { AttendanceRecord } from '@/services/attendanceService';
import { LeaveReason } from '@/services/leaveReasonService';
import { PersonnelAvatar } from '@/components/hr/PersonnelAvatar';
import AttendanceStatusBadge from './AttendanceStatusBadge';
import { useDirection } from '@/i18n/useDirection';
import { TableSkeleton } from '@/components/ui/TableSkeleton';
import { EmptyState } from '@/components/ui/empty-state';

export interface WeekPersonnelSummary {
  _id: string;
  nom: string;
  prenom: string;
  cin?: string;
  poste?: string;
  photo?: string;
  activeDepartment?: { _id: string; name: string; code?: string } | string;
}

interface AllPersonnelWeekViewProps {
  currentDate: string;
  onDateChange: (date: string) => void;
  personnelList: WeekPersonnelSummary[];
  attendanceMap: Map<string, AttendanceRecord>;
  leaveReasons: LeaveReason[];
  isLoading: boolean;
  departments: Array<{ _id: string; name: string }>;
  allowAllOption?: boolean;
  selectedDepartment: string;
  onDepartmentChange: (deptId: string) => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
}

const ARABIC_WEEKDAYS = ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
const FRENCH_WEEKDAYS = ['Dim', 'Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam'];

export const AllPersonnelWeekView: React.FC<AllPersonnelWeekViewProps> = ({
  currentDate,
  onDateChange,
  personnelList,
  attendanceMap,
  leaveReasons,
  isLoading,
  departments,
  allowAllOption = true,
  selectedDepartment,
  onDepartmentChange,
  searchQuery,
  onSearchChange,
}) => {
  const { dir, isRTL } = useDirection();

  const weekDays = useMemo(() => {
    const d = new Date(currentDate);
    const dayOfWeek = d.getDay();
    const sunday = new Date(d);
    sunday.setDate(d.getDate() - dayOfWeek);

    const days = [];
    for (let i = 0; i < 7; i++) {
      const day = new Date(sunday);
      day.setDate(sunday.getDate() + i);
      const iso = day.toISOString().split('T')[0];
      days.push({
        date: iso,
        dayNumber: day.getDate(),
        month: day.getMonth() + 1,
        dayName: isRTL ? ARABIC_WEEKDAYS[i] : FRENCH_WEEKDAYS[i],
        isWeekend: i === 5 || i === 6,
        isToday: iso === new Date().toISOString().split('T')[0],
      });
    }
    return days;
  }, [currentDate, isRTL]);

  const handlePrevWeek = () => {
    const d = new Date(currentDate);
    d.setDate(d.getDate() - 7);
    onDateChange(d.toISOString().split('T')[0]);
  };

  const handleNextWeek = () => {
    const d = new Date(currentDate);
    d.setDate(d.getDate() + 7);
    onDateChange(d.toISOString().split('T')[0]);
  };

  const handleCurrentWeek = () => {
    onDateChange(new Date().toISOString().split('T')[0]);
  };

  const weekRangeLabel = useMemo(() => {
    if (weekDays.length === 0) return '';
    return isRTL
      ? `من ${weekDays[0].date} إلى ${weekDays[6].date}`
      : `Du ${weekDays[0].date} au ${weekDays[6].date}`;
  }, [weekDays, isRTL]);

  const getDepartmentName = (dept: unknown): string => {
    if (!dept) return '-';
    if (typeof dept === 'object' && 'name' in (dept as Record<string, unknown>)) {
      return String((dept as { name: string }).name);
    }
    const found = departments.find((d) => d._id === String(dept));
    return found?.name || '-';
  };

  const dailyTotals = useMemo(() => {
    return weekDays.map((day) => {
      let presents = 0;
      let absents = 0;
      let unrecorded = 0;

      personnelList.forEach((p) => {
        const att = attendanceMap.get(`${p._id}_${day.date}`);
        if (!att) unrecorded++;
        else if (att.statut === 'present') presents++;
        else absents++;
      });

      return { presents, absents, unrecorded };
    });
  }, [weekDays, personnelList, attendanceMap]);

  return (
    <div className="bg-white border border-slate-200 rounded-lg shadow-xs space-y-3.5 p-4 text-start" dir={dir}>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 pb-3">
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={handlePrevWeek}
            className="h-9 px-3 border-slate-200 rounded-lg text-primary bg-white hover:bg-slate-50 flex items-center gap-1 text-xs"
          >
            {isRTL ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
            <span>{isRTL ? 'الأسبوع السابق' : 'Semaine précédente'}</span>
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={handleCurrentWeek}
            className="h-9 px-3 border-slate-200 rounded-lg text-slate-700 bg-white hover:bg-slate-50 text-xs font-semibold"
          >
            {isRTL ? 'الأسبوع الحالي' : 'Semaine en cours'}
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={handleNextWeek}
            className="h-9 px-3 border-slate-200 rounded-lg text-primary bg-white hover:bg-slate-50 flex items-center gap-1 text-xs"
          >
            <span>{isRTL ? 'الأسبوع الموالي' : 'Semaine suivante'}</span>
            {isRTL ? <ChevronLeft className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
          </Button>
        </div>

        <div className="text-xs text-slate-700 flex items-center gap-1.5 font-mono tabular-nums">
          <Calendar className="h-3.5 w-3.5 text-primary" />
          <span>{weekRangeLabel}</span>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-50 p-3 rounded-lg border border-slate-200">
        <div className="relative">
          <Search className="h-4 w-4 absolute start-3 top-2.5 text-slate-700" />
          <Input
            type="text"
            placeholder={isRTL ? 'بحث بالاسم أو اللقب أو ب.ت.و...' : 'Rechercher par nom, prénom ou CIN...'}
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            className="h-9 ps-9 text-xs border-slate-300 bg-white rounded-lg"
          />
        </div>

        <div>
          <Select value={selectedDepartment} onValueChange={onDepartmentChange}>
            <SelectTrigger className="h-9 text-xs border-slate-300 bg-white rounded-lg">
              <div className="flex items-center gap-1.5 truncate">
                <Building2 className="h-3.5 w-3.5 text-slate-700" />
                <SelectValue
                  placeholder={
                    allowAllOption
                      ? isRTL
                        ? 'جميع المصالح'
                        : 'Tous les départements'
                      : isRTL
                      ? 'اختر المصلحة'
                      : 'Choisir le département'
                  }
                />
              </div>
            </SelectTrigger>
            <SelectContent dir={dir}>
              {allowAllOption && (
                <SelectItem value="all" className="text-xs">
                  {isRTL ? 'جميع المصالح' : 'Tous les départements'}
                </SelectItem>
              )}
              {departments.map((dept) => (
                <SelectItem key={dept._id} value={dept._id} className="text-xs">
                  {dept.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {isLoading ? (
        <div className="border border-slate-200 rounded-lg p-4">
          <TableSkeleton rows={6} columns={8} />
        </div>
      ) : personnelList.length === 0 ? (
        <div className="bg-slate-100 rounded-lg border border-dashed border-slate-300">
          <EmptyState
            icon={<Users className="h-8 w-8 text-slate-700" />}
            title={isRTL ? 'لا يوجد موظفون مطابقون لمعايير البحث' : 'Aucun employé correspondant'}
          />
        </div>
      ) : (
        <div className="min-w-0 rounded-xl border border-slate-300 bg-white overflow-hidden shadow-xs">
          <div className="w-full overflow-x-auto max-h-[650px] custom-scrollbar">
            <table className="w-full text-start text-xs border-collapse divide-y divide-slate-200">
            <thead className="sticky top-0 z-20 bg-slate-50 text-slate-600 font-bold">
              <tr>
                <th className="sticky start-0 z-30 bg-slate-50 border-e border-slate-200 py-2 px-2.5 xl:py-3 xl:px-3 min-w-[175px] xl:min-w-[210px] whitespace-nowrap">
                  {isRTL ? 'الموظف' : 'Employé'}
                </th>
                {weekDays.map((day) => (
                  <th
                    key={day.date}
                    className={`py-2 px-1.5 xl:px-2 text-center min-w-[95px] xl:min-w-[110px] border-s border-slate-200 ${
                      day.isToday ? 'bg-primary/10 text-primary' : ''
                    }`}
                  >
                    <div className="font-bold">{day.dayName}</div>
                    <div className="text-xs font-mono tabular-nums text-slate-700">{day.date}</div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 bg-white">
              {personnelList.map((p) => (
                <tr key={p._id} className="group hover:bg-slate-50 transition-colors">
                  <td className="sticky start-0 z-10 bg-white group-hover:bg-slate-50 border-e border-slate-200 py-2 px-2.5 xl:py-2.5 xl:px-3 transition-colors">
                    <div className="flex items-center gap-2.5">
                      <PersonnelAvatar photo={p.photo} nom={p.nom} prenom={p.prenom} size="sm" />
                      <div className="min-w-0">
                        <div className="font-bold text-slate-900 truncate">
                          {p.nom} {p.prenom}
                        </div>
                        <div className="text-xs text-slate-700 truncate">
                          {getDepartmentName(p.activeDepartment)}
                        </div>
                      </div>
                    </div>
                  </td>

                  {weekDays.map((day) => {
                    const att = attendanceMap.get(`${p._id}_${day.date}`);

                    return (
                      <td
                        key={day.date}
                        className={`py-2 px-1 text-center border-s border-slate-100 ${
                          day.isToday ? 'bg-blue-50' : ''
                        }`}
                      >
                        <div className="flex justify-center">
                          <AttendanceStatusBadge
                            statut={att?.statut || 'unrecorded'}
                            motif={att?.motif}
                            heureArrivee={att?.heureArrivee}
                            leaveReasons={leaveReasons}
                            impacteSolde={att?.impacteSolde}
                            size="sm"
                            showTime={false}
                          />
                        </div>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>

            <tfoot className="bg-slate-50 border-t-2 border-slate-200 font-bold">
              <tr>
                <td className="sticky start-0 z-10 bg-slate-50 border-e border-slate-200 py-2 px-2.5 xl:py-3 xl:px-3 text-xs text-slate-900">
                  {isRTL ? 'إجمالي الحضور والغياب اليومي :' : 'Totaux journaliers :'}
                </td>
                {dailyTotals.map((tot, idx) => (
                  <td
                    key={weekDays[idx].date}
                    className="py-2 px-1.5 text-center border-s border-slate-200 text-xs"
                  >
                    <div className="space-y-0.5 tabular-nums">
                      <div className="text-emerald-700 font-mono">
                        {isRTL ? 'ح' : 'P'}: {tot.presents}
                      </div>
                      <div className="text-red-700 font-mono">
                        {isRTL ? 'غ' : 'A'}: {tot.absents}
                      </div>
                      {tot.unrecorded > 0 && (
                        <div className="text-slate-700 font-mono text-xs">
                          {isRTL ? 'غ.م' : 'N.S'}: {tot.unrecorded}
                        </div>
                      )}
                    </div>
                  </td>
                ))}
              </tr>
            </tfoot>
          </table>
          </div>
        </div>
      )}
    </div>
  );
};

export default AllPersonnelWeekView;
