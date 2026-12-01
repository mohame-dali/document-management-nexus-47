import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import PersonalAccountSecurityCard from './PersonalAccountSecurityCard';
import Header from '@/components/navigation/Header';
import { getPhotoUrl } from '@/services/hr/personnelApi';

const mockUpdateUser = vi.fn();
const mockUploadUserPhoto = vi.fn();
const mockGetMyProfile = vi.fn();
const mockToastError = vi.fn();
const mockToastSuccess = vi.fn();

let mockCurrentUser = {
  _id: 'user-1',
  username: 'amel',
  role: 'User',
  photo: '',
  departments: [],
  isActive: true,
};

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    currentUser: mockCurrentUser,
    updateUser: mockUpdateUser,
    logout: vi.fn(),
  }),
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

vi.mock('@/services/userService', () => ({
  uploadUserPhoto: (...args: unknown[]) => mockUploadUserPhoto(...args),
}));

vi.mock('@/services/authService', () => ({
  updatePassword: vi.fn(),
}));

vi.mock('@/services/hr/personnelApi', async () => {
  const actual = await vi.importActual<typeof import('@/services/hr/personnelApi')>(
    '@/services/hr/personnelApi'
  );
  return {
    ...actual,
    getMyProfile: () => mockGetMyProfile(),
  };
});

vi.mock('@/contexts/SidebarContext', () => ({
  useSidebar: () => ({ toggle: vi.fn() }),
}));

vi.mock('@/hooks/useSetupStatus', () => ({
  useSetupStatus: () => ({ nomAdmin: 'DMS', settings: null }),
}));

vi.mock('@/services/messageService', () => ({
  getUnreadCount: () => Promise.resolve({ count: 0 }),
}));

vi.mock('@/components/notifications/NotificationBell', () => ({
  default: () => <div data-testid="notification-bell" />,
}));

vi.mock('@/components/common/LanguageSwitcher', () => ({
  default: () => <div data-testid="lang-switcher" />,
}));

vi.mock('@/components/navigation/GlobalSearch', () => ({
  default: () => <div data-testid="global-search" />,
}));

vi.mock('sonner', () => ({
  toast: {
    success: (...args: unknown[]) => mockToastSuccess(...args),
    error: (...args: unknown[]) => mockToastError(...args),
  },
}));

describe('PersonalAccountSecurityCard & Header Avatar Sync', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockCurrentUser = {
      _id: 'user-1',
      username: 'amel',
      role: 'User',
      photo: '',
      departments: [],
      isActive: true,
    };
    mockGetMyProfile.mockResolvedValue({
      _id: 'pers-1',
      nom: 'Ben',
      prenom: 'Amel',
      photo: '/uploads/personnelphoto/old-hr.png',
    });

    class MockFileReader {
      result: string | null = 'data:image/png;base64,ZmFrZQ==';
      onload: (() => void) | null = null;
      readAsDataURL() {
        this.onload?.();
      }
    }
    vi.stubGlobal('FileReader', MockFileReader);
  });

  it('syncs AuthContext immediately when uploading a valid avatar image', async () => {
    mockUploadUserPhoto.mockResolvedValue({
      ...mockCurrentUser,
      photo: '/uploads/usersphoto/user-123.png',
    });

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <QueryClientProvider client={queryClient}>
        <PersonalAccountSecurityCard />
      </QueryClientProvider>
    );

    const fileInput = document.getElementById('profile-user-photo-input') as HTMLInputElement;
    const validFile = new File([new Uint8Array([137, 80, 78, 71])], 'avatar.png', {
      type: 'image/png',
    });

    fireEvent.change(fileInput, { target: { files: [validFile] } });

    const saveBtn = await screen.findByText('حفظ الصورة الجديدة');
    fireEvent.click(saveBtn);

    await waitFor(() => {
      expect(mockUploadUserPhoto).toHaveBeenCalledWith('user-1', validFile);
      expect(mockUpdateUser).toHaveBeenCalledWith(
        expect.objectContaining({
          _id: 'user-1',
          photo: expect.stringMatching(/^\/uploads\/usersphoto\/user-123\.png\?v=\d+$/),
        })
      );
    });
  });

  it('rejects non-image files before uploading', () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <QueryClientProvider client={queryClient}>
        <PersonalAccountSecurityCard />
      </QueryClientProvider>
    );

    const fileInput = document.getElementById('profile-user-photo-input') as HTMLInputElement;
    const badFile = new File(['hello'], 'script.svg', { type: 'text/plain' });

    fireEvent.change(fileInput, { target: { files: [badFile] } });

    expect(mockToastError).toHaveBeenCalled();
    expect(mockUploadUserPhoto).not.toHaveBeenCalled();
  });

  it('Header prioritizes currentUser.photo over older personnel photo', async () => {
    mockCurrentUser = {
      ...mockCurrentUser,
      photo: '/uploads/usersphoto/new-avatar.png?v=123',
    };

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter>
          <Header />
        </MemoryRouter>
      </QueryClientProvider>
    );

    await waitFor(() => {
      const avatarImg = screen.getByRole('img', { name: /Amel Ben/i }) as HTMLImageElement;
      expect(avatarImg.getAttribute('src')).toBe('/uploads/usersphoto/new-avatar.png?v=123');
    });
  });

  it('getPhotoUrl blocks unsafe URI schemes and keeps safe paths intact', () => {
    expect(getPhotoUrl('javascript:alert(1)')).toBe('');
    expect(getPhotoUrl('data:text/html,<script>alert(1)</script>')).toBe('');
    expect(getPhotoUrl('data:image/png;base64,AAA')).toBe('data:image/png;base64,AAA');
    expect(getPhotoUrl('/uploads/usersphoto/u1.png?v=99')).toBe('/uploads/usersphoto/u1.png?v=99');
  });
});
