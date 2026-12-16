import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { toast } from 'sonner';
import { useNavigate } from 'react-router-dom';
import { updateOutgoingDocument } from '@/services/documentService';
import { Form } from '@/components/ui/form';
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import { Loader2 } from 'lucide-react';
import BasicInfoFields from './outgoing/BasicInfoFields';
import DocumentAttachmentSection from './outgoing/DocumentAttachmentSection';
import { OutgoingDocument, Department } from '@/types';
import { OutgoingScanMutationRunner, OutgoingScanResultData } from '@/hooks/forms/useOutgoingDocumentForm';
import { useLanguage } from '@/contexts/LanguageProvider';
import { getErrorMessage } from '@/utils/errorMessages';
import {
  ScanStage,
  LiveThumbnail,
  ScannerSourceType,
  createScanId,
  getScanJobStatus,
  getScanPageThumbnailBlob,
  cancelScanJob,
  deleteScan,
  getScanStageProgress,
  getScanStageLabel,
  getScannerErrorCode,
  getScannerErrorMessage,
  checkLocalScannerAgent,
  scanFromLocalAgent,
} from '@/services/scannerService';
import { extractOcrFromServer } from '@/services/documentOcrService';
import { FormScanSettings } from '@/utils/scannerPreferences';

interface EditOutgoingDocumentFormProps {
  document: OutgoingDocument;
  departments: Department[];
  scannerStatus?: unknown;
  loadingScannerStatus?: boolean;
  scanTemporaryDocumentMutation?: OutgoingScanMutationRunner;
}

const createFormSchema = (requiredMsg: string, minDestinationMsg: string) =>
  z.object({
    serialNumber: z.string().min(1, requiredMsg),
    year: z.string().min(1, requiredMsg),
    subject: z.string().min(1, requiredMsg),
    assignedTo: z.string().array().min(1, minDestinationMsg),
    issueDate: z.date(),
    department: z.string().min(1, requiredMsg),
    typeDocument: z.string().optional(),
    pourInfo: z.string().array().optional(),
  });

type FormValues = z.infer<ReturnType<typeof createFormSchema>>;

const EditOutgoingDocumentForm: React.FC<EditOutgoingDocumentFormProps> = ({
  document,
  departments,
  scannerStatus,
  loadingScannerStatus = false,
  scanTemporaryDocumentMutation
}) => {
  const navigate = useNavigate();
  const { t: translate, language } = useLanguage();
  const lang: 'fr' | 'ar' = language === 'ar' ? 'ar' : 'fr';

  const formSchema = useMemo(
    () =>
      createFormSchema(
        translate('documents.forms.validation.required'),
        translate('documents.forms.validation.minOneDestination')
      ),
    [translate]
  );

  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [activeTab, setActiveTab] = useState<string>("upload");
  const [scanning, setScanning] = useState(false);
  const [scanProgress, setScanProgress] = useState(0);
  const [scanStage, setScanStage] = useState<ScanStage | null>(null);
  const [scanPage, setScanPage] = useState(0);
  const [scanResult, setScanResult] = useState<OutgoingScanResultData | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);
  const [liveThumbnails, setLiveThumbnails] = useState<LiveThumbnail[]>([]);
  const [isScanAttached, setIsScanAttached] = useState(false);
  const [scanSettings, setScanSettings] = useState<FormScanSettings>({
    resolution: '600',
    format: 'pdf',
    colorMode: 'Color',
    documentSource: 'Flatbed',
  });

  const isMountedRef = useRef(true);
  const pollTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const scanAbortRef = useRef<AbortController | null>(null);
  const thumbAbortRef = useRef<AbortController | null>(null);
  const activeScanIdRef = useRef<string | null>(null);
  const thumbnailUrlsRef = useRef<string[]>([]);
  const fetchedThumbPagesRef = useRef<Set<number>>(new Set());
  const localScanIdRef = useRef<string | null>(null);
  const hasSubmittedRef = useRef<boolean>(false);
  const scanStartTimeRef = useRef<number>(0);
  const maxPagesSeenRef = useRef<number>(1);
  const cancelledByUserRef = useRef<boolean>(false);

  const clearLiveThumbnails = useCallback(() => {
    if (thumbAbortRef.current) {
      thumbAbortRef.current.abort();
      thumbAbortRef.current = null;
    }
    fetchedThumbPagesRef.current.clear();
    if (thumbnailUrlsRef.current.length > 0) {
      for (const url of thumbnailUrlsRef.current) {
        URL.revokeObjectURL(url);
      }
      thumbnailUrlsRef.current = [];
    }
    if (isMountedRef.current) {
      setLiveThumbnails([]);
    }
  }, []);

  const stopPolling = useCallback(() => {
    if (pollTimerRef.current) {
      clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      stopPolling();
      clearLiveThumbnails();
      scanAbortRef.current?.abort();
      if (activeScanIdRef.current && !activeScanIdRef.current.startsWith('local-agent-')) {
        cancelScanJob(activeScanIdRef.current).catch(() => {});
        activeScanIdRef.current = null;
      }
      if (!hasSubmittedRef.current && localScanIdRef.current && !localScanIdRef.current.startsWith('local-agent-')) {
        deleteScan(localScanIdRef.current).catch(() => {});
        localScanIdRef.current = null;
      }
    };
  }, [stopPolling, clearLiveThumbnails]);

  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      serialNumber: document.serialNumber?.toString() || '',
      year: document.year?.toString() || new Date().getFullYear().toString(),
      subject: document.subject || '',
      assignedTo: document.assignedTo || [],
      issueDate: document.issueDate ? new Date(document.issueDate) : new Date(),
      department: typeof document.source?.id === 'string' ? document.source.id : document.source?.id?._id || '',
      typeDocument: document.typeDocument || '',
      pourInfo: document.pourInfo || [],
    }
  });

  const handleFileSelect = (files: File[]) => {
    setSelectedFiles(files);
    if (files.length > 0) {
      setIsScanAttached(false);
      if (scanResult?.localFile) {
        setScanResult(null);
        setScanStage(null);
        setScanProgress(0);
      }
    } else if (scanResult && !scanResult.localFile) {
      setIsScanAttached(true);
    }
  };

  const handleScanSettingChange = (key: string, value: string) => {
    setScanSettings({
      ...scanSettings,
      [key]: value
    });
  };

  const handleCancelScan = () => {
    const scanId = activeScanIdRef.current;
    cancelledByUserRef.current = true;
    stopPolling();
    clearLiveThumbnails();
    scanAbortRef.current?.abort();
    scanAbortRef.current = null;
    if (scanId && !scanId.startsWith('local-agent-')) {
      cancelScanJob(scanId).catch(() => {});
    }
    activeScanIdRef.current = null;
    setScanning(false);
    setScanError(null);
    setScanStage(null);
    setScanPage(0);
    setScanProgress(0);
    toast.info(getScannerErrorMessage({ response: { data: { code: 'SCAN_CANCELLED' } } }, translate, lang));
  };

  const handleStartScan = async (localDeviceId?: string, deviceSource?: ScannerSourceType) => {
    if (scanning) return;

    if (
      !scanResult?.localFile &&
      scanResult?.scanId &&
      typeof scanResult.scanId === 'string' &&
      !scanResult.scanId.startsWith('local-agent-')
    ) {
      deleteScan(scanResult.scanId).catch(() => {});
      localScanIdRef.current = null;
    }

    stopPolling();
    clearLiveThumbnails();
    const scanId = createScanId();
    const controller = new AbortController();

    activeScanIdRef.current = scanId;
    scanAbortRef.current = controller;
    scanStartTimeRef.current = Date.now();
    maxPagesSeenRef.current = 1;
    cancelledByUserRef.current = false;

    setScanning(true);
    setScanError(null);
    setScanStage('detecting');
    setScanPage(0);
    setScanProgress(getScanStageProgress('detecting', 0));

    let useLocalAgent = false;
    let resolvedLocalDeviceId = localDeviceId;
    if (deviceSource !== 'network') {
      const localAgent = await checkLocalScannerAgent();
      if (!isMountedRef.current || cancelledByUserRef.current || controller.signal.aborted) {
        return;
      }
      useLocalAgent =
        deviceSource === 'usb-local'
          ? Boolean(localAgent.available || localDeviceId)
          : Boolean(localAgent.available && (localAgent.devices.length > 0 || localDeviceId));
      if (!resolvedLocalDeviceId) {
        resolvedLocalDeviceId = localAgent.selectedDevice?.id;
      }
    }

    if (useLocalAgent) {
      const localScanId = `local-agent-${scanId}`;
      activeScanIdRef.current = localScanId;
      try {
        setScanStage('scanning');
        setScanPage(1);
        setScanProgress(getScanStageProgress('scanning', 1));

        const localResult = await scanFromLocalAgent({
          deviceId: resolvedLocalDeviceId,
          format: scanSettings.format,
          resolution: scanSettings.resolution,
          colorMode: scanSettings.colorMode,
          documentSource: scanSettings.documentSource,
          duplex: scanSettings.duplex === 'true',
          paperSize: scanSettings.paperSize,
          signal: controller.signal,
        });

        scanAbortRef.current = null;
        activeScanIdRef.current = null;
        if (!isMountedRef.current) return;

        localScanIdRef.current = localScanId;
        const shouldRunBgOcr =
          scanSettings.autoOcr !== 'false' &&
          !localResult.ocrText &&
          localResult.file.type === 'application/pdf';

        const normalized: OutgoingScanResultData = {
          scanId: localScanId,
          fileName: localResult.fileName,
          format: localResult.format,
          pageCount: localResult.pageCount,
          ocrText: localResult.ocrText,
          ocrStatus: shouldRunBgOcr ? 'processing' : 'completed',
          localFile: localResult.file,
        };

        setScanning(false);
        setScanError(null);
        setScanStage('done');
        setScanPage(localResult.pageCount || 1);
        setScanProgress(100);
        setScanResult(normalized);
        setIsScanAttached(true);
        setSelectedFiles([localResult.file]);
        toast.success(getScanStageLabel('done', 0, translate, lang));

        if (shouldRunBgOcr) {
          extractOcrFromServer(localResult.file)
            .then((ocrText) => {
              if (!isMountedRef.current) return;
              setScanResult((prev) =>
                prev && prev.scanId === localScanId
                  ? { ...prev, ocrText, ocrStatus: 'completed' }
                  : prev
              );
            })
            .catch(() => {
              if (!isMountedRef.current) return;
              setScanResult((prev) =>
                prev && prev.scanId === localScanId
                  ? { ...prev, ocrStatus: 'failed' }
                  : prev
              );
            });
        }
      } catch (error: unknown) {
        scanAbortRef.current = null;
        activeScanIdRef.current = null;
        if (!isMountedRef.current) return;

        const wasManualCancel = cancelledByUserRef.current;
        cancelledByUserRef.current = false;
        setScanning(false);
        setScanProgress(0);
        if (wasManualCancel || getScannerErrorCode(error) === 'SCAN_CANCELLED') {
          setScanStage(null);
          setScanError(null);
          return;
        }
        const errMsg = getScannerErrorMessage(error, translate, lang);
        setScanStage('error');
        setScanError(errMsg);
        toast.error(errMsg);
      }
      return;
    }

    if (!scanTemporaryDocumentMutation) {
      scanAbortRef.current = null;
      activeScanIdRef.current = null;
      setScanning(false);
      setScanProgress(0);
      const errMsg = getScannerErrorMessage({ response: { status: 503 } }, translate, lang);
      setScanStage('error');
      setScanError(errMsg);
      toast.error(errMsg);
      return;
    }

    const thumbController = new AbortController();
    thumbAbortRef.current = thumbController;

    pollTimerRef.current = setInterval(async () => {
      if (!isMountedRef.current || activeScanIdRef.current !== scanId) {
        stopPolling();
        return;
      }
      if (Date.now() - scanStartTimeRef.current > 120000 * Math.max(1, maxPagesSeenRef.current)) {
        stopPolling();
        clearLiveThumbnails();
        activeScanIdRef.current = null;
        controller.abort();
        cancelScanJob(scanId).catch(() => {});
        if (isMountedRef.current) {
          const timeoutMsg = getScannerErrorMessage({ code: 'CLIENT_TIMEOUT' }, translate, lang);
          setScanning(false);
          setScanStage('error');
          setScanError(timeoutMsg);
          setScanProgress(0);
          toast.error(timeoutMsg);
        }
        return;
      }
      try {
        const jobStatus = await getScanJobStatus(scanId);
        if (!isMountedRef.current || activeScanIdRef.current !== scanId) return;
        const page = Number(jobStatus.page || 0);
        if (page > maxPagesSeenRef.current) maxPagesSeenRef.current = page;
        const stage = jobStatus.stage || 'scanning';
        setScanStage(stage);
        setScanPage(page);
        setScanProgress(getScanStageProgress(stage, page));

        // ASYNC OCR FIX: Stop polling immediately once physical scan reaches done/error
        if (stage === 'done' || stage === 'error') {
          stopPolling();
          return;
        }

        const availablePages = Number(jobStatus.availablePages || page || 0);
        if (availablePages > 0) {
          for (let p = 1; p <= availablePages; p++) {
            if (fetchedThumbPagesRef.current.has(p)) continue;
            fetchedThumbPagesRef.current.add(p);
            getScanPageThumbnailBlob(scanId, p, thumbController.signal)
              .then((blob) => {
                if (!isMountedRef.current || activeScanIdRef.current !== scanId) return;
                const thumbUrl = URL.createObjectURL(blob);
                thumbnailUrlsRef.current.push(thumbUrl);
                setLiveThumbnails((prev) => {
                  if (prev.some((item) => item.page === p)) return prev;
                  return [...prev, { page: p, url: thumbUrl }].sort((a, b) => a.page - b.page);
                });
              })
              .catch(() => {
                fetchedThumbPagesRef.current.delete(p);
              });
          }
        }
      } catch {
        // Ignore transient polling 404
      }
    }, 1000);

    const scanOptions = {
      documentType: 'outgoing',
      format: scanSettings.format,
      resolution: Number(scanSettings.resolution),
      temporary: true,
      scanId,
      signal: controller.signal,
    };

    scanTemporaryDocumentMutation.mutate(scanOptions, {
      onSuccess: (response: OutgoingScanResultData) => {
        stopPolling();
        clearLiveThumbnails();
        scanAbortRef.current = null;
        activeScanIdRef.current = null;
        if (!isMountedRef.current) return;

        const raw = ((response?.data && typeof response.data === 'object' ? response.data : response) || {}) as OutgoingScanResultData;
        const resolvedScanId = String(raw.scanId || scanId);
        localScanIdRef.current = resolvedScanId;
        const normalized: OutgoingScanResultData = {
          ...raw,
          scanId: resolvedScanId,
          filePath: raw.filePath || `/api/scan/file/${resolvedScanId}`,
          format: raw.format || scanSettings.format,
          pageCount: Number(raw.pageCount || maxPagesSeenRef.current || 1),
        };

        setScanning(false);
        setScanError(null);
        setScanStage('done');
        setScanPage(Number(normalized.pageCount || 1));
        setScanProgress(100);
        setScanResult(normalized);
        setIsScanAttached(true);
        setSelectedFiles([]);
        toast.success(getScanStageLabel('done', 0, translate, lang));

        if (normalized.ocrText) {
          const text = normalized.ocrText;
          const subjectPatterns = [
            /الموضوع\s*:?\s*(.+)/i,
            /subject\s*:?\s*(.+)/i,
            /objet\s*:?\s*(.+)/i,
            /re\s*:?\s*(.+)/i
          ];
          for (const pattern of subjectPatterns) {
            const match = text.match(pattern);
            if (match && match[1]?.trim()) {
              form.setValue('subject', match[1].trim());
              break;
            }
          }
        }
      },
      onError: (error: unknown) => {
        stopPolling();
        clearLiveThumbnails();
        scanAbortRef.current = null;
        activeScanIdRef.current = null;
        if (!isMountedRef.current) return;

        const wasManualCancel = cancelledByUserRef.current;
        cancelledByUserRef.current = false;
        setScanning(false);
        setScanProgress(0);
        if (wasManualCancel || getScannerErrorCode(error) === 'SCAN_CANCELLED') {
          setScanStage(null);
          setScanError(null);
          return;
        }
        const errMsg = getScannerErrorMessage(error, translate, lang);
        setScanStage('error');
        setScanError(errMsg);
        toast.error(errMsg);
      }
    });
  };

  const handleRemoveScan = () => {
    if (
      !scanResult?.localFile &&
      scanResult?.scanId &&
      typeof scanResult.scanId === 'string' &&
      !scanResult.scanId.startsWith('local-agent-')
    ) {
      deleteScan(scanResult.scanId).catch(() => {});
    }
    if (scanResult?.localFile) {
      setSelectedFiles([]);
    }
    localScanIdRef.current = null;
    clearLiveThumbnails();
    setScanResult(null);
    setScanError(null);
    setIsScanAttached(false);
    setScanStage(null);
    setScanPage(0);
    setScanProgress(0);
  };

  const handleUseScan = () => {
    if (!scanResult) return;
    if (scanResult.localFile instanceof File) {
      setSelectedFiles([scanResult.localFile]);
    } else {
      setSelectedFiles([]);
    }
    setIsScanAttached(true);
  };

  const onSubmit = async (data: FormValues) => {
    try {
      const formData = new FormData();
      
      formData.append('serialNumber', data.serialNumber);
      formData.append('year', data.year);
      formData.append('subject', data.subject);
      
      if (data.assignedTo && data.assignedTo.length > 0) {
        formData.append('assignedTo', data.assignedTo.join(','));
      }
      
      if (data.pourInfo && data.pourInfo.length > 0) {
        formData.append('pourInfo', data.pourInfo.join(','));
      }
      
      if (data.issueDate) {
        formData.append('issueDate', data.issueDate.toISOString());
      }
      
      formData.append('departmentId', data.department);
      
      if (data.typeDocument) {
        formData.append('typeDocument', data.typeDocument);
      }
      
      if (selectedFiles.length > 0) {
        formData.append('document', selectedFiles[0]);
      } else if (scanResult && (scanResult.scanId || scanResult.filePath)) {
        if (scanResult.scanId) {
          formData.append('scanId', String(scanResult.scanId));
        }
        if (scanResult.filePath) {
          formData.append('scannedDocumentPath', scanResult.filePath);
        }
        if (scanResult.ocrText) {
          formData.append('ocrText', scanResult.ocrText);
        }
      }
      
      await updateOutgoingDocument(document._id, formData);
      hasSubmittedRef.current = true;
      localScanIdRef.current = null;
      toast.success(translate('documents.editOutgoing.updateSuccess'));
      navigate('/dashboard/outgoing-documents');
    } catch (error) {
      console.error('Error updating document:', error);
      toast.error(getErrorMessage(error, translate('documents.editOutgoing.updateError'), lang));
    }
  };

  const handleCancel = () => {
    navigate('/dashboard/outgoing-documents');
  };

  const t = {
    title: translate('documents.editOutgoing.title'),
    subject: translate('documents.createOutgoing.subject'),
    subjectDesc: translate('documents.createOutgoing.subjectDesc'),
    destination: translate('documents.forms.outgoingDestination'),
    destinationDesc: translate('documents.forms.outgoingDestinationDesc'),
    cancel: translate('documents.createOutgoing.cancel'),
    submit: translate('documents.editOutgoing.submit'),
    attachments: translate('documents.forms.sections.attachments'),
    attachmentsDesc: translate('documents.editOutgoing.attachmentsDesc'),
    uploadTab: translate('documents.createOutgoing.uploadTab'),
    scanTab: translate('documents.createOutgoing.scanTab'),
    scanComplete: translate('documents.createOutgoing.scanComplete'),
    scanFailed: translate('documents.createOutgoing.scanFailed'),
    scanDocument: translate('documents.createOutgoing.scanDocument'),
    scannerNotConfigured: translate('documents.createOutgoing.scannerNotConfigured'),
    configureScanner: translate('documents.createOutgoing.configureScanner'),
    resolution: translate('documents.createOutgoing.resolution'),
    format: translate('documents.createOutgoing.format'),
    pdfFormat: 'PDF',
    jpegFormat: 'JPEG',
    pngFormat: 'PNG',
    required: translate('documents.forms.validation.required'),
    serialNumber: translate('documents.createOutgoing.serialNumber'),
    serialNumberDesc: translate('documents.createOutgoing.serialNumberDesc'),
    year: translate('documents.forms.year'),
    yearDesc: translate('documents.forms.yearDesc'),
    issueDate: translate('documents.createOutgoing.issueDate'),
    issueDateDesc: translate('documents.createOutgoing.issueDateDesc'),
    department: translate('documents.createOutgoing.department'),
    departmentDesc: translate('documents.editOutgoing.departmentDesc'),
    selectDepartment: translate('documents.createOutgoing.selectDepartment'),
    selectDate: translate('documents.createOutgoing.selectDate')
  };

  return (
    <div className="w-full max-w-5xl mx-auto">
      <Card className="shadow-sm border border-slate-300 bg-card">
        <CardHeader className="bg-slate-50 border-b border-border">
          <CardTitle className="text-2xl font-bold text-foreground flex items-center gap-3">
            <div className="w-2 h-8 bg-primary rounded-full"></div>
            {t.title}
          </CardTitle>
        </CardHeader>
        
        <CardContent className="p-8">
          <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-8">
              {/* Basic Information Section */}
              <div className="space-y-6">
                <div className="flex items-center gap-3 mb-6">
                  <div className="w-1 h-6 bg-primary/70 rounded-full"></div>
                  <h3 className="text-lg font-semibold text-foreground">
                    {translate('documents.forms.sections.basicInfo')}
                  </h3>
                </div>
                
                <div className="bg-slate-100 rounded p-6 border border-border">
                  <BasicInfoFields
                    form={form}
                    t={t}
                    departments={departments}
                  />
                </div>
              </div>

              <Separator className="my-8" />

              {/* Document Attachment Section */}
              <div className="space-y-6">
                <div className="flex items-center gap-3 mb-6">
                  <div className="w-1 h-6 bg-primary/70 rounded-full"></div>
                  <h3 className="text-lg font-semibold text-foreground">{t.attachments}</h3>
                  <span className="text-sm text-muted-foreground bg-muted px-2 py-1 rounded">
                    {t.attachmentsDesc}
                  </span>
                </div>
                
                <div className="bg-slate-100 rounded p-6 border border-border">
                  <DocumentAttachmentSection
                    t={t}
                    activeTab={activeTab}
                    setActiveTab={setActiveTab}
                    handleFileSelect={handleFileSelect}
                    scanSettings={scanSettings}
                    handleScanSettingChange={handleScanSettingChange}
                    scanning={scanning}
                    scanProgress={scanProgress}
                    scanResult={scanResult}
                    scanError={scanError}
                    liveThumbnails={liveThumbnails}
                    scannerStatus={scannerStatus as Record<string, unknown> | null}
                    loadingScannerStatus={loadingScannerStatus}
                    handleStartScan={handleStartScan}
                    onRemoveScan={handleRemoveScan}
                    scanStage={scanStage}
                    scanPage={scanPage}
                    onCancelScan={handleCancelScan}
                    onRescan={handleStartScan}
                    onUseScan={handleUseScan}
                    isScanAttached={isScanAttached}
                  />
                </div>
              </div>
            </form>
          </Form>
        </CardContent>
        
        <CardFooter className="sticky bottom-0 z-20 bg-white border-t border-slate-300 px-6 py-4 rounded-b flex items-center justify-between gap-3 shadow-[0_-6px_16px_-6px_rgba(15,23,42,0.08)]">
          <Button 
            type="button" 
            variant="outline" 
            onClick={handleCancel}
            className="h-10 px-5 min-w-24 font-medium border-slate-300 text-slate-700 hover:bg-slate-100"
          >
            {t.cancel}
          </Button>
          <Button 
            type="button"
            onClick={form.handleSubmit(onSubmit)}
            disabled={form.formState.isSubmitting || scanning}
            className="h-10 px-6 min-w-32 font-semibold bg-primary hover:bg-primary-dark text-white shadow-sm"
          >
            {form.formState.isSubmitting ? (
              <>
                <Loader2 className="me-2 h-4 w-4 animate-spin" />
                {t.submit}
              </>
            ) : (
              t.submit
            )}
          </Button>
        </CardFooter>
      </Card>
    </div>
  );
};

export default EditOutgoingDocumentForm;
