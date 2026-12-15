import { getDepartmentLabel } from'@/utils/departmentLabels';
import { HrUiLanguage } from'@/utils/hrLocalization';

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

export type DepartmentColorKey ='rh'|'labo'|'direction'|'bo'|'qt'|'default';

export interface MessageDepartmentTheme {
  colorKey: DepartmentColorKey;
  label: string;
  pillClass: string;
  avatarBgClass: string;
  avatarRingClass: string;
  groupAvatarClass: string;
}

const extractDeptId = (val: unknown): string => {
  if (!val) return'';
  if (typeof val ==='object'&& val !== null) {
    if ('_id'in val && (val as { _id?: unknown })._id) {
      return String((val as { _id: unknown })._id);
    }
    return String(val.toString?.() ||'');
  }
  return String(val);
};

export function resolveDepartmentColorKey(
  department?: DepartmentInput | string | null,
  role?: string,
  settings?: DepartmentOrgSettings | null
): DepartmentColorKey {
  const deptId = typeof department ==='object'&& department !== null
    ? extractDeptId(department._id)
    : typeof department ==='string'
      ? department
      :'';

  if (settings && deptId) {
    if (deptId === extractDeptId(settings.rhDepartmentId)) return'rh';
    if (deptId === extractDeptId(settings.bureauDirecteurDepartmentId)) return'direction';
    if (deptId === extractDeptId(settings.bureauOrdreDepartmentId)) return'bo';
  }

  const rawName = (
    typeof department ==='object'&& department !== null
      ?`${department.code ||''} ${department.name ||''}`
      : typeof department ==='string'
        ? department
        :''
  )
    .toLowerCase()
    .trim();

  if (
    rawName.includes('rh') ||
    rawName.includes('ressources humaines') ||
    rawName.includes('موارد') ||
    rawName.includes('البشرية')
  ) {
    return'rh';
  }

  if (rawName.includes('labo') || rawName.includes('مخبر') || rawName.includes('مختبر')) {
    return'labo';
  }

  if (
    rawName.includes('direction') ||
    rawName.includes('directeur') ||
    rawName.includes('إدارة عامة') ||
    rawName.includes('المدير') ||
    role ==='Director'
  ) {
    return'direction';
  }

  if (
    rawName ==='bo'||
    rawName.includes('bureau d') ||
    rawName.includes('ordre') ||
    rawName.includes('مكتب الضبط') ||
    rawName.includes('التنسيق') ||
    role ==='AdminTuningDesk'
  ) {
    return'bo';
  }

  if (
    rawName ==='qt'||
    rawName.includes('qualit') ||
    rawName.includes('جودة')
  ) {
    return'qt';
  }

  return'default';
}

const THEME_MAP: Record<DepartmentColorKey, Omit<MessageDepartmentTheme,'colorKey'|'label'>> = {
  rh: {
    pillClass:'bg-blue-50 text-blue-700 border-blue-300',
    avatarBgClass:'bg-blue-100 text-blue-800 border-blue-200',
    avatarRingClass:'ring-2 ring-blue-200',
    groupAvatarClass:'bg-blue-600 text-white border-blue-700',
  },
  labo: {
    pillClass:'bg-emerald-50 text-emerald-700 border-emerald-300',
    avatarBgClass:'bg-emerald-100 text-emerald-800 border-emerald-200',
    avatarRingClass:'ring-2 ring-emerald-200',
    groupAvatarClass:'bg-emerald-600 text-white border-emerald-700',
  },
  direction: {
    pillClass:'bg-amber-50 text-amber-800 border-amber-300',
    avatarBgClass:'bg-amber-100 text-amber-900 border-amber-200',
    avatarRingClass:'ring-2 ring-amber-200',
    groupAvatarClass:'bg-amber-600 text-white border-amber-700',
  },
  bo: {
    pillClass:'bg-indigo-50 text-indigo-700 border-indigo-300',
    avatarBgClass:'bg-indigo-100 text-indigo-800 border-indigo-200',
    avatarRingClass:'ring-2 ring-indigo-200',
    groupAvatarClass:'bg-indigo-600 text-white border-indigo-700',
  },
  qt: {
    pillClass:'bg-teal-50 text-teal-700 border-teal-300',
    avatarBgClass:'bg-teal-100 text-teal-800 border-teal-200',
    avatarRingClass:'ring-2 ring-teal-200',
    groupAvatarClass:'bg-teal-600 text-white border-teal-700',
  },
  default: {
    pillClass:'bg-slate-100 text-slate-700 border-slate-300',
    avatarBgClass:'bg-slate-100 text-slate-800 border-slate-200',
    avatarRingClass:'ring-1 ring-slate-200',
    groupAvatarClass:'bg-blue-600 text-white border-blue-700',
  },
};

export function getMessageDepartmentTheme(
  department: DepartmentInput | string | null | undefined,
  role?: string,
  settings?: DepartmentOrgSettings | null,
  lang: HrUiLanguage ='ar'
): MessageDepartmentTheme {
  const colorKey = resolveDepartmentColorKey(department, role, settings);

  let label ='';
  if (department) {
    const resolved = getDepartmentLabel(department, settings, lang);
    if (resolved && resolved !=='—') {
      label = resolved;
    }
  }

  if (!label) {
    if (role ==='Director') {
      label = lang ==='ar'?'الإدارة العامة':'Direction Générale';
    } else if (role ==='AdminTuningDesk') {
      label = lang ==='ar'?'مكتب الضبط':"Bureau d'Ordre";
    } else if (role ==='Admin') {
      label = lang ==='ar'?'إدارة النظام':'Administration';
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
  fallback =''
): string {
  if (!user) return fallback;
  const full = [user.prenom?.trim(), user.nom?.trim()].filter(Boolean).join(' ');
  return full || user.username || fallback;
}
