
export interface User {
  _id: string;
  id?: string;
  username: string;
  name?: string;
  nom?: string;
  prenom?: string;
  email?: string;
  avatar?: string;
  role: 'Director' | 'Admin' | 'AdminDepartment' | 'AdminTuningDesk' | 'User';
  departments: Department[];
  activeDepartment: Department | null;
  photo: string;
  isActive: boolean;
  isDeleted?: boolean;
  deletedAt?: string | null;
  failedLoginAttempts?: number;
  lockUntil?: string | null;
  createdAt: string;
  personnelId?: string | null;
}

export interface PersonnelSummary {
  _id: string;
  nom?: string;
  prenom?: string;
  poste?: string;
}

export interface ResponsibleUserRef {
  _id: string;
  id?: string;
  username: string;
  name?: string;
  nom?: string;
  prenom?: string;
  role?: UserRole;
  photo?: string;
  isActive?: boolean;
  isDeleted?: boolean;
  departments?: Array<Department | string>;
  activeDepartment?: Department | string | null;
  personnelId?: string | PersonnelSummary | null;
}

export interface Department {
  _id: string;
  name: string;
  code?: string;
  description?: string;
  isActive: boolean;
  createdAt: string;
  createdBy?: User | string;
}

export interface Folder {
  _id: string;
  name: string;
  description?: string;
  parent: string | null | Folder;
  department: string | Department;
  status: 'En cours' | 'Fermé';
  createdBy: string | User;
  createdAt: string;
  documentCount?: number;
}

export interface DocumentIndexingInfo {
  overallStatus: 'indexed' | 'pending' | 'failed';
  ocrStatus: 'pending' | 'processing' | 'completed' | 'failed' | null;
  ocrError?: string | null;
  hasOcrText: boolean;
  hasScannedFile: boolean;
  ragIndexed: boolean;
  indexError?: string | null;
  lastIndexedAt?: string | null;
  embeddingModel?: string | null;
  embeddingDimension?: number | null;
}

export interface DocumentVersion {
  version: number;
  filePath: string;
  ocrText?: string | null;
  ocrStatus?: 'pending' | 'processing' | 'completed' | 'failed' | null;
  ocrError?: string | null;
  sha256?: string | null;
  fileSize?: number | null;
  uploadedBy?: User | string | null;
  uploadedAt?: string;
  note?: string;
}

export interface IncomingDocument {
  _id: string;
  serialNumber: number;
  year: number;
  arrivalDate: string;
  correspondenceNumber: string;
  correspondenceDate: string;
  typeDocument?: string;
  activity?: string;
  dateActivity?: string;
  source?: string;
  subject: string;
  scannedDocument?: string;
  currentVersion?: number;
  versions?: DocumentVersion[];
  ocrText?: string;
  ocrStatus?: 'pending' | 'processing' | 'completed' | 'failed' | null;
  ocrError?: string | null;
  isIndexed?: boolean;
  indexError?: string | null;
  lastIndexAttempt?: string | null;
  indexingInfo?: DocumentIndexingInfo;
  status?: string;
  referenceId?: string | null;
  assignedTo: Array<{
    id: Department | string;
    name: string;
  }>;
  answer?: OutgoingDocument | string | null;
  responsibleUser?: ResponsibleUserRef | string | null;
  folder?: Folder | string | null;
  isDeleted?: boolean;
  createdAt: string;
}

export interface OutgoingDocument {
  _id: string;
  serialNumber: number;
  year: number;
  issueDate: string;
  typeDocument?: string;
  source: {
    id: Department | string;
    name: string;
  };
  assignedTo?: string[];
  pourInfo?: string[];
  recipients?: string[];
  recipient?: string;
  subject: string;
  ocrText?: string;
  ocrStatus?: 'pending' | 'processing' | 'completed' | 'failed' | null;
  ocrError?: string | null;
  isIndexed?: boolean;
  indexError?: string | null;
  lastIndexAttempt?: string | null;
  indexingInfo?: DocumentIndexingInfo;
  scannedDocument?: string;
  currentVersion?: number;
  versions?: DocumentVersion[];
  reference?: IncomingDocument | string | null;
  referenceId?: string | null;
  folder?: Folder | string | null;
  isDeleted?: boolean;
  createdAt: string;
}

export interface ActivityNotification {
  _id: string;
  documentId: IncomingDocument | string;
  activity: string;
  dateActivity: string;
  notificationType: 'today' | 'tomorrow' | '2days' | '3days' | 'overdue' | 'document_assigned' | 'responsible_assigned';
  recipients: Array<{
    userId: User | string;
    read: boolean;
    readAt?: string;
  }>;
  message: string;
  title: string;
  type: 'success' | 'warning' | 'error' | 'info' | 'document_created' | 'document_updated' | 'user_created' | 'user_updated' | 'department_created' | 'department_updated';
  isRead: boolean;
  isActive: boolean;
  createdAt: string;
}

export interface Message {
  _id: string;
  id?: string;
  sender: User | string;
  recipients: {
    user: User | string;
    read: boolean;
    readAt?: string;
  }[];
  subject: string;
  content: string;
  priority?: 'normal' | 'high' | 'urgent';
  attachments?: Array<{
    filename?: string;
    originalName?: string;
    path?: string;
    size?: number;
    mimetype?: string;
    url?: string;
  }>;
  messageType?: 'one-to-one' | 'one-to-many';
  crossDepartment?: boolean;
  isRead?: boolean;
  isSender?: boolean;
  recipientCount?: number;
  createdAt: string;
  updatedAt?: string;
}

export type PriorityType = 'low' | 'normal' | 'high' | 'urgent';
export type FolderStatus = 'En cours' | 'Fermé';
export type UserRole = 'Director' | 'Admin' | 'AdminDepartment' | 'AdminTuningDesk' | 'User';

export * from './hr';
