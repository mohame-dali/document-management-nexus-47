import React from 'react';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { LeaveReason } from '@/services/leaveReasonService';
import { 
  Edit2, 
  Trash2, 
  CheckCircle2, 
  XCircle, 
  FileText, 
  ShieldCheck, 
  Tag
} from 'lucide-react';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { useDirection } from '@/i18n/useDirection';
import { TableSkeleton } from '@/components/ui/TableSkeleton';
import { EmptyState } from '@/components/ui/empty-state';

interface LeaveReasonsListProps {
  reasons: LeaveReason[];
  loading?: boolean;
  onEdit: (reason: LeaveReason) => void;
  onToggle: (id: string) => Promise<void>;
  onDelete: (reason: LeaveReason) => void;
}

const CATEGORY_LABELS: Record<string, { ar: string; fr: string; color: string }> = {
  conge: { ar: 'عطلة', fr: 'Congé', color: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  mission: { ar: 'مهمة', fr: 'Mission', color: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
  formation: { ar: 'تكوين', fr: 'Formation', color: 'bg-blue-50 text-blue-700 border-blue-200' },
  service: { ar: 'خدمة', fr: 'Service', color: 'bg-amber-50 text-amber-700 border-amber-200' },
  autre: { ar: 'أخرى', fr: 'Autre', color: 'bg-slate-50 text-slate-700 border-slate-200' },
};

export const LeaveReasonsList: React.FC<LeaveReasonsListProps> = ({
  reasons,
  loading = false,
  onEdit,
  onToggle,
  onDelete,
}) => {
  const { dir, isRTL } = useDirection();

  if (loading) {
    return (
      <div className="bg-white border border-slate-200 rounded-lg p-4">
        <TableSkeleton rows={6} columns={7} />
      </div>
    );
  }

  if (reasons.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-lg">
        <EmptyState
          icon={<Tag className="h-10 w-10 text-slate-700" />}
          title={isRTL ? 'لا توجد أنواع غياب مطابقة' :"Aucun type d'absence correspondant"}
          description={isRTL ? 'قم بتعديل خيارات البحث أو الفلترة أو أضف نوع غياب جديد.' : 'Ajustez vos filtres ou ajoutez un nouveau type.'}
        />
      </div>
    );
  }

  return (
    <div className="min-w-0 rounded-xl border border-slate-300 bg-white overflow-hidden shadow-xs">
      <div className="w-full overflow-x-auto max-h-[650px] custom-scrollbar">
        <Table dir={dir} className="w-full text-start border-collapse">
        <TableHeader className="sticky top-0 z-20 bg-slate-50 border-b border-slate-200">
          <TableRow className="hover:bg-transparent border-slate-200">
            <TableHead className="w-16 text-slate-800 font-bold text-xs xl:text-sm py-2 px-2.5 xl:py-3 xl:px-4 text-start whitespace-nowrap">
              {isRTL ? 'الترتيب' : 'Ordre'}
            </TableHead>
            <TableHead className="text-slate-800 font-bold text-xs xl:text-sm py-2 px-2.5 xl:py-3 xl:px-4 text-start whitespace-nowrap">
              {isRTL ? 'الرمز' : 'Code'}
            </TableHead>
            <TableHead className="text-slate-800 font-bold text-xs xl:text-sm py-2 px-2.5 xl:py-3 xl:px-4 text-start min-w-[160px] whitespace-nowrap">
              {isRTL ? 'المسمى' : 'Libellé'}
            </TableHead>
            <TableHead className="text-slate-800 font-bold text-xs xl:text-sm py-2 px-2.5 xl:py-3 xl:px-4 text-start whitespace-nowrap">
              {isRTL ? 'التصنيف' : 'Catégorie'}
            </TableHead>
            <TableHead className="text-slate-800 font-bold text-xs xl:text-sm py-2 px-2.5 xl:py-3 xl:px-4 text-center whitespace-nowrap">
              {isRTL ? 'خصم من الرصيد' : 'Impact solde'}
            </TableHead>
            <TableHead className="text-slate-800 font-bold text-xs xl:text-sm py-2 px-2.5 xl:py-3 xl:px-4 text-center whitespace-nowrap">
              {isRTL ? 'الحالة' : 'Statut'}
            </TableHead>
            <TableHead className="sticky end-0 z-20 bg-slate-50 border-s border-slate-300 rtl:shadow-[4px_0_8px_-4px_rgba(15,23,42,0.12)] ltr:shadow-[-4px_0_8px_-4px_rgba(15,23,42,0.12)] w-24 xl:w-32 text-slate-800 font-bold text-xs xl:text-sm py-2 px-2.5 xl:py-3 xl:px-4 text-center whitespace-nowrap">
              {isRTL ? 'الإجراءات' : 'Actions'}
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody className="divide-y divide-slate-200">
          {reasons.map((reason) => {
            const catInfo = CATEGORY_LABELS[reason.category] || CATEGORY_LABELS.autre;
            return (
              <TableRow
                key={reason._id}
                className="group hover:bg-slate-50 transition-colors duration-150 border-slate-200"
              >
                <TableCell className="py-2 px-2.5 xl:py-3 xl:px-4 text-xs font-mono font-bold text-slate-700 tabular-nums">
                  {reason.order ?? 100}
                </TableCell>

                <TableCell className="py-2 px-2.5 xl:py-3 xl:px-4">
                  <div className="flex items-center gap-2">
                    <span
                      className="w-3 h-3 rounded-full flex-shrink-0 border border-black/10"
                      style={{ backgroundColor: reason.color || '#e2e8f0' }}
                      title={reason.color}
                    />
                    <span className="font-mono text-xs font-semibold text-primary bg-slate-100 px-2 py-0.5 rounded-md tabular-nums" dir="ltr">
                      {reason.code}
                    </span>
                    {reason.isSystem && (
                      <Badge variant="outline" className="text-xs bg-slate-100 text-slate-600 border-slate-300 gap-1 px-1.5 py-0 h-5 font-medium">
                        <ShieldCheck className="h-3 w-3 text-slate-700" />
                        {isRTL ? 'نظامي' : 'Système'}
                      </Badge>
                    )}
                  </div>
                </TableCell>

                <TableCell className="py-2 px-2.5 xl:py-3 xl:px-4">
                  <div>
                    <span className="font-bold text-xs xl:text-sm text-slate-900">
                      {isRTL ? reason.labelAr : reason.labelFr || reason.labelAr}
                    </span>
                    {isRTL && reason.labelFr && (
                      <span className="block text-xs text-slate-600 font-normal" dir="ltr">
                        {reason.labelFr}
                      </span>
                    )}
                    {!isRTL && reason.labelAr && reason.labelFr && (
                      <span className="block text-xs text-slate-600 font-normal" dir="rtl">
                        {reason.labelAr}
                      </span>
                    )}
                    {reason.requiresDocument && (
                      <span className="inline-flex items-center gap-1 text-xs text-amber-700 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded-md mt-1">
                        <FileText className="h-3 w-3" />
                        {isRTL ? 'يتطلب وثيقة' : 'Justificatif requis'}
                      </span>
                    )}
                  </div>
                </TableCell>

                <TableCell className="py-2 px-2.5 xl:py-3 xl:px-4 whitespace-nowrap">
                  <span className={`inline-flex items-center text-xs font-medium px-2.5 py-1 rounded-md border ${catInfo.color}`}>
                    {isRTL ? catInfo.ar : catInfo.fr}
                  </span>
                </TableCell>

                <TableCell className="py-2 px-2.5 xl:py-3 xl:px-4 text-center whitespace-nowrap">
                  {reason.impacteSolde ? (
                    <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-800 bg-emerald-100 border border-emerald-300 px-2 py-0.5 rounded-md">
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                      {isRTL ? 'يخصم' : 'Déduit'}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-xs text-slate-700 bg-slate-100 border border-slate-200 px-2 py-0.5 rounded-md">
                      <XCircle className="h-3.5 w-3.5 text-slate-700" />
                      {isRTL ? 'لا يخصم' : 'Non déduit'}
                    </span>
                  )}
                </TableCell>

                <TableCell className="py-2 px-2.5 xl:py-3 xl:px-4 text-center whitespace-nowrap">
                  <div className="flex items-center justify-center gap-2">
                    <Switch
                      checked={reason.isActive}
                      onCheckedChange={() => onToggle(reason._id)}
                      aria-label={isRTL ? 'تغيير الحالة' : 'Changer le statut'}
                    />
                    <span className={`text-xs font-medium ${reason.isActive ? 'text-emerald-700' : 'text-slate-700'}`}>
                      {reason.isActive ? (isRTL ? 'نشط' : 'Actif') : isRTL ? 'معطل' : 'Inactif'}
                    </span>
                  </div>
                </TableCell>

                <TableCell className="sticky end-0 z-10 bg-white group-hover:bg-slate-50 border-s border-slate-300 rtl:shadow-[4px_0_8px_-4px_rgba(15,23,42,0.12)] ltr:shadow-[-4px_0_8px_-4px_rgba(15,23,42,0.12)] py-2 px-2.5 xl:py-3 xl:px-4 text-center transition-colors">
                  <div className="flex items-center justify-center gap-1">
                    <TooltipProvider>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => onEdit(reason)}
                            aria-label={isRTL ? 'تعديل نوع الغياب' : 'Modifier'}
                            className="h-8 w-8 p-0 text-primary hover:bg-slate-100 rounded-lg shrink-0"
                          >
                            <Edit2 className="h-3.5 w-3.5 xl:h-4 xl:w-4" />
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent>{isRTL ? 'تعديل' : 'Modifier'}</TooltipContent>
                      </Tooltip>
                    </TooltipProvider>

                    <TooltipProvider>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => onDelete(reason)}
                            aria-label={isRTL ? 'حذف نوع الغياب' : 'Supprimer'}
                            className="h-8 w-8 p-0 rounded-lg text-red-600 hover:bg-red-50 shrink-0"
                          >
                            <Trash2 className="h-3.5 w-3.5 xl:h-4 xl:w-4" />
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent>
                          {isRTL ? 'حذف النوع' : 'Supprimer'}
                        </TooltipContent>
                      </Tooltip>
                    </TooltipProvider>
                  </div>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
        </Table>
      </div>
    </div>
  );
};
