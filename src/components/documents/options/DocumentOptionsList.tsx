import React, { useState, useMemo } from 'react';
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
  Edit3,
  Trash2,
  Eye,
  EyeOff,
  FileText,
  Search,
  RotateCcw,
  Table as TableIcon,
  Grid as GridIcon,
  ChevronRight,
  ChevronLeft,
  ArrowUpDown,
  CheckCircle2,
  XCircle,
  Clock,
  User,
  Layers,
  Inbox,
  Send,
  Building2,
  Bookmark,
} from 'lucide-react';
import { DocumentOption } from '@/services/documentOptionsService';
import { formatLongDate } from '@/utils/formatDate';
import { useDirection } from '@/i18n/useDirection';

interface DocumentOptionsListProps {
  options: DocumentOption[];
  onEdit: (option: DocumentOption) => void;
  onDelete: (id: string) => void;
  onToggleActive: (id: string, isActive: boolean) => void;
  isLoading?: boolean;
  selectedCategoryFilter?: string;
  onSelectCategoryFilter?: (category: string) => void;
  summaryCounts?: {
    total: number;
    active: number;
    inactive: number;
  };
  readOnly?: boolean;
}

export const DocumentOptionsList: React.FC<DocumentOptionsListProps> = ({
  options,
  onEdit,
  onDelete,
  onToggleActive,
  isLoading = false,
  selectedCategoryFilter = 'all',
  onSelectCategoryFilter,
  summaryCounts,
  readOnly = false,
}) => {
  const { dir } = useDirection();
  const [searchTerm, setSearchTerm] = useState('');
  const [internalCategoryFilter, setInternalCategoryFilter] =
    useState<string>(selectedCategoryFilter);
  const [documentTypeFilter, setDocumentTypeFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<string>('newest');
  const [viewMode, setViewMode] = useState<'table' | 'grid'>('table');
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(10);

  React.useEffect(() => {
    setInternalCategoryFilter(selectedCategoryFilter);
    setCurrentPage(1);
  }, [selectedCategoryFilter]);

  const handleCategoryChange = (val: string) => {
    setInternalCategoryFilter(val);
    setCurrentPage(1);
    if (onSelectCategoryFilter) {
      onSelectCategoryFilter(val);
    }
  };

  const getCategoryLabel = (category: string) => {
    const labels: Record<string, string> = {
      activity: 'النشاط',
      source: 'المصدر',
      typeDocument: 'نوع الوثيقة',
      assignedTo: 'مخصص إلى',
      pourInfo: 'للإعلام',
    };
    return labels[category] || category;
  };

  const getDocumentTypeLabel = (documentType: string) => {
    const labels: Record<string, string> = {
      incoming: 'وثائق واردة',
      outgoing: 'وثائق صادرة',
      both: 'كلا النوعين',
    };
    return labels[documentType] || documentType;
  };

  const getCategoryIcon = (category: string) => {
    switch (category) {
      case 'activity':
        return <Bookmark className="h-3.5 w-3.5" />;
      case 'source':
        return <Building2 className="h-3.5 w-3.5" />;
      case 'typeDocument':
        return <FileText className="h-3.5 w-3.5" />;
      case 'assignedTo':
        return <Inbox className="h-3.5 w-3.5" />;
      case 'pourInfo':
        return <Send className="h-3.5 w-3.5" />;
      default:
        return <Layers className="h-3.5 w-3.5" />;
    }
  };

  const handleResetFilters = () => {
    setSearchTerm('');
    setInternalCategoryFilter('all');
    setDocumentTypeFilter('all');
    setStatusFilter('all');
    setSortBy('newest');
    setCurrentPage(1);
    if (onSelectCategoryFilter) {
      onSelectCategoryFilter('all');
    }
  };

  const filteredAndSortedOptions = useMemo(() => {
    return options
      .filter((option) => {
        if (
          searchTerm.trim() &&
          !option.value.toLowerCase().includes(searchTerm.toLowerCase().trim())
        ) {
          return false;
        }
        if (internalCategoryFilter !== 'all' && option.category !== internalCategoryFilter) {
          return false;
        }
        if (documentTypeFilter !== 'all') {
          if (
            documentTypeFilter === 'incoming' &&
            option.documentType !== 'incoming' &&
            option.documentType !== 'both'
          ) {
            return false;
          }
          if (
            documentTypeFilter === 'outgoing' &&
            option.documentType !== 'outgoing' &&
            option.documentType !== 'both'
          ) {
            return false;
          }
          if (documentTypeFilter === 'both' && option.documentType !== 'both') {
            return false;
          }
        }
        if (statusFilter !== 'all') {
          if (statusFilter === 'active' && !option.isActive) return false;
          if (statusFilter === 'inactive' && option.isActive) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'newest') {
          return new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime();
        }
        if (sortBy === 'oldest') {
          return new Date(a.createdAt || 0).getTime() - new Date(b.createdAt || 0).getTime();
        }
        if (sortBy === 'alpha-asc') {
          return a.value.localeCompare(b.value, 'ar');
        }
        if (sortBy === 'alpha-desc') {
          return b.value.localeCompare(a.value, 'ar');
        }
        return 0;
      });
  }, [options, searchTerm, internalCategoryFilter, documentTypeFilter, statusFilter, sortBy]);

  const totalFiltered = filteredAndSortedOptions.length;
  const totalPages = Math.ceil(totalFiltered / pageSize) || 1;
  const clampedPage = Math.min(Math.max(currentPage, 1), totalPages);

  const startIndex = (clampedPage - 1) * pageSize;
  const endIndex = Math.min(startIndex + pageSize, totalFiltered);
  const paginatedOptions = filteredAndSortedOptions.slice(startIndex, endIndex);

  const hasActiveFilters = Boolean(
    searchTerm.trim() ||
      internalCategoryFilter !== 'all' ||
      documentTypeFilter !== 'all' ||
      statusFilter !== 'all' ||
      sortBy !== 'newest'
  );

  const totalCount = summaryCounts?.total ?? options.length;
  const activeCount = summaryCounts?.active ?? options.filter((o) => o.isActive).length;
  const inactiveCount = summaryCounts?.inactive ?? totalCount - activeCount;

  const highlightMatch = (text: string, query: string) => {
    if (!query || !query.trim()) return text;
    const parts = text.split(new RegExp(`(${query})`, 'gi'));
    return (
      <>
        {parts.map((part, i) =>
          part.toLowerCase() === query.toLowerCase() ? (
            <mark key={i} className="bg-gold text-warning-text px-1 py-0.5 rounded font-bold">
              {part}
            </mark>
          ) : (
            part
          )
        )}
      </>
    );
  };

  return (
    <div dir={dir} className="min-w-0">
      {/* Toolbar: Concise Title + Inline Status/Count Strip + View Switcher */}
      <div className="px-4 sm:px-5 py-3.5 border-b border-slate-300 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <Layers className="h-4 w-4 text-primary" />
            <span>قائمة الخيارات</span>
          </h2>

          {/* Compact inline status/count strip */}
          <div className="inline-flex items-center flex-wrap gap-1.5 text-xs tabular-nums">
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 border border-slate-300 font-semibold">
              <span>الإجمالي:</span>
              <bdi dir="ltr">{totalCount}</bdi>
            </span>
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-300 font-semibold">
              <CheckCircle2 className="h-3 w-3" />
              <span>مفعلة:</span>
              <bdi dir="ltr">{activeCount}</bdi>
            </span>
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-300 font-semibold">
              <XCircle className="h-3 w-3" />
              <span>معطلة:</span>
              <bdi dir="ltr">{inactiveCount}</bdi>
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <span className="text-xs font-semibold text-slate-900 tabular-nums">
            المعروض: <strong className="text-slate-950"><bdi dir="ltr">{totalFiltered}</bdi></strong>
          </span>

          {/* View Toggle */}
          <div className="inline-flex items-center border border-slate-300 rounded-md overflow-hidden bg-white">
            <button
              type="button"
              onClick={() => setViewMode('table')}
              aria-label="عرض كجدول بيانات"
              className={`h-9 px-3 text-xs font-semibold flex items-center gap-1.5 transition-colors ${
                viewMode === 'table'
                  ? 'bg-primary text-white'
                  : 'text-slate-900 hover:bg-slate-50'
              }`}
              title="عرض كجدول بيانات"
            >
              <TableIcon className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">جدول</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              aria-label="عرض كبطاقات"
              className={`h-9 px-3 text-xs font-semibold flex items-center gap-1.5 border-s border-slate-300 transition-colors ${
                viewMode === 'grid'
                  ? 'bg-primary text-white'
                  : 'text-slate-900 hover:bg-slate-50'
              }`}
              title="عرض كبطاقات"
            >
              <GridIcon className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">بطاقات</span>
            </button>
          </div>
        </div>
      </div>

      {/* Inline Filter Bar (no nested card) */}
      <div className="px-4 sm:px-5 py-3.5 bg-slate-100 border-b border-slate-300 space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-3">
          {/* Search Input */}
          <div className="relative lg:col-span-2">
            <Search className="absolute start-3 top-1/2 -translate-y-1/2 text-slate-800 h-4 w-4 pointer-events-none" />
            <Input
              placeholder="ابحث بقيمة الخيار..."
              value={searchTerm}
              onChange={(e) => {
                setSearchTerm(e.target.value);
                setCurrentPage(1);
              }}
              className="h-10 ps-9 text-sm text-start border-slate-300 rounded-md bg-white text-slate-900 placeholder:text-slate-600 focus:border-primary focus:ring-1 focus:ring-primary"
            />
          </div>

          {/* Category Filter */}
          <div>
            <Select value={internalCategoryFilter} onValueChange={handleCategoryChange}>
              <SelectTrigger className="h-10 text-sm text-start border-slate-300 rounded-md bg-white">
                <SelectValue placeholder="الفئة" />
              </SelectTrigger>
              <SelectContent dir={dir}>
                <SelectItem value="all">جميع الفئات</SelectItem>
                <SelectItem value="activity">النشاط</SelectItem>
                <SelectItem value="source">المصدر</SelectItem>
                <SelectItem value="typeDocument">نوع الوثيقة</SelectItem>
                <SelectItem value="assignedTo">مخصص إلى</SelectItem>
                <SelectItem value="pourInfo">للإعلام</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {/* Document Type Filter */}
          <div>
            <Select
              value={documentTypeFilter}
              onValueChange={(val) => {
                setDocumentTypeFilter(val);
                setCurrentPage(1);
              }}
            >
              <SelectTrigger className="h-10 text-sm text-start border-slate-300 rounded-md bg-white">
                <SelectValue placeholder="نوع الوثيقة" />
              </SelectTrigger>
              <SelectContent dir={dir}>
                <SelectItem value="all">جميع أنواع المراسلات</SelectItem>
                <SelectItem value="incoming">واردة فقط</SelectItem>
                <SelectItem value="outgoing">صادرة فقط</SelectItem>
                <SelectItem value="both">كلا النوعين</SelectItem>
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
              <SelectTrigger className="h-10 text-sm text-start border-slate-300 rounded-md bg-white">
                <SelectValue placeholder="الحالة" />
              </SelectTrigger>
              <SelectContent dir={dir}>
                <SelectItem value="all">جميع الحالات</SelectItem>
                <SelectItem value="active">نشط فقط</SelectItem>
                <SelectItem value="inactive">غير نشط فقط</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        {/* Sort and Reset Row */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-slate-900 flex items-center gap-1.5 whitespace-nowrap">
              <ArrowUpDown className="h-3.5 w-3.5 text-primary" />
              الترتيب:
            </span>
            <Select value={sortBy} onValueChange={(val) => setSortBy(val)}>
              <SelectTrigger className="h-9 min-w-[165px] text-xs text-start border-slate-300 rounded-md bg-white text-slate-900">
                <SelectValue />
              </SelectTrigger>
              <SelectContent dir={dir}>
                <SelectItem value="newest">الأحدث تاريخاً</SelectItem>
                <SelectItem value="oldest">الأقدم تاريخاً</SelectItem>
                <SelectItem value="alpha-asc">أبجدياً (أ إلى ي)</SelectItem>
                <SelectItem value="alpha-desc">أبجدياً (ي إلى أ)</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {hasActiveFilters && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleResetFilters}
              className="h-9 px-3 text-xs font-semibold border-slate-300 text-slate-900 hover:bg-slate-100 rounded-md flex items-center gap-1.5"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>إعادة ضبط الفلاتر</span>
            </Button>
          )}
        </div>
      </div>

      {/* Main Content: Table or Cards */}
      {totalFiltered === 0 ? (
        <div className="p-10 text-center space-y-3">
          <div className="w-12 h-12 rounded-lg bg-slate-100 border border-slate-300 flex items-center justify-center mx-auto text-primary">
            <FileText className="h-6 w-6" />
          </div>
          <div>
            <h3 className="text-base font-bold text-slate-900">
              لا توجد خيارات مطابقة
            </h3>
            <p className="text-sm text-slate-700 max-w-md mx-auto mt-1">
              {hasActiveFilters
                ? 'لم يتم العثور على خيارات تطابق معايير البحث الحالية.'
                : 'لم يتم تسجيل أي خيارات في النظام حتى الآن.'}
            </p>
          </div>
          {hasActiveFilters && (
            <Button
              type="button"
              variant="outline"
              onClick={handleResetFilters}
              className="h-9 px-4 text-xs font-semibold"
            >
              عرض كافة الخيارات
            </Button>
          )}
        </div>
      ) : viewMode === 'table' ? (
        <div className="w-full overflow-x-auto custom-scrollbar">
          <table className="w-full text-start border-collapse text-xs xl:text-sm">
            <thead>
              <tr className="bg-slate-200 border-b-2 border-slate-300 text-black font-bold">
                <th className="px-2.5 py-2 xl:px-4 xl:py-3 font-bold text-xs xl:text-sm text-start text-black min-w-[180px]">قيمة الخيار</th>
                <th className="px-2.5 py-2 xl:px-4 xl:py-3 font-bold text-xs xl:text-sm text-start text-black whitespace-nowrap">الفئة الإدارية</th>
                <th className="px-2.5 py-2 xl:px-4 xl:py-3 font-bold text-xs xl:text-sm text-start text-black whitespace-nowrap">نوع المراسلة</th>
                <th className="px-2.5 py-2 xl:px-4 xl:py-3 font-bold text-xs xl:text-sm text-start text-black whitespace-nowrap">الحالة</th>
                <th className="px-2.5 py-2 xl:px-4 xl:py-3 font-bold text-xs xl:text-sm text-start text-black whitespace-nowrap">الإنشاء</th>
                {!readOnly && (
                  <th className="sticky end-0 z-20 bg-slate-200 px-2.5 py-2 xl:px-4 xl:py-3 font-bold text-xs xl:text-sm text-center text-black whitespace-nowrap border-s border-slate-300 rtl:shadow-[4px_0_8px_-4px_rgba(15,23,42,0.12)] ltr:shadow-[-4px_0_8px_-4px_rgba(15,23,42,0.12)]">الإجراءات</th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-300">
              {paginatedOptions.map((option) => (
                <tr
                  key={option._id}
                  className="group border-b border-slate-300 bg-white hover:bg-blue-50 transition-colors"
                >
                  {/* Option Value */}
                  <td className="px-2.5 py-2 xl:px-4 xl:py-3 font-bold text-black text-xs xl:text-sm min-w-[180px] max-w-[300px]">
                    <span className="line-clamp-2" title={option.value}>
                      {highlightMatch(option.value, searchTerm)}
                    </span>
                  </td>

                  {/* Category */}
                  <td className="px-2.5 py-2 xl:px-4 xl:py-3 whitespace-nowrap text-xs text-black">
                    <span className="inline-flex items-center gap-1.5 font-semibold">
                      <span className="text-primary">
                        {getCategoryIcon(option.category)}
                      </span>
                      <span>{getCategoryLabel(option.category)}</span>
                    </span>
                  </td>

                  {/* Document Type */}
                  <td className="px-2.5 py-2 xl:px-4 xl:py-3 whitespace-nowrap">
                    <span
                      className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium border ${
                        option.documentType === 'incoming'
                          ? 'bg-blue-50 text-primary border-blue-300'
                          : option.documentType === 'outgoing'
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                          : 'bg-slate-100 text-black border-slate-300'
                      }`}
                    >
                      {getDocumentTypeLabel(option.documentType)}
                    </span>
                  </td>

                  {/* Status */}
                  <td className="px-2.5 py-2 xl:px-4 xl:py-3 whitespace-nowrap">
                    {option.isActive ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-semibold bg-emerald-50 text-emerald-800 border border-emerald-300">
                        <CheckCircle2 className="h-3 w-3 text-emerald-600" />
                        نشط
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-semibold bg-slate-100 text-black border border-slate-300">
                        <XCircle className="h-3 w-3 text-black" />
                        معطّل
                      </span>
                    )}
                  </td>

                  {/* Created Date & Creator */}
                  <td className="px-2.5 py-2 xl:px-4 xl:py-3 whitespace-nowrap text-xs text-black">
                    <div className="flex flex-col gap-0.5">
                      <span className="flex items-center gap-1 tabular-nums font-medium">
                        <Clock className="h-3 w-3 text-black" />
                        <bdi dir="rtl">{formatLongDate(option.createdAt, 'ar')}</bdi>
                      </span>
                      {option.createdBy?.username && (
                        <span className="flex items-center gap-1 text-[13px] text-black">
                          <User className="h-3 w-3" />
                          {option.createdBy.username}
                        </span>
                      )}
                    </div>
                  </td>

                  {/* Actions */}
                  {!readOnly && (
                    <td className="sticky end-0 z-10 bg-white group-hover:bg-blue-50 px-2.5 py-2 xl:px-4 xl:py-3 whitespace-nowrap text-center border-s border-slate-300 rtl:shadow-[4px_0_8px_-4px_rgba(15,23,42,0.12)] ltr:shadow-[-4px_0_8px_-4px_rgba(15,23,42,0.12)] transition-colors">
                      <div className="flex items-center justify-center gap-1">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => onToggleActive(option._id, option.isActive)}
                          disabled={isLoading}
                          title={option.isActive ? 'تعطيل الخيار' : 'تفعيل الخيار'}
                          aria-label={option.isActive ? 'تعطيل الخيار' : 'تفعيل الخيار'}
                          className={`h-8 px-2 text-xs gap-1 font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                            option.isActive
                              ? 'border-slate-300 text-black hover:bg-slate-100'
                              : 'border-emerald-300 text-emerald-700 bg-emerald-50 hover:bg-emerald-100'
                          }`}
                        >
                          {option.isActive ? (
                            <>
                              <EyeOff className="h-3.5 w-3.5 shrink-0" />
                              <span className="hidden xl:inline">تعطيل</span>
                            </>
                          ) : (
                            <>
                              <Eye className="h-3.5 w-3.5 shrink-0" />
                              <span className="hidden xl:inline">تفعيل</span>
                            </>
                          )}
                        </Button>

                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => onEdit(option)}
                          disabled={isLoading}
                          title="تعديل هذا الخيار"
                          aria-label="تعديل هذا الخيار"
                          className="h-8 px-2 text-xs gap-1 font-semibold border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100 rounded-md whitespace-nowrap shrink-0"
                        >
                          <Edit3 className="h-3.5 w-3.5 shrink-0" />
                          <span>تعديل</span>
                        </Button>

                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => onDelete(option._id)}
                          disabled={isLoading}
                          title="حذف هذا الخيار"
                          aria-label="حذف هذا الخيار"
                          className="h-8 px-2 text-xs gap-1 font-semibold border-red-200 text-red-700 hover:bg-red-50 rounded-md whitespace-nowrap shrink-0"
                        >
                          <Trash2 className="h-3.5 w-3.5 shrink-0" />
                          <span className="hidden xl:inline">حذف</span>
                        </Button>
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="p-4 sm:p-5 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {paginatedOptions.map((option) => (
            <div
              key={option._id}
              className={`border rounded-lg p-4 space-y-3 transition-colors ${
                option.isActive
                  ? 'bg-white border-slate-300'
                  : 'bg-slate-100 border-slate-300'
              }`}
            >
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="inline-flex items-center gap-1.5 font-medium text-primary">
                  {getCategoryIcon(option.category)}
                  <span>{getCategoryLabel(option.category)}</span>
                </span>

                {option.isActive ? (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    نشط
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-700">
                    <XCircle className="h-3.5 w-3.5" />
                    معطّل
                  </span>
                )}
              </div>

              <div className="space-y-1">
                <h3 className="text-base font-bold text-slate-900 leading-snug">
                  {highlightMatch(option.value, searchTerm)}
                </h3>
                <p className="text-xs text-slate-700">
                  {getDocumentTypeLabel(option.documentType)}
                </p>
              </div>

              <div className="text-xs text-slate-700 pt-2.5 border-t border-slate-100 flex items-center justify-between">
                <span className="flex items-center gap-1 tabular-nums">
                  <Clock className="h-3 w-3" />
                  <bdi dir="rtl">{formatLongDate(option.createdAt, 'ar')}</bdi>
                </span>
                {option.createdBy?.username && (
                  <span className="flex items-center gap-1">
                    <User className="h-3 w-3" />
                    {option.createdBy.username}
                  </span>
                )}
              </div>

              {!readOnly && (
                <div className="flex items-center gap-2 pt-2 border-t border-slate-100">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => onToggleActive(option._id, option.isActive)}
                    disabled={isLoading}
                    className="flex-1 h-9 text-xs font-semibold rounded-md"
                  >
                    {option.isActive ? (
                      <>
                        <EyeOff className="h-3.5 w-3.5 me-1" />
                        تعطيل
                      </>
                    ) : (
                      <>
                        <Eye className="h-3.5 w-3.5 me-1" />
                        تفعيل
                      </>
                    )}
                  </Button>

                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => onEdit(option)}
                    disabled={isLoading}
                    className="flex-1 h-9 text-xs font-semibold rounded-md"
                  >
                    <Edit3 className="h-3.5 w-3.5 me-1" />
                    تعديل
                  </Button>

                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => onDelete(option._id)}
                    disabled={isLoading}
                    aria-label="حذف هذا الخيار"
                    className="h-9 px-2.5 text-xs font-semibold border-red-200 text-red-700 hover:bg-red-50 rounded-md"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Pagination Bar */}
      {totalFiltered > 0 && (
        <div className="border-t border-slate-200 bg-slate-100 px-4 py-3 flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="text-xs sm:text-sm text-slate-900 tabular-nums">
            عرض{' '}
            <span className="font-semibold text-slate-950">
              <bdi dir="ltr">{startIndex + 1}</bdi>
            </span>{' '}
            إلى{' '}
            <span className="font-semibold text-slate-950">
              <bdi dir="ltr">{endIndex}</bdi>
            </span>{' '}
            من أصل{' '}
            <span className="font-semibold text-slate-950">
              <bdi dir="ltr">{totalFiltered}</bdi>
            </span>{' '}
            خيار
          </div>

          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2 text-xs font-medium text-slate-900">
              <span>في كل صفحة:</span>
              <Select
                value={pageSize.toString()}
                onValueChange={(val) => {
                  setPageSize(Number(val));
                  setCurrentPage(1);
                }}
              >
                <SelectTrigger className="h-8 w-16 text-xs text-start border-slate-300 rounded-md bg-white tabular-nums">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent dir={dir}>
                  <SelectItem value="10">10</SelectItem>
                  <SelectItem value="25">25</SelectItem>
                  <SelectItem value="50">50</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="flex items-center gap-1.5">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setCurrentPage((p) => Math.max(p - 1, 1))}
                disabled={clampedPage <= 1}
                className="h-9 px-3 text-xs font-medium border-slate-300 rounded-md"
              >
                <ChevronRight className="h-3.5 w-3.5 me-1 rtl:rotate-0 ltr:rotate-180" />
                السابق
              </Button>

              <span className="text-xs font-medium text-slate-800 px-2 tabular-nums">
                <bdi dir="ltr">
                  {clampedPage} / {totalPages}
                </bdi>
              </span>

              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setCurrentPage((p) => Math.min(p + 1, totalPages))}
                disabled={clampedPage >= totalPages}
                className="h-9 px-3 text-xs font-medium border-slate-300 rounded-md"
              >
                التالي
                <ChevronLeft className="h-3.5 w-3.5 ms-1 rtl:rotate-0 ltr:rotate-180" />
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default DocumentOptionsList;
