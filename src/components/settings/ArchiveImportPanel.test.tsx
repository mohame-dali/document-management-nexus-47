import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import ArchiveImportPanel from './ArchiveImportPanel';

const mockUseAuth = vi.fn();
const mockImportDocumentsJson = vi.fn();
const mockUploadCourrierPdfs = vi.fn();

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => mockUseAuth(),
}));

vi.mock('@/contexts/LanguageProvider', () => ({
  useLanguage: () => ({
    language: 'fr',
    setLanguage: vi.fn(),
    t: (key: string) => key,
  }),
}));

vi.mock('@/i18n/useDirection', () => ({
  useDirection: () => ({ dir: 'ltr', isRTL: false }),
}));

vi.mock('@/services/archiveImportService', () => ({
  importDocumentsJson: (payload: unknown) => mockImportDocumentsJson(payload),
  uploadCourrierPdfs: (payload: unknown, onProgress?: (p: number) => void) =>
    mockUploadCourrierPdfs(payload, onProgress),
}));

vi.mock('sonner', () => ({
  toast: {
    success: vi.fn(),
    warning: vi.fn(),
    error: vi.fn(),
  },
}));

describe('ArchiveImportPanel', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('blocks non-Admin users from viewing or submitting imports', () => {
    mockUseAuth.mockReturnValue({
      currentUser: { _id: 'u-dir', role: 'Director' },
    });

    render(<ArchiveImportPanel />);
    expect(screen.getByText(/strictement réservée à l'administrateur/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Envoyer les PDF/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Importer le JSON/i })).not.toBeInTheDocument();
  });

  it('allows Admin to upload yearly PDFs and displays summary metrics', async () => {
    mockUseAuth.mockReturnValue({
      currentUser: { _id: 'u-admin', role: 'Admin' },
    });
    mockUploadCourrierPdfs.mockImplementation(async (_payload, onProgress) => {
      onProgress?.(100);
      return {
        success: true,
        year: '2022',
        direction: 'Incoming-Doc',
        targetDirectory: 'courrier/2022/Incoming-Doc',
        savedCount: 2,
        skippedCount: 1,
        linkedDocumentsCount: 2,
        savedFiles: ['10.pdf', '11.pdf'],
        skippedFiles: ['12.pdf'],
        errors: [],
      };
    });

    render(<ArchiveImportPanel />);

    fireEvent.click(screen.getByRole('button', { name: '2022' }));

    const pdfInput = screen.getByLabelText(/Sélection multiple de fichiers \.pdf/i) as HTMLInputElement;
    const f1 = new File(['%PDF-1.4\n'], '10.pdf', { type: 'application/pdf' });
    const f2 = new File(['%PDF-1.4\n'], '11.pdf', { type: 'application/pdf' });
    fireEvent.change(pdfInput, { target: { files: [f1, f2] } });

    expect(screen.getByText(/Fichiers sélectionnés : 2 PDF/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Envoyer les PDF/i }));

    await waitFor(() => {
      expect(mockUploadCourrierPdfs).toHaveBeenCalledWith(
        expect.objectContaining({
          year: '2022',
          direction: 'Incoming-Doc',
          overwrite: false,
          files: [f1, f2],
        }),
        expect.any(Function)
      );
    });

    await waitFor(() => {
      expect(screen.getByText(/Résumé de l'import PDF/i)).toBeInTheDocument();
      expect(screen.getByText('Enregistrés')).toBeInTheDocument();
      expect(screen.getByText('Liés en base')).toBeInTheDocument();
    });
  });

  it('parses JSON archive file, shows 3-record preview, and triggers importDocumentsJson', async () => {
    mockUseAuth.mockReturnValue({
      currentUser: { _id: 'u-admin', role: 'Admin' },
    });
    mockImportDocumentsJson.mockResolvedValue({
      success: true,
      targetCollection: 'incomingdocuments',
      insertedCount: 4,
      skippedCount: 0,
      missingPdfCount: 1,
      errors: [],
    });

    render(<ArchiveImportPanel />);

    const sampleRecords = [
      { serialNumber: 1, year: 2023, correspondenceNumber: '1/2023', subject: 'Note un', scannedDocument: 'courrier/2023/Incoming-Doc/1.pdf' },
      { serialNumber: 2, year: 2023, correspondenceNumber: '2/2023', subject: 'Note deux' },
      { serialNumber: 3, year: 2023, correspondenceNumber: '3/2023', subject: 'Note trois' },
      { serialNumber: 4, year: 2023, correspondenceNumber: '4/2023', subject: 'Note quatre (hors aperçu)' },
    ];

    const jsonInput = screen.getByLabelText(/Sélectionner un fichier \.json/i) as HTMLInputElement;
    const jsonFile = new File([JSON.stringify(sampleRecords)], 'incoming_2023.json', {
      type: 'application/json',
    });
    Object.defineProperty(jsonFile, 'text', {
      value: async () => JSON.stringify(sampleRecords),
    });

    fireEvent.change(jsonInput, { target: { files: [jsonFile] } });

    await waitFor(() => {
      expect(screen.getByText(/Nombre d'enregistrements détectés : 4/i)).toBeInTheDocument();
      expect(screen.getByText('Note un')).toBeInTheDocument();
      expect(screen.getByText('Note trois')).toBeInTheDocument();
      expect(screen.queryByText('Note quatre (hors aperçu)')).not.toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Importer le JSON/i }));

    await waitFor(() => {
      expect(mockImportDocumentsJson).toHaveBeenCalledWith({
        targetCollection: 'incomingdocuments',
        documents: sampleRecords,
        skipDuplicates: true,
      });
    });

    await waitFor(() => {
      expect(screen.getByText(/Résumé de l'import JSON/i)).toBeInTheDocument();
      expect(screen.getByText('Insérés')).toBeInTheDocument();
      expect(screen.getByText('PDF manquants sur disque')).toBeInTheDocument();
    });
  });
});
