import React from 'react';
import { LeaveReason } from '@/services/leaveReasonService';
import { Check } from 'lucide-react';
import { useDirection } from '@/i18n/useDirection';
import { localizeLeaveReason } from '@/utils/hrLocalization';

export interface AttendanceStatusBadgeProps {
  statut?: 'present' | 'absent' | 'unrecorded' | string | null;
  motif?: string | null;
  heureArrivee?: string | null;
  leaveReasons?: LeaveReason[];
  impacteSolde?: boolean;
  size?: 'sm' | 'md';
  showTime?: boolean;
  className?: string;
}

export const AttendanceStatusBadge: React.FC<AttendanceStatusBadgeProps> = ({
  statut,
  motif,
  heureArrivee,
  leaveReasons = [],
  impacteSolde,
  size = 'md',
  showTime = true,
  className = '',
}) => {
  const { isRTL } = useDirection();

  // 1. Non saisi
  if (!statut || statut === 'unrecorded') {
    return (
      <span
        className={`inline-flex items-center gap-1.5 font-semibold rounded-md border border-slate-200 bg-slate-100 text-slate-700 ${
          size === 'sm' ? 'px-2 py-0.5 text-xs' : 'px-2.5 py-0.5 text-xs'
        } ${className}`}
      >
        <span className="w-1.5 h-1.5 rounded-full bg-slate-500 shrink-0" />
        <span>{isRTL ? 'غير مسجل' : 'Non saisi'}</span>
      </span>
    );
  }

  // 2. Présent
  if (statut === 'present') {
    return (
      <span
        className={`inline-flex items-center gap-1.5 font-semibold rounded-md border border-emerald-200 bg-emerald-50 text-emerald-900 ${
          size === 'sm' ? 'px-2 py-0.5 text-xs' : 'px-2.5 py-0.5 text-xs'
        } ${className}`}
      >
        <Check
          className={
            size === 'sm'
              ? 'h-3 w-3 text-emerald-700'
              : 'h-3.5 w-3.5 text-emerald-700'
          }
        />
        <span>{isRTL ? 'حاضر' : 'Présent'}</span>
        {showTime && heureArrivee && (
          <span className="font-mono tabular-nums text-emerald-900 text-xs bg-white px-1.5 rounded border border-emerald-200">
            {heureArrivee}
          </span>
        )}
      </span>
    );
  }

  // 3. Absent avec motif
  const reason = leaveReasons.find((r) => r.code === motif);
  const label = localizeLeaveReason(
    motif,
    { labelAr: reason?.labelAr, labelFr: reason?.labelFr },
    isRTL ? 'ar' : 'fr'
  );
  const baseColor = reason?.color || '#c2410c';
  const isDeductible = impacteSolde ?? reason?.impacteSolde ?? false;

  return (
    <span
      className={`inline-flex items-center gap-1.5 font-semibold rounded-md border border-slate-300 bg-slate-100 text-slate-900 transition-colors ${
        size === 'sm' ? 'px-2 py-0.5 text-xs' : 'px-2.5 py-0.5 text-xs'
      } ${className}`}
      style={{
        borderInlineStartWidth: '3px',
        borderInlineStartColor: baseColor,
      }}
      title={reason?.description || label}
    >
      <span
        className="w-2 h-2 rounded-full shrink-0"
        style={{ backgroundColor: baseColor }}
      />
      <span className="font-bold truncate max-w-[140px]">{label}</span>

      {isDeductible && (
        <span
          className="text-[13px] px-1.5 rounded font-semibold border border-amber-300 bg-amber-50 text-amber-800"
          title={isRTL ? 'يخصم من رصيد الإجازات السنوية' : 'Déduit du solde de congés'}
        >
          {isRTL ? 'خصم' : 'Déduit'}
        </span>
      )}
    </span>
  );
};

export default AttendanceStatusBadge;
