import React from 'react';
import { FolderOpen, Plus } from 'lucide-react';
import { Folder } from '@/types';
import { useLanguage } from '@/contexts/LanguageProvider';
import { cn } from '@/lib/utils';

interface FolderStatusPillProps {
  folder?: Folder | string | null;
  canEdit: boolean;
  onClick?: () => void;
  size?: 'sm' | 'md';
  className?: string;
}

const FolderStatusPill: React.FC<FolderStatusPillProps> = ({
  folder,
  canEdit,
  onClick,
  size = 'sm',
  className,
}) => {
  const { language } = useLanguage();
  const isFr = language === 'fr';

  const hasFolder = Boolean(folder);
  const folderName =
    folder && typeof folder === 'object' && 'name' in folder && folder.name
      ? folder.name
      : hasFolder
        ? isFr
          ? 'Classé'
          : 'مصنف'
        : null;

  const sizeClasses =
    size === 'md'
      ? 'px-2 py-0.5 text-[11px] xl:text-xs'
      : 'px-2 py-0.5 text-[11px] xl:text-xs';

  if (hasFolder && folderName) {
    if (canEdit && onClick) {
      return (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onClick();
          }}
          title={isFr ? `Dossier : ${folderName} (cliquer pour modifier)` : `المجلد: ${folderName} (انقر للتغيير)`}
          className={cn(
            'inline-flex items-center gap-1.5 rounded-full font-semibold max-w-[175px]',
            'bg-emerald-50 text-emerald-800',
            'border border-emerald-300',
            'hover:bg-emerald-100 hover:border-emerald-300',
            'transition-colors cursor-pointer whitespace-nowrap shrink-0',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
            sizeClasses,
            className
          )}
        >
          <FolderOpen className="h-3 w-3 shrink-0 text-emerald-600" />
          <span className="truncate">{folderName}</span>
        </button>
      );
    }

    return (
      <span
        title={folderName}
        className={cn(
          'inline-flex items-center gap-1.5 rounded-full font-semibold max-w-[175px]',
          'bg-emerald-50 text-emerald-800',
          'border border-emerald-300 whitespace-nowrap shrink-0',
          sizeClasses,
          className
        )}
      >
        <FolderOpen className="h-3 w-3 shrink-0 text-emerald-600" />
        <span className="truncate">{folderName}</span>
      </span>
    );
  }

  if (canEdit && onClick) {
    return (
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onClick();
        }}
        title={isFr ? 'Classer dans un dossier' : 'تصنيف في مجلد'}
        className={cn(
          'inline-flex items-center gap-1 rounded-full font-medium',
          'border border-dashed border-slate-400',
          'text-slate-900 bg-slate-100',
          'hover:border-primary hover:text-primary',
          'hover:bg-blue-50',
          'transition-colors cursor-pointer whitespace-nowrap shrink-0',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
          sizeClasses,
          className
        )}
      >
        <Plus className="h-3 w-3 shrink-0" />
        <span>{isFr ? 'Classer' : 'تصنيف'}</span>
      </button>
    );
  }

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full font-medium',
        'bg-slate-100 text-black',
        'border border-slate-300 whitespace-nowrap shrink-0',
        sizeClasses,
        className
      )}
    >
      {isFr ? 'Non classé' : 'غير مصنف'}
    </span>
  );
};

export default FolderStatusPill;
