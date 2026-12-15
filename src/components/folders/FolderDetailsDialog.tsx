import React from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Folder,
  Archive,
  Calendar,
  User,
  Building2,
  FileText,
  Clock,
  Tag,
} from 'lucide-react';
import { Folder as FolderType } from '@/types';
import { formatLongDate, formatDateTime } from '@/utils/formatDate';
import { useLanguage } from '@/contexts/LanguageProvider';
import { useDirection } from '@/i18n/useDirection';

interface FolderDetailsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  folder: FolderType | null;
  documentCount?: number;
}

const FolderDetailsDialog: React.FC<FolderDetailsDialogProps> = ({
  open,
  onOpenChange,
  folder,
  documentCount = 0,
}) => {
  const { language } = useLanguage();
  const { dir } = useDirection();
  const isFr = language === 'fr';
  const locale = isFr ? 'fr' : 'ar';

  if (!folder) return null;

  const count = documentCount || folder.documentCount || 0;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="w-[95vw] sm:w-[90vw] sm:max-w-[680px] bg-white border border-slate-300 rounded-xl p-0 overflow-hidden shadow-lg"
        dir={dir}
      >
        <DialogHeader className="p-5 sm:p-6 bg-slate-100 border-b border-slate-300 text-start">
          <DialogTitle className="flex items-center gap-3 text-lg sm:text-xl font-bold text-primary">
            <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center text-primary shrink-0">
              {folder.status === 'Fermé' ? (
                <Archive className="h-5 w-5" />
              ) : (
                <Folder className="h-5 w-5" />
              )}
            </div>
            <span className="truncate">
              {isFr ? `Détails du dossier : ${folder.name}` : `تفاصيل المجلد: ${folder.name}`}
            </span>
          </DialogTitle>
        </DialogHeader>

        <div className="p-5 sm:p-6 space-y-5 text-sm sm:text-base">
          <div className="grid grid-cols-2 gap-4">
            <div className="bg-slate-100 border border-slate-300 rounded-lg p-4">
              <span className="text-slate-700 font-medium block mb-1 text-xs sm:text-sm">
                {isFr ? 'Documents classés' : 'المستندات المصنفة'}
              </span>
              <div className="flex items-center justify-between">
                <span className="text-2xl font-bold text-foreground tabular-nums">
                  {count}
                </span>
                <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-100 text-amber-800 border border-amber-300">
                  {isFr ? 'document(s)' : 'مستند'}
                </span>
              </div>
            </div>

            <div className="bg-slate-100 border border-slate-300 rounded-lg p-4">
              <span className="text-slate-700 font-medium block mb-1 text-xs sm:text-sm">
                {isFr ? 'Statut du dossier' : 'حالة المجلد'}
              </span>
              <div className="flex items-center justify-between">
                <span
                  className={`text-sm sm:text-base font-bold ${
                    folder.status === 'En cours'
                      ? 'text-emerald-700'
                      : 'text-slate-600'
                  }`}
                >
                  {folder.status === 'En cours'
                    ? isFr
                      ? 'Actif (En cours)'
                      : 'نشط (مفتوح)'
                    : isFr
                      ? 'Archivé (Fermé)'
                      : 'مؤرشف (مغلق)'}
                </span>
                <span
                  className={`w-3 h-3 rounded-full ${
                    folder.status === 'En cours'
                      ? 'bg-emerald-500'
                      : 'bg-slate-400'
                  }`}
                />
              </div>
            </div>
          </div>

          <div className="border border-slate-300 rounded-lg divide-y divide-slate-300 bg-white">
            <div className="p-3.5 sm:p-4 flex items-center justify-between gap-4">
              <span className="text-slate-700 flex items-center gap-2 font-medium shrink-0">
                <Tag className="h-4 w-4 text-primary" />
                {isFr ? 'Nom du dossier' : 'اسم المجلد'}
              </span>
              <span className="font-bold text-foreground text-end">
                {folder.name}
              </span>
            </div>

            {folder.description && (
              <div className="p-3.5 sm:p-4 flex items-start justify-between gap-4">
                <span className="text-slate-700 flex items-center gap-2 font-medium shrink-0">
                  <FileText className="h-4 w-4 text-primary" />
                  {isFr ? 'Description' : 'الوصف'}
                </span>
                <span className="text-slate-800 max-w-[360px] text-end font-medium leading-relaxed">
                  {folder.description}
                </span>
              </div>
            )}

            <div className="p-3.5 sm:p-4 flex items-center justify-between gap-4">
              <span className="text-slate-700 flex items-center gap-2 font-medium shrink-0">
                <Folder className="h-4 w-4 text-primary" />
                {isFr ? 'Niveau hiérarchique' : 'المستوى الهرمي'}
              </span>
              <span className="font-bold text-slate-800">
                {folder.parent
                  ? isFr
                    ? 'Sous-dossier'
                    : 'مجلد فرعي'
                  : isFr
                    ? 'Dossier racine'
                    : 'مجلد رئيسي (جذر)'}
              </span>
            </div>

            <div className="p-3.5 sm:p-4 flex items-center justify-between gap-4">
              <span className="text-slate-700 flex items-center gap-2 font-medium shrink-0">
                <Calendar className="h-4 w-4 text-primary" />
                {isFr ? 'Date de création' : 'تاريخ الإنشاء'}
              </span>
              <span className="font-bold text-foreground tabular-nums">
                <bdi dir={dir}>{formatLongDate(folder.createdAt, locale)}</bdi>
              </span>
            </div>

            <div className="p-3.5 sm:p-4 flex items-center justify-between gap-4">
              <span className="text-slate-700 flex items-center gap-2 font-medium shrink-0">
                <Clock className="h-4 w-4 text-primary" />
                {isFr ? 'Heure de création' : 'وقت الإنشاء'}
              </span>
              <span className="font-bold text-foreground tabular-nums">
                <bdi dir={dir}>{formatDateTime(folder.createdAt, locale)}</bdi>
              </span>
            </div>

            {typeof folder.createdBy === 'object' && folder.createdBy?.username && (
              <div className="p-3.5 sm:p-4 flex items-center justify-between gap-4">
                <span className="text-slate-700 flex items-center gap-2 font-medium shrink-0">
                  <User className="h-4 w-4 text-primary" />
                  {isFr ? 'Créé par' : 'أنشئ بواسطة'}
                </span>
                <span className="font-bold text-primary">
                  {folder.createdBy.username}
                </span>
              </div>
            )}

            {typeof folder.department === 'object' && folder.department?.name && (
              <div className="p-3.5 sm:p-4 flex items-center justify-between gap-4">
                <span className="text-slate-700 flex items-center gap-2 font-medium shrink-0">
                  <Building2 className="h-4 w-4 text-primary" />
                  {isFr ? 'Département' : 'المصلحة الإدارية'}
                </span>
                <span className="font-bold text-foreground">
                  {folder.department.name}
                </span>
              </div>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default FolderDetailsDialog;
