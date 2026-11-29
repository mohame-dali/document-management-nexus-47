import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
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
});
