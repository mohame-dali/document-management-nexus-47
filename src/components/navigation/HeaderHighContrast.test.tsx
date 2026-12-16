import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import Header from './Header';

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    currentUser: { _id: 'u1', username: 'admin', role: 'Admin' },
    logout: vi.fn(),
  }),
}));

vi.mock('@/contexts/SidebarContext', () => ({
  useSidebar: () => ({
    toggle: vi.fn(),
  }),
}));

vi.mock('@/contexts/LanguageProvider', () => ({
  useLanguage: () => ({
    language: 'ar',
    setLanguage: vi.fn(),
    t: (key: string) => key,
  }),
}));

vi.mock('@/hooks/useSetupStatus', () => ({
  useSetupStatus: () => ({
    nomAdmin: 'DMS',
    settings: {},
  }),
}));

vi.mock('@/services/messageService', () => ({
  getUnreadCount: vi.fn().mockResolvedValue({ count: 0 }),
}));

vi.mock('@/services/hr/personnelApi', () => ({
  getMyProfile: vi.fn().mockResolvedValue(null),
}));

vi.mock('@/components/notifications/NotificationBell', () => ({
  default: () => <div data-testid="notification-bell" />,
}));

vi.mock('@/components/common/LanguageSwitcher', () => ({
  default: () => <div data-testid="language-switcher" />,
}));

vi.mock('@/components/navigation/GlobalSearch', () => ({
  default: () => <div data-testid="global-search" />,
}));

vi.mock('@/components/hr/PersonnelAvatar', () => ({
  default: () => <div data-testid="personnel-avatar" />,
}));

function renderHeader() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <Header />
      </MemoryRouter>
    </QueryClientProvider>
  );
}

describe('Header (high-contrast toggle removed)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    document.documentElement.classList.remove('high-contrast');
  });

  it('does not render the high-contrast toggle and keeps the default theme', () => {
    renderHeader();

    expect(
      screen.queryByRole('button', { name: 'header.highContrast' })
    ).not.toBeInTheDocument();
    expect(document.documentElement.classList.contains('high-contrast')).toBe(false);
  });

  it('still renders the remaining header controls', () => {
    renderHeader();

    expect(screen.getByTestId('global-search')).toBeInTheDocument();
    expect(screen.getByTestId('language-switcher')).toBeInTheDocument();
    expect(screen.getByTestId('notification-bell')).toBeInTheDocument();
    expect(screen.getByTestId('personnel-avatar')).toBeInTheDocument();
  });
});
