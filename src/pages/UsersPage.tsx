import React, { useState, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { getUsers, deleteUser, deactivateUser, restoreUser, permanentDeleteUser, unlockUser } from '@/services/userService';
import { getDepartments } from '@/services/departmentService';
import { getOrganizationSettings } from '@/services/hr/personnelApi';
import { isRHManagerUser } from '@/utils/attendanceScope';
import { 
  Table, 
  TableBody, 
  TableCell, 
  TableHead, 
  TableHeader, 
  TableRow 
} from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { 
  Plus, 
  Edit, 
  Trash2, 
  ToggleLeft, 
  ToggleRight, 
  RefreshCw, 
  RotateCcw,
  Eye,
  EyeOff,
  Key, 
  Users, 
  Search, 
  Filter, 
  X, 
  ChevronRight, 
  ChevronLeft,
  ChevronUp,
  ChevronDown,
  ChevronsUpDown,
  Shield,
  Building,
  UserCheck,
  UserX,
  MoreHorizontal,
  Loader2,
  AlertCircle,
  Lock,
  Unlock
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { getPaginationItems } from '@/utils/pagination';
import { User, Department } from '@/types';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { toast } from 'sonner';
import { formatLongDate } from '@/utils/formatDate';
import ChangePasswordDialog from '@/components/users/ChangePasswordDialog';
import { useLocalStorageState } from '@/hooks/useLocalStorageState';
import { TableSkeleton } from '@/components/ui/TableSkeleton';
import { EmptyState } from '@/components/ui/empty-state';

const UsersPage: React.FC = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { currentUser } = useAuth();
  const isAdmin = currentUser?.role === 'Admin';

  const { data: orgSettings } = useQuery({
    queryKey: ['organization-settings'],
    queryFn: getOrganizationSettings,
    staleTime: 5 * 60 * 1000,
    enabled: currentUser?.role === 'AdminDepartment',
  });
  const isRHManager = isRHManagerUser(currentUser, orgSettings);
  const canManageUsers = isAdmin || isRHManager;
  
  // Dialog states
  const [userToDelete, setUserToDelete] = useState<string | null>(null);
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const [userToPermanentDelete, setUserToPermanentDelete] = useState<string | null>(null);
  const [showPermanentDeleteDialog, setShowPermanentDeleteDialog] = useState(false);
  const [passwordDialogUser, setPasswordDialogUser] = useState<User | null>(null);
  const [showDeleted, setShowDeleted] = useState(false);

  // Filter & Search states with persistence
  const [searchTerm, setSearchTerm] = useState('');
  const [roleFilter, setRoleFilter] = useLocalStorageState<string>('users_roleFilter', 'ALL');
  const [departmentFilter, setDepartmentFilter] = useLocalStorageState<string>('users_departmentFilter', 'ALL');
  const [statusFilter, setStatusFilter] = useLocalStorageState<string>('users_statusFilter', 'ALL');
  const [sortField, setSortField] = useLocalStorageState<string>('users_sortField', 'createdAt');
  const [sortDirection, setSortDirection] = useLocalStorageState<'asc' | 'desc'>('users_sortDirection', 'desc');

  const handleSort = (field: string) => {
    if (sortField === field) {
      setSortDirection(prev => prev === 'asc' ? 'desc' : 'asc');
    } else {
      setSortField(field);
      setSortDirection('asc');
    }
  };

  // Pagination state
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 10;

  const includeDeleted = canManageUsers && showDeleted;
  
  // Data queries
  const { data: users = [], isLoading, isError, refetch } = useQuery<User[]>({
    queryKey: ['users', includeDeleted],
    queryFn: () => getUsers({ includeDeleted }),
    refetchInterval: 30000,
    refetchOnWindowFocus: true,
  });

  const { data: departments = [] } = useQuery<Department[]>({
    queryKey: ['departments'],
    queryFn: getDepartments,
    refetchInterval: 60000,
  });

  // Mutations
  const deleteMutation = useMutation({
    mutationFn: deleteUser,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['users'] });
      queryClient.invalidateQueries({ queryKey: ['organization-chart'] });
      toast.success(t('users.delete.success'));
      setShowDeleteDialog(false);
      setUserToDelete(null);
    },
    onError: (error: unknown) => {
      console.error('Error deleting user:', error);
      const errData =
        error && typeof error === 'object' && 'response' in error
          ? (error as { response?: { data?: { message?: string; error?: string } } }).response?.data
          : undefined;
      const errorMsg =
        errData?.message ||
        errData?.error ||
        t('users.delete.error') ||
        'Erreur lors de la suppression';
      toast.error(errorMsg);
      setShowDeleteDialog(false);
      setUserToDelete(null);
    }
  });

  const restoreMutation = useMutation({
    mutationFn: restoreUser,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['users'] });
      queryClient.invalidateQueries({ queryKey: ['organization-chart'] });
      toast.success(t('users.restore.success', 'Utilisateur restauré avec succès'));
    },
    onError: (error: unknown) => {
      console.error('Error restoring user:', error);
      const errData =
        error && typeof error === 'object' && 'response' in error
          ? (error as { response?: { data?: { message?: string; error?: string } } }).response?.data
          : undefined;
      toast.error(
        errData?.message ||
          errData?.error ||
          t('users.restore.error', "Échec de la restauration de l'utilisateur")
      );
    }
  });

  const permanentDeleteMutation = useMutation({
    mutationFn: permanentDeleteUser,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['users'] });
      queryClient.invalidateQueries({ queryKey: ['organization-chart'] });
      toast.success(
        t('users.permanentDelete.success', 'Utilisateur supprimé définitivement avec succès')
      );
      setShowPermanentDeleteDialog(false);
      setUserToPermanentDelete(null);
    },
    onError: (error: unknown) => {
      console.error('Error permanently deleting user:', error);
      const errData =
        error && typeof error === 'object' && 'response' in error
          ? (error as { response?: { data?: { message?: string; error?: string } } }).response?.data
          : undefined;
      toast.error(
        errData?.message ||
          errData?.error ||
          t('users.permanentDelete.error', 'Erreur lors de la suppression définitive')
      );
      setShowPermanentDeleteDialog(false);
      setUserToPermanentDelete(null);
    }
  });

  const toggleActivationMutation = useMutation({
    mutationFn: ({ id, isActive }: { id: string, isActive: boolean }) => 
      deactivateUser(id, isActive),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['users'] });
      queryClient.invalidateQueries({ queryKey: ['organization-chart'] });
      toast.success(t('users.status.updateSuccess'));
    },
    onError: (error: unknown) => {
      console.error('Error updating user status:', error);
      const errorMsg = error && typeof error === 'object' && 'response' in error && (error as { response?: { data?: { error?: string } } }).response?.data?.error
        ? (error as { response?: { data?: { error?: string } } }).response!.data!.error!
        : t('users.status.updateError');
      toast.error(errorMsg);
    }
  });

  const unlockMutation = useMutation({
    mutationFn: unlockUser,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['users'] });
      toast.success(t('users.unlock.success'));
    },
    onError: (error: unknown) => {
      console.error('Error unlocking user:', error);
      const errData =
        error && typeof error === 'object' && 'response' in error
          ? (error as { response?: { data?: { message?: string; error?: string } } }).response?.data
          : undefined;
      toast.error(errData?.message || errData?.error || t('users.unlock.error'));
    },
  });

  const isUserLocked = (user: User): boolean => {
    if (user.isDeleted || !user.lockUntil) return false;
    const lockTime = new Date(user.lockUntil).getTime();
    return Number.isFinite(lockTime) && lockTime > Date.now();
  };

  const handleDeleteClick = (id: string) => {
    setUserToDelete(id);
    setShowDeleteDialog(true);
  };

  const handleDeleteConfirm = () => {
    if (userToDelete) {
      deleteMutation.mutate(userToDelete);
    }
  };

  const handlePermanentDeleteClick = (id: string) => {
    setUserToPermanentDelete(id);
    setShowPermanentDeleteDialog(true);
  };

  const handlePermanentDeleteConfirm = () => {
    if (userToPermanentDelete) {
      permanentDeleteMutation.mutate(userToPermanentDelete);
    }
  };

  const handleToggleActivation = (user: User) => {
    toggleActivationMutation.mutate({
      id: user._id,
      isActive: !user.isActive
    });
  };

  const handleManualRefresh = () => {
    refetch();
    toast.success(t('users.refresh.success'));
  };

  const handlePasswordChange = (user: User) => {
    setPasswordDialogUser(user);
  };

  const canEditUser = (user: User) => {
    return isAdmin || (isRHManager && user.role !== 'Admin');
  };

  const canMutateTargetStatusOrDelete = (user: User) => {
    return isAdmin || (isRHManager && user.role !== 'Admin' && user.role !== 'Director');
  };

  const getPhotoUrl = (photoPath: string) => {
    if (!photoPath) return '';
    if (photoPath.startsWith('http')) return photoPath;
    const baseUrl = import.meta.env.VITE_API_URL || '';
    const cleanPath = photoPath.startsWith('/') ? photoPath : `/${photoPath}`;
    return `${baseUrl}${cleanPath}`;
  };

  // Metrics summary (compute on non-deleted accounts)
  const metrics = useMemo(() => {
    const activeAccounts = users.filter(u => !u.isDeleted);
    const total = activeAccounts.length;
    const active = activeAccounts.filter(u => u.isActive).length;
    const inactive = total - active;
    const admins = activeAccounts.filter(u => u.role === 'Admin' || u.role === 'Director').length;
    return { total, active, inactive, admins };
  }, [users]);

  // Filtered & Searched Users
  const filteredUsers = useMemo(() => {
    return users.filter(user => {
      // Search term
      if (searchTerm.trim()) {
        const query = searchTerm.trim().toLowerCase();
        const matchesName = user.username.toLowerCase().includes(query);
        if (!matchesName) return false;
      }

      // Role filter
      if (roleFilter !== 'ALL') {
        if (user.role !== roleFilter) return false;
      }

      // Department filter
      if (departmentFilter !== 'ALL') {
        const inDept = user.departments?.some(d => d._id === departmentFilter);
        if (!inDept) return false;
      }

      // Status filter
      if (statusFilter === 'ACTIVE' && !user.isActive) return false;
      if (statusFilter === 'INACTIVE' && user.isActive) return false;
      if (statusFilter === 'LOCKED' && !isUserLocked(user)) return false;

      return true;
    });
  }, [users, searchTerm, roleFilter, departmentFilter, statusFilter]);

  // Sort users after filtering
  const sortedUsers = useMemo(() => {
    return [...filteredUsers].sort((a, b) => {
      let valA: string | number = '';
      let valB: string | number = '';

      if (sortField === 'username') {
        valA = a.username.toLowerCase();
        valB = b.username.toLowerCase();
      } else if (sortField === 'role') {
        valA = a.role.toLowerCase();
        valB = b.role.toLowerCase();
      } else if (sortField === 'departments') {
        valA = (a.departments?.map(d => d.name).join(', ') || '').toLowerCase();
        valB = (b.departments?.map(d => d.name).join(', ') || '').toLowerCase();
      } else if (sortField === 'createdAt') {
        valA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
        valB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
      } else if (sortField === 'isActive') {
        valA = a.isActive ? 1 : 0;
        valB = b.isActive ? 1 : 0;
      }

      if (valA < valB) return sortDirection === 'asc' ? -1 : 1;
      if (valA > valB) return sortDirection === 'asc' ? 1 : -1;
      return 0;
    });
  }, [filteredUsers, sortField, sortDirection]);

  // Pagination calculation
  const totalPages = Math.max(1, Math.ceil(sortedUsers.length / itemsPerPage));
  const paginatedUsers = useMemo(() => {
    const start = (currentPage - 1) * itemsPerPage;
    return sortedUsers.slice(start, start + itemsPerPage);
  }, [sortedUsers, currentPage, itemsPerPage]);

  const hasActiveFilters = searchTerm !== '' || roleFilter !== 'ALL' || departmentFilter !== 'ALL' || statusFilter !== 'ALL';

  const resetFilters = () => {
    setSearchTerm('');
    setRoleFilter('ALL');
    setDepartmentFilter('ALL');
    setStatusFilter('ALL');
    setCurrentPage(1);
  };

  if (isLoading) {
    return (
      <div className="w-full max-w-[1200px] mx-auto p-4 sm:p-6 lg:p-8">
        <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-lg shadow-sm overflow-hidden">
          <TableSkeleton columns={7} rows={8} />
        </div>
      </div>
    );
  }

  return (
    <div className="w-full max-w-[1200px] mx-auto p-4 sm:p-6 lg:p-8 space-y-6">
      {/* 1. Header Section */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-4 border-b border-slate-200/80 dark:border-slate-800">
        <div>
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-lg bg-[#2c5282]/10 dark:bg-blue-950/60 text-[#2c5282] dark:text-blue-300 flex items-center justify-center shrink-0 border border-blue-200/60 dark:border-blue-800/60">
              <Users className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-2xl sm:text-3xl font-bold text-[#1a202c] dark:text-slate-100">{t('users.page.title')}</h1>
              <p className="text-base text-slate-600 dark:text-slate-300 mt-0.5">
                {t('users.page.subtitle')}
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Button 
            variant="outline" 
            onClick={handleManualRefresh}
            className="h-11 px-4 bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700 hover:border-[#FFCB56] hover:bg-amber-50/40 dark:hover:bg-slate-800 text-base font-medium rounded-lg text-[#1a202c] dark:text-slate-100 flex items-center gap-2 transition-colors"
          >
            <RefreshCw className="h-4 w-4 text-[#2c5282] dark:text-blue-300" />
            <span>{t('common.refresh')}</span>
          </Button>

          {canManageUsers && (
            <Button 
              onClick={() => navigate('/dashboard/admin/users/create')} 
              className="h-11 px-6 bg-[#2c5282] hover:bg-[#234269] text-white text-base font-bold rounded-lg shadow-sm flex items-center gap-2"
            >
              <Plus className="h-5 w-5" />
              <span>{t('users.create.title')}</span>
            </Button>
          )}
        </div>
      </div>

      {isError ? (
        <EmptyState
          icon={<AlertCircle className="h-6 w-6 text-[#b91c1c]" />}
          title={t('users.error.title')}
          description={t('users.error.description')}
          className="border-red-200 bg-red-50/40"
          action={
            <Button
              type="button"
              onClick={() => refetch()}
              className="h-11 px-5 bg-[#2c5282] hover:bg-[#1e3a5f] text-white text-base font-semibold rounded-lg inline-flex items-center gap-2"
            >
              <RefreshCw className="h-4 w-4" />
              <span>{t('common.retry')}</span>
            </Button>
          }
        />
      ) : (
        <>
      {/* Metric Summary Indicators (Calm AdminLTE Cards, no gradients) */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-lg p-5 sm:p-6 shadow-sm flex items-center justify-between">
          <div>
            <span className="text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-300 block">{t('users.metrics.total')}</span>
            <span className="text-xl sm:text-2xl font-bold text-[#1a202c] dark:text-slate-100 mt-1 block tabular-nums">{metrics.total}</span>
          </div>
          <div className="w-10 h-10 rounded-lg bg-[#2c5282]/10 dark:bg-blue-950/60 text-[#2c5282] dark:text-blue-300 flex items-center justify-center shrink-0">
            <Users className="h-5 w-5" />
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-lg p-5 sm:p-6 shadow-sm flex items-center justify-between">
          <div>
            <span className="text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-300 block">{t('users.metrics.active')}</span>
            <span className="text-xl sm:text-2xl font-bold text-emerald-700 dark:text-emerald-400 mt-1 block tabular-nums">{metrics.active}</span>
          </div>
          <div className="w-10 h-10 rounded-lg bg-emerald-50/90 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-300 flex items-center justify-center shrink-0 border border-emerald-200/80 dark:border-emerald-800/70">
            <UserCheck className="h-5 w-5" />
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-lg p-5 sm:p-6 shadow-sm flex items-center justify-between">
          <div>
            <span className="text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-300 block">{t('users.metrics.inactive')}</span>
            <span className="text-xl sm:text-2xl font-bold text-red-600 dark:text-red-400 mt-1 block tabular-nums">{metrics.inactive}</span>
          </div>
          <div className="w-10 h-10 rounded-lg bg-red-50/90 dark:bg-red-950/50 text-red-600 dark:text-red-300 flex items-center justify-center shrink-0 border border-red-200/80 dark:border-red-800/70">
            <UserX className="h-5 w-5" />
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-lg p-5 sm:p-6 shadow-sm flex items-center justify-between">
          <div>
            <span className="text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-300 block">{t('users.metrics.admins')}</span>
            <span className="text-xl sm:text-2xl font-bold text-[#1a202c] dark:text-slate-100 mt-1 block tabular-nums">{metrics.admins}</span>
          </div>
          {/* Gold indicator with dark text/icon */}
          <div className="w-10 h-10 rounded-lg bg-[#FFCB56] text-[#1a202c] flex items-center justify-center shrink-0 border border-[#e2be40]">
            <Shield className="h-5 w-5" />
          </div>
        </div>
      </div>

      {/* 2. Filters & Search Section */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-lg p-6 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-base font-bold text-[#1a202c] dark:text-slate-100">
            <Filter className="h-5 w-5 text-[#2c5282] dark:text-blue-300" />
            <span>{t('users.filters.title')}</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {canManageUsers && (
              <Button
                type="button"
                variant={showDeleted ? 'default' : 'outline'}
                size="sm"
                onClick={() => {
                  setShowDeleted(prev => !prev);
                  setCurrentPage(1);
                }}
                aria-pressed={showDeleted}
                className={`h-11 px-3.5 text-sm font-semibold rounded-lg flex items-center gap-2 transition-colors ${
                  showDeleted
                    ? 'bg-red-600 hover:bg-red-700 text-white border-red-600'
                    : 'border-slate-300 dark:border-slate-700 text-[#2d3748] dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                {showDeleted ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                <span>{t('users.filters.showDeleted', 'Afficher les utilisateurs supprimés')}</span>
              </Button>
            )}
            {hasActiveFilters && (
              <Button
                variant="ghost"
                size="sm"
                onClick={resetFilters}
                className="h-11 px-3 text-sm font-medium text-gray-600 hover:text-red-600 hover:bg-red-50 rounded flex items-center gap-1.5"
              >
                <X className="h-4 w-4" />
                <span>{t('users.filters.reset')}</span>
              </Button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {/* Search by username */}
          <div className="relative">
            <Search className="absolute right-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-700 dark:text-slate-300 pointer-events-none" />
            <Input 
              placeholder={t('users.filters.searchPlaceholder')}
              value={searchTerm}
              onChange={(e) => {
                setSearchTerm(e.target.value);
                setCurrentPage(1);
              }}
              className="h-11 text-base pr-10 pl-3 bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:border-[#2c5282] focus:ring-1 focus:ring-[#2c5282]"
            />
          </div>

          {/* Role Filter */}
          <div>
            <Select 
              value={roleFilter} 
              onValueChange={(val) => {
                setRoleFilter(val);
                setCurrentPage(1);
              }}
            >
              <SelectTrigger className="h-11 text-base bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:border-[#2c5282] focus:ring-1 focus:ring-[#2c5282]">
                <SelectValue placeholder={t('users.filters.byRole')} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL" className="text-base py-2 font-medium">{t('users.filters.allRoles')}</SelectItem>
                <SelectItem value="Director" className="text-base py-2">{t('users.role.director')}</SelectItem>
                <SelectItem value="Admin" className="text-base py-2">{t('users.role.admin')}</SelectItem>
                <SelectItem value="AdminDepartment" className="text-base py-2">{t('users.role.adminDepartment')}</SelectItem>
                <SelectItem value="AdminTuningDesk" className="text-base py-2">{t('users.role.adminTuningDesk')}</SelectItem>
                <SelectItem value="User" className="text-base py-2">{t('users.role.user')}</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {/* Department Filter */}
          <div>
            <Select 
              value={departmentFilter} 
              onValueChange={(val) => {
                setDepartmentFilter(val);
                setCurrentPage(1);
              }}
            >
              <SelectTrigger className="h-11 text-base bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:border-[#2c5282] focus:ring-1 focus:ring-[#2c5282]">
                <SelectValue placeholder={t('users.filters.byDepartment')} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL" className="text-base py-2 font-medium">{t('users.filters.allDepartments')}</SelectItem>
                {departments.map(dept => (
                  <SelectItem key={dept._id} value={dept._id} className="text-base py-2">
                    {dept.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Status Filter */}
          <div>
            <Select 
              value={statusFilter} 
              onValueChange={(val) => {
                setStatusFilter(val);
                setCurrentPage(1);
              }}
            >
              <SelectTrigger className="h-11 text-base bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:border-[#2c5282] focus:ring-1 focus:ring-[#2c5282]">
                <SelectValue placeholder={t('users.filters.byStatus')} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL" className="text-base py-2 font-medium">{t('users.filters.allStatuses')}</SelectItem>
                <SelectItem value="ACTIVE" className="text-base py-2">{t('users.filters.activeOnly')}</SelectItem>
                <SelectItem value="INACTIVE" className="text-base py-2">{t('users.filters.inactiveOnly')}</SelectItem>
                <SelectItem value="LOCKED" className="text-base py-2">{t('users.filters.lockedOnly')}</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
      </div>

      {/* 3. Table Section */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-lg shadow-sm overflow-hidden">
        <div className="overflow-x-auto custom-scrollbar">
          <Table className="w-full">
            <TableHeader className="bg-slate-50/90 dark:bg-slate-800/70 border-b border-slate-200/80 dark:border-slate-800">
              <TableRow className="hover:bg-transparent">
                <TableHead className="text-start py-3 px-4 text-sm font-bold text-slate-800 dark:text-slate-200 w-16">{t('users.table.photo')}</TableHead>
                <TableHead
                  aria-sort={sortField === 'username' ? (sortDirection === 'asc' ? 'ascending' : 'descending') : 'none'}
                  className="p-0 text-start text-sm font-bold text-slate-800 dark:text-slate-200 min-w-[160px]"
                >
                  <button
                    type="button"
                    onClick={() => handleSort('username')}
                    className="w-full min-h-[44px] py-3 px-4 flex items-center gap-1.5 font-bold text-sm text-start hover:bg-slate-100/80 dark:hover:bg-slate-700/60 select-none transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2c5282] focus-visible:ring-inset"
                  >
                    <span>{t('users.table.username')}</span>
                    {sortField === 'username' && sortDirection === 'asc' && <ChevronUp className="w-4 h-4 text-[#2c5282] dark:text-blue-300" />}
                    {sortField === 'username' && sortDirection === 'desc' && <ChevronDown className="w-4 h-4 text-[#2c5282] dark:text-blue-300" />}
                    {sortField !== 'username' && <ChevronsUpDown className="w-4 h-4 text-slate-300 dark:text-slate-600" />}
                  </button>
                </TableHead>
                <TableHead
                  aria-sort={sortField === 'role' ? (sortDirection === 'asc' ? 'ascending' : 'descending') : 'none'}
                  className="p-0 text-start text-sm font-bold text-slate-800 dark:text-slate-200 min-w-[130px]"
                >
                  <button
                    type="button"
                    onClick={() => handleSort('role')}
                    className="w-full min-h-[44px] py-3 px-4 flex items-center gap-1.5 font-bold text-sm text-start hover:bg-slate-100/80 dark:hover:bg-slate-700/60 select-none transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2c5282] focus-visible:ring-inset"
                  >
                    <span>{t('users.table.role')}</span>
                    {sortField === 'role' && sortDirection === 'asc' && <ChevronUp className="w-4 h-4 text-[#2c5282] dark:text-blue-300" />}
                    {sortField === 'role' && sortDirection === 'desc' && <ChevronDown className="w-4 h-4 text-[#2c5282] dark:text-blue-300" />}
                    {sortField !== 'role' && <ChevronsUpDown className="w-4 h-4 text-slate-300 dark:text-slate-600" />}
                  </button>
                </TableHead>
                <TableHead
                  aria-sort={sortField === 'departments' ? (sortDirection === 'asc' ? 'ascending' : 'descending') : 'none'}
                  className="p-0 text-start text-sm font-bold text-slate-800 dark:text-slate-200 min-w-[180px]"
                >
                  <button
                    type="button"
                    onClick={() => handleSort('departments')}
                    className="w-full min-h-[44px] py-3 px-4 flex items-center gap-1.5 font-bold text-sm text-start hover:bg-slate-100/80 dark:hover:bg-slate-700/60 select-none transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2c5282] focus-visible:ring-inset"
                  >
                    <span>{t('users.table.departments')}</span>
                    {sortField === 'departments' && sortDirection === 'asc' && <ChevronUp className="w-4 h-4 text-[#2c5282] dark:text-blue-300" />}
                    {sortField === 'departments' && sortDirection === 'desc' && <ChevronDown className="w-4 h-4 text-[#2c5282] dark:text-blue-300" />}
                    {sortField !== 'departments' && <ChevronsUpDown className="w-4 h-4 text-slate-300 dark:text-slate-600" />}
                  </button>
                </TableHead>
                <TableHead
                  aria-sort={sortField === 'createdAt' ? (sortDirection === 'asc' ? 'ascending' : 'descending') : 'none'}
                  className="p-0 text-start text-sm font-bold text-slate-800 dark:text-slate-200 min-w-[140px]"
                >
                  <button
                    type="button"
                    onClick={() => handleSort('createdAt')}
                    className="w-full min-h-[44px] py-3 px-4 flex items-center gap-1.5 font-bold text-sm text-start hover:bg-slate-100/80 dark:hover:bg-slate-700/60 select-none transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2c5282] focus-visible:ring-inset"
                  >
                    <span>{t('users.table.createdAt')}</span>
                    {sortField === 'createdAt' && sortDirection === 'asc' && <ChevronUp className="w-4 h-4 text-[#2c5282] dark:text-blue-300" />}
                    {sortField === 'createdAt' && sortDirection === 'desc' && <ChevronDown className="w-4 h-4 text-[#2c5282] dark:text-blue-300" />}
                    {sortField !== 'createdAt' && <ChevronsUpDown className="w-4 h-4 text-slate-300 dark:text-slate-600" />}
                  </button>
                </TableHead>
                <TableHead
                  aria-sort={sortField === 'isActive' ? (sortDirection === 'asc' ? 'ascending' : 'descending') : 'none'}
                  className="p-0 text-start text-sm font-bold text-slate-800 dark:text-slate-200 min-w-[120px]"
                >
                  <button
                    type="button"
                    onClick={() => handleSort('isActive')}
                    className="w-full min-h-[44px] py-3 px-4 flex items-center gap-1.5 font-bold text-sm text-start hover:bg-slate-100/80 dark:hover:bg-slate-700/60 select-none transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2c5282] focus-visible:ring-inset"
                  >
                    <span>{t('users.table.status')}</span>
                    {sortField === 'isActive' && sortDirection === 'asc' && <ChevronUp className="w-4 h-4 text-[#2c5282] dark:text-blue-300" />}
                    {sortField === 'isActive' && sortDirection === 'desc' && <ChevronDown className="w-4 h-4 text-[#2c5282] dark:text-blue-300" />}
                    {sortField !== 'isActive' && <ChevronsUpDown className="w-4 h-4 text-slate-300 dark:text-slate-600" />}
                  </button>
                </TableHead>
                <TableHead className="text-center py-3 px-4 text-sm font-bold text-slate-800 dark:text-slate-200 min-w-[140px]">{t('users.table.actions')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {paginatedUsers.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} className="p-6">
                    <EmptyState
                      icon={<Users className="h-6 w-6 text-[#2c5282]" />}
                      title={t('users.filters.noResults')}
                      className="border-0 bg-transparent py-4"
                      action={
                        hasActiveFilters ? (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={resetFilters}
                            className="h-11 border-[#cbd5e1] text-sm"
                          >
                            {t('users.filters.reset')}
                          </Button>
                        ) : undefined
                      }
                    />
                  </TableCell>
                </TableRow>
              ) : (
                paginatedUsers.map((user) => (
                  <TableRow 
                    key={user._id} 
                    className={
                      user.isDeleted
                        ? 'bg-red-50/80 dark:bg-red-950/30 hover:bg-red-100/70 dark:hover:bg-red-950/50 transition-colors border-b border-red-200/80 dark:border-red-900/60 opacity-85'
                        : 'hover:bg-slate-50/90 dark:hover:bg-slate-800/50 transition-colors border-b border-slate-200/70 dark:border-slate-800'
                    }
                  >
                    {/* Photo */}
                    <TableCell className="text-right py-3 px-4 align-middle text-sm">
                      <Avatar className="h-10 w-10 rounded-full border border-slate-300 dark:border-slate-700 overflow-hidden bg-slate-50 dark:bg-slate-800">
                        {user.photo ? (
                          <AvatarImage 
                            src={getPhotoUrl(user.photo)}
                            alt={user.username}
                            className="object-cover"
                          />
                        ) : (
                          <AvatarFallback className="text-xs font-bold bg-[#2c5282]/10 dark:bg-blue-950/60 text-[#2c5282] dark:text-blue-300">
                            {user.username.substring(0, 2).toUpperCase()}
                          </AvatarFallback>
                        )}
                      </Avatar>
                    </TableCell>

                    {/* Username */}
                    <TableCell className="text-right py-3 px-4 align-middle text-sm font-bold text-[#1a202c] dark:text-slate-100">
                      {user.username}
                    </TableCell>

                    {/* Role */}
                    <TableCell className="text-right py-3 px-4 align-middle text-sm">
                      {user.role === 'Director' ? (
                        /* Strict WCAG AA: gold background MUST have dark text #1a202c */
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold bg-[#FFD758] text-[#1a202c] border border-[#e2be40]">
                          {t('users.badge.director')}
                        </span>
                      ) : user.role === 'Admin' ? (
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold bg-[#FFCB56] text-[#1a202c] border border-[#e2be40]">
                          {t('users.badge.admin')}
                        </span>
                      ) : user.role === 'AdminDepartment' ? (
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-[#2c5282] text-white border border-[#234269]">
                          {t('users.badge.adminDepartment')}
                        </span>
                      ) : user.role === 'AdminTuningDesk' ? (
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-purple-50/90 dark:bg-purple-950/50 text-purple-900 dark:text-purple-200 border border-purple-200/80 dark:border-purple-800/70">
                          {t('users.badge.adminTuningDesk')}
                        </span>
                      ) : (
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-slate-100/90 dark:bg-slate-800 text-slate-800 dark:text-slate-200 border border-slate-200/80 dark:border-slate-700">
                          {t('users.badge.user')}
                        </span>
                      )}
                    </TableCell>

                    {/* Departments */}
                    <TableCell className="text-right py-3 px-4 align-middle text-sm">
                      {user.departments && user.departments.length > 0 ? (
                        <div className="flex flex-wrap gap-1.5 max-w-[220px]">
                          {user.departments.map(dept => (
                            <span 
                              key={dept._id} 
                              className="inline-block px-2.5 py-0.5 text-xs font-medium bg-slate-100/90 dark:bg-slate-800 text-slate-700 dark:text-slate-200 rounded-full border border-slate-200/80 dark:border-slate-700"
                            >
                              {dept.name}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <span className="text-slate-700 dark:text-slate-300 text-xs italic">{t('users.noDepartment')}</span>
                      )}
                    </TableCell>

                    {/* Created Date */}
                    <TableCell className="text-right py-3 px-4 align-middle text-sm text-slate-700 dark:text-slate-300 tabular-nums">
                      <bdi dir="rtl" className="tabular-nums">{formatLongDate(user.createdAt, 'ar')}</bdi>
                    </TableCell>

                    {/* Status */}
                    <TableCell className="text-right py-3 px-4 align-middle text-sm">
                      {user.isDeleted ? (
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold bg-red-100/90 dark:bg-red-950/50 text-red-800 dark:text-red-200 border border-red-300/80 dark:border-red-800/70">
                          <span className="w-1.5 h-1.5 rounded-full bg-red-600 dark:bg-red-400"></span>
                          <span>{t('users.status.deleted', 'Supprimé')}</span>
                        </span>
                      ) : (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                            user.isActive 
                              ? 'bg-emerald-50/90 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-200 border border-emerald-200/80 dark:border-emerald-800/70' 
                              : 'bg-red-50/90 dark:bg-red-950/50 text-red-800 dark:text-red-200 border border-red-200/80 dark:border-red-800/70'
                          }`}>
                            <span className={`w-1.5 h-1.5 rounded-full ${user.isActive ? 'bg-emerald-600 dark:bg-emerald-400' : 'bg-red-500 dark:bg-red-400'}`}></span>
                            <span>{user.isActive ? t('users.status.active') : t('users.status.inactive')}</span>
                          </span>
                          {isUserLocked(user) && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-100/90 dark:bg-amber-950/60 text-amber-900 dark:text-amber-200 border border-amber-300/80 dark:border-amber-800/70 tabular-nums">
                              <Lock className="w-3 h-3 text-amber-700 dark:text-amber-300 shrink-0" />
                              <span>
                                {t('users.status.lockedBadge', {
                                  attempts: Math.min(Math.max(user.failedLoginAttempts ?? 5, 5), 5),
                                })}
                              </span>
                            </span>
                          )}
                        </div>
                      )}
                    </TableCell>

                    {/* Actions */}
                    <TableCell className="py-3 px-4 align-middle text-sm">
                      <div className="flex items-center justify-center gap-1.5">
                        {user.isDeleted ? (
                          canManageUsers && user.role !== 'Admin' && (
                            <div className="flex items-center justify-center gap-1.5 flex-wrap">
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => restoreMutation.mutate(user._id)}
                                disabled={restoreMutation.isPending || permanentDeleteMutation.isPending}
                                aria-label={t('users.restore.button', 'Restaurer')}
                                title={t('users.restore.button', 'Restaurer')}
                                className="h-11 min-h-[44px] px-3.5 border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 hover:border-emerald-400 rounded font-semibold inline-flex items-center gap-1.5"
                              >
                                {restoreMutation.isPending && restoreMutation.variables === user._id ? (
                                  <Loader2 className="h-4 w-4 animate-spin" />
                                ) : (
                                  <RotateCcw className="h-4 w-4" />
                                )}
                                <span>{t('users.restore.button', 'Restaurer')}</span>
                              </Button>
                              {currentUser?._id !== user._id && (
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  onClick={() => handlePermanentDeleteClick(user._id)}
                                  disabled={restoreMutation.isPending || permanentDeleteMutation.isPending}
                                  aria-label={t('users.permanentDelete.button', 'حذف نهائي')}
                                  title={t('users.permanentDelete.button', 'حذف نهائي')}
                                  className="h-11 min-h-[44px] px-3.5 border-red-300 bg-red-50 text-red-700 hover:bg-red-100 hover:border-red-400 rounded font-semibold inline-flex items-center gap-1.5"
                                >
                                  {permanentDeleteMutation.isPending && userToPermanentDelete === user._id ? (
                                    <Loader2 className="h-4 w-4 animate-spin text-red-600" />
                                  ) : (
                                    <Trash2 className="h-4 w-4 text-red-600" />
                                  )}
                                  <span>{t('users.permanentDelete.button', 'حذف نهائي')}</span>
                                </Button>
                              )}
                            </div>
                          )
                        ) : (
                          <>
                            {/* 1-click Admin unlock for locked accounts */}
                            {isAdmin && isUserLocked(user) && (
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => unlockMutation.mutate(user._id)}
                                disabled={unlockMutation.isPending && unlockMutation.variables === user._id}
                                aria-label={t('users.unlock.button')}
                                title={t('users.unlock.tooltip')}
                                className="h-11 min-h-[44px] px-3 border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/50 text-amber-900 dark:text-amber-200 hover:bg-amber-100 dark:hover:bg-amber-900/60 rounded font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
                              >
                                {unlockMutation.isPending && unlockMutation.variables === user._id ? (
                                  <Loader2 className="h-4 w-4 animate-spin" />
                                ) : (
                                  <Unlock className="h-4 w-4" />
                                )}
                                <span>{t('users.unlock.button')}</span>
                              </Button>
                            )}

                            {/* Edit & Password options */}
                            {canEditUser(user) && (
                              isAdmin ? (
                                <DropdownMenu>
                                  <DropdownMenuTrigger asChild>
                                    <Button 
                                      variant="outline" 
                                      size="icon"
                                      aria-label={t('users.menu.editOptions')}
                                      className="h-11 w-11 min-w-[44px] min-h-[44px] border-[#cbd5e1] hover:bg-gray-100 text-gray-700 rounded"
                                      title={t('users.menu.editOptions')}
                                    >
                                      <Edit className="h-4 w-4" />
                                    </Button>
                                  </DropdownMenuTrigger>
                                  <DropdownMenuContent align="end" className="w-48 text-start">
                                    <DropdownMenuItem 
                                      onClick={() => navigate(`/dashboard/admin/users/edit/${user._id}`)}
                                      className="text-sm py-2 cursor-pointer flex items-center gap-2"
                                    >
                                      <Edit className="h-4 w-4 text-[#2c5282]" />
                                      <span>{t('users.menu.edit')}</span>
                                    </DropdownMenuItem>
                                    <DropdownMenuSeparator />
                                    <DropdownMenuItem 
                                      onClick={() => handlePasswordChange(user)}
                                      className="text-sm py-2 cursor-pointer flex items-center gap-2 text-amber-700"
                                    >
                                      <Key className="h-4 w-4" />
                                      <span>{t('users.menu.changePassword')}</span>
                                    </DropdownMenuItem>
                                  </DropdownMenuContent>
                                </DropdownMenu>
                              ) : (
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="icon"
                                  onClick={() => navigate(`/dashboard/admin/users/edit/${user._id}`)}
                                  aria-label={t('users.menu.edit')}
                                  className="h-11 w-11 min-w-[44px] min-h-[44px] border-[#cbd5e1] hover:bg-gray-100 text-gray-700 rounded"
                                  title={t('users.menu.edit')}
                                >
                                  <Edit className="h-4 w-4" />
                                </Button>
                              )
                            )}
                            
                            {/* Toggle active status */}
                            {canMutateTargetStatusOrDelete(user) && (
                              <Button 
                                variant="outline" 
                                size="icon"
                                onClick={() => handleToggleActivation(user)}
                                disabled={toggleActivationMutation.isPending}
                                aria-label={user.isActive ? t('users.status.deactivate') : t('users.status.activate')}
                                className={`h-11 w-11 min-w-[44px] min-h-[44px] border-[#cbd5e1] rounded transition-colors ${
                                  user.isActive ? 'hover:bg-amber-50 text-emerald-600' : 'hover:bg-emerald-50 text-red-500'
                                }`}
                                title={user.isActive ? t('users.status.deactivate') : t('users.status.activate')}
                              >
                                {user.isActive ? 
                                  <ToggleRight className="h-5 w-5" /> : 
                                  <ToggleLeft className="h-5 w-5" />
                                }
                              </Button>
                            )}
                            
                            {/* Delete user */}
                            {canMutateTargetStatusOrDelete(user) && currentUser?._id !== user._id && (
                              <Button 
                                variant="outline" 
                                size="icon"
                                onClick={() => handleDeleteClick(user._id)}
                                disabled={deleteMutation.isPending}
                                aria-label={t('users.delete.userLabel')}
                                className="h-11 w-11 min-w-[44px] min-h-[44px] border-red-200 text-red-600 hover:bg-red-50 hover:border-red-300 rounded"
                                title={t('users.delete.userLabel')}
                              >
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            )}
                          </>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>

        {/* 4. Pagination Section */}
        {filteredUsers.length > 0 && (
          <div className="flex flex-col sm:flex-row items-center justify-between gap-4 p-4 border-t border-slate-200/80 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-800/50">
            <div className="text-base text-slate-600 dark:text-slate-300 font-medium tabular-nums">
              {t('users.paginationInfo', {
                from: ((currentPage - 1) * itemsPerPage) + 1,
                to: Math.min(currentPage * itemsPerPage, filteredUsers.length),
                total: filteredUsers.length
              })}
            </div>

            {totalPages > 1 && (
              <nav aria-label={t('common.pagination')} className="flex items-center gap-1.5 flex-wrap justify-center">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setCurrentPage(prev => Math.max(prev - 1, 1))}
                  disabled={currentPage === 1}
                  className="h-11 min-h-[44px] px-3.5 border-slate-300 dark:border-slate-700 text-base rounded-lg font-medium disabled:opacity-50"
                >
                  <ChevronLeft className="h-4 w-4 me-1 rtl-mirror" />
                  <span>{t('common.previous')}</span>
                </Button>

                <div className="flex items-center gap-1 px-1">
                  {getPaginationItems(currentPage, totalPages).map((item, idx) =>
                    item === 'ellipsis' ? (
                      <span
                        key={`ellipsis-${idx}`}
                        aria-hidden="true"
                        className="h-11 min-w-[32px] inline-flex items-center justify-center text-slate-700 dark:text-slate-300 font-bold select-none"
                      >
                        …
                      </span>
                    ) : (
                      <button
                        key={item}
                        type="button"
                        onClick={() => setCurrentPage(item)}
                        aria-current={currentPage === item ? 'page' : undefined}
                        aria-label={t('common.pageNumber', { page: item })}
                        className={`h-11 min-w-[44px] px-2 text-base font-bold tabular-nums rounded-lg transition-colors ${
                          currentPage === item
                            ? 'bg-[#2c5282] text-white'
                            : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                        }`}
                      >
                        {item}
                      </button>
                    )
                  )}
                </div>

                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setCurrentPage(prev => Math.min(prev + 1, totalPages))}
                  disabled={currentPage === totalPages}
                  className="h-11 min-h-[44px] px-3.5 border-slate-300 dark:border-slate-700 text-base rounded-lg font-medium disabled:opacity-50"
                >
                  <span>{t('common.next')}</span>
                  <ChevronRight className="h-4 w-4 ms-1 rtl-mirror" />
                </Button>
              </nav>
            )}
          </div>
        )}
      </div>
        </>
      )}

      {/* Delete Confirmation Modal (Minimum 700px on desktop, 95% on mobile, padding >= 1.5rem) */}
      <AlertDialog open={showDeleteDialog} onOpenChange={setShowDeleteDialog}>
        <AlertDialogContent 
          className="w-[95vw] sm:w-[90vw] sm:max-w-[700px] p-6 sm:p-7 bg-white border border-[#e2e8f0] rounded shadow-sm"
        >
          <AlertDialogHeader className="text-right pb-4 border-b border-[#e2e8f0]">
            <AlertDialogTitle className="flex items-center gap-3 text-xl sm:text-2xl font-bold text-red-600">
              <div className="w-11 h-11 rounded bg-red-100 text-red-600 flex items-center justify-center shrink-0 border border-red-200">
                <Trash2 className="h-6 w-6" />
              </div>
              <span>{t('users.delete.confirmTitle')}</span>
            </AlertDialogTitle>
            <AlertDialogDescription className="text-base text-gray-700 text-right mt-3 leading-relaxed">
              {t('users.delete.confirmDescription')}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="pt-4 border-t border-[#e2e8f0] flex-row-reverse justify-start gap-3">
            <AlertDialogAction 
              onClick={handleDeleteConfirm}
              disabled={deleteMutation.isPending}
              className="h-11 px-7 bg-red-600 hover:bg-red-700 text-white text-base font-semibold rounded shadow-none inline-flex items-center gap-2"
            >
              {deleteMutation.isPending ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>{t('users.delete.deleting')}</span>
                </>
              ) : (
                t('users.delete.confirmButton')
              )}
            </AlertDialogAction>
            <AlertDialogCancel 
              className="h-11 px-6 border-[#cbd5e1] hover:bg-gray-100 text-base font-medium rounded text-gray-700 mt-0"
            >
              {t('common.cancel')}
            </AlertDialogCancel>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Permanent Delete Confirmation Modal */}
      <AlertDialog
        open={showPermanentDeleteDialog}
        onOpenChange={(open) => {
          setShowPermanentDeleteDialog(open);
          if (!open) setUserToPermanentDelete(null);
        }}
      >
        <AlertDialogContent
          className="w-[95vw] sm:w-[90vw] sm:max-w-[700px] p-6 sm:p-7 bg-white border border-red-200 rounded shadow-sm"
        >
          <AlertDialogHeader className="text-right pb-4 border-b border-[#e2e8f0]">
            <AlertDialogTitle className="flex items-center gap-3 text-xl sm:text-2xl font-bold text-red-600">
              <div className="w-11 h-11 rounded bg-red-100 text-red-600 flex items-center justify-center shrink-0 border border-red-200">
                <Trash2 className="h-6 w-6" />
              </div>
              <span>{t('users.permanentDelete.confirmTitle', 'Supprimer définitivement')}</span>
            </AlertDialogTitle>
            <AlertDialogDescription className="text-base text-gray-700 text-right mt-3 leading-relaxed font-medium">
              {t(
                'users.permanentDelete.confirmDescription',
                '⚠️ Attention : Cette action est irréversible. Toutes les données liées à cet utilisateur seront définitivement perdues. Voulez-vous continuer ?'
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="pt-4 border-t border-[#e2e8f0] flex-row-reverse justify-start gap-3">
            <AlertDialogAction
              onClick={handlePermanentDeleteConfirm}
              disabled={permanentDeleteMutation.isPending}
              className="h-11 px-7 bg-red-600 hover:bg-red-700 text-white text-base font-semibold rounded shadow-none inline-flex items-center gap-2"
            >
              {permanentDeleteMutation.isPending ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>{t('users.delete.deleting', 'Suppression en cours...')}</span>
                </>
              ) : (
                <span>{t('users.permanentDelete.confirmButton', 'حذف نهائي')}</span>
              )}
            </AlertDialogAction>
            <AlertDialogCancel
              disabled={permanentDeleteMutation.isPending}
              className="h-11 px-6 border-[#cbd5e1] hover:bg-gray-100 text-base font-medium rounded text-gray-700 mt-0"
            >
              {t('common.cancel')}
            </AlertDialogCancel>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Change Password Dialog */}
      {passwordDialogUser && (
        <ChangePasswordDialog
          user={passwordDialogUser}
          open={Boolean(passwordDialogUser)}
          onOpenChange={(open) => !open && setPasswordDialogUser(null)}
        />
      )}
    </div>
  );
};

export default UsersPage;
