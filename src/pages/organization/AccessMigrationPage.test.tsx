import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import AccessMigrationPage from './AccessMigrationPage';

const mockUseAuth = vi.fn();
const mockPost = vi.fn();

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => mockUseAuth(),
}));

vi.mock('@/contexts/LanguageProvider', () => ({
  useLanguage: () => ({
    language: 'ar',
    setLanguage: vi.fn(),
    t: (key: string) => key,
  }),
}));

vi.mock('@/i18n/useDirection', () => ({
  useDirection: () => ({ dir: 'rtl', isRTL: true }),
}));

vi.mock('@/services/apiService', () => ({
  default: {
    post: (...args: unknown[]) => mockPost(...args),
  },
}));

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/dashboard/organization/access-migration']}>
      <Routes>
        <Route path="/dashboard/organization/access-migration" element={<AccessMigrationPage />} />
        <Route path="/403" element={<div>403 Forbidden</div>} />
      </Routes>
    </MemoryRouter>
  );
}

describe('AccessMigrationPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('calls POST /admin/access-migration/session on mount for Admin and mounts the proxied iframe', async () => {
    mockUseAuth.mockReturnValue({ currentUser: { _id: 'a1', role: 'Admin' } });
    mockPost.mockResolvedValue({ data: { success: true } });

    renderPage();

    await waitFor(() => {
      expect(mockPost).toHaveBeenCalledWith('/admin/access-migration/session');
    });

    const iframe = await screen.findByTitle('استيراد من Access');
    expect(iframe).toHaveAttribute('src', '/api/admin/access-migration/');
    expect(iframe.className).toContain('min-h-[820px]');
    expect(iframe.className).toContain('border-slate-300');
  });

  it('redirects non-Admin roles to /403 without requesting a migration session', async () => {
    for (const role of ['Director', 'Directeur', 'AdminDepartment', 'AdminTuningDesk', 'User']) {
      vi.clearAllMocks();
      mockUseAuth.mockReturnValue({ currentUser: { _id: 'u1', role } });

      const { unmount } = renderPage();
      expect(screen.getByText('403 Forbidden')).toBeInTheDocument();
      expect(mockPost).not.toHaveBeenCalled();
      unmount();
    }
  });

  it('renders an error alert when session initialization fails', async () => {
    mockUseAuth.mockReturnValue({ currentUser: { _id: 'a1', role: 'Admin' } });
    mockPost.mockRejectedValue({ response: { data: { message: 'Forbidden' } } });

    renderPage();

    await waitFor(() => {
      expect(screen.getByText('Forbidden')).toBeInTheDocument();
    });
    expect(screen.queryByTitle('استيراد من Access')).not.toBeInTheDocument();
  });
});
