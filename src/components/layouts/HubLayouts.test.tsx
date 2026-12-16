import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { OrganizationHubLayout, AdminHubLayout, MailHubLayout } from './HubLayouts';

const mockUseAuth = vi.fn();
const mockGetOrganizationSettings = vi.fn();

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => mockUseAuth(),
}));

vi.mock('@/contexts/LanguageProvider', () => ({
  useLanguage: () => ({
    language: 'fr',
    setLanguage: vi.fn(),
    t: (key: string) => key,
  }),
}));

vi.mock('@/i18n/useDirection', () => ({
  useDirection: () => ({ dir: 'fr', isRTL: false }),
}));

vi.mock('@/hooks/useHubBadges', () => ({
  useHubBadges: () => ({ unreadMessages: 0, pendingIncoming: 2 }),
}));

vi.mock('@/services/hr/personnelApi', () => ({
  getOrganizationSettings: () => mockGetOrganizationSettings(),
}));

function renderWithHub(element: React.ReactNode, initialEntry: string) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[initialEntry]}>
        <Routes>
          <Route path="*" element={element} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

describe('HubLayouts Completeness & RBAC', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetOrganizationSettings.mockResolvedValue({ rhDepartmentId: 'dept-rh' });
  });

  it('OrganizationHubLayout exposes only the 5 admin tabs to Admin and hides templates, chart, and document options', async () => {
    mockUseAuth.mockReturnValue({
      currentUser: { _id: 'u1', role: 'Admin' },
    });

    renderWithHub(<OrganizationHubLayout />, '/dashboard/organization/settings');

    await waitFor(() => {
      expect(screen.getByText('sidebar.manageUsers')).toBeInTheDocument();
      expect(screen.getByText('sidebar.manageDepartments')).toBeInTheDocument();
      expect(screen.getByText('organizationHub.tabSettings')).toBeInTheDocument();
      expect(screen.getByText('sidebar.auditJournal')).toBeInTheDocument();
      expect(screen.getByText('sidebar.setupGuide')).toBeInTheDocument();
      expect(screen.getByText('Import depuis Access')).toBeInTheDocument();
    });

    expect(screen.getAllByRole('tab')).toHaveLength(6);
    expect(screen.queryByText('organizationHub.tabTemplates')).not.toBeInTheDocument();
    expect(screen.queryByText('organizationHub.tabChart')).not.toBeInTheDocument();
    expect(screen.queryByText('sidebar.numberingOptions')).not.toBeInTheDocument();
  });

  it('OrganizationHubLayout preserves templates, chart, and document options for RH Manager, Director, and AdminTuningDesk', async () => {
    mockUseAuth.mockReturnValue({
      currentUser: {
        _id: 'u2',
        role: 'AdminDepartment',
        activeDepartment: { _id: 'dept-rh', name: 'Ressources Humaines', code: 'RH' },
      },
    });

    const { unmount } = renderWithHub(<OrganizationHubLayout />, '/dashboard/organization/templates');

    await waitFor(() => {
      expect(screen.getByText('organizationHub.tabTemplates')).toBeInTheDocument();
      expect(screen.getByText('organizationHub.tabChart')).toBeInTheDocument();
    });

    expect(screen.queryByText('sidebar.manageUsers')).not.toBeInTheDocument();
    expect(screen.queryByText('organizationHub.tabSettings')).not.toBeInTheDocument();
    expect(screen.queryByText('sidebar.manageDepartments')).not.toBeInTheDocument();
    expect(screen.queryByText('sidebar.auditJournal')).not.toBeInTheDocument();
    unmount();

    mockUseAuth.mockReturnValue({
      currentUser: { _id: 'u-dir', role: 'Director' },
    });
    const dirView = renderWithHub(<OrganizationHubLayout />, '/dashboard/organization/templates');
    await waitFor(() => {
      expect(screen.getByText('organizationHub.tabTemplates')).toBeInTheDocument();
      expect(screen.getByText('organizationHub.tabChart')).toBeInTheDocument();
      expect(screen.getByText('sidebar.manageDepartments')).toBeInTheDocument();
      expect(screen.getByText('sidebar.auditJournal')).toBeInTheDocument();
    });
    expect(screen.queryByText('sidebar.manageUsers')).not.toBeInTheDocument();
    dirView.unmount();

    mockUseAuth.mockReturnValue({
      currentUser: { _id: 'u-bo', role: 'AdminTuningDesk' },
    });
    renderWithHub(<OrganizationHubLayout />, '/dashboard/organization/document-options');
    await waitFor(() => {
      expect(screen.getByText('organizationHub.tabTemplates')).toBeInTheDocument();
      expect(screen.getByText('organizationHub.tabChart')).toBeInTheDocument();
      expect(screen.getByText('sidebar.numberingOptions')).toBeInTheDocument();
    });
    expect(screen.queryByText('sidebar.manageUsers')).not.toBeInTheDocument();
  });

  it('AdminHubLayout exposes ONLY the 5 pure admin tabs to Admin while preserving templates, chart, and document options for authorized roles', async () => {
    mockUseAuth.mockReturnValue({
      currentUser: { _id: 'u1', role: 'Admin' },
    });

    const { unmount } = renderWithHub(<AdminHubLayout />, '/dashboard/admin/users');
    await waitFor(() => {
      expect(screen.getByText('sidebar.manageUsers')).toBeInTheDocument();
      expect(screen.getByText('sidebar.manageDepartments')).toBeInTheDocument();
      expect(screen.getByText('organizationHub.tabSettings')).toBeInTheDocument();
      expect(screen.getByText('sidebar.auditJournal')).toBeInTheDocument();
      expect(screen.getByText('sidebar.setupGuide')).toBeInTheDocument();
      expect(screen.getByText('Import depuis Access')).toBeInTheDocument();
    });
    expect(screen.getAllByRole('tab')).toHaveLength(6);
    expect(screen.queryByText('organizationHub.tabTemplates')).not.toBeInTheDocument();
    expect(screen.queryByText('organizationHub.tabChart')).not.toBeInTheDocument();
    expect(screen.queryByText('sidebar.numberingOptions')).not.toBeInTheDocument();
    unmount();

    for (const user of [
      { _id: 'u-dir', role: 'Director' },
      {
        _id: 'u-rh',
        role: 'AdminDepartment',
        activeDepartment: { _id: 'dept-rh', name: 'Ressources Humaines', code: 'RH' },
      },
    ]) {
      mockUseAuth.mockReturnValue({ currentUser: user });
      const view = renderWithHub(<AdminHubLayout />, '/dashboard/admin/departments');
      expect(screen.queryByText('sidebar.manageUsers')).not.toBeInTheDocument();
      view.unmount();
    }

    mockUseAuth.mockReturnValue({ currentUser: { _id: 'u-bo', role: 'AdminTuningDesk' } });
    renderWithHub(<AdminHubLayout />, '/dashboard/admin/document-options');
    expect(screen.getByText('organizationHub.tabTemplates')).toBeInTheDocument();
    expect(screen.getByText('organizationHub.tabChart')).toBeInTheDocument();
    expect(screen.getByText('sidebar.numberingOptions')).toBeInTheDocument();
    expect(screen.queryByText('sidebar.manageUsers')).not.toBeInTheDocument();
    expect(screen.queryByText('sidebar.manageDepartments')).not.toBeInTheDocument();
    expect(screen.queryByText('sidebar.auditJournal')).not.toBeInTheDocument();
    expect(screen.queryByText('organizationHub.tabSettings')).not.toBeInTheDocument();
    expect(screen.queryByText('sidebar.setupGuide')).not.toBeInTheDocument();
  });

  it('MailHubLayout no longer exposes the Scanner tab (scan lives in the page toolbar only)', async () => {
    mockUseAuth.mockReturnValue({
      currentUser: { _id: 'u3', role: 'AdminTuningDesk' },
    });

    const { unmount } = renderWithHub(<MailHubLayout />, '/dashboard/mail/incoming');
    expect(screen.queryByText('sidebar.scanner')).not.toBeInTheDocument();
    expect(screen.getByText('sidebar.incomingDocuments')).toBeInTheDocument();
    expect(screen.getByText('sidebar.outgoingDocuments')).toBeInTheDocument();
    expect(screen.getByText('sidebar.advancedSearch')).toBeInTheDocument();
    unmount();

    mockUseAuth.mockReturnValue({
      currentUser: { _id: 'u4', role: 'User' },
    });
    renderWithHub(<MailHubLayout />, '/dashboard/mail/incoming');
    expect(screen.queryByText('sidebar.scanner')).not.toBeInTheDocument();
  });
});
