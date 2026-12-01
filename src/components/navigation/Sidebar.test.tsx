import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import Sidebar from './Sidebar';

const mockUseAuth = vi.fn();
const mockGetOrganizationSettings = vi.fn();

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => mockUseAuth(),
}));

vi.mock('@/contexts/SidebarContext', () => ({
  useSidebar: () => ({
    isOpen: true,
    isMobileOpen: false,
    setIsMobileOpen: vi.fn(),
    closeMobile: vi.fn(),
  }),
}));

vi.mock('@/hooks/use-mobile', () => ({
  useIsMobile: () => false,
}));

vi.mock('@/i18n/useDirection', () => ({
  useDirection: () => ({ dir: 'fr', isRTL: false }),
}));

vi.mock('@/contexts/LanguageProvider', () => ({
  useLanguage: () => ({
    language: 'fr',
    setLanguage: vi.fn(),
    t: (key: string) => key,
  }),
}));

vi.mock('@/hooks/useHubBadges', () => ({
  useHubBadges: () => ({ unreadMessages: 0, pendingIncoming: 0 }),
}));

vi.mock('@/hooks/useServerConnection', () => ({
  useServerConnection: () => 'connected',
}));

vi.mock('@/services/hr/personnelApi', () => ({
  getOrganizationSettings: () => mockGetOrganizationSettings(),
}));

vi.mock('@/components/folders/FolderSidebar', () => ({
  default: () => <div data-testid="folder-sidebar" />,
}));

function renderSidebar(initialEntry = '/dashboard') {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[initialEntry]}>
        <Sidebar />
      </MemoryRouter>
    </QueryClientProvider>
  );
}

describe('Sidebar Admin & Role Navigation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetOrganizationSettings.mockResolvedValue({
      rhDepartmentId: 'dept-rh',
    });
  });

  it('renders Administration linking directly to /dashboard/admin/users without duplicating Hub tabs for Admin', async () => {
    mockUseAuth.mockReturnValue({
      currentUser: { _id: 'u1', username: 'admin', role: 'Admin' },
    });

    renderSidebar('/dashboard');

    await waitFor(() => {
      expect(screen.getByText('sidebar.dashboard')).toBeInTheDocument();
      expect(screen.getByText('sidebar.humanResources')).toBeInTheDocument();
      expect(screen.getByText('sidebar.administration')).toBeInTheDocument();
    });

    expect(screen.queryByText('sidebar.organizationAndTemplates')).not.toBeInTheDocument();
    expect(screen.queryByText('sidebar.manageDepartments')).not.toBeInTheDocument();
    expect(screen.queryByText('sidebar.manageUsers')).not.toBeInTheDocument();
    expect(screen.queryByText('sidebar.auditJournal')).not.toBeInTheDocument();
    expect(screen.queryByText('sidebar.numberingOptions')).not.toBeInTheDocument();
    expect(screen.queryByText('sidebar.orgAndTemplates')).not.toBeInTheDocument();
    expect(screen.queryByText('sidebar.orgSettings')).not.toBeInTheDocument();
    expect(screen.queryByText('sidebar.setupGuide')).not.toBeInTheDocument();
  });

  it('exposes HR module and organization hub link for RH Manager without duplicate sidebar sub-items', async () => {
    mockUseAuth.mockReturnValue({
      currentUser: {
        _id: 'u2',
        username: 'rh_manager',
        role: 'AdminDepartment',
        activeDepartment: { _id: 'dept-rh', name: 'Ressources Humaines', code: 'RH' },
      },
    });

    renderSidebar('/dashboard/hr/personnel');

    await waitFor(() => {
      expect(screen.getByText('sidebar.humanResources')).toBeInTheDocument();
      expect(screen.getByText('sidebar.organizationAndTemplates')).toBeInTheDocument();
    });

    expect(screen.queryByText('sidebar.dashboard')).not.toBeInTheDocument();
    expect(screen.queryByText('sidebar.manageUsers')).not.toBeInTheDocument();
    expect(screen.queryByText('sidebar.manageDepartments')).not.toBeInTheDocument();
    expect(screen.queryByText('sidebar.orgSettings')).not.toBeInTheDocument();
  });

  it('exposes dashboard, HR, and organization hub link for Director without duplicate sidebar sub-items', async () => {
    mockUseAuth.mockReturnValue({
      currentUser: { _id: 'u-dir', username: 'director', role: 'Director' },
    });

    renderSidebar('/dashboard');

    await waitFor(() => {
      expect(screen.getByText('sidebar.dashboard')).toBeInTheDocument();
      expect(screen.getByText('sidebar.humanResources')).toBeInTheDocument();
      expect(screen.getByText('sidebar.organizationAndTemplates')).toBeInTheDocument();
    });

    expect(screen.queryByText('sidebar.manageUsers')).not.toBeInTheDocument();
    expect(screen.queryByText('sidebar.manageDepartments')).not.toBeInTheDocument();
    expect(screen.queryByText('sidebar.auditJournal')).not.toBeInTheDocument();
    expect(screen.queryByText('sidebar.orgSettings')).not.toBeInTheDocument();
  });

  it('hides executive dashboard, HR, and admin sub-items from AdminTuningDesk and standard User roles', async () => {
    mockUseAuth.mockReturnValue({
      currentUser: {
        _id: 'u-bo',
        username: 'bo1',
        role: 'AdminTuningDesk',
      },
    });

    const { unmount } = renderSidebar('/dashboard/mail/incoming');

    await waitFor(() => {
      expect(screen.getByText('sidebar.organizationAndTemplates')).toBeInTheDocument();
      expect(screen.getByText('sidebar.trash')).toBeInTheDocument();
    });

    expect(screen.queryByText('sidebar.dashboard')).not.toBeInTheDocument();
    expect(screen.queryByText('sidebar.humanResources')).not.toBeInTheDocument();
    expect(screen.queryByText('sidebar.numberingOptions')).not.toBeInTheDocument();
    unmount();

    mockUseAuth.mockReturnValue({
      currentUser: {
        _id: 'u3',
        username: 'user1',
        role: 'User',
        activeDepartment: { _id: 'dept-labo', name: 'LABO' },
      },
    });

    renderSidebar('/dashboard/mail/incoming');

    await waitFor(() => {
      expect(screen.getByText('sidebar.organizationAndTemplates')).toBeInTheDocument();
    });

    expect(screen.queryByText('sidebar.dashboard')).not.toBeInTheDocument();
    expect(screen.queryByText('sidebar.humanResources')).not.toBeInTheDocument();
    expect(screen.queryByText('sidebar.trash')).not.toBeInTheDocument();
    expect(screen.queryByText('sidebar.manageDepartments')).not.toBeInTheDocument();
    expect(screen.queryByText('sidebar.manageUsers')).not.toBeInTheDocument();
  });
});
