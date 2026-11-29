import React, { useState, useMemo } from 'react';
import {
  Search,
  MessageSquare,
  Plus,
  Paperclip,
  Users,
  MailCheck,
  RefreshCw,
  X,
} from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState } from '@/components/ui/empty-state';
import PersonnelAvatar from '@/components/hr/PersonnelAvatar';
import { ConversationData } from '@/components/messages/ConversationThread';
import { useLanguage } from '@/contexts/LanguageProvider';
import { useOnlineUsers } from '@/hooks/useOnlineUsers';
import { formatShortDayMonth, formatTime } from '@/utils/formatDate';
import {
  DepartmentOrgSettings,
  getMessageDepartmentTheme,
  getMessagingUserDisplayName,
} from '@/utils/messageDepartmentTheme';

export type SidebarFilter = 'all' | 'unread' | 'group';

export interface ConversationListProps {
  conversations: ConversationData[];
  allConversationsCount?: number;
  unreadConversationsCount?: number;
  groupConversationsCount?: number;
  totalUnreadMessagesCount?: number;
  activeFilter?: SidebarFilter;
  onFilterChange?: (filter: SidebarFilter) => void;
  selectedId: string | null;
  onSelect: (id: string) => void;
  onNewConversation?: () => void;
  onMarkAllRead?: () => void;
  onRefresh?: () => void;
  isMarkingAllRead?: boolean;
  isRefreshing?: boolean;
  loading?: boolean;
  hasAnyConversations?: boolean;
  orgSettings?: DepartmentOrgSettings | null;
}

export const ConversationList: React.FC<ConversationListProps> = ({
  conversations,
  allConversationsCount,
  unreadConversationsCount = 0,
  groupConversationsCount = 0,
  totalUnreadMessagesCount = 0,
  activeFilter = 'all',
  onFilterChange,
  selectedId,
  onSelect,
  onNewConversation,
  onMarkAllRead,
  onRefresh,
  isMarkingAllRead = false,
  isRefreshing = false,
  loading = false,
  hasAnyConversations = true,
  orgSettings = null,
}) => {
  const { t, language } = useLanguage();
  const lang: 'ar' | 'fr' = language === 'fr' ? 'fr' : 'ar';
  const [searchTerm, setSearchTerm] = useState('');
  const { isUserOnline } = useOnlineUsers();

  const formatConversationTime = (dateStr?: Date | string): string => {
    if (!dateStr) return '';
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return '';
    const now = new Date();
    const isToday = d.toDateString() === now.toDateString();
    return isToday ? formatTime(d, false, '') : formatShortDayMonth(d, '');
  };

  const filteredConversations = useMemo(() => {
    const term = searchTerm.toLowerCase().trim();
    if (!term) return conversations;

    return conversations.filter((conv) => {
      const deptTheme = getMessageDepartmentTheme(
        conv.interlocutorDeptObj || conv.interlocutorDepartment,
        conv.interlocutorRole,
        orgSettings,
        lang
      );

      const matchesName = conv.interlocutorName.toLowerCase().includes(term);
      const matchesRole = (conv.interlocutorRole || '').toLowerCase().includes(term);
      const matchesDeptRaw = (conv.interlocutorDepartment || '').toLowerCase().includes(term);
      const matchesDeptLabel = deptTheme.label.toLowerCase().includes(term);
      const matchesPreview = (conv.lastMessage || '').toLowerCase().includes(term);
      const matchesParticipant = (conv.participants || []).some((p) =>
        getMessagingUserDisplayName(p, p.username || '').toLowerCase().includes(term)
      );

      return (
        matchesName ||
        matchesRole ||
        matchesDeptRaw ||
        matchesDeptLabel ||
        matchesPreview ||
        matchesParticipant
      );
    });
  }, [conversations, searchTerm, orgSettings, lang]);

  const totalCount = allConversationsCount ?? conversations.length;

  const filterPills: { key: SidebarFilter; label: string; count: number; isUnread?: boolean }[] = [
    { key: 'all', label: t('messages.filterAll'), count: totalCount },
    {
      key: 'unread',
      label: t('messages.filterUnread'),
      count: unreadConversationsCount,
      isUnread: true,
    },
    { key: 'group', label: t('messages.filterGroups'), count: groupConversationsCount },
  ];

  return (
    <div className="h-full flex flex-col bg-white dark:bg-slate-900 overflow-hidden select-none">
      {/* Compact Sidebar Top Bar */}
      <div className="px-3.5 pt-3.5 pb-2.5 border-b border-slate-200/80 dark:border-slate-800 space-y-2.5 shrink-0">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <h1 className="text-base font-bold text-slate-900 dark:text-slate-100 truncate">
              {t('messages.messengerTitle')}
            </h1>
            {totalUnreadMessagesCount > 0 && (
              <span className="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full text-[11px] font-bold bg-blue-600 text-white tabular-nums">
                {totalUnreadMessagesCount}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {totalUnreadMessagesCount > 0 && onMarkAllRead && (
              <button
                type="button"
                onClick={onMarkAllRead}
                disabled={isMarkingAllRead}
                aria-label={t('messages.markAllAsRead')}
                title={t('messages.markAllAsRead')}
                className="h-8 w-8 inline-flex items-center justify-center rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-blue-600 dark:hover:text-blue-400 transition-colors disabled:opacity-40"
              >
                <MailCheck className="w-4 h-4" />
              </button>
            )}

            {onRefresh && (
              <button
                type="button"
                onClick={onRefresh}
                disabled={loading || isRefreshing}
                aria-label={t('messages.refresh')}
                title={t('messages.refresh')}
                className="h-8 w-8 inline-flex items-center justify-center rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white transition-colors disabled:opacity-40"
              >
                <RefreshCw className={`w-4 h-4 ${loading || isRefreshing ? 'animate-spin' : ''}`} />
              </button>
            )}

            {onNewConversation && (
              <Button
                type="button"
                onClick={onNewConversation}
                className="h-8 px-3 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>{t('messages.newConversationBtn')}</span>
              </Button>
            )}
          </div>
        </div>

        {/* Inline Search Input */}
        <div className="relative">
          <Search className="absolute start-3 top-2.5 h-4 w-4 text-slate-400 dark:text-slate-500 pointer-events-none" />
          <Input
            placeholder={t('messages.searchByNameOrDept')}
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="h-9 text-xs text-start ps-9 pe-8 border-slate-200 dark:border-slate-800 focus:border-blue-500 dark:focus:border-blue-500 focus:ring-1 focus:ring-blue-500/20 rounded-lg bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500"
          />
          {searchTerm && (
            <button
              type="button"
              onClick={() => setSearchTerm('')}
              aria-label={t('common.close')}
              className="absolute end-2 top-2 h-5 w-5 inline-flex items-center justify-center rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {/* 3 Clean Filter Pills */}
        {onFilterChange && (
          <div
            role="group"
            aria-label={t('messages.filterAria')}
            className="flex items-center gap-1.5"
          >
            {filterPills.map((pill) => {
              const isActive = activeFilter === pill.key;
              return (
                <button
                  key={pill.key}
                  type="button"
                  onClick={() => onFilterChange(pill.key)}
                  aria-pressed={isActive}
                  className={`flex-1 h-8 px-2.5 rounded-lg text-xs font-medium transition-colors duration-150 inline-flex items-center justify-center gap-1.5 whitespace-nowrap border ${
                    isActive
                      ? 'bg-slate-900 text-white border-slate-900 dark:bg-slate-100 dark:text-slate-900 dark:border-slate-100'
                      : 'bg-slate-50 text-slate-700 border-slate-200/80 hover:bg-slate-100 dark:bg-slate-950 dark:text-slate-300 dark:border-slate-800 dark:hover:bg-slate-800'
                  }`}
                >
                  <span>{pill.label}</span>
                  <span
                    className={`px-1.5 py-0.2 rounded-full text-[11px] font-bold tabular-nums leading-tight ${
                      pill.isUnread && pill.count > 0 && !isActive
                        ? 'bg-blue-600 text-white'
                        : isActive
                          ? 'bg-white/20 text-white dark:bg-slate-900/15 dark:text-slate-900'
                          : 'bg-slate-200/80 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                    }`}
                  >
                    {pill.count}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Conversation List */}
      <div className="flex-1 overflow-y-auto p-2 space-y-1">
        {loading ? (
          <div className="p-1.5 space-y-2.5" aria-busy="true" aria-label={t('messages.loadingConversations')}>
            {Array.from({ length: 6 }).map((_, idx) => (
              <div key={idx} className="flex items-start gap-3 p-2.5">
                <Skeleton className="h-10 w-10 rounded-full shrink-0" />
                <div className="flex-1 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <Skeleton className="h-3.5 w-2/5" />
                    <Skeleton className="h-3 w-10" />
                  </div>
                  <Skeleton className="h-3 w-4/5" />
                </div>
              </div>
            ))}
          </div>
        ) : filteredConversations.length === 0 ? (
          hasAnyConversations || searchTerm.trim() ? (
            <EmptyState
              icon={<MessageSquare className="h-5 w-5 text-slate-400 dark:text-slate-500" />}
              title={t('messages.noMatchingResults')}
              description={t('messages.tryOtherSearch')}
              className="border-0 bg-transparent py-10 px-4"
            />
          ) : (
            <div className="py-10 px-4 text-center">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t('messages.noConversationsYet')}
              </p>
            </div>
          )
        ) : (
          filteredConversations.map((conv) => {
            const isSelected = selectedId === conv.interlocutorId;
            const hasUnread = (conv.unreadCount || 0) > 0;
            const isGroup = Boolean(conv.isGroup);
            const isOnline = !isGroup && isUserOnline(conv.interlocutorId);

            const deptTheme = getMessageDepartmentTheme(
              conv.interlocutorDeptObj || conv.interlocutorDepartment,
              conv.interlocutorRole,
              orgSettings,
              lang
            );

            return (
              <button
                key={conv.interlocutorId}
                type="button"
                onClick={() => onSelect(conv.interlocutorId)}
                className={`w-full text-start p-2.5 flex items-start gap-3 rounded-xl border transition-colors duration-150 ${
                  isSelected
                    ? 'bg-blue-50/80 dark:bg-blue-950/35 border-blue-200 dark:border-blue-800/70'
                    : hasUnread
                      ? 'bg-slate-50/80 dark:bg-slate-800/40 border-transparent hover:bg-slate-100/70 dark:hover:bg-slate-800/70'
                      : 'border-transparent hover:bg-slate-50 dark:hover:bg-slate-800/60'
                }`}
              >
                {/* Color-coded Department Avatar + Crisp Status Dot */}
                <div className="relative shrink-0 pt-0.5">
                  {isGroup ? (
                    <div
                      className={`w-10 h-10 rounded-full border flex items-center justify-center ${deptTheme.groupAvatarClass}`}
                    >
                      <Users className="w-4 h-4" />
                    </div>
                  ) : conv.interlocutorPhoto ? (
                    <PersonnelAvatar
                      photo={conv.interlocutorPhoto}
                      username={conv.interlocutorUsername || conv.interlocutorName}
                      size="md"
                      className={`w-10 h-10 ${deptTheme.avatarRingClass}`}
                    />
                  ) : (
                    <div
                      className={`w-10 h-10 rounded-full border flex items-center justify-center text-sm font-bold ${deptTheme.avatarBgClass}`}
                    >
                      {(conv.interlocutorName || '?').trim().charAt(0).toUpperCase()}
                    </div>
                  )}

                  {!isGroup && (
                    <span
                      className={`absolute bottom-0 end-0 w-2.5 h-2.5 rounded-full ring-2 ring-white dark:ring-slate-900 ${
                        isOnline ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-slate-600'
                      }`}
                    />
                  )}
                </div>

                {/* Card Content */}
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2 mb-0.5">
                    <h3
                      className={`text-sm truncate leading-snug ${
                        hasUnread
                          ? 'font-bold text-slate-900 dark:text-white'
                          : 'font-semibold text-slate-800 dark:text-slate-100'
                      }`}
                    >
                      {conv.interlocutorName}
                    </h3>
                    <span
                      className={`text-[11px] shrink-0 tabular-nums ${
                        hasUnread
                          ? 'font-bold text-blue-600 dark:text-blue-400'
                          : 'font-medium text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      <bdi dir="ltr">{formatConversationTime(conv.lastMessageTime)}</bdi>
                    </span>
                  </div>

                  {/* Department Pill */}
                  {(deptTheme.label || isGroup) && (
                    <div className="flex items-center gap-1.5 mb-1">
                      {deptTheme.label && (
                        <span
                          className={`inline-flex items-center px-1.5 py-0.2 rounded text-[11px] font-medium border truncate max-w-[170px] ${deptTheme.pillClass}`}
                        >
                          {deptTheme.label}
                        </span>
                      )}
                      {isGroup && (
                        <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
                          {t('messages.groupMembersCount', {
                            count: (conv.participantIds?.length || 0) + 1,
                          })}
                        </span>
                      )}
                    </div>
                  )}

                  {/* Last Message Preview & Vibrant Blue Unread Counter */}
                  <div className="flex items-center justify-between gap-2">
                    <p
                      className={`text-xs truncate flex items-center gap-1 min-w-0 ${
                        hasUnread
                          ? 'text-slate-900 dark:text-slate-100 font-semibold'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {conv.lastMessageHasAttachment && (
                        <Paperclip className="w-3 h-3 text-slate-400 dark:text-slate-500 shrink-0" />
                      )}
                      <span className="truncate">
                        {conv.lastMessage || t('messages.attachmentOrDoc')}
                      </span>
                    </p>

                    {hasUnread && (
                      <span className="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full text-[11px] font-bold bg-blue-600 text-white shrink-0 tabular-nums">
                        {conv.unreadCount}
                      </span>
                    )}
                  </div>
                </div>
              </button>
            );
          })
        )}
      </div>
    </div>
  );
};

export default ConversationList;
