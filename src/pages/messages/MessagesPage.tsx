import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  getMessages,
  sendMessage,
  markAsRead,
  markAllAsRead,
} from '@/services/messageService';
import { getOrganizationSettings } from '@/services/organizationSettingsService';
import { Button } from '@/components/ui/button';
import { MessageSquare, Plus, RefreshCw, AlertCircle } from 'lucide-react';
import { EmptyState } from '@/components/ui/empty-state';
import { toast } from 'sonner';
import { Message, User } from '@/types';
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from '@/contexts/LanguageProvider';
import { useDirection } from '@/i18n/useDirection';
import { getErrorMessage } from '@/utils/errorMessages';
import ComposeMessage from '@/components/messages/ComposeMessage';
import ConversationList, { SidebarFilter } from '@/components/messages/ConversationList';
import ConversationThread, {
  ConversationData,
  ConversationParticipant,
} from '@/components/messages/ConversationThread';
import NewConversationModal from '@/components/messages/NewConversationModal';
import {
  DepartmentInput,
  getMessageDepartmentTheme,
  getMessagingUserDisplayName,
} from '@/utils/messageDepartmentTheme';

interface InterlocutorDetails {
  _id: string;
  username?: string;
  nom?: string;
  prenom?: string;
  role?: string;
  photo?: string | null;
  activeDepartment?: DepartmentInput | string | null;
  department?: DepartmentInput | string | null;
}

const MessagesPage: React.FC = () => {
  const [sidebarFilter, setSidebarFilter] = useState<SidebarFilter>('all');
  const [selectedConversationId, setSelectedConversationId] = useState<string | null>(null);
  const [draftConversation, setDraftConversation] = useState<ConversationData | null>(null);
  const [mobileShowThread, setMobileShowThread] = useState<boolean>(false);
  const [isDirectoryOpen, setIsDirectoryOpen] = useState<boolean>(false);
  const [isComposingFormal, setIsComposingFormal] = useState<boolean>(false);
  const [composeRecipients, setComposeRecipients] = useState<User[]>([]);
  const [isSending, setIsSending] = useState<boolean>(false);

  const { currentUser } = useAuth();
  const { t, language } = useLanguage();
  const { dir } = useDirection();
  const queryClient = useQueryClient();
  const markingReadRef = useRef<Set<string>>(new Set());
  const messageInputRef = useRef<HTMLTextAreaElement>(null);
  const lastFocusedConversationRef = useRef<string | null>(null);
  const errorLang: 'ar' | 'fr' = language === 'fr' ? 'fr' : 'ar';

  const currentUserId = String(
    currentUser?._id || (currentUser as User & { id?: string })?.id || ''
  );

  // Load organization settings for localized department badges (RH, LABO, Direction, BO)
  const { data: orgSettings } = useQuery({
    queryKey: ['organization-settings'],
    queryFn: () => getOrganizationSettings().catch(() => null),
    staleTime: 1000 * 60 * 5,
  });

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
    staleTime: 1000 * 30,
    refetchInterval: 60 * 1000,
    refetchIntervalInBackground: false,
  });

  const messages: Message[] = useMemo(() => {
    return Array.isArray(messagesResponse?.data) ? messagesResponse.data : [];
  }, [messagesResponse?.data]);

  const totalUnreadMessagesCount = messagesResponse?.unreadCount || 0;

  // Group messages into 1-on-1 or group conversations
  const allConversations = useMemo(() => {
    if (!messages.length) return [];

    const convMap = new Map<string, ConversationData>();

    messages.forEach((msg: Message) => {
      const isSender =
        msg.isSender ??
        (typeof msg.sender === 'object'
          ? String(msg.sender?._id) === currentUserId
          : String(msg.sender) === currentUserId);

      const isGroupMessage =
        msg.messageType === 'one-to-many' ||
        (Array.isArray(msg.recipients) && msg.recipients.length > 1);

      const otherParticipantsMap = new Map<string, InterlocutorDetails>();

      if (msg.sender && typeof msg.sender === 'object') {
        const s = msg.sender as unknown as InterlocutorDetails;
        if (s._id && String(s._id) !== currentUserId) {
          otherParticipantsMap.set(String(s._id), s);
        }
      }

      if (Array.isArray(msg.recipients)) {
        msg.recipients.forEach((recEntry) => {
          const rec = recEntry?.user;
          if (rec && typeof rec === 'object') {
            const u = rec as unknown as InterlocutorDetails;
            if (u._id && String(u._id) !== currentUserId) {
              otherParticipantsMap.set(String(u._id), u);
            }
          }
        });
      }

      const otherParticipants = Array.from(otherParticipantsMap.values());
      if (otherParticipants.length === 0) return;

      const sortedOtherIds = otherParticipants.map((p) => String(p._id)).sort();
      const isGroup = isGroupMessage && sortedOtherIds.length > 1;
      const convKey = isGroup ? `group:${sortedOtherIds.join('_')}` : sortedOtherIds[0];

      const primaryInterlocutor = otherParticipants[0];
      const primaryDeptObj =
        primaryInterlocutor.activeDepartment || primaryInterlocutor.department || null;

      let convTitle = '';
      let convDeptObj: DepartmentInput | string | null = primaryDeptObj;
      let convDeptName =
        typeof primaryDeptObj === 'object' && primaryDeptObj !== null
          ? primaryDeptObj.name
          : typeof primaryDeptObj === 'string'
            ? primaryDeptObj
            : undefined;

      if (isGroup) {
        const participantNames = otherParticipants.map((p) =>
          getMessagingUserDisplayName(p, p.username || t('header.user'))
        );
        // Check if all other participants share one department
        const deptKeys = new Set(
          otherParticipants.map((p) => {
            const d = p.activeDepartment || p.department;
            if (!d) return '';
            return typeof d === 'object' ? String(d._id || d.name || '') : String(d);
          })
        );
        if (deptKeys.size === 1 && !deptKeys.has('')) {
          const sharedTheme = getMessageDepartmentTheme(
            convDeptObj,
            primaryInterlocutor.role,
            orgSettings,
            errorLang
          );
          convTitle = sharedTheme.label
            ? `${t('messages.groupThreadPrefix')}: ${sharedTheme.label}`
            : participantNames.slice(0, 3).join('، ');
        } else {
          convDeptObj = null;
          convDeptName = undefined;
          convTitle =
            participantNames.length > 3
              ? `${participantNames.slice(0, 2).join('، ')} +${participantNames.length - 2}`
              : participantNames.join('، ');
        }
      } else {
        convTitle = getMessagingUserDisplayName(
          primaryInterlocutor,
          primaryInterlocutor.username || t('header.user')
        );
      }

      const isUnread = !isSender && !msg.isRead;
      const hasAttachment = Array.isArray(msg.attachments) && msg.attachments.length > 0;
      const previewText = msg.content?.trim() || msg.subject?.trim() || '';

      const participantsList: ConversationParticipant[] = otherParticipants.map((p) => ({
        _id: String(p._id),
        username: p.username,
        nom: p.nom,
        prenom: p.prenom,
        role: p.role,
        photo: p.photo,
        department: p.activeDepartment || p.department,
      }));

      if (!convMap.has(convKey)) {
        convMap.set(convKey, {
          interlocutorId: convKey,
          interlocutorName: convTitle,
          interlocutorRole: isGroup ? undefined : primaryInterlocutor.role,
          interlocutorPhoto: isGroup ? null : primaryInterlocutor.photo,
          interlocutorUsername: isGroup ? undefined : primaryInterlocutor.username,
          interlocutorDepartment: convDeptName,
          interlocutorDeptObj: convDeptObj,
          isGroup,
          participantIds: sortedOtherIds,
          participants: participantsList,
          lastMessage: previewText,
          lastMessageHasAttachment: hasAttachment,
          lastMessageTime: msg.createdAt,
          unreadCount: isUnread ? 1 : 0,
          messages: [msg],
        });
      } else {
        const existing = convMap.get(convKey)!;
        existing.messages.push(msg);
        if (isUnread) {
          existing.unreadCount = (existing.unreadCount || 0) + 1;
        }
        if (
          new Date(msg.createdAt).getTime() >
          new Date(existing.lastMessageTime || 0).getTime()
        ) {
          existing.lastMessage = previewText;
          existing.lastMessageHasAttachment = hasAttachment;
          existing.lastMessageTime = msg.createdAt;
        }
      }
    });

    // Sort: unread first, then latest message descending
    return Array.from(convMap.values()).sort((a, b) => {
      if ((a.unreadCount || 0) > 0 && (b.unreadCount || 0) === 0) return -1;
      if ((a.unreadCount || 0) === 0 && (b.unreadCount || 0) > 0) return 1;
      return (
        new Date(b.lastMessageTime || 0).getTime() -
        new Date(a.lastMessageTime || 0).getTime()
      );
    });
  }, [messages, currentUserId, t, orgSettings, errorLang]);

  const unreadConversationsCount = useMemo(
    () => allConversations.filter((c) => (c.unreadCount || 0) > 0).length,
    [allConversations]
  );

  const groupConversationsCount = useMemo(
    () => allConversations.filter((c) => Boolean(c.isGroup)).length,
    [allConversations]
  );

  // Filter conversations according to active sidebar pill
  const conversations = useMemo(() => {
    if (sidebarFilter === 'unread') {
      return allConversations.filter((conv) => (conv.unreadCount || 0) > 0);
    }
    if (sidebarFilter === 'group') {
      return allConversations.filter((conv) => Boolean(conv.isGroup));
    }
    return allConversations;
  }, [allConversations, sidebarFilter]);

  // Auto-select most recent conversation on initial load (when conversations exist)
  useEffect(() => {
    if (isLoading) return;

    const existsInList =
      selectedConversationId &&
      (allConversations.some((c) => c.interlocutorId === selectedConversationId) ||
        draftConversation?.interlocutorId === selectedConversationId);

    if (!existsInList) {
      if (conversations.length > 0) {
        setSelectedConversationId(conversations[0].interlocutorId);
      } else if (allConversations.length > 0) {
        setSelectedConversationId(allConversations[0].interlocutorId);
      } else {
        setSelectedConversationId(null);
      }
    }
  }, [isLoading, allConversations, conversations, selectedConversationId, draftConversation]);

  // Clear draft once real persisted thread appears
  useEffect(() => {
    if (
      draftConversation &&
      allConversations.some((c) => c.interlocutorId === draftConversation.interlocutorId)
    ) {
      setDraftConversation(null);
    }
  }, [allConversations, draftConversation]);

  // Selected conversation object (persisted or draft)
  const selectedConversation = useMemo(() => {
    if (!selectedConversationId) return null;
    return (
      allConversations.find((c) => c.interlocutorId === selectedConversationId) ||
      (draftConversation?.interlocutorId === selectedConversationId ? draftConversation : null)
    );
  }, [allConversations, selectedConversationId, draftConversation]);

  // Restore composer focus when opening or switching conversations
  useEffect(() => {
    if (!selectedConversationId) {
      lastFocusedConversationRef.current = null;
      return;
    }
    if (isDirectoryOpen || isComposingFormal || isLoading || isError) {
      return;
    }
    if (lastFocusedConversationRef.current !== selectedConversationId) {
      lastFocusedConversationRef.current = selectedConversationId;
      const rafId = requestAnimationFrame(() => {
        messageInputRef.current?.focus();
      });
      return () => cancelAnimationFrame(rafId);
    }
  }, [selectedConversationId, isDirectoryOpen, isComposingFormal, isLoading, isError]);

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
            unreadCount: decremented
              ? Math.max(0, (old.unreadCount || 0) - 1)
              : old.unreadCount,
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
    },
  });

  // Mark all messages as read
  const markAllAsReadMutation = useMutation({
    mutationFn: markAllAsRead,
    onSuccess: () => {
      toast.success(t('messages.updated'), {
        description: t('messages.allMarkedAsRead'),
      });
      queryClient.setQueryData(['unread-messages-count'], { count: 0 });
      queryClient.invalidateQueries({ queryKey: ['messages'] });
      queryClient.invalidateQueries({ queryKey: ['unread-messages-count'] });
      refetch();
    },
    onError: (err: unknown) => {
      toast.error(t('common.error'), {
        description: getErrorMessage(err, t('messages.cannotUpdateReadStatus'), errorLang),
      });
    },
  });

  const { mutate: markSingleAsRead } = markAsReadMutation;

  // Automatically mark unread messages in the active conversation as read
  useEffect(() => {
    if (selectedConversation && (selectedConversation.unreadCount || 0) > 0) {
      const unreadMsgs = selectedConversation.messages.filter((m: Message) => {
        const isSender =
          m.isSender ??
          (typeof m.sender === 'object'
            ? String(m.sender?._id) === currentUserId
            : String(m.sender) === currentUserId);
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
      description: t('messages.messagesListUpdated'),
    });
  };

  const handleStartDirectChat = (user: User) => {
    const existingConv = allConversations.find(
      (c) => !c.isGroup && c.interlocutorId === String(user._id)
    );
    if (existingConv) {
      setDraftConversation(null);
      setSelectedConversationId(existingConv.interlocutorId);
      setMobileShowThread(true);
      return;
    }

    const displayName = getMessagingUserDisplayName(user, user.username);
    const deptObj = user.activeDepartment || null;
    const draft: ConversationData = {
      interlocutorId: String(user._id),
      interlocutorName: displayName,
      interlocutorRole: user.role,
      interlocutorPhoto: user.photo,
      interlocutorUsername: user.username,
      interlocutorDepartment:
        deptObj && typeof deptObj === 'object' ? deptObj.name : undefined,
      interlocutorDeptObj: deptObj,
      isGroup: false,
      participantIds: [String(user._id)],
      participants: [
        {
          _id: String(user._id),
          username: user.username,
          nom: user.nom,
          prenom: user.prenom,
          role: user.role,
          photo: user.photo,
          department: deptObj,
        },
      ],
      messages: [],
    };
    setDraftConversation(draft);
    setSelectedConversationId(draft.interlocutorId);
    setMobileShowThread(true);
  };

  const handleStartGroupChat = (users: User[], groupLabel?: string) => {
    const uniqueUsers = users.filter((u) => String(u._id) !== currentUserId);
    if (uniqueUsers.length === 0) return;
    if (uniqueUsers.length === 1) {
      handleStartDirectChat(uniqueUsers[0]);
      return;
    }

    const sortedIds = uniqueUsers.map((u) => String(u._id)).sort();
    const convKey = `group:${sortedIds.join('_')}`;

    const existingConv = allConversations.find((c) => c.interlocutorId === convKey);
    if (existingConv) {
      setDraftConversation(null);
      setSelectedConversationId(existingConv.interlocutorId);
      setMobileShowThread(true);
      return;
    }

    const names = uniqueUsers.map((u) => getMessagingUserDisplayName(u, u.username));
    const title = groupLabel
      ? `${t('messages.groupThreadPrefix')}: ${groupLabel}`
      : names.length > 3
        ? `${names.slice(0, 2).join('، ')} +${names.length - 2}`
        : names.join('، ');

    const sharedDeptObj =
      uniqueUsers[0]?.activeDepartment &&
      uniqueUsers.every(
        (u) => u.activeDepartment?._id === uniqueUsers[0]?.activeDepartment?._id
      )
        ? uniqueUsers[0].activeDepartment
        : null;

    const draft: ConversationData = {
      interlocutorId: convKey,
      interlocutorName: title,
      interlocutorDepartment: sharedDeptObj?.name,
      interlocutorDeptObj: sharedDeptObj,
      isGroup: true,
      participantIds: sortedIds,
      participants: uniqueUsers.map((u) => ({
        _id: String(u._id),
        username: u.username,
        nom: u.nom,
        prenom: u.prenom,
        role: u.role,
        photo: u.photo,
        department: u.activeDepartment,
      })),
      messages: [],
    };

    setDraftConversation(draft);
    setSelectedConversationId(convKey);
    setMobileShowThread(true);
  };

  const handleOpenFormalCompose = (recipients: User[] = []) => {
    setComposeRecipients(recipients);
    setIsComposingFormal(true);
  };

  const handleMessageSent = () => {
    queryClient.invalidateQueries({ queryKey: ['messages'] });
    queryClient.invalidateQueries({ queryKey: ['unread-messages-count'] });
    refetch();
    setIsComposingFormal(false);
  };

  const handleSendMessageFromThread = async (content: string, files: File[]) => {
    if (!selectedConversation) return;
    const trimmedContent = content.trim();
    if (!trimmedContent && files.length === 0) return;

    const targetRecipientIds =
      selectedConversation.participantIds && selectedConversation.participantIds.length > 0
        ? selectedConversation.participantIds
        : [selectedConversation.interlocutorId];

    try {
      setIsSending(true);
      const latestMsg = [...(selectedConversation.messages || [])].sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      )[0];
      const lastSubject = latestMsg?.subject;
      const subject = lastSubject
        ? lastSubject.startsWith('Re: ')
          ? lastSubject
          : `Re: ${lastSubject}`
        : t('messages.instantChat');

      await sendMessage(
        targetRecipientIds,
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
      requestAnimationFrame(() => {
        messageInputRef.current?.focus();
      });
    }
  };

  const handleConversationDeleted = (deletedId: string) => {
    if (draftConversation?.interlocutorId === deletedId) {
      setDraftConversation(null);
    }
    setMobileShowThread(false);
    setSelectedConversationId(null);
  };

  if (isComposingFormal) {
    return (
      <div dir={dir} className="-my-1.5 sm:-my-2 md:-my-4 min-h-[calc(100vh-4.5rem)] text-start">
        <ComposeMessage
          onClose={() => setIsComposingFormal(false)}
          onMessageSent={handleMessageSent}
          initialRecipients={composeRecipients}
        />
      </div>
    );
  }

  return (
    <div
      dir={dir}
      className="-my-1.5 sm:-my-2 md:-my-4 h-[calc(100vh-4.5rem)] min-h-[560px] flex flex-col bg-slate-50/60 text-start"
    >
      {/* Unified DMS Page Header */}
      <div className="shrink-0 bg-white border border-slate-200 rounded-xl shadow-sm px-4 sm:px-5 py-3.5 mb-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-[#1e293b] text-white flex items-center justify-center shrink-0">
            <MessageSquare className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-base sm:text-lg font-bold text-slate-900 truncate">
                {t('messages.pageTitle')}
              </h1>
              {totalUnreadMessagesCount > 0 && (
                <span className="inline-flex items-center justify-center min-w-[22px] h-[22px] px-1.5 rounded-full text-[11px] font-bold bg-[#1e293b] text-white tabular-nums">
                  {totalUnreadMessagesCount}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 truncate mt-0.5">
              {t('messages.pageSubtitle')}
            </p>
          </div>
        </div>
        <Button
          type="button"
          onClick={() => setIsDirectoryOpen(true)}
          className="h-10 px-4 text-sm font-semibold rounded-lg bg-[#1e293b] hover:bg-slate-800 text-white inline-flex items-center gap-2 whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" />
          <span>{t('messages.newConversationBtn')}</span>
        </Button>
      </div>

      {isError ? (
        <div className="flex-1 flex items-center justify-center bg-white border border-slate-200 rounded-xl shadow-sm p-6">
          <EmptyState
            icon={<AlertCircle className="h-6 w-6 text-rose-600" />}
            title={t('messages.error.title')}
            description={t('messages.error.description')}
            className="border-0 bg-transparent"
            action={
              <Button
                type="button"
                onClick={() => refetch()}
                className="h-9 px-4 bg-[#1e293b] hover:bg-slate-800 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-2"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>{t('common.retry')}</span>
              </Button>
            }
          />
        </div>
      ) : (
        <div className="flex min-h-0 h-[calc(100vh-13rem)] min-h-[540px] rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden">
          {/* Conversation Sidebar (w-full md:w-[320px] lg:w-[350px]) */}
          <aside
            className={`w-full md:w-[320px] lg:w-[350px] shrink-0 border-e border-slate-200 bg-slate-50/40 flex-col min-h-0 ${
              mobileShowThread ? 'hidden md:flex' : 'flex'
            }`}
          >
            <ConversationList
              conversations={conversations}
              allConversationsCount={allConversations.length}
              unreadConversationsCount={unreadConversationsCount}
              groupConversationsCount={groupConversationsCount}
              totalUnreadMessagesCount={totalUnreadMessagesCount}
              activeFilter={sidebarFilter}
              onFilterChange={setSidebarFilter}
              selectedId={selectedConversationId}
              onSelect={(id) => {
                setSelectedConversationId(id);
                setMobileShowThread(true);
                requestAnimationFrame(() => {
                  messageInputRef.current?.focus();
                });
              }}
              onNewConversation={() => setIsDirectoryOpen(true)}
              onMarkAllRead={() => markAllAsReadMutation.mutate()}
              onRefresh={handleRefresh}
              isMarkingAllRead={markAllAsReadMutation.isPending}
              isRefreshing={isFetching}
              loading={isLoading}
              hasAnyConversations={allConversations.length > 0 || sidebarFilter !== 'all'}
              orgSettings={orgSettings}
            />
          </aside>

          {/* Active Thread Canvas (flex-1) */}
          <section
            className={`flex-1 flex-col min-w-0 min-h-0 ${
              mobileShowThread ? 'flex' : 'hidden md:flex'
            }`}
          >
            <ConversationThread
              conversation={selectedConversation}
              currentUserId={currentUserId}
              orgSettings={orgSettings}
              onSendMessage={handleSendMessageFromThread}
              onBack={() => setMobileShowThread(false)}
              onNewMessage={() => setIsDirectoryOpen(true)}
              onConversationDeleted={handleConversationDeleted}
              isSending={isSending}
              messageInputRef={messageInputRef}
            />
          </section>
        </div>
      )}

      {/* Searchable Contact & Department Directory Modal */}
      <NewConversationModal
        open={isDirectoryOpen}
        onOpenChange={setIsDirectoryOpen}
        orgSettings={orgSettings}
        onStartDirectChat={handleStartDirectChat}
        onStartGroupChat={handleStartGroupChat}
        onOpenFormalCompose={handleOpenFormalCompose}
      />
    </div>
  );
};

export default MessagesPage;
