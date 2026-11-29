import { describe, it, expect } from 'vitest';
import {
  localizeDepartmentName,
  localizeLeaveReason,
  localizeMonthName,
  localizeRoleOrPoste,
} from './hrLocalization';

describe('hrLocalization', () => {
  it('translates raw French keys and typos in leave reasons cleanly to Arabic and French', () => {
    expect(localizeLeaveReason('conge mensul', undefined, 'ar')).toBe('إجازة شهرية');
    expect(localizeLeaveReason('conge mensul', undefined, 'fr')).toBe('Congé mensuel');
    expect(localizeLeaveReason('conge_annuel', undefined, 'ar')).toBe('عطلة سنوية');
    expect(localizeLeaveReason('conge_annuel', undefined, 'fr')).toBe('Congé annuel');
    expect(
      localizeLeaveReason('conge_mensuel', { labelAr: 'conge mensul', labelFr: 'conge mensul' }, 'ar')
    ).toBe('إجازة شهرية');
    expect(
      localizeLeaveReason('conge_maladie', { labelAr: 'عطلة مرضية', labelFr: 'Congé maladie' }, 'ar')
    ).toBe('عطلة مرضية');
  });

  it('translates raw department keys cleanly to Arabic and French', () => {
    expect(localizeDepartmentName('bureau director', 'ar')).toBe('مكتب المدير');
    expect(localizeDepartmentName('bureau director', 'fr')).toBe('Bureau Directeur');
    expect(localizeDepartmentName('RH', 'ar')).toBe('الموارد البشرية');
    expect(localizeDepartmentName('RH', 'fr')).toBe('Ressources Humaines');
    expect(localizeDepartmentName('BO', 'ar')).toBe('مكتب الضبط');
  });

  it('translates raw job titles and role keys cleanly to Arabic and French', () => {
    expect(localizeRoleOrPoste('chef labo', 'ar')).toBe('رئيس المخبر');
    expect(localizeRoleOrPoste('chef labo', 'fr')).toBe('Chef de laboratoire');
    expect(localizeRoleOrPoste('Directeur', 'ar')).toBe('المدير');
    expect(localizeRoleOrPoste('Directeur', 'fr')).toBe('Directeur');
  });

  it('localizes numeric and string month names cleanly', () => {
    expect(localizeMonthName(11, 'ar')).toBe('نوفمبر');
    expect(localizeMonthName(11, 'fr')).toBe('Novembre');
    expect(localizeMonthName('janvier', 'ar')).toBe('جانفي');
    expect(localizeMonthName('fevrier', 'fr')).toBe('Février');
  });
});
