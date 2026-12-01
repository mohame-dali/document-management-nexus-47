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

  it('OrganizationHubLayout exposes all admin management tabs to Admin', async () => {
    mockUseAuth.mockReturnValue({
      currentUser: { _id: 'u1', role: 'Admin' },
    });

    renderWithHub(<OrganizationHubLayout />, '/dashboard/organization/templates');

    await waitFor(() => {
      expect(screen.getByText('organizationHub.tabTemplates')).toBeInTheDocument();
      expect(screen.getByText('organizationHub.tabChart')).toBeInTheDocument();
      expect(screen.getByText('organizationHub.tabSettings')).toBeInTheDocument();
      expect(screen.getByText('sidebar.numberingOptions')).toBeInTheDocument();
      expect(screen.getByText('sidebar.manageDepartments')).toBeInTheDocument();
      expect(screen.getByText('sidebar.manageUsers')).toBeInTheDocument();
      expect(screen.getByText('sidebar.auditJournal')).toBeInTheDocument();
      expect(screen.getByText('sidebar.setupGuide')).toBeInTheDocument();
    });
  });

  it('OrganizationHubLayout hides manageUsers tab from RH Manager and Director', async () => {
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
    });

    expect(screen.queryByText('sidebar.manageUsers')).not.toBeInTheDocument();
    expect(screen.queryByText('organizationHub.tabSettings')).not.toBeInTheDocument();
    expect(screen.queryByText('sidebar.manageDepartments')).not.toBeInTheDocument();
    expect(screen.queryByText('sidebar.auditJournal')).not.toBeInTheDocument();
    unmount();

    mockUseAuth.mockReturnValue({
      currentUser: { _id: 'u-dir', role: 'Director' },
    });
    renderWithHub(<OrganizationHubLayout />, '/dashboard/organization/templates');
    await waitFor(() => {
      expect(screen.getByText('sidebar.manageDepartments')).toBeInTheDocument();
    });
    expect(screen.queryByText('sidebar.manageUsers')).not.toBeInTheDocument();
    expect(screen.getByText('sidebar.auditJournal')).toBeInTheDocument();
  });

  it('AdminHubLayout exposes manageUsers exclusively to Admin and hides it from Director and RH Manager', async () => {
    mockUseAuth.mockReturnValue({
      currentUser: { _id: 'u1', role: 'Admin' },
    });

    const { unmount } = renderWithHub(<AdminHubLayout />, '/dashboard/admin/users');
    await waitFor(() => {
      expect(screen.getByText('sidebar.manageUsers')).toBeInTheDocument();
      expect(screen.getByText('sidebar.manageDepartments')).toBeInTheDocument();
      expect(screen.getByText('sidebar.orgSettings')).toBeInTheDocument();
    });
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
    expect(screen.queryByText('sidebar.orgSettings')).not.toBeInTheDocument();
    expect(screen.queryByText('sidebar.setupGuide')).not.toBeInTheDocument();
  });

  it('MailHubLayout exposes Scanner tab to AdminTuningDesk and hides it from User', async () => {
    mockUseAuth.mockReturnValue({
      currentUser: { _id: 'u3', role: 'AdminTuningDesk' },
    });

    const { unmount } = renderWithHub(<MailHubLayout />, '/dashboard/mail/incoming');
    expect(screen.getByText('sidebar.scanner')).toBeInTheDocument();
    unmount();

    mockUseAuth.mockReturnValue({
      currentUser: { _id: 'u4', role: 'User' },
    });
    renderWithHub(<MailHubLayout />, '/dashboard/mail/incoming');
    expect(screen.queryByText('sidebar.scanner')).not.toBeInTheDocument();
  });
});
