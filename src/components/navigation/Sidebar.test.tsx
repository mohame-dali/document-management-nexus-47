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

  it('shows all admin sub-items under Administration & Modèles for Admin', async () => {
    mockUseAuth.mockReturnValue({
      currentUser: { _id: 'u1', username: 'admin', role: 'Admin' },
    });

    renderSidebar('/dashboard');

    await waitFor(() => {
      expect(screen.getByText('sidebar.manageDepartments')).toBeInTheDocument();
      expect(screen.getByText('sidebar.manageUsers')).toBeInTheDocument();
      expect(screen.getByText('sidebar.auditJournal')).toBeInTheDocument();
      expect(screen.getByText('sidebar.numberingOptions')).toBeInTheDocument();
      expect(screen.getByText('sidebar.orgAndTemplates')).toBeInTheDocument();
      expect(screen.getByText('sidebar.orgSettings')).toBeInTheDocument();
      expect(screen.getByText('sidebar.setupGuide')).toBeInTheDocument();
    });
  });

  it('exposes HR module and orgAndTemplates for RH Manager (AdminDepartment of RH) while hiding manageUsers', async () => {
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
      expect(screen.getByText('sidebar.orgAndTemplates')).toBeInTheDocument();
    });

    expect(screen.queryByText('sidebar.manageUsers')).not.toBeInTheDocument();
    expect(screen.queryByText('sidebar.manageDepartments')).not.toBeInTheDocument();
    expect(screen.queryByText('sidebar.orgSettings')).not.toBeInTheDocument();
  });

  it('hides manageUsers from Director while retaining departments, auditJournal, and HR access', async () => {
    mockUseAuth.mockReturnValue({
      currentUser: { _id: 'u-dir', username: 'director', role: 'Director' },
    });

    renderSidebar('/dashboard');

    await waitFor(() => {
      expect(screen.getByText('sidebar.humanResources')).toBeInTheDocument();
      expect(screen.getByText('sidebar.manageDepartments')).toBeInTheDocument();
      expect(screen.getByText('sidebar.auditJournal')).toBeInTheDocument();
      expect(screen.getByText('sidebar.orgAndTemplates')).toBeInTheDocument();
    });

    expect(screen.queryByText('sidebar.manageUsers')).not.toBeInTheDocument();
    expect(screen.queryByText('sidebar.orgSettings')).not.toBeInTheDocument();
  });

  it('hides admin management sub-items from standard User role', async () => {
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

    expect(screen.queryByText('sidebar.manageDepartments')).not.toBeInTheDocument();
    expect(screen.queryByText('sidebar.manageUsers')).not.toBeInTheDocument();
    expect(screen.queryByText('sidebar.auditJournal')).not.toBeInTheDocument();
    expect(screen.queryByText('sidebar.orgSettings')).not.toBeInTheDocument();
  });
});
