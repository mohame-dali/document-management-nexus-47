import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { formatAuditSummary, getAuditActionMeta } from '@/utils/auditFormatter';
import AuditTable from './AuditTable';
import AuditTrailViewer from './AuditTrailViewer';
import type { AuditLog } from '@/services/auditService';

let mockLang: 'ar' | 'fr' = 'ar';
let mockRole: string = 'Admin';

vi.mock('@/i18n/useDirection', () => ({
  useDirection: () => ({
    lang: mockLang,
    isRTL: mockLang === 'ar',
    dir: mockLang === 'ar' ? 'rtl' : 'ltr',
  }),
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    currentUser: {
      id: 'u-admin',
      _id: 'u-admin',
      username: 'admin.sys',
      role: mockRole,
    },
  }),
}));

const mockGetAuditLogs = vi.fn();
const mockExportAuditLogs = vi.fn();
const mockGetUsers = vi.fn();

vi.mock('@/services/auditService', () => ({
  getAuditLogs: (...args: unknown[]) => mockGetAuditLogs(...args),
  exportAuditLogs: (...args: unknown[]) => mockExportAuditLogs(...args),
}));

vi.mock('@/services/userService', () => ({
  getUsers: (...args: unknown[]) => mockGetUsers(...args),
}));

vi.mock('sonner', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

const sampleLogs: AuditLog[] = [
  {
    _id: 'log-1',
    action: 'EMPTY_TRASH',
    entityType: 'trash',
    entityId: 'bulk',
    userId: '507f1f77bcf86cd799439011',
    userDetails: { username: 'admin.sys', role: 'Admin' },
    details: { incoming: 0, outgoing: 0, folder: 0, message: 9, totalFilesDeleted: 2 },
    createdAt: '2026-11-29T10:15:00.000Z',
    ipAddress: '127.0.0.1',
  },
  {
    _id: 'log-2',
    action: 'attendance_batch_save',
    entityType: 'Attendance',
    entityId: '2026-11-29',
    userId: '507f1f77bcf86cd799439022',
    userDetails: { username: 'rh.manager', role: 'AdminDepartment' },
    details: { date: '2026-11-29', count: 5 },
    createdAt: '2026-11-29T09:00:00.000Z',
    ipAddress: '10.0.0.12',
  },
  {
    _id: 'log-3',
    action: 'document_moved_to_folder',
    entityType: 'document',
    entityId: 'doc-999',
    userId: '507f1f77bcf86cd799439011',
    userDetails: { username: 'admin.sys', role: 'Admin' },
    details: { folderName: 'مراسلات المالية', subject: 'اعتماد الميزانية' },
    createdAt: '2026-11-29T08:30:00.000Z',
    ipAddress: '127.0.0.1',
  },
];

function createTestClient() {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false },
    },
  });
}

describe('auditFormatter', () => {
  it('formats EMPTY_TRASH, attendance_batch_save, LOGIN_FAILED, and balance changes into localized AR & FR summaries', () => {
    expect(
      formatAuditSummary(
        { action: 'EMPTY_TRASH', entityType: 'trash', details: { message: 9 } },
        'ar'
      )
    ).toBe('إفراغ سلة المحذوفات: 9 رسائل');

    expect(
      formatAuditSummary(
        { action: 'EMPTY_TRASH', entityType: 'trash', details: { message: 9 } },
        'fr'
      )
    ).toBe('Vidage de la corbeille : 9 messages');

    expect(
      formatAuditSummary(
        { action: 'attendance_batch_save', entityType: 'Attendance', details: { count: 5, date: '2026-11-29' } },
        'ar'
      )
    ).toBe('تسجيل حضور 5 موظفين ليوم 2026-11-29');

    expect(
      formatAuditSummary(
        {
          action: 'presence_settings_balance_change',
          entityType: 'PresenceSettings',
          details: { year: 2026, oldBalance: 45, newBalance: 48 },
        },
        'fr'
      )
    ).toBe('Solde annuel 2026 modifié : 45 → 48 j');

    expect(getAuditActionMeta('PERMANENT_DELETE').tone).toBe('danger');
    expect(getAuditActionMeta('attendance_batch_save').tone).toBe('success');
    expect(getAuditActionMeta('attendance_range_plan').labelAr).toBe('تخطيط إجازة / وضعية من التقويم السنوي');
    expect(getAuditActionMeta('attendance_range_plan').labelFr).toBe('Planification de congé / statut annuel');
    expect(getAuditActionMeta('attendance_range_clear').labelAr).toBe('إلغاء تخطيط من التقويم السنوي');
    expect(getAuditActionMeta('attendance_range_clear').labelFr).toBe('Suppression de planification annuelle');

    expect(
      formatAuditSummary(
        {
          action: 'attendance_range_plan',
          entityType: 'Attendance',
          details: { mode: 'batch_dates', count: 3, status: 'absent', reason: 'conge_annuel' },
        },
        'ar'
      )
    ).toContain('3 أيام محددة');
  });
});

describe('AuditTable', () => {
  beforeEach(() => {
    mockLang = 'ar';
  });

  it('renders human-readable summaries by default and toggles raw JSON details per row on demand', () => {
    render(<AuditTable auditLogs={sampleLogs} isLoading={false} />);

    // Human-readable summary is shown without raw JSON <pre> visible initially
    expect(screen.getByText(/إفراغ سلة المحذوفات: 9 رسائل/)).toBeInTheDocument();
    expect(screen.getByText(/تسجيل حضور 5 موظفين ليوم 2026-11-29/)).toBeInTheDocument();
    expect(screen.queryByText(/"totalFilesDeleted": 2/)).not.toBeInTheDocument();

    // Expand technical JSON details on first row
    const toggleButtons = screen.getAllByRole('button', { name: /عرض التفاصيل التقنية/i });
    fireEvent.click(toggleButtons[0]);

    expect(screen.getByText(/"totalFilesDeleted": 2/)).toBeInTheDocument();

    // Collapse back
    fireEvent.click(screen.getByRole('button', { name: /إخفاء التفاصيل التقنية/i }));
    expect(screen.queryByText(/"totalFilesDeleted": 2/)).not.toBeInTheDocument();
  });
});

describe('AuditTrailViewer', () => {
  beforeEach(() => {
    mockLang = 'ar';
    mockRole = 'Admin';
    mockGetAuditLogs.mockResolvedValue({
      success: true,
      data: sampleLogs,
      pagination: { current: 1, pages: 1, total: 3, limit: 50, hasNext: false, hasPrev: false },
    });
    mockGetUsers.mockResolvedValue([
      { _id: '507f1f77bcf86cd799439011', username: 'admin.sys', role: 'Admin' },
      { _id: '507f1f77bcf86cd799439022', username: 'rh.manager', role: 'AdminDepartment' },
    ]);
    mockExportAuditLogs.mockResolvedValue(new Blob(['csv'], { type: 'text/csv' }));
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it('renders interactive KPI stat cards, filters on click, supports searchable user dropdown, CSV export, and print', async () => {
    const printSpy = vi.spyOn(window, 'print').mockImplementation(() => {});
    const anchorClickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    const originalCreateObjectURL = window.URL.createObjectURL;
    const originalRevokeObjectURL = window.URL.revokeObjectURL;
    Object.defineProperty(window.URL, 'createObjectURL', {
      value: vi.fn(() => 'blob:mock'),
      writable: true,
      configurable: true,
    });
    Object.defineProperty(window.URL, 'revokeObjectURL', {
      value: vi.fn(),
      writable: true,
      configurable: true,
    });

    const client = createTestClient();
    render(
      <QueryClientProvider client={client}>
        <AuditTrailViewer />
      </QueryClientProvider>
    );

    await waitFor(() => {
      expect(screen.getByText(/إفراغ سلة المحذوفات: 9 رسائل/)).toBeInTheDocument();
    });

    // Click interactive KPI card for Document actions
    const docStatBtn = screen.getByRole('button', { name: /عمليات المستندات/i });
    fireEvent.click(docStatBtn);

    await waitFor(() => {
      expect(mockGetAuditLogs).toHaveBeenCalledWith(
        expect.objectContaining({ entityType: 'document', page: 1 })
      );
    });

    // Open searchable user selector and select rh.manager
    const userFilterTrigger = screen.getByRole('combobox', { name: /تصفية حسب المستخدم/i });
    fireEvent.click(userFilterTrigger);
    await waitFor(() => {
      expect(screen.getByPlaceholderText(/ابحث باسم المستخدم أو المعرّف/i)).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole('button', { name: /rh\.manager/i }));

    await waitFor(() => {
      expect(mockGetAuditLogs).toHaveBeenCalledWith(
        expect.objectContaining({ userId: '507f1f77bcf86cd799439022' })
      );
    });

    // Click CSV export button in header toolbar
    const csvBtn = screen.getByRole('button', { name: /تصدير CSV/i });
    await waitFor(() => {
      expect(csvBtn).not.toBeDisabled();
    });
    fireEvent.click(csvBtn);
    await waitFor(() => {
      expect(mockExportAuditLogs).toHaveBeenCalledWith('csv', expect.any(Object));
    });

    // Click Print button in header toolbar
    const printBtn = screen.getByRole('button', { name: /طباعة السجل/i });
    fireEvent.click(printBtn);
    expect(printSpy).toHaveBeenCalledTimes(1);

    Object.defineProperty(window.URL, 'createObjectURL', {
      value: originalCreateObjectURL,
      writable: true,
      configurable: true,
    });
    Object.defineProperty(window.URL, 'revokeObjectURL', {
      value: originalRevokeObjectURL,
      writable: true,
      configurable: true,
    });
    anchorClickSpy.mockRestore();
    printSpy.mockRestore();
  });
});
