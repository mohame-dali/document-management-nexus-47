import React from 'react';
import { PersonnelStatut } from '@/types/hr';
import { useLanguage } from '@/contexts/LanguageProvider';
import { useDirection } from '@/i18n/useDirection';

interface PersonnelStatusBadgeProps {
  statut: PersonnelStatut | string;
  className?: string;
}

export const PersonnelStatusBadge: React.FC<PersonnelStatusBadgeProps> = ({ statut, className = '' }) => {
  const { t } = useLanguage();
  const { isRTL } = useDirection();

  switch (statut) {
    case 'actif':
      return (
        <span
          className={`inline-flex items-center justify-center gap-1.5 px-2.5 py-0.5 text-xs font-semibold rounded-full border border-emerald-300 bg-emerald-50 text-emerald-800 ${className}`}
        >
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 shrink-0" />
          <span>{isRTL ? 'نشط' : t('personnel.filters.statusActive')}</span>
        </span>
      );
    case 'inactif':
      return (
        <span
          className={`inline-flex items-center justify-center gap-1.5 px-2.5 py-0.5 text-xs font-semibold rounded-full border border-slate-300 bg-slate-100 text-slate-700 ${className}`}
        >
          <span className="w-1.5 h-1.5 rounded-full bg-slate-500 shrink-0" />
          <span>{isRTL ? 'غير نشط' : t('personnel.filters.statusInactive')}</span>
        </span>
      );
    case 'en_attente':
    default:
      return (
        <span
          className={`inline-flex items-center justify-center gap-1.5 px-2.5 py-0.5 text-xs font-semibold rounded-full border border-amber-300 bg-amber-50 text-amber-800 ${className}`}
        >
          <span className="w-1.5 h-1.5 rounded-full bg-amber-600 shrink-0" />
          <span>{isRTL ? 'في الانتظار' : t('personnel.filters.statusPending')}</span>
        </span>
      );
  }
};

export default PersonnelStatusBadge;
