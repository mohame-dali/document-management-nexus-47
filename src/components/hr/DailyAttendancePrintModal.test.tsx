import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import {
  DailyAttendancePrintModal,
  DailyPrintableAttendanceRow,
} from './DailyAttendancePrintModal';

const sampleRows: DailyPrintableAttendanceRow[] = [
  {
    personnel: {
      _id: 'p1',
      nom: 'Ben Ali',
      prenom: 'Sami',
      cin: '09123456',
      poste: 'chef labo',
      activeDepartment: { _id: 'd1', name: 'bureau director' },
    },
    statut: 'absent',
    motif: 'conge mensul',
    heureArrivee: '',
    detailsMotif: { commentaire: 'Autorisation signée' },
  },
  {
    personnel: {
      _id: 'p2',
      nom: 'Trabelsi',
      prenom: 'Amira',
      cin: '08765432',
      poste: 'Directeur',
      activeDepartment: { _id: 'd2', name: 'RH' },
    },
    statut: 'present',
    motif: '',
    heureArrivee: '08:45',
    detailsMotif: {},
  },
];

const mockGetRowPillMode = (row: DailyPrintableAttendanceRow) => {
  if (row.statut === 'present') {
    return row.heureArrivee ? 'late' : 'present';
  }
  return 'leave_mission';
};

describe('DailyAttendancePrintModal', () => {
  afterEach(() => {
    document.body.classList.remove('daily-attendance-print-active');
    vi.restoreAllMocks();
  });

  it('renders localized Arabic official daily sheet and triggers window.print on click', () => {
    const printSpy = vi.spyOn(window, 'print').mockImplementation(() => {});

    render(
      <DailyAttendancePrintModal
        open={true}
        onOpenChange={() => {}}
        selectedDate="2026-11-28"
        departmentLabel="جميع الأقسام والمصالح"
        organization={{
          nomAdministration: 'المركز الوطني للتوثيق',
          logoAdministration: '',
          rhDepartmentId: null,
          bureauDirecteurDepartmentId: null,
          bureauOrdreDepartmentId: null,
        }}
        rows={sampleRows}
        summary={{ total: 2, presents: 0, lates: 1, absents: 0, leaveMissions: 1 }}
        leaveReasons={[]}
        language="ar"
        getRowPillMode={mockGetRowPillMode}
      />
    );

    expect(screen.getByText('ورقة الحضور اليومية للموظفين')).toBeInTheDocument();
    expect(screen.getByText('المركز الوطني للتوثيق')).toBeInTheDocument();
    expect(screen.getByText('مكتب المدير')).toBeInTheDocument();
    expect(screen.getByText('رئيس المخبر')).toBeInTheDocument();
    expect(screen.getByText('إجازة شهرية')).toBeInTheDocument();
    expect(screen.getByText('متأخر (08:45)')).toBeInTheDocument();
    expect(screen.getByText('رئيس مصلحة الموارد البشرية')).toBeInTheDocument();
    expect(screen.getByText('تأشيرة المدير')).toBeInTheDocument();
    expect(screen.getByText('الإمضاء')).toBeInTheDocument();
    expect(document.body.textContent).not.toContain('conge mensul');
    expect(document.body.textContent).not.toContain('bureau director');
    expect(document.body.textContent).not.toContain('chef labo');
    expect(document.body.classList.contains('daily-attendance-print-active')).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: /طباعة الآن/i }));
    expect(printSpy).toHaveBeenCalledTimes(1);
  });

  it('renders localized French official daily sheet in LTR', () => {
    render(
      <DailyAttendancePrintModal
        open={true}
        onOpenChange={() => {}}
        selectedDate="2026-11-28"
        departmentLabel="Tous les départements"
        organization={{
          nomAdministration: 'Centre National',
          logoAdministration: '',
          rhDepartmentId: null,
          bureauDirecteurDepartmentId: null,
          bureauOrdreDepartmentId: null,
        }}
        rows={sampleRows}
        summary={{ total: 2, presents: 0, lates: 1, absents: 0, leaveMissions: 1 }}
        leaveReasons={[]}
        language="fr"
        getRowPillMode={mockGetRowPillMode}
      />
    );

    expect(screen.getByText('Fiche de Présence Journalière du Personnel')).toBeInTheDocument();
    expect(screen.getByText('Bureau Directeur')).toBeInTheDocument();
    expect(screen.getByText('Chef de laboratoire')).toBeInTheDocument();
    expect(screen.getByText('Congé mensuel')).toBeInTheDocument();
    expect(screen.getByText('En retard (08:45)')).toBeInTheDocument();
    expect(screen.getByText('Chef de Service RH')).toBeInTheDocument();
    expect(screen.getByText('Visa de la Direction')).toBeInTheDocument();
    expect(screen.getByText('Signature')).toBeInTheDocument();
  });
});
