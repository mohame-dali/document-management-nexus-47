import React from 'react';
import { Loader2, CheckCircle2, AlertCircle } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageProvider';
import { OcrState } from '@/utils/ocrSubjectHelper';
import { cn } from '@/lib/utils';

interface OcrStatusPillProps {
  state: OcrState;
  compact?: boolean;
  className?: string;
}

const OcrStatusPill: React.FC<OcrStatusPillProps> = ({
  state,
  compact = false,
  className,
}) => {
  const { t } = useLanguage();

  if (state.status === 'idle') {
    return null;
  }

  if (state.status === 'processing') {
    return (
      <div
        role="status"
        aria-live="polite"
        className={cn(
          'inline-flex items-center gap-2 rounded-full border border-blue-200 bg-blue-50 text-primary-dark font-medium transition-all',
          compact ? 'px-2.5 py-1 text-xs' : 'px-3.5 py-1.5 text-xs sm:text-[13px]',
          className
        )}
      >
        <Loader2 className="h-3.5 w-3.5 animate-spin text-primary shrink-0" />
        <span className="animate-pulse">{t('documents.forms.ocrStatus.processing')}</span>
        {state.progress > 0 && state.progress < 100 && (
          <span className="font-mono text-[12px] font-semibold text-primary tabular-nums shrink-0">
            <bdi dir="ltr">{state.progress}%</bdi>
          </span>
        )}
      </div>
    );
  }

  if (state.status === 'completed') {
    return (
      <div
        role="status"
        aria-live="polite"
        className={cn(
          'inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 text-emerald-800 font-medium',
          compact ? 'px-2.5 py-1 text-xs' : 'px-3.5 py-1.5 text-xs sm:text-[13px]',
          className
        )}
      >
        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
        <span>{t('documents.forms.ocrStatus.completed')}</span>
      </div>
    );
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 text-amber-800 font-medium',
        compact ? 'px-2.5 py-1 text-xs' : 'px-3.5 py-1.5 text-xs sm:text-[13px]',
        className
      )}
    >
      <AlertCircle className="h-3.5 w-3.5 text-amber-600 shrink-0" />
      <span>{t('documents.forms.ocrStatus.error')}</span>
    </div>
  );
};

export default OcrStatusPill;
