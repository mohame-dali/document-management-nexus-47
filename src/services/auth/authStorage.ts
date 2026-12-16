import axios from 'axios';
import { User } from '@/types';
import api from '../apiService';

const TOKEN_STORAGE_KEY = 'token';
const USER_STORAGE_KEY = 'user';
export const REMEMBERED_USERNAME_STORAGE_KEY = 'dms-remembered-username';
const LEGACY_REMEMBERED_USERNAME_KEY = 'rememberedUsername';

export const getAuthToken = (): string | null => {
  try {
    return localStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
};

export const saveAuthToken = (token: string | null): void => {
  try {
    if (token) {
      localStorage.setItem(TOKEN_STORAGE_KEY, token);
      api.defaults.headers.common['Authorization'] = `Bearer ${token}`;
      axios.defaults.headers.common['Authorization'] = `Bearer ${token}`;
    } else {
      localStorage.removeItem(TOKEN_STORAGE_KEY);
      delete api.defaults.headers.common['Authorization'];
      delete axios.defaults.headers.common['Authorization'];
    }
  } catch (error) {
    console.error('Failed to update stored auth token:', error);
  }
};

export const getCurrentUser = (): User | null => {
  try {
    const rawUser = localStorage.getItem(USER_STORAGE_KEY);
    if (!rawUser) {
      return null;
    }
    return JSON.parse(rawUser) as User;
  } catch (error) {
    console.error('Failed to parse stored user:', error);
    return null;
  }
};

export const saveCurrentUser = (user: User | null): void => {
  try {
    if (user) {
      localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(user));
    } else {
      localStorage.removeItem(USER_STORAGE_KEY);
    }
  } catch (error) {
    console.error('Failed to store current user:', error);
  }
};

export const initializeAuth = (): string | null => {
  const token = getAuthToken();
  if (token) {
    api.defaults.headers.common['Authorization'] = `Bearer ${token}`;
    axios.defaults.headers.common['Authorization'] = `Bearer ${token}`;
  }
  return token;
};

export const getRememberedUsername = (): string | null => {
  try {
    return (
      localStorage.getItem(REMEMBERED_USERNAME_STORAGE_KEY) ||
      localStorage.getItem(LEGACY_REMEMBERED_USERNAME_KEY)
    );
  } catch {
    return null;
  }
};

export const saveRememberedUsername = (username: string | null): void => {
  try {
    const trimmed = username?.trim();
    if (trimmed) {
      localStorage.setItem(REMEMBERED_USERNAME_STORAGE_KEY, trimmed);
    } else {
      localStorage.removeItem(REMEMBERED_USERNAME_STORAGE_KEY);
      localStorage.removeItem(LEGACY_REMEMBERED_USERNAME_KEY);
    }
  } catch (error) {
    console.error('Failed to update remembered username:', error);
  }
};

export const clearAllAuthData = (): void => {
  try {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
    localStorage.removeItem(USER_STORAGE_KEY);
    localStorage.removeItem('ai_chat_history_v1');
    // Explicitly preserve REMEMBERED_USERNAME_STORAGE_KEY / rememberedUsername across logout
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const key = localStorage.key(i);
      if (key && key.startsWith('ai_chat_history_v1_')) {
        localStorage.removeItem(key);
      }
    }
    delete api.defaults.headers.common['Authorization'];
    delete axios.defaults.headers.common['Authorization'];
  } catch (error) {
    console.error('Failed to clear auth data:', error);
  }
};
