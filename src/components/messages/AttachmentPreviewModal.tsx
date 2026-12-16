import React, { useEffect, useRef, useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Download, ExternalLink, FileText, Loader2, AlertCircle, RefreshCw } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageProvider';
import { useDirection } from '@/i18n/useDirection';
import api from '@/services/apiService';

interface AttachmentPreviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  filename?: string;
  fileUrl?: string; // URL vers l'API ou chemin relatif Multer
  localBlob?: Blob | File | null; // Pour preview avant envoi (Fichier local direct)
}

const IMAGE_EXTENSIONS = new Set(['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp', 'svg']);

function extractExtension(filename?: string, fileUrl?: string): string {
  const cleanName = (filename || '').split('?')[0].split('#')[0].trim();
  if (cleanName.includes('.')) {
    return cleanName.split('.').pop()?.toLowerCase() || '';
  }
  const cleanUrl = (fileUrl || '').split('?')[0].split('#')[0].trim();
  if (cleanUrl.includes('.')) {
    return cleanUrl.split('.').pop()?.toLowerCase() || '';
  }
  return '';
}

function buildAttachmentRequestConfig(fileUrl: string): { url: string; baseURL?: string } {
  const trimmed = fileUrl.trim();
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    return { url: trimmed, baseURL: '' };
  }
  if (trimmed.startsWith('/api/')) {
    return { url: trimmed.slice(4) }; // strips '/api' so axios api instance uses configured baseURL cleanly
  }
  if (trimmed.startsWith('api/')) {
    return { url: `/${trimmed.slice(4)}` };
  }
  const diskName = trimmed.split(/[/\\]/).pop() || trimmed;
  return { url: `/messages/attachments/${encodeURIComponent(diskName)}` };
}

export const AttachmentPreviewModal: React.FC<AttachmentPreviewModalProps> = ({
  isOpen,
  onClose,
  filename = '',
  fileUrl,
  localBlob = null,
}) => {
  const { t, language } = useLanguage();
  const { dir } = useDirection();
  const isFr = language === 'fr';
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [isDownloading, setIsDownloading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [errorStatus, setErrorStatus] = useState<number | null>(null);
  const [retryTick, setRetryTick] = useState<number>(0);

  const tRef = useRef(t);
  tRef.current = t;

  const extension = extractExtension(filename, fileUrl);
  const isPdf = extension === 'pdf';
  const isImage = IMAGE_EXTENSIONS.has(extension);
  const canPreviewInline = isPdf || isImage;

  useEffect(() => {
    let active = true;
    let createdUrl: string | null = null;
    const controller = new AbortController();

    if (!isOpen) {
      setBlobUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return null;
      });
      setIsLoading(false);
      setError(null);
      setErrorStatus(null);
      return;
    }

    // 1. Si un Blob / File local est directement passé (ex: avant envoi)
    if (localBlob) {
      createdUrl = URL.createObjectURL(localBlob);
      setBlobUrl(createdUrl);
      setIsLoading(false);
      setError(null);
      return () => {
        if (createdUrl) URL.revokeObjectURL(createdUrl);
      };
    }

    // 2. Pour les fichiers non prévisualisables en ligne (.docx, .xlsx, etc.),
    // ne pas bloquer l'affichage avec un spinner : proposer directement le téléchargement
    if (!canPreviewInline) {
      setBlobUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return null;
      });
      setIsLoading(false);
      setError(null);
      return;
    }

    // 3. Si on a une fileUrl distante pour PDF ou Image
    if (!fileUrl) {
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setError(null);
    setErrorStatus(null);

    const fetchFile = async () => {
      try {
        const reqCfg = buildAttachmentRequestConfig(fileUrl);
        const response = await api.get(reqCfg.url, {
          ...(reqCfg.baseURL !== undefined ? { baseURL: reqCfg.baseURL } : {}),
          responseType: 'blob',
          signal: controller.signal,
          timeout: 25000,
        });

        if (!active) return;

        const headerContentType = String(response.headers?.['content-type'] || '').toLowerCase();
        const rawBlob =
          response.data instanceof Blob
            ? response.data
            : new Blob([response.data], {
                type: headerContentType || 'application/octet-stream',
              });

        const effectiveType = (rawBlob.type || headerContentType).toLowerCase();
        if (
          effectiveType.includes('text/html') ||
          effectiveType.includes('application/json') ||
          rawBlob.size === 0
        ) {
          throw new Error(tRef.current('messages.attachmentLoadError'));
        }

        // Forcer le type correct si le header serveur est générique
        let finalBlob = rawBlob;
        if (isPdf && !effectiveType.includes('pdf')) {
          finalBlob = new Blob([rawBlob], { type: 'application/pdf' });
        } else if (isImage && !effectiveType.startsWith('image/')) {
          const imgSubtype = extension === 'jpg' ? 'jpeg' : extension === 'svg' ? 'svg+xml' : extension;
          finalBlob = new Blob([rawBlob], { type: `image/${imgSubtype}` });
        }

        createdUrl = URL.createObjectURL(finalBlob);
        setBlobUrl((prev) => {
          if (prev) URL.revokeObjectURL(prev);
          return createdUrl;
        });
      } catch (err: unknown) {
        if (!active) return;
        const errObj = err as { name?: string; code?: string; message?: string; response?: { status?: number } };
        if (errObj?.name === 'AbortError' || errObj?.code === 'ERR_CANCELED') {
          return;
        }
        console.error('Erreur chargement aperçu pièce jointe:', err);
        const status = errObj?.response?.status ?? null;
        setErrorStatus(status);
        if (status === 404) {
          setError(
            isFr
              ? 'Fichier introuvable sur le serveur (supprimé ou déplacé).'
              : 'الملف غير موجود على الخادم (ربما تم حذفه أو نقله).'
          );
        } else if (status === 403) {
          setError(
            isFr
              ? "Vous n'êtes pas autorisé à accéder à cette pièce jointe."
              : 'غير مصرح لك بالوصول إلى هذه القطعة المرفقة.'
          );
        } else {
          setError(
            err instanceof Error && err.message
              ? err.message
              : tRef.current('messages.attachmentLoadError')
          );
        }
      } finally {
        if (active) setIsLoading(false);
      }
    };

    void fetchFile();

    return () => {
      active = false;
      controller.abort();
      if (createdUrl) {
        URL.revokeObjectURL(createdUrl);
      }
    };
  }, [isOpen, fileUrl, localBlob, isPdf, isImage, canPreviewInline, extension, retryTick]);

  const triggerBlobDownload = (url: string) => {
    const a = document.createElement('a');
    a.href = url;
    a.download = filename || 'document';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const handleDownload = async () => {
    if (blobUrl) {
      triggerBlobDownload(blobUrl);
      return;
    }
    if (!fileUrl) return;

    try {
      setIsDownloading(true);
      setError(null);
      const reqCfg = buildAttachmentRequestConfig(fileUrl);
      const response = await api.get(reqCfg.url, {
        ...(reqCfg.baseURL !== undefined ? { baseURL: reqCfg.baseURL } : {}),
        responseType: 'blob',
        timeout: 30000,
      });
      const contentType = String(response.headers?.['content-type'] || '').toLowerCase();
      const blob =
        response.data instanceof Blob
          ? response.data
          : new Blob([response.data], { type: contentType || 'application/octet-stream' });
      const effectiveType = (blob.type || contentType).toLowerCase();
      if (
        blob.size === 0 ||
        effectiveType.includes('text/html') ||
        effectiveType.includes('application/json')
      ) {
        throw new Error(tRef.current('messages.attachmentLoadError'));
      }
      const tempUrl = URL.createObjectURL(blob);
      triggerBlobDownload(tempUrl);
      setTimeout(() => URL.revokeObjectURL(tempUrl), 10000);
    } catch (err: unknown) {
      console.error('Erreur téléchargement pièce jointe:', err);
      const status = (err as { response?: { status?: number } })?.response?.status ?? null;
      setErrorStatus(status);
      if (status === 404) {
        setError(
          isFr
            ? 'Fichier introuvable sur le serveur (supprimé ou déplacé).'
            : 'الملف غير موجود على الخادم (ربما تم حذفه أو نقله).'
        );
      } else {
        setError(tRef.current('messages.attachmentLoadError'));
      }
    } finally {
      setIsDownloading(false);
    }
  };

  const handleOpenExternal = () => {
    if (blobUrl) {
      window.open(blobUrl, '_blank', 'noopener,noreferrer');
    }
  };

  const canOfferDownload = Boolean((blobUrl || fileUrl || localBlob) && errorStatus !== 404 && errorStatus !== 403);

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent dir={dir} className="w-[95vw] sm:max-w-4xl max-h-[92vh] flex flex-col p-4 sm:p-6 gap-3 bg-white border-slate-300">
        <DialogHeader className="flex flex-row items-center justify-between gap-4 border-b border-slate-300 pb-3 text-start">
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <div className="p-1.5 bg-primary/10 text-primary rounded-md shrink-0">
              <FileText className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <DialogTitle className="text-base font-semibold truncate text-slate-800" title={filename}>
                {filename || t('common.preview')}
              </DialogTitle>
              <p className="text-xs text-slate-700">
                {isPdf
                  ? (isFr ? 'Document PDF' : 'وثيقة PDF')
                  : isImage
                    ? (isFr ? 'Image' : 'صورة')
                    : (isFr ? 'Fichier' : 'ملف')}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0 pe-8">
            {blobUrl && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleOpenExternal}
                aria-label={t('common.view')}
                className="h-9 px-3 text-xs gap-1.5 border-slate-200 bg-white text-slate-700 hover:bg-slate-100"
                title={t('common.view')}
              >
                <ExternalLink className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">{t('common.view')}</span>
              </Button>
            )}
            {canOfferDownload && (
              <Button
                type="button"
                size="sm"
                disabled={isDownloading}
                onClick={handleDownload}
                aria-label={t('common.download')}
                className="h-9 px-3 text-xs gap-1.5 bg-primary hover:bg-primary-dark text-white"
                title={t('common.download')}
              >
                {isDownloading ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Download className="h-3.5 w-3.5" />
                )}
                <span className="hidden sm:inline">{t('common.download')}</span>
              </Button>
            )}
          </div>
        </DialogHeader>

        {/* Corps de la modale */}
        <div className="flex-1 w-full min-h-[50vh] max-h-[72vh] overflow-auto flex items-center justify-center bg-slate-100 rounded-lg border border-slate-200 p-2">
          {isLoading && (
            <div className="flex flex-col items-center justify-center gap-3 py-12 text-slate-700">
              <Loader2 className="h-8 w-8 animate-spin text-primary" />
              <p className="text-sm font-medium">
                {isFr ?"Chargement de l'aperçu..." : 'جاري تحميل المعاينة...'}
              </p>
            </div>
          )}

          {!isLoading && error && (
            <div className="flex flex-col items-center justify-center gap-3 py-12 text-center px-4">
              <AlertCircle className="h-10 w-10 text-amber-500" />
              <p className="text-sm font-medium text-slate-700">
                {t('messages.attachmentLoadError')}
              </p>
              <p className="text-xs text-slate-700 max-w-sm">{error}</p>
              {errorStatus !== 404 && errorStatus !== 403 && (
                <div className="flex flex-wrap items-center justify-center gap-2 mt-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setRetryTick((c) => c + 1)}
                    className="h-9 px-3 text-xs gap-1.5"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>{isFr ? 'Réessayer' : 'إعادة المحاولة'}</span>
                  </Button>
                  {canOfferDownload && (
                    <Button
                      type="button"
                      size="sm"
                      disabled={isDownloading}
                      onClick={handleDownload}
                      className="h-9 px-3 text-xs gap-1.5 bg-primary hover:bg-primary-dark text-white"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>{t('common.download')}</span>
                    </Button>
                  )}
                </div>
              )}
            </div>
          )}

          {!isLoading && !error && canPreviewInline && blobUrl && (
            <>
              {isPdf && (
                <iframe
                  src={blobUrl}
                  title={filename}
                  className="w-full h-full min-h-[65vh] border-0 rounded bg-white"
                />
              )}

              {isImage && (
                <div className="w-full h-full flex items-center justify-center p-2">
                  <img
                    src={blobUrl}
                    alt={filename}
                    className="max-w-full max-h-[68vh] object-contain rounded shadow-sm"
                  />
                </div>
              )}
            </>
          )}

          {!isLoading && !error && !canPreviewInline && (blobUrl || fileUrl || localBlob) && (
            <div className="flex flex-col items-center justify-center gap-3 py-12 text-center px-4">
              <FileText className="h-12 w-12 text-slate-700" />
              <p className="text-sm font-medium text-slate-700">
                {isFr
                  ? 'Aperçu non disponible pour ce type de fichier'
                  : 'المعاينة غير متوفرة لهذا النوع من الملفات'}
              </p>
              <p className="text-xs text-slate-700">
                {isFr
                  ?"Vous pouvez télécharger le fichier pour l'ouvrir avec l'application appropriée."
                  : 'يمكنك تنزيل الملف لفتحه بالتطبيق المناسب.'}
              </p>
              <Button
                type="button"
                size="sm"
                disabled={isDownloading}
                onClick={handleDownload}
                className="mt-2 h-10 px-4 text-xs gap-2 bg-primary hover:bg-primary-dark text-white"
              >
                {isDownloading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Download className="h-4 w-4" />
                )}
                <span>{t('common.download')} ({filename})</span>
              </Button>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default AttachmentPreviewModal;
