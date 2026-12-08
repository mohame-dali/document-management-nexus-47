import api from './apiService';

export interface BackupStats {
  totalIncomingDocuments: number;
  totalOutgoingDocuments: number;
  totalFileSize: string;
  lastBackupDate: string | null;
  documentsCreatedToday: number;
  documentsCreatedThisWeek: number;
  documentsCreatedThisMonth: number;
}

export interface BackupPolicy {
  _id?: string;
  enabled: boolean;
  frequency: 'daily' | 'weekly' | 'monthly';
  includeAttachments: boolean;
  compressionLevel: 'low' | 'medium' | 'high';
  retentionDays: number;
  retentionCount?: number;
  hour?: number;
  minute?: number;
  dayOfWeek?: number;
  dayOfMonth?: number;
  lastBackupDate?: string | null;
  nextScheduledBackup?: string | null;
}

export interface BackupHistoryItem {
  _id: string;
  type: 'manual' | 'automatic';
  status: 'in_progress' | 'completed' | 'failed';
  fileName: string;
  fileSize: number;
  documentsCount: {
    incomingDocuments: number;
    outgoingDocuments: number;
  };
  includeAttachments: boolean;
  compressionLevel: string;
  startTime: string;
  endTime: string | null;
  errorMessage: string | null;
  createdBy: {
    _id: string;
    name: string;
  };
  createdAt: string;
  updatedAt: string;
}

export interface BackupStatus {
  _id: string;
  status: 'in_progress' | 'completed' | 'failed';
  fileName: string;
  filePath?: string;
  fileSize: number;
  errorMessage: string | null;
}

class BackupService {
  async getBackupStats(): Promise<BackupStats> {
    const response = await api.get('/backup/stats');
    return response.data.data;
  }

  async getBackupPolicy(): Promise<BackupPolicy> {
    const response = await api.get('/backup/policy');
    return response.data.data;
  }

  async updateBackupPolicy(policy: Omit<BackupPolicy, '_id'>): Promise<BackupPolicy> {
    const response = await api.put('/backup/policy', policy);
    return response.data.data;
  }

  async createBackup(year?: number, exportPath?: string): Promise<{ backupId: string; message: string }> {
    const response = await api.post('/backup/create', { year, exportPath });
    return response.data.data;
  }

  async getBackupStatus(backupId: string): Promise<BackupStatus> {
    const response = await api.get(`/backup/status/${backupId}`);
    return response.data.data;
  }

  async getBackupHistory(page: number = 1, limit: number = 10): Promise<{
    data: BackupHistoryItem[];
    count: number;
    pagination?: {
      next?: { page: number; limit: number };
      prev?: { page: number; limit: number };
    };
  }> {
    const response = await api.get(`/backup/history?page=${page}&limit=${limit}`);
    return response.data;
  }

  async restoreBackup(backupId: string): Promise<Record<string, unknown>> {
    const response = await api.post('/backup/restore', {
      backupId,
      confirmation: 'CONFIRM_RESTORE',
    });
    return response.data;
  }

  async reloadBackupScheduler(): Promise<Record<string, unknown>> {
    const response = await api.post('/backup/reload-scheduler');
    return response.data;
  }

  async uploadBackup(file: File, onProgress?: (percent: number) => void): Promise<BackupHistoryItem> {
    const formData = new FormData();
    formData.append('backup', file);
    const response = await api.post('/backup/upload', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
      onUploadProgress: (progressEvent) => {
        if (onProgress && progressEvent.total) {
          const percent = Math.round((progressEvent.loaded * 100) / progressEvent.total);
          onProgress(percent);
        }
      },
    });
    return response.data.data;
  }
}

export const backupService = new BackupService();

export const getBackupHistory = async (page: number = 1, limit: number = 50): Promise<BackupHistoryItem[] | Record<string, unknown>> => {
  const response = await api.get(`/backup/history?page=${page}&limit=${limit}`);
  return response.data?.data || response.data || [];
};

export const restoreBackup = async (backupId: string): Promise<Record<string, unknown>> => {
  const response = await api.post('/backup/restore', {
    backupId,
    confirmation: 'CONFIRM_RESTORE',
  });
  return response.data;
};

export const reloadBackupScheduler = async (): Promise<Record<string, unknown>> => {
  const response = await api.post('/backup/reload-scheduler');
  return response.data;
};

export const uploadBackup = async (
  file: File,
  onProgress?: (percent: number) => void
): Promise<BackupHistoryItem> => {
  return backupService.uploadBackup(file, onProgress);
};

export const deleteBackup = async (backupId: string): Promise<Record<string, unknown>> => {
  const response = await api.delete(`/backup/${backupId}`);
  return response.data;
};

export const downloadBackup = async (backupId: string, fileName?: string): Promise<void> => {
  const response = await api.get(`/backup/download/${backupId}`, {
    responseType: 'blob',
  });
  const blob = new Blob([response.data]);
  const url = window.URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName || 'backup.zip';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.URL.revokeObjectURL(url);
};
