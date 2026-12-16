import React, { useState } from 'react';
import { Scan, Laptop, RefreshCw, Loader2, Download } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { toast } from 'sonner';
import { useLanguage } from '@/contexts/LanguageProvider';
import {
  downloadWindowsScannerAgent,
  type LocalAgentDiagnosticCode,
  type ScannerDevice,
} from '@/services/scannerService';

export type { ScannerDevice };

export function toScannerSelectionKey(scanner: Pick<ScannerDevice, 'id' | 'source'>): string {
  return `${scanner.source || 'network'}::${scanner.id}`;
}

interface ScannerSetupProps {
  t: Record<string, string>;
  selectedScanner: string;
  onSelectScanner: (selectionKey: string, device?: ScannerDevice) => void;
  onRefreshScanners: () => void | Promise<unknown>;
  scannersData: ScannerDevice[];
  isScannersLoading: boolean;
  isScanning?: boolean;
  localAgentAvailable?: boolean;
  localAgentDiagnosticCode?: LocalAgentDiagnosticCode;
}

const ScannerSetup: React.FC<ScannerSetupProps> = ({
  t,
  selectedScanner,
  onSelectScanner,
  onRefreshScanners,
  scannersData,
  isScannersLoading,
  isScanning: isScanningProp,
  localAgentAvailable = false,
  localAgentDiagnosticCode,
}) => {
  const { language } = useLanguage();
  const isAr = language === 'ar';
  const [isScanningLocal, setIsScanningLocal] = useState(false);
  const [isDownloadingAgent, setIsDownloadingAgent] = useState(false);
  const isScanning = Boolean(isScanningProp || isScannersLoading || isScanningLocal);

  const handleRefresh = async () => {
    if (isScanning) return;
    setIsScanningLocal(true);
    try {
      await Promise.resolve(onRefreshScanners());
    } finally {
      setIsScanningLocal(false);
    }
  };

  const handleDownloadAgent = async () => {
    if (isDownloadingAgent) return;
    setIsDownloadingAgent(true);
    try {
      await downloadWindowsScannerAgent();
      toast.success(
        isAr
          ? 'تم تنزيل أداة ماسح USB للويندوز. فك الضغط وشغّل install-scanner-agent.bat ثم اضغط تحديث.'
          : 'Agent USB Windows téléchargé. Extrayez l’archive, lancez install-scanner-agent.bat puis actualisez.'
      );
    } catch {
      toast.error(
        isAr
          ? 'تعذر تنزيل أداة ماسح USB للويندوز.'
          : 'Impossible de télécharger l’agent USB Windows.'
      );
    } finally {
      setIsDownloadingAgent(false);
    }
  };

  // Resolve current value cleanly whether caller stored composite key or raw id
  const matchedScanner =
    scannersData.find((s) => toScannerSelectionKey(s) === selectedScanner) ||
    scannersData.find((s) => s.id === selectedScanner);
  const selectValue = matchedScanner ? toScannerSelectionKey(matchedScanner) : selectedScanner;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center">
          <Scan className="w-5 h-5 me-2" />
          {t.scannerSetup}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <div>
          <h3 className="font-medium mb-2">{t.availableScanners}</h3>

          {isScanning ? (
            <div className="space-y-3" role="status" aria-live="polite">
              <div className="flex items-center gap-2 rounded-md border border-dashed px-3 py-2.5 text-sm text-muted-foreground bg-slate-100">
                <Loader2 className="w-4 h-4 animate-spin text-primary shrink-0" />
                <span>{t.searchingScanners || 'Recherche de scanners en cours...'}</span>
              </div>
              <div className="space-y-2">
                <Skeleton className="h-8 w-full" />
              </div>
            </div>
          ) : (
            <>
              {scannersData?.length > 0 ? (
                <Select
                  value={selectValue}
                  onValueChange={(val) => {
                    const found = scannersData.find((s) => toScannerSelectionKey(s) === val);
                    onSelectScanner(val, found);
                  }}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder={t.selectScanner} />
                  </SelectTrigger>
                  <SelectContent>
                    {scannersData.map((scanner) => {
                      const key = toScannerSelectionKey(scanner);
                      const isLocal = scanner.source === 'usb-local';
                      return (
                        <SelectItem key={key} value={key}>
                          <span className="inline-flex items-center gap-2">
                            <span>{scanner.name}</span>
                            <span
                              className={`inline-flex items-center px-1.5 py-0.5 rounded text-[11px] font-medium border ${
                                isLocal
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                  : 'bg-sky-50 text-sky-700 border-sky-200'
                              }`}
                            >
                              {isLocal
                                ? isAr
                                  ? 'USB محلي'
                                  : 'USB local'
                                : isAr
                                  ? 'شبكة'
                                  : 'Réseau'}
                            </span>
                          </span>
                        </SelectItem>
                      );
                    })}
                  </SelectContent>
                </Select>
              ) : (
                <div className="text-center py-4 bg-gray-50 rounded">
                  <Laptop className="w-10 h-10 mx-auto text-slate-700" />
                  <p className="mt-2 text-slate-700">{t.noScannersDetected}</p>
                </div>
              )}
            </>
          )}
        </div>

        <Button
          variant="outline"
          size="sm"
          onClick={handleRefresh}
          disabled={isScanning}
          className="w-full"
        >
          <RefreshCw className={`w-4 h-4 me-2 ${isScanning ? 'animate-spin' : ''}`} />
          {isScanning
            ? (t.searchingScanners || 'Recherche de scanners en cours...')
            : t.refreshScanners}
        </Button>

        {localAgentDiagnosticCode === 'LOCAL_AGENT_BLOCKED_OR_OFFLINE' && (
          <div className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2.5 text-xs text-amber-900 space-y-1.5">
            <p className="font-semibold">
              {isAr
                ? 'المتصفح يحظر الاتصال بالماسح الضوئي المحلي (HTTPS ← HTTP localhost)'
                : 'Le navigateur bloque la connexion à l’agent scanner local (HTTPS → HTTP localhost)'}
            </p>
            <p className="text-amber-800">
              {isAr
                ? 'Agent المحلي يعمل على هذا الجهاز لكن المتصفح لا يسمح للصفحة الآمنة بالاتصال به. اسمح بالمحتوى غير الآمن لمرة واحدة:'
                : 'L’agent local tourne sur ce PC, mais le navigateur refuse la requête depuis une page HTTPS. Autorisez le contenu non sécurisé une fois :'}
            </p>
            <ul className="list-disc ps-4 space-y-0.5 text-amber-800">
              <li>
                <span className="font-medium">Firefox :</span>{' '}
                {isAr
                  ? 'افتح about:config ثم عيّن security.mixed_content.block_active_content على false'
                  : 'ouvrez about:config puis réglez security.mixed_content.block_active_content sur false'}
              </li>
              <li>
                <span className="font-medium">Edge / Chrome :</span>{' '}
                {isAr
                  ? 'انقر أيقونة القفل بجانب العنوان ← إعدادات الموقع ← المحتوى غير الآمن ← سماح، ثم أعد تحميل الصفحة'
                  : 'cliquez l’icône cadenas dans la barre d’adresse → Paramètres du site → Contenu non sécurisé → Autoriser, puis rechargez la page'}
              </li>
            </ul>
          </div>
        )}

        {!localAgentAvailable && (
          <div className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-700">
            <span>
              {isAr
                ? 'لديك ماسح USB متصل مباشرة بجهاز الويندوز؟'
                : 'Scanner USB branché directement sur votre PC Windows ?'}
            </span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleDownloadAgent}
              disabled={isDownloadingAgent}
              className="h-7 px-2.5 text-xs gap-1.5 bg-white"
            >
              {isDownloadingAgent ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Download className="w-3.5 h-3.5 text-emerald-600" />
              )}
              <span>
                {isAr ? 'تثبيت أداة ماسح USB للويندوز' : 'Agent USB Windows'}
              </span>
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
};

export default ScannerSetup;
