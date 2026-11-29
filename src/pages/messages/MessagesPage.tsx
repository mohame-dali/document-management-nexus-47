import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { 
  getMessages, 
  sendMessage,
  markAsRead, 
  markAllAsRead, 
} from '@/services/messageService';
import { Button } from '@/components/ui/button';
import { 
  Inbox, 
  Send, 
  Users, 
  Plus, 
  RefreshCw, 
  MessageSquare, 
  MailCheck,
  AlertCircle
} from 'lucide-react';
import { EmptyState } from '@/components/ui/empty-state';
import { toast } from 'sonner';
import { Message, User } from '@/types';
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from '@/contexts/LanguageProvider';
import { useDirection } from '@/i18n/useDirection';
import { getErrorMessage } from '@/utils/errorMessages';
import ComposeMessage from '@/components/messages/ComposeMessage';
import ContactsList from '@/components/messages/ContactsList';
import MessageComposer from '@/components/messages/MessageComposer';
import CrossRoleMessagingInfo from '@/components/messages/CrossRoleMessagingInfo';
import ConversationList from '@/components/messages/ConversationList';
import ConversationThread, { ConversationData } from '@/components/messages/ConversationThread';

type ActiveTab = 'inbox' | 'sent' | 'contacts';
type MessageFilter = 'all' | 'unread' | 'oneToOne' | 'group';
const MESSAGE_TABS: ActiveTab[] = ['inbox', 'sent', 'contacts'];

interface InterlocutorDetails {
  _id: string;
  username?: string;
  nom?: string;
  prenom?: string;
  role?: string;
  photo?: string | null;
  department?: string | { name?: string };
}

const MessagesPage: React.FC = () => {
  const [activeTab, setActiveTab] = useState<ActiveTab>('inbox');
  const [messageFilter, setMessageFilter] = useState<MessageFilter>('all');
  const [selectedConversationId, setSelectedConversationId] = useState<string | null>(null);
  const [mobileShowThread, setMobileShowThread] = useState<boolean>(false);
  const [isComposing, setIsComposing] = useState<boolean>(false);
  const [composeRecipients, setComposeRecipients] = useState<User[]>([]);
  const [showQuickComposer, setShowQuickComposer] = useState<boolean>(false);
  const [isSending, setIsSending] = useState<boolean>(false);

  const { currentUser } = useAuth();
  const { t, language } = useLanguage();
  const { dir } = useDirection();
  const queryClient = useQueryClient();
  const markingReadRef = useRef<Set<string>>(new Set());
  const errorLang: 'ar' | 'fr' = language === 'fr' ? 'fr' : 'ar';

  const currentUserId = String(currentUser?._id || (currentUser as User & { id?: string })?.id || '');

  // Load all messages (inbox + sent)
  const { 
    data: messagesResponse, 
    isLoading, 
    isError,
    isFetching, 
    refetch, 
  } = useQuery({
    queryKey: ['messages', 'all'],
    queryFn: () => getMessages('all'),
    retry: 2,
    staleTime: 1000 * 30, // 30 seconds
    refetchInterval: 60 * 1000, // 1 minute
    refetchIntervalInBackground: false,
  });

  const messages: Message[] = useMemo(() => {
    return Array.isArray(messagesResponse?.data) ? messagesResponse.data : [];
  }, [messagesResponse?.data]);

  const messageStats = {
    totalMessages: messagesResponse?.count || messages.length || 0,
    unreadCount: messagesResponse?.unreadCount || 0,
    oneToOneCount: messagesResponse?.oneToOneCount || 0,
    groupCount: messagesResponse?.groupCount || 0
  };

  // Group messages into conversations by interlocutor
  const allConversations = useMemo(() => {
    if (!messages.length) return [];

    const convMap = new Map<string, ConversationData>();

    messages.forEach((msg: Message) => {
      const isSender = msg.isSender ?? (
        typeof msg.sender === 'object'
          ? String(msg.sender?._id) === currentUserId
          : String(msg.sender) === currentUserId
      );

      let interlocutor: InterlocutorDetails | null = null;

      if (isSender) {
        // If current user is sender, the interlocutor is the first non-self populated recipient
        if (Array.isArray(msg.recipients) && msg.recipients.length > 0) {
          const recEntry = msg.recipients.find((r) => {
            const u = r?.user;
            return u && typeof u === 'object' && String(u._id) !== currentUserId;
          }) || msg.recipients[0];
          const rec = recEntry?.user;
          if (rec && typeof rec === 'object') {
            interlocutor = rec as InterlocutorDetails;
          }
        }
      } else {
        // If current user received it, the interlocutor is the sender
        if (msg.sender && typeof msg.sender === 'object') {
          interlocutor = msg.sender as InterlocutorDetails;
        }
      }

      if (!interlocutor) return;

      const interlocutorId = String(interlocutor._id);
      if (!interlocutorId || interlocutorId === currentUserId) return;

      const interlocutorName = interlocutor.nom && interlocutor.prenom
        ? `${interlocutor.prenom} ${interlocutor.nom}`
        : (interlocutor.username || t('header.user'));

      const interlocutorRole = interlocutor.role;
      const interlocutorPhoto = interlocutor.photo;
      const interlocutorUsername = interlocutor.username;
      const interlocutorDepartment = typeof interlocutor.department === 'object'
        ? interlocutor.department?.name
        : interlocutor.department;

      const isUnread = !isSender && !msg.isRead;

      if (!convMap.has(interlocutorId)) {
        convMap.set(interlocutorId, {
          interlocutorId,
          interlocutorName,
          interlocutorRole,
          interlocutorPhoto,
          interlocutorUsername,
          interlocutorDepartment,
          lastMessage: msg.content || msg.subject || '',
          lastMessageTime: msg.createdAt,
          unreadCount: isUnread ? 1 : 0,
          messages: [msg],
        });
      } else {
        const existing = convMap.get(interlocutorId)!;
        existing.messages.push(msg);
        if (isUnread) {
          existing.unreadCount = (existing.unreadCount || 0) + 1;
        }
        if (new Date(msg.createdAt).getTime() > new Date(existing.lastMessageTime || 0).getTime()) {
          existing.lastMessage = msg.content || msg.subject || '';
          existing.lastMessageTime = msg.createdAt;
        }
      }
    });

    // Sort: unread first, then by latest message date descending
    return Array.from(convMap.values()).sort((a, b) => {
      if ((a.unreadCount || 0) > 0 && (b.unreadCount || 0) === 0) return -1;
      if ((a.unreadCount || 0) === 0 && (b.unreadCount || 0) > 0) return 1;
      return new Date(b.lastMessageTime || 0).getTime() - new Date(a.lastMessageTime || 0).getTime();
    });
  }, [messages, currentUserId, t]);

  // Filter conversations according to active tab and inline filter pill
  const conversations = useMemo(() => {
    const isGroupMsg = (m: Message) =>
      m.messageType === 'one-to-many' ||
      (Array.isArray(m.recipients) && m.recipients.length > 1);

    let base = allConversations;
    if (activeTab === 'sent') {
      base = base.filter((conv) =>
        conv.messages.some((m: Message) => {
          if (m.isSender !== undefined) return m.isSender;
          const senderId = typeof m.sender === 'object' ? m.sender?._id : m.sender;
          return String(senderId) === currentUserId;
        })
      );
    }

    if (messageFilter === 'unread') {
      return base.filter((conv) => (conv.unreadCount || 0) > 0);
    }
    if (messageFilter === 'oneToOne') {
      return base.filter((conv) => conv.messages.some((m: Message) => !isGroupMsg(m)));
    }
    if (messageFilter === 'group') {
      return base.filter((conv) => conv.messages.some((m: Message) => isGroupMsg(m)));
    }
    return base;
  }, [allConversations, activeTab, currentUserId, messageFilter]);

  // Selected conversation object
  const selectedConversation = useMemo(() => {
    if (!selectedConversationId) return null;
    return allConversations.find((c) => c.interlocutorId === selectedConversationId) || null;
  }, [allConversations, selectedConversationId]);

  // Mark single message as read
  const markAsReadMutation = useMutation({
    mutationFn: markAsRead,
    onSuccess: (_updatedMsg, messageId) => {
      let decremented = false;
      queryClient.setQueryData<{ data?: Message[]; unreadCount?: number } | undefined>(
        ['messages', 'all'],
        (old) => {
          if (!old || !Array.isArray(old.data)) return old;
          const nextData = old.data.map((m) => {
            if (m._id === messageId && !m.isRead) {
              decremented = true;
              return { ...m, isRead: true };
            }
            return m;
          });
          return {
            ...old,
            data: nextData,
            unreadCount: decremented ? Math.max(0, (old.unreadCount || 0) - 1) : old.unreadCount,
          };
        }
      );
      if (decremented) {
        queryClient.setQueryData<{ count?: number } | undefined>(
          ['unread-messages-count'],
          (old) => (old ? { ...old, count: Math.max(0, (old.count || 0) - 1) } : old)
        );
      }
      queryClient.invalidateQueries({ queryKey: ['messages'] });
      queryClient.invalidateQueries({ queryKey: ['unread-messages-count'] });
    },
    onError: (_err, messageId) => {
      markingReadRef.current.delete(messageId);
    }
  });

  // Mark all messages as read
  const markAllAsReadMutation = useMutation({
    mutationFn: markAllAsRead,
    onSuccess: () => {
      toast.success(t('messages.updated'), {
        description: t('messages.allMarkedAsRead')
      });
      queryClient.setQueryData(['unread-messages-count'], { count: 0 });
      queryClient.invalidateQueries({ queryKey: ['messages'] });
      queryClient.invalidateQueries({ queryKey: ['unread-messages-count'] });
      refetch();
    },
    onError: (err: unknown) => {
      toast.error(t('common.error'), {
        description: getErrorMessage(err, t('messages.cannotUpdateReadStatus'), errorLang)
      });
    }
  });

  const { mutate: markSingleAsRead } = markAsReadMutation;

  // When a conversation with unread messages is selected, automatically mark them as read
  useEffect(() => {
    if (selectedConversation && (selectedConversation.unreadCount || 0) > 0) {
      const unreadMsgs = selectedConversation.messages.filter((m: Message) => {
        const isSender = m.isSender ?? (
          typeof m.sender === 'object'
            ? String(m.sender?._id) === currentUserId
            : String(m.sender) === currentUserId
        );
        return !isSender && !m.isRead && !markingReadRef.current.has(m._id);
      });

      unreadMsgs.forEach((m: Message) => {
        markingReadRef.current.add(m._id);
        markSingleAsRead(m._id);
      });
    }
  }, [selectedConversation, currentUserId, markSingleAsRead]);

  const handleRefresh = () => {
    refetch();
    queryClient.invalidateQueries({ queryKey: ['unread-messages-count'] });
    toast.success(t('messages.messagesUpdated'), {
      description: t('messages.messagesListUpdated')
    });
  };

  const handleComposeMessage = (recipients: User[] = []) => {
    setComposeRecipients(recipients);
    setIsComposing(true);
  };

  const handleMessageSent = () => {
    queryClient.invalidateQueries({ queryKey: ['messages'] });
    queryClient.invalidateQueries({ queryKey: ['unread-messages-count'] });
    refetch();
    setIsComposing(false);
    setShowQuickComposer(false);
  };

  const handleSelectUserFromContacts = (user: User) => {
    const existingConv = allConversations.find((c) => c.interlocutorId === user._id);
    if (existingConv) {
      setSelectedConversationId(user._id);
      setMobileShowThread(true);
      setActiveTab('inbox');
    } else {
      setComposeRecipients([user]);
      setIsComposing(true);
    }
  };

  // Quick send from chat thread
  const handleSendMessageFromThread = async (content: string, files: File[]) => {
    if (!selectedConversation) return;
    const trimmedContent = content.trim();
    if (!trimmedContent && files.length === 0) return;

    try {
      setIsSending(true);
      const latestMsg = [...(selectedConversation.messages || [])].sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      )[0];
      const lastSubject = latestMsg?.subject;
      const subject = lastSubject
        ? (lastSubject.startsWith('Re: ') ? lastSubject : `Re: ${lastSubject}`)
        : t('messages.instantChat');

      await sendMessage(
        [selectedConversation.interlocutorId],
        subject,
        trimmedContent,
        files.length > 0 ? files : undefined,
        'normal'
      );

      queryClient.invalidateQueries({ queryKey: ['messages'] });
      queryClient.invalidateQueries({ queryKey: ['unread-messages-count'] });
      await refetch();
    } catch (err: unknown) {
      toast.error(t('common.error'), {
        description: getErrorMessage(err, t('messages.sendError'), errorLang),
      });
    } finally {
      setIsSending(false);
    }
  };

  const filterPills: { key: MessageFilter; label: string; count: number }[] = [
    { key: 'all', label: t('messages.filterAll'), count: messageStats.totalMessages },
    { key: 'unread', label: t('messages.filterUnread'), count: messageStats.unreadCount },
    { key: 'oneToOne', label: t('messages.filterOneToOne'), count: messageStats.oneToOneCount },
    { key: 'group', label: t('messages.filterGroup'), count: messageStats.groupCount },
  ];

  const isEmptyInbox = allConversations.length === 0 && !isLoading && activeTab === 'inbox' && messageFilter === 'all';

  return (
    <div dir={dir} className="min-h-[calc(100vh-4rem)] bg-slate-50/70 dark:bg-slate-950 p-3 sm:p-4 lg:p-5 text-start">
      {/* Compact Top Header Bar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-xl px-4 py-3 mb-2.5 shadow-xs">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5">
          {/* Title & Subtitle */}
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="p-2 bg-slate-100 dark:bg-slate-800 rounded-lg text-slate-700 dark:text-slate-200 shrink-0">
              <MessageSquare className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-base font-bold text-slate-900 dark:text-slate-100 leading-tight">
                  {t('messages.title')}
                </h1>
                {messageStats.unreadCount > 0 && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-semibold bg-[#FFCB56] text-[#78350f] border border-[#FFD758] tabular-nums">
                    {messageStats.unreadCount} {t('messages.unread')}
                  </span>
                )}
              </div>
              <p className="text-[13px] text-slate-600 dark:text-slate-300 truncate">
                {t('messages.pageSubtitle')}
              </p>
            </div>
          </div>

          {/* Top Actions */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Button
              onClick={() => handleComposeMessage()}
              className="h-9 px-3.5 text-xs font-semibold rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-slate-200 text-white dark:text-slate-900 transition-colors duration-200 flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>{t('messages.newMessage')}</span>
            </Button>

            {messageStats.unreadCount > 0 && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => markAllAsReadMutation.mutate()}
                disabled={markAllAsReadMutation.isPending}
                aria-label={t('messages.markAllAsRead')}
                className="h-9 px-2.5 text-xs rounded-lg border-[#FFCB56] bg-[#FFD758]/15 dark:bg-amber-500/15 dark:border-amber-500/40 text-[#78350f] dark:text-amber-300 hover:bg-[#FFD758]/30 dark:hover:bg-amber-500/25 transition-colors duration-200 flex items-center gap-1.5 font-medium whitespace-nowrap shrink-0"
                title={t('messages.markAllAsRead')}
              >
                <MailCheck className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">{t('messages.markAllAsRead')}</span>
              </Button>
            )}

            <Button
              variant="outline"
              size="sm"
              onClick={handleRefresh}
              disabled={isLoading || isFetching}
              className="h-9 px-2.5 text-xs rounded-lg border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors duration-200 flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${(isLoading || isFetching) ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">{t('messages.refresh')}</span>
            </Button>
          </div>
        </div>

        {/* Unified Toolbar: View Tabs + Compact Inline Filter Pills */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 mt-2.5 pt-2.5 border-t border-slate-100 dark:border-slate-800">
          <div
            role="tablist"
            aria-label={t('messages.title')}
            className="flex items-center gap-1.5 flex-wrap"
          >
            <button
              id="messages-tab-inbox"
              type="button"
              role="tab"
              aria-selected={activeTab === 'inbox' && !isComposing}
              aria-controls="messages-tabpanel"
              tabIndex={activeTab === 'inbox' ? 0 : -1}
              onClick={() => {
                setActiveTab('inbox');
                setIsComposing(false);
              }}
              onKeyDown={(e) => {
                const isRtl = document.documentElement.dir === 'rtl';
                const idx = 0;
                let nextIdx: number | null = null;
                if (e.key === 'ArrowRight') nextIdx = isRtl ? (idx - 1 + MESSAGE_TABS.length) % MESSAGE_TABS.length : (idx + 1) % MESSAGE_TABS.length;
                else if (e.key === 'ArrowLeft') nextIdx = isRtl ? (idx + 1) % MESSAGE_TABS.length : (idx - 1 + MESSAGE_TABS.length) % MESSAGE_TABS.length;
                else if (e.key === 'Home') nextIdx = 0;
                else if (e.key === 'End') nextIdx = MESSAGE_TABS.length - 1;
                if (nextIdx !== null) {
                  e.preventDefault();
                  const next = MESSAGE_TABS[nextIdx];
                  setActiveTab(next);
                  setIsComposing(false);
                  document.getElementById(`messages-tab-${next}`)?.focus();
                }
              }}
              className={`h-9 px-3 text-xs font-medium rounded-lg transition-colors duration-200 flex items-center gap-2 whitespace-nowrap shrink-0 ${
                activeTab === 'inbox' && !isComposing
                  ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 shadow-2xs'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Inbox className="h-3.5 w-3.5" />
              <span>{t('messages.conversationsAndInbox')}</span>
              {messageStats.unreadCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-md text-xs font-bold bg-[#FFCB56] text-[#78350f] tabular-nums">
                  {messageStats.unreadCount}
                </span>
              )}
            </button>

            <button
              id="messages-tab-sent"
              type="button"
              role="tab"
              aria-selected={activeTab === 'sent' && !isComposing}
              aria-controls="messages-tabpanel"
              tabIndex={activeTab === 'sent' ? 0 : -1}
              onClick={() => {
                setActiveTab('sent');
                setIsComposing(false);
              }}
              onKeyDown={(e) => {
                const isRtl = document.documentElement.dir === 'rtl';
                const idx = 1;
                let nextIdx: number | null = null;
                if (e.key === 'ArrowRight') nextIdx = isRtl ? (idx - 1 + MESSAGE_TABS.length) % MESSAGE_TABS.length : (idx + 1) % MESSAGE_TABS.length;
                else if (e.key === 'ArrowLeft') nextIdx = isRtl ? (idx + 1) % MESSAGE_TABS.length : (idx - 1 + MESSAGE_TABS.length) % MESSAGE_TABS.length;
                else if (e.key === 'Home') nextIdx = 0;
                else if (e.key === 'End') nextIdx = MESSAGE_TABS.length - 1;
                if (nextIdx !== null) {
                  e.preventDefault();
                  const next = MESSAGE_TABS[nextIdx];
                  setActiveTab(next);
                  setIsComposing(false);
                  document.getElementById(`messages-tab-${next}`)?.focus();
                }
              }}
              className={`h-9 px-3 text-xs font-medium rounded-lg transition-colors duration-200 flex items-center gap-2 whitespace-nowrap shrink-0 ${
                activeTab === 'sent' && !isComposing
                  ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 shadow-2xs'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Send className="h-3.5 w-3.5" />
              <span>{t('messages.sentTab')}</span>
            </button>

            <button
              id="messages-tab-contacts"
              type="button"
              role="tab"
              aria-selected={activeTab === 'contacts' && !isComposing}
              aria-controls="messages-tabpanel"
              tabIndex={activeTab === 'contacts' ? 0 : -1}
              onClick={() => {
                setActiveTab('contacts');
                setIsComposing(false);
              }}
              onKeyDown={(e) => {
                const isRtl = document.documentElement.dir === 'rtl';
                const idx = 2;
                let nextIdx: number | null = null;
                if (e.key === 'ArrowRight') nextIdx = isRtl ? (idx - 1 + MESSAGE_TABS.length) % MESSAGE_TABS.length : (idx + 1) % MESSAGE_TABS.length;
                else if (e.key === 'ArrowLeft') nextIdx = isRtl ? (idx + 1) % MESSAGE_TABS.length : (idx - 1 + MESSAGE_TABS.length) % MESSAGE_TABS.length;
                else if (e.key === 'Home') nextIdx = 0;
                else if (e.key === 'End') nextIdx = MESSAGE_TABS.length - 1;
                if (nextIdx !== null) {
                  e.preventDefault();
                  const next = MESSAGE_TABS[nextIdx];
                  setActiveTab(next);
                  setIsComposing(false);
                  document.getElementById(`messages-tab-${next}`)?.focus();
                }
              }}
              className={`h-9 px-3 text-xs font-medium rounded-lg transition-colors duration-200 flex items-center gap-2 whitespace-nowrap shrink-0 ${
                activeTab === 'contacts' && !isComposing
                  ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 shadow-2xs'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Users className="h-3.5 w-3.5" />
              <span>{t('messages.contactsDirectory')}</span>
            </button>
          </div>

          {/* Compact Inline Count Filter Pills */}
          <div
            role="group"
            aria-label={t('messages.filterAria')}
            className="flex items-center gap-1.5 flex-wrap"
          >
            {filterPills.map((pill) => {
              const isActive = messageFilter === pill.key && activeTab !== 'contacts' && !isComposing;
              return (
                <button
                  key={pill.key}
                  type="button"
                  onClick={() => {
                    setMessageFilter(pill.key);
                    if (activeTab === 'contacts') {
                      setActiveTab('inbox');
                    }
                    setIsComposing(false);
                  }}
                  aria-pressed={isActive}
                  className={`h-8 px-2.5 rounded-full text-xs font-medium transition-colors duration-150 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 border ${
                    isActive
                      ? 'bg-slate-900 text-white border-slate-900 dark:bg-slate-100 dark:text-slate-900 dark:border-slate-100'
                      : 'bg-slate-100/70 text-slate-700 border-slate-200/80 hover:bg-slate-200/70 dark:bg-slate-800/70 dark:text-slate-300 dark:border-slate-700 dark:hover:bg-slate-800'
                  }`}
                >
                  <span>{pill.label}</span>
                  <span
                    className={`px-1.5 py-0.2 rounded-full text-[11px] font-semibold tabular-nums ${
                      isActive
                        ? 'bg-white/20 text-white dark:bg-slate-900/15 dark:text-slate-900'
                        : 'bg-white text-slate-600 dark:bg-slate-900/80 dark:text-slate-300'
                    }`}
                  >
                    {pill.count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Role Messaging Info Banner */}
      <CrossRoleMessagingInfo />

      {/* Main View Area */}
      {isComposing ? (
        <ComposeMessage
          onClose={() => setIsComposing(false)}
          onMessageSent={handleMessageSent}
          initialRecipients={composeRecipients}
        />
      ) : (
        <div
          id="messages-tabpanel"
          role="tabpanel"
          aria-labelledby={`messages-tab-${activeTab}`}
        >
          {activeTab === 'contacts' ? (
            <ContactsList
              onSelectUser={handleSelectUserFromContacts}
              onComposeMessage={handleComposeMessage}
            />
          ) : isError ? (
            <EmptyState
              icon={<AlertCircle className="h-6 w-6 text-[#b91c1c] dark:text-red-400" />}
              title={t('messages.error.title')}
              description={t('messages.error.description')}
              className="border-red-200 dark:border-red-900/60 bg-red-50/40 dark:bg-red-950/30"
              action={
                <Button
                  type="button"
                  onClick={() => refetch()}
                  className="h-10 px-5 bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-slate-200 text-white dark:text-slate-900 text-sm font-semibold rounded-lg inline-flex items-center gap-2"
                >
                  <RefreshCw className="h-4 w-4" />
                  <span>{t('common.retry')}</span>
                </Button>
              }
            />
          ) : (
            /* Modern 2-Column Chat Layout */
            <div className="flex h-[calc(100vh-13.5rem)] md:h-[calc(100vh-12.5rem)] min-h-[520px] border border-slate-200/80 dark:border-slate-800 rounded-xl overflow-hidden bg-white dark:bg-slate-900 shadow-xs">
              {/* Left Column: Conversations List (35%) */}
              <div
                className={`w-full md:w-[35%] lg:w-[34%] border-e border-slate-200/80 dark:border-slate-800 flex-col min-h-0 ${
                  mobileShowThread || isEmptyInbox ? 'hidden md:flex' : 'flex'
                }`}
              >
                <ConversationList
                  conversations={conversations}
                  selectedId={selectedConversationId}
                  onSelect={(id) => {
                    setSelectedConversationId(id);
                    setMobileShowThread(true);
                  }}
                  loading={isLoading}
                  hasAnyConversations={allConversations.length > 0 || messageFilter !== 'all' || activeTab !== 'inbox'}
                />
              </div>

              {/* Right Column: Chat Thread & Bubbles (65%) */}
              <div
                className={`flex-1 flex-col min-w-0 min-h-0 ${
                  mobileShowThread || isEmptyInbox ? 'flex' : 'hidden md:flex'
                }`}
              >
                <ConversationThread
                  conversation={selectedConversation}
                  currentUserId={currentUserId}
                  onSendMessage={handleSendMessageFromThread}
                  onBack={() => setMobileShowThread(false)}
                  onNewMessage={() => handleComposeMessage()}
                  onOpenContacts={() => {
                    setActiveTab('contacts');
                    setIsComposing(false);
                  }}
                  isSending={isSending}
                />
              </div>
            </div>
          )}
        </div>
      )}

      {/* Quick Composer Modal if opened */}
      {showQuickComposer && (
        <MessageComposer
          onClose={() => setShowQuickComposer(false)}
          onMessageSent={handleMessageSent}
        />
      )}
    </div>
  );
};

export default MessagesPage;
