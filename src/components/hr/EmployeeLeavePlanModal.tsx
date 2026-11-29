import React, { useEffect, useMemo, useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useDirection } from '@/i18n/useDirection';
import { AttendanceRecord } from '@/services/attendanceService';
import { LeaveReason } from '@/services/leaveReasonService';
import { PlanLeaveRangePayload } from '@/services/hr/personnelApi';
import { localizeLeaveReason } from '@/utils/hrLocalization';
import { CalendarDays, Loader2, Trash2, CheckCircle2, Briefcase, Clock, XCircle } from 'lucide-react';

interface EmployeeLeavePlanModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  personnelName: string;
  initialStartDate: string;
  initialEndDate: string;
  existingRecord?: AttendanceRecord | null;
  hasRecordsInRange?: boolean;
  leaveReasons: LeaveReason[];
  weekendDays: number[];
  holidays: Array<{ date: string; libelle?: string; description?: string }>;
  isSubmitting: boolean;
  onSave: (payload: PlanLeaveRangePayload) => Promise<void>;
  onClear: (startDate: string, endDate: string) => Promise<void>;
}

interface ReasonOption {
  code: string;
  labelAr: string;
  labelFr: string;
  impacteSolde: boolean;
  category: 'conge' | 'mission' | 'formation' | 'service' | 'autre';
  leaveReasonId: string | null;
}

const BUILTIN_REASON_OPTIONS: ReasonOption[] = [
  {
    code: 'conge_mensuel',
    labelAr: 'إجازة شهرية',
    labelFr: 'Congé mensuel',
    impacteSolde: true,
    category: 'conge',
    leaveReasonId: null,
  },
  {
    code: 'conge_annuel',
    labelAr: 'إجازة سنوية',
    labelFr: 'Congé annuel',
    impacteSolde: true,
    category: 'conge',
    leaveReasonId: null,
  },
  {
    code: 'conge_maladie',
    labelAr: 'عطلة مرضية',
    labelFr: 'Congé maladie',
    impacteSolde: false,
    category: 'conge',
    leaveReasonId: null,
  },
  {
    code: 'conge_exceptionnel',
    labelAr: 'عطلة استثنائية',
    labelFr: 'Congé exceptionnel',
    impacteSolde: true,
    category: 'conge',
    leaveReasonId: null,
  },
  {
    code: 'mission',
    labelAr: 'مهمة عمل',
    labelFr: 'Mission',
    impacteSolde: false,
    category: 'mission',
    leaveReasonId: null,
  },
  {
    code: 'formation',
    labelAr: 'تكوين',
    labelFr: 'Formation',
    impacteSolde: false,
    category: 'formation',
    leaveReasonId: null,
  },
  {
    code: 'service',
    labelAr: 'تكليف بخدمة',
    labelFr: 'Service / Commission',
    impacteSolde: false,
    category: 'service',
    leaveReasonId: null,
  },
  {
    code: 'absence_injustifiee',
    labelAr: 'غياب غير مبرر',
    labelFr: 'Absence injustifiée',
    impacteSolde: true,
    category: 'autre',
    leaveReasonId: null,
  },
];

type PlanStatusMode = 'leave' | 'mission' | 'present' | 'late' | 'absent';

export const EmployeeLeavePlanModal: React.FC<EmployeeLeavePlanModalProps> = ({
  open,
  onOpenChange,
  personnelName,
  initialStartDate,
  initialEndDate,
  existingRecord,
  hasRecordsInRange = false,
  leaveReasons,
  weekendDays,
  holidays,
  isSubmitting,
  onSave,
  onClear,
}) => {
  const { dir, isRTL } = useDirection();
  const lang = isRTL ? 'ar' : 'fr';

  const [startDate, setStartDate] = useState(initialStartDate);
  const [endDate, setEndDate] = useState(initialEndDate);
  const [statusMode, setStatusMode] = useState<PlanStatusMode>('leave');
  const [reasonCode, setReasonCode] = useState('conge_mensuel');
  const [note, setNote] = useState('');
  const [heureArrivee, setHeureArrivee] = useState('09:00');
  const [missionLieu, setMissionLieu] = useState('');
  const [missionObjet, setMissionObjet] = useState('');
  const [serviceNom, setServiceNom] = useState('');
  const [skipWeekends, setSkipWeekends] = useState(true);

  const mergedReasons = useMemo(() => {
    const map = new Map<string, ReasonOption>();
    for (const builtin of BUILTIN_REASON_OPTIONS) {
      map.set(builtin.code, builtin);
    }
    for (const lr of leaveReasons || []) {
      if (!lr.code) continue;
      const code = lr.code.trim().toLowerCase();
      map.set(code, {
        code,
        labelAr: lr.labelAr || code,
        labelFr: lr.labelFr || lr.labelAr || code,
        impacteSolde: Boolean(lr.impacteSolde),
        category: lr.category || 'autre',
        leaveReasonId: lr._id || null,
      });
    }
    return Array.from(map.values());
  }, [leaveReasons]);

  const leaveOptions = useMemo(
    () =>
      mergedReasons.filter(
        (r) =>
          r.category === 'conge' ||
          r.code === 'recuperation' ||
          r.code === 'detachement_externe' ||
          r.code === 'disponibilite'
      ),
    [mergedReasons]
  );

  const missionOptions = useMemo(
    () =>
      mergedReasons.filter(
        (r) =>
          r.category === 'mission' ||
          r.category === 'formation' ||
          r.category === 'service'
      ),
    [mergedReasons]
  );

  const absenceOptions = useMemo(
    () =>
      mergedReasons.filter(
        (r) => r.code === 'absence_injustifiee' || r.code === 'greve'
      ),
    [mergedReasons]
  );

  useEffect(() => {
    if (!open) return;
    setStartDate(initialStartDate);
    setEndDate(initialEndDate || initialStartDate);
    setSkipWeekends(true);

    if (existingRecord) {
      if (existingRecord.statut === 'present') {
        if (existingRecord.heureArrivee) {
          setStatusMode('late');
          setHeureArrivee(existingRecord.heureArrivee);
        } else {
          setStatusMode('present');
          setHeureArrivee('09:00');
        }
        setReasonCode('conge_mensuel');
      } else {
        const code = (existingRecord.motif || 'conge_annuel').toLowerCase();
        if (['mission', 'formation', 'service'].includes(code)) {
          setStatusMode('mission');
        } else if (['absence_injustifiee', 'greve'].includes(code)) {
          setStatusMode('absent');
        } else {
          setStatusMode('leave');
        }
        setReasonCode(code);
      }
      setNote(existingRecord.detailsMotif?.commentaire || '');
      setMissionLieu(existingRecord.detailsMotif?.missionLieu || existingRecord.detailsMotif?.lieuMission || '');
      setMissionObjet(existingRecord.detailsMotif?.missionObjet || existingRecord.detailsMotif?.objetMission || '');
      setServiceNom(existingRecord.detailsMotif?.serviceNom || existingRecord.detailsMotif?.nomService || '');
    } else {
      setStatusMode('leave');
      setReasonCode('conge_mensuel');
      setNote('');
      setHeureArrivee('09:00');
      setMissionLieu('');
      setMissionObjet('');
      setServiceNom('');
    }
  }, [open, initialStartDate, initialEndDate, existingRecord]);

  const holidaySet = useMemo(() => {
    const set = new Set<string>();
    (holidays || []).forEach((h) => {
      if (h?.date) {
        const iso = String(h.date).split('T')[0];
        if (iso) set.add(iso);
      }
    });
    return set;
  }, [holidays]);

  const rangePreview = useMemo(() => {
    if (!startDate || !endDate) return { valid: false, totalDays: 0, workingDays: 0 };
    const start = new Date(`${startDate}T00:00:00Z`);
    const end = new Date(`${endDate}T00:00:00Z`);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || start > end) {
      return { valid: false, totalDays: 0, workingDays: 0 };
    }
    const diffDays = Math.floor((end.getTime() - start.getTime()) / 86400000) + 1;
    if (diffDays > 366) {
      return { valid: false, totalDays: diffDays, workingDays: 0 };
    }
    let workingDays = 0;
    const wk = weekendDays.length > 0 ? weekendDays : [0, 6];
    for (let i = 0; i < diffDays; i++) {
      const d = new Date(start.getTime() + i * 86400000);
      const iso = d.toISOString().split('T')[0];
      if (wk.includes(d.getUTCDay()) || holidaySet.has(iso)) {
        continue;
      }
      workingDays++;
    }
    return { valid: true, totalDays: diffDays, workingDays };
  }, [startDate, endDate, weekendDays, holidaySet]);

  const activeReasonPool =
    statusMode === 'mission'
      ? missionOptions
      : statusMode === 'absent'
      ? absenceOptions
      : leaveOptions;

  const selectedReasonObj = useMemo(
    () => mergedReasons.find((r) => r.code === reasonCode) || null,
    [mergedReasons, reasonCode]
  );

  const handleModeChange = (nextMode: PlanStatusMode) => {
    setStatusMode(nextMode);
    if (nextMode === 'leave' && !leaveOptions.some((r) => r.code === reasonCode)) {
      setReasonCode(leaveOptions[0]?.code || 'conge_mensuel');
    } else if (nextMode === 'mission' && !missionOptions.some((r) => r.code === reasonCode)) {
      setReasonCode('mission');
    } else if (nextMode === 'absent' && !absenceOptions.some((r) => r.code === reasonCode)) {
      setReasonCode('absence_injustifiee');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rangePreview.valid) return;

    const effectiveDays = skipWeekends ? rangePreview.workingDays : rangePreview.totalDays;
    if (effectiveDays === 0) return;

    const payload: PlanLeaveRangePayload = {
      startDate,
      endDate,
      status: statusMode,
      skipWeekends,
      note: note.trim(),
    };

    if (statusMode === 'late') {
      payload.heureArrivee = heureArrivee || '09:00';
    } else if (statusMode !== 'present') {
      payload.reason = reasonCode;
      payload.leaveReasonId = selectedReasonObj?.leaveReasonId || null;
      payload.detailsMotif = {
        commentaire: note.trim(),
        ...(reasonCode === 'mission' ? { missionLieu: missionLieu.trim(), missionObjet: missionObjet.trim() } : {}),
        ...(reasonCode === 'service' ? { serviceNom: serviceNom.trim() } : {}),
      };
    }

    await onSave(payload);
  };

  const canClear = Boolean(existingRecord || hasRecordsInRange) && rangePreview.valid;
  const effectivePlannedDays = skipWeekends ? rangePreview.workingDays : rangePreview.totalDays;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800" dir={dir}>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-lg font-bold text-slate-900 dark:text-slate-100">
            <CalendarDays className="h-5 w-5 text-[#2c5282] dark:text-sky-400 shrink-0" />
            <span>{isRTL ? 'تخطيط إجازة أو وضعية عمل' : 'Planifier un congé ou une situation'}</span>
          </DialogTitle>
          <DialogDescription className="text-xs text-slate-600 dark:text-slate-400">
            {personnelName}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Date Range */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="plan-start-date" className="text-xs font-semibold">
                {isRTL ? 'من تاريخ' : 'Date de début'}
              </Label>
              <Input
                id="plan-start-date"
                type="date"
                value={startDate}
                onChange={(e) => {
                  const val = e.target.value;
                  setStartDate(val);
                  if (val && endDate && val > endDate) {
                    setEndDate(val);
                  }
                }}
                required
                className="h-9 text-xs tabular-nums bg-white dark:bg-slate-950 border-slate-300 dark:border-slate-700"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="plan-end-date" className="text-xs font-semibold">
                {isRTL ? 'إلى تاريخ' : 'Date de fin'}
              </Label>
              <Input
                id="plan-end-date"
                type="date"
                value={endDate}
                min={startDate}
                onChange={(e) => setEndDate(e.target.value)}
                required
                className="h-9 text-xs tabular-nums bg-white dark:bg-slate-950 border-slate-300 dark:border-slate-700"
              />
            </div>
          </div>

          {/* Live Day Count Summary */}
          <div className="rounded-lg border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs tabular-nums">
            {!rangePreview.valid ? (
              <span className="text-red-600 dark:text-red-400 font-medium">
                {isRTL ? 'يرجى التحقق من صحة الفترة الزمنية' : 'Veuillez vérifier la plage de dates'}
              </span>
            ) : (
              <>
                <span className="text-slate-600 dark:text-slate-300">
                  {isRTL
                    ? `المدة الإجمالية: ${rangePreview.totalDays} يوم`
                    : `Durée totale : ${rangePreview.totalDays} jour(s)`}
                </span>
                <span className="font-bold text-[#2c5282] dark:text-sky-300">
                  {isRTL
                    ? `الأيام المحتسبة: ${effectivePlannedDays} يوم`
                    : `Jours appliqués : ${effectivePlannedDays} jour(s)`}
                </span>
              </>
            )}
          </div>

          {/* Status Category Selector */}
          <div className="space-y-1.5">
            <Label className="text-xs font-semibold">
              {isRTL ? 'نوع التسجيل' : 'Type de statut'}
            </Label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
              <button
                type="button"
                onClick={() => handleModeChange('leave')}
                className={`h-9 px-2.5 rounded-lg border text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors ${
                  statusMode === 'leave'
                    ? 'bg-indigo-700 text-white border-indigo-700'
                    : 'bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                <CalendarDays className="h-3.5 w-3.5 shrink-0" />
                <span>{isRTL ? 'إجازة' : 'Congé'}</span>
              </button>
              <button
                type="button"
                onClick={() => handleModeChange('mission')}
                className={`h-9 px-2.5 rounded-lg border text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors ${
                  statusMode === 'mission'
                    ? 'bg-cyan-700 text-white border-cyan-700'
                    : 'bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                <Briefcase className="h-3.5 w-3.5 shrink-0" />
                <span>{isRTL ? 'مهمة / تكوين' : 'Mission'}</span>
              </button>
              <button
                type="button"
                onClick={() => handleModeChange('present')}
                className={`h-9 px-2.5 rounded-lg border text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors ${
                  statusMode === 'present'
                    ? 'bg-emerald-700 text-white border-emerald-700'
                    : 'bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                <span>{isRTL ? 'حاضر' : 'Présent'}</span>
              </button>
              <button
                type="button"
                onClick={() => handleModeChange('absent')}
                className={`h-9 px-2.5 rounded-lg border text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors ${
                  statusMode === 'absent'
                    ? 'bg-rose-700 text-white border-rose-700'
                    : 'bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                <XCircle className="h-3.5 w-3.5 shrink-0" />
                <span>{isRTL ? 'غياب' : 'Absence'}</span>
              </button>
            </div>
            {statusMode === 'present' && (
              <button
                type="button"
                onClick={() => handleModeChange('late')}
                className="text-xs text-amber-700 dark:text-amber-400 hover:underline inline-flex items-center gap-1 mt-1"
              >
                <Clock className="h-3 w-3" />
                <span>{isRTL ? 'أو تسجيل كتأخر مع ساعة الوصول' : 'Ou enregistrer en retard avec heure d’arrivée'}</span>
              </button>
            )}
            {statusMode === 'late' && (
              <div className="pt-1 flex items-center gap-2">
                <Label htmlFor="plan-arrival-time" className="text-xs font-semibold whitespace-nowrap">
                  {isRTL ? 'ساعة الوصول:' : "Heure d'arrivée :"}
                </Label>
                <Input
                  id="plan-arrival-time"
                  type="time"
                  value={heureArrivee}
                  onChange={(e) => setHeureArrivee(e.target.value)}
                  className="h-8 w-28 text-xs tabular-nums bg-white dark:bg-slate-950"
                />
              </div>
            )}
          </div>

          {/* Reason Select (for leave, mission, absent) */}
          {statusMode !== 'present' && statusMode !== 'late' && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <Label className="text-xs font-semibold">
                  {isRTL ? 'السبب / الصنف' : 'Motif'}
                </Label>
                {selectedReasonObj && (
                  <span
                    className={`text-xs font-semibold ${
                      selectedReasonObj.impacteSolde
                        ? 'text-amber-700 dark:text-amber-400'
                        : 'text-emerald-700 dark:text-emerald-400'
                    }`}
                  >
                    {selectedReasonObj.impacteSolde
                      ? isRTL
                        ? 'يخصم من الرصيد السنوي'
                        : 'Déduit du solde annuel'
                      : isRTL
                      ? 'لا يخصم من الرصيد'
                      : 'Non déduit du solde'}
                  </span>
                )}
              </div>
              <Select value={reasonCode} onValueChange={setReasonCode}>
                <SelectTrigger className="h-9 text-xs bg-white dark:bg-slate-950 border-slate-300 dark:border-slate-700">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent dir={dir} className="max-h-60">
                  {activeReasonPool.map((opt) => (
                    <SelectItem key={opt.code} value={opt.code} className="text-xs py-2">
                      {localizeLeaveReason(
                        opt.code,
                        { labelAr: opt.labelAr, labelFr: opt.labelFr },
                        lang
                      )}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          {/* Conditional Mission / Service fields */}
          {statusMode === 'mission' && reasonCode === 'mission' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <Input
                type="text"
                placeholder={isRTL ? 'مكان المهمة...' : 'Lieu de mission...'}
                value={missionLieu}
                onChange={(e) => setMissionLieu(e.target.value)}
                className="h-9 text-xs bg-white dark:bg-slate-950 border-slate-300 dark:border-slate-700"
              />
              <Input
                type="text"
                placeholder={isRTL ? 'موضوع المهمة...' : 'Objet de mission...'}
                value={missionObjet}
                onChange={(e) => setMissionObjet(e.target.value)}
                className="h-9 text-xs bg-white dark:bg-slate-950 border-slate-300 dark:border-slate-700"
              />
            </div>
          )}

          {statusMode === 'mission' && reasonCode === 'service' && (
            <Input
              type="text"
              placeholder={isRTL ? 'اسم المصلحة أو الوجهة...' : 'Service ou destination...'}
              value={serviceNom}
              onChange={(e) => setServiceNom(e.target.value)}
              className="h-9 text-xs bg-white dark:bg-slate-950 border-slate-300 dark:border-slate-700"
            />
          )}

          {/* Note */}
          <div className="space-y-1.5">
            <Label htmlFor="plan-note" className="text-xs font-semibold">
              {isRTL ? 'ملاحظة (اختياري)' : 'Observation (optionnel)'}
            </Label>
            <Input
              id="plan-note"
              type="text"
              placeholder={isRTL ? 'أضف ملاحظة أو مرجع المقرر...' : 'Ajouter une note ou référence...'}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={500}
              className="h-9 text-xs bg-white dark:bg-slate-950 border-slate-300 dark:border-slate-700"
            />
          </div>

          {/* Skip Weekends Checkbox */}
          <label className="flex items-center gap-2.5 cursor-pointer select-none text-xs text-slate-700 dark:text-slate-300">
            <Checkbox
              checked={skipWeekends}
              onCheckedChange={(checked) => setSkipWeekends(Boolean(checked))}
            />
            <span>
              {isRTL
                ? 'استثناء عطلة نهاية الأسبوع والأعياد الرسمية تلقائياً'
                : 'Exclure automatiquement les week-ends et jours fériés'}
            </span>
          </label>

          <DialogFooter className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-slate-800 sm:justify-between">
            <div>
              {canClear && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={isSubmitting}
                  onClick={() => void onClear(startDate, endDate)}
                  className="h-9 px-3 text-xs font-semibold text-red-700 dark:text-red-400 border-red-200 dark:border-red-900/60 hover:bg-red-50 dark:hover:bg-red-950/40 gap-1.5 whitespace-nowrap"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>{isRTL ? 'إزالة التسجيل' : 'Supprimer'}</span>
                </Button>
              )}
            </div>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isSubmitting}
                onClick={() => onOpenChange(false)}
                className="h-9 px-3.5 text-xs whitespace-nowrap"
              >
                {isRTL ? 'إلغاء' : 'Annuler'}
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={isSubmitting || !rangePreview.valid || effectivePlannedDays === 0}
                className="h-9 px-4 text-xs font-bold bg-[#2c5282] hover:bg-[#1e3a5f] text-white gap-1.5 whitespace-nowrap"
              >
                {isSubmitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>{isRTL ? 'حفظ التخطيط' : 'Enregistrer'}</span>
              </Button>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};

export default EmployeeLeavePlanModal;
