import React, { useState } from 'react';
import { Loader2, Trash2 } from 'lucide-react';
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
}

export const MessageBubble: React.FC<MessageBubbleProps> = ({ message, isOwn }) => {
  const { t, language } = useLanguage();
  const { dir } = useDirection();
  const queryClient = useQueryClient();
  const { currentUser } = useAuth();
  const [isDeleting, setIsDeleting] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);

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
        description: getErrorMessage(error, t('messages.deleteError'), language === 'fr' ? 'fr' : 'ar'),
      });
    } finally {
      setIsDeleting(false);
    }
  };

  const currentUserId = currentUser?._id || (currentUser as { id?: string })?.id;
  const isSender = typeof message.sender === 'object'
    ? (message.sender?._id?.toString() === currentUserId?.toString())
    : (message.sender?.toString() === currentUserId?.toString());

  const isOwnMessage = isOwn || isSender;

  const isRead = Array.isArray(message.recipients) && message.recipients.length > 0
    ? message.recipients.every((r: { read?: boolean }) => r.read)
    : false;

  const sender = typeof message.sender === 'object' ? message.sender : null;
  const senderPhoto = sender?.photo || sender?.avatar;

  return (
    <div className={`flex items-end gap-2 my-1 animate-fade-in ${isOwnMessage ? 'justify-start' : 'justify-end'}`}>
      {/* Avatar for incoming messages */}
      {!isOwnMessage && (
        <PersonnelAvatar
          photo={senderPhoto}
          nom={sender?.nom}
          prenom={sender?.prenom}
          username={sender?.username || t('messages.recipientFallback')}
          size="sm"
          className="w-8 h-8 shrink-0 ring-1 ring-slate-200 dark:ring-slate-700"
        />
      )}

      {/* Bubble */}
      <div
        className={`group relative max-w-[75%] sm:max-w-[70%] px-3.5 py-2 transition-all duration-200 ${
          isOwnMessage
            ? 'bg-[#2c5282] dark:bg-sky-700 text-white rounded-2xl rounded-es-sm shadow-xs'
            : 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-200/80 dark:border-slate-800 rounded-2xl rounded-ee-sm shadow-2xs'
        }`}
      >
        {/* Per-user soft-delete button (hover/focus, 44x44 touch target) */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setConfirmOpen(true);
          }}
          disabled={isDeleting}
          aria-label={t('messages.delete')}
          className="absolute -top-4 -end-4 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 w-11 h-11 min-w-[44px] min-h-[44px] rounded-full flex items-center justify-center transition-opacity z-10"
          title={t('messages.delete')}
        >
          <span className="w-7 h-7 rounded-full bg-red-600 hover:bg-red-700 text-white flex items-center justify-center shadow-md ring-2 ring-white dark:ring-slate-950">
            {isDeleting ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Trash2 className="w-3.5 h-3.5" />
            )}
          </span>
        </button>

        {/* Text content */}
        {message.content && (
          <p className="text-sm leading-relaxed break-words whitespace-pre-wrap select-text">
            {message.content}
          </p>
        )}

        {/* Attachments */}
        {message.attachments?.length > 0 && (
          <div className="mt-1.5">
            <AttachmentsList attachments={message.attachments} />
          </div>
        )}

        {/* Footer: time + read receipt */}
        <div
          className={`flex items-center justify-end gap-1 mt-1 select-none ${
            isOwnMessage ? 'text-white/75' : 'text-slate-700 dark:text-slate-300'
          }`}
        >
          <span className="text-[13px] tabular-nums"><bdi dir="ltr">{formatTime(message.createdAt)}</bdi></span>
          {isOwnMessage && (
            <span
              className="text-[13px] tracking-tighter tabular-nums"
              title={isRead ? t('messages.readStatus') : t('messages.sentStatus')}
            >
              {isRead ? '✓✓' : '✓'}
            </span>
          )}
        </div>
      </div>

      {/* Confirmation Dialog for Per-User Soft Delete */}
      <AlertDialog open={confirmOpen} onOpenChange={(open) => !isDeleting && setConfirmOpen(open)}>
        <AlertDialogContent dir={dir} className="text-start bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800">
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
              className="bg-red-600 hover:bg-red-700 text-white"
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
