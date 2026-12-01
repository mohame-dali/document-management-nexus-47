import React, { useState, useRef, useEffect } from 'react';
import { Paperclip, Send, X, FileText, File as FileIcon, Eye, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { useLanguage } from '@/contexts/LanguageProvider';
import { AttachmentPreviewModal } from './AttachmentPreviewModal';

export interface MessageInputProps {
  onSend: (content: string, files: File[]) => void;
  disabled?: boolean;
  placeholder?: string;
  inputRef?: React.RefObject<HTMLTextAreaElement | null>;
}

const ALLOWED_TYPES = [
  'image/jpeg',
  'image/png',
  'image/gif',
  'image/webp',
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'text/plain',
];

const ALLOWED_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.gif', '.webp', '.pdf', '.doc', '.docx', '.xls', '.xlsx', '.txt'];

const MAX_SIZE_MB = 10;
const MAX_FILES = 3;

interface SelectedFileChipProps {
  file: File;
  onPreview: (file: File) => void;
  onRemove: () => void;
  kbLabel: string;
  previewTitle: string;
  removeTitle: string;
}

const SelectedFileChip: React.FC<SelectedFileChipProps> = ({
  file,
  onPreview,
  onRemove,
  kbLabel,
  previewTitle,
  removeTitle,
}) => {
  const isImg = file.type.startsWith('image/');
  const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
  const [thumbUrl, setThumbUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!isImg) {
      setThumbUrl(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setThumbUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [file, isImg]);

  return (
    <div className="flex items-center gap-2 px-2.5 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg text-xs text-slate-800 dark:text-slate-100 shadow-2xs">
      {isImg && thumbUrl ? (
        <img
          src={thumbUrl}
          alt={file.name}
          className="w-7 h-7 rounded object-cover shrink-0 border border-slate-200 dark:border-slate-700"
        />
      ) : isPdf ? (
        <span className="w-7 h-7 rounded bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800/60 flex items-center justify-center shrink-0">
          <FileText className="h-3.5 w-3.5 text-rose-600 dark:text-rose-400" />
        </span>
      ) : (
        <span className="w-7 h-7 rounded bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800/60 flex items-center justify-center shrink-0">
          <FileIcon className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
        </span>
      )}

      <div className="min-w-0 max-w-[150px]">
        <p className="truncate font-medium leading-tight" dir="ltr">
          {file.name}
        </p>
        <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums leading-tight">
          {(file.size / 1024).toFixed(0)} {kbLabel}
        </p>
      </div>

      <div className="flex items-center gap-0.5 shrink-0">
        <button
          type="button"
          onClick={() => onPreview(file)}
          className="w-6 h-6 inline-flex items-center justify-center text-slate-500 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded transition-colors"
          title={previewTitle}
          aria-label={previewTitle}
        >
          <Eye className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={onRemove}
          className="w-6 h-6 inline-flex items-center justify-center text-slate-500 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded transition-colors"
          title={removeTitle}
          aria-label={removeTitle}
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
};

export const MessageInput: React.FC<MessageInputProps> = ({
  onSend,
  disabled = false,
  placeholder,
  inputRef,
}) => {
  const { t } = useLanguage();
  const [content, setContent] = useState('');
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [previewFile, setPreviewFile] = useState<File | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const internalInputRef = useRef<HTMLTextAreaElement>(null);
  const messageInputRef = inputRef ?? internalInputRef;
  const shouldRestoreFocusRef = useRef(false);
  const wasDisabledRef = useRef(disabled);

  const effectivePlaceholder = placeholder || t('messages.composerPlaceholder');

  const focusMessageInput = React.useCallback(() => {
    const el = messageInputRef.current;
    if (el && !el.disabled) {
      el.focus();
    }
  }, [messageInputRef]);

  useEffect(() => {
    const el = messageInputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 128)}px`;
  }, [content, messageInputRef]);

  useEffect(() => {
    if (wasDisabledRef.current && !disabled && shouldRestoreFocusRef.current) {
      shouldRestoreFocusRef.current = false;
      focusMessageInput();
      requestAnimationFrame(() => {
        focusMessageInput();
      });
    }
    wasDisabledRef.current = disabled;
  }, [disabled, focusMessageInput]);

  const handleSend = () => {
    const trimmed = content.trim();
    if ((!trimmed && selectedFiles.length === 0) || disabled) return;

    shouldRestoreFocusRef.current = true;
    onSend(trimmed, selectedFiles);
    setContent('');
    setSelectedFiles([]);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
    if (messageInputRef.current) {
      messageInputRef.current.style.height = 'auto';
    }
    focusMessageInput();
    requestAnimationFrame(() => {
      if (messageInputRef.current && !messageInputRef.current.disabled) {
        shouldRestoreFocusRef.current = false;
        messageInputRef.current.focus();
      }
    });
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (!files.length) return;

    if (selectedFiles.length + files.length > MAX_FILES) {
      toast.error(t('messages.maxFilesError', { max: MAX_FILES }));
      return;
    }

    const validFiles: File[] = [];

    for (const file of files) {
      if (file.size > MAX_SIZE_MB * 1024 * 1024) {
        toast.error(t('messages.fileTooLargeError', { name: file.name, maxSize: MAX_SIZE_MB }));
        continue;
      }

      const ext = '.' + file.name.split('.').pop()?.toLowerCase();
      const isValidExt = ALLOWED_EXTENSIONS.includes(ext);
      const isValidMime = ALLOWED_TYPES.includes(file.type) || file.type.startsWith('image/');

      if (!isValidExt && !isValidMime) {
        toast.error(t('messages.unsupportedFileFormat', { name: file.name }));
        continue;
      }

      validFiles.push(file);
    }

    if (validFiles.length > 0) {
      setSelectedFiles((prev) => [...prev, ...validFiles].slice(0, MAX_FILES));
    }
  };

  const handleRemoveFile = (index: number) => {
    setSelectedFiles((prev) => prev.filter((_, i) => i !== index));
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const hasContentToSend = content.trim().length > 0 || selectedFiles.length > 0;

  return (
    <div className="border-t border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 sm:px-4 py-2.5 shrink-0">
      {/* Hidden file input */}
      <input
        type="file"
        ref={fileInputRef}
        onChange={handleFileChange}
        multiple
        accept="image/*,.pdf,.doc,.docx,.xls,.xlsx,.txt"
        className="hidden"
      />

      {/* Selected-file preview chips before sending */}
      {selectedFiles.length > 0 && (
        <div className="flex flex-wrap gap-2 mb-2 p-2 bg-slate-50 dark:bg-slate-950/70 border border-slate-200/80 dark:border-slate-800 rounded-xl">
          {selectedFiles.map((file, idx) => (
            <SelectedFileChip
              key={`${file.name}-${file.size}-${idx}`}
              file={file}
              onPreview={setPreviewFile}
              onRemove={() => handleRemoveFile(idx)}
              kbLabel={t('common.kb')}
              previewTitle={t('common.preview')}
              removeTitle={t('common.remove')}
            />
          ))}
        </div>
      )}

      {/* Local file preview modal */}
      <AttachmentPreviewModal
        isOpen={!!previewFile}
        onClose={() => setPreviewFile(null)}
        filename={previewFile?.name}
        localBlob={previewFile}
      />

      {/* Sticky Composer Bar */}
      <div className="flex items-end gap-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl px-2.5 py-2 focus-within:border-blue-500 dark:focus-within:border-blue-500 focus-within:ring-2 focus-within:ring-blue-500/15 transition-all">
        {/* Attachment picker button */}
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          disabled={disabled || selectedFiles.length >= MAX_FILES}
          aria-label={t('messages.attachFileCount', { current: selectedFiles.length, max: MAX_FILES })}
          className="h-9 w-9 inline-flex items-center justify-center text-slate-600 dark:text-slate-300 hover:text-blue-600 dark:hover:text-blue-400 hover:bg-slate-200/60 dark:hover:bg-slate-800 rounded-lg transition-colors disabled:opacity-40 disabled:cursor-not-allowed shrink-0"
          title={t('messages.attachFileCount', { current: selectedFiles.length, max: MAX_FILES })}
        >
          <Paperclip className="w-4 h-4" />
        </button>

        {/* Multi-line textarea (Enter to send, Shift+Enter for newline) */}
        <textarea
          ref={messageInputRef}
          rows={1}
          value={content}
          onChange={(e) => setContent(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={effectivePlaceholder}
          disabled={disabled}
          className="flex-1 bg-transparent border-none outline-none resize-none text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 py-1.5 max-h-32 leading-relaxed"
        />

        {/* Vibrant Send Button */}
        <button
          type="button"
          onClick={handleSend}
          disabled={!hasContentToSend || disabled}
          aria-label={t('messages.send')}
          title={t('messages.send')}
          className="h-9 px-3.5 inline-flex items-center justify-center gap-1.5 rounded-lg text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white disabled:bg-slate-200 dark:disabled:bg-slate-800 disabled:text-slate-400 dark:disabled:text-slate-500 disabled:cursor-not-allowed transition-colors shrink-0 whitespace-nowrap"
        >
          {disabled ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <Send className="w-4 h-4" />
          )}
          <span className="hidden sm:inline">{t('messages.send')}</span>
        </button>
      </div>

      {/* Compact Attachment Hint */}
      <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 mt-1 px-1 select-none tabular-nums">
        <span>{t('messages.attachmentsHint')}</span>
        {selectedFiles.length > 0 && (
          <span>
            {selectedFiles.length}/{MAX_FILES}
          </span>
        )}
      </div>
    </div>
  );
};

export default MessageInput;
