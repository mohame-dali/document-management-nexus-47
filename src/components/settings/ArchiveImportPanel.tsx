import React, { useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  FileJson,
  FileText,
  FolderUp,
  Info,
  Loader2,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from '@/contexts/LanguageProvider';
import { useDirection } from '@/i18n/useDirection';
import {
  ArchiveTargetCollection,
  CourrierDirection,
  importDocumentsJson,
  JsonArchiveImportResult,
  PdfBatchUploadResult,
  uploadCourrierPdfs,
} from '@/services/archiveImportService';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Progress } from '@/components/ui/progress';
import { Badge } from '@/components/ui/badge';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

const MAX_JSON_BATCH_PREVIEW = 2000;
const PRESET_YEARS = ['2022', '2023', '2024', '2025', '2026'];

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function getApiErrorMessage(error: unknown, fallback: string): string {
  const err = error as {
    response?: { data?: { message?: string; error?: string } };
    message?: string;
  };
  return err?.response?.data?.message || err?.response?.data?.error || err?.message || fallback;
}

function getPreviewSummary(record: Record<string, unknown>, idx: number) {
  const serial = record.serialNumber !== undefined ? String(record.serialNumber) : `#${idx + 1}`;
  const year = record.year !== undefined ? String(record.year) : '—';
  const corr =
    typeof record.correspondenceNumber === 'string' && record.correspondenceNumber.trim()
      ? record.correspondenceNumber.trim()
      : null;
  const subject =
    typeof record.subject === 'string' && record.subject.trim()
      ? record.subject.trim()
      : '—';
  const scanned =
    typeof record.scannedDocument === 'string' && record.scannedDocument.trim()
      ? record.scannedDocument.trim()
      : null;
  return { serial, year, corr, subject, scanned };
}

export const ArchiveImportPanel: React.FC = () => {
  const { currentUser } = useAuth();
  const { language } = useLanguage();
  const { dir } = useDirection();
  const isRTL = language !== 'fr';

  const isAdmin = currentUser?.role === 'Admin';

  // ── Bloc A : Import PDF par année ──────────────────────────────────────
  const pdfInputRef = useRef<HTMLInputElement | null>(null);
  const [pdfYear, setPdfYear] = useState<string>('2023');
  const [pdfDirection, setPdfDirection] = useState<CourrierDirection>('Incoming-Doc');
  const [pdfOverwrite, setPdfOverwrite] = useState<boolean>(false);
  const [selectedPdfFiles, setSelectedPdfFiles] = useState<File[]>([]);
  const [isUploadingPdfs, setIsUploadingPdfs] = useState<boolean>(false);
  const [pdfUploadProgress, setPdfUploadProgress] = useState<number>(0);
  const [pdfResult, setPdfResult] = useState<PdfBatchUploadResult | null>(null);

  // ── Bloc B : Import JSON (incomingdocuments / outgoingdocuments) ───────
  const jsonInputRef = useRef<HTMLInputElement | null>(null);
  const [targetCollection, setTargetCollection] =
    useState<ArchiveTargetCollection>('incomingdocuments');
  const [skipDuplicates, setSkipDuplicates] = useState<boolean>(true);
  const [jsonFileName, setJsonFileName] = useState<string>('');
  const [parsedDocuments, setParsedDocuments] = useState<Record<string, unknown>[]>([]);
  const [jsonParseError, setJsonParseError] = useState<string | null>(null);
  const [isImportingJson, setIsImportingJson] = useState<boolean>(false);
  const [jsonResult, setJsonResult] = useState<JsonArchiveImportResult | null>(null);

  const isYearValid = /^\d{4}$/.test(pdfYear.trim());
  const totalPdfBytes = useMemo(
    () => selectedPdfFiles.reduce((sum, file) => sum + (file.size || 0), 0),
    [selectedPdfFiles]
  );

  const previewRecords = useMemo(() => parsedDocuments.slice(0, 3), [parsedDocuments]);

  if (!isAdmin) {
    return (
      <div
        dir={dir}
        className="rounded-xl border border-amber-200 dark:border-amber-800/70 bg-amber-50/70 dark:bg-amber-950/30 p-5 text-sm text-amber-900 dark:text-amber-200"
      >
        {isRTL
          ? 'هذه الميزة مخصصة حصرياً لمدير النظام (Admin).'
          : "Cette fonctionnalité est strictement réservée à l'administrateur système (Admin)."}
      </div>
    );
  }

  const handleSelectPdfFiles = (event: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = event.target.files ? Array.from(event.target.files) : [];
    const pdfOnly = fileList.filter((f) => f.name.toLowerCase().endsWith('.pdf'));
    const rejectedCount = fileList.length - pdfOnly.length;
    if (rejectedCount > 0) {
      toast.warning(
        isRTL
          ? `تم استبعاد ${rejectedCount} ملف(ات) غير PDF.`
          : `${rejectedCount} fichier(s) non-PDF ignoré(s).`
      );
    }
    setSelectedPdfFiles(pdfOnly);
    setPdfResult(null);
    setPdfUploadProgress(0);
  };

  const handleUploadPdfs = async () => {
    const cleanYear = pdfYear.trim();
    if (!/^\d{4}$/.test(cleanYear)) {
      toast.error(
        isRTL
          ? 'يرجى إدخال سنة صحيحة مكوّنة من 4 أرقام (مثال: 2023).'
          : 'Veuillez saisir une année valide sur 4 chiffres (ex. 2023).'
      );
      return;
    }

    if (selectedPdfFiles.length === 0) {
      toast.error(
        isRTL
          ? 'يرجى اختيار ملف PDF واحد على الأقل.'
          : 'Veuillez sélectionner au moins un fichier PDF.'
      );
      return;
    }

    if (selectedPdfFiles.length > 500) {
      toast.error(
        isRTL
          ? 'الحد الأقصى للدفعة الواحدة هو 500 ملف PDF.'
          : 'La limite maximale par envoi est de 500 fichiers PDF.'
      );
      return;
    }

    try {
      setIsUploadingPdfs(true);
      setPdfUploadProgress(5);
      const res = await uploadCourrierPdfs(
        {
          files: selectedPdfFiles,
          year: cleanYear,
          direction: pdfDirection,
          overwrite: pdfOverwrite,
        },
        (percent) => setPdfUploadProgress(percent)
      );
      setPdfUploadProgress(100);
      setPdfResult(res);

      if (res.errors.length > 0) {
        toast.warning(
          isRTL
            ? `تم حفظ ${res.savedCount} ملف(ات) مع ${res.errors.length} خطأ.`
            : `${res.savedCount} PDF enregistré(s), ${res.errors.length} erreur(s).`
        );
      } else {
        toast.success(
          isRTL
            ? `تم رفع وحفظ ${res.savedCount} ملف PDF في ${res.targetDirectory}.`
            : `${res.savedCount} fichier(s) PDF enregistré(s) dans ${res.targetDirectory}.`
        );
      }
    } catch (error) {
      toast.error(
        getApiErrorMessage(
          error,
          isRTL ? 'فشل رفع ملفات PDF إلى الأرشيف' : "Échec de l'envoi des fichiers PDF"
        )
      );
    } finally {
      setIsUploadingPdfs(false);
    }
  };

  const handleClearPdfs = () => {
    setSelectedPdfFiles([]);
    setPdfResult(null);
    setPdfUploadProgress(0);
    if (pdfInputRef.current) {
      pdfInputRef.current.value = '';
    }
  };

  const handleSelectJsonFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    setJsonResult(null);
    setJsonParseError(null);

    if (!file) {
      setJsonFileName('');
      setParsedDocuments([]);
      return;
    }

    setJsonFileName(file.name);
    try {
      const text = await file.text();
      const rawParsed: unknown = JSON.parse(text);
      let records: unknown = null;

      if (Array.isArray(rawParsed)) {
        records = rawParsed;
      } else if (rawParsed && typeof rawParsed === 'object') {
        const obj = rawParsed as { data?: unknown; documents?: unknown };
        if (Array.isArray(obj.data)) {
          records = obj.data;
        } else if (Array.isArray(obj.documents)) {
          records = obj.documents;
        }
      }

      if (!Array.isArray(records)) {
        setParsedDocuments([]);
        setJsonParseError(
          isRTL
            ? 'يجب أن يحتوي ملف JSON على مصفوفة سجلات [...] أو كائن يضم data / documents.'
            : 'Le fichier JSON doit contenir un tableau [...] ou un objet avec data / documents.'
        );
        return;
      }

      const objectRecords = records.filter(
        (item): item is Record<string, unknown> =>
          Boolean(item) && typeof item === 'object' && !Array.isArray(item)
      );

      if (objectRecords.length === 0) {
        setParsedDocuments([]);
        setJsonParseError(
          isRTL ? 'ملف JSON لا يحتوي على أي سجل صالح.' : 'Aucun enregistrement valide trouvé dans le JSON.'
        );
        return;
      }

      setParsedDocuments(objectRecords);
    } catch (err) {
      setParsedDocuments([]);
      setJsonParseError(
        isRTL
          ? `ملف JSON غير صالح: ${(err as Error)?.message || ''}`
          : `Fichier JSON invalide : ${(err as Error)?.message || ''}`
      );
    }
  };

  const handleImportJson = async () => {
    if (parsedDocuments.length === 0) {
      toast.error(
        isRTL
          ? 'يرجى اختيار ملف JSON صالح يحتوي على سجلات.'
          : 'Veuillez sélectionner un fichier JSON valide.'
      );
      return;
    }

    if (parsedDocuments.length > MAX_JSON_BATCH_PREVIEW) {
      toast.error(
        isRTL
          ? `يتجاوز الملف الحد الأقصى للدفعة (${MAX_JSON_BATCH_PREVIEW} سجل). يرجى تقسيمه.`
          : `Le fichier dépasse la limite de ${MAX_JSON_BATCH_PREVIEW} enregistrements par lot.`
      );
      return;
    }

    try {
      setIsImportingJson(true);
      const res = await importDocumentsJson({
        targetCollection,
        documents: parsedDocuments,
        skipDuplicates,
      });
      setJsonResult(res);

      if (res.errors.length > 0) {
        toast.warning(
          isRTL
            ? `تم إدراج ${res.insertedCount} سجل مع ${res.errors.length} خطأ.`
            : `${res.insertedCount} inséré(s), ${res.errors.length} erreur(s).`
        );
      } else {
        toast.success(
          isRTL
            ? `تم استيراد ${res.insertedCount} وثيقة بنجاح.`
            : `${res.insertedCount} document(s) importé(s) avec succès.`
        );
      }
    } catch (error) {
      toast.error(
        getApiErrorMessage(
          error,
          isRTL ? 'فشل استيراد ملف JSON للأرشيف' : "Échec de l'import JSON"
        )
      );
    } finally {
      setIsImportingJson(false);
    }
  };

  const handleClearJson = () => {
    setJsonFileName('');
    setParsedDocuments([]);
    setJsonParseError(null);
    setJsonResult(null);
    if (jsonInputRef.current) {
      jsonInputRef.current.value = '';
    }
  };

  return (
    <div dir={dir} className="space-y-7">
      {/* Header */}
      <div className="pb-5 border-b border-slate-200 dark:border-slate-800 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-[#2c5282]/10 dark:bg-blue-950/60 border border-[#2c5282]/20 dark:border-blue-800 text-[#2c5282] dark:text-blue-300 flex items-center justify-center shrink-0">
              <FolderUp className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">
                {isRTL
                  ? 'استيراد الأرشيف (JSON والملفات PDF حسب السنة)'
                  : "Import d'archives (JSON & fichiers PDF par année)"}
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-300 mt-0.5">
                {isRTL
                  ? 'استيراد دفعات ملفات PDF السنوية إلى مجلد المراسلات واستيراد بيانات الأرشيف بصيغة JSON بأمان.'
                  : 'Importez vos lots de PDF annuels dans courrier/<année>/ et vos archives JSON dans MongoDB.'}
              </p>
            </div>
          </div>

          <Badge
            variant="outline"
            className="border-emerald-300 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 gap-1.5 px-3 py-1"
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>{isRTL ? 'حماية Admin + فحص %PDF-' : 'Admin uniquement · Vérification %PDF-'}</span>
          </Badge>
        </div>

        <div className="flex items-start gap-2 rounded-lg border border-blue-200/80 dark:border-blue-900/60 bg-blue-50/60 dark:bg-blue-950/30 p-3 text-xs text-blue-900 dark:text-blue-200">
          <Info className="h-4 w-4 shrink-0 mt-0.5 text-[#2c5282] dark:text-blue-400" />
          <span>
            {isRTL
              ? 'يُنصح أولاً برفع ملفات PDF الخاصة بكل سنة (القسم أ)، ثم استيراد ملف JSON للمراسلات (القسم ب) حتى يتم ربط الملفات تلقائياً وتشغيل الاستخراج والفهرسة في الخلفية.'
              : "Ordre recommandé : importez d'abord les fichiers PDF par année (Bloc A), puis le fichier JSON des fiches (Bloc B) pour détecter automatiquement les fichiers présents et lancer l'indexation en arrière-plan."}
          </span>
        </div>
      </div>

      {/* Bloc A — Import PDF par année */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-950/40 p-5 space-y-5">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800/70 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
              <FileText className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                {isRTL
                  ? 'أولاً: استيراد ملفات PDF حسب السنة'
                  : 'Bloc A — Import en lot de fichiers PDF par année'}
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                {isRTL
                  ? 'الحفظ المباشر في المسار: '
                  : 'Destination cible : '}
                <code dir="ltr" className="font-mono font-semibold text-slate-800 dark:text-slate-200">
                  courrier/{isYearValid ? pdfYear.trim() : 'YYYY'}/{pdfDirection}/
                </code>
              </p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Year selection */}
          <div className="space-y-2">
            <Label htmlFor="archive-pdf-year" className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {isRTL ? 'السنة (4 أرقام)' : 'Année (4 chiffres)'}
            </Label>
            <div className="flex flex-wrap items-center gap-2">
              <Input
                id="archive-pdf-year"
                type="text"
                inputMode="numeric"
                maxLength={4}
                dir="ltr"
                value={pdfYear}
                onChange={(e) => setPdfYear(e.target.value.replace(/[^\d]/g, '').slice(0, 4))}
                placeholder="2023"
                className="w-28 h-10 text-sm font-mono bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700"
              />
              <div className="flex flex-wrap gap-1.5">
                {PRESET_YEARS.map((yr) => (
                  <button
                    key={yr}
                    type="button"
                    onClick={() => setPdfYear(yr)}
                    className={`px-2.5 py-1.5 rounded-md text-xs font-semibold border transition-colors ${
                      pdfYear.trim() === yr
                        ? 'bg-[#2c5282] text-white border-[#2c5282]'
                        : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    {yr}
                  </button>
                ))}
              </div>
            </div>
            {!isYearValid && (
              <p className="text-xs text-red-600 dark:text-red-400">
                {isRTL ? 'يجب أن تتكون السنة من 4 أرقام.' : 'Format requis : 4 chiffres (ex. 2023).'}
              </p>
            )}
          </div>

          {/* Direction */}
          <div className="space-y-2">
            <Label htmlFor="archive-pdf-direction" className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {isRTL ? 'نوع المراسلة (المجلد الهدف)' : 'Type de courrier (dossier cible)'}
            </Label>
            <Select
              value={pdfDirection}
              onValueChange={(val) => setPdfDirection(val as CourrierDirection)}
            >
              <SelectTrigger
                id="archive-pdf-direction"
                className="h-10 text-sm bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="Incoming-Doc">
                  {isRTL ? 'Incoming-Doc — البريد الوارد' : 'Incoming-Doc — Courrier entrant'}
                </SelectItem>
                <SelectItem value="Outgoing-Doc">
                  {isRTL ? 'Outgoing-Doc — البريد الصادر' : 'Outgoing-Doc — Courrier sortant'}
                </SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        {/* Overwrite switch */}
        <div className="flex items-center justify-between p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div>
            <Label htmlFor="archive-pdf-overwrite" className="text-sm font-semibold text-slate-900 dark:text-slate-100 cursor-pointer">
              {isRTL ? 'استبدال الملفات الموجودة مسبقاً' : 'Remplacer si existant'}
            </Label>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
              {isRTL
                ? 'عند التعطيل، يتم تجاهل الملفات التي تحمل نفس الاسم دون استبدالها.'
                : 'Si désactivé, les PDF déjà présents sur disque sont conservés et comptés comme ignorés.'}
            </p>
          </div>
          <Switch
            id="archive-pdf-overwrite"
            checked={pdfOverwrite}
            onCheckedChange={setPdfOverwrite}
          />
        </div>

        {/* File Picker */}
        <div className="space-y-2.5">
          <Label htmlFor="archive-pdf-files" className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {isRTL ? 'اختيار ملفات PDF (متعددة — حتى 500 ملف)' : 'Sélection multiple de fichiers .pdf (max 500)'}
          </Label>
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            <Input
              ref={pdfInputRef}
              id="archive-pdf-files"
              type="file"
              accept=".pdf,application/pdf"
              multiple
              onChange={handleSelectPdfFiles}
              disabled={isUploadingPdfs}
              className="h-10 text-sm bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700 cursor-pointer file:me-3 file:py-1 file:px-3 file:rounded-md file:border-0 file:text-xs file:font-semibold file:bg-slate-100 file:text-slate-800 dark:file:bg-slate-800 dark:file:text-slate-200"
            />
            {selectedPdfFiles.length > 0 && (
              <Button
                type="button"
                variant="outline"
                onClick={handleClearPdfs}
                disabled={isUploadingPdfs}
                className="h-10 px-3 text-xs font-semibold gap-1.5 shrink-0"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>{isRTL ? 'تفريغ' : 'Vider'}</span>
              </Button>
            )}
          </div>

          {selectedPdfFiles.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg px-3 py-2">
              <span className="font-semibold">
                {isRTL
                  ? `الملفات المحددة: ${selectedPdfFiles.length} ملف PDF`
                  : `Fichiers sélectionnés : ${selectedPdfFiles.length} PDF`}
              </span>
              <span dir="ltr" className="font-mono text-slate-600 dark:text-slate-400">
                {formatBytes(totalPdfBytes)}
              </span>
            </div>
          )}
        </div>

        {isUploadingPdfs && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-700 dark:text-slate-300">
              <span>{isRTL ? 'جاري رفع والتحقق من ملفات PDF...' : 'Envoi et validation %PDF- en cours...'}</span>
              <span dir="ltr">{pdfUploadProgress}%</span>
            </div>
            <Progress value={pdfUploadProgress} className="h-2" />
          </div>
        )}

        <div className="flex justify-end">
          <Button
            type="button"
            onClick={handleUploadPdfs}
            disabled={isUploadingPdfs || !isYearValid || selectedPdfFiles.length === 0}
            className="h-10 px-5 text-sm font-semibold bg-[#2c5282] hover:bg-[#234269] text-white rounded-lg gap-2"
          >
            {isUploadingPdfs ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Upload className="h-4 w-4" />
            )}
            <span>
              {isUploadingPdfs
                ? isRTL
                  ? 'جاري الرفع...'
                  : 'Envoi en cours...'
                : isRTL
                  ? 'رفع ملفات PDF للأرشيف'
                  : 'Envoyer les PDF'}
            </span>
          </Button>
        </div>

        {/* Bloc A Summary */}
        {pdfResult && (
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                <span>{isRTL ? 'ملخص رفع ملفات PDF' : "Résumé de l'import PDF"}</span>
              </span>
              <code dir="ltr" className="text-xs font-mono text-slate-600 dark:text-slate-300">
                {pdfResult.targetDirectory}
              </code>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div className="rounded-lg bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60 p-2.5 text-center">
                <p className="text-lg font-bold text-emerald-700 dark:text-emerald-300 tabular-nums">
                  {pdfResult.savedCount}
                </p>
                <p className="text-xs text-emerald-800 dark:text-emerald-200">
                  {isRTL ? 'ملفات محفوظة' : 'Enregistrés'}
                </p>
              </div>
              <div className="rounded-lg bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 p-2.5 text-center">
                <p className="text-lg font-bold text-amber-700 dark:text-amber-300 tabular-nums">
                  {pdfResult.skippedCount}
                </p>
                <p className="text-xs text-amber-800 dark:text-amber-200">
                  {isRTL ? 'ملفات متجاهلة' : 'Ignorés'}
                </p>
              </div>
              <div className="rounded-lg bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800/60 p-2.5 text-center">
                <p className="text-lg font-bold text-[#2c5282] dark:text-blue-300 tabular-nums">
                  {pdfResult.linkedDocumentsCount}
                </p>
                <p className="text-xs text-blue-900 dark:text-blue-200">
                  {isRTL ? 'مرتبطة بوثائق في القاعدة' : 'Liés en base'}
                </p>
              </div>
              <div className="rounded-lg bg-red-50/70 dark:bg-red-950/30 border border-red-200 dark:border-red-800/60 p-2.5 text-center">
                <p className="text-lg font-bold text-red-700 dark:text-red-300 tabular-nums">
                  {pdfResult.errors.length}
                </p>
                <p className="text-xs text-red-800 dark:text-red-200">
                  {isRTL ? 'أخطاء' : 'Erreurs'}
                </p>
              </div>
            </div>

            {pdfResult.errors.length > 0 && (
              <div className="max-h-40 overflow-y-auto rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50/50 dark:bg-red-950/20 p-3 space-y-1 text-xs text-red-800 dark:text-red-300">
                {pdfResult.errors.map((errItem, idx) => (
                  <div key={`${errItem.filename || idx}-${idx}`} className="flex items-start gap-1.5">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                    <span>
                      <strong dir="ltr">{errItem.filename || `#${idx + 1}`}</strong>: {errItem.message}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </section>

      {/* Bloc B — Import JSON (incomingdocuments / outgoingdocuments) */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-950/40 p-5 space-y-5">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-800/70 text-[#2c5282] dark:text-blue-300 flex items-center justify-center shrink-0">
            <FileJson className="h-4 w-4" />
          </div>
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {isRTL
                ? 'ثانياً: استيراد بيانات الأرشيف بصيغة JSON'
                : 'Bloc B — Import JSON (incomingdocuments / outgoingdocuments)'}
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              {isRTL
                ? 'معاينة أول 3 سجلات قبل الاستيراد والتحقق من ارتباط ملفات PDF على القرص.'
                : 'Aperçu des 3 premiers enregistrements, déduplication optionnelle et vérification des PDF sur disque.'}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-2">
            <Label htmlFor="archive-json-collection" className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {isRTL ? 'المجموعة المستهدفة (Collection)' : 'Collection cible'}
            </Label>
            <Select
              value={targetCollection}
              onValueChange={(val) => {
                setTargetCollection(val as ArchiveTargetCollection);
                setJsonResult(null);
              }}
            >
              <SelectTrigger
                id="archive-json-collection"
                className="h-10 text-sm bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="incomingdocuments">
                  {isRTL
                    ? 'incomingdocuments — المراسلات الواردة'
                    : 'incomingdocuments — Courriers entrants'}
                </SelectItem>
                <SelectItem value="outgoingdocuments">
                  {isRTL
                    ? 'outgoingdocuments — المراسلات الصادرة'
                    : 'outgoingdocuments — Courriers sortants'}
                </SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="flex items-center justify-between p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
            <div>
              <Label htmlFor="archive-json-skip-dup" className="text-sm font-semibold text-slate-900 dark:text-slate-100 cursor-pointer">
                {isRTL ? 'تجاهل السجلات المكررة' : 'Ignorer les doublons'}
              </Label>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                {isRTL
                  ? 'التحقق من رقم المراسلة والرقم التسلسلي والسنة دون إيقاف الدفعة.'
                  : 'Ignore les fiches existantes (numéro de correspondance / série + année) sans bloquer le lot.'}
              </p>
            </div>
            <Switch
              id="archive-json-skip-dup"
              checked={skipDuplicates}
              onCheckedChange={setSkipDuplicates}
            />
          </div>
        </div>

        {/* JSON File Input */}
        <div className="space-y-2.5">
          <Label htmlFor="archive-json-file" className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {isRTL ? 'اختيار ملف JSON (.json)' : 'Sélectionner un fichier .json'}
          </Label>
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            <Input
              ref={jsonInputRef}
              id="archive-json-file"
              type="file"
              accept=".json,application/json"
              onChange={handleSelectJsonFile}
              disabled={isImportingJson}
              className="h-10 text-sm bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700 cursor-pointer file:me-3 file:py-1 file:px-3 file:rounded-md file:border-0 file:text-xs file:font-semibold file:bg-slate-100 file:text-slate-800 dark:file:bg-slate-800 dark:file:text-slate-200"
            />
            {(jsonFileName || parsedDocuments.length > 0) && (
              <Button
                type="button"
                variant="outline"
                onClick={handleClearJson}
                disabled={isImportingJson}
                className="h-10 px-3 text-xs font-semibold gap-1.5 shrink-0"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>{isRTL ? 'تفريغ' : 'Vider'}</span>
              </Button>
            )}
          </div>

          {jsonParseError && (
            <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50/70 dark:bg-red-950/30 p-3 text-xs text-red-700 dark:text-red-300 flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span>{jsonParseError}</span>
            </div>
          )}

          {parsedDocuments.length > 0 && (
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                  {isRTL
                    ? `عدد السجلات المكتشفة: ${parsedDocuments.length} سجل`
                    : `Nombre d'enregistrements détectés : ${parsedDocuments.length}`}
                </span>
                {parsedDocuments.length > MAX_JSON_BATCH_PREVIEW && (
                  <Badge variant="destructive" className="text-xs">
                    {isRTL
                      ? `يتجاوز الحد الأقصى (${MAX_JSON_BATCH_PREVIEW})`
                      : `Dépasse le max (${MAX_JSON_BATCH_PREVIEW})`}
                  </Badge>
                )}
              </div>

              <div className="space-y-2">
                <p className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                  {isRTL ? 'معاينة أول 3 سجلات:' : 'Aperçu des 3 premiers éléments :'}
                </p>
                <div className="space-y-2">
                  {previewRecords.map((rec, idx) => {
                    const summary = getPreviewSummary(rec, idx);
                    return (
                      <div
                        key={idx}
                        className="rounded-md border border-slate-200/80 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/60 p-2.5 text-xs space-y-1"
                      >
                        <div className="flex flex-wrap items-center gap-2 font-semibold text-slate-800 dark:text-slate-200">
                          <Badge variant="outline" className="font-mono text-[11px]">
                            #{summary.serial} / {summary.year}
                          </Badge>
                          {summary.corr && (
                            <span className="text-slate-600 dark:text-slate-400 font-mono">
                              {summary.corr}
                            </span>
                          )}
                          <span className="truncate max-w-md">{summary.subject}</span>
                        </div>
                        {summary.scanned && (
                          <p dir="ltr" className="font-mono text-[11px] text-slate-500 dark:text-slate-400 truncate">
                            PDF: {summary.scanned}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="flex justify-end">
          <Button
            type="button"
            onClick={handleImportJson}
            disabled={
              isImportingJson ||
              parsedDocuments.length === 0 ||
              parsedDocuments.length > MAX_JSON_BATCH_PREVIEW
            }
            className="h-10 px-5 text-sm font-semibold bg-[#2c5282] hover:bg-[#234269] text-white rounded-lg gap-2"
          >
            {isImportingJson ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Database className="h-4 w-4" />
            )}
            <span>
              {isImportingJson
                ? isRTL
                  ? 'جاري الاستيراد...'
                  : 'Import en cours...'
                : isRTL
                  ? 'استيراد سجل JSON'
                  : 'Importer le JSON'}
            </span>
          </Button>
        </div>

        {/* Bloc B Summary */}
        {jsonResult && (
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                <span>{isRTL ? 'ملخص استيراد JSON' : "Résumé de l'import JSON"}</span>
              </span>
              <code dir="ltr" className="text-xs font-mono text-slate-600 dark:text-slate-300">
                {jsonResult.targetCollection}
              </code>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div className="rounded-lg bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60 p-2.5 text-center">
                <p className="text-lg font-bold text-emerald-700 dark:text-emerald-300 tabular-nums">
                  {jsonResult.insertedCount}
                </p>
                <p className="text-xs text-emerald-800 dark:text-emerald-200">
                  {isRTL ? 'سجلات مُدرجة' : 'Insérés'}
                </p>
              </div>
              <div className="rounded-lg bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 p-2.5 text-center">
                <p className="text-lg font-bold text-amber-700 dark:text-amber-300 tabular-nums">
                  {jsonResult.skippedCount}
                </p>
                <p className="text-xs text-amber-800 dark:text-amber-200">
                  {isRTL ? 'سجلات متجاهلة' : 'Ignorés'}
                </p>
              </div>
              <div className="rounded-lg bg-orange-50/70 dark:bg-orange-950/30 border border-orange-200 dark:border-orange-800/60 p-2.5 text-center">
                <p className="text-lg font-bold text-orange-700 dark:text-orange-300 tabular-nums">
                  {jsonResult.missingPdfCount}
                </p>
                <p className="text-xs text-orange-800 dark:text-orange-200">
                  {isRTL ? 'PDF مفقودة على القرص' : 'PDF manquants sur disque'}
                </p>
              </div>
              <div className="rounded-lg bg-red-50/70 dark:bg-red-950/30 border border-red-200 dark:border-red-800/60 p-2.5 text-center">
                <p className="text-lg font-bold text-red-700 dark:text-red-300 tabular-nums">
                  {jsonResult.errors.length}
                </p>
                <p className="text-xs text-red-800 dark:text-red-200">
                  {isRTL ? 'أخطاء' : 'Erreurs'}
                </p>
              </div>
            </div>

            {jsonResult.errors.length > 0 && (
              <div className="max-h-40 overflow-y-auto rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50/50 dark:bg-red-950/20 p-3 space-y-1 text-xs text-red-800 dark:text-red-300">
                {jsonResult.errors.map((errItem, idx) => (
                  <div key={`${errItem.index ?? idx}-${idx}`} className="flex items-start gap-1.5">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                    <span>
                      <strong>
                        {errItem.index !== undefined ? `#${errItem.index + 1}` : `#${idx + 1}`}
                        {errItem.correspondenceNumber ? ` (${errItem.correspondenceNumber})` : ''}
                      </strong>
                      : {errItem.message}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
};

export default ArchiveImportPanel;
