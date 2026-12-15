import React, { useState } from 'react';
import { Loader2, Trash2, AlertCircle } from 'lucide-react';
import { Message } from '@/types';
import { deleteMessage } from '@/services/messageService';
import { toast } from 'sonner';
import { getErrorMessage } from '@/utils/errorMessages';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/contexts/AuthContext';
import PersonnelAvatar from '@/components/hr/PersonnelAvatar';
import AttachmentsList from '@/components/messages/AttachmentsList';
import { useLanguage } from '@/contexts/LanguageProvider';
import { useDirection } from '@/i18n/useDirection';
import { formatTime as formatClockTime } from '@/utils/formatDate';
import {
  DepartmentOrgSettings,
  getMessageDepartmentTheme,
  getMessagingUserDisplayName,
} from '@/utils/messageDepartmentTheme';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';

export interface MessageBubbleProps {
  message: Message;
  isOwn: boolean;
  isGroupThread?: boolean;
  orgSettings?: DepartmentOrgSettings | null;
  highlightQuery?: string;
}

const renderHighlightedText = (text: string, query?: string) => {
  const trimmed = query?.trim();
  if (!trimmed) return text;

  const escaped = trimmed.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(`(${escaped})`, 'gi');
  const parts = text.split(regex);

  return parts.map((part, idx) =>
    idx % 2 === 1 ? (
      <mark
        key={idx}
        className="bg-amber-300/80 text-slate-900 rounded px-0.5 font-medium"
      >
        {part}
      </mark>
    ) : (
      <React.Fragment key={idx}>{part}</React.Fragment>
    )
  );
};

export const MessageBubble: React.FC<MessageBubbleProps> = ({
  message,
  isOwn,
  isGroupThread = false,
  orgSettings = null,
  highlightQuery = '',
}) => {
  const { t, language } = useLanguage();
  const { dir, isRTL } = useDirection();
  const queryClient = useQueryClient();
  const { currentUser } = useAuth();
  const [isDeleting, setIsDeleting] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const lang: 'ar' | 'fr' = language === 'fr' ? 'fr' : 'ar';

  const formatTime = (dateStr?: string | Date): string => {
    return formatClockTime(dateStr, false, '');
  };

  const handleConfirmDelete = async () => {
    setIsDeleting(true);
    try {
      await deleteMessage(message._id);
      toast.success(t('messages.messageDeleted'));
      setConfirmOpen(false);
      queryClient.invalidateQueries({ queryKey: ['messages'] });
      queryClient.invalidateQueries({ queryKey: ['conversation'] });
      queryClient.invalidateQueries({ queryKey: ['unread-messages-count'] });
      queryClient.invalidateQueries({ queryKey: ['trash'] });
    } catch (error) {
      toast.error(t('messages.deleteError'), {
        description: getErrorMessage(error, t('messages.deleteError'), lang),
      });
    } finally {
      setIsDeleting(false);
    }
  };

  const currentUserId = currentUser?._id || (currentUser as { id?: string })?.id;
  const isSender =
    typeof message.sender === 'object'
      ? message.sender?._id?.toString() === currentUserId?.toString()
      : message.sender?.toString() === currentUserId?.toString();

  const isOwnMessage = isOwn || isSender;

  const isRead =
    Array.isArray(message.recipients) && message.recipients.length > 0
      ? message.recipients.every((r: { read?: boolean }) => r.read)
      : false;

  const sender = typeof message.sender === 'object' ? message.sender : null;
  const senderPhoto = sender?.photo || sender?.avatar;
  const senderName = getMessagingUserDisplayName(sender, t('messages.recipientFallback'));
  const senderDeptTheme = getMessageDepartmentTheme(
    sender?.activeDepartment,
    sender?.role,
    orgSettings,
    lang
  );

  const trimmedSubject = (message.subject || '').trim();
  const trimmedContent = (message.content || '').trim();
  const isAutoSubject =
    !trimmedSubject ||
    trimmedSubject.startsWith('Re: ') ||
    trimmedSubject === t('messages.instantChat') ||
    trimmedSubject === 'مرفق' ||
    trimmedSubject === 'Pièce jointe' ||
    (trimmedContent &&
      (trimmedSubject === trimmedContent ||
        trimmedSubject === trimmedContent.slice(0, 60) + (trimmedContent.length > 60 ? '...' : '')));

  const showSubjectLine = !isAutoSubject || message.priority === 'urgent' || message.priority === 'high';

  return (
    <div
      className={`flex items-end gap-2 my-1.5 ${
        isOwnMessage ? 'justify-start' : 'justify-end'
      }`}
    >
      {/* Avatar for incoming messages */}
      {!isOwnMessage && (
        <PersonnelAvatar
          photo={senderPhoto}
          nom={sender?.nom}
          prenom={sender?.prenom}
          username={sender?.username || t('messages.recipientFallback')}
          size="sm"
          className={`w-8 h-8 shrink-0 ${senderDeptTheme.avatarRingClass}`}
        />
      )}

      {/* Bubble */}
      <div
        className={`group relative max-w-[82%] sm:max-w-[70%] px-3.5 py-2.5 transition-colors duration-150 ${
          isOwnMessage
            ? 'bg-blue-600 dark:bg-blue-600 text-white rounded-2xl rounded-es-sm shadow-2xs'
            : 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-800 rounded-2xl rounded-ee-sm shadow-2xs'
        }`}
      >
        {/* Per-user soft-delete button */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setConfirmOpen(true);
          }}
          disabled={isDeleting}
          aria-label={t('messages.delete')}
          className="absolute -top-3.5 -end-3.5 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 w-9 h-9 rounded-full flex items-center justify-center transition-opacity z-10"
          title={t('messages.delete')}
        >
          <span className="w-6 h-6 rounded-full bg-rose-600 hover:bg-rose-700 text-white flex items-center justify-center shadow-sm ring-2 ring-white dark:ring-slate-950">
            {isDeleting ? (
              <Loader2 className="w-3 h-3 animate-spin" />
            ) : (
              <Trash2 className="w-3 h-3" />
            )}
          </span>
        </button>

        {/* Sender badge in group threads for incoming messages */}
        {!isOwnMessage && isGroupThread && (
          <div className="flex items-center gap-1.5 flex-wrap mb-1.5 pb-1 border-b border-slate-100 dark:border-slate-800">
            <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
              {senderName}
            </span>
            {senderDeptTheme.label && (
              <span
                className={`inline-flex items-center px-1.5 py-0.2 rounded text-[11px] font-medium border ${senderDeptTheme.pillClass}`}
              >
                {senderDeptTheme.label}
              </span>
            )}
          </div>
        )}

        {/* Formal Subject & Priority Header (when present) */}
        {showSubjectLine && (
          <div
            className={`flex items-center gap-1.5 flex-wrap mb-1.5 pb-1 border-b text-xs ${
              isOwnMessage
                ? 'border-blue-500/60 text-blue-50'
                : 'border-slate-100 dark:border-slate-800 text-slate-700 dark:text-slate-300'
            }`}
          >
            {message.priority === 'urgent' && (
              <span className="inline-flex items-center gap-1 px-1.5 py-0.2 rounded text-[11px] font-semibold bg-amber-300 text-amber-950">
                <AlertCircle className="h-3 w-3" />
                {isRTL ? 'عاجل' : 'Urgent'}
              </span>
            )}
            {message.priority === 'high' && (
              <span className="inline-flex items-center px-1.5 py-0.2 rounded text-[11px] font-semibold bg-amber-100 text-amber-900">
                {isRTL ? 'أولوية مرتفعة' : 'Prioritaire'}
              </span>
            )}
            {!isAutoSubject && (
              <span className="font-semibold">
                {renderHighlightedText(trimmedSubject, highlightQuery)}
              </span>
            )}
          </div>
        )}

        {/* Text content */}
        {message.content && (
          <p className="text-sm leading-relaxed break-words whitespace-pre-wrap select-text">
            {renderHighlightedText(message.content, highlightQuery)}
          </p>
        )}

        {/* Attachments */}
        {message.attachments && message.attachments.length > 0 && (
          <div className="mt-2">
            <AttachmentsList
              attachments={message.attachments}
              variant={isOwnMessage ? 'outgoing' : 'incoming'}
            />
          </div>
        )}

        {/* Footer: timestamp + read receipt */}
        <div
          className={`flex items-center justify-end gap-1.5 mt-1.5 select-none ${
            isOwnMessage ? 'text-blue-100' : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          <span className="text-[11px] font-medium tabular-nums">
            <bdi dir="ltr">{formatTime(message.createdAt)}</bdi>
          </span>
          {isOwnMessage && (
            <span
              className={`text-xs font-semibold tracking-tighter tabular-nums ${
                isRead ? 'text-emerald-200' : 'text-blue-200/80'
              }`}
              title={isRead ? t('messages.readStatus') : t('messages.sentStatus')}
            >
              {isRead ? '✓✓' : '✓'}
            </span>
          )}
        </div>
      </div>

      {/* Confirmation Dialog for Per-User Soft Delete */}
      <AlertDialog open={confirmOpen} onOpenChange={(open) => !isDeleting && setConfirmOpen(open)}>
        <AlertDialogContent
          dir={dir}
          className="text-start bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800"
        >
          <AlertDialogHeader className="text-start">
            <AlertDialogTitle className="text-base font-bold text-slate-900 dark:text-slate-100">
              {t('messages.delete')}
            </AlertDialogTitle>
            <AlertDialogDescription className="text-sm text-slate-600 dark:text-slate-300">
              {t('messages.confirmDeleteSingle')}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="flex-row-reverse justify-start gap-2 sm:justify-start">
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault();
                void handleConfirmDelete();
              }}
              disabled={isDeleting}
              className="bg-rose-600 hover:bg-rose-700 text-white"
            >
              {isDeleting ? <Loader2 className="w-4 h-4 animate-spin me-1.5" /> : null}
              {t('messages.delete')}
            </AlertDialogAction>
            <AlertDialogCancel disabled={isDeleting}>
              {t('messages.cancel')}
            </AlertDialogCancel>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

export default MessageBubble;
