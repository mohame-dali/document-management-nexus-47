import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import React from 'react';
import { useHubBadges } from './useHubBadges';

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    currentUser: { _id: 'user-1', role: 'AdminDepartment' },
  }),
}));

vi.mock('@/services/messageService', () => ({
  getUnreadCount: vi.fn().mockResolvedValue({ count: 4 }),
}));

vi.mock('@/services/apiService', () => ({
  default: {
    get: vi.fn().mockResolvedValue({ data: { data: { count: 2 } } }),
  },
}));

describe('useHubBadges', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('always exposes callable refetch and refetchBadges functions that settle safely', async () => {
    const queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
      },
    });

    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );

    const { result } = renderHook(() => useHubBadges(), { wrapper });

    expect(typeof result.current.refetch).toBe('function');
    expect(typeof result.current.refetchBadges).toBe('function');
    expect(result.current.refetch).toBe(result.current.refetchBadges);

    await act(async () => {
      await expect(result.current.refetch()).resolves.toBeUndefined();
      await expect(result.current.refetchBadges()).resolves.toBeUndefined();
    });
  });
});
