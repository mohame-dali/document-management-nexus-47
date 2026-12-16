import React, { useState, useMemo, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { 
  PlusCircle, 
  LayoutGrid, 
  LayoutList, 
  Search, 
  Calendar, 
  FileText, 
  FileInput,
  Clock, 
  Users, 
  Loader2,
  Eye,
  MessageSquare,
  FolderOpen,
  UserPlus,
  MoreHorizontal,
  Download,
  Edit,
  Trash2,
  RotateCcw,
  ArrowUpDown,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  Building2,
  ChevronRight,
  ChevronLeft,
  ChevronUp,
  ChevronDown,
  ChevronsUpDown,
  ShieldAlert,
  Inbox,
  Bookmark,
  ScanLine
} from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
} from '@/components/ui/dropdown-menu';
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

import { getDepartments } from '@/services/departmentService';
import { getDocumentOptions } from '@/services/documentOptionsService';
import { deleteIncomingDocument, downloadDocument, getIncomingDocuments } from '@/services/documentService';
import { getOrganizationSettings } from '@/services/organizationSettingsService';
import { useAuth } from '@/contexts/AuthContext';
import { IncomingDocument, Department } from '@/types';
import { useYearPersistence } from '@/hooks/useYearPersistence';
import { formatLongDate } from '@/utils/formatDate';
import { getActivityUrgency, getDocumentPriority } from '@/utils/activityUtils';
import { extractDeptMeta, isBureauOrdreUserAccount } from '@/utils/departmentScope';
import { getDistributableDepartments } from '@/utils/departmentDistributionFilter';
import DocumentFolderDialog from '@/components/documents/DocumentFolderDialog';
import FolderStatusPill from '@/components/documents/FolderStatusPill';
import BulkClassificationBar from '@/components/documents/BulkClassificationBar';
import AssignResponseDialog from '@/components/documents/AssignResponseDialog';
import AssignResponsibleDialog from '@/components/documents/AssignResponsibleDialog';
import DocumentPreviewModal from '@/components/documents/DocumentPreviewModal';
import QuickPdfPreviewSheet from '@/components/documents/QuickPdfPreviewSheet';
import RowQuickActionsToolbar from '@/components/documents/RowQuickActionsToolbar';
import CopyReferenceButton from '@/components/documents/CopyReferenceButton';
import ScrollToTop from '@/components/common/ScrollToTop';
import { useLocalStorageState } from '@/hooks/useLocalStorageState';
import { usePdfExport } from '@/hooks/usePdfExport';
import { TableSkeleton } from '@/components/ui/TableSkeleton';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState } from '@/components/ui/empty-state';
import PageBreadcrumb from '@/components/common/PageBreadcrumb';
import { exportToCsv } from '@/utils/exportCsv';

const isAnswerDeleted = (doc: IncomingDocument) =>
  typeof doc.answer === 'object' && doc.answer !== null && Boolean(doc.answer.isDeleted);

const hasActiveAnswer = (doc: IncomingDocument) =>
  Boolean(doc.answer) && !isAnswerDeleted(doc);

const IncomingDocumentsPage: React.FC = () => {
  const { t, i18n } = useTranslation();
  const isFr = i18n.language === 'fr';
  const { currentUser } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { isExporting, exportPdf } = usePdfExport();

  // Filters & UI State with persistence
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');

  // Debounce search query by 300ms and reset to page 1
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchQuery.trim());
      setCurrentPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const [viewMode, setViewMode] = useLocalStorageState<'table' | 'grid'>('incomingDocs_viewMode', 'table');
  const [selectedDepartment, setSelectedDepartment] = useLocalStorageState<string>('incomingDocs_selectedDepartment', 'all');
  const [selectedSource, setSelectedSource] = useLocalStorageState<string>('incomingDocs_selectedSource', 'all_sources');
  const [statusFilter, setStatusFilter] = useLocalStorageState<string>('incomingDocs_statusFilter', 'all');
  const [searchParams] = useSearchParams();
  const statusQueryParam = searchParams.get('status');

  useEffect(() => {
    if (
      statusQueryParam &&
      ['all', 'pending', 'answered', 'urgent'].includes(statusQueryParam)
    ) {
      setStatusFilter(statusQueryParam);
      setCurrentPage(1);
    }
  }, [statusQueryParam, setStatusFilter]);
  const [sortBy, setSortBy] = useLocalStorageState<string>('incomingDocs_sortBy', 'newest-arrival');
  const [sortField, setSortField] = useLocalStorageState<string>('incomingDocs_sortField', 'arrivalDate');
  const [sortDirection, setSortDirection] = useLocalStorageState<'asc' | 'desc'>('incomingDocs_sortDirection', 'desc');

  const handleTableSort = (field: string) => {
    const nextDirection: 'asc' | 'desc' =
      sortField === field ? (sortDirection === 'asc' ? 'desc' : 'asc') : 'asc';
    setSortField(field);
    setSortDirection(nextDirection);
    if (field === 'serialNumber') {
      setSortBy(nextDirection === 'asc' ? 'serial-asc' : 'serial-desc');
    } else if (field === 'arrivalDate') {
      setSortBy(nextDirection === 'asc' ? 'oldest-arrival' : 'newest-arrival');
    }
    setCurrentPage(1);
  };
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(10);

  // Dialogs & Bulk Selection State
  const [folderDoc, setFolderDoc] = useState<IncomingDocument | null>(null);
  const [selectedDocIds, setSelectedDocIds] = useState<string[]>([]);
  const [bulkFolderOpen, setBulkFolderOpen] = useState(false);
  const [responseDoc, setResponseDoc] = useState<IncomingDocument | null>(null);
  const [responsibleDoc, setResponsibleDoc] = useState<IncomingDocument | null>(null);
  const [deleteDoc, setDeleteDoc] = useState<IncomingDocument | null>(null);
  const [previewDoc, setPreviewDoc] = useState<IncomingDocument | null>(null);
  const [quickPdfDoc, setQuickPdfDoc] = useState<IncomingDocument | null>(null);

  // Year persistence hook
  const { selectedYear, setSelectedYear, isValidYear } = useYearPersistence('incomingDocumentsSelectedYear');

  // Local state for year input to allow smooth 4-digit typing without premature validation or unmounting
  const [yearInput, setYearInput] = useState<string>(selectedYear);

  // Synchronize yearInput whenever selectedYear updates from storage or external events
  useEffect(() => {
    setYearInput(selectedYear);
  }, [selectedYear]);

  // Safe year input handler: allows typing freely up to 4 digits without premature view switching
  const handleYearInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    if (val === '' || /^\d{1,4}$/.test(val)) {
      setYearInput(val);
      if (val.length === 4 && /^\d{4}$/.test(val)) {
        setSelectedYear(val);
        setCurrentPage(1);
      }
    }
  };

  const handleApplyYear = (targetYear?: string) => {
    const val = targetYear ?? yearInput;
    if (val.length === 4 && /^\d{4}$/.test(val)) {
      setSelectedYear(val);
      setCurrentPage(1);
    } else {
      setYearInput(selectedYear);
    }
  };

  // Role permissions
  const isDirector = currentUser?.role === 'Director';
  const isAdmin = currentUser?.role === 'Admin';
  const isAdminTuningDesk = currentUser?.role === 'AdminTuningDesk';
  const isAdminDepartment = currentUser?.role === 'AdminDepartment';

  const { data: orgSettings } = useQuery({
    queryKey: ['organization-settings'],
    queryFn: getOrganizationSettings,
    staleTime: 5 * 60 * 1000,
  });

  const bureauOrdreDeptId = extractDeptMeta(orgSettings?.bureauOrdreDepartmentId).id;
  const isBureauOrdreUser = isBureauOrdreUserAccount(currentUser, bureauOrdreDeptId);

  const canAddDocuments = isAdmin || isAdminTuningDesk;
  const canEdit = isAdmin || isAdminTuningDesk;
  const canDelete = isAdmin || isAdminTuningDesk;
  const canOrganizeDocuments = (isAdminDepartment || isAdmin) && !isBureauOrdreUser;
  const canViewCategorization = isAdmin || isDirector || isAdminTuningDesk || isAdminDepartment || currentUser?.role === 'User';
  const canAssignOrRespond = isAdminDepartment || isAdmin || isAdminTuningDesk;
  const canAssignResponsible = (isAdminDepartment || isAdmin) && !isBureauOrdreUser;

  // Fetch departments for AdminTuningDesk filtering and document assignment
  const { data: departments = [] } = useQuery({
    queryKey: ['departments'],
    queryFn: getDepartments,
  });

  // Fetch source options for source filtering
  const { data: sourceOptions = [] } = useQuery({
    queryKey: ['documentOptions', 'source', 'incoming'],
    queryFn: () => getDocumentOptions({ category: 'source', documentType: 'incoming' }),
    enabled: true,
  });

  // Server-paginated, server-filtered & server-sorted documents query
  const {
    data: docsResponse,
    isLoading,
    isError,
    isFetching,
    refetch,
  } = useQuery({
    queryKey: [
      'incomingDocuments',
      selectedYear,
      selectedDepartment,
      selectedSource,
      statusFilter,
      sortBy,
      sortField,
      sortDirection,
      currentPage,
      pageSize,
      debouncedSearch,
    ],
    queryFn: () => getIncomingDocuments({
      year: selectedYear,
      department: selectedDepartment === 'all' ? undefined : selectedDepartment,
      source: selectedSource === 'all_sources' ? undefined : selectedSource,
      status: statusFilter === 'all' ? undefined : statusFilter,
      urgency: statusFilter === 'urgent' ? 'true' : undefined,
      sortBy,
      sortField,
      sortDirection,
      page: currentPage,
      limit: pageSize,
      q: debouncedSearch,
    }),
    enabled: isValidYear,
  });

  const documents = useMemo(() => docsResponse?.data || [], [docsResponse]);
  const totalCount = docsResponse?.totalCount || 0;

  // Delete mutation
  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      await deleteIncomingDocument(id);
    },
    onSuccess: () => {
      toast.success(t('incoming.toasts.deleteSuccess'));
      queryClient.invalidateQueries({ queryKey: ['incomingDocuments'] });
      setDeleteDoc(null);
    },
    onError: (err: unknown) => {
      console.error('Error deleting document:', err);
      toast.error(t('incoming.toasts.deleteError'));
    },
  });

  // Documents are already filtered, sorted and paginated server-side across all pages
  const filteredDocuments = documents as IncomingDocument[];
  const sortedDocuments = filteredDocuments;

  // Pagination calculation
  const totalFiltered = totalCount;
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
  const clampedPage = Math.min(Math.max(currentPage, 1), totalPages);

  const startIndex = (clampedPage - 1) * pageSize;
  const endIndex = Math.min(startIndex + sortedDocuments.length, totalCount);
  const paginatedDocuments = sortedDocuments;

  useEffect(() => {
    setSelectedDocIds([]);
  }, [selectedYear, selectedDepartment, selectedSource, statusFilter, currentPage, pageSize, debouncedSearch]);

  const selectedDocs = useMemo(
    () => paginatedDocuments.filter((d) => selectedDocIds.includes(d._id)),
    [paginatedDocuments, selectedDocIds]
  );

  const allVisibleSelected =
    paginatedDocuments.length > 0 &&
    paginatedDocuments.every((d) => selectedDocIds.includes(d._id));

  const toggleSelectAllVisible = () => {
    if (allVisibleSelected) {
      setSelectedDocIds([]);
    } else {
      setSelectedDocIds(paginatedDocuments.map((d) => d._id));
    }
  };

  const toggleSelectOne = (docId: string) => {
    setSelectedDocIds((prev) =>
      prev.includes(docId) ? prev.filter((id) => id !== docId) : [...prev, docId]
    );
  };

  // Reset pagination on filter change
  const handleFilterReset = () => {
    setSearchQuery('');
    setSelectedDepartment('all');
    setSelectedSource('all_sources');
    setStatusFilter('all');
    setSortBy('newest-arrival');
    setSortField('arrivalDate');
    setSortDirection('desc');
    setCurrentPage(1);
  };

  const hasActiveFilters = Boolean(
    searchQuery.trim() ||
    selectedDepartment !== 'all' ||
    selectedSource !== 'all_sources' ||
    statusFilter !== 'all' ||
    sortBy !== 'newest-arrival'
  );

  // Document actions handlers
  const handleView = (id: string) => {
    navigate(`/dashboard/incoming-documents/${id}`);
  };

  const handleEdit = (id: string) => {
    navigate(`/dashboard/incoming-documents/${id}/edit`);
  };

  const handleExportPdf = async () => {
    if (sortedDocuments.length === 0) {
      toast.info(t('incoming.toasts.noDocsToExport'));
      return;
    }

    const rows = sortedDocuments.map((doc: IncomingDocument) => ({
      serialNumber: doc.serialNumber || '',
      arrivalDate: formatLongDate(doc.arrivalDate, isFr ? 'fr' : 'ar'),
      subject: doc.subject || '',
      source: doc.source || t('incoming.source.unspecified'),
      typeDocument: doc.typeDocument || t('incoming.type.general'),
      status: isAnswerDeleted(doc)
        ? t('incoming.status.answerInTrash')
        : hasActiveAnswer(doc)
          ? t('incoming.status.answered')
          : t('incoming.status.pending'),
    }));

    await exportPdf({
      title: t('incoming.exportPdf.title'),
      subtitle: t('incoming.exportPdf.subtitle', { year: selectedYear, count: rows.length }),
      columns: [
        { header: t('incoming.exportPdf.colSerial'), dataKey: 'serialNumber', align: 'center', width: 28 },
        { header: t('incoming.exportPdf.colArrivalDate'), dataKey: 'arrivalDate', align: 'center', width: 32 },
        { header: t('incoming.exportPdf.colSubject'), dataKey: 'subject', align: 'right' },
        { header: t('incoming.exportPdf.colSource'), dataKey: 'source', align: 'right', width: 40 },
        { header: t('incoming.exportPdf.colType'), dataKey: 'typeDocument', align: 'center', width: 28 },
        { header: t('incoming.exportPdf.colStatus'), dataKey: 'status', align: 'center', width: 30 },
      ],
      rows,
      fileName: t('incoming.exportPdf.fileName', { year: selectedYear }),
      orientation: 'landscape',
      footerText: t('incoming.exportPdf.footer'),
    });
  };

  const [downloadingDocId, setDownloadingDocId] = useState<string | null>(null);

  const handleDownload = async (doc: IncomingDocument) => {
    if (doc.scannedDocument) {
      try {
        setDownloadingDocId(doc._id);
        toast.info(t('incoming.toasts.downloadStarting'));
        await downloadDocument(doc.scannedDocument, `incoming-doc-${doc.serialNumber}-${doc.year}.pdf`);
        toast.success(t('incoming.toasts.downloadSuccess'));
      } catch (error) {
        console.error('Error downloading document:', error);
        toast.error(t('incoming.toasts.downloadError'));
      } finally {
        setDownloadingDocId(null);
      }
    } else {
      toast.info(t('incoming.toasts.noScannedDoc'));
    }
  };

  // Status stats & KPI summary computed from existing loaded mail data
  const kpiStats = useMemo(() => {
    const pending = documents.filter((d: IncomingDocument) => !hasActiveAnswer(d)).length;
    const overdue = documents.filter(
      (d: IncomingDocument) => !hasActiveAnswer(d) && getActivityUrgency(d)?.type === 'overdue'
    ).length;
    const answeredOrArchived = documents.filter(
      (d: IncomingDocument) => hasActiveAnswer(d) || Boolean(d.folder)
    ).length;

    return {
      total: totalCount,
      pending,
      overdue,
      answeredOrArchived,
    };
  }, [documents, totalCount]);

  // Search match highlight
  const highlightMatch = (text: string, query: string) => {
    if (!query || !query.trim()) return text;
    const parts = text.split(new RegExp(`(${query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'gi'));
    return (
      <>
        {parts.map((part, i) =>
          part.toLowerCase() === query.toLowerCase() ? (
            <mark key={i} className="bg-gold text-foreground px-1 py-0.5 rounded font-bold">
              {part}
            </mark>
          ) : (
            part
          )
        )}
      </>
    );
  };

  // Incomplete year view
  if (!isValidYear) {
    return (
      <div className="min-h-[calc(100vh-4rem)] bg-background p-6 sm:p-8">
        <div className="max-w-xl mx-auto bg-white border border-slate-300 rounded-xl shadow-sm p-8 sm:p-12 text-center space-y-4">
          <div className="w-14 h-14 rounded-lg bg-blue-50 border border-blue-300 text-primary flex items-center justify-center mx-auto">
            <Calendar className="h-7 w-7" />
          </div>
          <h2 className="text-2xl font-bold text-foreground">{t('incoming.yearModal.title')}</h2>
          <p className="text-base text-slate-700 leading-relaxed">
            {t('incoming.yearModal.description', { year: new Date().getFullYear() })}
          </p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleApplyYear();
            }}
            className="pt-2 flex flex-col items-center space-y-4"
          >
            <div className="relative">
              <Calendar className="absolute start-3.5 top-1/2 transform -translate-y-1/2 text-slate-700 h-4 w-4 pointer-events-none" />
              <Input
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                placeholder={new Date().getFullYear().toString()}
                value={yearInput}
                onChange={handleYearInputChange}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleApplyYear();
                  }
                }}
                onBlur={() => {
                  if (yearInput.length === 4 && /^\d{4}$/.test(yearInput)) {
                    handleApplyYear();
                  } else {
                    setYearInput(selectedYear);
                  }
                }}
                maxLength={4}
                autoFocus
                className="w-40 h-12 ps-10 text-center text-lg font-bold tabular-nums border-slate-300 rounded-lg focus:border-primary bg-white text-slate-900"
              />
            </div>
            {yearInput.length > 0 && yearInput.length < 4 && (
              <p className="text-sm text-slate-700">
                {t('incoming.yearModal.incomplete')}
              </p>
            )}
            <div className="flex items-center gap-2">
              <Button
                type="submit"
                disabled={yearInput.length !== 4 || !/^\d{4}$/.test(yearInput)}
                className="h-11 px-6 text-base font-semibold bg-primary hover:bg-primary-dark text-white rounded-lg transition-colors duration-200"
              >
                {t('incoming.yearModal.confirmButton')}
              </Button>
            </div>
            {/* Quick Year Shortcuts */}
            <div className="flex items-center gap-2 pt-1">
              <span className="text-sm font-medium text-slate-700">{t('incoming.yearModal.quickYears')}</span>
              {[
                new Date().getFullYear(),
                new Date().getFullYear() - 1,
                new Date().getFullYear() - 2,
              ].map((yr) => (
                <button
                  key={yr}
                  type="button"
                  onClick={() => {
                    const yrStr = yr.toString();
                    setYearInput(yrStr);
                    setSelectedYear(yrStr);
                    setCurrentPage(1);
                  }}
                  className="px-2.5 py-1 text-xs font-semibold tabular-nums rounded-md border border-slate-300 bg-slate-50 hover:bg-blue-50 hover:text-primary text-slate-700 transition-colors"
                >
                  <bdi dir="ltr">{yr}</bdi>
                </button>
              ))}
            </div>
          </form>
        </div>
      </div>
    );
  }

  // Loading view
  if (isLoading && isValidYear) {
    return (
      <div className="min-h-[calc(100vh-4rem)] bg-background p-3 sm:p-4 lg:p-5 space-y-4">
        <Skeleton className="h-5 w-52 rounded-md" />
        <div className="bg-white border border-slate-300 rounded-xl shadow-xs p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <Skeleton className="w-12 h-12 rounded-lg shrink-0" />
            <div className="space-y-2">
              <Skeleton className="h-7 w-56" />
              <Skeleton className="h-4 w-72 max-w-full" />
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Skeleton className="h-10 w-28 rounded-lg" />
            <Skeleton className="h-10 w-36 rounded-lg" />
          </div>
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-20 w-full rounded-xl" />
          ))}
        </div>
        <div className="bg-white border border-slate-300 rounded-xl shadow-xs overflow-hidden">
          <TableSkeleton columns={6} rows={8} />
        </div>
      </div>
    );
  }

  // Error view
  if (isError && isValidYear) {
    return (
      <div className="min-h-[calc(100vh-4rem)] bg-background p-6 sm:p-8">
        <div className="max-w-xl mx-auto">
          <EmptyState
            icon={<AlertCircle className="h-6 w-6 text-red-600" />}
            title={t('incoming.error.title')}
            description={t('incoming.error.description')}
            className="rounded-xl border-red-300 shadow-xs py-12"
            action={
              <Button
                type="button"
                onClick={() => refetch()}
                className="h-11 px-6 text-base font-semibold bg-primary hover:bg-primary-dark text-white rounded-lg inline-flex items-center gap-2 transition-colors duration-200"
              >
                <RotateCcw className="h-4 w-4" />
                <span>{t('incoming.error.retry')}</span>
              </Button>
            }
          />
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-[calc(100vh-4rem)] min-w-0 bg-background p-2 sm:p-4 lg:p-5 space-y-4">
      {/* Breadcrumb */}
      <PageBreadcrumb
        showHomeIcon
        homeTo="/dashboard"
        homeLabel={t('common.home')}
        items={[
          { label: t('documents.viewIncoming.breadcrumb.mailHub'), to: '/dashboard/mail/incoming' },
          { label: t('incoming.page.breadcrumb') },
        ]}
      />

      {/* 1. Page Header (En-tête) */}
      <div className="bg-white border border-slate-300 rounded-xl shadow-xs p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="flex items-start sm:items-center gap-3.5">
          <div className="w-12 h-12 rounded-lg bg-primary text-white flex items-center justify-center flex-shrink-0 shadow-sm">
            <FileInput className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold text-primary leading-normal flex items-center gap-2.5">
              {t('incoming.page.title')}
            </h1>
            <p className="text-base font-medium text-slate-800 leading-relaxed mt-1">
              {t('incoming.page.subtitle')}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3 flex-wrap">
          {/* Institutional Stats Badges */}
          <div className="flex items-center gap-2 flex-wrap">
            <span 
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-sm font-bold bg-gold text-foreground border border-amber-400 tabular-nums shadow-xs"
              title={t('incoming.stats.totalDocsTooltip')}
            >
              <Inbox className="h-4 w-4" />
              {t('incoming.stats.totalDocs', { count: totalCount })}
            </span>

            {isDirector && (
              <span 
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-sm font-bold bg-gold text-foreground border border-amber-400 shadow-xs"
                title={t('incoming.stats.allDepartmentsTooltip')}
              >
                <Building2 className="h-4 w-4 text-foreground" />
                {t('incoming.stats.allDepartments')}
              </span>
            )}

            <span 
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-sm font-semibold bg-slate-100 text-foreground border border-slate-300 tabular-nums"
              title={t('incoming.stats.activeYearTooltip')}
            >
              <Calendar className="h-4 w-4 text-primary" />
              {t('incoming.stats.activeYear', { year: selectedYear })}
            </span>
          </div>

          {/* Export PDF Button */}
          <Button
            type="button"
            variant="outline"
            onClick={handleExportPdf}
            disabled={isExporting || sortedDocuments.length === 0}
            className="h-11 px-4 text-base font-semibold border-slate-300 text-primary hover:bg-slate-50 rounded-lg transition-colors duration-200 flex items-center gap-2 print:hidden"
            title={t('incoming.actions.exportPdfTooltip')}
          >
            {isExporting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Download className="h-4 w-4" />
            )}
            <span>{t('incoming.actions.exportPdf')}</span>
          </Button>

          {/* Export Excel Button */}
          <Button
            type="button"
            variant="outline"
            onClick={() => exportToCsv('courriers-entrants.csv', documents as unknown as Record<string, unknown>[])}
            disabled={documents.length === 0}
            className="h-11 px-4 text-base font-semibold border-slate-300 text-primary hover:bg-slate-50 rounded-lg transition-colors duration-200 flex items-center gap-2 print:hidden"
            title="تصدير Excel"
          >
            <Download className="h-4 w-4" />
            <span>تصدير Excel</span>
          </Button>

          {/* Refresh Button */}
          <Button
            type="button"
            variant="outline"
            onClick={() => refetch()}
            disabled={isFetching}
            className="h-11 px-4 text-base font-semibold border-slate-300 text-primary hover:bg-slate-50 rounded-lg transition-colors duration-200 flex items-center gap-2 print:hidden"
            title={t('common.refresh')}
          >
            <RotateCcw className={`h-4 w-4 ${isFetching ? 'animate-spin' : ''}`} />
            <span>{t('common.refresh')}</span>
          </Button>

          {/* Scanner & Add Document Action Buttons */}
          {canAddDocuments && (
            <>
              <Button
                type="button"
                variant="outline"
                onClick={() => navigate('/dashboard/scan')}
                className="h-11 px-4 text-base font-semibold border-slate-300 text-primary hover:bg-slate-50 rounded-lg transition-colors duration-200 flex items-center gap-2 print:hidden"
              >
                <ScanLine className="h-4 w-4" />
                <span>{t('sidebar.scanner')}</span>
              </Button>
              <Button
                onClick={() => navigate('/dashboard/mail/incoming/create')}
                className="h-11 px-6 text-base font-semibold bg-primary hover:bg-primary-dark text-white rounded-lg shadow-sm transition-colors duration-200 flex items-center gap-2 print:hidden"
              >
                <PlusCircle className="h-5 w-5" />
                <span>{t('incoming.actions.add')}</span>
              </Button>
            </>
          )}
        </div>
      </div>

      {/* 1b. Compact 4-Card KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-300 border-t-2 border-t-[#2c5282] rounded-lg px-4 py-3 shadow-sm flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-700 truncate">
              {isFr ? 'Total entrants' : 'إجمالي الوارد'}
            </p>
            <p className="text-xl font-bold text-slate-900 tabular-nums mt-0.5">
              {kpiStats.total}
            </p>
          </div>
          <div className="w-9 h-9 rounded-lg bg-blue-50 border border-blue-300 text-primary flex items-center justify-center shrink-0">
            <Inbox className="w-4 h-4" />
          </div>
        </div>

        <div className="bg-white border border-slate-300 border-t-2 border-t-amber-500 rounded-lg px-4 py-3 shadow-sm flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-700 truncate">
              {isFr ? 'En attente de traitement' : 'بانتظار المعالجة'}
            </p>
            <p className="text-xl font-bold text-amber-700 tabular-nums mt-0.5">
              {kpiStats.pending}
            </p>
          </div>
          <div className="w-9 h-9 rounded-lg bg-amber-50 border border-amber-300 text-amber-600 flex items-center justify-center shrink-0">
            <Clock className="w-4 h-4" />
          </div>
        </div>

        <div className="bg-white border border-slate-300 border-t-2 border-t-red-500 rounded-lg px-4 py-3 shadow-sm flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-700 truncate">
              {isFr ? 'En retard' : 'متأخر'}
            </p>
            <p className="text-xl font-bold text-red-600 tabular-nums mt-0.5">
              {kpiStats.overdue}
            </p>
          </div>
          <div className="w-9 h-9 rounded-lg bg-red-50 border border-red-300 text-red-600 flex items-center justify-center shrink-0">
            <AlertTriangle className="w-4 h-4" />
          </div>
        </div>

        <div className="bg-white border border-slate-300 border-t-2 border-t-emerald-500 rounded-lg px-4 py-3 shadow-sm flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-700 truncate">
              {isFr ? 'Répondu / Archivé' : 'تم الرد / مؤرشف'}
            </p>
            <p className="text-xl font-bold text-emerald-700 tabular-nums mt-0.5">
              {kpiStats.answeredOrArchived}
            </p>
          </div>
          <div className="w-9 h-9 rounded-lg bg-emerald-50 border border-emerald-300 text-emerald-600 flex items-center justify-center shrink-0">
            <CheckCircle2 className="w-4 h-4" />
          </div>
        </div>
      </div>

      {/* 2. Filters and Sorting Section (Filtres / Tri) */}
      <div className="bg-white border border-slate-300 rounded-xl shadow-xs p-4 sm:p-5 space-y-4 print:hidden">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4">
          {/* Search Input */}
          <div className="relative lg:col-span-2">
            <Search className="absolute start-3 top-1/2 transform -translate-y-1/2 text-slate-700 h-4 w-4 pointer-events-none" />
            <Input
              placeholder={t('incoming.filters.searchPlaceholder')}
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setCurrentPage(1);
              }}
              className="h-11 ps-10 text-base text-start border-slate-300 rounded-lg bg-white text-slate-950 placeholder:text-slate-600 focus:border-primary focus:ring-1 focus:ring-primary transition-colors duration-200"
            />
          </div>

          {/* Year Filter */}
          <div>
            <div className="relative">
              <Calendar className="absolute start-3 top-1/2 transform -translate-y-1/2 text-slate-700 h-4 w-4 pointer-events-none" />
              <Input
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                placeholder={t('incoming.filters.yearPlaceholder')}
                value={yearInput}
                onChange={handleYearInputChange}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    handleApplyYear();
                  }
                }}
                onBlur={() => {
                  if (yearInput.length === 4 && /^\d{4}$/.test(yearInput)) {
                    handleApplyYear();
                  } else {
                    setYearInput(selectedYear);
                  }
                }}
                maxLength={4}
                className="h-11 ps-10 text-base text-center font-bold tabular-nums border-slate-300 rounded-lg bg-white text-slate-950 placeholder:text-slate-600 focus:border-primary focus:ring-1 focus:ring-primary transition-colors duration-200"
              />
            </div>
          </div>

          {/* Source Filter */}
          <div>
            <Select 
              value={selectedSource} 
              onValueChange={(val) => {
                setSelectedSource(val);
                setCurrentPage(1);
              }}
            >
              <SelectTrigger className="h-11 text-base text-start border-slate-300 rounded-lg bg-white text-slate-900">
                <SelectValue placeholder={t('incoming.filters.sourcePlaceholder')} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all_sources" className="text-base">{t('incoming.filters.allSources')}</SelectItem>
                {sourceOptions.filter(opt => opt.isActive).map((opt) => (
                  <SelectItem key={opt._id} value={opt.value} className="text-base">
                    {opt.value}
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
              <SelectTrigger className="h-11 text-base text-start border-slate-300 rounded-lg bg-white text-slate-900">
                <SelectValue placeholder={t('incoming.filters.statusPlaceholder')} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all" className="text-base">{t('incoming.filters.allStatuses')}</SelectItem>
                <SelectItem value="pending" className="text-base">{t('incoming.filters.pending')}</SelectItem>
                <SelectItem value="answered" className="text-base">{t('incoming.filters.answered')}</SelectItem>
                <SelectItem value="urgent" className="text-base">{t('incoming.filters.urgent')}</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        {/* Department Filter row (if AdminTuningDesk) + Sort and Reset Bar */}
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 pt-3 border-t border-slate-300">
          <div className="flex items-center gap-3 flex-wrap">
            {/* Department Filter - Bureau d'Ordre */}
            {(isAdminTuningDesk || isBureauOrdreUser) && departments && (
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold text-slate-900 whitespace-nowrap">{t('incoming.filters.departmentLabel')}</span>
                <Select 
                  value={selectedDepartment} 
                  onValueChange={(val) => {
                    setSelectedDepartment(val);
                    setCurrentPage(1);
                  }}
                >
                  <SelectTrigger className="h-9 min-w-[180px] text-sm text-start border-slate-300 rounded-lg bg-white text-slate-900">
                    <SelectValue placeholder={t('incoming.filters.departmentPlaceholder')} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all" className="text-sm">{t('incoming.filters.allDepartments')}</SelectItem>
                    {getDistributableDepartments(departments, orgSettings, { includeDirector: true })
                      .map((dept) => (
                        <SelectItem key={dept._id} value={dept._id} className="text-sm">
                          {dept.name}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            {/* Sort Selector */}
            <div className="flex items-center gap-2">
              <span className="text-sm font-semibold text-slate-900 flex items-center gap-1.5 whitespace-nowrap">
                <ArrowUpDown className="h-4 w-4 text-primary" />
                {t('incoming.sort.label')}
              </span>
              <Select
                value={sortBy}
                onValueChange={(val) => {
                  setSortBy(val);
                  if (val === 'newest-arrival') {
                    setSortField('arrivalDate');
                    setSortDirection('desc');
                  } else if (val === 'oldest-arrival') {
                    setSortField('arrivalDate');
                    setSortDirection('asc');
                  } else if (val === 'serial-desc') {
                    setSortField('serialNumber');
                    setSortDirection('desc');
                  } else if (val === 'serial-asc') {
                    setSortField('serialNumber');
                    setSortDirection('asc');
                  }
                  setCurrentPage(1);
                }}
              >
                <SelectTrigger className="h-9 min-w-[170px] text-sm text-start border-slate-300 rounded-lg bg-white text-slate-900">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="newest-arrival" className="text-sm">{t('incoming.sort.newestArrival')}</SelectItem>
                  <SelectItem value="oldest-arrival" className="text-sm">{t('incoming.sort.oldestArrival')}</SelectItem>
                  <SelectItem value="serial-desc" className="text-sm">{t('incoming.sort.serialDesc')}</SelectItem>
                  <SelectItem value="serial-asc" className="text-sm">{t('incoming.sort.serialAsc')}</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* Reset Filters Button */}
            {hasActiveFilters && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleFilterReset}
                className="h-11 px-4 text-sm font-semibold bg-gold hover:bg-gold text-foreground border border-amber-400 rounded-lg flex items-center gap-1.5 transition-colors duration-200"
              >
                <RotateCcw className="h-3.5 w-3.5 text-foreground" />
                <span>{t('incoming.filters.reset')}</span>
              </Button>
            )}
          </div>

          {/* Right controls: View Toggle and Live Fetch indicator */}
          <div className="flex items-center gap-3">
            {isFetching && (
              <span className="text-xs text-primary font-semibold flex items-center gap-1 bg-blue-50 px-2.5 py-1 rounded-full border border-blue-300">
                <Loader2 className="h-3 w-3 animate-spin" />
                {t('incoming.filters.refreshingData')}
              </span>
            )}

            {/* View Mode Toggle */}
            <div className="inline-flex items-center border border-slate-300 rounded-lg overflow-hidden bg-white">
              <button
                type="button"
                onClick={() => setViewMode('table')}
                aria-label={t('incoming.view.tableLabel')}
                className={`h-11 px-3.5 text-base flex items-center gap-1.5 transition-colors duration-200 ${
                  viewMode === 'table'
                    ? 'bg-primary text-white'
                    : 'text-slate-700 hover:bg-slate-50'
                }`}
                title={t('incoming.view.tableLabel')}
              >
                <LayoutList className="h-4 w-4" />
                <span className="hidden sm:inline">{t('incoming.view.table')}</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('grid')}
                aria-label={t('incoming.view.cardsLabel')}
                className={`h-11 px-3.5 text-base flex items-center gap-1.5 border-s border-slate-300 transition-colors duration-200 ${
                  viewMode === 'grid'
                    ? 'bg-primary text-white'
                    : 'text-slate-700 hover:bg-slate-50'
                }`}
                title={t('incoming.view.cardsLabel')}
              >
                <LayoutGrid className="h-4 w-4" />
                <span className="hidden sm:inline">{t('incoming.view.cards')}</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* 3. Main Documents Content: Table or Grid */}
      <div className="bg-white border border-slate-300 rounded-xl shadow-xs p-3 sm:p-5 xl:p-8 space-y-5 xl:space-y-6 min-w-0">
        {totalFiltered === 0 ? (
          /* Empty State */
          <EmptyState
            icon={<FileText className="h-6 w-6 text-primary" />}
            title={t('incoming.empty.title')}
            description={
              hasActiveFilters
                ? t('incoming.empty.filtered')
                : t('incoming.empty.noDocsYear', { year: selectedYear })
            }
            className="bg-slate-100 rounded-xl py-12"
            action={
              hasActiveFilters ? (
                <Button
                  type="button"
                  onClick={handleFilterReset}
                  className="h-11 px-5 text-base font-semibold bg-primary hover:bg-primary-dark text-white rounded-lg inline-flex items-center gap-2 transition-colors duration-200"
                >
                  <RotateCcw className="h-4 w-4" />
                  <span>{t('incoming.empty.showAllYear', { year: selectedYear })}</span>
                </Button>
              ) : canAddDocuments ? (
                <Button
                  type="button"
                  onClick={() => navigate('/dashboard/mail/incoming/create')}
                  className="h-11 px-5 text-base font-semibold bg-primary hover:bg-primary-dark text-white rounded-lg inline-flex items-center gap-2 transition-colors duration-200"
                >
                  <PlusCircle className="h-4 w-4" />
                  <span>{t('incoming.actions.addShort')}</span>
                </Button>
              ) : undefined
            }
          />
        ) : viewMode === 'table' ? (
          /* TABULAR VIEW (AdminLTE style, 8h/day professional ergonomics) */
          <div className="rounded-xl border border-slate-300 bg-white overflow-hidden shadow-xs min-w-0">
            <div className="w-full overflow-x-auto custom-scrollbar">
              <table className="w-full text-start border-collapse text-[12px] xl:text-[13px]">
              <thead>
                <tr className="bg-slate-200 border-b-2 border-slate-300 text-black font-bold">
                  {canOrganizeDocuments && (
                    <th className="py-2 ps-2 xl:ps-3 pe-1 w-[36px] text-center">
                      <Checkbox
                        checked={allVisibleSelected}
                        onCheckedChange={toggleSelectAllVisible}
                        aria-label={isFr ? 'Tout sélectionner sur cette page' : 'تحديد الكل في هذه الصفحة'}
                      />
                    </th>
                  )}
                  <th
                    className="p-0 font-bold text-[11px] xl:text-xs w-[105px] 2xl:w-[115px] whitespace-nowrap"
                    aria-sort={sortField === 'serialNumber' ? (sortDirection === 'asc' ? 'ascending' : 'descending') : 'none'}
                  >
                    <button
                      type="button"
                      onClick={() => handleTableSort('serialNumber')}
                      className="w-full min-h-[36px] xl:min-h-[40px] px-2 py-1.5 xl:px-3 xl:py-2 flex items-center gap-1 font-bold text-[11px] xl:text-xs text-start hover:bg-slate-200 select-none transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-inset"
                    >
                      <span>{t('incoming.table.serialNumber')}</span>
                      {sortField === 'serialNumber' && sortDirection === 'asc' && <ChevronUp className="w-3.5 h-3.5 text-primary" />}
                      {sortField === 'serialNumber' && sortDirection === 'desc' && <ChevronDown className="w-3.5 h-3.5 text-primary" />}
                      {sortField !== 'serialNumber' && <ChevronsUpDown className="w-3.5 h-3.5 text-slate-700" />}
                    </button>
                  </th>
                  <th
                    className="p-0 font-bold text-[11px] xl:text-xs w-[110px] 2xl:w-[125px] whitespace-nowrap"
                    aria-sort={sortField === 'arrivalDate' ? (sortDirection === 'asc' ? 'ascending' : 'descending') : 'none'}
                  >
                    <button
                      type="button"
                      onClick={() => handleTableSort('arrivalDate')}
                      className="w-full min-h-[36px] xl:min-h-[40px] px-2 py-1.5 xl:px-3 xl:py-2 flex items-center gap-1 font-bold text-[11px] xl:text-xs text-start hover:bg-slate-200 select-none transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-inset"
                    >
                      <span>{t('incoming.table.arrivalDate')}</span>
                      {sortField === 'arrivalDate' && sortDirection === 'asc' && <ChevronUp className="w-3.5 h-3.5 text-primary" />}
                      {sortField === 'arrivalDate' && sortDirection === 'desc' && <ChevronDown className="w-3.5 h-3.5 text-primary" />}
                      {sortField !== 'arrivalDate' && <ChevronsUpDown className="w-3.5 h-3.5 text-slate-700" />}
                    </button>
                  </th>
                  <th
                    className="p-0 font-bold text-[11px] xl:text-xs min-w-[175px] max-w-[240px] xl:max-w-[300px] 2xl:max-w-[340px]"
                    aria-sort={sortField === 'subject' ? (sortDirection === 'asc' ? 'ascending' : 'descending') : 'none'}
                  >
                    <button
                      type="button"
                      onClick={() => handleTableSort('subject')}
                      className="w-full min-h-[36px] xl:min-h-[40px] px-2 py-1.5 xl:px-3 xl:py-2 flex items-center gap-1 font-bold text-[11px] xl:text-xs text-start hover:bg-slate-200 select-none transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-inset"
                    >
                      <span>{t('incoming.table.subjectAndType')}</span>
                      {sortField === 'subject' && sortDirection === 'asc' && <ChevronUp className="w-3.5 h-3.5 text-primary" />}
                      {sortField === 'subject' && sortDirection === 'desc' && <ChevronDown className="w-3.5 h-3.5 text-primary" />}
                      {sortField !== 'subject' && <ChevronsUpDown className="w-3.5 h-3.5 text-slate-700" />}
                    </button>
                  </th>
                  <th className="px-2 py-1.5 xl:px-3 xl:py-2 font-bold text-[11px] xl:text-xs text-start min-w-[115px] max-w-[150px] 2xl:min-w-[130px] 2xl:max-w-[180px] whitespace-nowrap">{t('incoming.table.source')}</th>
                  <th
                    className="p-0 font-bold text-[11px] xl:text-xs min-w-[135px] whitespace-nowrap"
                    aria-sort={sortField === 'status' ? (sortDirection === 'asc' ? 'ascending' : 'descending') : 'none'}
                  >
                    <button
                      type="button"
                      onClick={() => handleTableSort('status')}
                      className="w-full min-h-[36px] xl:min-h-[40px] px-2 py-1.5 xl:px-3 xl:py-2 flex items-center gap-1 font-bold text-[11px] xl:text-xs text-start hover:bg-slate-200 select-none transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-inset"
                    >
                      <span>{t('incoming.table.status')}</span>
                      {sortField === 'status' && sortDirection === 'asc' && <ChevronUp className="w-3.5 h-3.5 text-primary" />}
                      {sortField === 'status' && sortDirection === 'desc' && <ChevronDown className="w-3.5 h-3.5 text-primary" />}
                      {sortField !== 'status' && <ChevronsUpDown className="w-3.5 h-3.5 text-slate-700" />}
                    </button>
                  </th>
                  <th className="sticky end-0 z-20 bg-slate-200 px-2 py-1.5 xl:px-3 xl:py-2 font-bold text-[11px] xl:text-xs text-center whitespace-nowrap border-s border-slate-300 rtl:shadow-[4px_0_8px_-4px_rgba(15,23,42,0.12)] ltr:shadow-[-4px_0_8px_-4px_rgba(15,23,42,0.12)]">{t('incoming.table.actions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-300 bg-white">
                {paginatedDocuments.map((doc: IncomingDocument, idx: number) => {
                  const urgency = getActivityUrgency(doc);
                  const priority = getDocumentPriority(doc, isFr);
                  const serialLabel = `#${doc.serialNumber} / ${doc.year}`;
                  const isSelected = selectedDocIds.includes(doc._id);

                  return (
                    <tr 
                      key={doc._id}
                      className={`group border-b border-slate-300 odd:bg-white even:bg-slate-50 hover:bg-blue-50 transition-colors duration-150 min-h-[50px] xl:min-h-[56px] ${
                        isSelected ? '!bg-blue-50' : ''
                      } ${priority.rowAccentClasses}`}
                    >
                      {canOrganizeDocuments && (
                        <td
                          className="py-2 ps-2 xl:ps-3 pe-1 w-[36px] text-center align-middle"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <Checkbox
                            checked={isSelected}
                            onCheckedChange={() => toggleSelectOne(doc._id)}
                            aria-label={isFr ? `Sélectionner ${doc.subject}` : `تحديد ${doc.subject}`}
                          />
                        </td>
                      )}
                      {/* Serial Number & Year + External Correspondence Reference */}
                      <td className="px-2 py-2 xl:px-3 xl:py-2.5 w-[105px] 2xl:w-[115px] whitespace-nowrap tabular-nums">
                        <div className="space-y-1">
                          <div className="flex items-center gap-1">
                            <span
                              className={`w-2 h-2 rounded-full flex-shrink-0 ${
                                priority.level === 'very-urgent'
                                  ? 'bg-red-500'
                                  : priority.level === 'urgent'
                                    ? 'bg-amber-500'
                                    : 'bg-primary'
                              }`}
                            />
                            <span className="font-mono text-[12px] xl:text-[13px] font-bold text-black tabular-nums tracking-tight whitespace-nowrap">
                              <bdi dir="ltr">#{highlightMatch(String(doc.serialNumber), searchQuery)} / {doc.year}</bdi>
                            </span>
                            <CopyReferenceButton value={serialLabel} />
                          </div>
                          {doc.correspondenceNumber && (
                            <div className="flex items-center gap-1 ps-3 text-[11px] xl:text-xs font-medium text-black font-mono tabular-nums">
                              <span>
                                <bdi dir="ltr">{doc.correspondenceNumber}</bdi>
                              </span>
                              <CopyReferenceButton
                                value={doc.correspondenceNumber}
                                label={isFr ? 'Copier la référence externe' : 'نسخ رقم المراسلة'}
                              />
                            </div>
                          )}
                        </div>
                      </td>

                      {/* Arrival Date */}
                      <td className="px-2 py-2 xl:px-3 xl:py-2.5 w-[110px] 2xl:w-[125px] whitespace-nowrap text-[12px] xl:text-[13px] text-black font-semibold tabular-nums">
                        <div className="flex items-center gap-1">
                          <Clock className="h-3.5 w-3.5 text-black flex-shrink-0" />
                          <bdi dir={isFr ? 'ltr' : 'rtl'}>{formatLongDate(doc.arrivalDate, isFr ? 'fr' : 'ar')}</bdi>
                        </div>
                      </td>

                      {/* Subject, Document Type, Priority & Due-Date Cues */}
                      <td className="px-2 py-2 xl:px-3 xl:py-2.5 min-w-[175px] max-w-[240px] xl:max-w-[300px] 2xl:max-w-[340px]">
                        <div className="space-y-1">
                          <div className="flex items-start justify-between gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleView(doc._id)}
                              className="text-start font-bold text-[12px] xl:text-[13px] text-black hover:text-primary cursor-pointer leading-snug line-clamp-2 transition-colors duration-200 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                              title={doc.subject}
                            >
                              {highlightMatch(doc.subject, searchQuery)}
                            </button>

                            <RowQuickActionsToolbar
                              hasAttachment={Boolean(doc.scannedDocument)}
                              referenceValue={serialLabel}
                              canAssignResponsible={canAssignResponsible}
                              onPreviewPdf={() => setQuickPdfDoc(doc)}
                              onAssignResponsible={() => setResponsibleDoc(doc)}
                            />
                          </div>

                          <div className="flex items-center gap-1 flex-wrap">
                            <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] xl:text-xs font-bold ${priority.pillClasses}`}>
                              {priority.level !== 'normal' && <AlertTriangle className="h-3 w-3 shrink-0" />}
                              {priority.label}
                            </span>

                            {doc.typeDocument && (
                              <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] xl:text-xs font-semibold bg-slate-100 text-black border border-slate-300">
                                {doc.typeDocument}
                              </span>
                            )}

                            {doc.activity && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] xl:text-xs font-semibold bg-blue-50 text-primary border border-blue-300">
                                <Bookmark className="h-3 w-3" />
                                {doc.activity}
                              </span>
                            )}

                            {(urgency || doc.dateActivity) && (
                              <span
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] xl:text-xs font-semibold tabular-nums ${
                                  urgency
                                    ? urgency.badgeColor
                                    : 'bg-slate-100 text-slate-600 border border-slate-300'
                                }`}
                              >
                                <Clock className="h-3 w-3 shrink-0" />
                                {urgency ? urgency.label : null}
                                {doc.dateActivity && (
                                  <bdi dir={isFr ? 'ltr' : 'rtl'}>{formatLongDate(doc.dateActivity, isFr ? 'fr' : 'ar')}</bdi>
                                )}
                              </span>
                            )}
                          </div>
                        </div>
                      </td>

                      {/* Source */}
                      <td className="px-2 py-2 xl:px-3 xl:py-2.5 min-w-[115px] max-w-[150px] 2xl:min-w-[130px] 2xl:max-w-[180px]">
                        <div className="flex items-center gap-1.5 text-[12px] xl:text-[13px] font-semibold text-black min-w-0">
                          <Building2 className="h-3.5 w-3.5 text-black flex-shrink-0" />
                          <span className="truncate" title={doc.source || t('incoming.source.unspecified')}>
                            {highlightMatch(doc.source || t('incoming.source.unspecified'), searchQuery)}
                          </span>
                        </div>
                      </td>

                      {/* Follow-up / Answer Status */}
                      <td className="px-2 py-2 xl:px-3 xl:py-2.5 min-w-[135px] whitespace-nowrap">
                        <div className="flex flex-col gap-1">
                          {isAnswerDeleted(doc) ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] xl:text-xs font-semibold bg-amber-50 text-amber-900 border border-amber-300 w-fit">
                              <AlertTriangle className="h-3 w-3 text-amber-600 shrink-0" />
                              {t('incoming.status.answerInTrash')}
                            </span>
                          ) : doc.answer ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] xl:text-xs font-semibold bg-emerald-50 text-emerald-800 border border-emerald-300 w-fit">
                              <CheckCircle2 className="h-3 w-3 text-emerald-600 shrink-0" />
                              {t('incoming.status.answered')}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] xl:text-xs font-bold bg-amber-50 text-amber-900 border border-amber-300 w-fit">
                              <Clock className="h-3 w-3 text-amber-700 shrink-0" />
                              {t('incoming.status.pending')}
                            </span>
                          )}

                          {doc.responsibleUser && typeof doc.responsibleUser === 'object' && (
                            <span className="text-[11px] xl:text-xs font-medium text-black flex items-center gap-1">
                              <Users className="h-3 w-3 text-black shrink-0" />
                              {t('incoming.responsible.label', { name: doc.responsibleUser.username })}
                            </span>
                          )}

                          <FolderStatusPill
                            folder={doc.folder}
                            canEdit={canOrganizeDocuments}
                            onClick={() => setFolderDoc(doc)}
                          />
                        </div>
                      </td>

                      {/* Actions: 2 primary actions + ... menu (sticky end-0) */}
                      <td
                        className={`sticky end-0 z-10 px-2 py-2 xl:px-3 xl:py-2.5 whitespace-nowrap text-center border-s border-slate-300 rtl:shadow-[4px_0_8px_-4px_rgba(15,23,42,0.12)] ltr:shadow-[-4px_0_8px_-4px_rgba(15,23,42,0.12)] transition-colors duration-150 ${
                          isSelected
                            ? 'bg-blue-50'
                            : idx % 2 === 0
                              ? 'bg-white group-hover:bg-blue-50'
                              : 'bg-slate-50 group-hover:bg-blue-50'
                        }`}
                      >
                        <div className="flex items-center justify-center gap-1">
                          {/* Primary 1: Voir */}
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => handleView(doc._id)}
                            title={t('incoming.actions.viewTooltip')}
                            className="h-7 px-2 xl:h-8 text-[11px] xl:text-xs gap-1 font-semibold rounded-md text-primary border-blue-300 bg-blue-50 hover:bg-blue-100 transition-colors duration-200 whitespace-nowrap shrink-0"
                          >
                            <Eye className="h-3.5 w-3.5 shrink-0" />
                            <span>{t('incoming.actions.view')}</span>
                          </Button>

                          {/* Primary 2: Traiter (if allowed) else Aperçu */}
                          {canAssignOrRespond ? (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => setResponseDoc(doc)}
                              title={t('incoming.actions.processTooltip')}
                              aria-label={t('incoming.actions.processTooltip')}
                              className="h-7 px-2 xl:h-8 text-[11px] xl:text-xs gap-1 font-bold rounded-md text-foreground border-gold bg-amber-50 hover:bg-gold transition-colors duration-200 whitespace-nowrap shrink-0"
                            >
                              <MessageSquare className="h-3.5 w-3.5 text-foreground shrink-0" />
                              <span className="hidden 2xl:inline">{t('incoming.actions.process')}</span>
                            </Button>
                          ) : (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => setPreviewDoc(doc)}
                              title={t('incoming.actions.previewTooltip')}
                              aria-label={t('incoming.actions.previewTooltip')}
                              className="h-7 px-2 xl:h-8 text-[11px] xl:text-xs gap-1 font-semibold rounded-md text-amber-800 border-amber-300 bg-amber-50 hover:bg-amber-100 transition-colors duration-200 whitespace-nowrap shrink-0"
                            >
                              <FileText className="h-3.5 w-3.5 shrink-0" />
                              <span className="hidden 2xl:inline">{t('incoming.actions.preview')}</span>
                            </Button>
                          )}

                          {/* Secondary Actions Dropdown (...) */}
                          {(canAssignOrRespond || canViewCategorization || doc.scannedDocument || canEdit || canDelete) && (
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  aria-label={t('incoming.actions.more')}
                                  className="h-8 w-8 p-0 text-slate-700 hover:text-foreground hover:bg-slate-100 rounded-md shrink-0"
                                  title={t('incoming.actions.more')}
                                >
                                  <MoreHorizontal className="h-4 w-4" />
                                </Button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end" className="w-52 bg-white border border-slate-300 rounded-lg shadow-sm">
                                {canAssignOrRespond && (
                                  <DropdownMenuItem
                                    onClick={() => setPreviewDoc(doc)}
                                    className="text-sm py-2.5 cursor-pointer"
                                  >
                                    <FileText className="me-2 h-4 w-4 text-amber-700" />
                                    {t('incoming.actions.previewModal')}
                                  </DropdownMenuItem>
                                )}

                                {canViewCategorization && (
                                  <DropdownMenuItem
                                    onClick={() => setFolderDoc(doc)}
                                    className="text-sm py-2.5 cursor-pointer"
                                  >
                                    <FolderOpen className="me-2 h-4 w-4 text-slate-700" />
                                    {t('incoming.actions.archive')}
                                  </DropdownMenuItem>
                                )}

                                {canAssignResponsible && (
                                  <DropdownMenuItem
                                    onClick={() => setResponsibleDoc(doc)}
                                    className="text-sm py-2.5 cursor-pointer"
                                  >
                                    <UserPlus className="me-2 h-4 w-4 text-purple-700" />
                                    {t('incoming.actions.transfer')}
                                  </DropdownMenuItem>
                                )}

                                {doc.scannedDocument && (
                                  <DropdownMenuItem
                                    onClick={() => handleDownload(doc)}
                                    disabled={downloadingDocId === doc._id}
                                    className="text-sm py-2.5 cursor-pointer"
                                  >
                                    {downloadingDocId === doc._id ? (
                                      <Loader2 className="me-2 h-4 w-4 text-primary animate-spin" />
                                    ) : (
                                      <Download className="me-2 h-4 w-4 text-primary" />
                                    )}
                                    {downloadingDocId === doc._id ? t('incoming.actions.downloading') : t('incoming.actions.downloadPdf')}
                                  </DropdownMenuItem>
                                )}

                                {canEdit && (
                                  <DropdownMenuItem
                                    onClick={() => handleEdit(doc._id)}
                                    className="text-sm py-2.5 cursor-pointer"
                                  >
                                    <Edit className="me-2 h-4 w-4 text-primary" />
                                    {t('incoming.actions.editDoc')}
                                  </DropdownMenuItem>
                                )}

                                {canDelete && (
                                  <>
                                    <DropdownMenuSeparator />
                                    <DropdownMenuItem
                                      onClick={() => setDeleteDoc(doc)}
                                      className="text-sm py-2.5 text-red-600 focus:text-red-600 cursor-pointer"
                                    >
                                      <Trash2 className="me-2 h-4 w-4 text-red-600" />
                                      {t('incoming.actions.deleteDoc')}
                                    </DropdownMenuItem>
                                  </>
                                )}
                              </DropdownMenuContent>
                            </DropdownMenu>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            </div>
          </div>
        ) : (
          /* CARD GRID VIEW */
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {paginatedDocuments.map((doc: IncomingDocument) => {
              const urgency = getActivityUrgency(doc);
              const priority = getDocumentPriority(doc, isFr);
              const serialLabel = `#${doc.serialNumber} / ${doc.year}`;

              return (
                <div
                  key={doc._id}
                  className={`bg-white border border-slate-300 hover:border-slate-300 rounded-lg p-5 space-y-4 shadow-sm transition-all duration-200 flex flex-col justify-between ${priority.cardAccentClasses}`}
                >
                  <div className="space-y-3">
                    {/* Card Top: Selection + Serial + Copy and Status */}
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {canOrganizeDocuments && (
                          <Checkbox
                            checked={selectedDocIds.includes(doc._id)}
                            onCheckedChange={() => toggleSelectOne(doc._id)}
                            aria-label={isFr ? `Sélectionner ${doc.subject}` : `تحديد ${doc.subject}`}
                            className="me-1"
                          />
                        )}
                        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-sm font-bold bg-blue-50 text-primary border border-blue-300 tabular-nums">
                          <bdi dir="ltr">{serialLabel}</bdi>
                        </span>
                        <CopyReferenceButton value={serialLabel} />
                      </div>

                      {isAnswerDeleted(doc) ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-50 text-amber-900 border border-amber-300">
                          <AlertTriangle className="h-3 w-3 text-amber-600" />
                          {t('incoming.status.answerInTrash')}
                        </span>
                      ) : doc.answer ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-800 border border-emerald-300">
                          <CheckCircle2 className="h-3 w-3 text-emerald-600" />
                          {t('incoming.status.answeredBadge')}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-50 text-amber-900 border border-amber-300">
                          <Clock className="h-3 w-3 text-amber-700" />
                          {t('incoming.status.pending')}
                        </span>
                      )}
                    </div>

                    {/* Subject */}
                    <h3 className="text-lg font-bold leading-relaxed">
                      <button
                        type="button"
                        onClick={() => handleView(doc._id)}
                        className="text-start font-bold text-slate-950 hover:text-primary cursor-pointer line-clamp-2 w-full rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                        title={doc.subject}
                      >
                        {highlightMatch(doc.subject, searchQuery)}
                      </button>
                    </h3>

                    {/* Meta badges */}
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-bold ${priority.pillClasses}`}>
                        {priority.level !== 'normal' && <AlertTriangle className="h-3 w-3 shrink-0" />}
                        {priority.label}
                      </span>
                      {doc.typeDocument && (
                        <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-slate-100 text-slate-700 border border-slate-300">
                          {doc.typeDocument}
                        </span>
                      )}
                      {doc.activity && (
                        <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-blue-50 text-primary border border-blue-300">
                          {doc.activity}
                        </span>
                      )}
                      {(urgency || doc.dateActivity) && (
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold tabular-nums ${
                            urgency
                              ? urgency.badgeColor
                              : 'bg-slate-100 text-slate-600 border border-slate-300'
                          }`}
                        >
                          <Clock className="h-3 w-3 shrink-0" />
                          {urgency ? urgency.label : null}
                          {doc.dateActivity && (
                            <bdi dir={isFr ? 'ltr' : 'rtl'}>{formatLongDate(doc.dateActivity, isFr ? 'fr' : 'ar')}</bdi>
                          )}
                        </span>
                      )}

                      <FolderStatusPill
                        folder={doc.folder}
                        canEdit={canOrganizeDocuments}
                        onClick={() => setFolderDoc(doc)}
                      />
                    </div>

                    {/* Source, External Ref & Date Info */}
                    <div className="space-y-1.5 text-xs text-slate-700 pt-2 border-t border-slate-100">
                      <div className="flex items-center gap-1.5">
                        <Building2 className="h-3.5 w-3.5 text-slate-700" />
                        <span className="truncate">{doc.source || t('incoming.source.unspecifiedSource')}</span>
                      </div>
                      {doc.correspondenceNumber && (
                        <div className="flex items-center gap-1.5 font-mono tabular-nums">
                          <span>{isFr ? 'Réf :' : 'المرجع:'} <bdi dir="ltr">{doc.correspondenceNumber}</bdi></span>
                          <CopyReferenceButton
                            value={doc.correspondenceNumber}
                            label={isFr ? 'Copier la référence externe' : 'نسخ رقم المراسلة'}
                          />
                        </div>
                      )}
                      <div className="flex items-center gap-1.5 tabular-nums">
                        <Calendar className="h-3.5 w-3.5 text-slate-700" />
                        <bdi dir={isFr ? 'ltr' : 'rtl'}>{formatLongDate(doc.arrivalDate, isFr ? 'fr' : 'ar')}</bdi>
                      </div>
                      {doc.responsibleUser && typeof doc.responsibleUser === 'object' && (
                        <div className="flex items-center gap-1.5">
                          <Users className="h-3.5 w-3.5 text-slate-700" />
                          <span>{t('incoming.responsible.label', { name: doc.responsibleUser.username })}</span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Card Action Buttons (2 primary actions + ... menu) */}
                  <div className="flex items-center gap-1.5 pt-3 border-t border-slate-100">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => handleView(doc._id)}
                      className="flex-1 h-11 min-h-[44px] text-xs font-semibold text-primary border-blue-300 bg-blue-50 hover:bg-blue-100 rounded-lg"
                    >
                      <Eye className="h-3.5 w-3.5 me-1" />
                      {t('incoming.actions.view')}
                    </Button>

                    {canAssignOrRespond ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setResponseDoc(doc)}
                        className="flex-1 h-11 min-h-[44px] text-xs font-bold text-foreground border-amber-400 bg-amber-50 hover:bg-gold rounded-lg"
                      >
                        <MessageSquare className="h-3.5 w-3.5 me-1 text-foreground" />
                        {t('incoming.actions.process')}
                      </Button>
                    ) : (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setPreviewDoc(doc)}
                        className="flex-1 h-11 min-h-[44px] text-xs font-semibold text-amber-800 border-amber-300 bg-amber-50 hover:bg-amber-100 rounded-lg"
                      >
                        <FileText className="h-3.5 w-3.5 me-1" />
                        {t('incoming.actions.preview')}
                      </Button>
                    )}

                    {(canAssignOrRespond || canViewCategorization || doc.scannedDocument || canEdit || canDelete) && (
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            aria-label={t('incoming.actions.more')}
                            title={t('incoming.actions.more')}
                            className="h-11 w-11 min-w-[44px] min-h-[44px] p-0 text-slate-700 hover:text-foreground hover:bg-slate-100 rounded-lg shrink-0"
                          >
                            <MoreHorizontal className="h-4 w-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-52 bg-white border border-slate-300 rounded-lg shadow-sm">
                          {canAssignOrRespond && (
                            <DropdownMenuItem
                              onClick={() => setPreviewDoc(doc)}
                              className="text-sm py-2.5 cursor-pointer"
                            >
                              <FileText className="me-2 h-4 w-4 text-amber-700" />
                              {t('incoming.actions.previewModal')}
                            </DropdownMenuItem>
                          )}
                          {canViewCategorization && (
                            <DropdownMenuItem
                              onClick={() => setFolderDoc(doc)}
                              className="text-sm py-2.5 cursor-pointer"
                            >
                              <FolderOpen className="me-2 h-4 w-4 text-slate-700" />
                              {t('incoming.actions.archive')}
                            </DropdownMenuItem>
                          )}
                          {canAssignResponsible && (
                            <DropdownMenuItem
                              onClick={() => setResponsibleDoc(doc)}
                              className="text-sm py-2.5 cursor-pointer"
                            >
                              <UserPlus className="me-2 h-4 w-4 text-purple-700" />
                              {t('incoming.actions.transfer')}
                            </DropdownMenuItem>
                          )}
                          {doc.scannedDocument && (
                            <DropdownMenuItem
                              onClick={() => handleDownload(doc)}
                              disabled={downloadingDocId === doc._id}
                              className="text-sm py-2.5 cursor-pointer"
                            >
                              <Download className="me-2 h-4 w-4 text-primary" />
                              {t('incoming.actions.downloadPdf')}
                            </DropdownMenuItem>
                          )}
                          {canEdit && (
                            <DropdownMenuItem
                              onClick={() => handleEdit(doc._id)}
                              className="text-sm py-2.5 cursor-pointer"
                            >
                              <Edit className="me-2 h-4 w-4 text-primary" />
                              {t('incoming.actions.editDoc')}
                            </DropdownMenuItem>
                          )}
                          {canDelete && (
                            <>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem
                                onClick={() => setDeleteDoc(doc)}
                                className="text-sm py-2.5 text-red-600 focus:text-red-600 cursor-pointer"
                              >
                                <Trash2 className="me-2 h-4 w-4 text-red-600" />
                                {t('incoming.actions.deleteDoc')}
                              </DropdownMenuItem>
                            </>
                          )}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* 4. Pagination Section (En-tête → filtres/tri → tableau → pagination) */}
        {totalFiltered > 0 && (
          <div className="rounded-xl border border-slate-200 border-t border-t-slate-200 bg-slate-100 px-4 py-3 flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="text-base text-slate-700 tabular-nums">
              {t('incoming.pagination.info', {
                from: totalCount === 0 ? 0 : startIndex + 1,
                to: endIndex,
                total: totalFiltered
              })}
            </div>

            <div className="flex items-center gap-3 flex-wrap">
              {/* Page Size Selector */}
              <div className="flex items-center gap-2 text-sm text-slate-700">
                <span>{t('incoming.pagination.perPage')}</span>
                <Select 
                  value={pageSize.toString()} 
                  onValueChange={(val) => {
                    setPageSize(Number(val));
                    setCurrentPage(1);
                  }}
                >
                  <SelectTrigger className="h-9 w-20 text-sm text-start border-slate-300 rounded-lg bg-white text-slate-900 tabular-nums">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="10" className="text-sm">10</SelectItem>
                    <SelectItem value="20" className="text-sm">20</SelectItem>
                    <SelectItem value="50" className="text-sm">50</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {/* Page Navigation */}
              <div className="flex items-center gap-1.5">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setCurrentPage((p) => Math.max(p - 1, 1))}
                  disabled={clampedPage <= 1 || isFetching}
                  className="h-11 px-3 text-sm font-medium border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50"
                >
                  <ChevronRight className="h-4 w-4 me-1 rtl:rotate-0 ltr:rotate-180" />
                  {t('common.previous')}
                </Button>

                <span className="text-sm font-semibold text-foreground px-2 tabular-nums">
                  <bdi dir="ltr">{clampedPage} / {totalPages}</bdi>
                </span>

                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setCurrentPage((p) => Math.min(p + 1, totalPages))}
                  disabled={clampedPage >= totalPages || isFetching}
                  className="h-11 px-3 text-sm font-medium border-slate-300 rounded-lg hover:bg-slate-50 disabled:opacity-50"
                >
                  {t('common.next')}
                  <ChevronLeft className="h-4 w-4 ms-1 rtl:rotate-0 ltr:rotate-180" />
                </Button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* 5. Folder Categorization Dialog (Archiver) */}
      {folderDoc && (
        <DocumentFolderDialog
          open={Boolean(folderDoc)}
          onOpenChange={(open) => {
            if (!open) setFolderDoc(null);
          }}
          document={folderDoc}
          documentType="incoming"
          readOnly={!canOrganizeDocuments}
        />
      )}

      {/* 5b. Bulk Folder Categorization Dialog */}
      {bulkFolderOpen && selectedDocs.length > 0 && (
        <DocumentFolderDialog
          open={bulkFolderOpen}
          onOpenChange={setBulkFolderOpen}
          documents={selectedDocs}
          documentType="incoming"
          readOnly={!canOrganizeDocuments}
          onSuccess={() => setSelectedDocIds([])}
        />
      )}

      {/* 6. Assign Response Dialog (Traiter) */}
      {responseDoc && (
        <AssignResponseDialog
          open={Boolean(responseDoc)}
          onOpenChange={(open) => {
            if (!open) setResponseDoc(null);
          }}
          document={responseDoc}
        />
      )}

      {/* 7. Assign Responsible Dialog (Transférer) */}
      {responsibleDoc && canAssignResponsible && (
        <AssignResponsibleDialog
          open={Boolean(responsibleDoc)}
          onOpenChange={(open) => {
            if (!open) setResponsibleDoc(null);
          }}
          document={responsibleDoc}
        />
      )}

      {/* 8. Delete Confirmation Dialog */}
      <AlertDialog open={Boolean(deleteDoc)} onOpenChange={(open) => { if (!open) setDeleteDoc(null); }}>
        <AlertDialogContent className="w-[95vw] sm:w-[90vw] sm:max-w-[720px] bg-white border border-slate-300 rounded-xl p-6 sm:p-8 shadow-lg">
          <AlertDialogHeader>
            <div className="w-12 h-12 rounded-lg bg-red-50 border border-red-300 text-red-600 flex items-center justify-center mb-2">
              <Trash2 className="h-6 w-6" />
            </div>
            <AlertDialogTitle className="text-xl sm:text-2xl font-bold text-slate-900">
              {t('incoming.delete.dialogTitle')}
            </AlertDialogTitle>
            <AlertDialogDescription className="text-base text-slate-600 leading-relaxed mt-2">
              {t('incoming.delete.confirmMessage', {
                serialNumber: deleteDoc?.serialNumber,
                year: deleteDoc?.year
              })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="flex flex-col-reverse sm:flex-row gap-3 mt-6 pt-4 border-t border-slate-300">
            <AlertDialogAction
              onClick={() => {
                if (deleteDoc) {
                  deleteMutation.mutate(deleteDoc._id);
                }
              }}
              disabled={deleteMutation.isPending}
              className="bg-red-600 hover:bg-red-700 text-white font-semibold text-base h-11 px-7 rounded-lg shadow-none inline-flex items-center gap-2"
            >
              {deleteMutation.isPending ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>{t('incoming.delete.deleting')}</span>
                </>
              ) : (
                t('incoming.delete.confirmButton')
              )}
            </AlertDialogAction>
            <AlertDialogCancel
              disabled={deleteMutation.isPending}
              className="border-slate-300 text-slate-700 hover:bg-slate-100 font-medium text-base h-11 px-6 rounded-lg"
            >
              {t('common.cancel')}
            </AlertDialogCancel>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Document Preview Modal */}
      <DocumentPreviewModal
        open={Boolean(previewDoc)}
        onClose={() => setPreviewDoc(null)}
        document={previewDoc}
        direction="incoming"
      />

      {/* Quick Slide-Over PDF Preview Sheet */}
      <QuickPdfPreviewSheet
        open={Boolean(quickPdfDoc)}
        onOpenChange={(open) => {
          if (!open) setQuickPdfDoc(null);
        }}
        document={quickPdfDoc}
        direction="incoming"
        onOpenFullDetails={handleView}
      />

      {canOrganizeDocuments && (
        <BulkClassificationBar
          selectedCount={selectedDocs.length}
          onClassify={() => setBulkFolderOpen(true)}
          onClear={() => setSelectedDocIds([])}
        />
      )}

      <ScrollToTop />
    </div>
  );
};

export default IncomingDocumentsPage;
