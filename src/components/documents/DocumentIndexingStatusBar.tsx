import React from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  CheckCircle2,
  Clock,
  AlertTriangle,
  RefreshCw,
  Loader2,
  Sparkles,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useLanguage } from '@/contexts/LanguageProvider';
import {
  reindexIncomingDocument,
  reindexOutgoingDocument,
} from '@/services/documentService';
import { getErrorMessage } from '@/utils/errorMessages';
import { DocumentIndexingInfo, IncomingDocument, OutgoingDocument } from '@/types';

interface DocumentIndexingStatusBarProps {
  documentId: string;
  documentType: 'incoming' | 'outgoing';
  document: IncomingDocument | OutgoingDocument;
  canReindex: boolean;
}

function deriveIndexingInfo(
  doc: IncomingDocument | OutgoingDocument
): DocumentIndexingInfo {
  if (doc.indexingInfo) {
    return doc.indexingInfo;
  }

  const hasScannedFile = Boolean(doc.scannedDocument && doc.scannedDocument.trim());
  const hasOcrText = Boolean(doc.ocrText && doc.ocrText.trim().length > 0);
  const ocrStatus =
    doc.ocrStatus ?? (hasOcrText ? 'completed' : hasScannedFile ? 'pending' : null);
  const ragIndexed = Boolean(doc.isIndexed);
  const indexError = doc.indexError || null;

  let overallStatus: 'indexed' | 'pending' | 'failed' = 'pending';
  if (ocrStatus === 'processing' || ocrStatus === 'pending') {
    overallStatus = 'pending';
  } else if (ocrStatus === 'failed' || (Boolean(indexError) && !ragIndexed)) {
    overallStatus = 'failed';
  } else if (ragIndexed) {
    overallStatus = 'indexed';
  }

  return {
    overallStatus,
    ocrStatus,
    ocrError: doc.ocrError || null,
    hasOcrText,
    hasScannedFile,
    ragIndexed,
    indexError,
    lastIndexedAt: doc.lastIndexAttempt || null,
  };
}

export const DocumentIndexingStatusBar: React.FC<DocumentIndexingStatusBarProps> = ({
  documentId,
  documentType,
  document,
  canReindex,
}) => {
  const { language } = useLanguage();
  const isFr = language === 'fr';
  const queryClient = useQueryClient();

  const info = deriveIndexingInfo(document);

  const reindexMutation = useMutation({
    mutationFn: () =>
      documentType === 'incoming'
        ? reindexIncomingDocument(documentId)
        : reindexOutgoingDocument(documentId),
    onSuccess: (result) => {
      const queryKey =
        documentType === 'incoming'
          ? ['incomingDocument', documentId]
          : ['outgoingDocument', documentId];
      queryClient.setQueryData(queryKey, result.data);
      queryClient.invalidateQueries({ queryKey });
      queryClient.invalidateQueries({ queryKey: ['documentTimeline', documentId] });

      const nextInfo = result.indexingInfo || deriveIndexingInfo(result.data);
      if (nextInfo.overallStatus === 'failed') {
        toast.warning(
          nextInfo.ocrError ||
            nextInfo.indexError ||
            (isFr
              ? 'Réindexation terminée avec un avertissement OCR ou vectorisation.'
              : 'اكتملت إعادة المعالجة مع وجود تعذر في الاستخراج أو الفهرسة الدلالية.')
        );
      } else if (nextInfo.overallStatus === 'indexed') {
        toast.success(
          isFr
            ? 'Texte OCR extrait et indexation sémantique mise à jour avec succès.'
            : 'تم استخراج النص وتحديث الفهرسة الدلالية بنجاح.'
        );
      } else {
        toast.info(
          isFr
            ? 'Traitement terminé : document en attente de vectorisation.'
            : 'تمت المعالجة، والوثيقة قيد استكمال الفهرسة.'
        );
      }
    },
    onError: (err: unknown) => {
      toast.error(
        getErrorMessage(
          err,
          isFr
            ? 'Échec de la réindexation du document'
            : 'تعذر إعادة استخراج النص وفهرسة الوثيقة',
          isFr ? 'fr' : 'ar'
        )
      );
    },
  });

  const isRunning =
    info.overallStatus === 'pending' &&
    (info.ocrStatus === 'pending' || info.ocrStatus === 'processing' || info.hasScannedFile);

  const statusConfig =
    info.overallStatus === 'indexed'
      ? {
          label: isFr ? 'Terminé (Indexé)' : 'مكتمل',
          badgeClass:
            'bg-emerald-50 text-emerald-800 border-emerald-300',
          icon: <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" />,
        }
      : info.overallStatus === 'failed'
      ? {
          label: isFr ? 'Échec' : 'فشل',
          badgeClass:
            'bg-red-50 text-red-800 border-red-300',
          icon: <AlertTriangle className="h-3.5 w-3.5 text-red-600 shrink-0" />,
        }
      : {
          label: isFr ? 'Extraction et indexation en cours...' : 'قيد الاستخراج والفهرسة',
          badgeClass:
            'bg-amber-50 text-amber-900 border-amber-300',
          icon: isRunning ? (
            <Loader2 className="h-3.5 w-3.5 text-amber-600 animate-spin shrink-0" />
          ) : (
            <Clock className="h-3.5 w-3.5 text-amber-600 shrink-0" />
          ),
        };

  const errorDetail = info.ocrError || info.indexError;

  return (
    <div className="flex flex-wrap items-center justify-between gap-2.5 pt-3 border-t border-slate-100">
      <div className="flex flex-wrap items-center gap-2 min-w-0">
        <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600">
          <Sparkles className="h-3.5 w-3.5 text-primary shrink-0" />
          <span>{isFr ? 'Indexation OCR & RAG :' : 'حالة الاستخراج والفهرسة:'}</span>
        </span>

        <span
          className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold border ${statusConfig.badgeClass}`}
          title={errorDetail || statusConfig.label}
        >
          {statusConfig.icon}
          <span>{statusConfig.label}</span>
        </span>

        {info.ocrStatus === 'completed' && !info.ragIndexed && !errorDetail && (
          <span className="text-xs text-slate-600">
            {isFr ? '(OCR prêt)' : '(النص مستخرج)'}
          </span>
        )}

        {errorDetail && info.overallStatus === 'failed' && (
          <span
            className="text-xs text-red-700 truncate max-w-[260px]"
            title={errorDetail}
          >
            {errorDetail}
          </span>
        )}
      </div>

      {canReindex && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => reindexMutation.mutate()}
          disabled={reindexMutation.isPending}
          className="h-8 px-3 text-xs font-semibold border-slate-300 text-primary bg-slate-50 hover:bg-blue-50 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
        >
          {reindexMutation.isPending ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <RefreshCw className="h-3.5 w-3.5" />
          )}
          <span>
            {reindexMutation.isPending
              ? isFr
                ? 'Réindexation...'
                : 'جاري الاستخراج والفهرسة...'
              : isFr
              ? 'Réindexer'
              : 'إعادة استخراج النص والفهرسة'}
          </span>
        </Button>
      )}
    </div>
  );
};

export default DocumentIndexingStatusBar;
