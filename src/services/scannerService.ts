import api from './apiService';

export type ScanStage = 'detecting' | 'preparing' | 'scanning' | 'processing' | 'done' | 'error';

// ASYNC OCR FIX: Separate non-blocking OCR status type
export type OcrStatus = 'pending' | 'processing' | 'completed' | 'failed';

export type ScannerErrorCode =
  | 'SCANNER_NOT_FOUND'
  | 'SCANNER_BUSY'
  | 'SCAN_TIMEOUT'
  | 'SCAN_FAILED'
  | 'SCANNER_NO_PAPER'
  | 'SCAN_CANCELLED'
  | 'INVALID_SCAN_PARAMS'
  | 'CLIENT_TIMEOUT';

export interface ScannerConfig {
  resolution?: number | string;
  format?: 'pdf' | 'jpg' | 'jpeg' | 'png' | 'PDF' | 'JPEG' | 'PNG';
  colorMode?: 'Color' | 'Grayscale' | 'BlackAndWhite' | 'color' | 'grayscale' | 'blackAndWhite';
  documentSource?: 'Flatbed' | 'Feeder' | 'flatbed' | 'feeder';
  paperSize?: string;
  duplex?: boolean;
  autoOcr?: boolean;
  scanId?: string;
  languages?: string;
}

export type ScannerConnectionState = 'connected' | 'service_only' | 'offline';

/** Diagnostic surfaced when the browser blocks/fails the HTTPS -> localhost agent call. */
export type LocalAgentDiagnosticCode = 'LOCAL_AGENT_BLOCKED_OR_OFFLINE';

export interface ScannerBridgeTestResult {
  state: ScannerConnectionState;
  reachable: boolean;
  hardwareReady: boolean;
  latencyMs: number;
  deviceId?: string;
  devicesCount?: number;
  platform?: string;
  messageFr: string;
  messageAr: string;
  endpointTested: string;
}

export type ScannerSourceType = 'network' | 'usb-local';

export interface ScannerDevice {
  id: string;
  name: string;
  manufacturer?: string;
  type?: string;
  source?: ScannerSourceType;
  isDefault?: boolean;
  isAvailable?: boolean;
}

export interface ScannerStatusPayload {
  enabled?: boolean;
  isScanning?: boolean;
  deviceId?: string;
  resolution?: string;
  format?: string;
  platform?: string;
  hasScanimageCmd?: boolean;
  hasWindowsScanTools?: boolean;
  [key: string]: unknown;
}

export interface ScannerStatusResponse {
  success?: boolean;
  data?: ScannerStatusPayload;
  deviceId?: string;
  isAvailable?: boolean;
  selectedDevice?: ScannerDevice;
  devices?: ScannerDevice[];
  error?: string;
  [key: string]: unknown;
}

export interface ScanResult {
  scanId?: string;
  id?: string;
  fileName?: string;
  filename?: string;
  filePath?: string;
  fileUrl?: string;
  path?: string;
  format?: string;
  size?: number;
  pageCount?: number;
  pages?: number;
  ocrText?: string;
  ocrStatus?: OcrStatus;
  createdAt?: string;
  [key: string]: unknown;
}

export interface DocumentScanResult {
  scanId?: string;
  fileName?: string;
  filePath: string;
  fileUrl?: string;
  serialNumber?: number;
  year?: number;
  documentType?: string;
  ocrText?: string;
  ocrStatus?: OcrStatus;
  format?: string;
  pageCount?: number;
  [key: string]: unknown;
}

export interface ScanJobStatus {
  scanId: string;
  stage: ScanStage;
  page: number;
  availablePages?: number;
  ocrStatus?: OcrStatus;
  code?: ScannerErrorCode;
}

export interface LiveThumbnail {
  page: number;
  url: string;
}

export const LOCAL_SCANNER_AGENT_URL = String(
  import.meta.env.VITE_LOCAL_SCANNER_AGENT_URL || 'http://127.0.0.1:17284'
)
  .trim()
  .replace(/\/+$/, '');

export interface LocalScannerDevice {
  id: string;
  name: string;
  manufacturer?: string;
  type?: string;
  source: 'usb-local';
  isDefault?: boolean;
}

export interface LocalScannerAgentStatus {
  available: boolean;
  url: string;
  devices: LocalScannerDevice[];
  selectedDevice?: LocalScannerDevice;
  error?: string;
  diagnosticCode?: LocalAgentDiagnosticCode;
}

export interface LocalScanOptions {
  deviceId?: string;
  format?: string;
  resolution?: number | string;
  colorMode?: string;
  documentSource?: string;
  duplex?: boolean;
  paperSize?: string;
  baseUrl?: string;
  signal?: AbortSignal;
}

export interface LocalScanFileResult {
  file: File;
  fileName: string;
  format: 'pdf' | 'jpg' | 'png';
  pageCount: number;
  ocrText?: string;
}

const DEFAULT_FALLBACK_MESSAGES: Record<'fr' | 'ar', Record<string, string>> = {
  fr: {
    SCANNER_NOT_FOUND: 'Aucun scanner physique détecté ou module désactivé sur le serveur.',
    SCANNER_BUSY: 'Le scanner est actuellement occupé par une autre tâche.',
    SCAN_TIMEOUT: 'Délai maximal de numérisation dépassé. Vérifiez le scanner et réessayez.',
    SCAN_FAILED: 'Échec matériel lors de la numérisation du document.',
    SCANNER_NO_PAPER: 'Aucun papier détecté dans le scanner ou le chargeur.',
    SCAN_CANCELLED: 'Numérisation annulée.',
    INVALID_SCAN_PARAMS: 'Paramètres de numérisation invalides.',
    CLIENT_TIMEOUT: 'Délai d’attente dépassé côté navigateur.',
    UNKNOWN: 'Une erreur est survenue lors de la numérisation.',
  },
  ar: {
    SCANNER_NOT_FOUND: 'لم يتم العثور على أي ماسح ضوئي متصل أو الوحدة معطلة على الخادم.',
    SCANNER_BUSY: 'الماسح الضوئي مشغول حالياً بعملية مسح أخرى.',
    SCAN_TIMEOUT: 'انتهت المهلة القصوى للمسح الضوئي. يرجى التحقق من الماسح والمحاولة مجدداً.',
    SCAN_FAILED: 'حدث خطأ أثناء المسح الضوئي للمستند.',
    SCANNER_NO_PAPER: 'لم يتم الكشف عن أي ورق في الماسح الضوئي أو وحدة التغذية.',
    SCAN_CANCELLED: 'تم إلغاء عملية المسح الضوئي.',
    INVALID_SCAN_PARAMS: 'إعدادات المسح الضوئي غير صالحة.',
    CLIENT_TIMEOUT: 'انتهت مهلة الانتظار من جهة المتصفح.',
    UNKNOWN: 'حدث خطأ غير متوقع أثناء المسح الضوئي.',
  },
};

export function createScanId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  const rand = Math.random().toString(36).slice(2, 10);
  return `scan_${Date.now()}_${rand}`;
}

/**
 * Extract backend error code and translate to fr/ar — never exposes "Request failed with status code".
 */
export function getScannerErrorCode(error: unknown): ScannerErrorCode | null {
  if (!error || typeof error !== 'object') return null;
  const err = error as {
    code?: string;
    name?: string;
    response?: { status?: number; data?: { code?: string } };
  };
  const apiCode = err.response?.data?.code;
  if (apiCode && apiCode in DEFAULT_FALLBACK_MESSAGES.fr) {
    return apiCode as ScannerErrorCode;
  }
  if (err.code === 'ECONNABORTED' || err.name === 'AbortError' || err.code === 'ERR_CANCELED') {
    return err.code === 'ERR_CANCELED' || err.name === 'AbortError' ? 'SCAN_CANCELLED' : 'CLIENT_TIMEOUT';
  }
  if (err.response?.status === 503) return 'SCANNER_NOT_FOUND';
  if (err.response?.status === 504) return 'SCAN_TIMEOUT';
  if (err.response?.status === 400) return 'INVALID_SCAN_PARAMS';
  return null;
}

export function getScannerErrorMessage(
  error: unknown,
  translateFn?: ((key: string, params?: Record<string, unknown>) => string) | null,
  language: 'fr' | 'ar' = 'fr'
): string {
  const code = getScannerErrorCode(error);
  const langTable = DEFAULT_FALLBACK_MESSAGES[language === 'ar' ? 'ar' : 'fr'];

  if (code) {
    if (typeof translateFn === 'function') {
      const i18nKey = `scanner.errors.${code}`;
      const translated = translateFn(i18nKey);
      if (translated && translated !== i18nKey) {
        return translated;
      }
    }
    return langTable[code] || langTable.UNKNOWN;
  }

  const errObj = error as {
    response?: { data?: { message?: string } };
    message?: string;
  };
  const backendMessage = errObj?.response?.data?.message;
  if (
    typeof backendMessage === 'string' &&
    backendMessage.trim() !== '' &&
    !/^Request failed with status code \d+$/i.test(backendMessage.trim())
  ) {
    return backendMessage;
  }

  if (
    typeof errObj?.message === 'string' &&
    errObj.message.trim() !== '' &&
    !/^Request failed with status code \d+$/i.test(errObj.message.trim())
  ) {
    return errObj.message;
  }

  if (typeof translateFn === 'function') {
    const fallback = translateFn('scanner.errors.UNKNOWN');
    if (fallback && fallback !== 'scanner.errors.UNKNOWN') {
      return fallback;
    }
  }

  return langTable.UNKNOWN;
}

export function getScanStageProgress(stage: ScanStage, page = 0): number {
  switch (stage) {
    case 'detecting':
      return 10;
    case 'preparing':
      return 25;
    case 'scanning':
      return Math.min(35 + Math.max(page, 0) * 12, 85);
    case 'processing':
      return 92;
    case 'done':
      return 100;
    case 'error':
    default:
      return 0;
  }
}

export function getScanStageLabel(
  stage: ScanStage,
  page: number,
  translateFn?: ((key: string, params?: Record<string, unknown>) => string) | null,
  language: 'fr' | 'ar' = 'fr'
): string {
  const fallbackLabels: Record<'fr' | 'ar', Record<string, string>> = {
    fr: {
      detecting: 'Détection du scanner...',
      preparing: 'Préparation de la numérisation...',
      scanning: page > 0 ? `Numérisation (page ${page})...` : 'Numérisation en cours...',
      processing: 'Traitement du document...',
      done: 'Numérisation terminée',
      error: 'Échec de la numérisation',
    },
    ar: {
      detecting: 'جاري الكشف عن الماسح الضوئي...',
      preparing: 'جاري التحضير للمسح الضوئي...',
      scanning: page > 0 ? `جاري المسح الضوئي (الصفحة ${page})...` : 'جاري المسح الضوئي...',
      processing: 'جاري معالجة المستند...',
      done: 'اكتمل المسح الضوئي',
      error: 'فشل المسح الضوئي',
    },
  };

  if (typeof translateFn === 'function') {
    if (stage === 'scanning' && page > 0) {
      const k = 'scanner.stage.scanningPage';
      const val = translateFn(k, { page });
      if (val && val !== k) return val;
    }
    const key = `scanner.stage.${stage}`;
    const val = translateFn(key);
    if (val && val !== key) return val;
  }

  return fallbackLabels[language === 'ar' ? 'ar' : 'fr'][stage] || '';
}

function normalizeFormat(raw?: string): 'pdf' | 'jpg' | 'png' {
  const val = String(raw || 'pdf').trim().toLowerCase();
  if (val === 'jpeg' || val === 'jpg') return 'jpg';
  if (val === 'png') return 'png';
  return 'pdf';
}

// Get scanner status - Admin and AdminTuningDesk only
export const getScannerStatus = async (): Promise<ScannerStatusResponse> => {
  const response = await api.get('/scan/status');
  const payload = response.data || {};
  const inner = payload.data || payload;
  return {
    ...payload,
    data: inner,
    deviceId: inner?.deviceId,
  };
};

export interface ListScannersOptions {
  refresh?: boolean;
}

export interface MergedScannersResult {
  devices: ScannerDevice[];
  networkDevices: ScannerDevice[];
  localDevices: ScannerDevice[];
  localAgentAvailable: boolean;
  localAgentUrl: string;
  networkAvailable: boolean;
  networkError?: unknown;
  localAgentDiagnosticCode?: LocalAgentDiagnosticCode;
}

// List available network scanners - Admin and AdminTuningDesk only
export const listScanners = async (
  options?: ListScannersOptions | boolean
): Promise<ScannerDevice[]> => {
  const refresh = typeof options === 'boolean' ? options : Boolean(options?.refresh);
  const response = await api.get('/scan/devices', {
    params: refresh ? { refresh: true } : undefined,
  });
  const raw = response.data?.data || response.data || [];
  if (!Array.isArray(raw)) return [];
  return raw.map((dev: ScannerDevice) => ({
    ...dev,
    source: dev.source || 'network',
  }));
};

/**
 * Concurrently discover BOTH server network scanners (/api/scan/devices)
 * and local Windows USB scanners (http://127.0.0.1:17284/devices, 1.5s timeout).
 */
export const listAllScanners = async (
  options?: ListScannersOptions | boolean
): Promise<MergedScannersResult> => {
  const [networkSettled, localSettled] = await Promise.allSettled([
    listScanners(options),
    checkLocalScannerAgent(),
  ]);

  const networkAvailable = networkSettled.status === 'fulfilled';
  const networkDevices: ScannerDevice[] =
    networkSettled.status === 'fulfilled' && Array.isArray(networkSettled.value)
      ? networkSettled.value.map((d) => ({ ...d, source: 'network' as const }))
      : [];

  const localStatus: LocalScannerAgentStatus =
    localSettled.status === 'fulfilled'
      ? localSettled.value
      : { available: false, url: LOCAL_SCANNER_AGENT_URL, devices: [] };

  const localDevices: ScannerDevice[] = localStatus.devices.map((d) => ({
    id: d.id,
    name: d.name,
    manufacturer: d.manufacturer,
    type: d.type,
    source: 'usb-local' as const,
    isDefault: d.isDefault,
    isAvailable: true,
  }));

  const merged: ScannerDevice[] = [];
  const seen = new Set<string>();
  for (const dev of [...localDevices, ...networkDevices]) {
    const key = `${dev.source || 'network'}::${dev.id}`;
    if (!seen.has(key)) {
      seen.add(key);
      merged.push(dev);
    }
  }

  return {
    devices: merged,
    networkDevices,
    localDevices,
    localAgentAvailable: localStatus.available,
    localAgentUrl: localStatus.url,
    networkAvailable,
    networkError: networkSettled.status === 'rejected' ? networkSettled.reason : undefined,
    localAgentDiagnosticCode: localStatus.diagnosticCode,
  };
};

/**
 * Download the zero-dependency Windows USB scanner bridge ZIP archive from the backend.
 */
export const downloadWindowsScannerAgent = async (): Promise<void> => {
  const response = await api.get('/scanner/windows-agent.zip', {
    responseType: 'blob',
    timeout: 60000,
  });
  const blob =
    response.data instanceof Blob
      ? response.data
      : new Blob([response.data], { type: 'application/zip' });
  const blobUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = blobUrl;
  link.download = 'dms-windows-scanner-agent.zip';
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(blobUrl), 5000);
};

// Select a scanner - Admin and AdminTuningDesk only
export const selectScanner = async (
  deviceId: string
): Promise<{ success: boolean; data?: unknown; device?: ScannerDevice }> => {
  const response = await api.post('/scan/select-device', { deviceId });
  return response.data;
};

/**
 * Test connectivity to either the configured app scanner API or a custom local scanner bridge URL.
 */
export const testScannerBridgeConnection = async (
  customBridgeUrl?: string
): Promise<ScannerBridgeTestResult> => {
  const startedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const elapsed = () =>
    Math.max(
      1,
      Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - startedAt)
    );

  const rawUrl = (customBridgeUrl || '').trim().replace(/\/+$/, '');
  const apiBase = String(import.meta.env.VITE_API_URL || '/api').trim().replace(/\/+$/, '');
  const defaultApiScanUrl = `${apiBase}/scan`;
  const isInternalBackendEndpoint =
    !rawUrl || rawUrl === '/api/scan' || rawUrl === defaultApiScanUrl;

  if (isInternalBackendEndpoint) {
    try {
      const status = await getScannerStatus();
      const inner = status?.data || {};
      const enabled = Boolean(inner?.enabled);
      const deviceId =
        typeof (inner?.deviceId ?? status?.deviceId) === 'string'
          ? String(inner?.deviceId ?? status?.deviceId)
          : undefined;
      const hasSelectedDevice = Boolean(deviceId && deviceId !== 'Not selected');
      const platform = typeof inner?.platform === 'string' ? inner.platform : undefined;

      let devicesCount = 0;
      if (enabled) {
        try {
          const devices = await listScanners({ refresh: false });
          devicesCount = Array.isArray(devices) ? devices.length : 0;
        } catch {
          devicesCount = 0;
        }
      }

      const latencyMs = elapsed();
      if (enabled && (hasSelectedDevice || devicesCount > 0)) {
        return {
          state: 'connected',
          reachable: true,
          hardwareReady: true,
          latencyMs,
          deviceId: hasSelectedDevice ? deviceId : undefined,
          devicesCount,
          platform,
          endpointTested: defaultApiScanUrl,
          messageFr: hasSelectedDevice
            ? `Service actif et scanner prêt (${deviceId}).`
            : `Service actif — ${devicesCount} scanner(s) détecté(s).`,
          messageAr: hasSelectedDevice
            ? `الخدمة متصلة والماسح الضوئي جاهز (${deviceId}).`
            : `الخدمة متصلة — تم العثور على ${devicesCount} ماسح ضوئي.`,
        };
      }

      return {
        state: 'service_only',
        reachable: true,
        hardwareReady: false,
        latencyMs,
        deviceId: hasSelectedDevice ? deviceId : undefined,
        devicesCount,
        platform,
        endpointTested: defaultApiScanUrl,
        messageFr: enabled
          ? 'Service de numérisation joignable, mais aucun scanner physique sélectionné ou connecté.'
          : 'Service serveur joignable, mais le module scanner matériel est actuellement désactivé.',
        messageAr: enabled
          ? 'خدمة المسح متاحة، لكن لم يتم تحديد أو توصيل أي ماسح ضوئي فعلي.'
          : 'خدمة الخادم متاحة، لكن وحدة الماسح الضوئي الفعلي معطلة حالياً على الخادم.',
      };
    } catch (error: unknown) {
      return {
        state: 'offline',
        reachable: false,
        hardwareReady: false,
        latencyMs: elapsed(),
        endpointTested: defaultApiScanUrl,
        messageFr: getScannerErrorMessage(error, null, 'fr'),
        messageAr: getScannerErrorMessage(error, null, 'ar'),
      };
    }
  }

  // Validate custom URL scheme safely before probing
  if (!/^https?:\/\/.+/i.test(rawUrl) && !rawUrl.startsWith('/')) {
    return {
      state: 'offline',
      reachable: false,
      hardwareReady: false,
      latencyMs: elapsed(),
      endpointTested: rawUrl,
      messageFr: 'Adresse du service scanner invalide (doit commencer par http://, https:// ou /).',
      messageAr: 'عنوان خدمة الماسح الضوئي غير صالح (يجب أن يبدأ بـ http:// أو https:// أو /).',
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4500);
  const statusUrl = rawUrl.endsWith('/status') ? rawUrl : `${rawUrl}/status`;

  try {
    let response = await fetch(statusUrl, {
      method: 'GET',
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });

    if (response.status === 404 && statusUrl !== rawUrl) {
      response = await fetch(rawUrl, {
        method: 'GET',
        signal: controller.signal,
        headers: { Accept: 'application/json' },
      });
    }

    const latencyMs = elapsed();
    if (!response.ok) {
      return {
        state: 'offline',
        reachable: false,
        hardwareReady: false,
        latencyMs,
        endpointTested: statusUrl,
        messageFr: `Le service local a répondu avec le code HTTP ${response.status}.`,
        messageAr: `استجابت الخدمة المحلية برمز الخطأ HTTP ${response.status}.`,
      };
    }

    let parsed: Record<string, unknown> | null = null;
    try {
      parsed = (await response.json()) as Record<string, unknown>;
    } catch {
      parsed = null;
    }

    const innerData =
      parsed?.data && typeof parsed.data === 'object'
        ? (parsed.data as Record<string, unknown>)
        : parsed;
    const deviceId =
      typeof innerData?.deviceId === 'string' && innerData.deviceId !== 'Not selected'
        ? innerData.deviceId
        : undefined;
    const enabled = innerData?.enabled === undefined ? true : Boolean(innerData.enabled);

    return {
      state: enabled ? 'connected' : 'service_only',
      reachable: true,
      hardwareReady: enabled,
      latencyMs,
      deviceId,
      endpointTested: statusUrl,
      messageFr: enabled
        ? deviceId
          ? `Connexion réussie au service local (${deviceId}).`
          : 'Connexion réussie au service local de numérisation.'
        : 'Service local joignable mais scanner désactivé.',
      messageAr: enabled
        ? deviceId
          ? `تم الاتصال بنجاح بالخدمة المحلية (${deviceId}).`
          : 'تم الاتصال بنجاح بخدمة الماسح الضوئي المحلية.'
        : 'الخدمة المحلية متصلة لكن الماسح معطل.',
    };
  } catch (err: unknown) {
    const isAbort = (err as { name?: string })?.name === 'AbortError';
    return {
      state: 'offline',
      reachable: false,
      hardwareReady: false,
      latencyMs: elapsed(),
      endpointTested: statusUrl,
      messageFr: isAbort
        ? 'Délai dépassé : impossible de joindre le service local du scanner.'
        : 'Service local hors ligne ou inaccessible depuis le navigateur (vérifiez que le pont local est démarré).',
      messageAr: isAbort
        ? 'انتهت مهلة الاتصال: تعذر الوصول إلى خدمة الماسح الضوئي المحلية.'
        : 'خدمة الماسح المحلي غير متصلة أو يتعذر الوصول إليها (تأكد من تشغيل الخدمة المحلية).',
    };
  } finally {
    clearTimeout(timer);
  }
};

// Start a scan - Admin and AdminTuningDesk only
export const startScan = async (config?: ScannerConfig): Promise<ScanResult> => {
  const response = await api.post('/scan/start', {
    ...config,
    format: normalizeFormat(config?.format as string),
  });
  return response.data?.data || response.data;
};

// Poll real backend scan status by scanId
export const getScanJobStatus = async (scanId: string): Promise<ScanJobStatus> => {
  const response = await api.get(`/scan/status/${encodeURIComponent(scanId)}`);
  return response.data?.data || response.data;
};

// Cancel an active scan job on the server
export const cancelScanJob = async (scanId: string): Promise<{ scanId: string; cancelled: boolean }> => {
  const response = await api.post(`/scan/cancel/${encodeURIComponent(scanId)}`);
  return response.data?.data || response.data;
};

// Fetch scanned file as binary Blob via protected API instance (Authorization Bearer)
export const getScanFileBlob = async (scanId: string, signal?: AbortSignal): Promise<Blob> => {
  const response = await api.get(`/scan/file/${encodeURIComponent(scanId)}`, {
    responseType: 'blob',
    signal,
    timeout: 60000,
  });
  return response.data;
};

// Fetch live per-page thumbnail as binary Blob via protected API instance
export const getScanPageThumbnailBlob = async (
  scanId: string,
  page: number,
  signal?: AbortSignal
): Promise<Blob> => {
  const response = await api.get(`/scan/thumbnail/${encodeURIComponent(scanId)}/${page}`, {
    responseType: 'blob',
    signal,
    timeout: 15000,
  });
  return response.data;
};

// Scan a document for association with a record - Admin and AdminTuningDesk only
export const scanDocument = async (options: {
  documentType: 'incoming' | 'outgoing';
  year?: number;
  config?: ScannerConfig;
  scanId?: string;
  signal?: AbortSignal;
}): Promise<DocumentScanResult> => {
  const requestData: Record<string, unknown> = {
    documentType: options.documentType,
    year: options.year || new Date().getFullYear(),
    format: normalizeFormat((options.config?.format as string) || 'pdf'),
    resolution: Number(options.config?.resolution || 300),
  };
  if (options.scanId) {
    requestData.scanId = options.scanId;
  }
  if (options.config?.colorMode) {
    requestData.colorMode = options.config.colorMode;
  }
  if (options.config?.documentSource) {
    requestData.documentSource = options.config.documentSource;
  }
  if (typeof options.config?.duplex === 'boolean') {
    requestData.duplex = options.config.duplex;
  }
  if (options.config?.paperSize) {
    requestData.paperSize = options.config.paperSize;
  }
  if (options.config?.languages) {
    requestData.languages = options.config.languages;
  }

  const response = await api.post('/scan/document', requestData, {
    signal: options.signal,
    timeout: 240000,
  });

  return response.data?.data || response.data;
};

// Scan a temporary document without associating it with a record - Admin and AdminTuningDesk only
export const scanTemporaryDocument = async (
  config?: ScannerConfig & {
    documentType?: string;
    temporary?: boolean;
    scanId?: string;
    languages?: string;
    signal?: AbortSignal;
  }
): Promise<DocumentScanResult> => {
  const requestData: Record<string, unknown> = {
    documentType: config?.documentType || 'temp',
    format: normalizeFormat((config?.format as string) || 'pdf'),
    resolution: Number(config?.resolution || 300),
  };
  if (config?.scanId) {
    requestData.scanId = config.scanId;
  }
  if (config?.colorMode) {
    requestData.colorMode = config.colorMode;
  }
  if (config?.documentSource) {
    requestData.documentSource = config.documentSource;
  }
  if (typeof config?.duplex === 'boolean') {
    requestData.duplex = config.duplex;
  }
  if (config?.paperSize) {
    requestData.paperSize = config.paperSize;
  }
  if (config?.languages) {
    requestData.languages = config.languages;
  }

  const response = await api.post('/scan/temp', requestData, {
    signal: config?.signal,
    timeout: 240000,
  });

  return response.data?.data || response.data;
};

// Get recent scans - Admin and AdminTuningDesk only
export const getRecentScans = async (limit?: number): Promise<ScanResult[]> => {
  const response = await api.get(`/scan/recent${limit ? `?limit=${limit}` : ''}`);
  return response.data?.data || response.data || [];
};

// Get a specific document scan - Admin and AdminTuningDesk only
export const getDocumentScan = async (id: string, type: string): Promise<ScanResult> => {
  const response = await api.get(`/scan/document/${encodeURIComponent(id)}/${encodeURIComponent(type)}`);
  return response.data?.data || response.data;
};

// Download scan file as Blob
export const downloadScan = async (scanId: string): Promise<Blob> => {
  return getScanFileBlob(scanId);
};

// Delete temporary scan file on server
export const deleteScan = async (scanId: string): Promise<void> => {
  await api.delete(`/scan/file/${encodeURIComponent(scanId)}`);
};

// Get scan metadata
export const getScanMetadata = async (scanId: string): Promise<ScanResult> => {
  const response = await api.get(`/scan/metadata/${encodeURIComponent(scanId)}`);
  return response.data?.data || response.data;
};

function resolveMimeAndExtension(
  rawFormat?: string,
  rawMimeType?: string,
  rawFileName?: string
): { ext: 'pdf' | 'jpg' | 'png'; mimeType: string } {
  const formatHint = normalizeFormat(rawFormat);
  const mimeLower = String(rawMimeType || '').toLowerCase();
  const nameLower = String(rawFileName || '').toLowerCase();

  if (mimeLower.includes('png') || nameLower.endsWith('.png') || (!rawMimeType && formatHint === 'png')) {
    return { ext: 'png', mimeType: 'image/png' };
  }
  if (
    mimeLower.includes('jpeg') ||
    mimeLower.includes('jpg') ||
    nameLower.endsWith('.jpg') ||
    nameLower.endsWith('.jpeg') ||
    (!rawMimeType && formatHint === 'jpg')
  ) {
    return { ext: 'jpg', mimeType: 'image/jpeg' };
  }
  return { ext: 'pdf', mimeType: 'application/pdf' };
}

function decodeBase64ToBlob(base64Input: string, mimeType: string): Blob {
  const stripped = base64Input.replace(/^data:[^;]+;base64,/i, '').replace(/\s+/g, '');
  const binary = atob(stripped);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType });
}

function normalizeLocalScannerDevice(raw: unknown, index: number): LocalScannerDevice | null {
  if (!raw) return null;
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    return trimmed ? { id: trimmed, name: trimmed, source: 'usb-local', isDefault: index === 0 } : null;
  }
  if (typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const idCandidate = obj.id ?? obj.deviceId ?? obj.DeviceID ?? obj.path ?? obj.name ?? obj.label;
  const id = typeof idCandidate === 'string' && idCandidate.trim() ? idCandidate.trim() : `local-device-${index}`;
  const nameCandidate = obj.name ?? obj.label ?? obj.deviceName ?? obj.Name ?? id;
  const name = typeof nameCandidate === 'string' && nameCandidate.trim() ? nameCandidate.trim() : id;
  return {
    id,
    name,
    manufacturer: typeof obj.manufacturer === 'string' ? obj.manufacturer : undefined,
    type: typeof obj.type === 'string' ? obj.type : undefined,
    source: 'usb-local',
    isDefault: Boolean(obj.isDefault ?? obj.default ?? index === 0),
  };
}

const LOCAL_AGENT_HOST_ALTERNATES: Record<string, string> = {
  '127.0.0.1': 'localhost',
  localhost: '127.0.0.1',
};

/**
 * Ordered list of local-agent base URLs to probe: the configured URL first,
 * then the 127.0.0.1 <-> localhost twin (some browsers/PNA policies treat
 * them differently when the page is served over HTTPS).
 */
function getLocalAgentProbeUrls(baseUrl: string): string[] {
  const normalized = String(baseUrl || LOCAL_SCANNER_AGENT_URL).trim().replace(/\/+$/, '');
  if (!/^https?:\/\/.+/i.test(normalized)) return [normalized];
  try {
    const u = new URL(normalized);
    const altHost = LOCAL_AGENT_HOST_ALTERNATES[u.hostname.toLowerCase()];
    if (altHost) {
      const alt = `${u.protocol}//${altHost}${u.port ? `:${u.port}` : ''}`;
      return normalized === alt ? [normalized] : [normalized, alt];
    }
  } catch {
    // fall through
  }
  return [normalized];
}

function isLocalAgentNetworkError(err: unknown): boolean {
  const e = err as { name?: string; message?: string };
  return (
    e?.name === 'TypeError' ||
    /failed to fetch|networkerror|network request failed|load failed/i.test(String(e?.message || ''))
  );
}

/**
 * Probe local Windows USB scanner agent (default http://127.0.0.1:17284/devices,
 * with automatic http://localhost:17284 fallback).
 * Uses a fast 1.5s AbortController timeout per candidate so PCs without the
 * agent never stall. Never throws; always returns a structured availability status.
 */
export const checkLocalScannerAgent = async (
  baseUrl = LOCAL_SCANNER_AGENT_URL
): Promise<LocalScannerAgentStatus> => {
  const probeUrls = getLocalAgentProbeUrls(baseUrl);
  const normalizedUrl = probeUrls[0];
  if (!/^https?:\/\/.+/i.test(normalizedUrl)) {
    return {
      available: false,
      url: normalizedUrl,
      devices: [],
      error: 'INVALID_LOCAL_AGENT_URL',
    };
  }

  const isHttpsPage =
    typeof window !== 'undefined' && window.location?.protocol === 'https:';

  let lastError = 'UNREACHABLE';
  let lastNetworkFailure = false;

  for (const candidateUrl of probeUrls) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 1500);
    try {
      const response = await fetch(`${candidateUrl}/devices`, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        cache: 'no-store',
        signal: controller.signal,
      });

      if (!response.ok) {
        lastError = `HTTP_${response.status}`;
        lastNetworkFailure = false;
        continue;
      }

      let payload: unknown = null;
      try {
        payload = await response.json();
      } catch {
        payload = [];
      }

      const rawList: unknown[] = Array.isArray(payload)
        ? payload
        : payload && typeof payload === 'object'
          ? Array.isArray((payload as { devices?: unknown[] }).devices)
            ? (payload as { devices: unknown[] }).devices
            : Array.isArray((payload as { data?: { devices?: unknown[] } | unknown[] }).data)
              ? ((payload as { data: unknown[] }).data)
              : Array.isArray((payload as { data?: { devices?: unknown[] } }).data?.devices)
                ? ((payload as { data: { devices: unknown[] } }).data.devices)
                : []
          : [];

      const devices = rawList
        .map((item, idx) => normalizeLocalScannerDevice(item, idx))
        .filter((item): item is LocalScannerDevice => Boolean(item));

      const selectedDevice = devices.find((d) => d.isDefault) || devices[0];

      return {
        available: true,
        url: candidateUrl,
        devices,
        selectedDevice,
      };
    } catch (err: unknown) {
      const errObj = err as { name?: string; message?: string };
      lastError = errObj?.name === 'AbortError' ? 'TIMEOUT' : errObj?.message || 'UNREACHABLE';
      lastNetworkFailure = errObj?.name !== 'AbortError' && isLocalAgentNetworkError(err);
      // A hard network failure (TypeError: Failed to fetch) on HTTPS pages usually
      // means the browser blocked the private-network/mixed-content request — the
      // localhost twin will almost certainly fail the same way, so stop early.
      if (lastNetworkFailure && isHttpsPage) break;
    } finally {
      clearTimeout(timeoutId);
    }
  }

  const blockedOrOffline: LocalAgentDiagnosticCode | undefined =
    lastNetworkFailure && isHttpsPage ? 'LOCAL_AGENT_BLOCKED_OR_OFFLINE' : undefined;

  return {
    available: false,
    url: normalizedUrl,
    devices: [],
    error: blockedOrOffline || lastError,
    diagnosticCode: blockedOrOffline,
  };
};

/**
 * Trigger a document scan via the local Windows USB scanner agent (POST /scan)
 * and convert the returned binary or base64 payload into a browser File object.
 */
export const scanFromLocalAgent = async (
  options: LocalScanOptions = {}
): Promise<LocalScanFileResult> => {
  const normalizedUrl = String(options.baseUrl || LOCAL_SCANNER_AGENT_URL)
    .trim()
    .replace(/\/+$/, '');
  if (!/^https?:\/\/.+/i.test(normalizedUrl)) {
    throw new Error('URL du service scanner local invalide');
  }

  const requestedFormat = normalizeFormat(options.format);
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 120000);

  const onExternalAbort = () => controller.abort();
  if (options.signal) {
    if (options.signal.aborted) {
      controller.abort();
    } else {
      options.signal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  try {
    const dpiValue = Number(options.resolution || 300);
    const sourceValue = options.documentSource || 'Flatbed';

    // Probe 127.0.0.1 first, then the localhost twin — some HTTPS deployments
    // block one loopback spelling but not the other (PNA/mixed-content rules).
    const scanBaseCandidates = getLocalAgentProbeUrls(normalizedUrl);
    let scanBaseUrl = scanBaseCandidates[0];
    let response: Response | null = null;
    let lastFetchError: unknown = null;

    for (let i = 0; i < scanBaseCandidates.length; i++) {
      const candidate = scanBaseCandidates[i];
      try {
        response = await fetch(`${candidate}/scan`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/pdf, image/*, application/json',
          },
          body: JSON.stringify({
            deviceId: options.deviceId,
            format: requestedFormat,
            dpi: dpiValue,
            resolution: dpiValue,
            colorMode: options.colorMode || 'Color',
            source: sourceValue,
            documentSource: sourceValue,
            duplex: Boolean(options.duplex),
            paperSize: options.paperSize || 'A4',
          }),
          signal: controller.signal,
        });
        scanBaseUrl = candidate;
        break;
      } catch (fetchErr) {
        lastFetchError = fetchErr;
        const isLast = i === scanBaseCandidates.length - 1;
        if (isLast || !isLocalAgentNetworkError(fetchErr)) {
          throw fetchErr;
        }
      }
    }

    if (!response) {
      throw lastFetchError instanceof Error ? lastFetchError : new Error('LOCAL_AGENT_UNREACHABLE');
    }

    if (!response.ok) {
      let errMsg = `HTTP ${response.status}`;
      let parsedData: { code?: string; message?: string; error?: string } | undefined;
      try {
        const text = await response.text();
        if (text) {
          try {
            parsedData = JSON.parse(text) as { code?: string; message?: string; error?: string };
            errMsg = parsedData.message || parsedData.error || errMsg;
          } catch {
            if (text.length < 300 && !text.trim().startsWith('<')) {
              errMsg = text.trim();
            }
          }
        }
      } catch {
        // Ignore parse failure
      }
      const err = new Error(errMsg) as Error & {
        response?: { status: number; data?: { code?: string; message?: string } };
      };
      if (parsedData) {
        err.response = { status: response.status, data: parsedData };
      }
      throw err;
    }

    const contentType = (response.headers.get('content-type') || '').toLowerCase();
    let blob: Blob;
    let fileNameFromAgent = '';
    let pageCount = 1;
    let ocrText: string | undefined;

    if (contentType.includes('application/json')) {
      const json = (await response.json()) as Record<string, unknown>;
      if (json.success === false) {
        throw new Error(
          String(json.message || json.error || 'Échec de la numérisation locale')
        );
      }
      const inner =
        json.data && typeof json.data === 'object' && !Array.isArray(json.data)
          ? (json.data as Record<string, unknown>)
          : json;

      fileNameFromAgent = String(inner.fileName || inner.filename || '');
      pageCount = Number(inner.pageCount || inner.pages || 1) || 1;
      if (typeof inner.ocrText === 'string' && inner.ocrText.trim()) {
        ocrText = inner.ocrText;
      }

      const rawMime = typeof inner.mimeType === 'string' ? inner.mimeType : typeof inner.contentType === 'string' ? inner.contentType : '';
      const resolvedMeta = resolveMimeAndExtension(
        typeof inner.format === 'string' ? inner.format : requestedFormat,
        rawMime,
        fileNameFromAgent
      );

      const base64Candidate =
        inner.fileBase64 || inner.base64 || inner.content || inner.file || (typeof inner.data === 'string' ? inner.data : '');

      if (typeof base64Candidate === 'string' && base64Candidate.trim()) {
        blob = decodeBase64ToBlob(base64Candidate, resolvedMeta.mimeType);
      } else if (typeof inner.fileUrl === 'string' || typeof inner.downloadUrl === 'string') {
        const relOrAbs = String(inner.fileUrl || inner.downloadUrl);
        const downloadTarget = new URL(relOrAbs, `${scanBaseUrl}/`).toString();
        const fileRes = await fetch(downloadTarget, { signal: controller.signal });
        if (!fileRes.ok) {
          throw new Error(`HTTP ${fileRes.status}`);
        }
        blob = await fileRes.blob();
      } else {
        throw new Error('Réponse du scanner local sans fichier exploitable');
      }
    } else {
      const cd = response.headers.get('content-disposition') || '';
      const fnMatch = /filename\*?=(?:UTF-8'')?"?([^";\n]+)"?/i.exec(cd);
      if (fnMatch?.[1]) {
        try {
          fileNameFromAgent = decodeURIComponent(fnMatch[1].trim());
        } catch {
          fileNameFromAgent = fnMatch[1].trim();
        }
      }
      blob = await response.blob();
    }

    if (!(blob instanceof Blob) || blob.size === 0) {
      throw new Error('Le fichier renvoyé par le scanner local est vide');
    }
    if (blob.type && blob.type.toLowerCase().includes('text/html')) {
      throw new Error('Réponse HTML inattendue du service de numérisation local');
    }

    const { ext, mimeType } = resolveMimeAndExtension(
      requestedFormat,
      blob.type || contentType,
      fileNameFromAgent
    );
    const normalizedBlob = blob.type === mimeType ? blob : new Blob([blob], { type: mimeType });
    const safeName =
      fileNameFromAgent && /\.[a-z0-9]{2,5}$/i.test(fileNameFromAgent)
        ? fileNameFromAgent
        : `scan_${new Date().toISOString().replace(/[:.]/g, '-')}.${ext}`;

    const file = new File([normalizedBlob], safeName, {
      type: mimeType,
      lastModified: Date.now(),
    });

    return {
      file,
      fileName: safeName,
      format: ext,
      pageCount,
      ocrText,
    };
  } finally {
    clearTimeout(timeoutId);
    if (options.signal) {
      options.signal.removeEventListener('abort', onExternalAbort);
    }
  }
};

