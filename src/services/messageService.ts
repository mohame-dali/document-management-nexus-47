import api from './apiService';
import { Message } from '@/types';

export const getMessages = async (type?: 'inbox' | 'sent' | 'all'): Promise<{ 
  data: Message[]; 
  count: number;
  unreadCount: number; 
  inboxCount?: number;
  sentCount?: number;
  oneToOneCount: number;
  groupCount: number;
}> => {
  try {
    const url = type && type !== 'all' ? `/messages?type=${type}` : '/messages';
    const response = await api.get(url);
    return response.data;
  } catch (error) {
    console.error('Error fetching messages:', error);
    throw error;
  }
};

export const getMessage = async (id: string): Promise<Message> => {
  try {
    const response = await api.get(`/messages/${id}`);
    return response.data.data || response.data;
  } catch (error) {
    console.error('Error fetching message:', error);
    throw error;
  }
};

export const sendMessage = async (
  recipientIds: string[],
  subject: string,
  content: string,
  attachments?: File[],
  priority?: 'normal' | 'high' | 'urgent'
): Promise<Message> => {
  try {
    const formData = new FormData();

    // Handle recipientIds - ensure it's an array
    if (Array.isArray(recipientIds)) {
      recipientIds.forEach(id => formData.append('recipientIds', id));
    } else {
      formData.append('recipientIds', recipientIds as string);
    }

    formData.append('subject', subject);
    formData.append('content', content);
    if (priority) {
      formData.append('priority', priority);
    }

    if (attachments && attachments.length > 0) {
      attachments.forEach(file => {
        formData.append('attachments', file);
      });
    }

    const response = await api.post('/messages', formData);

    return response.data.data || response.data;
  } catch (error) {
    console.error('Error sending message:', error);
    throw error;
  }
};

export const markAsRead = async (messageId: string): Promise<Message> => {
  try {
    const response = await api.put(`/messages/${messageId}/read`);
    return response.data.data || response.data;
  } catch (error) {
    console.error('Error marking message as read:', error);
    throw error;
  }
};

export const markAllAsRead = async (): Promise<{ success: boolean; updated: number }> => {
  try {
    const response = await api.put('/messages/read-all');
    return response.data;
  } catch (error) {
    console.error('Error marking all messages as read:', error);
    throw error;
  }
};

export const deleteMessage = async (messageId: string): Promise<void> => {
  try {
    await api.delete(`/messages/${messageId}`);
  } catch (error) {
    console.error('Error deleting message:', error);
    throw error;
  }
};

export const getUnreadCount = async (): Promise<{ count: number }> => {
  try {
    const response = await api.get('/messages/unread/count');
    return response.data;
  } catch (error) {
    console.error('Error fetching unread count:', error);
    throw error;
  }
};

export const searchMessages = async (query: string): Promise<Message[]> => {
  try {
    const response = await api.get(`/messages/search?q=${encodeURIComponent(query)}`);
    return response.data.data || response.data;
  } catch (error) {
    console.error('Error searching messages:', error);
    throw error;
  }
};

export const getConversation = async (userId: string): Promise<Message[]> => {
  try {
    const response = await api.get(`/messages/conversation/${userId}`);
    return response.data.data || response.data;
  } catch (error) {
    console.error('Error fetching conversation:', error);
    throw error;
  }
};

export interface MessageAttachmentItem {
  path?: string;
  filename?: string;
  originalName?: string;
  mimetype?: string;
  size?: number;
  [key: string]: unknown;
}

export const downloadAttachment = async (attachment: MessageAttachmentItem, openInNewTab = false): Promise<void> => {
  try {
    let filename = '';
    // Priorité 1 : extraire depuis path (nom réel Multer, présent partout sur anciens et nouveaux messages)
    if (attachment.path) {
      const fromPath = attachment.path.split(/[/\\]/).pop() || '';
      if (fromPath) {
        filename = fromPath;
      }
    }
    // Priorité 2 : fallback sur filename (nom réel Multer ou nom enregistré)
    if (!filename && attachment.filename) {
      filename = attachment.filename;
    }
    // Priorité 3 : fallback sur originalName (nom lisible)
    if (!filename && attachment.originalName) {
      filename = attachment.originalName;
    }

    if (!filename) {
      throw new Error('Nom de fichier manquant');
    }

    // Fetch the file with auth headers and blob responseType
    const response = await api.get(`/messages/attachments/${encodeURIComponent(filename)}`, {
      responseType: 'blob',
    });

    const contentType = String(response.headers['content-type'] || '').toLowerCase();
    const rawBlob = response.data instanceof Blob
      ? response.data
      : new Blob([response.data], { type: contentType || 'application/octet-stream' });
    const effectiveType = (rawBlob.type || contentType).toLowerCase();
    if (
      rawBlob.size === 0 ||
      effectiveType.includes('application/json') ||
      effectiveType.includes('text/html')
    ) {
      throw new Error('تعذر تحميل الملف المرفق');
    }
    const blob = rawBlob.type
      ? rawBlob
      : new Blob([rawBlob], {
          type: contentType || 'application/octet-stream',
        });
    const blobUrl = window.URL.createObjectURL(blob);

    // Nom de fichier à sauvegarder pour l'utilisateur (préférer originalName s'il existe)
    const downloadDisplayName = attachment.originalName || filename;

    if (openInNewTab) {
      window.open(blobUrl, '_blank');
      // Revoke after delay to allow browser to open it
      setTimeout(() => window.URL.revokeObjectURL(blobUrl), 60000);
    } else {
      const link = document.createElement('a');
      link.href = blobUrl;
      link.download = downloadDisplayName;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setTimeout(() => window.URL.revokeObjectURL(blobUrl), 10000);
    }
  } catch (error) {
    console.error('Error downloading attachment:', error);
    throw error;
  }
};

