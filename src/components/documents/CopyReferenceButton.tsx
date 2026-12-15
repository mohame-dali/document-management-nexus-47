import React, { useState, useEffect, useRef } from 'react';
import { Copy, Check } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageProvider';
import { cn } from '@/lib/utils';

interface CopyReferenceButtonProps {
  value: string;
  label?: string;
  className?: string;
}

const CopyReferenceButton: React.FC<CopyReferenceButtonProps> = ({
  value,
  label,
  className,
}) => {
  const { language } = useLanguage();
  const isFr = language === 'fr';
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
      }
    };
  }, []);

  const handleCopy = async (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    e.preventDefault();
    if (!value) return;

    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(value);
      } else {
        const textarea = document.createElement('textarea');
        textarea.value = value;
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.focus();
        textarea.select();
        document.execCommand('copy');
        document.body.removeChild(textarea);
      }
      setCopied(true);
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => setCopied(false), 1800);
    } catch (err) {
      console.error('Clipboard copy failed:', err);
    }
  };

  const defaultTooltip = isFr ? 'Copier le numéro' : 'نسخ الرقم';
  const copiedTooltip = isFr ? 'Copié ✓' : 'تم النسخ ✓';

  return (
    <button
      type="button"
      onClick={handleCopy}
      title={copied ? copiedTooltip : (label || defaultTooltip)}
      aria-label={copied ? copiedTooltip : (label || defaultTooltip)}
      className={cn(
        'inline-flex items-center justify-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-semibold transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
        copied
          ? 'bg-emerald-50 text-emerald-700 border border-emerald-300'
          : 'text-slate-700 hover:text-primary hover:bg-blue-50',
        className
      )}
    >
      {copied ? (
        <>
          <Check className="h-3 w-3 shrink-0" />
          <span className="leading-none">✓</span>
        </>
      ) : (
        <Copy className="h-3.5 w-3.5 shrink-0" />
      )}
    </button>
  );
};

export default CopyReferenceButton;
