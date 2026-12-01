import React, { useRef, useEffect, useState, useMemo } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  MessageSquare,
  Paperclip,
  Search,
  Trash2,
  X,
  Users,
  FileText,
  Image as ImageIcon,
  File as FileIcon,
  Download,
  Eye,
  Plus,
  Loader2,
} from 'lucide-react';
import MessageBubble from '@/components/messages/MessageBubble';
import MessageInput from '@/components/messages/MessageInput';
import PersonnelAvatar from '@/components/hr/PersonnelAvatar';
import { AttachmentPreviewModal } from '@/components/messages/AttachmentPreviewModal';
import { Button } from '@/components/ui/button';
import { getDateGroup } from '@/utils/relativeTime';
import { formatDayMonthLabel, formatShortDayMonth } from '@/utils/formatDate';
import { useOnlineUsers } from '@/hooks/useOnlineUsers';
import { useLanguage } from '@/contexts/LanguageProvider';
import { useDirection } from '@/i18n/useDirection';
import { Message } from '@/types';
import { deleteMessage, downloadAttachment } from '@/services/messageService';
import { toast } from 'sonner';
import { getErrorMessage } from '@/utils/errorMessages';
import { useQueryClient } from '@tanstack/react-query';
import {
  DepartmentInput,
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

export interface ConversationParticipant {
  _id: string;
  username?: string;
  nom?: string;
  prenom?: string;
  role?: string;
  photo?: string | null;
  department?: DepartmentInput | string | null;
}

export interface ConversationData {
  interlocutorId: string;
  interlocutorName: string;
  interlocutorRole?: string;
  interlocutorPhoto?: string | null;
  interlocutorDepartment?: string;
  interlocutorDeptObj?: DepartmentInput | string | null;
  interlocutorUsername?: string;
  isGroup?: boolean;
  participantIds?: string[];
  participants?: ConversationParticipant[];
  lastMessage?: string;
  lastMessageHasAttachment?: boolean;
  lastMessageTime?: Date | string;
  unreadCount?: number;
  messages: Message[];
}

export interface ConversationThreadProps {
  conversation: ConversationData | null;
  currentUserId: string;
  orgSettings?: DepartmentOrgSettings | null;
  onSendMessage: (content: string, attachments: File[]) => void;
  onBack?: () => void;
  onNewMessage?: () => void;
  onConversationDeleted?: (conversationId: string) => void;
  isSending?: boolean;
  messageInputRef?: React.RefObject<HTMLTextAreaElement | null>;
}

interface ThreadAttachmentItem {
  messageId: string;
  createdAt: string;
  senderName: string;
  attachment: NonNullable<Message['attachments']>[number];
}

export const ConversationThread: React.FC<ConversationThreadProps> = ({
  conversation,
  currentUserId,
  orgSettings = null,
  onSendMessage,
  onBack,
  onNewMessage,
  onConversationDeleted,
  isSending = false,
  messageInputRef,
}) => {
  const { t, language } = useLanguage();
  const { dir, isRTL } = useDirection();
  const lang: 'ar' | 'fr' = language === 'fr' ? 'fr' : 'ar';
  const queryClient = useQueryClient();
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const internalMessageInputRef = useRef<HTMLTextAreaElement>(null);
  const activeMessageInputRef = messageInputRef ?? internalMessageInputRef;
  const { isUserOnline } = useOnlineUsers();

  const [showSearchBar, setShowSearchBar] = useState(false);
  const [threadSearch, setThreadSearch] = useState('');
  const [showSharedAttachments, setShowSharedAttachments] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [isDeletingThread, setIsDeletingThread] = useState(false);
  const [previewAttachment, setPreviewAttachment] = useState<{ url: string; name: string } | null>(null);
  const [downloadingKey, setDownloadingKey] = useState<string | null>(null);

  // Reset panels when switching threads
  useEffect(() => {
    setShowSearchBar(false);
    setThreadSearch('');
    setShowSharedAttachments(false);
  }, [conversation?.interlocutorId]);

  useEffect(() => {
    if (showSearchBar) {
      setTimeout(() => searchInputRef.current?.focus(), 40);
    }
  }, [showSearchBar]);

  // Auto-scroll to bottom on conversation load or new message
  useEffect(() => {
    if (messagesEndRef.current && !threadSearch.trim()) {
      messagesEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [conversation?.interlocutorId, conversation?.messages?.length, threadSearch]);

  const sortedMessages = useMemo(() => {
    if (!conversation?.messages) return [];
    return [...conversation.messages].sort(
      (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
    );
  }, [conversation?.messages]);

  const sharedAttachments = useMemo<ThreadAttachmentItem[]>(() => {
    const items: ThreadAttachmentItem[] = [];
    for (let i = sortedMessages.length - 1; i >= 0; i--) {
      const msg = sortedMessages[i];
      if (!Array.isArray(msg.attachments) || msg.attachments.length === 0) continue;
      const senderObj = typeof msg.sender === 'object' ? msg.sender : null;
      const senderName = getMessagingUserDisplayName(senderObj, t('messages.unknownUser'));
      for (const att of msg.attachments) {
        items.push({
          messageId: msg._id,
          createdAt: msg.createdAt,
          senderName,
          attachment: att,
        });
      }
    }
    return items;
  }, [sortedMessages, t]);

  const visibleMessages = useMemo(() => {
    const q = threadSearch.trim().toLowerCase();
    if (!q) return sortedMessages;
    return sortedMessages.filter((msg) => {
      const inContent = (msg.content || '').toLowerCase().includes(q);
      const inSubject = (msg.subject || '').toLowerCase().includes(q);
      const inAttachments = Array.isArray(msg.attachments)
        ? msg.attachments.some((att) =>
            (att.originalName || att.filename || '').toLowerCase().includes(q)
          )
        : false;
      return inContent || inSubject || inAttachments;
    });
  }, [sortedMessages, threadSearch]);

  if (!conversation) {
    return (
      <div className="h-full flex flex-col items-center justify-center p-6 text-center bg-slate-50/70 dark:bg-slate-950/60">
        <div className="max-w-sm w-full flex flex-col items-center">
          <div className="w-12 h-12 rounded-2xl bg-blue-50 dark:bg-blue-950/50 border border-blue-200/80 dark:border-blue-800/60 text-blue-600 dark:text-blue-400 flex items-center justify-center mb-3.5">
            <MessageSquare className="h-6 w-6" />
          </div>
          <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 mb-1">
            {t('messages.noConversationsYet')}
          </h3>
          <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed mb-4">
            {t('messages.selectInterlocutorDesc')}
          </p>
          {onNewMessage && (
            <Button
              type="button"
              onClick={onNewMessage}
              className="h-9 px-4 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>{t('messages.newConversationBtn')}</span>
            </Button>
          )}
        </div>
      </div>
    );
  }

  const checkIsOwn = (msg: Message): boolean => {
    if ((msg as Message & { isSender?: boolean }).isSender !== undefined) {
      return Boolean((msg as Message & { isSender?: boolean }).isSender);
    }
    const senderId =
      typeof msg.sender === 'object' && msg.sender !== null
        ? (msg.sender as { _id?: string })._id
        : msg.sender;
    return String(senderId) === String(currentUserId);
  };

  const isGroup = Boolean(conversation.isGroup);
  const isOnline = !isGroup && isUserOnline(conversation.interlocutorId);
  const deptTheme = getMessageDepartmentTheme(
    conversation.interlocutorDeptObj || conversation.interlocutorDepartment,
    conversation.interlocutorRole,
    orgSettings,
    lang
  );

  const roleDisplay = conversation.interlocutorRole
    ? t(`roles.${conversation.interlocutorRole}`) || conversation.interlocutorRole
    : '';

  const formatFileSize = (bytes?: number): string => {
    if (!bytes) return '';
    if (bytes < 1024) return `${bytes} ${t('common.bytes')}`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} ${t('common.kb')}`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} ${t('common.mb')}`;
  };

  const handleDeleteConversation = async () => {
    if (!conversation.messages.length) {
      setConfirmDeleteOpen(false);
      onConversationDeleted?.(conversation.interlocutorId);
      return;
    }

    setIsDeletingThread(true);
    try {
      await Promise.all(conversation.messages.map((m) => deleteMessage(m._id)));
      toast.success(t('messages.conversationDeleted'));
      setConfirmDeleteOpen(false);
      queryClient.invalidateQueries({ queryKey: ['messages'] });
      queryClient.invalidateQueries({ queryKey: ['unread-messages-count'] });
      queryClient.invalidateQueries({ queryKey: ['trash'] });
      onConversationDeleted?.(conversation.interlocutorId);
    } catch (error) {
      toast.error(t('messages.deleteError'), {
        description: getErrorMessage(error, t('messages.deleteError'), lang),
      });
    } finally {
      setIsDeletingThread(false);
    }
  };

  const handleAttachmentDownload = async (
    att: NonNullable<Message['attachments']>[number],
    key: string
  ) => {
    try {
      setDownloadingKey(key);
      await downloadAttachment(att, false);
    } catch (error) {
      toast.error(getErrorMessage(error, t('messages.attachmentLoadError'), lang));
    } finally {
      setDownloadingKey(null);
    }
  };

  const participantSubtitle = isGroup
    ? conversation.participants && conversation.participants.length > 0
      ? conversation.participants
          .map((p) => getMessagingUserDisplayName(p, p.username || ''))
          .filter(Boolean)
          .join('، ')
      : ''
    : '';

  return (
    <div className="h-full flex flex-col bg-slate-50/70 dark:bg-slate-950/60 overflow-hidden">
      {/* Crisp Thread Header */}
      <div className="flex items-center justify-between gap-3 px-4 py-2.5 border-b border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          {/* Mobile Back Button */}
          {onBack && (
            <Button
              variant="ghost"
              size="icon"
              onClick={onBack}
              aria-label={t('messages.backToList')}
              className="md:hidden h-9 w-9 text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg p-0 shrink-0"
              title={t('messages.backToList')}
            >
              {isRTL ? <ArrowRight className="h-4 w-4" /> : <ArrowLeft className="h-4 w-4" />}
            </Button>
          )}

          {/* Avatar */}
          <div className="relative shrink-0">
            {isGroup ? (
              <div
                className={`w-10 h-10 rounded-full border flex items-center justify-center ${deptTheme.groupAvatarClass}`}
              >
                <Users className="w-4 h-4" />
              </div>
            ) : (
              <PersonnelAvatar
                photo={conversation.interlocutorPhoto}
                username={conversation.interlocutorUsername || conversation.interlocutorName}
                size="md"
                className={`w-10 h-10 ${deptTheme.avatarRingClass}`}
              />
            )}
            {!isGroup && (
              <span
                className={`absolute bottom-0 end-0 w-2.5 h-2.5 rounded-full ring-2 ring-white dark:ring-slate-900 ${
                  isOnline ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-slate-600'
                }`}
                title={isOnline ? t('messages.onlineNow') : t('messages.offline')}
              />
            )}
          </div>

          {/* Recipient / Group Name & Dept/Role Badge */}
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 leading-tight truncate">
                {conversation.interlocutorName}
              </h2>
              {deptTheme.label && (
                <span
                  className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold border whitespace-nowrap ${deptTheme.pillClass}`}
                >
                  {deptTheme.label}
                </span>
              )}
              {!deptTheme.label && roleDisplay && (
                <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-medium bg-slate-100 text-slate-700 border border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700 whitespace-nowrap">
                  {roleDisplay}
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5 mt-0.5 text-xs text-slate-500 dark:text-slate-400 truncate">
              {isGroup ? (
                <span className="truncate tabular-nums">
                  {t('messages.groupMembersCount', {
                    count: (conversation.participantIds?.length || 0) + 1,
                  })}
                  {participantSubtitle ? ` · ${participantSubtitle}` : ''}
                </span>
              ) : (
                <>
                  <span
                    className={
                      isOnline
                        ? 'text-emerald-600 dark:text-emerald-400 font-medium'
                        : 'text-slate-500 dark:text-slate-400'
                    }
                  >
                    {isOnline ? t('messages.onlineNow') : t('messages.offline')}
                  </span>
                  {roleDisplay && deptTheme.label && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="truncate">{roleDisplay}</span>
                    </>
                  )}
                </>
              )}
            </div>
          </div>
        </div>

        {/* Thread Header Actions: Shared Attachments, Search in Thread, Delete/Move to Trash */}
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => {
              setShowSharedAttachments((prev) => !prev);
              setShowSearchBar(false);
            }}
            aria-pressed={showSharedAttachments}
            aria-label={t('messages.sharedAttachments')}
            title={t('messages.sharedAttachments')}
            className={`relative h-9 px-2.5 inline-flex items-center justify-center gap-1.5 rounded-lg text-xs font-medium transition-colors ${
              showSharedAttachments
                ? 'bg-indigo-50 text-indigo-700 border border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800'
                : 'text-slate-600 dark:text-slate-300 hover:bg-indigo-50/70 hover:text-indigo-700 dark:hover:bg-indigo-950/40 dark:hover:text-indigo-300'
            }`}
          >
            <Paperclip className="w-4 h-4" />
            {sharedAttachments.length > 0 && (
              <span className="text-[11px] font-semibold tabular-nums">
                {sharedAttachments.length}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              setShowSearchBar((prev) => !prev);
              setShowSharedAttachments(false);
              if (showSearchBar) setThreadSearch('');
            }}
            aria-pressed={showSearchBar}
            aria-label={t('messages.searchInThread')}
            title={t('messages.searchInThread')}
            className={`h-9 w-9 inline-flex items-center justify-center rounded-lg transition-colors ${
              showSearchBar
                ? 'bg-blue-50 text-blue-700 border border-blue-200 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800'
                : 'text-slate-600 dark:text-slate-300 hover:bg-blue-50/70 hover:text-blue-700 dark:hover:bg-blue-950/40 dark:hover:text-blue-300'
            }`}
          >
            <Search className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => setConfirmDeleteOpen(true)}
            disabled={isDeletingThread}
            aria-label={t('messages.deleteConversation')}
            title={t('messages.deleteConversation')}
            className="h-9 w-9 inline-flex items-center justify-center rounded-lg text-slate-600 dark:text-slate-300 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40 dark:hover:text-rose-400 transition-colors disabled:opacity-40"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Collapsible Inline Search in Thread Bar */}
      {showSearchBar && (
        <div className="px-4 py-2 border-b border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center gap-2 shrink-0">
          <Search className="w-4 h-4 text-slate-400 shrink-0" />
          <input
            ref={searchInputRef}
            type="text"
            value={threadSearch}
            onChange={(e) => setThreadSearch(e.target.value)}
            placeholder={t('messages.searchInThreadPlaceholder')}
            className="flex-1 bg-transparent border-none outline-none text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400"
          />
          {threadSearch.trim() && (
            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
              {t('messages.searchMatchesCount', { count: visibleMessages.length })}
            </span>
          )}
          <button
            type="button"
            onClick={() => {
              setThreadSearch('');
              setShowSearchBar(false);
            }}
            aria-label={t('common.close')}
            className="h-7 w-7 inline-flex items-center justify-center rounded-md text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Collapsible Shared Attachments Drawer */}
      {showSharedAttachments && (
        <div className="border-b border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3 max-h-60 overflow-y-auto shrink-0">
          <div className="flex items-center justify-between mb-2">
            <h3 className="text-xs font-bold text-slate-800 dark:text-slate-100 flex items-center gap-1.5 tabular-nums">
              <Paperclip className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
              <span>{t('messages.sharedAttachments')}</span>
              <span className="text-slate-500 dark:text-slate-400 font-medium">
                ({sharedAttachments.length})
              </span>
            </h3>
            <button
              type="button"
              onClick={() => setShowSharedAttachments(false)}
              aria-label={t('common.close')}
              className="h-7 w-7 inline-flex items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          {sharedAttachments.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 py-3 text-center">
              {t('messages.noSharedAttachments')}
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {sharedAttachments.map((item, idx) => {
                const att = item.attachment;
                const displayName = att.originalName || att.filename || t('messages.fileAttachment');
                const ext = displayName.split('.').pop()?.toLowerCase() || '';
                const isPdf = ext === 'pdf';
                const isImg =
                  att.mimetype?.startsWith('image/') ||
                  ['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp'].includes(ext);
                const diskName = att.path?.split(/[/\\]/).pop() || att.filename || '';
                const itemKey = `${item.messageId}-${idx}`;

                return (
                  <div
                    key={itemKey}
                    className="flex items-center justify-between gap-2 p-2 rounded-lg border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60"
                  >
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      {isPdf ? (
                        <span className="w-8 h-8 rounded-lg bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800/60 flex items-center justify-center shrink-0">
                          <FileText className="w-4 h-4 text-rose-600 dark:text-rose-400" />
                        </span>
                      ) : isImg ? (
                        <span className="w-8 h-8 rounded-lg bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800/60 flex items-center justify-center shrink-0">
                          <ImageIcon className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                        </span>
                      ) : (
                        <span className="w-8 h-8 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-center shrink-0">
                          <FileIcon className="w-4 h-4 text-slate-600 dark:text-slate-300" />
                        </span>
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate" title={displayName}>
                          {displayName}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate tabular-nums">
                          {item.senderName} · {formatShortDayMonth(item.createdAt, '')}
                          {att.size ? ` · ${formatFileSize(att.size)}` : ''}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => setPreviewAttachment({ url: att.path || diskName, name: displayName })}
                        aria-label={t('common.preview')}
                        title={t('common.preview')}
                        className="h-7 w-7 inline-flex items-center justify-center rounded-md text-slate-600 dark:text-slate-300 hover:text-blue-600 hover:bg-white dark:hover:bg-slate-800"
                      >
                        <Eye className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleAttachmentDownload(att, itemKey)}
                        disabled={downloadingKey === itemKey}
                        aria-label={t('common.download')}
                        title={t('common.download')}
                        className="h-7 w-7 inline-flex items-center justify-center rounded-md text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/50"
                      >
                        {downloadingKey === itemKey ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Download className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Messages Thread Scroll Area */}
      <div className="flex-1 overflow-y-auto px-4 py-3 space-y-1.5">
        {visibleMessages.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center py-10 px-4">
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-xs">
              {threadSearch.trim()
                ? t('messages.noMatchingResults')
                : t('messages.noPreviousMessages')}
            </p>
          </div>
        ) : (
          visibleMessages.map((msg, idx) => {
            const isOwn = checkIsOwn(msg);

            const currentDateStr = new Date(msg.createdAt).toDateString();
            const prevDateStr =
              idx > 0 ? new Date(visibleMessages[idx - 1].createdAt).toDateString() : null;
            const showTimeSeparator = idx === 0 || currentDateStr !== prevDateStr;

            const timeGroup = getDateGroup(msg.createdAt);
            const timeLabel =
              timeGroup === 'today'
                ? t('common.today')
                : timeGroup === 'yesterday'
                  ? t('common.yesterday')
                  : formatDayMonthLabel(msg.createdAt, language);
            const labelDir =
              timeGroup === 'today' || timeGroup === 'yesterday'
                ? undefined
                : language === 'fr'
                  ? 'ltr'
                  : 'rtl';

            return (
              <React.Fragment key={msg._id || msg.id || idx}>
                {showTimeSeparator && (
                  <div className="flex items-center justify-center my-3 select-none">
                    <span className="bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200/80 dark:border-slate-800 text-[11px] px-3 py-1 rounded-full font-medium shadow-2xs tabular-nums">
                      <bdi dir={labelDir}>{timeLabel}</bdi>
                    </span>
                  </div>
                )}
                <MessageBubble
                  message={msg}
                  isOwn={isOwn}
                  isGroupThread={isGroup}
                  orgSettings={orgSettings}
                  highlightQuery={threadSearch}
                />
              </React.Fragment>
            );
          })
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* Sticky Bottom Composer */}
      <MessageInput
        onSend={onSendMessage}
        disabled={isSending}
        inputRef={activeMessageInputRef}
      />

      {/* Shared Attachment Preview Modal */}
      <AttachmentPreviewModal
        isOpen={!!previewAttachment}
        onClose={() => setPreviewAttachment(null)}
        filename={previewAttachment?.name}
        fileUrl={previewAttachment?.url}
      />

      {/* Delete / Move Thread to Trash Confirmation Dialog */}
      <AlertDialog
        open={confirmDeleteOpen}
        onOpenChange={(open) => !isDeletingThread && setConfirmDeleteOpen(open)}
      >
        <AlertDialogContent
          dir={dir}
          className="text-start bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800"
        >
          <AlertDialogHeader className="text-start">
            <AlertDialogTitle className="text-base font-bold text-slate-900 dark:text-slate-100">
              {t('messages.deleteConversation')}
            </AlertDialogTitle>
            <AlertDialogDescription className="text-sm text-slate-600 dark:text-slate-300">
              {t('messages.confirmDeleteConversation')}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="flex-row-reverse justify-start gap-2 sm:justify-start">
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault();
                void handleDeleteConversation();
              }}
              disabled={isDeletingThread}
              className="bg-rose-600 hover:bg-rose-700 text-white"
            >
              {isDeletingThread && <Loader2 className="w-4 h-4 animate-spin me-1.5" />}
              {t('messages.delete')}
            </AlertDialogAction>
            <AlertDialogCancel disabled={isDeletingThread}>
              {t('messages.cancel')}
            </AlertDialogCancel>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

export default ConversationThread;
