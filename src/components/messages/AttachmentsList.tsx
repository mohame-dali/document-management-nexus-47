import React, { useEffect, useState } from 'react';
import { Download, FileText, FileSpreadsheet, File, ExternalLink, Loader2, Eye } from 'lucide-react';
import { Message } from '@/types';
import api from '@/services/apiService';
import { downloadAttachment } from '@/services/messageService';
import { toast } from 'sonner';
import { getErrorMessage } from '@/utils/errorMessages';
import { useLanguage } from '@/contexts/LanguageProvider';
import { AttachmentPreviewModal } from './AttachmentPreviewModal';

interface AuthenticatedAttachmentImageProps {
  diskName: string;
  alt: string;
  className: string;
  onClick: () => void;
}

const AuthenticatedAttachmentImage: React.FC<AuthenticatedAttachmentImageProps> = ({
  diskName,
  alt,
  className,
  onClick,
}) => {
  const [src, setSrc] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    let objectUrl: string | null = null;

    if (!diskName) {
      setFailed(true);
      return;
    }

    api
      .get(`/messages/attachments/${encodeURIComponent(diskName)}`, {
        responseType: 'blob',
      })
      .then((res) => {
        if (!active) return;
        const blob = res.data instanceof Blob ? res.data : new Blob([res.data]);
        objectUrl = URL.createObjectURL(blob);
        setSrc(objectUrl);
      })
      .catch(() => {
        if (active) setFailed(true);
      });

    return () => {
      active = false;
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [diskName]);

  if (failed) {
    return null;
  }

  if (!src) {
    return <div className="w-full h-24 animate-pulse bg-slate-200/80 dark:bg-slate-800/80 rounded-lg" />;
  }

  return (
    <img
      src={src}
      alt={alt}
      className={className}
      onClick={onClick}
      onError={() => setFailed(true)}
    />
  );
};

interface AttachmentsListProps {
  attachments: Message['attachments'];
  variant?: 'outgoing' | 'incoming';
}

const AttachmentsList: React.FC<AttachmentsListProps> = ({
  attachments,
  variant = 'incoming',
}) => {
  const { t, language } = useLanguage();
  const [downloadingIndex, setDownloadingIndex] = useState<number | null>(null);
  const [previewFile, setPreviewFile] = useState<{ url: string; name: string } | null>(null);

  if (!attachments || attachments.length === 0) {
    return null;
  }

  const getFileBadge = (filename?: string) => {
    const extension = filename?.split('.').pop()?.toLowerCase() || '';
    if (extension === 'pdf') {
      return (
        <div className="w-9 h-9 rounded-lg bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800/60 flex flex-col items-center justify-center shrink-0">
          <FileText className="h-4 w-4 text-rose-600 dark:text-rose-400" />
          <span className="text-[8px] font-bold uppercase tracking-wider text-rose-700 dark:text-rose-300 leading-none mt-0.5">
            PDF
          </span>
        </div>
      );
    }
    if (['doc', 'docx', 'txt', 'rtf'].includes(extension)) {
      return (
        <div className="w-9 h-9 rounded-lg bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800/60 flex items-center justify-center shrink-0">
          <FileText className="h-4 w-4 text-blue-600 dark:text-blue-400" />
        </div>
      );
    }
    if (['xls', 'xlsx', 'csv'].includes(extension)) {
      return (
        <div className="w-9 h-9 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800/60 flex items-center justify-center shrink-0">
          <FileSpreadsheet className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
        </div>
      );
    }
    return (
      <div className="w-9 h-9 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center shrink-0">
        <File className="h-4 w-4 text-slate-600 dark:text-slate-300" />
      </div>
    );
  };

  const formatFileSize = (bytes?: number): string => {
    if (!bytes) return '';
    if (bytes < 1024) return `${bytes} ${t('common.bytes')}`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} ${t('common.kb')}`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} ${t('common.mb')}`;
  };

  type AttachmentItem = NonNullable<Message['attachments']>[number];

  const handleDownload = async (attachment: AttachmentItem, index: number, openInNewTab = false) => {
    try {
      setDownloadingIndex(index);
      await downloadAttachment(attachment, openInNewTab);
    } catch (error) {
      console.error('Erreur téléchargement pièce jointe:', error);
      toast.error(
        getErrorMessage(error, t('messages.attachmentLoadError'), language === 'fr' ? 'fr' : 'ar')
      );
    } finally {
      setDownloadingIndex(null);
    }
  };

  const isAttachmentImage = (att: AttachmentItem) => {
    const name = att.originalName || att.filename || '';
    const ext = name.split('.').pop()?.toLowerCase() || '';
    return att.mimetype?.startsWith('image/') || ['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp', 'svg'].includes(ext);
  };

  const imageAttachments = attachments.filter(isAttachmentImage);
  const otherAttachments = attachments.filter((att) => !isAttachmentImage(att));

  const getDiskName = (att: AttachmentItem) => {
    return att.path?.split(/[/\\]/).pop() || att.filename || '';
  };

  const cardSurfaceClass =
    variant === 'outgoing'
      ? 'bg-white/95 dark:bg-slate-900/95 border border-white/25 dark:border-slate-700 text-slate-900 dark:text-slate-100'
      : 'bg-slate-50/90 dark:bg-slate-950/70 border border-slate-200/80 dark:border-slate-800 text-slate-900 dark:text-slate-100';

  return (
    <div className="space-y-2 mt-1">
      {/* 1. Multiple Images Grid */}
      {imageAttachments.length > 1 && (
        <div className="grid grid-cols-2 gap-1.5 rounded-xl overflow-hidden max-w-[260px]">
          {imageAttachments.map((img, idx) => {
            const diskName = getDiskName(img);
            const displayName = img.originalName || img.filename || t('messages.imageAttachment');
            return (
              <div key={idx} className="relative group overflow-hidden rounded-lg bg-slate-200 dark:bg-slate-800">
                <AuthenticatedAttachmentImage
                  diskName={diskName}
                  alt={displayName}
                  className="w-full h-24 object-cover cursor-pointer hover:opacity-90 transition-opacity"
                  onClick={() => setPreviewFile({ url: img.path || diskName, name: displayName })}
                />
              </div>
            );
          })}
        </div>
      )}

      {/* 2. Single Image Thumbnail */}
      {imageAttachments.length === 1 && (
        <div className="rounded-xl overflow-hidden max-w-[240px] max-h-[220px] bg-slate-200 dark:bg-slate-800 border border-black/10 dark:border-white/10">
          {(() => {
            const img = imageAttachments[0];
            const diskName = getDiskName(img);
            const displayName = img.originalName || img.filename || t('messages.imageAttachment');
            return (
              <AuthenticatedAttachmentImage
                diskName={diskName}
                alt={displayName}
                className="w-full h-auto max-h-[220px] object-cover cursor-pointer hover:opacity-95 transition-opacity"
                onClick={() => setPreviewFile({ url: img.path || diskName, name: displayName })}
              />
            );
          })()}
        </div>
      )}

      {/* 3. Document Cards (PDF in rose/red, Docs, Sheets) */}
      {otherAttachments.length > 0 && (
        <div className="space-y-1.5">
          {otherAttachments.map((att, idx) => {
            const globalIndex = attachments.indexOf(att);
            const isCurrentDownloading = downloadingIndex === globalIndex;
            const displayName = att.originalName || att.filename || t('messages.fileAttachment');

            return (
              <div
                key={idx}
                className={`flex items-center justify-between p-2 rounded-xl text-xs gap-2.5 shadow-2xs ${cardSurfaceClass}`}
              >
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                  {getFileBadge(displayName)}
                  <div className="min-w-0 flex-1 text-start">
                    <p className="font-semibold text-slate-900 dark:text-slate-100 truncate" title={displayName}>
                      {displayName}
                    </p>
                    {att.size ? (
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                        {formatFileSize(att.size)}
                      </p>
                    ) : null}
                  </div>
                </div>

                <div className="flex items-center gap-0.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      const diskName = getDiskName(att);
                      setPreviewFile({
                        url: att.path || diskName,
                        name: displayName,
                      });
                    }}
                    aria-label={t('common.preview')}
                    className="h-8 w-8 inline-flex items-center justify-center text-slate-600 dark:text-slate-300 hover:text-blue-600 dark:hover:text-blue-400 hover:bg-slate-200/60 dark:hover:bg-slate-800 rounded-lg transition-colors"
                    title={t('common.preview')}
                  >
                    <Eye className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDownload(att, globalIndex, true)}
                    disabled={isCurrentDownloading}
                    aria-label={t('common.view')}
                    className="h-8 w-8 inline-flex items-center justify-center text-slate-600 dark:text-slate-300 hover:text-blue-600 dark:hover:text-blue-400 hover:bg-slate-200/60 dark:hover:bg-slate-800 rounded-lg transition-colors"
                    title={t('common.view')}
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDownload(att, globalIndex, false)}
                    disabled={isCurrentDownloading}
                    aria-label={t('common.download')}
                    className="h-8 w-8 inline-flex items-center justify-center text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/50 rounded-lg transition-colors"
                    title={t('common.download')}
                  >
                    {isCurrentDownloading ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Download className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Attachment Preview Modal */}
      <AttachmentPreviewModal
        isOpen={!!previewFile}
        onClose={() => setPreviewFile(null)}
        filename={previewFile?.name}
        fileUrl={previewFile?.url}
      />
    </div>
  );
};

export default AttachmentsList;
