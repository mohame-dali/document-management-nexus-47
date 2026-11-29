import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Calendar } from '@/components/ui/calendar';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Badge } from '@/components/ui/badge';
import { CalendarIcon, Check, ChevronsUpDown, Filter, RotateCcw, Search, User as UserIcon, X } from 'lucide-react';
import { formatShortDate } from '@/utils/formatDate';
import type { AuditLogFilters } from '@/services/auditService';
import { getUsers } from '@/services/userService';
import { useDirection } from '@/i18n/useDirection';
import {
  AUDIT_ACTION_FILTER_OPTIONS,
  AUDIT_ENTITY_FILTER_OPTIONS,
  getAuditActionMeta,
  getAuditEntityMeta,
  localizeUserRole,
} from '@/utils/auditFormatter';

export interface AuditActorOption {
  _id: string;
  username: string;
  role?: string;
}

interface AuditFiltersProps {
  filters: AuditLogFilters;
  onFiltersChange: (filters: AuditLogFilters) => void;
  onApplyFilters: () => void;
  onResetFilters: () => void;
  knownActors?: AuditActorOption[];
}

const AuditFilters: React.FC<AuditFiltersProps> = ({
  filters,
  onFiltersChange,
  onApplyFilters,
  onResetFilters,
  knownActors = [],
}) => {
  const { lang, dir } = useDirection();
  const isAr = lang === 'ar';
  const [userPickerOpen, setUserPickerOpen] = useState(false);
  const [userSearch, setUserSearch] = useState('');

  const { data: fetchedUsers = [] } = useQuery({
    queryKey: ['auditFilterUsers'],
    queryFn: async () => {
      try {
        return await getUsers({ includeDeleted: true });
      } catch {
        return [];
      }
    },
    retry: false,
    staleTime: 60000,
  });

  const actorOptions = useMemo<AuditActorOption[]>(() => {
    const map = new Map<string, AuditActorOption>();
    for (const actor of knownActors) {
      if (actor?._id && actor.username) {
        map.set(actor._id, actor);
      }
    }
    for (const u of fetchedUsers) {
      const id = u?._id || u?.id;
      if (id && u?.username) {
        map.set(String(id), {
          _id: String(id),
          username: u.username,
          role: u.role,
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => a.username.localeCompare(b.username));
  }, [fetchedUsers, knownActors]);

  const filteredActors = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return actorOptions;
    return actorOptions.filter(
      (a) =>
        a.username.toLowerCase().includes(q) ||
        a._id.toLowerCase().includes(q) ||
        (a.role && a.role.toLowerCase().includes(q)) ||
        (a.role && localizeUserRole(a.role, lang).toLowerCase().includes(q))
    );
  }, [actorOptions, userSearch, lang]);

  const selectedActor = useMemo(
    () => actorOptions.find((a) => a._id === filters.userId),
    [actorOptions, filters.userId]
  );

  const actionOptions = useMemo(
    () =>
      AUDIT_ACTION_FILTER_OPTIONS.map((item) => ({
        value: item.value,
        label: isAr ? item.labelAr : item.labelFr,
      })),
    [isAr]
  );

  const entityOptions = useMemo(
    () =>
      AUDIT_ENTITY_FILTER_OPTIONS.map((item) => ({
        value: item.value,
        label: isAr ? item.labelAr : item.labelFr,
      })),
    [isAr]
  );

  const getActiveFiltersCount = () => {
    let count = 0;
    if (filters.startDate) count++;
    if (filters.endDate) count++;
    if (filters.action && filters.action !== 'all') count++;
    if (filters.entityType && filters.entityType !== 'all') count++;
    if (filters.userId) count++;
    return count;
  };

  const activeCount = getActiveFiltersCount();
  const isRawObjectIdSearch = /^[0-9a-fA-F]{24}$/.test(userSearch.trim());

  return (
    <Card className="bg-white dark:bg-slate-900 border border-[#e2e8f0] dark:border-slate-800 shadow-sm print:hidden" dir={dir}>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center justify-between gap-2 text-base text-[#2c5282] dark:text-blue-400">
          <span className="flex items-center gap-2">
            <Filter className="h-4 w-4" />
            {isAr ? 'مرشحات سجل التدقيق' : 'Filtres du journal'}
          </span>
          {activeCount > 0 && (
            <Badge variant="secondary" className="bg-[#edf2f7] dark:bg-slate-800 text-[#2c5282] dark:text-blue-300 tabular-nums">
              {activeCount} {isAr ? 'نشط' : 'actif(s)'}
            </Badge>
          )}
        </CardTitle>
      </CardHeader>

      <CardContent className="space-y-4">
        {/* Date Range */}
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-1 gap-3">
          <div className="space-y-1.5">
            <Label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              {isAr ? 'من تاريخ' : 'Du'}
            </Label>
            <Popover>
              <PopoverTrigger asChild>
                <Button variant="outline" className="w-full justify-start text-start font-normal tabular-nums h-9">
                  <CalendarIcon className="me-2 h-4 w-4 text-slate-500 shrink-0" />
                  {filters.startDate ? (
                    <bdi dir="ltr">{formatShortDate(filters.startDate)}</bdi>
                  ) : (
                    <span className="text-slate-500">{isAr ? 'اختر التاريخ' : 'Choisir une date'}</span>
                  )}
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-auto p-0" align="start">
                <Calendar
                  mode="single"
                  selected={filters.startDate}
                  onSelect={(date) => onFiltersChange({ ...filters, startDate: date, page: 1 })}
                  initialFocus
                />
              </PopoverContent>
            </Popover>
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              {isAr ? 'إلى تاريخ' : 'Au'}
            </Label>
            <Popover>
              <PopoverTrigger asChild>
                <Button variant="outline" className="w-full justify-start text-start font-normal tabular-nums h-9">
                  <CalendarIcon className="me-2 h-4 w-4 text-slate-500 shrink-0" />
                  {filters.endDate ? (
                    <bdi dir="ltr">{formatShortDate(filters.endDate)}</bdi>
                  ) : (
                    <span className="text-slate-500">{isAr ? 'اختر التاريخ' : 'Choisir une date'}</span>
                  )}
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-auto p-0" align="start">
                <Calendar
                  mode="single"
                  selected={filters.endDate}
                  onSelect={(date) => {
                    if (date) {
                      const end = new Date(date);
                      end.setHours(23, 59, 59, 999);
                      onFiltersChange({ ...filters, endDate: end, page: 1 });
                    } else {
                      onFiltersChange({ ...filters, endDate: undefined, page: 1 });
                    }
                  }}
                  initialFocus
                />
              </PopoverContent>
            </Popover>
          </div>
        </div>

        {/* Action Type */}
        <div className="space-y-1.5">
          <Label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
            {isAr ? 'نوع العملية' : 'Type d’action'}
          </Label>
          <Select
            value={filters.action || 'all'}
            onValueChange={(value) =>
              onFiltersChange({ ...filters, action: value === 'all' ? undefined : value, page: 1 })
            }
          >
            <SelectTrigger className="h-9">
              <SelectValue placeholder={isAr ? 'اختر نوع العملية' : 'Choisir une action'} />
            </SelectTrigger>
            <SelectContent className="max-h-72">
              <SelectItem value="all">{isAr ? 'جميع العمليات' : 'Toutes les actions'}</SelectItem>
              {actionOptions.map((type) => (
                <SelectItem key={type.value} value={type.value}>
                  {type.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {/* Entity Type */}
        <div className="space-y-1.5">
          <Label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
            {isAr ? 'نوع الكيان' : 'Type d’entité'}
          </Label>
          <Select
            value={filters.entityType || 'all'}
            onValueChange={(value) =>
              onFiltersChange({ ...filters, entityType: value === 'all' ? undefined : value, page: 1 })
            }
          >
            <SelectTrigger className="h-9">
              <SelectValue placeholder={isAr ? 'اختر نوع الكيان' : 'Choisir une entité'} />
            </SelectTrigger>
            <SelectContent className="max-h-72">
              <SelectItem value="all">{isAr ? 'جميع الكيانات' : 'Toutes les entités'}</SelectItem>
              {entityOptions.map((type) => (
                <SelectItem key={type.value} value={type.value}>
                  {type.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {/* Searchable User Selector */}
        <div className="space-y-1.5">
          <Label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
            {isAr ? 'المستخدم' : 'Utilisateur'}
          </Label>
          <Popover open={userPickerOpen} onOpenChange={setUserPickerOpen}>
            <PopoverTrigger asChild>
              <Button
                type="button"
                variant="outline"
                role="combobox"
                aria-expanded={userPickerOpen}
                aria-label={isAr ? 'تصفية حسب المستخدم' : 'Filtrer par utilisateur'}
                className="w-full justify-between font-normal h-9 px-3"
              >
                <span className="flex items-center gap-2 truncate">
                  <UserIcon className="h-3.5 w-3.5 text-slate-500 shrink-0" />
                  {filters.userId ? (
                    <span className="truncate font-medium text-slate-900 dark:text-slate-100">
                      {selectedActor
                        ? `${selectedActor.username} (${localizeUserRole(selectedActor.role, lang)})`
                        : filters.userId}
                    </span>
                  ) : (
                    <span className="text-slate-500">
                      {isAr ? 'جميع المستخدمين' : 'Tous les utilisateurs'}
                    </span>
                  )}
                </span>
                <ChevronsUpDown className="h-3.5 w-3.5 opacity-60 shrink-0" />
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-[290px] p-2" align="start" dir={dir}>
              <div className="relative mb-2">
                <Search className="h-3.5 w-3.5 text-slate-400 absolute top-2.5 start-2.5" />
                <Input
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  placeholder={isAr ? 'ابحث باسم المستخدم أو المعرّف...' : 'Rechercher par nom ou ID...'}
                  className="h-8 ps-8 text-xs"
                />
              </div>
              <div className="max-h-56 overflow-y-auto space-y-0.5">
                <button
                  type="button"
                  onClick={() => {
                    onFiltersChange({ ...filters, userId: undefined, page: 1 });
                    setUserPickerOpen(false);
                    setUserSearch('');
                  }}
                  className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded text-xs transition-colors ${
                    !filters.userId
                      ? 'bg-blue-50 dark:bg-blue-950/50 text-[#2c5282] dark:text-blue-300 font-semibold'
                      : 'hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  <span>{isAr ? 'جميع المستخدمين' : 'Tous les utilisateurs'}</span>
                  {!filters.userId && <Check className="h-3.5 w-3.5" />}
                </button>

                {filteredActors.map((actor) => {
                  const isSelected = filters.userId === actor._id;
                  return (
                    <button
                      key={actor._id}
                      type="button"
                      onClick={() => {
                        onFiltersChange({ ...filters, userId: actor._id, page: 1 });
                        setUserPickerOpen(false);
                        setUserSearch('');
                      }}
                      className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded text-xs text-start transition-colors ${
                        isSelected
                          ? 'bg-blue-50 dark:bg-blue-950/50 text-[#2c5282] dark:text-blue-300 font-semibold'
                          : 'hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="truncate font-medium">{actor.username}</div>
                        {actor.role && (
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                            {localizeUserRole(actor.role, lang)}
                          </div>
                        )}
                      </div>
                      {isSelected && <Check className="h-3.5 w-3.5 shrink-0" />}
                    </button>
                  );
                })}

                {isRawObjectIdSearch && (
                  <button
                    type="button"
                    onClick={() => {
                      onFiltersChange({ ...filters, userId: userSearch.trim(), page: 1 });
                      setUserPickerOpen(false);
                      setUserSearch('');
                    }}
                    className="w-full flex items-center justify-between px-2.5 py-1.5 rounded text-xs bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200"
                  >
                    <span className="truncate font-mono">
                      {isAr ? `معرّف: ${userSearch.trim()}` : `ID : ${userSearch.trim()}`}
                    </span>
                  </button>
                )}

                {filteredActors.length === 0 && !isRawObjectIdSearch && (
                  <div className="px-2.5 py-3 text-center text-xs text-slate-500 dark:text-slate-400">
                    {isAr ? 'لا يوجد مستخدم مطابق' : 'Aucun utilisateur trouvé'}
                  </div>
                )}
              </div>
            </PopoverContent>
          </Popover>
        </div>

        {/* Action Buttons */}
        <div className="flex gap-2 pt-2">
          <Button onClick={onApplyFilters} className="flex-1 h-10 bg-[#2c5282] hover:bg-[#234269] text-white">
            <Filter className="h-4 w-4 me-2" />
            {isAr ? 'تطبيق المرشحات' : 'Appliquer'}
          </Button>
          <Button
            onClick={onResetFilters}
            variant="outline"
            aria-label={isAr ? 'إعادة تعيين المرشحات' : 'Réinitialiser les filtres'}
            title={isAr ? 'إعادة تعيين المرشحات' : 'Réinitialiser les filtres'}
            className="h-10 w-10 p-0"
          >
            <RotateCcw className="h-4 w-4" />
          </Button>
        </div>

        {/* Active filter chips */}
        {activeCount > 0 && (
          <div className="flex flex-wrap gap-1.5 pt-3 border-t border-slate-200/80 dark:border-slate-800">
            {filters.startDate && (
              <Badge variant="secondary" className="flex items-center gap-1 tabular-nums text-xs">
                {isAr ? 'من:' : 'Du:'} <bdi dir="ltr">{formatShortDate(filters.startDate)}</bdi>
                <button
                  type="button"
                  aria-label={isAr ? 'إزالة تاريخ البداية' : 'Retirer date début'}
                  onClick={() => onFiltersChange({ ...filters, startDate: undefined, page: 1 })}
                >
                  <X className="h-3 w-3" />
                </button>
              </Badge>
            )}
            {filters.endDate && (
              <Badge variant="secondary" className="flex items-center gap-1 tabular-nums text-xs">
                {isAr ? 'إلى:' : 'Au:'} <bdi dir="ltr">{formatShortDate(filters.endDate)}</bdi>
                <button
                  type="button"
                  aria-label={isAr ? 'إزالة تاريخ النهاية' : 'Retirer date fin'}
                  onClick={() => onFiltersChange({ ...filters, endDate: undefined, page: 1 })}
                >
                  <X className="h-3 w-3" />
                </button>
              </Badge>
            )}
            {filters.action && filters.action !== 'all' && (
              <Badge variant="secondary" className="flex items-center gap-1 text-xs">
                {isAr ? getAuditActionMeta(filters.action).labelAr : getAuditActionMeta(filters.action).labelFr}
                <button
                  type="button"
                  aria-label={isAr ? 'إزالة مرشح العملية' : 'Retirer filtre action'}
                  onClick={() => onFiltersChange({ ...filters, action: undefined, page: 1 })}
                >
                  <X className="h-3 w-3" />
                </button>
              </Badge>
            )}
            {filters.entityType && filters.entityType !== 'all' && (
              <Badge variant="secondary" className="flex items-center gap-1 text-xs">
                {isAr ? getAuditEntityMeta(filters.entityType).labelAr : getAuditEntityMeta(filters.entityType).labelFr}
                <button
                  type="button"
                  aria-label={isAr ? 'إزالة مرشح الكيان' : 'Retirer filtre entité'}
                  onClick={() => onFiltersChange({ ...filters, entityType: undefined, page: 1 })}
                >
                  <X className="h-3 w-3" />
                </button>
              </Badge>
            )}
            {filters.userId && (
              <Badge variant="secondary" className="flex items-center gap-1 text-xs">
                {selectedActor ? selectedActor.username : filters.userId.slice(-8)}
                <button
                  type="button"
                  aria-label={isAr ? 'إزالة مرشح المستخدم' : 'Retirer filtre utilisateur'}
                  onClick={() => onFiltersChange({ ...filters, userId: undefined, page: 1 })}
                >
                  <X className="h-3 w-3" />
                </button>
              </Badge>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
};

export default AuditFilters;
