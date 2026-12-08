import api from './apiService';

export type ArchiveTargetCollection = 'incomingdocuments' | 'outgoingdocuments';
export type CourrierDirection = 'Incoming-Doc' | 'Outgoing-Doc';

export interface ArchiveImportErrorItem {
  index?: number;
  filename?: string;
  serialNumber?: number | string | null;
  correspondenceNumber?: string | null;
  message: string;
}

export interface JsonArchiveImportResult {
  success: boolean;
  targetCollection: ArchiveTargetCollection;
  insertedCount: number;
  skippedCount: number;
  missingPdfCount: number;
  errors: ArchiveImportErrorItem[];
}

export interface PdfBatchUploadResult {
  success: boolean;
  year: string;
  direction: CourrierDirection;
  targetDirectory: string;
  savedCount: number;
  skippedCount: number;
  linkedDocumentsCount: number;
  savedFiles: string[];
  skippedFiles: string[];
  errors: ArchiveImportErrorItem[];
}

export async function importDocumentsJson(payload: {
  targetCollection: ArchiveTargetCollection;
  documents: Record<string, unknown>[];
  skipDuplicates: boolean;
}): Promise<JsonArchiveImportResult> {
  const response = await api.post('/admin/import-documents-json', payload, {
    timeout: 300000,
  });
  return response.data;
}

export async function uploadCourrierPdfs(
  payload: {
    files: File[];
    year: string;
    direction: CourrierDirection;
    overwrite: boolean;
  },
  onProgress?: (percent: number) => void
): Promise<PdfBatchUploadResult> {
  const formData = new FormData();
  formData.append('year', payload.year);
  formData.append('direction', payload.direction);
  formData.append('overwrite', String(payload.overwrite));

  for (const file of payload.files) {
    formData.append('files', file);
  }

  const response = await api.post('/admin/upload-courrier-pdfs', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
    timeout: 300000,
    onUploadProgress: (progressEvent) => {
      if (onProgress && progressEvent.total) {
        const percent = Math.round((progressEvent.loaded * 100) / progressEvent.total);
        onProgress(percent);
      }
    },
  });

  return response.data;
}
