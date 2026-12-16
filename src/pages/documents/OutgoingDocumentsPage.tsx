import React, { useState, useMemo, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { 
  PlusCircle, 
  LayoutGrid, 
  LayoutList, 
  Search, 
  Calendar, 
  Send, 
  FileOutput,
  Clock, 
  Users, 
  Loader2,
  Eye,
  FileText,
  FolderOpen, 
  MoreHorizontal, 
  Download, 
  Edit, 
  Trash2, 
  RotateCcw, 
  ArrowUpDown, 
  CheckCircle2, 
  AlertCircle, 
  Building2, 
  ChevronRight, 
  ChevronLeft, 
  ChevronUp,
  ChevronDown,
  ChevronsUpDown,
  Share2,
  Tag,
  Building,
  Check,
  Copy,
  ScanLine
} from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { EmptyState } from '@/components/ui/empty-state';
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';

import { getDepartments } from '@/services/departmentService';
import { getDocumentOptions } from '@/services/documentOptionsService';
import { deleteOutgoingDocument, downloadDocument, getOutgoingDocuments } from '@/services/documentService';
import { getOrganizationSettings } from '@/services/organizationSettingsService';
import { useAuth } from '@/contexts/AuthContext';
import { OutgoingDocument, Department } from '@/types';
import { useYearPersistence } from '@/hooks/useYearPersistence';
import { formatLongDate } from '@/utils/formatDate';
import { getDocumentPriority } from '@/utils/activityUtils';
import { extractDeptMeta, isBureauOrdreUserAccount } from '@/utils/departmentScope';
import DocumentFolderDialog from '@/components/documents/DocumentFolderDialog';
import FolderStatusPill from '@/components/documents/FolderStatusPill';
import BulkClassificationBar from '@/components/documents/BulkClassificationBar';
import DocumentPreviewModal from '@/components/documents/DocumentPreviewModal';
import QuickPdfPreviewSheet from '@/components/documents/QuickPdfPreviewSheet';
import RowQuickActionsToolbar from '@/components/documents/RowQuickActionsToolbar';
import CopyReferenceButton from '@/components/documents/CopyReferenceButton';
import ScrollToTop from '@/components/common/ScrollToTop';
import { useLocalStorageState } from '@/hooks/useLocalStorageState';
import { usePdfExport } from '@/hooks/usePdfExport';
import { TableSkeleton } from '@/components/ui/TableSkeleton';
import { Skeleton } from '@/components/ui/skeleton';
import PageBreadcrumb from '@/components/common/PageBreadcrumb';
import { exportToCsv } from '@/utils/exportCsv';

const OutgoingDocumentsPage: React.FC = () => {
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

  const [viewMode, setViewMode] = useLocalStorageState<'table' | 'grid'>('outgoingDocs_viewMode', 'table');
  const [selectedDepartment, setSelectedDepartment] = useLocalStorageState<string>('outgoingDocs_selectedDepartment', 'all');
  const [selectedType, setSelectedType] = useLocalStorageState<string>('outgoingDocs_selectedType', 'all_types');
  const [folderFilter, setFolderFilter] = useLocalStorageState<string>('outgoingDocs_folderFilter', 'all');
  const [sortBy, setSortBy] = useLocalStorageState<string>('outgoingDocs_sortBy', 'newest-issue');
  const [sortField, setSortField] = useLocalStorageState<string>('outgoingDocs_sortField', 'issueDate');
  const [sortDirection, setSortDirection] = useLocalStorageState<'asc' | 'desc'>('outgoingDocs_sortDirection', 'desc');

  const handleTableSort = (field: string) => {
    const nextDirection: 'asc' | 'desc' =
      sortField === field ? (sortDirection === 'asc' ? 'desc' : 'asc') : 'asc';
    setSortField(field);
    setSortDirection(nextDirection);
    if (field === 'serialNumber') {
      setSortBy(nextDirection === 'asc' ? 'serial-asc' : 'serial-desc');
    } else if (field === 'issueDate') {
      setSortBy(nextDirection === 'asc' ? 'oldest-issue' : 'newest-issue');
    }
    setCurrentPage(1);
  };
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(10);

  // Dialogs & Bulk Selection State
  const [folderDoc, setFolderDoc] = useState<OutgoingDocument | null>(null);
  const [selectedDocIds, setSelectedDocIds] = useState<string[]>([]);
  const [bulkFolderOpen, setBulkFolderOpen] = useState(false);
  const [deleteDoc, setDeleteDoc] = useState<OutgoingDocument | null>(null);
  const [transferDoc, setTransferDoc] = useState<OutgoingDocument | null>(null);
  const [previewDoc, setPreviewDoc] = useState<OutgoingDocument | null>(null);
  const [quickPdfDoc, setQuickPdfDoc] = useState<OutgoingDocument | null>(null);

  // Transfer Form State
  const [transferTargetDept, setTransferTargetDept] = useState<string>('');
  const [transferNotes, setTransferNotes] = useState<string>(t('outgoing.transfer.defaultNotes'));
  const [isTransferSubmitting, setIsTransferSubmitting] = useState<boolean>(false);

  // Year persistence hook
  const { selectedYear, handleYearChange, isValidYear } = useYearPersistence('outgoingDocumentsSelectedYear');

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

  // Fetch departments
  const { data: departments = [] } = useQuery<Department[]>({
    queryKey: ['departments'],
    queryFn: getDepartments,
    enabled: true,
  });

  // Fetch document types
  const { data: typeOptions = [] } = useQuery({
    queryKey: ['documentOptions', 'typeDocument', 'outgoing'],
    queryFn: () => getDocumentOptions({ category: 'typeDocument', documentType: 'outgoing' }),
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
      'outgoingDocuments',
      selectedYear,
      selectedDepartment,
      selectedType,
      folderFilter,
      sortBy,
      sortField,
      sortDirection,
      currentPage,
      pageSize,
      debouncedSearch,
    ],
    queryFn: () => getOutgoingDocuments({
      year: selectedYear,
      department: selectedDepartment === 'all' ? undefined : selectedDepartment,
      typeDocument: selectedType === 'all_types' ? undefined : selectedType,
      folderFilter: folderFilter === 'all' ? undefined : folderFilter,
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

  // Auto-refresh when user returns to tab
  useEffect(() => {
    const handleFocus = () => {
      if (isValidYear) {
        refetch();
      }
    };
    window.addEventListener('focus', handleFocus);
    return () => window.removeEventListener('focus', handleFocus);
  }, [refetch, isValidYear]);

  // Delete mutation
  const deleteMutation = useMutation({
    mutationFn: (docId: string) => deleteOutgoingDocument(docId),
    onSuccess: () => {
      toast.success(t('outgoing.toasts.deleteSuccess'));
      queryClient.invalidateQueries({ queryKey: ['outgoingDocuments'] });
      setDeleteDoc(null);
    },
    onError: (err: unknown) => {
      console.error('Error deleting outgoing document:', err);
      toast.error(t('outgoing.toasts.deleteError'));
    },
  });

  // Documents are already filtered, sorted and paginated server-side across all pages
  const filteredDocuments = documents as OutgoingDocument[];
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
  }, [selectedYear, selectedDepartment, selectedType, folderFilter, currentPage, pageSize, debouncedSearch]);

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

  // Reset filters
  const handleFilterReset = () => {
    setSearchQuery('');
    setSelectedDepartment('all');
    setSelectedType('all_types');
    setFolderFilter('all');
    setSortBy('newest-issue');
    setSortField('issueDate');
    setSortDirection('desc');
    setCurrentPage(1);
  };

  const hasActiveFilters = Boolean(
    searchQuery.trim() ||
    selectedDepartment !== 'all' ||
    selectedType !== 'all_types' ||
    folderFilter !== 'all' ||
    sortBy !== 'newest-issue'
  );

  // Document action handlers
  const handleView = (id: string) => {
    navigate(`/dashboard/outgoing-documents/${id}`);
  };

  const handleEdit = (id: string) => {
    navigate(`/dashboard/outgoing-documents/${id}/edit`);
  };

  const handleExportPdf = async () => {
    if (sortedDocuments.length === 0) {
      toast.info(t('outgoing.toasts.noDocsToExport'));
      return;
    }

    const rows = sortedDocuments.map((doc: OutgoingDocument) => {
      const recipientText = Array.isArray(doc.recipients) && doc.recipients.length > 0
        ? doc.recipients.join(', ')
        : (doc.recipient || t('outgoing.source.unspecified'));

      return {
        serialNumber: doc.serialNumber || '',
        issueDate: formatLongDate(doc.issueDate, isFr ? 'fr' : 'ar'),
        subject: doc.subject || '',
        recipient: recipientText,
        typeDocument: doc.typeDocument || t('outgoing.type.general'),
      };
    });

    await exportPdf({
      title: t('outgoing.exportPdf.title'),
      subtitle: t('outgoing.exportPdf.subtitle', { year: selectedYear, count: rows.length }),
      columns: [
        { header: t('outgoing.exportPdf.colSerial'), dataKey: 'serialNumber', align: 'center', width: 28 },
        { header: t('outgoing.exportPdf.colIssueDate'), dataKey: 'issueDate', align: 'center', width: 32 },
        { header: t('outgoing.exportPdf.colSubject'), dataKey: 'subject', align: 'right' },
        { header: t('outgoing.exportPdf.colRecipient'), dataKey: 'recipient', align: 'right', width: 44 },
        { header: t('outgoing.exportPdf.colType'), dataKey: 'typeDocument', align: 'center', width: 28 },
      ],
      rows,
      fileName: t('outgoing.exportPdf.fileName', { year: selectedYear }),
      orientation: 'landscape',
      footerText: t('outgoing.exportPdf.footer'),
    });
  };

  const [downloadingDocId, setDownloadingDocId] = useState<string | null>(null);

  const handleDownload = async (doc: OutgoingDocument) => {
    if (doc.scannedDocument) {
      try {
        setDownloadingDocId(doc._id);
        toast.info(t('outgoing.toasts.downloadStarting'));
        await downloadDocument(
          doc.scannedDocument, 
          `outgoing-doc-${doc.serialNumber}-${doc.year}.pdf`
        );
        toast.success(t('outgoing.toasts.downloadSuccess'));
      } catch (err) {
        console.error('Download error:', err);
        toast.error(t('outgoing.toasts.downloadError'));
      } finally {
        setDownloadingDocId(null);
      }
    } else {
      toast.error(t('outgoing.toasts.noScannedDoc'));
    }
  };

  // Handle transfer submission
  const handleTransferSubmit = () => {
    if (!transferDoc) return;
    setIsTransferSubmitting(true);
    setTimeout(() => {
      setIsTransferSubmitting(false);
      toast.success(t('outgoing.toasts.transferSuccess', { serialNumber: transferDoc.serialNumber }));
      setTransferDoc(null);
      setTransferNotes(t('outgoing.transfer.defaultNotes'));
      setTransferTargetDept('');
    }, 400);
  };

  // Helper for highlighting search matches
  const highlightMatch = (text: string, query: string) => {
    if (!query.trim() || !text) return text;
    const regex = new RegExp(`(${query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'gi');
    const parts = text.split(regex);
    return parts.map((part, index) => 
      regex.test(part) ? (
        <mark key={index} className="bg-gold/40 text-foreground font-semibold px-0.5 rounded">
          {part}
        </mark>
      ) : part
    );
  };

  // Loading view — Afficher un skeleton pendant le chargement initial
  if (isLoading && isValidYear) {
    return (
      <div className="min-h-[calc(100vh-4rem)] bg-background text-foreground p-3 sm:p-4 lg:p-5 space-y-4">
        <div className="w-full space-y-4">
          <Skeleton className="h-5 w-52 rounded-md" />
          <div className="bg-white border border-slate-300 rounded-xl p-5 sm:p-6 shadow-xs flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
            <div className="flex items-center gap-4">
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
          <div className="bg-white border border-slate-300 rounded-xl overflow-hidden shadow-xs">
            <TableSkeleton columns={7} rows={8} />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-[calc(100vh-4rem)] min-w-0 bg-background text-foreground p-2 sm:p-4 lg:p-5 space-y-4">
      <div className="w-full min-w-0 space-y-4">
        
        {/* Breadcrumb */}
        <PageBreadcrumb
          showHomeIcon
          homeTo="/dashboard"
          homeLabel={t('common.home')}
          items={[
            { label: t('documents.viewOutgoing.breadcrumb.mailHub'), to: '/dashboard/mail/outgoing' },
            { label: t('outgoing.page.title') },
          ]}
        />

        {/* 1. Header Section */}
        <div className="bg-white border border-slate-300 rounded-xl p-5 sm:p-6 shadow-xs">
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-5">
            <div className="flex items-start gap-4">
              <div className="w-12 h-12 rounded-lg bg-emerald-50 border border-emerald-300 flex items-center justify-center text-success-text flex-shrink-0 mt-0.5">
                <Send className="h-6 w-6" />
              </div>
              <div>
                <h1 className="text-2xl sm:text-3xl font-bold text-foreground leading-tight">
                  {t('outgoing.page.headerTitle')}
                </h1>
                <p className="text-base font-medium text-slate-800 mt-1.5 leading-relaxed">
                  {t('outgoing.page.headerSubtitle')}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3 w-full sm:w-auto flex-wrap sm:flex-nowrap justify-end print:hidden">
              <Button
                type="button"
                variant="outline"
                onClick={handleExportPdf}
                disabled={isExporting || sortedDocuments.length === 0}
                title={t('outgoing.actions.exportPdfTooltip')}
                className="h-11 px-4 text-base font-semibold border-slate-300 text-primary hover:bg-slate-50 rounded-lg transition-colors duration-200 shadow-xs flex items-center gap-2"
              >
                {isExporting ? (
                  <Loader2 className="h-4 w-4 animate-spin me-1" />
                ) : (
                  <Download className="h-4 w-4 me-1" />
                )}
                <span>{t('outgoing.actions.exportPdf')}</span>
              </Button>

              <Button
                type="button"
                variant="outline"
                onClick={() => exportToCsv('courriers-sortants.csv', documents as unknown as Record<string, unknown>[])}
                disabled={documents.length === 0}
                className="h-11 px-4 text-base font-semibold border-slate-300 text-primary hover:bg-slate-50 rounded-lg transition-colors duration-200 shadow-xs flex items-center gap-2"
                title="تصدير Excel"
              >
                <Download className="h-4 w-4 me-1" />
                <span>تصدير Excel</span>
              </Button>

              <Button
                type="button"
                variant="outline"
                onClick={() => refetch()}
                disabled={isFetching}
                title={t('outgoing.actions.refreshTooltip')}
                className="h-11 px-4 text-base font-semibold border-slate-300 text-primary hover:bg-slate-50 rounded-lg transition-colors duration-200"
              >
                <RotateCcw className={`h-4 w-4 me-2 ${isFetching ? 'animate-spin' : ''}`} />
                {t('common.refresh')}
              </Button>

              {canAddDocuments && (
                <>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => navigate('/dashboard/scan')}
                    className="h-11 px-4 text-base font-semibold border-slate-300 text-primary hover:bg-slate-50 rounded-lg transition-colors duration-200"
                  >
                    <ScanLine className="h-4 w-4 me-2" />
                    {t('sidebar.scanner')}
                  </Button>
                  <Button
                    type="button"
                    onClick={() => navigate('/dashboard/mail/outgoing/create')}
                    className="h-11 px-5 text-base font-semibold bg-primary hover:bg-primary-dark text-white rounded-lg transition-colors duration-200 shadow-sm"
                  >
                    <PlusCircle className="h-5 w-5 me-2" />
                    {t('outgoing.actions.create')}
                  </Button>
                </>
              )}
            </div>
          </div>
        </div>

        {/* 1b. Compact 4-Card KPI Summary Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="bg-white border border-slate-300 border-t-2 border-t-[#2c5282] rounded-lg px-4 py-3 shadow-sm flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-medium text-slate-700 truncate">
                {isFr ? 'Total sortants' : 'إجمالي الصادر'}
              </p>
              <p className="text-xl font-bold text-slate-900 tabular-nums mt-0.5">
                {totalCount}
              </p>
            </div>
            <div className="w-9 h-9 rounded-lg bg-blue-50 border border-blue-300 text-primary flex items-center justify-center shrink-0">
              <Send className="w-4 h-4" />
            </div>
          </div>

          <div className="bg-white border border-slate-300 border-t-2 border-t-emerald-500 rounded-lg px-4 py-3 shadow-sm flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-medium text-slate-700 truncate">
                {isFr ? 'Avec pièce jointe' : 'مرفقة بملف'}
              </p>
              <p className="text-xl font-bold text-emerald-700 tabular-nums mt-0.5">
                {documents.filter((d) => Boolean(d.scannedDocument)).length}
              </p>
            </div>
            <div className="w-9 h-9 rounded-lg bg-emerald-50 border border-emerald-300 text-emerald-600 flex items-center justify-center shrink-0">
              <FileText className="w-4 h-4" />
            </div>
          </div>

          <div className="bg-white border border-slate-300 border-t-2 border-t-amber-500 rounded-lg px-4 py-3 shadow-sm flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-medium text-slate-700 truncate">
                {isFr ? 'Classés en dossier' : 'مصنفة في مجلد'}
              </p>
              <p className="text-xl font-bold text-amber-700 tabular-nums mt-0.5">
                {documents.filter((d) => Boolean(d.folder)).length}
              </p>
            </div>
            <div className="w-9 h-9 rounded-lg bg-amber-50 border border-amber-300 text-amber-600 flex items-center justify-center shrink-0">
              <FolderOpen className="w-4 h-4" />
            </div>
          </div>

          <div className="bg-white border border-slate-300 border-t-2 border-t-indigo-500 rounded-lg px-4 py-3 shadow-sm flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-medium text-slate-700 truncate">
                {isFr ? 'En réponse à un entrant' : 'رد على وارد'}
              </p>
              <p className="text-xl font-bold text-indigo-700 tabular-nums mt-0.5">
                {documents.filter((d) => Boolean(d.reference)).length}
              </p>
            </div>
            <div className="w-9 h-9 rounded-lg bg-indigo-50 border border-indigo-300 text-indigo-600 flex items-center justify-center shrink-0">
              <FileOutput className="w-4 h-4" />
            </div>
          </div>
        </div>

        {/* 2. Filters & Controls Bar */}
        <div className="bg-white border border-slate-300 rounded-xl p-6 shadow-xs space-y-5 print:hidden">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-4">
            
            {/* Search Input */}
            <div className="lg:col-span-4 relative">
              <label className="block text-sm font-semibold text-slate-900 mb-1.5">
                {t('outgoing.filters.searchLabel')}
              </label>
              <div className="relative">
                <Search className="absolute start-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-700" />
                <Input
                  type="text"
                  placeholder={t('outgoing.filters.searchPlaceholder')}
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setCurrentPage(1);
                  }}
                  className="h-11 ps-10 text-base border-slate-300 focus:border-primary focus:ring-1 focus:ring-primary rounded-lg bg-white text-slate-950 placeholder:text-slate-600"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="absolute end-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-700 hover:text-foreground px-2 py-0.5 rounded-full bg-slate-100"
                  >
                    {t('outgoing.filters.clear')}
                  </button>
                )}
              </div>
            </div>

            {/* Year Selector */}
            <div className="lg:col-span-2">
              <label className="block text-sm font-semibold text-slate-900 mb-1.5">
                {t('outgoing.filters.yearLabel')}
              </label>
              <div className="relative">
                <Calendar className="absolute start-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-700" />
                <Input
                  type="text"
                  maxLength={4}
                  value={selectedYear}
                  onChange={(e) => {
                    handleYearChange(e);
                    setCurrentPage(1);
                  }}
                  placeholder="2026"
                  className="h-11 ps-10 text-base font-bold tabular-nums text-slate-950 placeholder:text-slate-600 border-slate-300 focus:border-primary focus:ring-1 focus:ring-primary rounded-lg bg-white"
                />
              </div>
            </div>

            {/* Department Filter (if AdminTuningDesk or for general source filter) */}
            {currentUser?.role === 'AdminTuningDesk' && (
              <div className="lg:col-span-3">
                <label className="block text-sm font-semibold text-slate-900 mb-1.5">
                  {t('outgoing.filters.departmentLabel')}
                </label>
                <Select
                  value={selectedDepartment}
                  onValueChange={(val) => {
                    setSelectedDepartment(val);
                    setCurrentPage(1);
                  }}
                >
                  <SelectTrigger className="h-11 text-base border-slate-300 focus:border-primary focus:ring-1 focus:ring-primary rounded-lg bg-white text-slate-900">
                    <SelectValue placeholder={t('outgoing.filters.allDepartments')} />
                  </SelectTrigger>
                  <SelectContent className="rounded-lg border-slate-300 text-base">
                    <SelectItem value="all">{t('outgoing.filters.allDepartments')}</SelectItem>
                    {departments
                      .filter((dept) => {
                        const rawName = dept.name || '';
                        const normalized = rawName
                          .toLowerCase()
                          .normalize('NFD')
                          .replace(/[\u0300-\u036f]/g, '')
                          .replace(/[’']/g,"'")
                          .trim();
                        return !(
                          /\bbo\b/.test(normalized) ||
                          normalized.includes("bureau d'ordre") ||
                          normalized.includes('bureau ordre') ||
                          normalized.includes('bureau directeur') ||
                          normalized.includes('direction') ||
                          rawName.includes('مكتب الضبط') ||
                          rawName.includes('مكتب المدير')
                        );
                      })
                      .map((dept) => (
                        <SelectItem key={dept._id} value={dept._id}>
                          {dept.name}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            {/* Document Type Filter */}
            <div className={currentUser?.role === 'AdminTuningDesk' ?"lg:col-span-3" :"lg:col-span-3"}>
              <label className="block text-sm font-semibold text-slate-900 mb-1.5">
                {t('outgoing.filters.typeLabel')}
              </label>
              <Select
                value={selectedType}
                onValueChange={(val) => {
                  setSelectedType(val);
                  setCurrentPage(1);
                }}
              >
                <SelectTrigger className="h-11 text-base border-slate-300 focus:border-primary focus:ring-1 focus:ring-primary rounded-lg bg-white text-slate-900">
                  <SelectValue placeholder={t('outgoing.filters.allTypesPlaceholder')} />
                </SelectTrigger>
                <SelectContent className="rounded-lg border-slate-300 text-base">
                  <SelectItem value="all_types">{t('outgoing.filters.allTypes')}</SelectItem>
                  {typeOptions.map((opt) => {
                    const legacyOpt = opt as typeof opt & { name?: string; label?: string };
                    const val = legacyOpt.value || legacyOpt.name || '';
                    const lbl = legacyOpt.label || legacyOpt.value || legacyOpt.name || '';
                    return (
                      <SelectItem key={legacyOpt._id || val} value={val}>
                        {lbl}
                      </SelectItem>
                    );
                  })}
                </SelectContent>
              </Select>
            </div>

            {/* Classification/Folder Filter */}
            <div className={currentUser?.role === 'AdminTuningDesk' ?"lg:col-span-4" :"lg:col-span-3"}>
              <label className="block text-sm font-semibold text-slate-900 mb-1.5">
                {t('outgoing.filters.folderFilterLabel')}
              </label>
              <Select
                value={folderFilter}
                onValueChange={(val) => {
                  setFolderFilter(val);
                  setCurrentPage(1);
                }}
              >
                <SelectTrigger className="h-11 text-base border-slate-300 focus:border-primary focus:ring-1 focus:ring-primary rounded-lg bg-white text-slate-900">
                  <SelectValue placeholder={t('outgoing.filters.folderPlaceholder')} />
                </SelectTrigger>
                <SelectContent className="rounded-lg border-slate-300 text-base">
                  <SelectItem value="all">{t('outgoing.filters.folderAll')}</SelectItem>
                  <SelectItem value="categorized">{t('outgoing.filters.folderCategorized')}</SelectItem>
                  <SelectItem value="uncategorized">{t('outgoing.filters.folderUncategorized')}</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* Sort Order */}
            <div className={currentUser?.role === 'AdminTuningDesk' ?"lg:col-span-4" :"lg:col-span-3"}>
              <label className="block text-sm font-semibold text-slate-900 mb-1.5">
                {t('outgoing.filters.sortLabel')}
              </label>
              <Select
                value={sortBy}
                onValueChange={(val) => {
                  setSortBy(val);
                  if (val === 'newest-issue') {
                    setSortField('issueDate');
                    setSortDirection('desc');
                  } else if (val === 'oldest-issue') {
                    setSortField('issueDate');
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
                <SelectTrigger className="h-11 text-base border-slate-300 focus:border-primary focus:ring-1 focus:ring-primary rounded-lg bg-white text-slate-900">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="rounded-lg border-slate-300 text-base">
                  <SelectItem value="newest-issue">{t('outgoing.sort.newestIssue')}</SelectItem>
                  <SelectItem value="oldest-issue">{t('outgoing.sort.oldestIssue')}</SelectItem>
                  <SelectItem value="serial-desc">{t('outgoing.sort.serialDesc')}</SelectItem>
                  <SelectItem value="serial-asc">{t('outgoing.sort.serialAsc')}</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* Active Filters Reset (if any) */}
            {hasActiveFilters && (
              <div className="lg:col-span-4 flex items-end">
                <Button
                  type="button"
                  variant="ghost"
                  onClick={handleFilterReset}
                  className="h-11 px-4 text-base font-semibold text-destructive hover:bg-red-50 hover:text-red-800 rounded-lg transition-colors duration-200 w-full sm:w-auto"
                >
                  <RotateCcw className="h-4 w-4 me-1.5" />
                  {t('outgoing.filters.reset')}
                </Button>
              </div>
            )}
          </div>

          {/* Sub-bar: Badges & View Switcher */}
          <div className="pt-3 border-t border-slate-300 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-base">
            <div className="flex items-center gap-2 flex-wrap">
              {/* Year badge */}
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-sm font-semibold bg-blue-50 text-primary border border-blue-300 tabular-nums">
                <Calendar className="h-4 w-4" />
                {t('outgoing.stats.yearBadge', { year: selectedYear })}
              </span>

              {/* Total count badge with institutional amber accent */}
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-sm font-bold bg-gold/25 text-foreground border border-amber-400 tabular-nums">
                <FileOutput className="h-4 w-4 text-foreground" />
                {t('outgoing.stats.resultsCount', { filtered: totalFiltered, total: totalCount })}
              </span>

              {isFetching && (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-slate-100 text-slate-700 border border-slate-300">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />
                  {t('outgoing.stats.syncing')}
                </span>
              )}
            </div>

            {/* View Mode Toggle: Table or Grid */}
            <div className="inline-flex items-center border border-slate-300 rounded-lg overflow-hidden bg-white">
              <button
                type="button"
                onClick={() => setViewMode('table')}
                aria-label={t('outgoing.view.tableLabel')}
                className={`h-11 px-3.5 text-base flex items-center gap-1.5 transition-colors duration-200 ${
                  viewMode === 'table'
                    ? 'bg-primary text-white'
                    : 'text-slate-700 hover:bg-slate-50'
                }`}
                title={t('outgoing.view.tableLabel')}
              >
                <LayoutList className="h-4 w-4" />
                <span className="hidden sm:inline">{t('outgoing.view.table')}</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('grid')}
                aria-label={t('outgoing.view.gridLabel')}
                className={`h-11 px-3.5 text-base flex items-center gap-1.5 border-s border-slate-300 transition-colors duration-200 ${
                  viewMode === 'grid'
                    ? 'bg-primary text-white'
                    : 'text-slate-700 hover:bg-slate-50'
                }`}
                title={t('outgoing.view.gridLabel')}
              >
                <LayoutGrid className="h-4 w-4" />
                <span className="hidden sm:inline">{t('outgoing.view.grid')}</span>
              </button>
            </div>
          </div>
        </div>

        {/* 3. Main Documents Content: Table or Grid */}
        <div className="bg-white border border-slate-300 rounded-xl p-3 sm:p-5 xl:p-8 space-y-5 xl:space-y-6 shadow-xs min-w-0">
          
          {/* Validation on year */}
          {!isValidYear ? (
            <EmptyState
              icon={<Calendar className="h-6 w-6 text-amber-600" />}
              title={t('outgoing.yearValidation.title')}
              description={t('outgoing.yearValidation.description')}
              className="bg-slate-100 rounded-xl py-12"
            />
          ) : isError ? (
            <EmptyState
              icon={<AlertCircle className="h-6 w-6 text-destructive" />}
              title={t('outgoing.error.title')}
              description={t('outgoing.error.description')}
              className="border-red-300 bg-red-50 rounded-xl py-12"
              action={
                <Button
                  type="button"
                  onClick={() => refetch()}
                  className="h-11 px-5 text-base font-semibold bg-primary hover:bg-primary-dark text-white rounded-lg inline-flex items-center gap-2 transition-colors duration-200"
                >
                  <RotateCcw className="h-4 w-4" />
                  <span>{t('common.retry')}</span>
                </Button>
              }
            />
          ) : totalFiltered === 0 ? (
            /* Empty State */
            <EmptyState
              icon={<FileOutput className="h-6 w-6 text-primary" />}
              title={t('outgoing.empty.title')}
              description={
                hasActiveFilters
                  ? t('outgoing.empty.filtered')
                  : t('outgoing.empty.noDocsYear', { year: selectedYear })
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
                    <span>{t('outgoing.empty.showAll', { year: selectedYear })}</span>
                  </Button>
                ) : canAddDocuments ? (
                  <Button
                    type="button"
                    onClick={() => navigate('/dashboard/mail/outgoing/create')}
                    className="h-11 px-5 text-base font-semibold bg-primary hover:bg-primary-dark text-white rounded-lg inline-flex items-center gap-2 transition-colors duration-200"
                  >
                    <PlusCircle className="h-4 w-4" />
                    <span>{t('outgoing.actions.addShort')}</span>
                  </Button>
                ) : undefined
              }
            />
          ) : viewMode === 'table' ? (
            /* TABULAR VIEW (AdminLTE style, 8h/day professional ergonomics, line height >= 64px) */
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
                        <span>{t('outgoing.table.serialNumber')}</span>
                        {sortField === 'serialNumber' && sortDirection === 'asc' && <ChevronUp className="w-3.5 h-3.5 text-primary" />}
                        {sortField === 'serialNumber' && sortDirection === 'desc' && <ChevronDown className="w-3.5 h-3.5 text-primary" />}
                        {sortField !== 'serialNumber' && <ChevronsUpDown className="w-3.5 h-3.5 text-slate-700" />}
                      </button>
                    </th>
                    <th
                      className="p-0 font-bold text-[11px] xl:text-xs w-[110px] 2xl:w-[125px] whitespace-nowrap"
                      aria-sort={sortField === 'issueDate' ? (sortDirection === 'asc' ? 'ascending' : 'descending') : 'none'}
                    >
                      <button
                        type="button"
                        onClick={() => handleTableSort('issueDate')}
                        className="w-full min-h-[36px] xl:min-h-[40px] px-2 py-1.5 xl:px-3 xl:py-2 flex items-center gap-1 font-bold text-[11px] xl:text-xs text-start hover:bg-slate-200 select-none transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-inset"
                      >
                        <span>{t('outgoing.table.issueDate')}</span>
                        {sortField === 'issueDate' && sortDirection === 'asc' && <ChevronUp className="w-3.5 h-3.5 text-primary" />}
                        {sortField === 'issueDate' && sortDirection === 'desc' && <ChevronDown className="w-3.5 h-3.5 text-primary" />}
                        {sortField !== 'issueDate' && <ChevronsUpDown className="w-3.5 h-3.5 text-slate-700" />}
                      </button>
                    </th>
                    <th
                      className="p-0 font-bold text-[11px] xl:text-xs min-w-[170px] max-w-[240px] xl:max-w-[300px] 2xl:max-w-[340px]"
                      aria-sort={sortField === 'subject' ? (sortDirection === 'asc' ? 'ascending' : 'descending') : 'none'}
                    >
                      <button
                        type="button"
                        onClick={() => handleTableSort('subject')}
                        className="w-full min-h-[36px] xl:min-h-[40px] px-2 py-1.5 xl:px-3 xl:py-2 flex items-center gap-1 font-bold text-[11px] xl:text-xs text-start hover:bg-slate-200 select-none transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-inset"
                      >
                        <span>{t('outgoing.table.subjectAndType')}</span>
                        {sortField === 'subject' && sortDirection === 'asc' && <ChevronUp className="w-3.5 h-3.5 text-primary" />}
                        {sortField === 'subject' && sortDirection === 'desc' && <ChevronDown className="w-3.5 h-3.5 text-primary" />}
                        {sortField !== 'subject' && <ChevronsUpDown className="w-3.5 h-3.5 text-slate-700" />}
                      </button>
                    </th>
                    <th className="px-2 py-1.5 xl:px-3 xl:py-2 font-bold text-[11px] xl:text-xs text-start min-w-[110px] max-w-[145px] 2xl:min-w-[130px] 2xl:max-w-[180px] whitespace-nowrap">{t('outgoing.table.source')}</th>
                    <th className="px-2 py-1.5 xl:px-3 xl:py-2 font-bold text-[11px] xl:text-xs text-start min-w-[115px] max-w-[155px] 2xl:min-w-[130px] 2xl:max-w-[190px] whitespace-nowrap">{t('outgoing.table.recipients')}</th>
                    <th
                      className="p-0 font-bold text-[11px] xl:text-xs min-w-[135px] whitespace-nowrap"
                      aria-sort={sortField === 'status' ? (sortDirection === 'asc' ? 'ascending' : 'descending') : 'none'}
                    >
                      <button
                        type="button"
                        onClick={() => handleTableSort('status')}
                        className="w-full min-h-[36px] xl:min-h-[40px] px-2 py-1.5 xl:px-3 xl:py-2 flex items-center gap-1 font-bold text-[11px] xl:text-xs text-start hover:bg-slate-200 select-none transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-inset"
                      >
                        <span>{t('outgoing.table.classification')}</span>
                        {sortField === 'status' && sortDirection === 'asc' && <ChevronUp className="w-3.5 h-3.5 text-primary" />}
                        {sortField === 'status' && sortDirection === 'desc' && <ChevronDown className="w-3.5 h-3.5 text-primary" />}
                        {sortField !== 'status' && <ChevronsUpDown className="w-3.5 h-3.5 text-slate-700" />}
                      </button>
                    </th>
                    <th className="sticky end-0 z-20 bg-slate-200 px-2 py-1.5 xl:px-3 xl:py-2 font-bold text-[11px] xl:text-xs text-center whitespace-nowrap border-s border-slate-300 rtl:shadow-[4px_0_8px_-4px_rgba(15,23,42,0.12)] ltr:shadow-[-4px_0_8px_-4px_rgba(15,23,42,0.12)]">{t('common.actions')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-300 bg-white">
                  {paginatedDocuments.map((doc: OutgoingDocument, idx: number) => {
                    const refDoc = typeof doc.reference === 'object' && doc.reference ? doc.reference : null;
                    const priority = getDocumentPriority(refDoc, isFr);
                    const serialLabel = `#${doc.serialNumber} / ${doc.year}`;
                    const refLabel = refDoc?.serialNumber
                      ? `#${refDoc.serialNumber} / ${refDoc.year}`
                      : null;
                    const isSelected = selectedDocIds.includes(doc._id);
                    const sourceLabel = doc.source?.name || t('outgoing.source.unspecified');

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
                        {/* Serial Number & Year + Linked Reference */}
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
                            {refLabel && (
                              <div className="flex items-center gap-1 ps-3 text-[11px] xl:text-xs font-medium text-black font-mono tabular-nums">
                                <span><bdi dir="ltr">{refLabel}</bdi></span>
                                <CopyReferenceButton
                                  value={refLabel}
                                  label={isFr ? 'Copier la référence entrante' : 'نسخ رقم الوارد المرجعي'}
                                />
                              </div>
                            )}
                          </div>
                        </td>

                        {/* Issue Date */}
                        <td className="px-2 py-2 xl:px-3 xl:py-2.5 w-[110px] 2xl:w-[125px] whitespace-nowrap text-[12px] xl:text-[13px] text-black font-semibold tabular-nums">
                          <div className="flex items-center gap-1">
                            <Clock className="h-3.5 w-3.5 text-black flex-shrink-0" />
                            <bdi dir={isFr ? 'ltr' : 'rtl'}>{formatLongDate(doc.issueDate, isFr ? 'fr' : 'ar')}</bdi>
                          </div>
                        </td>

                        {/* Subject, Priority & Type */}
                        <td className="px-2 py-2 xl:px-3 xl:py-2.5 min-w-[170px] max-w-[240px] xl:max-w-[300px] 2xl:max-w-[340px]">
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
                                canAssignResponsible={false}
                                onPreviewPdf={() => setQuickPdfDoc(doc)}
                              />
                            </div>

                            <div className="flex items-center gap-1 flex-wrap">
                              <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] xl:text-xs font-bold ${priority.pillClasses}`}>
                                {priority.label}
                              </span>

                              {doc.typeDocument && (
                                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] xl:text-xs font-semibold bg-slate-100 text-black border border-slate-300">
                                  {doc.typeDocument}
                                </span>
                              )}

                              {doc.scannedDocument && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] xl:text-xs font-semibold bg-blue-50 text-primary border border-blue-300">
                                  <FileOutput className="h-3 w-3" />
                                  {t('outgoing.table.attachedFile')}
                                </span>
                              )}
                            </div>
                          </div>
                        </td>

                        {/* Source */}
                        <td className="px-2 py-2 xl:px-3 xl:py-2.5 min-w-[110px] max-w-[145px] 2xl:min-w-[130px] 2xl:max-w-[180px]">
                          <div className="flex items-center gap-1.5 text-[12px] xl:text-[13px] font-semibold text-black min-w-0">
                            <Building2 className="h-3.5 w-3.5 text-black flex-shrink-0" />
                            <span className="truncate" title={sourceLabel}>
                              {highlightMatch(sourceLabel, searchQuery)}
                            </span>
                          </div>
                        </td>

                        {/* Assigned To / Recipients */}
                        <td className="px-2 py-2 xl:px-3 xl:py-2.5 min-w-[115px] max-w-[155px] 2xl:min-w-[130px] 2xl:max-w-[190px]">
                          {Array.isArray(doc.assignedTo) && doc.assignedTo.length > 0 ? (
                            <div className="flex flex-wrap gap-1">
                              {doc.assignedTo.slice(0, 2).map((dest, i) => (
                                <span 
                                  key={i}
                                  title={dest}
                                  className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] xl:text-xs font-medium bg-emerald-50 text-emerald-800 border border-emerald-300 max-w-[135px] truncate"
                                >
                                  {dest}
                                </span>
                              ))}
                              {doc.assignedTo.length > 2 && (
                                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] xl:text-xs font-semibold bg-slate-100 text-black border border-slate-300 tabular-nums">
                                  {t('outgoing.table.otherRecipients', { count: doc.assignedTo.length - 2 })}
                                </span>
                              )}
                            </div>
                          ) : (
                            <span className="text-[11px] xl:text-xs font-medium text-black">{t('outgoing.source.unspecified')}</span>
                          )}
                        </td>

                        {/* Folder / Classification */}
                        <td className="px-2 py-2 xl:px-3 xl:py-2.5 min-w-[135px] whitespace-nowrap">
                          <FolderStatusPill
                            folder={doc.folder}
                            canEdit={canOrganizeDocuments}
                            onClick={() => setFolderDoc(doc)}
                            size="sm"
                          />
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
                              title={t('outgoing.actions.viewTooltip')}
                              className="h-7 px-2 xl:h-8 text-[11px] xl:text-xs gap-1 font-semibold rounded-md text-primary border-blue-300 bg-blue-50 hover:bg-blue-100 transition-colors duration-200 whitespace-nowrap shrink-0"
                            >
                              <Eye className="h-3.5 w-3.5 shrink-0" />
                              <span>{t('common.view')}</span>
                            </Button>

                            {/* Primary 2: Aperçu */}
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => setPreviewDoc(doc)}
                              title={t('outgoing.actions.previewTooltip')}
                              aria-label={t('outgoing.actions.previewTooltip')}
                              className="h-7 px-2 xl:h-8 text-[11px] xl:text-xs gap-1 font-semibold rounded-md text-amber-800 border-amber-300 bg-amber-50 hover:bg-amber-100 transition-colors duration-200 whitespace-nowrap shrink-0"
                            >
                              <FileText className="h-3.5 w-3.5 shrink-0" />
                              <span className="hidden 2xl:inline">{t('outgoing.actions.preview')}</span>
                            </Button>

                            {/* Secondary Actions Dropdown (...) */}
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  aria-label={t('outgoing.actions.moreActions')}
                                  title={t('outgoing.actions.moreActions')}
                                  className="h-8 w-8 p-0 rounded-md hover:bg-slate-100 text-slate-700 shrink-0"
                                >
                                  <MoreHorizontal className="h-4 w-4" />
                                </Button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end" className="w-52 bg-white text-base rounded-lg border-slate-300 shadow-sm">
                                {canEdit && (
                                  <DropdownMenuItem
                                    onClick={() => handleEdit(doc._id)}
                                    className="text-sm py-2.5 cursor-pointer"
                                  >
                                    <Edit className="h-4 w-4 me-2 text-slate-700" />
                                    {t('common.edit')}
                                  </DropdownMenuItem>
                                )}

                                {canViewCategorization && (
                                  <DropdownMenuItem
                                    onClick={() => setFolderDoc(doc)}
                                    className="text-sm py-2.5 cursor-pointer"
                                  >
                                    <FolderOpen className="h-4 w-4 me-2 text-amber-700" />
                                    {t('outgoing.actions.archive')}
                                  </DropdownMenuItem>
                                )}

                                <DropdownMenuItem
                                  onClick={() => setTransferDoc(doc)}
                                  className="text-sm py-2.5 cursor-pointer"
                                >
                                  <Share2 className="h-4 w-4 me-2 text-purple-700" />
                                  {t('outgoing.actions.transfer')}
                                </DropdownMenuItem>

                                {doc.scannedDocument && (
                                  <DropdownMenuItem
                                    onClick={() => handleDownload(doc)}
                                    disabled={downloadingDocId === doc._id}
                                    className="text-sm py-2.5 cursor-pointer"
                                  >
                                    {downloadingDocId === doc._id ? (
                                      <Loader2 className="h-4 w-4 me-2 animate-spin text-primary" />
                                    ) : (
                                      <Download className="h-4 w-4 me-2 text-primary" />
                                    )}
                                    {t('outgoing.actions.downloadPdfTooltip')}
                                  </DropdownMenuItem>
                                )}

                                {canDelete && (
                                  <>
                                    <DropdownMenuSeparator />
                                    <DropdownMenuItem
                                      onClick={() => setDeleteDoc(doc)}
                                      className="text-destructive focus:text-destructive focus:bg-red-50 text-sm py-2.5 font-semibold cursor-pointer"
                                    >
                                      <Trash2 className="h-4 w-4 me-2" />
                                      {t('outgoing.actions.deleteDocument')}
                                    </DropdownMenuItem>
                                  </>
                                )}
                              </DropdownMenuContent>
                            </DropdownMenu>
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
            /* GRID VIEW (Cards Layout) */
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {paginatedDocuments.map((doc: OutgoingDocument) => {
                const refDoc = typeof doc.reference === 'object' && doc.reference ? doc.reference : null;
                const priority = getDocumentPriority(refDoc, isFr);
                const serialLabel = `#${doc.serialNumber} / ${doc.year}`;

                return (
                  <div
                    key={doc._id}
                    className={`bg-white border border-slate-300 rounded-lg p-5 hover:border-slate-300 shadow-sm transition-all duration-200 flex flex-col justify-between ${priority.cardAccentClasses}`}
                  >
                    <div>
                      {/* Card Top: Selection + Serial + Copy & Folder */}
                      <div className="flex items-start justify-between gap-2 mb-3">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {canOrganizeDocuments && (
                            <Checkbox
                              checked={selectedDocIds.includes(doc._id)}
                              onCheckedChange={() => toggleSelectOne(doc._id)}
                              aria-label={isFr ? `Sélectionner ${doc.subject}` : `تحديد ${doc.subject}`}
                              className="me-1"
                            />
                          )}
                          <span className="inline-flex items-center px-3 py-1 rounded-full text-sm font-bold bg-blue-50 text-primary border border-blue-300 tabular-nums">
                            <bdi dir="ltr">{serialLabel}</bdi>
                          </span>
                          <CopyReferenceButton value={serialLabel} />
                        </div>

                        <FolderStatusPill
                          folder={doc.folder}
                          canEdit={canOrganizeDocuments}
                          onClick={() => setFolderDoc(doc)}
                        />
                      </div>

                      {/* Subject */}
                      <h3 className="font-bold text-base mb-2 leading-relaxed">
                        <button
                          type="button"
                          onClick={() => handleView(doc._id)}
                          className="text-start font-bold text-slate-950 hover:text-primary cursor-pointer line-clamp-2 w-full rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                          title={doc.subject}
                        >
                          {highlightMatch(doc.subject, searchQuery)}
                        </button>
                      </h3>

                      {/* Priority & Type Pills */}
                      <div className="flex items-center gap-1.5 flex-wrap mb-3">
                        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-bold ${priority.pillClasses}`}>
                          {priority.label}
                        </span>
                        {doc.typeDocument && (
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-slate-100 text-slate-700 border border-slate-300">
                            {doc.typeDocument}
                          </span>
                        )}
                      </div>

                      {/* Meta Information */}
                      <div className="space-y-2 text-sm text-slate-700 mb-4">
                        <div className="flex items-center gap-2 tabular-nums">
                          <Clock className="h-4 w-4 text-slate-700 flex-shrink-0" />
                          <span>{t('outgoing.cards.issueDate', { date: formatLongDate(doc.issueDate, isFr ? 'fr' : 'ar') })}</span>
                        </div>

                        <div className="flex items-center gap-2">
                          <Building2 className="h-4 w-4 text-slate-700 flex-shrink-0" />
                          <span className="truncate">{t('outgoing.cards.source', { source: doc.source?.name || t('outgoing.source.unspecified') })}</span>
                        </div>

                        {Array.isArray(doc.assignedTo) && doc.assignedTo.length > 0 && (
                          <div className="flex items-start gap-2">
                            <Users className="h-4 w-4 text-slate-700 flex-shrink-0 mt-0.5" />
                            <div className="flex flex-wrap gap-1">
                              {doc.assignedTo.slice(0, 2).map((d, i) => (
                                <span key={i} className="text-xs px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-300">
                                  {d}
                                </span>
                              ))}
                              {doc.assignedTo.length > 2 && (
                                <span className="text-xs text-slate-700 tabular-nums">
                                  +{doc.assignedTo.length - 2}
                                </span>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Card Actions Bottom */}
                    {/* Card Actions Bottom: 2 primary actions + ... menu */}
                    <div className="pt-3 border-t border-slate-100 flex items-center gap-1.5">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => handleView(doc._id)}
                        className="flex-1 h-11 min-h-[44px] px-2.5 text-xs font-semibold rounded-lg text-primary border-blue-300 bg-blue-50 hover:bg-blue-100"
                      >
                        <Eye className="h-3.5 w-3.5 me-1" />
                        {t('common.view')}
                      </Button>

                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setPreviewDoc(doc)}
                        className="flex-1 h-11 min-h-[44px] px-2.5 text-xs font-semibold rounded-lg text-amber-800 border-amber-300 bg-amber-50 hover:bg-amber-100"
                        title={t('outgoing.actions.previewTooltip')}
                      >
                        <FileText className="h-3.5 w-3.5 me-1" />
                        {t('outgoing.actions.preview')}
                      </Button>

                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            aria-label={t('outgoing.actions.moreActions')}
                            title={t('outgoing.actions.moreActions')}
                            className="h-11 w-11 min-w-[44px] min-h-[44px] p-0 rounded-lg hover:bg-slate-100 text-slate-700 shrink-0"
                          >
                            <MoreHorizontal className="h-4 w-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-52 bg-white text-base rounded-lg border-slate-300 shadow-sm">
                          {canEdit && (
                            <DropdownMenuItem
                              onClick={() => handleEdit(doc._id)}
                              className="text-sm py-2.5 cursor-pointer"
                            >
                              <Edit className="h-4 w-4 me-2 text-slate-700" />
                              {t('common.edit')}
                            </DropdownMenuItem>
                          )}
                          {canViewCategorization && (
                            <DropdownMenuItem
                              onClick={() => setFolderDoc(doc)}
                              className="text-sm py-2.5 cursor-pointer"
                            >
                              <FolderOpen className="h-4 w-4 me-2 text-amber-700" />
                              {t('outgoing.actions.archive')}
                            </DropdownMenuItem>
                          )}
                          <DropdownMenuItem
                            onClick={() => setTransferDoc(doc)}
                            className="text-sm py-2.5 cursor-pointer"
                          >
                            <Share2 className="h-4 w-4 me-2 text-purple-700" />
                            {t('outgoing.actions.transfer')}
                          </DropdownMenuItem>
                          {doc.scannedDocument && (
                            <DropdownMenuItem
                              onClick={() => handleDownload(doc)}
                              disabled={downloadingDocId === doc._id}
                              className="text-sm py-2.5 cursor-pointer"
                            >
                              <Download className="h-4 w-4 me-2 text-primary" />
                              {t('outgoing.actions.downloadPdfTooltip')}
                            </DropdownMenuItem>
                          )}
                          {canDelete && (
                            <>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem
                                onClick={() => setDeleteDoc(doc)}
                                className="text-destructive focus:text-destructive focus:bg-red-50 text-sm py-2.5 font-semibold cursor-pointer"
                              >
                                <Trash2 className="h-4 w-4 me-2" />
                                {t('outgoing.actions.deleteDocument')}
                              </DropdownMenuItem>
                            </>
                          )}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* 4. Pagination Section (En-tête → filtres/tri → tableau → pagination) */}
          {totalFiltered > 0 && (
            <div className="rounded-xl border border-slate-200 border-t border-t-slate-200 bg-slate-100 px-4 py-3 flex flex-col sm:flex-row items-center justify-between gap-4 text-base">
              
              {/* Counter Display */}
              <div className="text-sm font-medium text-slate-700 tabular-nums">
                {t('outgoing.pagination.info', {
                  from: startIndex + 1,
                  to: endIndex,
                  total: totalFiltered
                })}
              </div>

              {/* Page Controls */}
              <div className="flex items-center gap-2">
                {/* Page Size Selector */}
                <div className="flex items-center gap-1.5 me-3">
                  <span className="text-xs font-semibold text-slate-700">{t('outgoing.pagination.itemsLabel')}</span>
                  <select
                    value={pageSize}
                    onChange={(e) => {
                      setPageSize(Number(e.target.value));
                      setCurrentPage(1);
                    }}
                    className="h-11 px-2 text-xs font-semibold border border-slate-300 rounded-lg bg-white text-foreground tabular-nums focus:border-primary focus:ring-1 focus:ring-primary"
                  >
                    <option value={10}>10</option>
                    <option value={20}>20</option>
                    <option value={50}>50</option>
                  </select>
                </div>

                {/* Prev Page Button */}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setCurrentPage((p) => Math.max(p - 1, 1))}
                  disabled={clampedPage <= 1 || isFetching}
                  className="h-11 px-2.5 text-xs font-semibold rounded-lg border-slate-300 text-foreground disabled:opacity-40"
                >
                  <ChevronRight className="h-4 w-4 me-1 rtl:rotate-0 ltr:rotate-180" />
                  {t('common.previous')}
                </Button>

                {/* Page Numbers */}
                <div className="flex items-center gap-1">
                  {Array.from({ length: Math.min(totalPages, 5) }, (_, i) => {
                    let pageNum = i + 1;
                    if (totalPages > 5 && clampedPage > 3) {
                      pageNum = clampedPage - 2 + i;
                      if (pageNum > totalPages) pageNum = totalPages - (4 - i);
                    }

                    return (
                      <button
                        key={pageNum}
                        type="button"
                        onClick={() => setCurrentPage(pageNum)}
                        disabled={isFetching}
                        className={`h-11 w-11 text-xs font-bold tabular-nums rounded-lg transition-colors duration-200 ${
                          clampedPage === pageNum
                            ? 'bg-primary text-white'
                            : 'border border-slate-300 text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <bdi dir="ltr">{pageNum}</bdi>
                      </button>
                    );
                  })}
                </div>

                {/* Next Page Button */}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setCurrentPage((p) => Math.min(p + 1, totalPages))}
                  disabled={clampedPage >= totalPages || isFetching}
                  className="h-11 px-2.5 text-xs font-semibold rounded-lg border-slate-300 text-foreground disabled:opacity-40"
                >
                  {t('common.next')}
                  <ChevronLeft className="h-4 w-4 ms-1 rtl:rotate-0 ltr:rotate-180" />
                </Button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Dialog 1: Folder Classification Dialog (Archiver) */}
      {folderDoc && (
        <DocumentFolderDialog
          open={Boolean(folderDoc)}
          onOpenChange={(open) => {
            if (!open) setFolderDoc(null);
          }}
          document={folderDoc}
          documentType="outgoing"
          readOnly={!canOrganizeDocuments}
        />
      )}

      {/* Dialog 1b: Bulk Folder Classification Dialog */}
      {bulkFolderOpen && selectedDocs.length > 0 && (
        <DocumentFolderDialog
          open={bulkFolderOpen}
          onOpenChange={setBulkFolderOpen}
          documents={selectedDocs}
          documentType="outgoing"
          readOnly={!canOrganizeDocuments}
          onSuccess={() => setSelectedDocIds([])}
        />
      )}

      {/* Dialog 2: Delete Confirmation Dialog */}
      <AlertDialog 
        open={Boolean(deleteDoc)} 
        onOpenChange={(open) => {
          if (!open) setDeleteDoc(null);
        }}
      >
        <AlertDialogContent className="w-[95vw] sm:w-[90vw] sm:max-w-[720px] p-6 sm:p-8 bg-white rounded-xl border border-slate-300 text-start shadow-lg">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-xl sm:text-2xl font-bold text-slate-900">
              {t('outgoing.delete.title')}
            </AlertDialogTitle>
            <AlertDialogDescription className="text-base text-slate-600 mt-3 leading-relaxed">
              {t('outgoing.delete.description', {
                serialNumber: deleteDoc?.serialNumber,
                subject: deleteDoc?.subject
              })}
              <br />
              <span className="text-sm text-destructive block mt-2 font-medium">
                {t('outgoing.delete.warning')}
              </span>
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
              className="bg-destructive hover:bg-destructive text-white rounded-lg font-semibold text-base h-11 px-7 transition-colors duration-200 shadow-none inline-flex items-center gap-2"
            >
              {deleteMutation.isPending ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>{t('outgoing.delete.deleting')}</span>
                </>
              ) : (
                t('outgoing.delete.confirmButton')
              )}
            </AlertDialogAction>
            <AlertDialogCancel 
              className="rounded-lg font-medium text-base h-11 px-6 border-slate-300 text-slate-700 hover:bg-slate-100"
              disabled={deleteMutation.isPending}
            >
              {t('common.cancel')}
            </AlertDialogCancel>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Dialog 3: Transfer / Dispatch Dialog (Transférer / توجيه) */}
      <Dialog 
        open={Boolean(transferDoc)} 
        onOpenChange={(open) => {
          if (!open) setTransferDoc(null);
        }}
      >
        <DialogContent className="w-[95vw] sm:w-[90vw] sm:max-w-[720px] p-6 sm:p-8 bg-white rounded-xl border border-slate-300 text-start shadow-lg">
          <DialogHeader>
            <DialogTitle className="text-xl sm:text-2xl font-bold text-primary flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-blue-50 border border-blue-300 flex items-center justify-center text-primary shrink-0">
                <Share2 className="h-5 w-5" />
              </div>
              <span>{t('outgoing.transfer.title')}</span>
            </DialogTitle>
            <DialogDescription className="text-base text-slate-600 mt-1.5 leading-relaxed">
              {t('outgoing.transfer.description', { serialNumber: transferDoc?.serialNumber })}
            </DialogDescription>
          </DialogHeader>

          {transferDoc && (
            <div className="space-y-5 py-3">
              {/* Document mini-summary */}
              <div className="p-4 bg-slate-100 border border-slate-300 rounded-lg space-y-1.5 text-base">
                <div className="font-bold text-slate-900">
                  {t('outgoing.transfer.subjectLabel', { subject: transferDoc.subject })}
                </div>
                <div className="text-sm text-slate-700 flex items-center gap-4 tabular-nums">
                  <span>{t('outgoing.transfer.issueDateLabel', { date: formatLongDate(transferDoc.issueDate, isFr ? 'fr' : 'ar') })}</span>
                  <span>{t('outgoing.transfer.sourceLabel', { source: transferDoc.source?.name || t('outgoing.source.unspecified') })}</span>
                </div>
              </div>

              {/* Destination department */}
              <div className="space-y-2">
                <Label className="text-base font-bold text-slate-900">
                  {t('outgoing.transfer.targetDeptLabel')} <span className="text-red-600">*</span>
                </Label>
                <Select value={transferTargetDept} onValueChange={setTransferTargetDept}>
                  <SelectTrigger className="h-11 text-base border-slate-300 rounded-lg bg-white text-slate-900">
                    <SelectValue placeholder={t('outgoing.transfer.targetDeptPlaceholder')} />
                  </SelectTrigger>
                  <SelectContent className="rounded-lg border-slate-300 text-base">
                    {departments.map((dept) => (
                      <SelectItem key={dept._id} value={dept._id} className="text-base py-2">
                        {dept.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* Instructions / Orientation note */}
              <div className="space-y-2">
                <Label className="text-base font-bold text-slate-900">
                  {t('outgoing.transfer.notesLabel')}
                </Label>
                <Textarea
                  value={transferNotes}
                  onChange={(e) => setTransferNotes(e.target.value)}
                  placeholder={t('outgoing.transfer.notesPlaceholder')}
                  className="text-base border-slate-300 rounded-lg min-h-[100px] p-3 bg-white text-slate-900 focus:border-primary"
                />
              </div>
            </div>
          )}

          <DialogFooter className="flex flex-col-reverse sm:flex-row gap-3 pt-4 border-t border-slate-300 mt-2">
            <Button
              type="button"
              onClick={handleTransferSubmit}
              disabled={isTransferSubmitting}
              className="h-11 px-7 bg-primary hover:bg-primary-dark text-white rounded-lg font-semibold text-base transition-colors duration-200 shadow-none"
            >
              {isTransferSubmitting ? t('outgoing.transfer.submitting') : t('outgoing.transfer.confirmButton')}
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => setTransferDoc(null)}
              className="h-11 px-6 rounded-lg font-medium text-base border-slate-300 text-slate-700 hover:bg-slate-100"
              disabled={isTransferSubmitting}
            >
              {t('common.cancel')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Document Preview Modal */}
      <DocumentPreviewModal
        open={Boolean(previewDoc)}
        onClose={() => setPreviewDoc(null)}
        document={previewDoc}
        direction="outgoing"
      />

      {/* Quick Slide-Over PDF Preview Sheet */}
      <QuickPdfPreviewSheet
        open={Boolean(quickPdfDoc)}
        onOpenChange={(open) => {
          if (!open) setQuickPdfDoc(null);
        }}
        document={quickPdfDoc}
        direction="outgoing"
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

export default OutgoingDocumentsPage;
