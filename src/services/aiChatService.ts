import api from '@/services/apiService';
import { getAuthToken } from '@/services/auth/authStorage';

// ═══════════════════════════════════════════════════════════════
// Configuration Mock — STRICTEMENT réservé au développement local
// En production, le mock est totalement DÉSACTIVÉ.
// Il ne s'active QUE si :
// - On est en développement (import.meta.env.DEV)
// - ET VITE_ENABLE_MOCK === 'true'
// ═══════════════════════════════════════════════════════════════
const isMockEnabled = (): boolean => {
  return import.meta.env.DEV && import.meta.env.VITE_ENABLE_MOCK === 'true';
};

export interface ChatSource {
  documentId: string;
  documentType: 'incoming' | 'outgoing';
  subject: string;
  source: string;
  serialNumber: string;
  year: number | null;
  date: string | null;
  score: number;
}

export interface ChatHistoryTurn {
  role: 'user' | 'assistant';
  content: string;
}

export interface ChatResponse {
  query: string;
  summary: string;
  totalFound: number;
  sources: ChatSource[];
  language?: 'ar' | 'fr';
  filters?: {
    yearFilter?: number | null;
    typeFilter?: string | null;
    documentId?: string | null;
  };
}

export interface AskAIAssistantOptions {
  yearFilter?: number;
  typeFilter?: 'incoming' | 'outgoing';
  documentId?: string;
  documentType?: 'incoming' | 'outgoing';
  language?: 'ar' | 'fr';
  history?: ChatHistoryTurn[];
  stream?: boolean;
  onToken?: (token: string) => void;
  signal?: AbortSignal;
}

async function readSseChatStream(
  response: Response,
  query: string,
  options?: AskAIAssistantOptions
): Promise<ChatResponse> {
  if (!response.body) {
    throw new Error('Empty streaming response body');
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  const currentEvent = 'message';
  let summaryAccumulator = '';
  let sourcesPayload: Partial<ChatResponse> | null = null;

  const processBlock = (rawBlock: string) => {
    const lines = rawBlock.split(/\r?\n/);
    let eventName = currentEvent;
    const dataLines: string[] = [];

    for (const line of lines) {
      if (line.startsWith('event:')) {
        eventName = line.slice(6).trim();
      } else if (line.startsWith('data:')) {
        dataLines.push(line.slice(5).trim());
      }
    }

    if (dataLines.length === 0) return;
    const dataStr = dataLines.join('\n');
    let parsed: Record<string, unknown> = {};
    try {
      parsed = JSON.parse(dataStr);
    } catch {
      return;
    }

    if (eventName === 'token' && typeof parsed.token === 'string') {
      summaryAccumulator += parsed.token;
      options?.onToken?.(parsed.token);
    } else if (eventName === 'sources') {
      sourcesPayload = parsed as Partial<ChatResponse>;
    } else if (eventName === 'error' && typeof parsed.message === 'string') {
      throw new Error(parsed.message);
    }
  };

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    let sepIdx = buffer.indexOf('\n\n');
    while (sepIdx !== -1) {
      const block = buffer.slice(0, sepIdx);
      buffer = buffer.slice(sepIdx + 2);
      if (block.trim()) {
        processBlock(block);
      }
      sepIdx = buffer.indexOf('\n\n');
    }
  }

  if (buffer.trim()) {
    processBlock(buffer);
  }

  return {
    query: sourcesPayload?.query || query,
    summary: summaryAccumulator.trim(),
    totalFound: sourcesPayload?.totalFound ?? (sourcesPayload?.sources?.length || 0),
    sources: Array.isArray(sourcesPayload?.sources) ? sourcesPayload.sources : [],
    language: sourcesPayload?.language,
    filters: sourcesPayload?.filters,
  };
}

/**
 * Envoie une question en langage naturel à l'IA
 * Prend en charge le contexte documentaire, l'historique multi-tours et le streaming SSE avec repli JSON.
 */
export const askAIAssistant = async (
  query: string,
  options?: AskAIAssistantOptions
): Promise<ChatResponse> => {
  if (isMockEnabled()) {
    console.warn('[AI Chat] ⚠️ Mode mock actif (développement avec VITE_ENABLE_MOCK="true")');
    await new Promise((resolve) => setTimeout(resolve, 400));
    const mockSummary = `[Mode Mock Démo] Résumé simulé pour : "${query}".`;
    options?.onToken?.(mockSummary);
    return {
      query,
      summary: mockSummary,
      totalFound: 1,
      sources: [
        {
          documentId: options?.documentId || 'mock-demo-doc',
          documentType: options?.documentType || options?.typeFilter || 'incoming',
          subject: `وثيقة تجريبية: ${query}`,
          source: 'Direction Générale',
          serialNumber: '001/2025',
          year: options?.yearFilter || 2025,
          date: new Date().toISOString(),
          score: 0.95,
        },
      ],
      filters: {
        yearFilter: options?.yearFilter || null,
        typeFilter: options?.typeFilter || null,
        documentId: options?.documentId || null,
      },
    };
  }

  const payload = {
    query,
    yearFilter: options?.yearFilter,
    typeFilter: options?.typeFilter,
    documentId: options?.documentId,
    documentType: options?.documentType,
    language: options?.language,
    history: options?.history,
  };

  const wantsStream = Boolean(options?.stream || options?.onToken);

  if (wantsStream && typeof fetch === 'function') {
    const baseUrl = import.meta.env.VITE_API_URL || '/api';
    const token = getAuthToken();
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'text/event-stream, application/json',
    };
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    const fetchRes = await fetch(`${baseUrl}/ai/chat`, {
      method: 'POST',
      headers,
      credentials: 'include',
      signal: options?.signal,
      body: JSON.stringify({ ...payload, stream: true }),
    });

    const contentType = fetchRes.headers.get('content-type') || '';

    if (!fetchRes.ok) {
      let errMsg = `HTTP ${fetchRes.status}`;
      try {
        const errBody = await fetchRes.json();
        if (errBody?.message) errMsg = errBody.message;
      } catch {
        // Keep status message
      }
      throw new Error(errMsg);
    }

    if (contentType.includes('text/event-stream')) {
      return readSseChatStream(fetchRes, query, options);
    }

    const jsonData = await fetchRes.json();
    return jsonData.data as ChatResponse;
  }

  const response = await api.post('/ai/chat', payload, {
    timeout: 120000,
    signal: options?.signal,
  });
  return response.data.data;
};
