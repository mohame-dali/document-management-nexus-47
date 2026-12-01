import React, { useState, useMemo, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import PersonnelAvatar from '@/components/hr/PersonnelAvatar';
import { Search, Users, MessageSquarePlus, FileEdit, Building2 } from 'lucide-react';
import { getMessagingUsers } from '@/services/userService';
import { User } from '@/types';
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from '@/contexts/LanguageProvider';
import { useDirection } from '@/i18n/useDirection';
import { useOnlineUsers } from '@/hooks/useOnlineUsers';
import {
  DepartmentOrgSettings,
  getMessageDepartmentTheme,
  getMessagingUserDisplayName,
} from '@/utils/messageDepartmentTheme';

export interface NewConversationModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  orgSettings?: DepartmentOrgSettings | null;
  onStartDirectChat: (user: User) => void;
  onStartGroupChat: (users: User[], groupLabel?: string) => void;
  onOpenFormalCompose: (recipients: User[]) => void;
}

export const NewConversationModal: React.FC<NewConversationModalProps> = ({
  open,
  onOpenChange,
  orgSettings = null,
  onStartDirectChat,
  onStartGroupChat,
  onOpenFormalCompose,
}) => {
  const { currentUser } = useAuth();
  const { t, language } = useLanguage();
  const { dir, isRTL } = useDirection();
  const lang: 'ar' | 'fr' = language === 'fr' ? 'fr' : 'ar';
  const { isUserOnline } = useOnlineUsers();

  const [searchTerm, setSearchTerm] = useState('');
  const [selectedDeptKey, setSelectedDeptKey] = useState<string>('all');
  const [selectedUsers, setSelectedUsers] = useState<User[]>([]);
  const startedChatRef = useRef(false);

  const currentUserId = String(currentUser?._id || (currentUser as User & { id?: string })?.id || '');

  const { data: users = [], isLoading } = useQuery({
    queryKey: ['messaging-users'],
    queryFn: getMessagingUsers,
    enabled: open,
  });

  const otherUsers = useMemo(
    () => users.filter((u) => String(u._id) !== currentUserId),
    [users, currentUserId]
  );

  // Extract departments present in messaging directory
  const departmentTabs = useMemo(() => {
    const map = new Map<string, { key: string; label: string; count: number; users: User[] }>();
    otherUsers.forEach((user) => {
      const theme = getMessageDepartmentTheme(
        user.activeDepartment,
        user.role,
        orgSettings,
        lang
      );
      const deptObjId =
        user.activeDepartment && typeof user.activeDepartment === 'object'
          ? String(user.activeDepartment._id || user.activeDepartment.name || '')
          : '';
      const key = deptObjId || `role:${user.role}`;
      const label = theme.label || t(`roles.${user.role}`) || user.role;

      if (!map.has(key)) {
        map.set(key, { key, label, count: 1, users: [user] });
      } else {
        const entry = map.get(key)!;
        entry.count += 1;
        entry.users.push(user);
      }
    });
    return Array.from(map.values()).sort((a, b) => b.count - a.count);
  }, [otherUsers, orgSettings, lang, t]);

  const filteredUsers = useMemo(() => {
    const term = searchTerm.toLowerCase().trim();
    return otherUsers.filter((user) => {
      const deptObjId =
        user.activeDepartment && typeof user.activeDepartment === 'object'
          ? String(user.activeDepartment._id || user.activeDepartment.name || '')
          : '';
      const deptKey = deptObjId || `role:${user.role}`;
      if (selectedDeptKey !== 'all' && deptKey !== selectedDeptKey) return false;

      if (!term) return true;
      const theme = getMessageDepartmentTheme(user.activeDepartment, user.role, orgSettings, lang);
      const displayName = getMessagingUserDisplayName(user, user.username).toLowerCase();
      const username = (user.username || '').toLowerCase();
      const roleName = (t(`roles.${user.role}`) || user.role).toLowerCase();
      const deptLabel = theme.label.toLowerCase();
      const deptRaw =
        user.activeDepartment && typeof user.activeDepartment === 'object'
          ? (user.activeDepartment.name || '').toLowerCase()
          : '';

      return (
        displayName.includes(term) ||
        username.includes(term) ||
        roleName.includes(term) ||
        deptLabel.includes(term) ||
        deptRaw.includes(term)
      );
    });
  }, [otherUsers, selectedDeptKey, searchTerm, orgSettings, lang, t]);

  const activeDepartmentTab = useMemo(
    () => departmentTabs.find((d) => d.key === selectedDeptKey) || null,
    [departmentTabs, selectedDeptKey]
  );

  const toggleUserSelection = (user: User) => {
    setSelectedUsers((prev) => {
      const exists = prev.some((u) => u._id === user._id);
      return exists ? prev.filter((u) => u._id !== user._id) : [...prev, user];
    });
  };

  const resetAndClose = () => {
    setSearchTerm('');
    setSelectedDeptKey('all');
    setSelectedUsers([]);
    onOpenChange(false);
  };

  const handleStartDirect = (user: User) => {
    startedChatRef.current = true;
    resetAndClose();
    onStartDirectChat(user);
  };

  const handleStartDepartmentGroup = () => {
    if (!activeDepartmentTab || activeDepartmentTab.users.length === 0) return;
    const deptUsers = activeDepartmentTab.users;
    const label = activeDepartmentTab.label;
    startedChatRef.current = true;
    resetAndClose();
    if (deptUsers.length === 1) {
      onStartDirectChat(deptUsers[0]);
    } else {
      onStartGroupChat(deptUsers, label);
    }
  };

  const handleStartSelectedGroup = () => {
    if (selectedUsers.length === 0) return;
    const picked = [...selectedUsers];
    startedChatRef.current = true;
    resetAndClose();
    if (picked.length === 1) {
      onStartDirectChat(picked[0]);
    } else {
      onStartGroupChat(picked);
    }
  };

  const handleFormalCompose = () => {
    const picked = [...selectedUsers];
    startedChatRef.current = false;
    resetAndClose();
    onOpenFormalCompose(picked);
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (next) {
          startedChatRef.current = false;
        } else {
          setSearchTerm('');
          setSelectedDeptKey('all');
          setSelectedUsers([]);
        }
        onOpenChange(next);
      }}
    >
      <DialogContent
        dir={dir}
        onCloseAutoFocus={(e) => {
          if (startedChatRef.current) {
            e.preventDefault();
            startedChatRef.current = false;
          }
        }}
        className="w-[95vw] sm:max-w-2xl max-h-[88vh] flex flex-col p-0 gap-0 bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 overflow-hidden"
      >
        <DialogHeader className="px-5 py-4 border-b border-slate-200/80 dark:border-slate-800 text-start">
          <div className="flex items-center justify-between gap-3 pe-7">
            <div className="min-w-0">
              <DialogTitle className="text-base font-bold text-slate-900 dark:text-slate-100">
                {t('messages.directoryTitle')}
              </DialogTitle>
              <DialogDescription className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {t('messages.directorySubtitle')}
              </DialogDescription>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleFormalCompose}
              className="h-8 px-2.5 text-xs font-medium rounded-lg border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <FileEdit className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{t('messages.officialCompose')}</span>
            </Button>
          </div>
        </DialogHeader>

        {/* Search & Department Filter Chips */}
        <div className="px-5 py-3 border-b border-slate-100 dark:border-slate-800 space-y-2.5 bg-slate-50/50 dark:bg-slate-950/40">
          <div className="relative">
            <Search className="absolute start-3 top-2.5 h-4 w-4 text-slate-400 pointer-events-none" />
            <Input
              placeholder={t('messages.searchByNameOrDept')}
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="h-9 ps-9 pe-3 text-xs bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 rounded-lg"
            />
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setSelectedDeptKey('all')}
              className={`h-7 px-2.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 border transition-colors tabular-nums ${
                selectedDeptKey === 'all'
                  ? 'bg-slate-900 text-white border-slate-900 dark:bg-slate-100 dark:text-slate-900 dark:border-slate-100'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100 dark:bg-slate-900 dark:text-slate-300 dark:border-slate-700'
              }`}
            >
              {t('messages.filterAll')} ({otherUsers.length})
            </button>
            {departmentTabs.map((dept) => (
              <button
                key={dept.key}
                type="button"
                onClick={() => setSelectedDeptKey(dept.key)}
                className={`h-7 px-2.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 border transition-colors tabular-nums inline-flex items-center gap-1 ${
                  selectedDeptKey === dept.key
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100 dark:bg-slate-900 dark:text-slate-300 dark:border-slate-700'
                }`}
              >
                <Building2 className="w-3 h-3 opacity-75" />
                <span>{dept.label}</span>
                <span className="opacity-80">({dept.count})</span>
              </button>
            ))}
          </div>

          {/* One-click Department Group Chat Banner */}
          {activeDepartmentTab && activeDepartmentTab.users.length >= 2 && (
            <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-blue-50/80 dark:bg-blue-950/35 border border-blue-200/80 dark:border-blue-800/60">
              <div className="flex items-center gap-2 min-w-0 text-xs text-blue-900 dark:text-blue-200">
                <Users className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                <span className="font-semibold truncate">{activeDepartmentTab.label}</span>
              </div>
              <Button
                type="button"
                size="sm"
                onClick={handleStartDepartmentGroup}
                className="h-7 px-2.5 text-xs font-semibold rounded-md bg-blue-600 hover:bg-blue-700 text-white whitespace-nowrap shrink-0 tabular-nums"
              >
                {t('messages.messageDepartment', { count: activeDepartmentTab.users.length })}
              </Button>
            </div>
          )}
        </div>

        {/* Directory List */}
        <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
          {isLoading ? (
            <div className="p-5 space-y-3">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="animate-pulse flex items-center gap-3">
                  <div className="w-9 h-9 bg-slate-200 dark:bg-slate-800 rounded-full" />
                  <div className="flex-1 space-y-1.5">
                    <div className="h-3.5 bg-slate-200 dark:bg-slate-800 rounded w-1/3" />
                    <div className="h-3 bg-slate-100 dark:bg-slate-800/60 rounded w-1/4" />
                  </div>
                </div>
              ))}
            </div>
          ) : filteredUsers.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-500 dark:text-slate-400">
              {t('messages.noContactsFound')}
            </div>
          ) : (
            filteredUsers.map((user) => {
              const isSelected = selectedUsers.some((u) => u._id === user._id);
              const isOnline = isUserOnline(user._id);
              const displayName = getMessagingUserDisplayName(user, user.username);
              const deptTheme = getMessageDepartmentTheme(
                user.activeDepartment,
                user.role,
                orgSettings,
                lang
              );
              const roleLabel = t(`roles.${user.role}`) || user.role;

              return (
                <div
                  key={user._id}
                  onClick={() => handleStartDirect(user)}
                  className={`px-5 py-2.5 flex items-center justify-between gap-3 cursor-pointer transition-colors ${
                    isSelected
                      ? 'bg-blue-50/70 dark:bg-blue-950/30'
                      : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      onClick={(e) => {
                        e.stopPropagation();
                      }}
                      className="flex items-center"
                    >
                      <Checkbox
                        checked={isSelected}
                        onCheckedChange={() => toggleUserSelection(user)}
                        aria-label={displayName}
                      />
                    </div>

                    <div className="relative shrink-0">
                      {user.photo ? (
                        <PersonnelAvatar
                          photo={user.photo}
                          nom={user.nom}
                          prenom={user.prenom}
                          username={user.username}
                          size="md"
                          className={`w-9 h-9 ${deptTheme.avatarRingClass}`}
                        />
                      ) : (
                        <div
                          className={`w-9 h-9 rounded-full border flex items-center justify-center text-xs font-bold ${deptTheme.avatarBgClass}`}
                        >
                          {displayName.trim().charAt(0).toUpperCase()}
                        </div>
                      )}
                      <span
                        className={`absolute bottom-0 end-0 w-2.5 h-2.5 rounded-full ring-2 ring-white dark:ring-slate-900 ${
                          isOnline ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-slate-600'
                        }`}
                      />
                    </div>

                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {displayName}
                        </span>
                        {deptTheme.label && (
                          <span
                            className={`inline-flex items-center px-1.5 py-0.2 rounded text-[11px] font-medium border ${deptTheme.pillClass}`}
                          >
                            {deptTheme.label}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        {roleLabel}
                        {user.username && displayName !== user.username ? ` · @${user.username}` : ''}
                      </p>
                    </div>
                  </div>

                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleStartDirect(user);
                    }}
                    className="h-8 px-2.5 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/50 rounded-lg inline-flex items-center gap-1.5 shrink-0"
                  >
                    <MessageSquarePlus className="w-3.5 h-3.5" />
                    <span>{isRTL ? 'مراسلة' : 'Discuter'}</span>
                  </Button>
                </div>
              );
            })
          )}
        </div>

        {/* Multi-select Group Launch Bar */}
        {selectedUsers.length > 0 && (
          <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex items-center justify-between gap-3">
            <span className="text-xs font-medium text-slate-700 dark:text-slate-300 tabular-nums">
              {isRTL
                ? `${selectedUsers.length} مستخدم محدد`
                : `${selectedUsers.length} contact(s) sélectionné(s)`}
            </span>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setSelectedUsers([])}
                className="h-8 px-3 text-xs rounded-lg"
              >
                {t('common.cancel')}
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={handleStartSelectedGroup}
                className="h-8 px-3.5 text-xs font-semibold rounded-lg bg-blue-600 hover:bg-blue-700 text-white inline-flex items-center gap-1.5 tabular-nums"
              >
                <Users className="w-3.5 h-3.5" />
                <span>
                  {selectedUsers.length === 1
                    ? (isRTL ? 'بدء المحادثة' : 'Ouvrir')
                    : t('messages.startGroupChat', { count: selectedUsers.length })}
                </span>
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
};

export default NewConversationModal;
