import axios from 'axios';
import { DocumentIndexingInfo, IncomingDocument, OutgoingDocument } from '@/types';

const API_URL = import.meta.env.VITE_API_URL || '/api';

// Set up axios defaults
axios.defaults.withCredentials = true;

// Create axios instance with proper configuration
const api = axios.create({
  baseURL: API_URL,
  withCredentials: true,
});

// Add token to requests
api.interceptors.request.use((config) => {
  const token = localStorage.getItem('token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// Dashboard high-performance count aggregation
export interface DashboardStatsData {
  year: number;
  incomingTotal: number;
  outgoingTotal: number;
  pending: number;
  totalDocuments: number;
}

export const getDashboardStatsAPI = async (year?: string | number): Promise<DashboardStatsData> => {
  try {
    const params = year ? `?year=${year}` : '';
    const response = await api.get(`/dashboard/stats${params}`);
    return response.data.data;
  } catch (error) {
    console.error('Error fetching dashboard stats:', error);
    throw error;
  }
};

export interface DashboardCriticalAuditItem {
  _id: string;
  action: string;
  entityType: string;
  entityId: string;
  username: string;
  role: string;
  createdAt: string;
}

export interface ExecutiveFollowUpDocument {
  _id: string;
  serialNumber: number;
  year: number;
  subject: string;
  correspondenceNumber?: string;
  arrivalDate?: string | null;
  activity?: string;
  dateActivity?: string | null;
  departments: string[];
  hasResponsible: boolean;
  isUrgentOrOverdue: boolean;
  urgencyStatus: 'overdue' | 'urgent' | 'unassigned';
}

export interface ExecutiveDashboardData {
  urgentOrOverdueCount: number;
  unassignedResponsibleCount: number;
  pendingHrRequestsCount: number;
  followUpDocuments: ExecutiveFollowUpDocument[];
}

export interface DashboardSummaryData {
  role: string;
  isRHAdmin: boolean;
  year: number;
  timestamp: string;
  executive?: ExecutiveDashboardData;
  admin?: {
    system: {
      mongodb: 'connected' | 'disconnected';
      aiWorker: {
        alive: boolean;
        pid: number | null;
        engine: string;
        chatModel: string;
        embeddingModel: string;
        chatInstalled: boolean;
        embeddingInstalled: boolean;
        modelsReady: boolean;
      };
      semanticIndex: {
        indexedDocs: number;
        failedDocs: number;
        totalVectors: number;
      };
    };
    pendingPersonnelCount: number;
    recentCriticalAudit: DashboardCriticalAuditItem[];
  };
  bureauOrdre?: {
    todayIncoming: number;
    todayOutgoing: number;
    unroutedIncoming: number;
    activeOcrJobs: number;
  };
  hr?: {
    activePersonnel: number;
    pendingAccounts: number;
    todayAttendance: {
      present: number;
      absent: number;
    };
    pendingDeclarations: number;
  };
  director?: {
    incomingTotal: number;
    outgoingTotal: number;
    unansweredIncoming: number;
    unansweredUrgentIncoming: number;
    activeDepartments: number;
  };
  department?: {
    departmentId: string | null;
    departmentName: string;
    unansweredIncoming: number;
    urgentIncoming: number;
    unreadMessagesCount: number;
    myPersonnelId: string | null;
    recentMessages: Array<{
      _id: string;
      subject: string;
      priority: 'normal' | 'high' | 'urgent';
      senderUsername: string;
      read: boolean;
      createdAt: string;
    }>;
  };
}

export interface SystemHealthResponse {
  success: boolean;
  status: string;
  database: 'connected' | 'disconnected';
  uptime: number;
  timestamp: string;
}

export interface AdminCollectionStat {
  name:
    | 'incomingdocuments'
    | 'outgoingdocuments'
    | 'personnels'
    | 'users'
    | 'departments'
    | 'auditlogs'
    | 'semanticindexes';
  count: number;
}

export interface AdminDiskStat {
  id: 'courrier' | 'backup';
  path: string;
  available: boolean;
  totalBytes: number;
  usedBytes: number;
  freeBytes: number;
  totalGb: number;
  usedGb: number;
  freeGb: number;
  usedPercent: number;
  freePercent: number;
  lowSpaceAlert: boolean;
  error?: string;
}

export interface AdminSystemHealthData {
  timestamp: string;
  mongodb: {
    readyState: number;
    readyStateLabel: string;
    connected: boolean;
    dbName: string;
    serverVersion: string | null;
    stats: {
      dataSizeBytes: number;
      storageSizeBytes: number;
      indexSizeBytes: number;
      totalSizeBytes: number;
      objects: number;
      collectionsCount: number;
    };
  };
  collections: AdminCollectionStat[];
  disks: AdminDiskStat[];
  lowDiskSpaceAlert: boolean;
}

export const getDashboardSummaryAPI = async (year?: string | number): Promise<DashboardSummaryData> => {
  const params = year ? `?year=${year}` : '';
  const response = await api.get(`/dashboard/summary${params}`);
  return response.data.data;
};

export const getSystemHealthAPI = async (): Promise<SystemHealthResponse> => {
  const response = await api.get('/health');
  return response.data;
};

export const getAdminSystemHealthAPI = async (): Promise<AdminSystemHealthData> => {
  const response = await api.get('/admin/system-health');
  return response.data.data;
};

export const exportAdminCollectionJSONAPI = async (collectionName: string): Promise<string> => {
  const response = await api.get(`/admin/collections/${encodeURIComponent(collectionName)}/export`, {
    responseType: 'blob',
  });

  const contentDisposition = String(response.headers?.['content-disposition'] || '');
  const filenameMatch = contentDisposition.match(/filename="?([^";\n]+)"?/i);
  const dateStamp = new Date().toISOString().slice(0, 10);
  const filename = filenameMatch?.[1] || `${collectionName}-export-${dateStamp}.json`;

  const blob = new Blob([response.data], { type: 'application/json;charset=utf-8' });
  const downloadUrl = window.URL.createObjectURL(blob);

  const link = document.createElement('a');
  link.href = downloadUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.URL.revokeObjectURL(downloadUrl);

  return filename;
};

export const triggerReindexFailedAPI = async (): Promise<{
  success: boolean;
  message: string;
  data?: {
    status?: string;
    totalSucceeded?: number;
    totalFailed?: number;
  };
}> => {
  const response = await api.post('/admin/reindex-failed', { force: false, limit: 200 });
  return response.data;
};

// Advanced Search API calls
export const getAvailableYears = async (type: 'all' | 'incoming' | 'outgoing' = 'all'): Promise<number[]> => {
  try {
    const promises: Promise<(number | string)[]>[] = [];
    if (type === 'all' || type === 'incoming') {
      promises.push(
        api.get('/incoming-documents/years/available')
          .then(res => res.data?.data || [])
          .catch(() => [])
      );
    }
    if (type === 'all' || type === 'outgoing') {
      promises.push(
        api.get('/outgoing-documents/years/available')
          .then(res => res.data?.data || [])
          .catch(() => [])
      );
    }
    const results = await Promise.all(promises);
    const set = new Set<number>();
    results.flat().forEach((y: number | string) => {
      const num = parseInt(String(y), 10);
      if (!isNaN(num)) set.add(num);
    });
    return Array.from(set).sort((a, b) => b - a);
  } catch (error) {
    console.error('Error fetching available years:', error);
    return [];
  }
};

export const advancedSearchDocuments = async (filters: {
  keyword?: string;
  documentType?: 'all' | 'incoming' | 'outgoing';
  year?: string;
  years?: number[];
  includeOcr?: boolean;
  dateFrom?: string;
  dateTo?: string;
  serialNumber?: string;
  subject?: string;
  source?: string;
  page?: number;
  limit?: number;
}): Promise<{ 
  incoming: IncomingDocument[]; 
  outgoing: OutgoingDocument[];
  hasMore?: boolean;
  totalCount?: number;
}> => {
  try {
    const results = { incoming: [], outgoing: [], hasMore: false, totalCount: 0 };
    
    // Build search parameters
    const params = new URLSearchParams();
    if (filters.keyword) params.append('q', filters.keyword);
    if (filters.years && filters.years.length > 0) {
      filters.years.forEach(y => params.append('years[]', y.toString()));
    } else if (filters.year) {
      params.append('year', filters.year);
    }
    if (filters.includeOcr !== undefined) {
      params.append('includeOcr', filters.includeOcr.toString());
    }
    if (filters.dateFrom) params.append('dateFrom', filters.dateFrom);
    if (filters.dateTo) params.append('dateTo', filters.dateTo);
    if (filters.serialNumber) params.append('serialNumber', filters.serialNumber);
    if (filters.subject) params.append('subject', filters.subject);
    if (filters.source) params.append('source', filters.source);
    if (filters.page) params.append('page', filters.page.toString());
    if (filters.limit) params.append('limit', filters.limit.toString());
    
    let incomingCount = 0;
    let outgoingCount = 0;
    let incomingHasMore = false;
    let outgoingHasMore = false;
    
    // Search incoming documents if needed
    if (filters.documentType === 'all' || filters.documentType === 'incoming') {
      try {
        const response = await api.get(`/incoming-documents/search?${params.toString()}`);
        results.incoming = response.data.data || response.data || [];
        incomingCount = response.data.totalCount || 0;
        incomingHasMore = response.data.hasMore || false;
      } catch (error) {
        console.error('Error searching incoming documents:', error);
      }
    }
    
    // Search outgoing documents if needed
    if (filters.documentType === 'all' || filters.documentType === 'outgoing') {
      try {
        const response = await api.get(`/outgoing-documents/search?${params.toString()}`);
        results.outgoing = response.data.data || response.data || [];
        outgoingCount = response.data.totalCount || 0;
        outgoingHasMore = response.data.hasMore || false;
      } catch (error) {
        console.error('Error searching outgoing documents:', error);
      }
    }
    
    // Calculate combined totals
    results.totalCount = incomingCount + outgoingCount;
    results.hasMore = incomingHasMore || outgoingHasMore;
    
    return results;
  } catch (error) {
    console.error('Error in advanced search:', error);
    throw error;
  }
};

// Incoming Documents API calls with server-side filters, sort & pagination
export const getIncomingDocuments = async (filters?: { 
  department?: string; 
  year?: string; 
  page?: number; 
  limit?: number; 
  q?: string;
  source?: string;
  status?: string;
  urgency?: boolean | string;
  typeDocument?: string;
  sortBy?: string;
  sortField?: string;
  sortDirection?: 'asc' | 'desc';
  sort?: string;
}): Promise<{
  data: IncomingDocument[];
  totalCount: number;
  page: number;
  limit: number;
  hasMore: boolean;
}> => {
  try {
    const params = new URLSearchParams();
    
    if (filters?.department && filters.department !== 'all') {
      params.append('department', filters.department);
    }
    
    if (filters?.year) {
      params.append('year', filters.year);
    }
    
    if (filters?.page) {
      params.append('page', filters.page.toString());
    }
    
    if (filters?.limit) {
      params.append('limit', filters.limit.toString());
    }

    if (filters?.q && filters.q.trim()) {
      params.append('q', filters.q.trim());
    }

    if (filters?.source && filters.source !== 'all_sources') {
      params.append('source', filters.source);
    }

    if (filters?.status && filters.status !== 'all') {
      params.append('status', filters.status);
    }

    if (filters?.urgency !== undefined && filters.urgency !== '' && filters.urgency !== false) {
      params.append('urgency', String(filters.urgency));
    }

    if (filters?.typeDocument && filters.typeDocument !== 'all_types') {
      params.append('typeDocument', filters.typeDocument);
    }

    if (filters?.sortBy) {
      params.append('sortBy', filters.sortBy);
    }

    if (filters?.sortField) {
      params.append('sortField', filters.sortField);
    }

    if (filters?.sortDirection) {
      params.append('sortDirection', filters.sortDirection);
    }

    if (filters?.sort) {
      params.append('sort', filters.sort);
    }
    
    const url = `/incoming-documents?${params.toString()}`;
    const response = await api.get(url);
    
    return {
      data: response.data.data || [],
      totalCount: response.data.totalCount || 0,
      page: response.data.page || 1,
      limit: response.data.limit || 20,
      hasMore: response.data.hasMore || false
    };
  } catch (error) {
    console.error('Error fetching incoming documents:', error);
    throw error;
  }
};

export const getIncomingDocument = async (id: string): Promise<IncomingDocument> => {
  try {
    // Ensure we're sending a clean string ID
    const objId = id as unknown as { _id?: string; id?: string };
    const cleanId = typeof id === 'object' ? objId?._id || objId?.id || String(id) : String(id);
    console.log('Fetching incoming document with ID:', cleanId);
    
    const response = await api.get(`/incoming-documents/${cleanId}`);
    return response.data.data || response.data;
  } catch (error) {
    console.error(`Error fetching incoming document with id ${id}:`, error);
    throw error;
  }
};

export const createIncomingDocument = async (documentData: FormData | Record<string, unknown>): Promise<IncomingDocument> => {
  try {
    const headers: Record<string, string> = {};
    
    if (!(documentData instanceof FormData)) {
      headers['Content-Type'] = 'application/json';
    }
    
    const response = await api.post('/incoming-documents', documentData, { headers });
    return response.data.data || response.data;
  } catch (error) {
    console.error('Error creating incoming document:', error);
    throw error;
  }
};

export const updateIncomingDocument = async (id: string, formData: FormData) => {
  try {
    const response = await api.put(`/incoming-documents/${id}`, formData, {
      headers: {
        'Content-Type': 'multipart/form-data',
      },
    });
    return response.data.data;
  } catch (error) {
    console.error('Error updating incoming document:', error);
    throw error;
  }
};

export const deleteIncomingDocument = async (documentId: string): Promise<void> => {
  try {
    await api.delete(`/incoming-documents/${documentId}`);
  } catch (error) {
    console.error('Error deleting incoming document:', error);
    throw error;
  }
};

export const assignResponsible = async (documentId: string, userId: string): Promise<IncomingDocument> => {
  try {
    const response = await api.put(`/incoming-documents/${documentId}/responsible`, { userId });
    return response.data.data || response.data;
  } catch (error) {
    console.error(`Error assigning responsible for document ${documentId}:`, error);
    throw error;
  }
};

export const addAnswer = async (documentId: string, outgoingDocumentId: string): Promise<IncomingDocument> => {
  try {
    const response = await api.post(`/incoming-documents/${documentId}/answer`, { 
      outgoingDocumentId 
    });
    return response.data.data || response.data;
  } catch (error) {
    console.error(`Error adding answer to document ${documentId}:`, error);
    throw error;
  }
};

export const assignIncomingToFolder = async (documentId: string, folderId: string): Promise<IncomingDocument> => {
  try {
    const response = await api.put(`/incoming-documents/${documentId}/folder`, { folderId });
    return response.data.data || response.data;
  } catch (error) {
    console.error(`Error assigning document ${documentId} to folder:`, error);
    throw error;
  }
};

export const reindexIncomingDocument = async (
  documentId: string
): Promise<{ data: IncomingDocument; indexingInfo?: DocumentIndexingInfo }> => {
  const response = await api.post(`/incoming-documents/${documentId}/reindex`);
  return {
    data: response.data.data || response.data,
    indexingInfo: response.data.indexingInfo,
  };
};

// Outgoing Documents API calls with server-side filters, sort & pagination
export const getOutgoingDocuments = async (filters?: { 
  department?: string; 
  year?: string; 
  page?: number; 
  limit?: number; 
  q?: string;
  typeDocument?: string;
  folderFilter?: string;
  sortBy?: string;
  sortField?: string;
  sortDirection?: 'asc' | 'desc';
  sort?: string;
}): Promise<{
  data: OutgoingDocument[];
  totalCount: number;
  page: number;
  limit: number;
  hasMore: boolean;
}> => {
  try {
    const params = new URLSearchParams();
    
    if (filters?.department && filters.department !== 'all') {
      params.append('department', filters.department);
    }
    
    if (filters?.year) {
      params.append('year', filters.year);
    }
    
    if (filters?.page) {
      params.append('page', filters.page.toString());
    }
    
    if (filters?.limit) {
      params.append('limit', filters.limit.toString());
    }

    if (filters?.q && filters.q.trim()) {
      params.append('q', filters.q.trim());
    }

    if (filters?.typeDocument && filters.typeDocument !== 'all_types') {
      params.append('typeDocument', filters.typeDocument);
    }

    if (filters?.folderFilter && filters.folderFilter !== 'all') {
      params.append('folderFilter', filters.folderFilter);
    }

    if (filters?.sortBy) {
      params.append('sortBy', filters.sortBy);
    }

    if (filters?.sortField) {
      params.append('sortField', filters.sortField);
    }

    if (filters?.sortDirection) {
      params.append('sortDirection', filters.sortDirection);
    }

    if (filters?.sort) {
      params.append('sort', filters.sort);
    }
    
    const url = `/outgoing-documents?${params.toString()}`;
    const response = await api.get(url);
    
    return {
      data: response.data.data || [],
      totalCount: response.data.totalCount || 0,
      page: response.data.page || 1,
      limit: response.data.limit || 20,
      hasMore: response.data.hasMore || false
    };
  } catch (error) {
    console.error('Error fetching outgoing documents:', error);
    throw error;
  }
};

export const getOutgoingDocument = async (id: string): Promise<OutgoingDocument> => {
  try {
    // Ensure we're sending a clean string ID
    const objId = id as unknown as { _id?: string; id?: string };
    const cleanId = typeof id === 'object' ? objId?._id || objId?.id || String(id) : String(id);
    console.log('Fetching outgoing document with ID:', cleanId);
    
    const response = await api.get(`/outgoing-documents/${cleanId}`);
    return response.data.data || response.data;
  } catch (error) {
    console.error(`Error fetching outgoing document with id ${id}:`, error);
    throw error;
  }
};

export const createOutgoingDocument = async (documentData: FormData | Record<string, unknown>): Promise<OutgoingDocument> => {
  try {
    const headers: Record<string, string> = {};
    
    if (!(documentData instanceof FormData)) {
      headers['Content-Type'] = 'application/json';
    }
    
    const response = await api.post('/outgoing-documents', documentData, { headers });
    return response.data.data || response.data;
  } catch (error) {
    console.error('Error creating outgoing document:', error);
    throw error;
  }
};

export const updateOutgoingDocument = async (id: string, formData: FormData) => {
  try {
    const response = await api.put(`/outgoing-documents/${id}`, formData, {
      headers: {
        'Content-Type': 'multipart/form-data',
      },
    });
    return response.data.data;
  } catch (error) {
    console.error('Error updating outgoing document:', error);
    throw error;
  }
};

export const deleteOutgoingDocument = async (documentId: string): Promise<void> => {
  try {
    await api.delete(`/outgoing-documents/${documentId}`);
  } catch (error) {
    console.error('Error deleting outgoing document:', error);
    throw error;
  }
};

export const assignOutgoingToFolder = async (documentId: string, folderId: string): Promise<OutgoingDocument> => {
  try {
    const response = await api.put(`/outgoing-documents/${documentId}/folder`, { folderId });
    return response.data.data || response.data;
  } catch (error) {
    console.error(`Error assigning outgoing document ${documentId} to folder:`, error);
    throw error;
  }
};

export const reindexOutgoingDocument = async (
  documentId: string
): Promise<{ data: OutgoingDocument; indexingInfo?: DocumentIndexingInfo }> => {
  const response = await api.post(`/outgoing-documents/${documentId}/reindex`);
  return {
    data: response.data.data || response.data,
    indexingInfo: response.data.indexingInfo,
  };
};

// Backward compatibility functions for existing code
export const getIncomingDocumentsList = async (filters?: { department?: string; year?: string }): Promise<IncomingDocument[]> => {
  try {
    const result = await getIncomingDocuments(filters);
    return result.data;
  } catch (error) {
    console.error('Error fetching incoming documents list:', error);
    throw error;
  }
};

export const getOutgoingDocumentsList = async (filters?: { department?: string; year?: string }): Promise<OutgoingDocument[]> => {
  try {
    const result = await getOutgoingDocuments(filters);
    return result.data;
  } catch (error) {
    console.error('Error fetching outgoing documents list:', error);
    throw error;
  }
};

// Search functionalities
export const searchIncomingDocuments = async (query: string): Promise<IncomingDocument[]> => {
  try {
    const response = await api.get(`/incoming-documents/search?q=${encodeURIComponent(query)}`);
    return response.data.data || response.data;
  } catch (error) {
    console.error('Error searching incoming documents:', error);
    throw error;
  }
};

export const searchOutgoingDocuments = async (query: string): Promise<OutgoingDocument[]> => {
  try {
    const response = await api.get(`/outgoing-documents/search?q=${encodeURIComponent(query)}`);
    return response.data.data || response.data;
  } catch (error) {
    console.error('Error searching outgoing documents:', error);
    throw error;
  }
};

// Get documents by department
export const getIncomingDocumentsByDepartment = async (departmentId: string): Promise<IncomingDocument[]> => {
  try {
    const response = await api.get(`/incoming-documents?department=${departmentId}`);
    return response.data.data || response.data;
  } catch (error) {
    console.error(`Error fetching incoming documents for department ${departmentId}:`, error);
    throw error;
  }
};

export const getOutgoingDocumentsByDepartment = async (departmentId: string): Promise<OutgoingDocument[]> => {
  try {
    const response = await api.get(`/outgoing-documents?department=${departmentId}`);
    return response.data.data || response.data;
  } catch (error) {
    console.error(`Error fetching outgoing documents for department ${departmentId}:`, error);
    throw error;
  }
};

// Document file access helper - Handles Windows & Linux absolute paths cleanly
export const getDocumentUrl = (documentPath: string): string => {
  if (!documentPath) return '';
  const trimmed = documentPath.trim();
  if (!trimmed) return '';

  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }

  // Normalize Windows backslashes first before stripping drive letters
  let cleanPath = trimmed.replace(/\\/g, '/');

  // Remove drive letters like "S:/" or "C:/"
  cleanPath = cleanPath.replace(/^[A-Za-z]:\//, '');

  // Extract served route prefix if path is an absolute server path containing /courrier/, /uploads/, or /api/
  const apiMatch = cleanPath.match(/(?:^|\/)(api\/.+)$/i);
  const courrierMatch = cleanPath.match(/(?:^|\/)(courrier\/.+)$/i);
  const uploadsMatch = cleanPath.match(/(?:^|\/)(uploads\/.+)$/i);

  if (apiMatch) {
    cleanPath = apiMatch[1];
  } else if (courrierMatch) {
    cleanPath = courrierMatch[1];
  } else if (uploadsMatch) {
    cleanPath = uploadsMatch[1];
  } else {
    cleanPath = cleanPath.replace(/^\/+/, '');
  }

  const baseUrl = API_URL.replace(/\/api\/?$/, '').replace(/\/+$/, '');
  const url = baseUrl ? `${baseUrl}/${cleanPath}` : `/${cleanPath}`;

  // Append token for protected iframe and file access
  const token = typeof window !== 'undefined' ? localStorage.getItem('token') : null;
  if (token && !url.includes('token=')) {
    const separator = url.includes('?') ? '&' : '?';
    return `${url}${separator}token=${encodeURIComponent(token)}`;
  }

  return url;
};

// Versioned protected file access helper (/api/files/:type/:id/:filename?version=N)
export const getDocumentVersionUrl = (
  type: 'incoming' | 'outgoing',
  documentId: string,
  filename: string,
  version?: number
): string => {
  if (!type || !documentId) return '';
  const rawName = (filename || 'document.pdf').split(/[\\/]/).pop() || 'document.pdf';
  const safeName = encodeURIComponent(rawName);
  const versionQuery = version && Number.isInteger(version) && version >= 1 ? `?version=${version}` : '';
  return getDocumentUrl(`/api/files/${type}/${documentId}/${safeName}${versionQuery}`);
};

// Document download helper - Updated to use fixed URL construction
export const downloadDocument = async (documentPath: string, filename?: string): Promise<void> => {
  try {
    const url = getDocumentUrl(documentPath);
    const token = typeof window !== 'undefined' ? localStorage.getItem('token') : null;
    const response = await axios.get(url, {
      responseType: 'blob',
      withCredentials: true,
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    });
    
    const blob = new Blob([response.data], { type: 'application/pdf' });
    const downloadUrl = window.URL.createObjectURL(blob);
    
    const link = document.createElement('a');
    link.href = downloadUrl;
    link.download = filename || documentPath.split(/[\\/]/).pop() || 'document.pdf';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    
    window.URL.revokeObjectURL(downloadUrl);
  } catch (error) {
    console.error('Error downloading document:', error);
    throw error;
  }
};
