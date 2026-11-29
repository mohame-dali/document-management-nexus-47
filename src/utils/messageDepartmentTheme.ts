import { getDepartmentLabel } from '@/utils/departmentLabels';
import { HrUiLanguage } from '@/utils/hrLocalization';

export interface DepartmentOrgSettings {
  bureauOrdreDepartmentId?: string | { toString(): string; _id?: string } | null;
  bureauDirecteurDepartmentId?: string | { toString(): string; _id?: string } | null;
  rhDepartmentId?: string | { toString(): string; _id?: string } | null;
}

export interface DepartmentInput {
  _id?: string | { toString(): string };
  name?: string;
  code?: string;
}

export type DepartmentColorKey = 'rh' | 'labo' | 'direction' | 'bo' | 'qt' | 'default';

export interface MessageDepartmentTheme {
  colorKey: DepartmentColorKey;
  label: string;
  pillClass: string;
  avatarBgClass: string;
  avatarRingClass: string;
  groupAvatarClass: string;
}

const extractDeptId = (val: unknown): string => {
  if (!val) return '';
  if (typeof val === 'object' && val !== null) {
    if ('_id' in val && (val as { _id?: unknown })._id) {
      return String((val as { _id: unknown })._id);
    }
    return String(val.toString?.() || '');
  }
  return String(val);
};

export function resolveDepartmentColorKey(
  department?: DepartmentInput | string | null,
  role?: string,
  settings?: DepartmentOrgSettings | null
): DepartmentColorKey {
  const deptId = typeof department === 'object' && department !== null
    ? extractDeptId(department._id)
    : typeof department === 'string'
      ? department
      : '';

  if (settings && deptId) {
    if (deptId === extractDeptId(settings.rhDepartmentId)) return 'rh';
    if (deptId === extractDeptId(settings.bureauDirecteurDepartmentId)) return 'direction';
    if (deptId === extractDeptId(settings.bureauOrdreDepartmentId)) return 'bo';
  }

  const rawName = (
    typeof department === 'object' && department !== null
      ? `${department.code || ''} ${department.name || ''}`
      : typeof department === 'string'
        ? department
        : ''
  )
    .toLowerCase()
    .trim();

  if (
    rawName.includes('rh') ||
    rawName.includes('ressources humaines') ||
    rawName.includes('موارد') ||
    rawName.includes('البشرية')
  ) {
    return 'rh';
  }

  if (rawName.includes('labo') || rawName.includes('مخبر') || rawName.includes('مختبر')) {
    return 'labo';
  }

  if (
    rawName.includes('direction') ||
    rawName.includes('directeur') ||
    rawName.includes('إدارة عامة') ||
    rawName.includes('المدير') ||
    role === 'Director'
  ) {
    return 'direction';
  }

  if (
    rawName === 'bo' ||
    rawName.includes('bureau d') ||
    rawName.includes('ordre') ||
    rawName.includes('مكتب الضبط') ||
    rawName.includes('التنسيق') ||
    role === 'AdminTuningDesk'
  ) {
    return 'bo';
  }

  if (
    rawName === 'qt' ||
    rawName.includes('qualit') ||
    rawName.includes('جودة')
  ) {
    return 'qt';
  }

  return 'default';
}

const THEME_MAP: Record<DepartmentColorKey, Omit<MessageDepartmentTheme, 'colorKey' | 'label'>> = {
  rh: {
    pillClass: 'bg-blue-50 text-blue-700 border-blue-200/80 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800/60',
    avatarBgClass: 'bg-blue-100 text-blue-800 border-blue-200 dark:bg-blue-950/80 dark:text-blue-200 dark:border-blue-800',
    avatarRingClass: 'ring-2 ring-blue-200 dark:ring-blue-800/80',
    groupAvatarClass: 'bg-blue-600 text-white border-blue-700 dark:bg-blue-700 dark:border-blue-600',
  },
  labo: {
    pillClass: 'bg-emerald-50 text-emerald-700 border-emerald-200/80 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800/60',
    avatarBgClass: 'bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-950/80 dark:text-emerald-200 dark:border-emerald-800',
    avatarRingClass: 'ring-2 ring-emerald-200 dark:ring-emerald-800/80',
    groupAvatarClass: 'bg-emerald-600 text-white border-emerald-700 dark:bg-emerald-700 dark:border-emerald-600',
  },
  direction: {
    pillClass: 'bg-amber-50 text-amber-800 border-amber-200/80 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800/60',
    avatarBgClass: 'bg-amber-100 text-amber-900 border-amber-200 dark:bg-amber-950/80 dark:text-amber-200 dark:border-amber-800',
    avatarRingClass: 'ring-2 ring-amber-200 dark:ring-amber-800/80',
    groupAvatarClass: 'bg-amber-600 text-white border-amber-700 dark:bg-amber-700 dark:border-amber-600',
  },
  bo: {
    pillClass: 'bg-indigo-50 text-indigo-700 border-indigo-200/80 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800/60',
    avatarBgClass: 'bg-indigo-100 text-indigo-800 border-indigo-200 dark:bg-indigo-950/80 dark:text-indigo-200 dark:border-indigo-800',
    avatarRingClass: 'ring-2 ring-indigo-200 dark:ring-indigo-800/80',
    groupAvatarClass: 'bg-indigo-600 text-white border-indigo-700 dark:bg-indigo-700 dark:border-indigo-600',
  },
  qt: {
    pillClass: 'bg-teal-50 text-teal-700 border-teal-200/80 dark:bg-teal-950/60 dark:text-teal-300 dark:border-teal-800/60',
    avatarBgClass: 'bg-teal-100 text-teal-800 border-teal-200 dark:bg-teal-950/80 dark:text-teal-200 dark:border-teal-800',
    avatarRingClass: 'ring-2 ring-teal-200 dark:ring-teal-800/80',
    groupAvatarClass: 'bg-teal-600 text-white border-teal-700 dark:bg-teal-700 dark:border-teal-600',
  },
  default: {
    pillClass: 'bg-slate-100 text-slate-700 border-slate-200/80 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
    avatarBgClass: 'bg-slate-100 text-slate-800 border-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700',
    avatarRingClass: 'ring-1 ring-slate-200 dark:ring-slate-700',
    groupAvatarClass: 'bg-blue-600 text-white border-blue-700 dark:bg-blue-700 dark:border-blue-600',
  },
};

export function getMessageDepartmentTheme(
  department: DepartmentInput | string | null | undefined,
  role?: string,
  settings?: DepartmentOrgSettings | null,
  lang: HrUiLanguage = 'ar'
): MessageDepartmentTheme {
  const colorKey = resolveDepartmentColorKey(department, role, settings);

  let label = '';
  if (department) {
    const resolved = getDepartmentLabel(department, settings, lang);
    if (resolved && resolved !== '—') {
      label = resolved;
    }
  }

  if (!label) {
    if (role === 'Director') {
      label = lang === 'ar' ? 'الإدارة العامة' : 'Direction Générale';
    } else if (role === 'AdminTuningDesk') {
      label = lang === 'ar' ? 'مكتب الضبط' : "Bureau d'Ordre";
    } else if (role === 'Admin') {
      label = lang === 'ar' ? 'إدارة النظام' : 'Administration';
    }
  }

  return {
    colorKey,
    label,
    ...THEME_MAP[colorKey],
  };
}

export function getMessagingUserDisplayName(
  user?: {
    prenom?: string;
    nom?: string;
    username?: string;
  } | null,
  fallback = ''
): string {
  if (!user) return fallback;
  const full = [user.prenom?.trim(), user.nom?.trim()].filter(Boolean).join(' ');
  return full || user.username || fallback;
}
