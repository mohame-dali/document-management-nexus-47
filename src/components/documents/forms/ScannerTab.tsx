import React, { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { Alert, AlertDescription } from '@/components/ui/alert';
import {
  FileScan,
  Loader2,
  AlertTriangle,
  XCircle,
  Settings,
  SlidersHorizontal,
  RotateCcw,
  CheckCircle2,
  Images,
  RefreshCw,
  Upload,
  Download,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Progress } from '@/components/ui/progress';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from '@/contexts/LanguageProvider';
import { useDirection } from '@/i18n/useDirection';
import {
  ScanStage,
  LiveThumbnail,
  ScannerDevice,
  ScannerSourceType,
  LOCAL_SCANNER_AGENT_URL,
  getScanStageLabel,
  getScannerStatus,
  listAllScanners,
  downloadWindowsScannerAgent,
} from '@/services/scannerService';
import { FormScanSettings } from '@/utils/scannerPreferences';
import ScannerWorkstationSettings from '@/components/scanner/ScannerWorkstationSettings';
import ScannedDocumentPreview, { ScanPreviewData } from './ScannedDocumentPreview';

interface ScannerStatus {
  error?: string;
  deviceId?: string;
  data?: {
    deviceId?: string;
    [key: string]: unknown;
  };
  [key: string]: unknown;
}

interface ScannerTabProps {
  t: Record<string, string>;
  scanSettings: FormScanSettings;
  handleScanSettingChange: (key: string, value: string) => void;
  scanning: boolean;
  scanProgress: number;
  scanResult: ScanPreviewData | null;
  scanError?: string | null;
  liveThumbnails?: LiveThumbnail[];
  scannerStatus?: ScannerStatus | null;
  loadingScannerStatus?: boolean;
  handleStartScan: (localDeviceId?: string, deviceSource?: ScannerSourceType) => void;
  onRemoveScan?: () => void;
  scanStage?: ScanStage | null;
  scanPage?: number;
  onCancelScan?: () => void;
  onRescan?: (localDeviceId?: string, deviceSource?: ScannerSourceType) => void;
  onUseScan?: () => void;
  isScanAttached?: boolean;
  onSwitchToUpload?: () => void;
}

const PIPELINE_STAGES: ScanStage[] = ['detecting', 'preparing', 'scanning', 'processing'];

const ScannerTab: React.FC<ScannerTabProps> = ({
  t,
  scanSettings,
  handleScanSettingChange,
  scanning,
  scanProgress,
  scanResult,
  scanError = null,
  liveThumbnails = [],
  scannerStatus,
  loadingScannerStatus = false,
  handleStartScan,
  onRemoveScan,
  scanStage = null,
  scanPage = 0,
  onCancelScan,
  onRescan,
  onUseScan,
  isScanAttached = false,
  onSwitchToUpload,
}) => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { currentUser } = useAuth();
  const { t: translate, language } = useLanguage();
  const { dir } = useDirection();
  const lang: 'fr' | 'ar' = language === 'ar' ? 'ar' : 'fr';

  const [refreshedStatus, setRefreshedStatus] = useState<ScannerStatus | null>(null);
  const [discoveredLocalDevices, setDiscoveredLocalDevices] = useState<ScannerDevice[]>([]);
  const [discoveredNetworkDevices, setDiscoveredNetworkDevices] = useState<ScannerDevice[]>([]);
  const [isLocalAgentReachable, setIsLocalAgentReachable] = useState(false);
  const [selectedDeviceKey, setSelectedDeviceKey] = useState<string>('');
  const [loadingDevices, setLoadingDevices] = useState(true);
  const [isCheckingScanner, setIsCheckingScanner] = useState(false);
  const [isDownloadingAgent, setIsDownloadingAgent] = useState(false);
  const [noScannerAlertVisible, setNoScannerAlertVisible] = useState(false);
  const [isWorkstationSettingsOpen, setIsWorkstationSettingsOpen] = useState(false);

  const tr = (key: string, frDefault: string, arDefault: string) => {
    const val = translate(key);
    if (val && val !== key) return val;
    return lang === 'ar' ? arDefault : frDefault;
  };

  const toDeviceKey = (dev: ScannerDevice) => `${dev.source || 'network'}::${dev.id}`;

  const discoverScanners = async (refresh = false) => {
    setLoadingDevices(true);
    try {
      const merged = await listAllScanners({ refresh });
      setDiscoveredLocalDevices(merged.localDevices);
      setDiscoveredNetworkDevices(merged.networkDevices);
      setIsLocalAgentReachable(merged.localAgentAvailable);
      if (merged.devices.length > 0) {
        setSelectedDeviceKey((prev) => {
          if (prev && merged.devices.some((d) => toDeviceKey(d) === prev)) return prev;
          const preferred = merged.devices.find((d) => d.isDefault) || merged.devices[0];
          return preferred ? toDeviceKey(preferred) : '';
        });
      }
      return merged;
    } finally {
      setLoadingDevices(false);
    }
  };

  useEffect(() => {
    void discoverScanners(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const effectiveStatus = refreshedStatus ?? scannerStatus;
  const rawDeviceId = effectiveStatus?.data?.deviceId ?? effectiveStatus?.deviceId;
  const isServerScannerConfigured = Boolean(rawDeviceId && rawDeviceId !== 'Not selected');

  // Merge discovered local USB + network devices, preserving server status fallback if /api/scan/devices hasn't returned it
  const mergedDevices: ScannerDevice[] = React.useMemo(() => {
    const list: ScannerDevice[] = [...discoveredLocalDevices, ...discoveredNetworkDevices];
    if (
      isServerScannerConfigured &&
      typeof rawDeviceId === 'string' &&
      !discoveredNetworkDevices.some((d) => d.id === rawDeviceId)
    ) {
      list.push({
        id: rawDeviceId,
        name: rawDeviceId,
        source: 'network',
        isDefault: discoveredLocalDevices.length === 0,
      });
    }
    return list;
  }, [discoveredLocalDevices, discoveredNetworkDevices, isServerScannerConfigured, rawDeviceId]);

  const activeDevice =
    mergedDevices.find((d) => toDeviceKey(d) === selectedDeviceKey) || mergedDevices[0] || null;
  const isLocalAgentReady = discoveredLocalDevices.length > 0;
  const isScannerConfigured = mergedDevices.length > 0;

  const activeDeviceLabel = activeDevice
    ? activeDevice.name
    : isLocalAgentReachable
      ? lang === 'ar'
        ? 'الوكيل المحلي متصل — لا يوجد ماسح USB'
        : 'Agent local connecté — aucun scanner USB'
      : t.scannerNotConfigured || tr('scanner.notConfigured', 'Scanner non configuré', 'الماسح الضوئي غير مهيأ');

  const isEffectiveLoading =
    (!isScannerConfigured && (loadingScannerStatus || loadingDevices)) || isCheckingScanner;

  const refreshScannerState = async (): Promise<boolean> => {
    setIsCheckingScanner(true);
    try {
      const [mergedResult, serverStatusResult] = await Promise.allSettled([
        discoverScanners(true),
        getScannerStatus(),
      ]);

      const hasDevices =
        mergedResult.status === 'fulfilled' && mergedResult.value.devices.length > 0;

      let serverReady = false;
      if (serverStatusResult.status === 'fulfilled') {
        const latest = serverStatusResult.value;
        setRefreshedStatus(latest as ScannerStatus);
        queryClient.setQueryData(['scannerStatus'], latest);
        await queryClient.invalidateQueries({ queryKey: ['scannerStatus'] });
        const latestDeviceId = latest?.data?.deviceId ?? latest?.deviceId;
        serverReady = Boolean(latestDeviceId && latestDeviceId !== 'Not selected');
      }

      const ready = hasDevices || serverReady;
      setNoScannerAlertVisible(!ready);
      return ready;
    } catch {
      setNoScannerAlertVisible(true);
      return false;
    } finally {
      setIsCheckingScanner(false);
    }
  };

  const handleDownloadWindowsAgent = async () => {
    if (isDownloadingAgent) return;
    setIsDownloadingAgent(true);
    try {
      await downloadWindowsScannerAgent();
      toast.success(
        lang === 'ar'
          ? 'تم تنزيل أداة ماسح USB للويندوز. فك الضغط وشغّل install-scanner-agent.bat ثم اضغط تحديث.'
          : 'Agent USB Windows téléchargé. Extrayez l’archive, lancez install-scanner-agent.bat puis actualisez.'
      );
    } catch {
      toast.error(
        lang === 'ar'
          ? 'تعذر تنزيل أداة ماسح USB للويندوز.'
          : 'Impossible de télécharger l’agent USB Windows.'
      );
    } finally {
      setIsDownloadingAgent(false);
    }
  };

  const handleConfigureScannerClick = async () => {
    if (isServerScannerConfigured) {
      setNoScannerAlertVisible(false);
      navigate('/dashboard/scan');
      return;
    }

    const ready = await refreshScannerState();
    if (ready && activeDevice?.source !== 'usb-local') {
      navigate('/dashboard/scan');
    }
  };

  const triggerScan = () => {
    if (activeDevice?.source === 'usb-local') {
      handleStartScan(activeDevice.id, 'usb-local');
    } else if (activeDevice?.source === 'network') {
      handleStartScan(undefined, 'network');
    } else {
      handleStartScan(undefined, undefined);
    }
  };

  const triggerRescan = () => {
    if (onRescan) {
      if (activeDevice?.source === 'usb-local') {
        onRescan(activeDevice.id, 'usb-local');
      } else if (activeDevice?.source === 'network') {
        onRescan(undefined, 'network');
      } else {
        onRescan(undefined, undefined);
      }
    } else {
      triggerScan();
    }
  };

  const handleOpenScannerPreferences = () => {
    if (currentUser?.role === 'Admin') {
      navigate('/dashboard/organization/settings?tab=scanner');
      return;
    }
    setIsWorkstationSettingsOpen(true);
  };

  const normalizedSelectFormat =
    scanSettings.format?.toLowerCase() === 'jpeg'
      ? 'jpg'
      : scanSettings.format?.toLowerCase() || 'pdf';
  const normalizedColorMode = scanSettings.colorMode || 'Color';
  const normalizedSource = scanSettings.documentSource || 'Flatbed';

  const clampedProgress = Math.min(Math.max(scanProgress, 0), 100);
  const stageLabel = getScanStageLabel(scanStage || 'scanning', scanPage || 0, translate, lang);
  const cancelLabel = tr('scanner.actions.cancel', 'Annuler', 'إلغاء');
  const effectiveError = scanError || (typeof effectiveStatus?.error === 'string' && effectiveStatus.error.trim() ? effectiveStatus.error : null);

  // ASYNC OCR FIX: Guarantee cleanup of any component-scoped polling timer on unmount
  const statusPollIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  useEffect(() => {
    return () => {
      if (statusPollIntervalRef.current) {
        clearInterval(statusPollIntervalRef.current);
        statusPollIntervalRef.current = null;
      }
    };
  }, []);

  // ASYNC OCR FIX: As soon as physical PDF is ready (scanStage === 'done' or scan finished), show PREVIEW immediately without waiting on background OCR
  const isPhysicalScanReady = Boolean(scanResult && (!scanning || scanStage === 'done'));

  // Determine the 4 explicit Dark Studio States:
  // State B: SCANNING
  // State C: ERROR
  // State D: PREVIEW
  // State A: IDLE
  const currentState: 'SCANNING' | 'ERROR' | 'PREVIEW' | 'IDLE' = isPhysicalScanReady
    ? 'PREVIEW'
    : scanning
      ? 'SCANNING'
      : effectiveError
        ? 'ERROR'
        : 'IDLE';

  const activeStageIndex = Math.max(
    0,
    PIPELINE_STAGES.indexOf((scanStage as ScanStage) || 'detecting')
  );

  return (
    <div
      dir={dir}
      className="rounded-xl border border-zinc-800 bg-zinc-950 text-zinc-100 overflow-hidden shadow-lg"
    >
      {/* Top Studio Toolbar */}
      <div className="bg-zinc-900/95 border-b border-zinc-800 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        {/* Merged Scanner Selector / Status + Refresh + Windows USB Agent Helper */}
        <div className="flex items-center gap-2 min-w-0 flex-wrap">
          {mergedDevices.length > 0 ? (
            <div className="flex items-center gap-1.5 flex-wrap">
              <Select
                value={activeDevice ? toDeviceKey(activeDevice) : ''}
                onValueChange={setSelectedDeviceKey}
                disabled={scanning}
              >
                <SelectTrigger className="min-w-[230px] max-w-[320px] h-8 bg-zinc-950 border-zinc-700 text-zinc-100 text-xs">
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    <span className="h-2 w-2 rounded-full bg-emerald-400 flex-shrink-0" />
                    <SelectValue />
                  </div>
                </SelectTrigger>
                <SelectContent className="bg-zinc-900 border-zinc-700 text-zinc-100">
                  {mergedDevices.map((dev) => {
                    const isLocal = dev.source === 'usb-local';
                    return (
                      <SelectItem key={toDeviceKey(dev)} value={toDeviceKey(dev)}>
                        <span className="inline-flex items-center gap-2">
                          <span className="truncate max-w-[190px]">{dev.name}</span>
                          <span
                            className={`inline-flex items-center px-1.5 py-0.5 rounded text-[11px] font-medium border ${
                              isLocal
                                ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                                : 'bg-sky-500/15 text-sky-300 border-sky-500/30'
                            }`}
                          >
                            {isLocal
                              ? lang === 'ar'
                                ? 'USB محلي'
                                : 'USB local'
                              : lang === 'ar'
                                ? 'شبكة'
                                : 'Réseau'}
                          </span>
                        </span>
                      </SelectItem>
                    );
                  })}
                </SelectContent>
              </Select>
            </div>
          ) : (
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-md bg-zinc-950 border border-zinc-800 text-xs">
              <span
                className={`h-2 w-2 rounded-full flex-shrink-0 ${
                  isEffectiveLoading
                    ? 'bg-zinc-400 animate-pulse'
                    : isScannerConfigured
                      ? 'bg-emerald-400'
                      : 'bg-amber-400'
                }`}
              />
              <span className="text-zinc-300 truncate max-w-[240px]" title={activeDeviceLabel}>
                {isEffectiveLoading
                  ? tr('scanner.checking', 'Vérification du scanner...', 'جاري التحقق من حالة الماسح الضوئي...')
                  : activeDeviceLabel}
              </span>
            </div>
          )}

          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => void refreshScannerState()}
            disabled={scanning || isCheckingScanner}
            title={tr('scanner.refreshStatus', "Actualiser l'état", 'تحديث قائمة الماسحات')}
            aria-label={tr('scanner.refreshStatus', "Actualiser l'état", 'تحديث قائمة الماسحات')}
            className="h-8 w-8 text-zinc-300 hover:text-white hover:bg-zinc-800 shrink-0"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isCheckingScanner || loadingDevices ? 'animate-spin' : ''}`} />
          </Button>

          {!isLocalAgentReachable && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={handleDownloadWindowsAgent}
              disabled={isDownloadingAgent}
              title={
                lang === 'ar'
                  ? 'تنزيل أداة تشغيل ماسح USB المرتبط بجهاز Windows'
                  : 'Télécharger l’agent local pour scanner USB Windows'
              }
              className="text-zinc-300 hover:text-white hover:bg-zinc-800 h-8 px-2.5 text-xs gap-1.5"
            >
              {isDownloadingAgent ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Download className="h-3.5 w-3.5 text-emerald-400" />
              )}
              <span className="hidden xl:inline">
                {lang === 'ar' ? 'تثبيت أداة ماسح USB للويندوز' : 'Agent USB Windows'}
              </span>
            </Button>
          )}

          {(currentUser?.role === 'Admin' || currentUser?.role === 'AdminTuningDesk') && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={handleConfigureScannerClick}
              disabled={scanning || isCheckingScanner}
              className="text-zinc-300 hover:text-white hover:bg-zinc-800 h-8 px-2.5 text-xs"
            >
              <Settings className="h-3.5 w-3.5 me-1.5" />
              {t.configureScanner || (lang === 'ar' ? 'إعداد الماسح الضوئي' : 'Configurer')}
            </Button>
          )}
        </div>

        {/* Format, Resolution & Quick Per-Scan Overrides + Settings Gear */}
        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center gap-1.5">
            <span className="text-xs text-zinc-300">
              {t.format || (lang === 'ar' ? 'الصيغة' : 'Format')}
            </span>
            <Select
              value={normalizedSelectFormat}
              onValueChange={(value) => handleScanSettingChange('format', value)}
              disabled={scanning}
            >
              <SelectTrigger className="w-[88px] h-8 bg-zinc-950 border-zinc-700 text-zinc-100 text-xs">
                <SelectValue placeholder={lang === 'ar' ? 'الصيغة' : 'Format'} />
              </SelectTrigger>
              <SelectContent className="bg-zinc-900 border-zinc-700 text-zinc-100">
                <SelectItem value="pdf">{t.pdfFormat || 'PDF'}</SelectItem>
                <SelectItem value="jpg">{t.jpegFormat || 'JPEG'}</SelectItem>
                <SelectItem value="png">{t.pngFormat || 'PNG'}</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="flex items-center gap-1.5">
            <span className="text-xs text-zinc-300">
              {t.resolution || (lang === 'ar' ? 'الدقة' : 'DPI')}
            </span>
            <Select
              value={scanSettings.resolution}
              onValueChange={(value) => handleScanSettingChange('resolution', value)}
              disabled={scanning}
            >
              <SelectTrigger className="w-[102px] h-8 bg-zinc-950 border-zinc-700 text-zinc-100 text-xs tabular-nums">
                <SelectValue placeholder="DPI" />
              </SelectTrigger>
              <SelectContent className="bg-zinc-900 border-zinc-700 text-zinc-100">
                <SelectItem value="150">150 DPI</SelectItem>
                <SelectItem value="300">300 DPI</SelectItem>
                <SelectItem value="600">600 DPI</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="flex items-center gap-1.5">
            <Select
              value={normalizedColorMode}
              onValueChange={(value) => handleScanSettingChange('colorMode', value)}
              disabled={scanning}
            >
              <SelectTrigger
                aria-label={lang === 'ar' ? 'وضع الألوان' : 'Mode couleur'}
                className="w-[116px] h-8 bg-zinc-950 border-zinc-700 text-zinc-100 text-xs"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent className="bg-zinc-900 border-zinc-700 text-zinc-100">
                <SelectItem value="Color">{lang === 'ar' ? 'ملون' : 'Couleur'}</SelectItem>
                <SelectItem value="Grayscale">{lang === 'ar' ? 'رمادي' : 'Niveaux gris'}</SelectItem>
                <SelectItem value="BlackAndWhite">{lang === 'ar' ? 'أبيض/أسود' : 'N&B'}</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="flex items-center gap-1.5">
            <Select
              value={normalizedSource}
              onValueChange={(value) => handleScanSettingChange('documentSource', value)}
              disabled={scanning}
            >
              <SelectTrigger
                aria-label={lang === 'ar' ? 'مصدر الورق' : 'Source'}
                className="w-[104px] h-8 bg-zinc-950 border-zinc-700 text-zinc-100 text-xs"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent className="bg-zinc-900 border-zinc-700 text-zinc-100">
                <SelectItem value="Flatbed">{lang === 'ar' ? 'مسطح' : 'Plateau'}</SelectItem>
                <SelectItem value="Feeder">{lang === 'ar' ? 'ADF تلقائي' : 'ADF'}</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={handleOpenScannerPreferences}
            disabled={scanning}
            title={
              lang === 'ar'
                ? 'إعدادات الماسح الضوئي الافتراضية و OCR'
                : 'Paramètres par défaut Scanner & OCR'
            }
            aria-label={
              lang === 'ar'
                ? 'إعدادات الماسح الضوئي و OCR'
                : 'Paramètres Scanner & OCR'
            }
            className="h-8 w-8 text-zinc-300 hover:text-white hover:bg-zinc-800 shrink-0"
          >
            <SlidersHorizontal className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {/* Dark Central Container (min-h-[520px]) */}
      <div className="min-h-[520px] bg-zinc-950 flex flex-col">
        {noScannerAlertVisible && !isScannerConfigured && (
          <Alert className="mx-4 mt-4 w-auto border-amber-500/40 bg-amber-950/30 text-amber-100">
            <AlertTriangle className="h-4 w-4 text-amber-400" />
            <AlertDescription className="flex flex-wrap items-center justify-between gap-3 text-sm text-amber-100">
              <span>
                {tr(
                  'scanner.noScannerDetected',
                  'Aucun scanner détecté. Vérifiez le branchement USB et les permissions, puis cliquez sur Actualiser.',
                  'لم يتم العثور على أي ماسح ضوئي. يرجى التحقق من توصيل كابل USB والصلاحيات ثم النقر على تحديث الحالة.'
                )}
              </span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={refreshScannerState}
                disabled={isCheckingScanner}
                className="border-amber-500/40 bg-zinc-950 text-amber-200 hover:bg-amber-950/60 hover:text-white"
              >
                <RefreshCw className={`h-3.5 w-3.5 me-1.5 ${isCheckingScanner ? 'animate-spin' : ''}`} />
                {tr('scanner.refreshStatus',"Actualiser l'état", 'تحديث الحالة')}
              </Button>
            </AlertDescription>
          </Alert>
        )}

        {/* STATE A: IDLE */}
        {currentState === 'IDLE' && (
          <div className="flex-1 flex flex-col items-center justify-center p-6">
            {isEffectiveLoading ? (
              <div className="flex flex-col items-center gap-3 text-zinc-200">
                <Loader2 className="h-8 w-8 animate-spin text-emerald-400" />
                <span className="text-sm">
                  {lang === 'ar'
                    ? 'جاري التحقق من حالة الماسح الضوئي...'
                    : 'Vérification du scanner...'}
                </span>
              </div>
            ) : !isScannerConfigured ? (
              <div className="max-w-lg w-full rounded-xl border border-amber-500/30 bg-amber-950/20 p-6 text-center space-y-4">
                <div className="mx-auto h-12 w-12 rounded-full bg-amber-500/15 border border-amber-500/30 flex items-center justify-center">
                  <AlertTriangle className="h-6 w-6 text-amber-400" />
                </div>
                <div className="space-y-2">
                  <p className="text-base font-semibold text-amber-200">
                    {isLocalAgentReachable
                      ? lang === 'ar'
                        ? 'الوكيل المحلي متصل، لكن لا يوجد ماسح USB مكتشف'
                        : 'Agent local connecté, aucun scanner USB détecté'
                      : t.scannerNotConfigured ||
                        tr('scanner.notConfigured', 'Scanner non configuré ou hors ligne', 'الماسح الضوئي غير متصل أو غير مهيأ')}
                  </p>
                  <p className="text-sm text-amber-200/85 leading-relaxed">
                    {isLocalAgentReachable ? (
                      lang === 'ar'
                        ? 'تأكد من تشغيل الماسح الضوئي وتوصيل كابل USB بهذا الحاسوب ثم اضغط تحديث الحالة.'
                        : 'Vérifiez que votre scanner USB est allumé et bien branché à ce PC Windows, puis cliquez sur Actualiser.'
                    ) : lang === 'ar' ? (
                      <>
                        للمسح من الماسح الضوئي المتصل بحاسوبك (Windows USB)، شغّل وكيل الماسح المحلي على{' '}
                        <bdi dir="ltr" className="font-mono text-amber-100">{LOCAL_SCANNER_AGENT_URL}</bdi> ثم اضغط تحديث الحالة، أو ارفع ملف PDF يدوياً.
                      </>
                    ) : (
                      <>
                        Pour numériser depuis un scanner USB sur votre PC Windows, démarrez l’agent local sur{' '}
                        <bdi dir="ltr" className="font-mono text-amber-100">{LOCAL_SCANNER_AGENT_URL}</bdi> puis actualisez, ou importez un fichier PDF manuellement.
                      </>
                    )}
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={refreshScannerState}
                    disabled={isCheckingScanner}
                    className="border-amber-500/40 bg-zinc-950 text-amber-200 hover:bg-amber-950/60 hover:text-white"
                  >
                    <RefreshCw className={`h-4 w-4 me-2 ${isCheckingScanner ? 'animate-spin' : ''}`} />
                    {tr('scanner.refreshStatus',"Actualiser l'état", 'تحديث الحالة')}
                  </Button>
                  {!isLocalAgentReachable && (
                    <Button
                      type="button"
                      variant="outline"
                      onClick={handleDownloadWindowsAgent}
                      disabled={isDownloadingAgent}
                      className="border-emerald-500/40 bg-emerald-950/30 text-emerald-200 hover:bg-emerald-900/50 hover:text-white"
                    >
                      {isDownloadingAgent ? (
                        <Loader2 className="h-4 w-4 me-2 animate-spin" />
                      ) : (
                        <Download className="h-4 w-4 me-2" />
                      )}
                      {lang === 'ar'
                        ? 'تثبيت أداة ماسح USB للويندوز'
                        : 'Télécharger Agent USB Windows'}
                    </Button>
                  )}
                  {onSwitchToUpload && (
                    <Button
                      type="button"
                      variant="outline"
                      onClick={onSwitchToUpload}
                      className="border-zinc-700 bg-zinc-950 text-zinc-100 hover:bg-zinc-800 hover:text-white"
                    >
                      <Upload className="h-4 w-4 me-2" />
                      {lang === 'ar' ? 'رفع ملف PDF / صورة' : 'Importer un fichier'}
                    </Button>
                  )}
                  {(currentUser?.role === 'Admin' || currentUser?.role === 'AdminTuningDesk') && (
                    <Button
                      type="button"
                      variant="ghost"
                      onClick={handleConfigureScannerClick}
                      disabled={isCheckingScanner}
                      className="text-zinc-300 hover:bg-zinc-800 hover:text-white"
                    >
                      <Settings className="h-4 w-4 me-2" />
                      {t.configureScanner ||
                        tr('scanner.configure', 'Configurer (serveur)', 'إعداد ماسح الخادم')}
                    </Button>
                  )}
                </div>
              </div>
            ) : (
              <div className="max-w-md w-full rounded-xl border-2 border-dashed border-zinc-800 bg-zinc-900/30 p-8 text-center space-y-5">
                <div className="mx-auto h-16 w-16 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center">
                  <FileScan className="h-8 w-8 text-emerald-400" />
                </div>
                <div className="space-y-1.5">
                  <h4 className="text-base font-semibold text-zinc-100">
                    {tr('scanner.studio.readyTitle', 'Prêt pour la numérisation', 'جاهز للمسح الضوئي')}
                  </h4>
                  <p className="text-sm text-zinc-300">
                    {tr(
                      'scanner.studio.readyHint',
                      'Placez votre document dans le scanner puis lancez la capture.',
                      'ضع المستند في الماسح الضوئي ثم ابدأ عملية المسح.'
                    )}
                  </p>
                </div>

                <div className="flex items-center justify-center gap-2 flex-wrap">
                  <Badge className="bg-zinc-900 border border-zinc-700 text-zinc-200 uppercase">
                    {normalizedSelectFormat}
                  </Badge>
                  <Badge className="bg-zinc-900 border border-zinc-700 text-zinc-200 tabular-nums">
                    <bdi dir="ltr">{scanSettings.resolution} DPI</bdi>
                  </Badge>
                  <Badge className="bg-zinc-900 border border-zinc-700 text-zinc-200">
                    {normalizedColorMode === 'Color'
                      ? lang === 'ar'
                        ? 'ملون'
                        : 'Couleur'
                      : normalizedColorMode === 'Grayscale'
                        ? lang === 'ar'
                          ? 'تدرج رمادي'
                          : 'Niveaux de gris'
                        : lang === 'ar'
                          ? 'أبيض وأسود'
                          : 'N&B'}
                  </Badge>
                  {scanSettings.paperSize && (
                    <Badge className="bg-zinc-900 border border-zinc-700 text-zinc-200">
                      <bdi dir="ltr">{scanSettings.paperSize}</bdi>
                    </Badge>
                  )}
                  {normalizedSource === 'Feeder' && (
                    <Badge className="bg-zinc-900 border border-zinc-700 text-zinc-200">
                      {scanSettings.duplex === 'true' ? 'ADF · Duplex' : 'ADF'}
                    </Badge>
                  )}
                  <Badge className="bg-zinc-900 border border-zinc-700 text-zinc-300">
                    {scanSettings.autoOcr === 'false'
                      ? lang === 'ar'
                        ? 'OCR متوقف'
                        : 'OCR désactivé'
                      : `OCR: ${scanSettings.languages || 'ara+fra'}`}
                  </Badge>
                </div>

                <Button
                  type="button"
                  onClick={triggerScan}
                  size="lg"
                  className="w-full bg-emerald-600 hover:bg-emerald-500 text-white font-medium"
                >
                  <FileScan className="me-2 h-5 w-5" />
                  {t.scanDocument || (lang === 'ar' ? 'مسح المستند' : 'Numériser le document')}
                </Button>
              </div>
            )}
          </div>
        )}

        {/* STATE B: SCANNING */}
        {currentState === 'SCANNING' && (
          <div className="flex-1 flex flex-col justify-between p-6 gap-6">
            <div className="flex-1 flex flex-col items-center justify-center">
              <div className="max-w-lg w-full rounded-xl border border-zinc-800 bg-zinc-900/60 p-6 space-y-6">
                {/* Animated Scanner Status */}
                <div className="flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="h-11 w-11 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center flex-shrink-0">
                      <Loader2 className="h-6 w-6 animate-spin text-emerald-400" />
                    </div>
                    <div className="min-w-0 text-start">
                      <p className="text-sm font-semibold text-zinc-100 truncate">{stageLabel}</p>
                      <p className="text-xs text-zinc-300">
                        {normalizedSelectFormat.toUpperCase()} · <bdi dir="ltr">{scanSettings.resolution} DPI</bdi>
                        {scanPage > 0 && (
                          <>
                            {' · '}
                            {lang === 'ar' ? `الصفحة ${scanPage}` : `Page ${scanPage}`}
                          </>
                        )}
                      </p>
                    </div>
                  </div>

                  <span className="text-sm font-semibold text-emerald-400 flex-shrink-0">
                    <bdi dir="ltr">{clampedProgress}%</bdi>
                  </span>
                </div>

                {/* Real Progress Bar */}
                <Progress
                  value={clampedProgress}
                  className="h-2.5 bg-zinc-800 [&>div]:bg-emerald-500"
                />

                {/* Stage Stepper */}
                <div className="grid grid-cols-4 gap-2">
                  {PIPELINE_STAGES.map((stage, idx) => {
                    const isCompleted = idx < activeStageIndex;
                    const isCurrent = idx === activeStageIndex;
                    return (
                      <div
                        key={stage}
                        className={`rounded-md px-2 py-1.5 text-center text-[13px] border transition-colors ${
                          isCurrent
                            ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300 font-medium'
                            : isCompleted
                              ? 'border-zinc-700 bg-zinc-800/80 text-zinc-200'
                              : 'border-zinc-800 bg-zinc-950/60 text-zinc-300'
                        }`}
                      >
                        <span className="inline-flex items-center gap-1 justify-center">
                          {isCompleted && <CheckCircle2 className="h-3 w-3 text-emerald-400" />}
                          {getScanStageLabel(stage, 0, translate, lang).replace(/\.\.\.$/, '')}
                        </span>
                      </div>
                    );
                  })}
                </div>

                {/* Cancel Action */}
                {onCancelScan && (
                  <div className="flex justify-end pt-1">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={onCancelScan}
                      className="border-red-500/40 bg-red-950/30 text-red-300 hover:bg-red-900/50 hover:text-white"
                    >
                      <XCircle className="me-2 h-4 w-4" />
                      {cancelLabel}
                    </Button>
                  </div>
                )}
              </div>
            </div>

            {/* Live Multi-Page Thumbnails Strip inside Dark Stage */}
            <div className="rounded-xl border border-zinc-800 bg-zinc-900/80 px-4 py-3 space-y-3">
              <div className="flex items-center justify-between text-xs text-zinc-300">
                <span className="flex items-center gap-1.5 font-medium">
                  <Images className="h-4 w-4 text-emerald-400" />
                  {tr(
                    'scanner.liveThumbnails.title',
                    'Pages numérisées en direct',
                    'الصفحات الممسوحة مباشرة'
                  )}
                </span>
                <Badge className="bg-zinc-800 border-zinc-700 text-zinc-200">
                  <bdi dir="ltr">{liveThumbnails.length}</bdi>
                </Badge>
              </div>

              {liveThumbnails.length > 0 ? (
                <div className="flex items-center gap-3 overflow-x-auto pb-1">
                  {liveThumbnails.map((thumb) => (
                    <div
                      key={thumb.page}
                      className="relative flex-shrink-0 rounded-md overflow-hidden border border-zinc-700 bg-zinc-950 shadow-sm"
                    >
                      <img
                        src={thumb.url}
                        alt={`Page ${thumb.page}`}
                        className="h-24 w-20 object-cover block"
                      />
                      <span className="absolute bottom-1 end-1 rounded bg-zinc-950/85 border border-zinc-700 px-1.5 py-0.5 text-[13px] font-medium text-zinc-100 tabular-nums">
                        <bdi dir="ltr">P.{thumb.page}</bdi>
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="flex items-center justify-center h-24 rounded-md border border-dashed border-zinc-800 bg-zinc-950/60 text-xs text-zinc-300">
                  {stageLabel}
                </div>
              )}
            </div>
          </div>
        )}

        {/* STATE C: ERROR */}
        {currentState === 'ERROR' && (
          <div className="flex-1 flex flex-col items-center justify-center p-6">
            <div className="max-w-md w-full rounded-xl border border-red-500/40 bg-red-950/25 p-6 text-center space-y-4">
              <div className="mx-auto h-12 w-12 rounded-full bg-red-500/15 border border-red-500/30 flex items-center justify-center">
                <AlertTriangle className="h-6 w-6 text-red-400" />
              </div>
              <div className="space-y-1.5">
                <p className="text-base font-semibold text-red-200">
                  {getScanStageLabel('error', 0, translate, lang)}
                </p>
                <p className="text-sm text-red-200/80">{effectiveError}</p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                <Button
                  type="button"
                  onClick={triggerRescan}
                  className="bg-red-600 hover:bg-red-500 text-white"
                >
                  <RotateCcw className="h-4 w-4 me-1.5" />
                  {tr('scanner.actions.retry', 'Réessayer', 'إعادة المحاولة')}
                </Button>
                {onSwitchToUpload && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={onSwitchToUpload}
                    className="border-zinc-700 bg-zinc-950 text-zinc-200 hover:bg-zinc-800 hover:text-white"
                  >
                    <Upload className="h-4 w-4 me-1.5" />
                    {lang === 'ar' ? 'رفع ملف يدوياً' : 'Importer un fichier'}
                  </Button>
                )}
                {(currentUser?.role === 'Admin' || currentUser?.role === 'AdminTuningDesk') && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={handleConfigureScannerClick}
                    disabled={isCheckingScanner}
                    className="border-zinc-700 bg-zinc-950 text-zinc-200 hover:bg-zinc-800 hover:text-white"
                  >
                    <Settings className="h-4 w-4 me-1.5" />
                    {t.configureScanner ||
                      (lang === 'ar' ? 'إعداد الماسح الضوئي' : 'Configurer le scanner')}
                  </Button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* STATE D: PREVIEW */}
        {currentState === 'PREVIEW' && scanResult && (
          <ScannedDocumentPreview
            t={t}
            scanResult={scanResult}
            onRemove={onRemoveScan}
            onRescan={triggerRescan}
            onUseScan={onUseScan}
            isScanAttached={isScanAttached}
            embedded
          />
        )}
      </div>

      {/* Workstation Scanner & OCR Modal for non-Admin scanner operators */}
      <Dialog open={isWorkstationSettingsOpen} onOpenChange={setIsWorkstationSettingsOpen}>
        <DialogContent
          dir={dir}
          className="w-[95vw] sm:max-w-[780px] max-h-[90vh] overflow-y-auto bg-white text-foreground border border-border"
        >
          <DialogHeader className="pb-3 border-b border-border">
            <DialogTitle className="text-lg font-bold text-foreground flex items-center gap-2">
              <Settings className="h-5 w-5 text-primary" />
              <span>
                {lang === 'ar'
                  ? 'إعدادات الماسح الضوئي و OCR لهذا الجهاز'
                  : 'Configuration du Scanner et de l’OCR'}
              </span>
            </DialogTitle>
            <DialogDescription className="text-sm text-slate-700">
              {lang === 'ar'
                ? 'اضبط الدقة الافتراضية، وضع الألوان، التغذية التلقائية وإعدادات OCR ليتم تطبيقها تلقائياً.'
                : 'Définissez la résolution, le mode couleur, le chargeur ADF et les options OCR appliquées par défaut.'}
            </DialogDescription>
          </DialogHeader>
          <div className="pt-2">
            <ScannerWorkstationSettings
              compact
              onClose={() => setIsWorkstationSettingsOpen(false)}
            />
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default ScannerTab;
