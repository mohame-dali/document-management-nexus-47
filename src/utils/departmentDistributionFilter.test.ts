import { describe, it, expect } from 'vitest';
import { getDistributableDepartments } from './departmentDistributionFilter';
import { isBureauDirecteurDepartment, isBureauOrdreDepartment } from './departmentScope';
import type { Department } from '@/types';

const departments: Department[] = [
  { _id: 'dept-bo', name: 'BO1', code: 'BO', description: "Bureau d'Ordre", isActive: true, createdAt: '', updatedAt: '' },
  { _id: 'dept-dir', name: 'bureau director', code: 'DIR', description: 'Direction Générale', isActive: true, createdAt: '', updatedAt: '' },
  { _id: 'dept-rh', name: 'RH', code: 'RH', description: 'Ressources Humaines', isActive: true, createdAt: '', updatedAt: '' },
  { _id: 'dept-labo', name: 'LABO', code: 'LABO', description: 'Laboratoire', isActive: true, createdAt: '', updatedAt: '' },
  { _id: 'dept-qt', name: 'QT', code: 'QT', description: 'Qualité', isActive: true, createdAt: '', updatedAt: '' },
  { _id: 'dept-mat', name: 'materils', code: 'MAT', description: 'Matériels', isActive: true, createdAt: '', updatedAt: '' },
];

const orgSettings = {
  bureauOrdreDepartmentId: 'dept-bo',
  bureauDirecteurDepartmentId: 'dept-dir',
};

describe('getDistributableDepartments & bureau director visibility', () => {
  it('excludes both BO and bureau director by default (for outgoing mail)', () => {
    const result = getDistributableDepartments(departments, orgSettings);
    expect(result.map((d) => d._id)).toEqual(['dept-rh', 'dept-labo', 'dept-qt', 'dept-mat']);
  });

  it('includes bureau director and excludes BO when includeDirector is true (for incoming mail)', () => {
    const result = getDistributableDepartments(departments, orgSettings, { includeDirector: true });
    expect(result.map((d) => d._id)).toEqual([
      'dept-dir',
      'dept-rh',
      'dept-labo',
      'dept-qt',
      'dept-mat',
    ]);
  });

  it('still excludes BO and includes bureau director when organization settings are not configured yet', () => {
    const result = getDistributableDepartments(departments, null, { includeDirector: true });
    expect(result.map((d) => d._id)).toEqual([
      'dept-dir',
      'dept-rh',
      'dept-labo',
      'dept-qt',
      'dept-mat',
    ]);
  });

  it('recognizes English, French, and Arabic naming variants for bureau director and BO1', () => {
    expect(isBureauDirecteurDepartment({ _id: '1', name: 'bureau director' })).toBe(true);
    expect(isBureauDirecteurDepartment({ _id: '2', name: 'مكتب المدير' })).toBe(true);
    expect(isBureauDirecteurDepartment({ _id: '3', name: 'Bureau du Directeur', code: 'BD' })).toBe(true);
    expect(isBureauDirecteurDepartment({ _id: '4', name: 'RH', code: 'RH' })).toBe(false);

    expect(isBureauOrdreDepartment({ _id: '5', name: 'BO1', code: 'BO1' })).toBe(true);
    expect(isBureauOrdreDepartment({ _id: '6', name: 'مكتب الضبط' })).toBe(true);
    expect(isBureauOrdreDepartment({ _id: '7', name: 'LABO', code: 'LABO' })).toBe(false);
  });
});
