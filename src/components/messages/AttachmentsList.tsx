import React, { useEffect, useState } from 'react';
import { Download, FileText, File, ExternalLink, Loader2, Eye } from 'lucide-react';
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

  if (failed || !src) {
    return null;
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
}

const AttachmentsList: React.FC<AttachmentsListProps> = ({ attachments }) => {
  const { t, language } = useLanguage();
  const [downloadingIndex, setDownloadingIndex] = useState<number | null>(null);
  const [previewFile, setPreviewFile] = useState<{ url: string; name: string } | null>(null);

  if (!attachments || attachments.length === 0) {
    return null;
  }

  const getFileIcon = (filename?: string) => {
    const extension = filename?.split('.').pop()?.toLowerCase();
    if (['pdf', 'doc', 'docx', 'txt', 'rtf'].includes(extension || '')) {
      return <FileText className="h-4 w-4 text-[#2c5282] dark:text-sky-400" />;
    }
    return <File className="h-4 w-4 text-slate-700 dark:text-slate-300" />;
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
  const otherAttachments = attachments.filter(att => !isAttachmentImage(att));

  const getDiskName = (att: AttachmentItem) => {
    return (att.path?.split(/[/\\]/).pop()) || att.filename || '';
  };

  return (
    <div className="space-y-2 mt-1">
      {/* 1. Images multiples (grid 2 colonnes style Messenger) */}
      {imageAttachments.length > 1 && (
        <div className="grid grid-cols-2 gap-1 rounded-xl overflow-hidden max-w-[240px]">
          {imageAttachments.map((img, idx) => {
            const diskName = getDiskName(img);
            const displayName = img.originalName || img.filename || t('messages.imageAttachment');
            return (
              <div key={idx} className="relative group overflow-hidden bg-slate-200 dark:bg-slate-800">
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

      {/* 2. Image seule (arrondie, max-w-[220px]) */}
      {imageAttachments.length === 1 && (
        <div className="rounded-xl overflow-hidden max-w-[220px] max-h-[220px] bg-slate-200 dark:bg-slate-800 shadow-xs">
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

      {/* 3. Documents (PDF, Word, etc.) */}
      {otherAttachments.length > 0 && (
        <div className="space-y-1.5 pt-1">
          {otherAttachments.map((att, idx) => {
            const globalIndex = attachments.indexOf(att);
            const isCurrentDownloading = downloadingIndex === globalIndex;
            const displayName = att.originalName || att.filename || t('messages.fileAttachment');

            return (
              <div
                key={idx}
                className="flex items-center justify-between p-2 bg-white/95 dark:bg-slate-900/90 border border-slate-200/80 dark:border-slate-800 rounded-lg text-xs shadow-2xs gap-2"
              >
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  <div className="p-1.5 bg-slate-100 dark:bg-slate-800 rounded-md shrink-0">
                    {getFileIcon(displayName)}
                  </div>
                  <div className="min-w-0 flex-1 text-start">
                    <p className="font-medium text-slate-800 dark:text-slate-100 truncate" title={displayName}>
                      {displayName}
                    </p>
                    {att.size ? (
                      <p className="text-[13px] text-slate-700 dark:text-slate-300 tabular-nums">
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
                        name: displayName
                      });
                    }}
                    aria-label={t('common.preview')}
                    className="h-9 w-9 inline-flex items-center justify-center text-slate-700 dark:text-slate-300 hover:text-[#2c5282] dark:hover:text-sky-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md transition-colors"
                    title={t('common.preview')}
                  >
                    <Eye className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDownload(att, globalIndex, true)}
                    disabled={isCurrentDownloading}
                    aria-label={t('common.view')}
                    className="h-9 w-9 inline-flex items-center justify-center text-slate-700 dark:text-slate-300 hover:text-[#2c5282] dark:hover:text-sky-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md transition-colors"
                    title={t('common.view')}
                  >
                    <ExternalLink className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDownload(att, globalIndex, false)}
                    disabled={isCurrentDownloading}
                    aria-label={t('common.download')}
                    className="h-9 w-9 inline-flex items-center justify-center text-[#2c5282] dark:text-sky-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md transition-colors"
                    title={t('common.download')}
                  >
                    {isCurrentDownloading ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Download className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modale d'aperçu de pièce jointe (PDF, Image, etc.) */}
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
