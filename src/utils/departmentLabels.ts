import { HrUiLanguage, localizeDepartmentName } from '@/utils/hrLocalization';

/**
 * Maps department IDs to their localized labels based on
 * OrganizationSettings roles and HR localization dictionary.
 */

interface DepartmentLike {
  _id?: string | { toString(): string };
  name?: string;
}

interface OrgSettingsLike {
  bureauOrdreDepartmentId?: string | { toString(): string; _id?: string } | null;
  bureauDirecteurDepartmentId?: string | { toString(): string; _id?: string } | null;
  rhDepartmentId?: string | { toString(): string; _id?: string } | null;
}

const extractId = (val: unknown): string => {
  if (!val) return '';
  if (typeof val === 'object' && val !== null) {
    if ('_id' in val && (val as { _id?: unknown })._id) {
      return String((val as { _id: unknown })._id);
    }
    return String(val.toString?.() || '');
  }
  return String(val);
};

/**
 * Get the localized label for a department.
 * Priority:
 *   1. If department is BO → "مكتب الضبط" / "Bureau d'Ordre"
 *   2. If department is Direction → "الإدارة العامة" / "Direction Générale"
 *   3. If department is RH → "الموارد البشرية" / "Ressources Humaines"
 *   4. Otherwise → localizeDepartmentName(dept.name, lang)
 */
export function getDepartmentLabel(
  department: DepartmentLike | string | null | undefined,
  settings: OrgSettingsLike | null | undefined,
  lang: HrUiLanguage = 'ar'
): string {
  if (!department) return '—';

  // If department is just an ID string without name
  if (typeof department === 'string') {
    const id = department.toString();
    if (settings) {
      if (id === extractId(settings.bureauOrdreDepartmentId)) {
        return lang === 'ar' ? 'مكتب الضبط' : "Bureau d'Ordre";
      }
      if (id === extractId(settings.bureauDirecteurDepartmentId)) {
        return lang === 'ar' ? 'الإدارة العامة' : 'Direction Générale';
      }
      if (id === extractId(settings.rhDepartmentId)) {
        return lang === 'ar' ? 'الموارد البشرية' : 'Ressources Humaines';
      }
    }
    return localizeDepartmentName(department, lang) || department;
  }

  const id = extractId(department._id);
  const rawName = department.name || '';

  if (settings) {
    if (id && id === extractId(settings.bureauOrdreDepartmentId)) {
      return lang === 'ar' ? 'مكتب الضبط' : "Bureau d'Ordre";
    }
    if (id && id === extractId(settings.bureauDirecteurDepartmentId)) {
      return lang === 'ar' ? 'الإدارة العامة' : 'Direction Générale';
    }
    if (id && id === extractId(settings.rhDepartmentId)) {
      return lang === 'ar' ? 'الموارد البشرية' : 'Ressources Humaines';
    }
  }

  return localizeDepartmentName(rawName, lang) || '—';
}
