import { Folder } from '@/types';
import { getFolders } from './folderService';
import api from './apiService';

const FAVORITE_FOLDERS_KEY = 'dms:favorite-folders';

export interface FavoriteFolderItem {
  _id: string;
  folder: Folder;
}

// Session-level cache of the server-side favorites + one-time migration flag
let remoteIdsCache: string[] | null = null;
let migrationAttempted = false;

function getStoredFavoriteIds(): string[] {
  try {
    const raw = localStorage.getItem(FAVORITE_FOLDERS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

function saveFavoriteIds(ids: string[]): void {
  try {
    localStorage.setItem(FAVORITE_FOLDERS_KEY, JSON.stringify(Array.from(new Set(ids))));
  } catch (error) {
    console.error('Failed to persist favorite folders:', error);
  }
}

function normalizeIds(ids: unknown): string[] {
  if (!Array.isArray(ids)) return [];
  return Array.from(
    new Set(ids.filter((id): id is string => typeof id === 'string' && id.trim().length > 0))
  );
}

async function fetchRemoteFavoriteIds(): Promise<string[] | null> {
  try {
    const res = await api.get('/users/me/favorites');
    const ids = res.data?.favoriteFolders;
    return Array.isArray(ids) ? normalizeIds(ids) : [];
  } catch {
    return null; // offline / unauthorized — caller falls back to localStorage
  }
}

async function persistFavoriteIds(ids: string[]): Promise<void> {
  const clean = normalizeIds(ids);
  remoteIdsCache = clean;
  saveFavoriteIds(clean); // localStorage kept as offline fallback cache
  try {
    await api.put('/users/me/favorites', { favoriteFolders: clean });
  } catch (error) {
    console.error('Failed to sync favorite folders to server:', error);
  }
}

/**
 * Resolve the effective favorite folder IDs.
 * Server (MongoDB) is the source of truth; localStorage is the offline fallback.
 * One-time migration: if the server returns an empty list while localStorage
 * still holds favorites, push them up once so existing users lose nothing.
 */
export const getFavoriteFolderIds = async (): Promise<string[]> => {
  const remote = await fetchRemoteFavoriteIds();
  const local = getStoredFavoriteIds();

  if (remote === null) {
    // Server unreachable — serve the local cache
    return local;
  }

  if (remote.length === 0 && local.length > 0 && !migrationAttempted) {
    migrationAttempted = true;
    void persistFavoriteIds(local);
    return local;
  }

  remoteIdsCache = remote;
  saveFavoriteIds(remote);
  return remote;
};

export const getFavoriteFolders = async (): Promise<FavoriteFolderItem[]> => {
  const favoriteIds = await getFavoriteFolderIds();
  if (favoriteIds.length === 0) {
    return [];
  }

  const folders = await getFolders();
  const folderMap = new Map(folders.map((f) => [f._id, f]));

  return favoriteIds
    .map((id) => folderMap.get(id))
    .filter((folder): folder is Folder => Boolean(folder))
    .map((folder) => ({
      _id: folder._id,
      folder,
    }));
};

export const addToFavorites = async (folderId: string): Promise<void> => {
  const ids = await getFavoriteFolderIds();
  if (!ids.includes(folderId)) {
    await persistFavoriteIds([...ids, folderId]);
  }
};

export const removeFromFavorites = async (folderId: string): Promise<void> => {
  const ids = (await getFavoriteFolderIds()).filter((id) => id !== folderId);
  await persistFavoriteIds(ids);
};
