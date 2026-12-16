import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, Link } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { getPersonnelList, deletePersonnel, getOrganizationSettings } from '@/services/hr/personnelApi';
import { getDepartments } from '@/services/departmentService';
import { Personnel, PersonnelFilters } from '@/types/hr';
import { Department } from '@/types';
import { useAuth } from '@/contexts/AuthContext';
import { useDirection } from '@/i18n/useDirection';
import { getErrorMessage } from '@/utils/errorMessages';
import { resolveFrontendAttendanceScope } from '@/utils/attendanceScope';
import PersonnelStatusBadge from '@/components/hr/PersonnelStatusBadge';
import PersonnelAvatar from '@/components/hr/PersonnelAvatar';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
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
import {
  Plus,
  Search,
  Eye,
  Edit,
  Trash2,
  Users,
  Building2,
  Briefcase,
  ChevronRight,
  ChevronLeft,
  X,
  RefreshCw,
  Key,
  CheckCircle,
  AlertCircle,
  Clock,
  CalendarDays,
} from 'lucide-react';
import { toast } from 'sonner';
import { InlineCreateUserModal } from '@/components/hr/InlineCreateUserModal';
import { TableSkeleton } from '@/components/ui/TableSkeleton';
import { EmptyState } from '@/components/ui/empty-state';

export const PersonnelListPage: React.FC = () => {
  const { t } = useTranslation();
  const { dir, isRTL } = useDirection();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { currentUser } = useAuth();

  // Filtres et pagination
  const [searchTerm, setSearchTerm] = useState('');
  const [statutFilter, setStatutFilter] = useState('ALL');
  const [departmentFilter, setDepartmentFilter] = useState('ALL');
  const [currentPage, setCurrentPage] = useState(1);
  const [limit, setLimit] = useState(10);

  // Modal de suppression
  const [personnelToDelete, setPersonnelToDelete] = useState<Personnel | null>(null);
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);

  // Modal de création rapide d'utilisateur pour une fiche Personnel
  const [selectedPersonnelForUser, setSelectedPersonnelForUser] = useState<Personnel | null>(null);
  const [showCreateUserModal, setShowCreateUserModal] = useState(false);

  // Récupération des paramètres de l'organisation pour vérifier le département RH
  const { data: orgSettings, isFetched: orgSettingsFetched } = useQuery({
    queryKey: ['organization-settings'],
    queryFn: getOrganizationSettings,
  });

  // Requête API pour les départements
  const { data: departments = [], isFetched: departmentsFetched } = useQuery<Department[]>({
    queryKey: ['departments'],
    queryFn: getDepartments,
  });

  const {
    isRHManager,
    allowAllOption,
    visibleDepartments,
    defaultDepartmentId,
  } = React.useMemo(
    () => resolveFrontendAttendanceScope(currentUser, departments, orgSettings ?? null),
    [currentUser, departments, orgSettings]
  );

  // Verrouiller le filtre départemental si l'utilisateur n'a pas l'accès multi-départements
  React.useEffect(() => {
    if (!orgSettingsFetched || !departmentsFetched) return;
    if (allowAllOption) return;
    const allowedIds = new Set(visibleDepartments.map((d) => String(d._id)));
    const isCurrentAllowed =
      departmentFilter !== 'ALL' &&
      (allowedIds.size === 0 || allowedIds.has(String(departmentFilter)));
    if (!isCurrentAllowed && defaultDepartmentId && defaultDepartmentId !== 'all') {
      setDepartmentFilter(defaultDepartmentId);
    }
  }, [orgSettingsFetched, departmentsFetched, allowAllOption, visibleDepartments, defaultDepartmentId, departmentFilter]);

  // Droits utilisateurs (Admin ou Responsable RH)
  const canAddPersonnel = currentUser?.role === 'Admin' || isRHManager;
  const canDeletePersonnel = currentUser?.role === 'Admin' || isRHManager;

  // Paramètres de la requête API Personnel
  const queryParams: PersonnelFilters = {
    page: currentPage,
    limit,
    ...(searchTerm.trim() ? { search: searchTerm.trim() } : {}),
    ...(statutFilter !== 'ALL' ? { statut: statutFilter } : {}),
    ...(departmentFilter !== 'ALL' ? { activeDepartment: departmentFilter } : {}),
  };

  // Requête API pour la liste du personnel
  const {
    data: responseData,
    isLoading,
    isError,
    isFetching,
    refetch,
  } = useQuery({
    queryKey: ['personnel', queryParams],
    queryFn: () => getPersonnelList(queryParams),
    refetchInterval: 60 * 1000, // 1 minute
    refetchIntervalInBackground: false,
  });

  const personnelList = responseData?.data || [];
  const pagination = responseData?.pagination || {
    page: 1,
    limit: 10,
    total: 0,
    pages: 1,
  };

  // Mutation de suppression
  const deleteMutation = useMutation({
    mutationFn: (id: string) => deletePersonnel(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['personnel'] });
      toast.success(t('personnel.toasts.deleteSuccess'));
      setShowDeleteDialog(false);
      setPersonnelToDelete(null);
    },
    onError: (error: unknown) => {
      toast.error(getErrorMessage(error, t('personnel.toasts.deleteError')));
    },
  });

  const handleDeleteConfirm = () => {
    if (personnelToDelete) {
      deleteMutation.mutate(personnelToDelete._id);
    }
  };

  const resetFilters = () => {
    setSearchTerm('');
    setStatutFilter('ALL');
    setDepartmentFilter('ALL');
    setCurrentPage(1);
  };

  const hasActiveFilters =
    searchTerm.trim() !== '' || statutFilter !== 'ALL' || departmentFilter !== 'ALL';

  const activeOnPageCount = personnelList.filter((p) => p.statut === 'actif').length;
  const linkedOnPageCount = personnelList.filter(
    (p) => p.userId && typeof p.userId === 'object' && !p.userId.isDeleted
  ).length;
  const awaitingAccountCount = personnelList.length - linkedOnPageCount;

  return (
    <div className="min-w-0 space-y-3.5 text-start" dir={dir}>
      {/* Unified Operational Panel: Compact KPI + Actions + Filters + Table + Pagination */}
      <div className="min-w-0 bg-white border border-slate-300 rounded-xl overflow-hidden shadow-xs">
        {/* Compact Single-Row KPI Strip + Primary Actions */}
        <div className="px-4 py-2.5 border-b border-slate-300 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-700 tabular-nums">
            <span className="inline-flex items-center gap-1.5 font-bold text-slate-800">
              <Users className="w-4 h-4 text-primary shrink-0" />
              <span>{isRTL ? 'قائمة الموظفين' : 'Personnel'}</span>
            </span>
            <span className="text-slate-300">|</span>
            <span>
              {isRTL ? 'الإجمالي:' : 'Total :'}{' '}
              <strong className="font-bold text-slate-900">{pagination.total}</strong>
            </span>
            <span className="text-slate-300">·</span>
            <span>
              {isRTL ? 'نشطون:' : 'Actifs :'}{' '}
              <strong className="font-bold text-emerald-700">{activeOnPageCount}</strong>
            </span>
            <span className="text-slate-300">·</span>
            <span>
              {isRTL ? 'بدون حساب:' : 'Sans compte :'}{' '}
              <strong className="font-bold text-amber-700">{awaitingAccountCount}</strong>
            </span>
            <span className="text-slate-300">·</span>
            <span>
              {isRTL ? 'المصالح:' : 'Départements :'}{' '}
              <strong className="font-bold text-slate-900">
                {allowAllOption ? departments.length : visibleDepartments.length}
              </strong>
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {hasActiveFilters && (
              <Button
                variant="ghost"
                size="sm"
                onClick={resetFilters}
                className="h-9 px-2.5 text-xs font-medium text-slate-600 hover:text-red-600 hover:bg-red-50 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <X className="w-3.5 h-3.5" />
                <span>{t('personnel.filters.reset')}</span>
              </Button>
            )}

            <Button
              variant="outline"
              size="sm"
              onClick={() => refetch()}
              disabled={isFetching}
              className="h-9 px-3 text-xs font-medium text-slate-700 border-slate-300 rounded-lg hover:bg-slate-50 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isFetching ? 'animate-spin' : ''}`} />
              <span>{t('common.refresh')}</span>
            </Button>

            {canAddPersonnel && (
              <Button
                size="sm"
                onClick={() => navigate('/dashboard/hr/personnel/new')}
                className="h-9 px-3.5 text-xs font-bold bg-primary hover:bg-primary-dark text-white rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" />
                <span>{t('personnel.actions.create')}</span>
              </Button>
            )}
          </div>
        </div>

        {/* Filter Inputs Row */}
        <div className="px-4 py-3 bg-slate-100 border-b border-slate-300 grid grid-cols-1 md:grid-cols-3 gap-3">
          {/* Recherche par nom, prénom ou CIN */}
          <div className="relative">
            <Search className="absolute start-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-700 pointer-events-none" />
            <Input
              value={searchTerm}
              onChange={(e) => {
                setSearchTerm(e.target.value);
                setCurrentPage(1);
              }}
              placeholder={t('personnel.filters.searchPlaceholder')}
              className="h-10 text-sm ps-10 pe-3 bg-white border-slate-300 text-slate-900 rounded-lg focus:border-primary focus:ring-1 focus:ring-primary"
            />
          </div>

          {/* Filtre par statut */}
          <div>
            <Select
              value={statutFilter}
              onValueChange={(val) => {
                setStatutFilter(val);
                setCurrentPage(1);
              }}
            >
              <SelectTrigger className="h-10 text-sm bg-white border-slate-300 text-slate-900 rounded-lg focus:border-primary focus:ring-1 focus:ring-primary">
                <SelectValue placeholder={t('personnel.filters.statusPlaceholder')} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL" className="text-sm py-2 font-medium">{t('personnel.filters.allStatuses')}</SelectItem>
                <SelectItem value="en_attente" className="text-sm py-2">{t('personnel.filters.statusPending')}</SelectItem>
                <SelectItem value="actif" className="text-sm py-2">{t('personnel.filters.statusActive')}</SelectItem>
                <SelectItem value="inactif" className="text-sm py-2">{t('personnel.filters.statusInactive')}</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {/* Filtre par département */}
          <div>
            <Select
              value={departmentFilter}
              onValueChange={(val) => {
                setDepartmentFilter(val);
                setCurrentPage(1);
              }}
            >
              <SelectTrigger className="h-10 text-sm bg-white border-slate-300 text-slate-900 rounded-lg focus:border-primary focus:ring-1 focus:ring-primary">
                <SelectValue placeholder={t('personnel.filters.departmentPlaceholder')} />
              </SelectTrigger>
              <SelectContent>
                {allowAllOption && (
                  <SelectItem value="ALL" className="text-sm py-2 font-medium">{t('personnel.filters.allDepartments')}</SelectItem>
                )}
                {(allowAllOption ? departments : visibleDepartments).map((dept) => (
                  <SelectItem key={dept._id} value={dept._id} className="text-sm py-2">
                    {dept.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        {/* Tableau des données */}
        <div className="w-full overflow-x-auto max-h-[70vh] overflow-y-auto custom-scrollbar">
          <Table className="w-full">
            <TableHeader className="sticky top-0 z-20 bg-slate-50 border-b border-slate-300">
              <TableRow className="hover:bg-transparent">
                <TableHead className="sticky start-0 z-30 bg-slate-50 text-start py-2 px-2.5 xl:py-3 xl:px-4 text-xs xl:text-sm font-bold text-slate-800 min-w-[180px] xl:min-w-[220px] border-e border-slate-300">
                  {t('personnel.table.fullName')}
                </TableHead>
                <TableHead className="text-start py-2 px-2.5 xl:py-3 xl:px-4 text-xs xl:text-sm font-bold text-slate-800 min-w-[110px] xl:min-w-[130px] whitespace-nowrap">
                  {t('personnel.table.cin')}
                </TableHead>
                <TableHead className="text-start py-2 px-2.5 xl:py-3 xl:px-4 text-xs xl:text-sm font-bold text-slate-800 min-w-[140px] xl:min-w-[180px]">
                  {t('personnel.table.position')}
                </TableHead>
                <TableHead className="text-start py-2 px-2.5 xl:py-3 xl:px-4 text-xs xl:text-sm font-bold text-slate-800 min-w-[140px] xl:min-w-[180px]">
                  {t('personnel.table.department')}
                </TableHead>
                <TableHead className="text-start py-2 px-2.5 xl:py-3 xl:px-4 text-xs xl:text-sm font-bold text-slate-800 min-w-[140px] xl:min-w-[180px]">
                  {t('personnel.table.status')}
                </TableHead>
                <TableHead className="sticky end-0 z-20 bg-slate-50 border-s border-slate-300 rtl:shadow-[4px_0_8px_-4px_rgba(15,23,42,0.12)] ltr:shadow-[-4px_0_8px_-4px_rgba(15,23,42,0.12)] text-center py-2 px-2.5 xl:py-3 xl:px-4 text-xs xl:text-sm font-bold text-slate-800 min-w-[145px] xl:min-w-[165px] whitespace-nowrap">
                  {t('common.actions')}
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableRow>
                  <TableCell colSpan={6} className="p-0">
                    <TableSkeleton columns={6} rows={8} />
                  </TableCell>
                </TableRow>
              ) : isError ? (
                <TableRow>
                  <TableCell colSpan={6} className="p-6">
                    <EmptyState
                      icon={<AlertCircle className="h-6 w-6 text-destructive" />}
                      title={t('personnel.error.title')}
                      description={t('personnel.error.description')}
                      className="border-red-200 bg-red-50"
                      action={
                        <Button
                          type="button"
                          onClick={() => refetch()}
                          className="h-11 px-5 bg-primary hover:bg-primary-dark text-white text-base font-semibold rounded inline-flex items-center gap-2"
                        >
                          <RefreshCw className="h-4 w-4" />
                          <span>{t('common.retry')}</span>
                        </Button>
                      }
                    />
                  </TableCell>
                </TableRow>
              ) : personnelList.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} className="p-6">
                    <EmptyState
                      icon={<Users className="h-6 w-6 text-primary" />}
                      title={t('personnel.empty.title')}
                      description={hasActiveFilters ? t('personnel.empty.filtered') : t('personnel.empty.start')}
                      className="border-0 bg-transparent py-4"
                      action={
                        hasActiveFilters ? (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={resetFilters}
                            className="h-11 border-border text-sm"
                          >
                            {t('personnel.filters.reset')}
                          </Button>
                        ) : undefined
                      }
                    />
                  </TableCell>
                </TableRow>
              ) : (
                personnelList.map((p) => {
                  const deptName = p.activeDepartment
                    ? typeof p.activeDepartment === 'object'
                      ? (p.activeDepartment as Department).name
                      : t('personnel.table.specificDept')
                    : '—';

                  const hasLinkedAccount = Boolean(
                    p.userId && typeof p.userId === 'object' && !p.userId.isDeleted
                  );

                  return (
                    <TableRow
                      key={p._id}
                      className="group border-b border-slate-300 hover:bg-slate-100 transition-colors"
                      style={{ minHeight: '64px' }}
                    >
                      {/* Nom complet */}
                      <TableCell className="sticky start-0 z-10 bg-white group-hover:bg-slate-100 py-2 px-2.5 xl:py-3 xl:px-4 font-bold text-foreground text-xs xl:text-sm border-e border-slate-300 transition-colors">
                        <div className="flex items-center gap-2.5">
                          <PersonnelAvatar
                            photo={p.photo}
                            nom={p.nom}
                            prenom={p.prenom}
                            size="sm"
                          />
                          <div className="min-w-0">
                            <Link
                              to={`/dashboard/hr/personnel/${p._id}/calendar`}
                              className="hover:text-primary hover:underline transition-colors truncate block"
                              title={isRTL ? 'فتح التقويم السنوي وتخطيط الإجازات' : 'Ouvrir le calendrier annuel'}
                            >
                              {p.nom} {p.prenom}
                            </Link>
                            {p.telephone && (
                              <div className="text-xs text-slate-700 font-normal tabular-nums" dir="ltr">
                                {p.telephone}
                              </div>
                            )}
                          </div>
                        </div>
                      </TableCell>

                      {/* CIN */}
                      <TableCell className="py-2 px-2.5 xl:py-3 xl:px-4 text-xs xl:text-sm font-mono tabular-nums text-slate-700 whitespace-nowrap">
                        {p.cin || '—'}
                      </TableCell>

                      {/* Poste */}
                      <TableCell className="py-2 px-2.5 xl:py-3 xl:px-4 text-xs xl:text-sm text-slate-800">
                        {p.poste ? (
                          <span className="flex items-center gap-1.5">
                            <Briefcase className="w-3.5 h-3.5 xl:w-4 xl:h-4 text-slate-700 shrink-0" />
                            <span>{p.poste}</span>
                          </span>
                        ) : (
                          '—'
                        )}
                      </TableCell>

                      {/* Département */}
                      <TableCell className="py-2 px-2.5 xl:py-3 xl:px-4 text-xs xl:text-sm text-slate-700">
                        {deptName !== '—' ? (
                          <span className="inline-flex items-center gap-1.5 text-slate-700">
                            <Building2 className="w-3.5 h-3.5 xl:w-4 xl:h-4 text-slate-700 shrink-0" />
                            <span>{deptName}</span>
                          </span>
                        ) : (
                          '—'
                        )}
                      </TableCell>

                      {/* Statut Badge + Compte utilisateur */}
                      <TableCell className="py-2 px-2.5 xl:py-3 xl:px-4">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <PersonnelStatusBadge statut={p.statut} />
                          {hasLinkedAccount ? (
                            <span
                              title={t('personnel.account.linkedActive')}
                              className="inline-flex items-center gap-1 px-2 py-0.5 bg-emerald-50 text-emerald-700 border border-emerald-300 rounded-full text-xs font-medium"
                            >
                              <CheckCircle className="w-3 h-3 text-emerald-600 shrink-0" />
                              <span>{t('personnel.account.linkedBadge')}</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-slate-100 text-slate-700 border border-slate-300 rounded-full text-xs font-medium">
                              <Clock className="w-3 h-3 shrink-0" />
                              <span>{isRTL ? 'بدون حساب' : 'Sans compte'}</span>
                            </span>
                          )}
                        </div>
                      </TableCell>

                      {/* Actions */}
                      <TableCell className="sticky end-0 z-10 bg-white group-hover:bg-slate-100 border-s border-slate-300 rtl:shadow-[4px_0_8px_-4px_rgba(15,23,42,0.12)] ltr:shadow-[-4px_0_8px_-4px_rgba(15,23,42,0.12)] py-2 px-2.5 xl:py-3 xl:px-4 text-center transition-colors">
                        <div className="flex items-center justify-center gap-1">
                          {/* التقويم السنوي والإجازات */}
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => navigate(`/dashboard/hr/personnel/${p._id}/calendar`)}
                            title={isRTL ? 'التقويم السنوي والإجازات' : 'Calendrier annuel & congés'}
                            aria-label={isRTL ? 'التقويم السنوي والإجازات' : 'Calendrier annuel & congés'}
                            className="h-8 w-8 xl:h-9 xl:w-9 p-0 text-primary hover:text-primary-dark hover:bg-sky-50/90 rounded-lg shrink-0"
                          >
                            <CalendarDays className="w-3.5 h-3.5 xl:w-4 xl:h-4" />
                          </Button>

                          {/* Voir détail */}
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => navigate(`/dashboard/hr/personnel/${p._id}`)}
                            title={t('personnel.actions.viewTooltip')}
                            aria-label={t('personnel.actions.viewTooltip')}
                            className="h-8 w-8 xl:h-9 xl:w-9 p-0 text-slate-600 hover:text-primary hover:bg-blue-50 rounded-lg shrink-0"
                          >
                            <Eye className="w-3.5 h-3.5 xl:w-4 xl:h-4" />
                          </Button>

                          {/* Éditer */}
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => navigate(`/dashboard/hr/personnel/${p._id}/edit`)}
                            title={t('personnel.actions.editTooltip')}
                            aria-label={t('personnel.actions.editTooltip')}
                            className="h-8 w-8 xl:h-9 xl:w-9 p-0 text-slate-600 hover:text-amber-600 hover:bg-amber-50 rounded-lg shrink-0"
                          >
                            <Edit className="w-3.5 h-3.5 xl:w-4 xl:h-4" />
                          </Button>

                          {/* Création rapide de compte utilisateur (Admin uniquement si non lié) */}
                          {!hasLinkedAccount && currentUser?.role === 'Admin' && (
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => {
                                setSelectedPersonnelForUser(p);
                                setShowCreateUserModal(true);
                              }}
                              title={t('personnel.account.createAccountTooltip')}
                              aria-label={t('personnel.account.createAccountAria')}
                              className="h-8 w-8 xl:h-9 xl:w-9 p-0 text-primary hover:bg-blue-50 border border-blue-300 rounded-lg shrink-0"
                            >
                              <Key className="w-3.5 h-3.5 xl:w-4 xl:h-4 text-primary" />
                            </Button>
                          )}

                          {/* Supprimer (si Admin ou Responsable RH et statut !== actif) */}
                          {canDeletePersonnel && (
                            <Button
                              variant="ghost"
                              size="sm"
                              disabled={p.statut === 'actif'}
                              onClick={() => {
                                setPersonnelToDelete(p);
                                setShowDeleteDialog(true);
                              }}
                              title={
                                p.statut === 'actif'
                                  ? t('personnel.actions.cannotDeleteActive')
                                  : t('personnel.actions.deleteTooltip')
                              }
                              aria-label={
                                p.statut === 'actif'
                                  ? t('personnel.actions.cannotDeleteActive')
                                  : t('personnel.actions.deleteTooltip')
                              }
                              className={`h-8 w-8 xl:h-9 xl:w-9 p-0 rounded-lg shrink-0 ${
                                p.statut === 'actif'
                                  ? 'text-slate-300 cursor-not-allowed'
                                  : 'text-slate-600 hover:text-red-600 hover:bg-red-50'
                              }`}
                            >
                              <Trash2 className="w-3.5 h-3.5 xl:w-4 xl:h-4" />
                            </Button>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </div>

        {/* 4. Pagination */}
        <div className="border-t border-slate-200 bg-slate-100 px-4 py-3 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-3 text-sm text-slate-600 tabular-nums">
            <span>
              {t('personnel.pagination.totalResultsPrefix')} <strong className="text-foreground tabular-nums">{pagination.total}</strong> {t('personnel.pagination.employeeCount')}
            </span>
            <span>•</span>
            <div className="flex items-center gap-2">
              <span>{t('personnel.pagination.perPage')}</span>
              <Select
                value={String(limit)}
                onValueChange={(val) => {
                  setLimit(Number(val));
                  setCurrentPage(1);
                }}
              >
                <SelectTrigger className="h-11 w-20 text-sm bg-white border-slate-300 rounded-lg tabular-nums">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="10">10</SelectItem>
                  <SelectItem value="20">20</SelectItem>
                  <SelectItem value="50">50</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-sm text-slate-600 me-2 tabular-nums">
              {t('personnel.pagination.pageInfo', { current: pagination.page, total: pagination.pages || 1 })}
            </span>

            <Button
              variant="outline"
              size="sm"
              disabled={currentPage <= 1 || isLoading}
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              className="h-11 px-3 border-slate-300 text-slate-700 rounded-lg hover:bg-white flex items-center gap-1"
            >
              {isRTL ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
              <span>{t('common.previous')}</span>
            </Button>

            <Button
              variant="outline"
              size="sm"
              disabled={currentPage >= pagination.pages || isLoading}
              onClick={() => setCurrentPage((p) => Math.min(pagination.pages, p + 1))}
              className="h-11 px-3 border-slate-300 text-slate-700 rounded-lg hover:bg-white flex items-center gap-1"
            >
              <span>{t('common.next')}</span>
              {isRTL ? <ChevronLeft className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
            </Button>
          </div>
        </div>
      </div>

      {/* Modal de confirmation de suppression */}
      <AlertDialog open={showDeleteDialog} onOpenChange={setShowDeleteDialog}>
        <AlertDialogContent
          className="text-start rounded-xl bg-white border-slate-300 text-slate-900 shadow-lg"
          dir={dir}
        >
          <AlertDialogHeader>
            <AlertDialogTitle className="text-xl font-bold text-red-600">
              {t('personnel.delete.title')}
            </AlertDialogTitle>
            <AlertDialogDescription className="text-base text-slate-700 mt-2">
              {t('personnel.delete.description', {
                name: `${personnelToDelete?.nom || ''} ${personnelToDelete?.prenom || ''}`.trim(),
                cin: personnelToDelete?.cin ? ` (CIN: ${personnelToDelete.cin})` : ''
              })}
              <br />
              {t('personnel.delete.warning')}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="flex gap-3 justify-end mt-4">
            <AlertDialogCancel
              disabled={deleteMutation.isPending}
              className="h-11 px-4 rounded-lg text-slate-700 border-slate-300 hover:bg-slate-100"
            >
              {t('common.cancel')}
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDeleteConfirm}
              disabled={deleteMutation.isPending}
              className="h-11 px-5 rounded-lg bg-red-600 hover:bg-red-700 text-white font-bold"
            >
              {deleteMutation.isPending ? t('personnel.delete.deleting') : t('personnel.delete.confirmButton')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Modal de création rapide d'utilisateur pour la fiche Personnel */}
      <InlineCreateUserModal
        isOpen={showCreateUserModal}
        onClose={() => {
          setShowCreateUserModal(false);
          setSelectedPersonnelForUser(null);
        }}
        personnel={selectedPersonnelForUser}
        departments={departments}
        orgSettings={orgSettings || null}
      />
    </div>
  );
};

export default PersonnelListPage;
