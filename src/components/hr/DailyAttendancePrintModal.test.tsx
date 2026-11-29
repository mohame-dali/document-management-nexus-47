import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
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
    document.getElementById('daily-attendance-page-rule')?.remove();
    vi.restoreAllMocks();
  });

  it('renders localized Arabic official daily sheet in an isolated print portal and triggers window.print on click', () => {
    const printSpy = vi.spyOn(window, 'print').mockImplementation(() => {});

    const { unmount } = render(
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

    const printSheet = document.getElementById('daily-attendance-print-sheet');
    expect(printSheet).not.toBeNull();
    expect(printSheet?.parentElement).toBe(document.body);
    expect(printSheet).toHaveClass('hidden', 'print:block', 'bg-white');
    expect(printSheet).toHaveAttribute('dir', 'rtl');

    const dialog = document.querySelector('[data-daily-print-dialog="true"]');
    expect(dialog).toHaveClass('print:hidden');
    expect(dialog?.contains(printSheet!)).toBe(false);

    const pageStyle = document.getElementById('daily-attendance-page-rule');
    expect(pageStyle?.textContent).toContain('size: A4 portrait');

    const scoped = within(printSheet!);
    expect(scoped.getByText('ورقة الحضور اليومية للموظفين')).toBeInTheDocument();
    expect(scoped.getByText('المركز الوطني للتوثيق')).toBeInTheDocument();
    expect(scoped.getByText('مكتب المدير')).toBeInTheDocument();
    expect(scoped.getByText('رئيس المخبر')).toBeInTheDocument();
    expect(scoped.getByText('إجازة شهرية')).toBeInTheDocument();
    expect(scoped.getByText('متأخر (08:45)')).toBeInTheDocument();
    expect(scoped.getByText('رئيس مصلحة الموارد البشرية')).toBeInTheDocument();
    expect(scoped.getByText('تأشيرة المدير')).toBeInTheDocument();
    expect(scoped.getByText('الإمضاء')).toBeInTheDocument();
    expect(document.body.textContent).not.toContain('conge mensul');
    expect(document.body.textContent).not.toContain('bureau director');
    expect(document.body.textContent).not.toContain('chef labo');
    expect(document.body.classList.contains('daily-attendance-print-active')).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: /طباعة الآن/i }));
    expect(printSpy).toHaveBeenCalledTimes(1);

    unmount();
    expect(document.getElementById('daily-attendance-page-rule')).toBeNull();
    expect(document.body.classList.contains('daily-attendance-print-active')).toBe(false);
  });

  it('renders localized French official daily sheet in LTR inside the isolated print portal', () => {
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

    const printSheet = document.getElementById('daily-attendance-print-sheet');
    expect(printSheet).not.toBeNull();
    expect(printSheet).toHaveAttribute('dir', 'ltr');

    const scoped = within(printSheet!);
    expect(scoped.getByText('Fiche de Présence Journalière du Personnel')).toBeInTheDocument();
    expect(scoped.getByText('Bureau Directeur')).toBeInTheDocument();
    expect(scoped.getByText('Chef de laboratoire')).toBeInTheDocument();
    expect(scoped.getByText('Congé mensuel')).toBeInTheDocument();
    expect(scoped.getByText('En retard (08:45)')).toBeInTheDocument();
    expect(scoped.getByText('Chef de Service RH')).toBeInTheDocument();
    expect(scoped.getByText('Visa de la Direction')).toBeInTheDocument();
    expect(scoped.getByText('Signature')).toBeInTheDocument();
  });
});
