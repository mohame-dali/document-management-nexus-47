import { Department } from '@/types';
import { isBureauDirecteurDepartment, isBureauOrdreDepartment } from '@/utils/departmentScope';

export interface DistributableDepartmentOptions {
  includeDirector?: boolean;
}

/**
 * Filter departments available for document distribution.
 * Excludes :
 *   - BO department (the distributor / bureauOrdreDepartmentId)
 *   - Direction department (unless options.includeDirector === true for incoming mail)
 *
 * Keeps :
 *   - RH, LABO, QT, PMI, and all other operational departments
 */
export function getDistributableDepartments(
  allDepartments: Department[] | null | undefined,
  settings?: {
    bureauOrdreDepartmentId?: string | { _id?: string } | { toString(): string } | null;
    bureauDirecteurDepartmentId?: string | { _id?: string } | { toString(): string } | null;
  } | null,
  options: DistributableDepartmentOptions = {}
): Department[] {
  if (!allDepartments || !Array.isArray(allDepartments)) {
    return [];
  }

  const includeDirector = Boolean(options.includeDirector);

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

  const boId = extractId(settings?.bureauOrdreDepartmentId);
  const dirId = extractId(settings?.bureauDirecteurDepartmentId);

  return allDepartments.filter((dept) => {
    if (isBureauOrdreDepartment(dept, boId || null)) return false;
    if (!includeDirector && isBureauDirecteurDepartment(dept, dirId || null)) return false;
    return true;
  });
}
