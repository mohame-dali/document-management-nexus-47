import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import LoginPage from './LoginPage';
import { clearAllAuthData, REMEMBERED_USERNAME_STORAGE_KEY } from '../services/auth/authStorage';

const mockLogin = vi.fn();

vi.mock('../contexts/AuthContext', () => ({
  useAuth: () => ({
    login: (...args: unknown[]) => mockLogin(...args),
    loading: false,
    currentUser: null,
  }),
}));

vi.mock('../contexts/LanguageProvider', () => ({
  useLanguage: () => ({
    language: 'ar',
    setLanguage: vi.fn(),
    t: (key: string) => key,
  }),
}));

vi.mock('@/components/common/LanguageSwitcher', () => ({
  default: () => <div data-testid="language-switcher" />,
}));

function renderLoginPage() {
  return render(
    <MemoryRouter initialEntries={['/login']}>
      <LoginPage />
    </MemoryRouter>
  );
}

describe('LoginPage Credential Autofill & Remember Me', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    sessionStorage.clear();
    mockLogin.mockResolvedValue(undefined);
  });

  it('renders form and inputs with standard browser credential autofill attributes', () => {
    const { container } = renderLoginPage();

    const form = container.querySelector('form');
    expect(form).not.toBeNull();
    expect(form).toHaveAttribute('method', 'post');
    expect(form).toHaveAttribute('autocomplete', 'on');

    const usernameInput = container.querySelector('input[name="username"]') as HTMLInputElement | null;
    expect(usernameInput).not.toBeNull();
    expect(usernameInput).toHaveAttribute('id', 'username');
    expect(usernameInput).toHaveAttribute('name', 'username');
    expect(usernameInput).toHaveAttribute('autocomplete', 'username');

    const passwordInput = container.querySelector('input[name="password"]') as HTMLInputElement | null;
    expect(passwordInput).not.toBeNull();
    expect(passwordInput).toHaveAttribute('id', 'password');
    expect(passwordInput).toHaveAttribute('name', 'password');
    expect(passwordInput).toHaveAttribute('autocomplete', 'current-password');
  });

  it('initializes rememberMe to true when rememberedUsername exists in localStorage and preserves it across clearAllAuthData', () => {
    localStorage.setItem(REMEMBERED_USERNAME_STORAGE_KEY, 'agent.bo');
    localStorage.setItem('token', 'jwt-token');
    localStorage.setItem('user', JSON.stringify({ _id: '1', username: 'agent.bo' }));

    clearAllAuthData();

    expect(localStorage.getItem('token')).toBeNull();
    expect(localStorage.getItem('user')).toBeNull();
    expect(localStorage.getItem(REMEMBERED_USERNAME_STORAGE_KEY)).toBe('agent.bo');

    renderLoginPage();

    const checkbox = screen.getByRole('checkbox') as HTMLInputElement;
    expect(checkbox.checked).toBe(true);

    const usernameInput = document.getElementById('username') as HTMLInputElement;
    expect(usernameInput.value).toBe('agent.bo');
  });

  it('saves or clears rememberedUsername on submit according to rememberMe checkbox', async () => {
    renderLoginPage();

    const usernameInput = document.getElementById('username') as HTMLInputElement;
    const passwordInput = document.getElementById('password') as HTMLInputElement;
    const checkbox = screen.getByRole('checkbox') as HTMLInputElement;

    expect(checkbox.checked).toBe(false);

    fireEvent.click(checkbox);
    expect(checkbox.checked).toBe(true);

    fireEvent.change(usernameInput, { target: { value: 'directeur' } });
    fireEvent.change(passwordInput, { target: { value: 'Secret123!' } });
    fireEvent.submit(usernameInput.closest('form')!);

    await waitFor(() => {
      expect(mockLogin).toHaveBeenCalledWith('directeur', 'Secret123!');
    });
    expect(localStorage.getItem(REMEMBERED_USERNAME_STORAGE_KEY)).toBe('directeur');
  });
});
