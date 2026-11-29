import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { classifyAttendanceDay, EmployeeYearCalendarGrid } from './EmployeeYearCalendarGrid';
import { EmployeeAnnualCalendarPage } from '@/pages/hr/EmployeeAnnualCalendarPage';
import * as personnelApi from '@/services/hr/personnelApi';

vi.mock('@/i18n/useDirection', () => ({
  useDirection: () => ({ dir: 'rtl', isRTL: true }),
}));

vi.mock('@/services/hr/personnelApi', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/hr/personnelApi')>();
  return {
    ...actual,
    getPersonnelAnnualCalendar: vi.fn(),
    getOrganizationSettings: vi.fn(),
    planPersonnelLeaveRange: vi.fn(),
    clearPersonnelLeaveRange: vi.fn(),
  };
});

describe('Employee Annual Calendar & Leave Planner', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    if (typeof globalThis.ResizeObserver === 'undefined') {
      globalThis.ResizeObserver = class ResizeObserver {
        observe() {}
        unobserve() {}
        disconnect() {}
      };
    }
  });

  it('classifies attendance records, weekends, and holidays accurately', () => {
    expect(classifyAttendanceDay(undefined, false, false)).toBe('unrecorded');
    expect(classifyAttendanceDay(undefined, true, false)).toBe('weekend');
    expect(classifyAttendanceDay(undefined, false, true)).toBe('holiday');
    expect(
      classifyAttendanceDay(
        { _id: '1', personnelId: 'p1', date: '2026-04-01', statut: 'present', impacteSolde: false },
        false,
        false
      )
    ).toBe('present');
    expect(
      classifyAttendanceDay(
        {
          _id: '2',
          personnelId: 'p1',
          date: '2026-04-02',
          statut: 'present',
          heureArrivee: '08:45',
          impacteSolde: false,
        },
        false,
        false
      )
    ).toBe('late');
    expect(
      classifyAttendanceDay(
        {
          _id: '3',
          personnelId: 'p1',
          date: '2026-04-03',
          statut: 'absent',
          motif: 'conge_mensuel',
          impacteSolde: true,
        },
        false,
        false
      )
    ).toBe('leave_monthly');
    expect(
      classifyAttendanceDay(
        {
          _id: '4',
          personnelId: 'p1',
          date: '2026-04-06',
          statut: 'absent',
          motif: 'mission',
          impacteSolde: false,
        },
        false,
        false
      )
    ).toBe('mission');
    expect(
      classifyAttendanceDay(
        {
          _id: '5',
          personnelId: 'p1',
          date: '2026-04-07',
          statut: 'absent',
          motif: 'absence_injustifiee',
          impacteSolde: true,
        },
        false,
        false
      )
    ).toBe('absent');
  });

  it('renders all 12 months and triggers day click selection', () => {
    const onDayClick = vi.fn();
    render(
      <EmployeeYearCalendarGrid
        year={2026}
        records={[]}
        leaveReasons={[]}
        weekendDays={[0, 6]}
        holidays={[]}
        anchorDate={null}
        hoverDate={null}
        onHoverDate={() => {}}
        onDayClick={onDayClick}
      />
    );

    expect(screen.getByText('جانفي')).toBeTruthy();
    expect(screen.getByText('ديسمبر')).toBeTruthy();

    const dayButtons = screen.getAllByRole('button', { name: '15' });
    expect(dayButtons.length).toBe(12);
    fireEvent.click(dayButtons[0]);
    expect(onDayClick).toHaveBeenCalledWith('2026-01-15');
  });

  it('loads and displays employee KPI summary and opens planning modal', async () => {
    vi.mocked(personnelApi.getOrganizationSettings).mockResolvedValue({
      nomAdministration: 'المعهد الوطني',
    });
    vi.mocked(personnelApi.getPersonnelAnnualCalendar).mockResolvedValue({
      personnel: {
        _id: 'emp-1',
        nom: 'بن علي',
        prenom: 'سامي',
        matricule: 'M-100',
        cin: '01234567',
        poste: 'technicien',
        statut: 'actif',
        activeDepartment: { _id: 'dept-1', name: 'LABO', code: 'LABO' },
      },
      year: 2026,
      settings: {
        annee: 2026,
        soldeAnnuelDefaut: 45,
        motifsDeductibles: ['conge_annuel', 'conge_mensuel'],
        joursWeekend: [0, 6],
        joursFeries: [],
      },
      leaveReasons: [],
      summary: {
        totalDays: 45,
        usedDays: 3,
        plannedDays: 2,
        remainingDays: 40,
        presentDays: 120,
        lateDays: 1,
        missionDays: 4,
        serviceDays: 0,
        formationDays: 0,
        absentDays: 9,
        byMotif: { conge_mensuel: 2, conge_annuel: 3, mission: 4 },
      },
      records: [],
    });

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={['/dashboard/hr/personnel/emp-1/calendar']}>
          <Routes>
            <Route
              path="/dashboard/hr/personnel/:id/calendar"
              element={<EmployeeAnnualCalendarPage />}
            />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    );

    await waitFor(() => {
      expect(screen.getAllByText('بن علي سامي').length).toBeGreaterThan(0);
    });

    expect(screen.getByText('45')).toBeTruthy();
    expect(screen.getByText('40')).toBeTruthy();
    expect(screen.getByText('124')).toBeTruthy();
    expect(screen.getAllByText('المخبر').length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole('button', { name: /تخطيط إجازة \/ مهمة/ }));
    await waitFor(() => {
      expect(screen.getByText('تخطيط إجازة أو وضعية عمل')).toBeTruthy();
    });
  });

  it('supports direct multi-day checkbox selection mode and floating bottom action bar', async () => {
    const year = new Date().getFullYear();
    vi.mocked(personnelApi.getOrganizationSettings).mockResolvedValue({
      nomAdministration: 'المعهد الوطني',
    });
    vi.mocked(personnelApi.getPersonnelAnnualCalendar).mockResolvedValue({
      personnel: {
        _id: 'emp-1',
        nom: 'بن علي',
        prenom: 'سامي',
        matricule: 'M-100',
        cin: '01234567',
        poste: 'technicien',
        statut: 'actif',
        activeDepartment: { _id: 'dept-1', name: 'LABO', code: 'LABO' },
      },
      year,
      settings: {
        annee: year,
        soldeAnnuelDefaut: 45,
        motifsDeductibles: ['conge_annuel', 'conge_mensuel'],
        joursWeekend: [0, 6],
        joursFeries: [],
      },
      leaveReasons: [],
      summary: {
        totalDays: 45,
        usedDays: 0,
        plannedDays: 0,
        remainingDays: 45,
        presentDays: 0,
        lateDays: 0,
        missionDays: 0,
        serviceDays: 0,
        formationDays: 0,
        absentDays: 0,
        byMotif: {},
      },
      records: [],
    });
    vi.mocked(personnelApi.planPersonnelLeaveRange).mockResolvedValue({
      success: true,
      count: 2,
      skippedCount: 0,
      savedDates: [`${year}-01-15`, `${year}-03-10`],
    });
    vi.mocked(personnelApi.clearPersonnelLeaveRange).mockResolvedValue({
      success: true,
      deletedCount: 1,
    });

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={['/dashboard/hr/personnel/emp-1/calendar']}>
          <Routes>
            <Route
              path="/dashboard/hr/personnel/:id/calendar"
              element={<EmployeeAnnualCalendarPage />}
            />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    );

    const modeLabel = await screen.findByText('تحديد أيام مباشرة');
    const modeBtn = modeLabel.closest('button') as HTMLButtonElement;
    fireEvent.click(modeBtn);
    expect(modeBtn).toHaveAttribute('aria-pressed', 'true');

    const day1 = document.querySelector(`button[data-date="${year}-01-15"]`) as HTMLButtonElement;
    const day2 = document.querySelector(`button[data-date="${year}-03-10"]`) as HTMLButtonElement;
    expect(day1).toBeTruthy();
    expect(day2).toBeTruthy();

    fireEvent.click(day1);
    fireEvent.click(day2);

    expect(day1).toHaveAttribute('data-selected', 'true');
    expect(day2).toHaveAttribute('data-selected', 'true');
    expect(day1.className).toContain('ring-blue-600');
    expect(day1.className).toContain('bg-blue-50');
    expect(screen.getByText('تم تحديد 2 أيام')).toBeTruthy();

    const actionBar = screen.getByRole('region', { name: 'شريط الإجراءات السريعة للأيام المحددة' });
    const noteInput = within(actionBar).getByLabelText('ملاحظة اختيارية للأيام المحددة');
    fireEvent.change(noteInput, { target: { value: 'موافقة رئيس المصلحة' } });

    fireEvent.click(within(actionBar).getByText('إجازة شهرية').closest('button') as HTMLButtonElement);

    await waitFor(() => {
      expect(personnelApi.planPersonnelLeaveRange).toHaveBeenCalledWith('emp-1', {
        dates: [`${year}-01-15`, `${year}-03-10`],
        status: 'leave',
        reason: 'conge_mensuel',
        leaveReasonId: null,
        skipWeekends: false,
        note: 'موافقة رئيس المصلحة',
        detailsMotif: { commentaire: 'موافقة رئيس المصلحة' },
      });
    });

    await waitFor(() => {
      expect(screen.queryByText('تم تحديد 2 أيام')).toBeNull();
    });

    // Re-select a day and test batch clear + clear selection control
    fireEvent.click(day1);
    expect(screen.getByText('تم تحديد 1 أيام')).toBeTruthy();
    const actionBar2 = screen.getByRole('region', { name: 'شريط الإجراءات السريعة للأيام المحددة' });
    fireEvent.click(within(actionBar2).getByText('إلغاء التخطيط').closest('button') as HTMLButtonElement);

    await waitFor(() => {
      expect(personnelApi.clearPersonnelLeaveRange).toHaveBeenCalledWith('emp-1', [`${year}-01-15`]);
    });
  }, 15000);
});
