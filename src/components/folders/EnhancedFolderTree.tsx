import React, { useState, useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { 
  Folder, 
  FolderOpen, 
  ChevronDown, 
  ChevronRight, 
  FileText, 
  Archive, 
  Search, 
  Plus, 
  Edit3, 
  Trash2, 
  MoveRight, 
  Info, 
  ExternalLink,
  ChevronsDown,
  ChevronsUp,
  FolderPlus,
  AlertCircle,
  RefreshCw
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState } from '@/components/ui/empty-state';
import { Textarea } from '@/components/ui/textarea';
import { 
  Dialog, 
  DialogContent, 
  DialogHeader, 
  DialogTitle, 
  DialogFooter 
} from '@/components/ui/dialog';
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
  getFolders, 
  getFolderDocuments, 
  createFolder, 
  updateFolder, 
  deleteFolder, 
  changeFolderStatus 
} from '@/services/folderService';
import { useAuth } from '@/contexts/AuthContext';
import { Folder as FolderType } from '@/types';
import FolderContextMenu from './FolderContextMenu';
import FolderMoveDialog from './FolderMoveDialog';
import FolderDetailsDialog from './FolderDetailsDialog';
import { FolderDocumentsModal } from './FolderDocumentsModal';
import DragDropWrapper from '@/components/common/DragDropWrapper';

interface EnhancedFolderTreeProps {
  onFolderSelect?: (folder: FolderType | null) => void;
  selectedFolderId?: string | null;
  departmentId?: string;
  readOnly?: boolean;
}

const EnhancedFolderTree: React.FC<EnhancedFolderTreeProps> = ({
  onFolderSelect,
  selectedFolderId,
  departmentId,
  readOnly = false
}) => {
  const { currentUser } = useAuth();
  const queryClient = useQueryClient();
  
  const [expandedFolders, setExpandedFolders] = useState<Set<string>>(new Set());
  const [documentCounts, setDocumentCounts] = useState<Record<string, number>>({});
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'En cours' | 'Fermé'>('all');
  
  // Dialog states
  const [isCreateDialogOpen, setIsCreateDialogOpen] = useState(false);
  const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
  const [isMoveDialogOpen, setIsMoveDialogOpen] = useState(false);
  const [isDetailsDialogOpen, setIsDetailsDialogOpen] = useState(false);
  const [isDocsModalOpen, setIsDocsModalOpen] = useState(false);
  
  const [selectedFolder, setSelectedFolder] = useState<FolderType | null>(null);
  const [folderToDelete, setFolderToDelete] = useState<FolderType | null>(null);
  const [parentFolderId, setParentFolderId] = useState<string | null>(null);
  
  // Form state
  const [formName, setFormName] = useState('');
  const [formDescription, setFormDescription] = useState('');

  const { t } = useTranslation();
  const targetDepartmentId = departmentId || currentUser?.activeDepartment?._id;
  const canManageFolders = currentUser?.role === 'AdminDepartment' && !readOnly;

  const { data: folders, isLoading, isError, refetch } = useQuery({
    queryKey: ['folders', targetDepartmentId],
    queryFn: () => getFolders(targetDepartmentId),
    enabled: !!targetDepartmentId,
  });

  // Fetch document counts for all folders
  useEffect(() => {
    if (folders && folders.length > 0) {
      folders.forEach(async (folder) => {
        try {
          const documents = await getFolderDocuments(folder._id);
          const count = (documents.incomingDocuments?.length || 0) + (documents.outgoingDocuments?.length || 0);
          setDocumentCounts(prev => ({ ...prev, [folder._id]: count }));
        } catch (error) {
          console.error(`Error fetching documents for folder ${folder._id}:`, error);
        }
      });
    }
  }, [folders]);

  // Mutations
  const createFolderMutation = useMutation({
    mutationFn: (data: { name: string; description: string; parentId: string | null; department: string }) =>
      createFolder(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['folders'] });
      toast.success('تم إنشاء المجلد بنجاح');
      setIsCreateDialogOpen(false);
      setFormName('');
      setFormDescription('');
      setParentFolderId(null);
    },
    onError: (error: unknown) => {
      const msg = (error as { response?: { data?: { message?: string } } })?.response?.data?.message;
      toast.error(msg || 'فشل في إنشاء المجلد');
    },
  });

  const updateFolderMutation = useMutation({
    mutationFn: ({ id, folderData }: { id: string; folderData: Partial<FolderType> }) =>
      updateFolder(id, folderData),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['folders'] });
      toast.success('تم تحديث بيانات المجلد بنجاح');
      setIsEditDialogOpen(false);
      setSelectedFolder(null);
      setFormName('');
      setFormDescription('');
    },
    onError: (error: unknown) => {
      const msg = (error as { response?: { data?: { message?: string } } })?.response?.data?.message;
      toast.error(msg || 'فشل في تحديث المجلد');
    },
  });

  const deleteFolderMutation = useMutation({
    mutationFn: deleteFolder,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['folders'] });
      toast.success('تم حذف المجلد بنجاح');
      setIsDeleteDialogOpen(false);
      setFolderToDelete(null);
      if (selectedFolderId === folderToDelete?._id && onFolderSelect) {
        onFolderSelect(null);
      }
    },
    onError: (error: unknown) => {
      setIsDeleteDialogOpen(false);
      setFolderToDelete(null);
      const msg = (error as { response?: { data?: { message?: string } } })?.response?.data?.message;
      toast.error(msg || 'فشل في حذف المجلد');
    },
  });

  const toggleStatusMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: 'En cours' | 'Fermé' }) =>
      changeFolderStatus(id, status),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['folders'] });
      toast.success('تم تحديث حالة المجلد بنجاح');
    },
    onError: (error: unknown) => {
      const msg = (error as { response?: { data?: { message?: string } } })?.response?.data?.message;
      toast.error(msg || 'فشل في تغيير حالة المجلد');
    },
  });

  const rootFolders = useMemo(() => {
    return folders?.filter(folder => !folder.parent) || [];
  }, [folders]);

  const subfolders = useMemo(() => {
    return folders?.filter(folder => folder.parent) || [];
  }, [folders]);

  const getSubfolders = (parentId: string) => {
    return subfolders.filter(folder => {
      const pId = typeof folder.parent === 'string' ? folder.parent : folder.parent?._id;
      return pId === parentId;
    });
  };

  const toggleExpanded = (folderId: string) => {
    const newExpanded = new Set(expandedFolders);
    if (newExpanded.has(folderId)) {
      newExpanded.delete(folderId);
    } else {
      newExpanded.add(folderId);
    }
    setExpandedFolders(newExpanded);
  };

  const expandAll = () => {
    if (folders) {
      setExpandedFolders(new Set(folders.map(f => f._id)));
    }
  };

  const collapseAll = () => {
    setExpandedFolders(new Set());
  };

  const handleOpenCreate = (parentId: string | null = null) => {
    setParentFolderId(parentId);
    setFormName('');
    setFormDescription('');
    setIsCreateDialogOpen(true);
  };

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formName.trim()) {
      toast.error('يرجى إدخال اسم المجلد');
      return;
    }
    if (!targetDepartmentId) {
      toast.error('لم يتم العثور على المصلحة الإدارية');
      return;
    }

    createFolderMutation.mutate({
      name: formName.trim(),
      description: formDescription.trim(),
      parentId: parentFolderId,
      department: targetDepartmentId
    });
  };

  const handleOpenEdit = (folder: FolderType) => {
    setSelectedFolder(folder);
    setFormName(folder.name);
    setFormDescription(folder.description || '');
    setIsEditDialogOpen(true);
  };

  const handleEditSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFolder || !formName.trim()) {
      toast.error('يرجى إدخال اسم المجلد');
      return;
    }

    updateFolderMutation.mutate({
      id: selectedFolder._id,
      folderData: {
        name: formName.trim(),
        description: formDescription.trim()
      }
    });
  };

  const handleOpenDelete = (folder: FolderType) => {
    setFolderToDelete(folder);
    setIsDeleteDialogOpen(true);
  };

  const handleConfirmDelete = () => {
    if (folderToDelete) {
      deleteFolderMutation.mutate(folderToDelete._id);
    }
  };

  const handleOpenDocuments = (folder: FolderType) => {
    if (onFolderSelect) {
      onFolderSelect(folder);
    } else {
      setSelectedFolder(folder);
      setIsDocsModalOpen(true);
    }
  };

  const handleToggleStatus = (folder: FolderType) => {
    const nextStatus = folder.status === 'En cours' ? 'Fermé' : 'En cours';
    toggleStatusMutation.mutate({ id: folder._id, status: nextStatus });
  };

  // Filter root folders
  const filteredRootFolders = useMemo(() => {
    return rootFolders.filter(folder => {
      const matchesSearch = !searchTerm.trim() || 
        folder.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        (folder.description && folder.description.toLowerCase().includes(searchTerm.toLowerCase()));
      
      const matchesStatus = statusFilter === 'all' || folder.status === statusFilter;

      return matchesSearch && matchesStatus;
    });
  }, [rootFolders, searchTerm, statusFilter]);

  const totalDocumentsAll = useMemo(() => {
    return Object.values(documentCounts).reduce((acc, curr) => acc + curr, 0);
  }, [documentCounts]);

  const renderFolderNode = (folder: FolderType, level: number = 0) => {
    const children = getSubfolders(folder._id);
    const hasChildren = children.length > 0;
    const isExpanded = expandedFolders.has(folder._id);
    const isSelected = selectedFolderId === folder._id;
    const docCount = documentCounts[folder._id] || 0;

    return (
      <div key={folder._id} className="select-none">
        <FolderContextMenu
          folder={folder}
          onEdit={handleOpenEdit}
          onDelete={handleOpenDelete}
          onCreateSubfolder={(pId) => handleOpenCreate(pId)}
          onMove={(f) => { setSelectedFolder(f); setIsMoveDialogOpen(true); }}
          onToggleStatus={handleToggleStatus}
          onViewDetails={(f) => { setSelectedFolder(f); setIsDetailsDialogOpen(true); }}
          onOpenDocuments={handleOpenDocuments}
          readOnly={!canManageFolders}
        >
          <DragDropWrapper
            dragType="folder"
            dragData={folder}
            dropTypes={['folder', 'document']}
            className={`flex items-center justify-between gap-3 p-3 sm:p-3.5 rounded-lg border transition-colors duration-150 min-h-[52px] ${
              isSelected 
                ? 'bg-amber-50 border-amber-400/80 text-warning-text shadow-sm' 
                : 'bg-white hover:bg-slate-100 border-slate-300 text-slate-800 shadow-2xs'
            }`}
            style={{ marginRight: `${level * 24}px` }}
          >
            <div className="flex items-center gap-2.5 flex-1 min-w-0">
              {hasChildren ? (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleExpanded(folder._id);
                  }}
                  className="h-8 w-8 min-h-[32px] min-w-[32px] flex items-center justify-center rounded-lg hover:bg-slate-200 text-slate-600 transition-colors duration-150"
                  title={isExpanded ? 'طي المجلد' : 'توسيع المجلد'}
                >
                  {isExpanded ? (
                    <ChevronDown className="h-4 w-4 text-primary" />
                  ) : (
                    <ChevronRight className="h-4 w-4 text-slate-700 rotate-180" />
                  )}
                </button>
              ) : (
                <div className="w-8" />
              )}

              <div 
                className="flex items-center gap-2.5 cursor-pointer flex-1 min-w-0"
                onClick={() => handleOpenDocuments(folder)}
              >
                {folder.status === 'Fermé' ? (
                  <Archive className="h-5 w-5 text-slate-700 flex-shrink-0" />
                ) : isExpanded || hasChildren ? (
                  <FolderOpen className="h-5 w-5 text-primary flex-shrink-0" />
                ) : (
                  <Folder className="h-5 w-5 text-primary flex-shrink-0" />
                )}

                <span className="font-bold text-sm sm:text-base text-foreground truncate max-w-[280px] sm:max-w-md">
                  {folder.name}
                </span>

                {folder.description && (
                  <span className="text-xs sm:text-sm text-slate-700 truncate hidden md:inline">
                    — {folder.description}
                  </span>
                )}
              </div>
            </div>

            {/* Badges and Quick Actions */}
            <div className="flex items-center gap-2.5 flex-shrink-0">
              {/* Document count badge */}
              <button
                type="button"
                onClick={() => handleOpenDocuments(folder)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-amber-100 text-amber-800 border border-amber-300 hover:bg-amber-200/70 transition-colors duration-150 tabular-nums"
                title="عرض المستندات المصنفة"
              >
                <FileText className="h-3.5 w-3.5" />
                <span>{docCount}</span>
              </button>

              {/* Status badge */}
              <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-bold ${
                folder.status === 'En cours'
                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-300'
                  : 'bg-slate-100 text-slate-600 border border-slate-300'
              }`}>
                {folder.status === 'En cours' ? 'نشط' : 'مغلق'}
              </span>

              {/* Action buttons */}
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => handleOpenDocuments(folder)}
                  className="h-8 w-8 min-h-[32px] min-w-[32px] rounded-lg flex items-center justify-center text-slate-700 hover:text-primary hover:bg-slate-100 transition-colors duration-150"
                  title="عرض المستندات"
                >
                  <ExternalLink className="h-4 w-4" />
                </button>

                {canManageFolders && (
                  <>
                    <button
                      type="button"
                      onClick={() => handleOpenCreate(folder._id)}
                      className="h-8 w-8 min-h-[32px] min-w-[32px] rounded-lg flex items-center justify-center text-slate-700 hover:text-primary hover:bg-slate-100 transition-colors duration-150"
                      title="إنشاء مجلد فرعي"
                    >
                      <FolderPlus className="h-4 w-4" />
                    </button>
                    
                    <button
                      type="button"
                      onClick={() => handleOpenEdit(folder)}
                      className="h-8 w-8 min-h-[32px] min-w-[32px] rounded-lg flex items-center justify-center text-slate-700 hover:text-foreground hover:bg-slate-100 transition-colors duration-150"
                      title="تعديل المجلد"
                    >
                      <Edit3 className="h-4 w-4" />
                    </button>

                    <button
                      type="button"
                      onClick={() => handleOpenDelete(folder)}
                      className="h-8 w-8 min-h-[32px] min-w-[32px] rounded-lg flex items-center justify-center text-slate-700 hover:text-red-600 hover:bg-red-50 transition-colors duration-150"
                      title="حذف المجلد"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </>
                )}
              </div>
            </div>
          </DragDropWrapper>
        </FolderContextMenu>

        {/* Render children */}
        {hasChildren && isExpanded && (
          <div className="mt-1.5 space-y-1.5 ps-4 border-s-2 border-slate-200">
            {children.map(child => renderFolderNode(child, level + 1))}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-5">
      {/* Metrics Row - Institutional KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-300 border-t-2 border-t-slate-400 rounded-lg p-4 sm:p-5 shadow-sm flex items-center justify-between gap-3">
          <div>
            <span className="text-xs sm:text-sm font-semibold text-slate-700 block">إجمالي المجلدات</span>
            <span className="text-2xl sm:text-3xl font-bold text-foreground tabular-nums mt-1 block">{folders?.length || 0}</span>
          </div>
          <div className="p-2.5 rounded-lg bg-slate-100 text-slate-600 border border-slate-300 shrink-0">
            <Folder className="h-5 w-5" />
          </div>
        </div>

        <div className="bg-white border border-slate-300 border-t-2 border-t-[#2c5282] rounded-lg p-4 sm:p-5 shadow-sm flex items-center justify-between gap-3">
          <div>
            <span className="text-xs sm:text-sm font-semibold text-slate-700 block">المجلدات الرئيسية</span>
            <span className="text-2xl sm:text-3xl font-bold text-primary tabular-nums mt-1 block">{rootFolders.length}</span>
          </div>
          <div className="p-2.5 rounded-lg bg-blue-50 text-primary border border-blue-300 shrink-0">
            <FolderOpen className="h-5 w-5" />
          </div>
        </div>

        <div className="bg-white border border-slate-300 border-t-2 border-t-indigo-500 rounded-lg p-4 sm:p-5 shadow-sm flex items-center justify-between gap-3">
          <div>
            <span className="text-xs sm:text-sm font-semibold text-slate-700 block">المجلدات الفرعية</span>
            <span className="text-2xl sm:text-3xl font-bold text-indigo-700 tabular-nums mt-1 block">{subfolders.length}</span>
          </div>
          <div className="p-2.5 rounded-lg bg-indigo-50 text-indigo-700 border border-indigo-300 shrink-0">
            <FolderPlus className="h-5 w-5" />
          </div>
        </div>

        <div className="bg-white border border-slate-300 border-t-2 border-t-amber-500 rounded-lg p-4 sm:p-5 shadow-sm flex items-center justify-between gap-3">
          <div>
            <span className="text-xs sm:text-sm font-semibold text-slate-700 block">المستندات المصنفة</span>
            <span className="text-2xl sm:text-3xl font-bold text-amber-700 tabular-nums mt-1 block">{totalDocumentsAll}</span>
          </div>
          <div className="p-2.5 rounded-lg bg-amber-50 text-amber-700 border border-amber-300 shrink-0">
            <FileText className="h-5 w-5" />
          </div>
        </div>
      </div>

      {/* Action and Filter Bar */}
      <div className="bg-white border border-slate-300 rounded-lg p-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 shadow-sm">
        <div className="flex items-center gap-3 flex-1 max-w-xl">
          <div className="relative flex-1">
            <Search className="absolute start-3.5 top-1/2 -translate-y-1/2 h-5 w-5 text-slate-700" />
            <Input
              placeholder="البحث بالاسم أو الوصف في المجلدات..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="h-11 min-h-[44px] ps-11 pe-4 text-sm sm:text-base bg-white border-slate-300 text-slate-900 rounded-lg focus:border-primary"
            />
          </div>

          <div className="flex items-center border border-slate-300 rounded-lg overflow-hidden h-11 min-h-[44px] shrink-0">
            <button
              type="button"
              onClick={() => setStatusFilter('all')}
              className={`h-full px-3.5 text-xs sm:text-sm font-bold transition-colors duration-150 ${
                statusFilter === 'all'
                  ? 'bg-primary text-white'
                  : 'bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              الكل
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter('En cours')}
              className={`h-full px-3.5 text-xs sm:text-sm font-bold transition-colors duration-150 border-x border-slate-300 ${
                statusFilter === 'En cours'
                  ? 'bg-primary text-white'
                  : 'bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              نشط
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter('Fermé')}
              className={`h-full px-3.5 text-xs sm:text-sm font-bold transition-colors duration-150 ${
                statusFilter === 'Fermé'
                  ? 'bg-primary text-white'
                  : 'bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              مغلق
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <Button
            type="button"
            variant="outline"
            onClick={expandAll}
            className="h-11 min-h-[44px] px-4 text-sm font-semibold rounded-lg border-slate-300 text-slate-700 hover:bg-slate-50 flex items-center gap-2"
            title="توسيع جميع المجلدات"
          >
            <ChevronsDown className="h-4 w-4 text-slate-700" />
            <span>توسيع الكل</span>
          </Button>

          <Button
            type="button"
            variant="outline"
            onClick={collapseAll}
            className="h-11 min-h-[44px] px-4 text-sm font-semibold rounded-lg border-slate-300 text-slate-700 hover:bg-slate-50 flex items-center gap-2"
            title="طي جميع المجلدات"
          >
            <ChevronsUp className="h-4 w-4 text-slate-700" />
            <span>طي الكل</span>
          </Button>

          {canManageFolders && (
            <Button
              type="button"
              onClick={() => handleOpenCreate(null)}
              className="h-11 min-h-[44px] px-5 text-sm sm:text-base rounded-lg bg-primary hover:bg-primary-dark text-white font-bold flex items-center gap-2 transition-colors duration-150 shadow-sm"
            >
              <Plus className="h-5 w-5" />
              <span>إنشاء مجلد رئيسي</span>
            </Button>
          )}
        </div>
      </div>

      {/* Tree Content Area */}
      <div className="bg-white border border-slate-300 rounded-lg p-4 sm:p-6 min-h-[420px] shadow-sm">
        {isLoading ? (
          <div className="space-y-3 py-4" aria-busy="true" aria-label={t('folders.loading')}>
            {Array.from({ length: 6 }).map((_, idx) => (
              <div key={idx} className="flex items-center gap-3 p-2">
                <Skeleton className="h-5 w-5 rounded shrink-0" />
                <Skeleton className="h-5 flex-1 max-w-md" />
                <Skeleton className="h-5 w-16 shrink-0" />
              </div>
            ))}
          </div>
        ) : isError ? (
          <EmptyState
            icon={<AlertCircle className="h-6 w-6 text-destructive" />}
            title={t('folders.error.title')}
            description={t('folders.error.description')}
            className="border-red-200 bg-red-50"
            action={
              <Button
                type="button"
                onClick={() => refetch()}
                className="h-11 px-5 bg-primary hover:bg-primary-dark text-white text-base font-semibold rounded-lg inline-flex items-center gap-2"
              >
                <RefreshCw className="h-4 w-4" />
                <span>{t('common.retry')}</span>
              </Button>
            }
          />
        ) : filteredRootFolders.length === 0 ? (
          <EmptyState
            icon={<Folder className="h-6 w-6 text-primary" />}
            title={searchTerm ? t('folders.empty.searchTitle') : t('folders.empty.noFoldersTitle')}
            className="border-0 bg-transparent py-10"
            action={
              canManageFolders && !searchTerm ? (
                <Button
                  type="button"
                  onClick={() => handleOpenCreate(null)}
                  className="h-11 min-h-[44px] px-6 text-base rounded-lg border border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100 font-bold inline-flex items-center gap-2 transition-colors duration-150"
                >
                  <Plus className="h-5 w-5" />
                  <span>{t('folders.empty.createFirst')}</span>
                </Button>
              ) : undefined
            }
          />
        ) : (
          <div className="space-y-2 max-h-[650px] overflow-y-auto px-1 custom-scrollbar">
            {filteredRootFolders.map(folder => renderFolderNode(folder, 0))}
          </div>
        )}
      </div>

      {/* Create Dialog */}
      <Dialog open={isCreateDialogOpen} onOpenChange={setIsCreateDialogOpen}>
        <DialogContent className="w-[95vw] sm:w-[90vw] sm:max-w-[720px] bg-white border border-slate-300 rounded-xl p-0 overflow-hidden shadow-lg text-base">
          <DialogHeader className="p-6 bg-slate-100 border-b border-slate-300 text-start">
            <DialogTitle className="flex items-center gap-3 text-xl sm:text-2xl font-bold text-primary">
              <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center text-primary shrink-0">
                <FolderPlus className="h-5 w-5" />
              </div>
              <span>{parentFolderId ? 'إنشاء مجلد فرعي' : 'إنشاء مجلد رئيسي جديد'}</span>
            </DialogTitle>
          </DialogHeader>

          <form onSubmit={handleCreateSubmit} className="p-6 space-y-5">
            <div>
              <label className="block text-base font-bold text-foreground mb-2">
                اسم المجلد <span className="text-red-500">*</span>
              </label>
              <Input
                placeholder="أدخل اسم المجلد الإداري..."
                value={formName}
                onChange={(e) => setFormName(e.target.value)}
                className="h-12 text-base bg-white border-slate-300 text-slate-900 rounded-lg focus:border-primary"
                autoFocus
                required
              />
            </div>

            <div>
              <label className="block text-base font-bold text-foreground mb-2">
                وصف المجلد (اختياري)
              </label>
              <Textarea
                placeholder="وصف مختصر لمحتوى هذا المجلد أو طبيعة الوثائق المودعة به..."
                value={formDescription}
                onChange={(e) => setFormDescription(e.target.value)}
                className="text-base bg-white border-slate-300 text-slate-900 rounded-lg min-h-[100px] p-3 focus:border-primary"
              />
            </div>

            <DialogFooter className="pt-4 border-t border-slate-300 flex-row-reverse justify-start gap-3">
              <Button
                type="submit"
                disabled={createFolderMutation.isPending}
                className="h-11 px-7 rounded-lg bg-primary hover:bg-primary-dark text-white text-base font-semibold shadow-sm"
              >
                {createFolderMutation.isPending ? 'جاري الإنشاء...' : 'حفظ وإنشاء'}
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsCreateDialogOpen(false)}
                className="h-11 px-6 rounded-lg border-slate-300 text-slate-700 hover:bg-slate-100 text-base font-medium"
              >
                إلغاء
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Edit Dialog */}
      <Dialog open={isEditDialogOpen} onOpenChange={setIsEditDialogOpen}>
        <DialogContent className="w-[95vw] sm:w-[90vw] sm:max-w-[720px] bg-white border border-slate-300 rounded-xl p-0 overflow-hidden shadow-lg text-base">
          <DialogHeader className="p-6 bg-slate-100 border-b border-slate-300 text-start">
            <DialogTitle className="flex items-center gap-3 text-xl sm:text-2xl font-bold text-primary">
              <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center text-primary shrink-0">
                <Edit3 className="h-5 w-5" />
              </div>
              <span>تعديل المجلد: {selectedFolder?.name}</span>
            </DialogTitle>
          </DialogHeader>

          <form onSubmit={handleEditSubmit} className="p-6 space-y-5">
            <div>
              <label className="block text-base font-bold text-foreground mb-2">
                اسم المجلد <span className="text-red-500">*</span>
              </label>
              <Input
                placeholder="اسم المجلد..."
                value={formName}
                onChange={(e) => setFormName(e.target.value)}
                className="h-12 text-base bg-white border-slate-300 text-slate-900 rounded-lg focus:border-primary"
                autoFocus
                required
              />
            </div>

            <div>
              <label className="block text-base font-bold text-foreground mb-2">
                الوصف
              </label>
              <Textarea
                placeholder="وصف محتوى المجلد..."
                value={formDescription}
                onChange={(e) => setFormDescription(e.target.value)}
                className="text-base bg-white border-slate-300 text-slate-900 rounded-lg min-h-[100px] p-3 focus:border-primary"
              />
            </div>

            <DialogFooter className="pt-4 border-t border-slate-300 flex-row-reverse justify-start gap-3">
              <Button
                type="submit"
                disabled={updateFolderMutation.isPending}
                className="h-11 px-7 rounded-lg bg-primary hover:bg-primary-dark text-white text-base font-semibold shadow-sm"
              >
                {updateFolderMutation.isPending ? 'جاري التحديث...' : 'حفظ التعديلات'}
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsEditDialogOpen(false)}
                className="h-11 px-6 rounded-lg border-slate-300 text-slate-700 hover:bg-slate-100 text-base font-medium"
              >
                إلغاء
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Delete Alert Dialog */}
      <AlertDialog open={isDeleteDialogOpen} onOpenChange={setIsDeleteDialogOpen}>
        <AlertDialogContent className="w-[95vw] sm:w-[90vw] sm:max-w-[720px] bg-white border border-slate-300 rounded-xl p-0 overflow-hidden shadow-lg text-base">
          <AlertDialogHeader className="p-6 bg-slate-100 border-b border-slate-300 text-start">
            <AlertDialogTitle className="text-xl sm:text-2xl font-bold text-red-600 flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-red-50 flex items-center justify-center text-red-600 shrink-0">
                <Trash2 className="h-5 w-5" />
              </div>
              <span>تأكيد حذف المجلد</span>
            </AlertDialogTitle>
            <AlertDialogDescription className="text-base text-slate-700 leading-relaxed mt-3">
              هل أنت متأكد من حذف المجلد <span className="font-bold text-foreground">"{folderToDelete?.name}"</span>؟
              <br />
              <span className="text-sm text-slate-700 font-medium mt-1 block">
                ملاحظة: لا يمكن حذف المجلد إذا كان يحتوي على مستندات أو مجلدات فرعية.
              </span>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="p-4 sm:p-6 bg-slate-100 border-t border-slate-300 flex flex-row-reverse justify-start gap-3">
            <AlertDialogAction
              onClick={handleConfirmDelete}
              disabled={deleteFolderMutation.isPending}
              className="h-11 px-7 rounded-lg bg-red-600 hover:bg-red-700 text-white font-semibold text-base shadow-sm"
            >
              {deleteFolderMutation.isPending ? 'جاري الحذف...' : 'نعم، احذف المجلد'}
            </AlertDialogAction>
            <AlertDialogCancel 
              onClick={() => setIsDeleteDialogOpen(false)}
              className="h-11 px-6 rounded-lg border-slate-300 text-slate-700 hover:bg-slate-100 text-base font-medium"
            >
              إلغاء
            </AlertDialogCancel>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Move Dialog */}
      <FolderMoveDialog
        open={isMoveDialogOpen}
        onOpenChange={setIsMoveDialogOpen}
        folder={selectedFolder}
        departmentId={targetDepartmentId}
      />

      {/* Details Dialog */}
      <FolderDetailsDialog
        open={isDetailsDialogOpen}
        onOpenChange={setIsDetailsDialogOpen}
        folder={selectedFolder}
        documentCount={selectedFolder ? documentCounts[selectedFolder._id] || 0 : 0}
      />

      {/* Documents Modal (uniquement si non géré par le composant parent) */}
      {!onFolderSelect && (
        <FolderDocumentsModal
          selectedFolder={selectedFolder}
          isOpen={isDocsModalOpen}
          onClose={() => { setIsDocsModalOpen(false); setSelectedFolder(null); }}
          canManage={canManageFolders}
        />
      )}
    </div>
  );
};

export default EnhancedFolderTree;
