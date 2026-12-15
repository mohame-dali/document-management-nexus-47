import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useDirection } from '@/i18n/useDirection';
import { useAuth } from '@/contexts/AuthContext';
import {
  Sparkles,
  X,
  RotateCcw,
  Send,
  FileText,
  ExternalLink,
  Maximize2,
  Minimize2,
  Copy,
  Check,
  ShieldCheck,
  Calendar,
  Building2,
} from 'lucide-react';
import { toast } from 'sonner';
import { askAIAssistant, ChatSource } from '@/services/aiChatService';
import { formatShortDate, formatTime } from '@/utils/formatDate';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  sources?: ChatSource[];
  timestamp: number;
  isError?: boolean;
}

const LEGACY_STORAGE_KEY = 'ai_chat_history_v1';
const STORAGE_KEY_PREFIX = 'ai_chat_history_v1';
const ALLOWED_AI_CHAT_ROLES = [
  'Admin',
  'Director',
  'Directeur',
  'AdminTuningDesk',
  'AdminDepartment',
];

const ICON_SIZE = 56;
const DEFAULT_WIDTH_MOBILE = 380;
const DEFAULT_WIDTH_SM = 420;
const EXPANDED_WIDTH = 680;
const COLLAPSED_HEIGHT = 600;
const EXPANDED_HEIGHT = 760;
const MARGIN = 16;
const GAP = 8;
const BASE_LEFT = 20;
const BASE_BOTTOM = 20;
const STICKY_BOTTOM = 80;

function extractDocumentContextFromPath(pathname: string): {
  documentId?: string;
  documentType?: 'incoming' | 'outgoing';
} {
  if (/\/(create|edit)\/?$/.test(pathname)) return {};
  const match = pathname.match(
    /^\/dashboard\/(?:mail\/|documents\/)?(incoming|outgoing)(?:-documents)?\/([^/]+)\/?$/
  );
  if (!match) return {};
  const documentType = match[1] as 'incoming' | 'outgoing';
  const documentId = match[2];
  if (!documentId || documentId === 'create' || documentId === 'edit') return {};
  return { documentId, documentType };
}

function isDocumentDetailRoute(pathname: string): boolean {
  return Boolean(extractDocumentContextFromPath(pathname).documentId);
}

function getContextualPrompts(pathname: string, lang: string): string[] {
  const isFr = lang.startsWith('fr');

  if (isDocumentDetailRoute(pathname)) {
    return isFr
      ? [
          'Résumer ce document et extraire les points clés',
          'Quels sont les délais et engagements mentionnés dans ce dossier ?',
          'Rechercher les correspondances liées au même sujet',
        ]
      : [
          'تلخيص هذه الوثيقة واستخراج النقاط الأساسية',
          'ما هي الآجال والالتزامات المذكورة في هذا الملف؟',
          'البحث عن مراسلات سابقة مرتبطة بنفس الموضوع',
        ];
  }

  if (/\/(mail\/folders|folders)\b/.test(pathname)) {
    return isFr
      ? [
          'Rechercher les documents archivés par année ou expéditeur',
          'Quelles correspondances concernent les projets en cours ?',
          'Lister les notes et rapports classés récemment',
        ]
      : [
          'البحث عن الوثائق المؤرشفة حسب السنة أو الجهة المرسلة',
          'ما هي المراسلات المرتبطة بملفات المشاريع الجارية؟',
          'استخراج قائمة المذكرات والتقارير المصنفة حديثاً',
        ];
  }

  if (/\/(hr|profile)\b/.test(pathname)) {
    return isFr
      ? [
          'Rechercher les notes administratives sur les congés et absences',
          'Correspondances et décisions RH et demandes de stage',
          'Documents liés aux affectations et missions du personnel',
        ]
      : [
          'البحث عن المذكرات الإدارية الخاصة بالعطل والغيابات',
          'مراسلات وقرارات الموارد البشرية وطلبات التربص',
          'الوثائق المتعلقة بالتعيينات والتكليفات الإدارية',
        ];
  }

  if (/\/(mail|incoming-documents|outgoing-documents|advanced-search|scan)\b/.test(pathname)) {
    return isFr
      ? [
          'Quels courriers entrants nécessitent un suivi urgent ?',
          'Résumé des dernières correspondances de cette année',
          'Rechercher les factures, contrats et marchés enregistrés',
        ]
      : [
          'ما هي المراسلات الواردة العاجلة أو التي تتطلب متابعة؟',
          'ملخص أحدث المراسلات الصادرة والواردة هذا العام',
          'البحث عن الفواتير والعقود والصفقات المسجلة',
        ];
  }

  return isFr
    ? [
        'Résumer les principales correspondances récentes',
        'Rechercher les courriers urgents ou en attente de réponse',
        'Rechercher les factures STEG et projets 2025–2026',
      ]
    : [
        'تلخيص أهم المراسلات الواردة خلال الفترة الأخيرة',
        'البحث عن المراسلات العاجلة أو التي تنتظر رداً',
        'البحث عن مشاريع 2025–2026 وفواتير STEG',
      ];
}

export const FloatingAIChat: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { t, i18n } = useTranslation();
  const { dir } = useDirection();
  const { currentUser } = useAuth();

  const currentLang = i18n.language || 'ar';
  const isFr = currentLang.startsWith('fr');

  const isRoleAuthorized = Boolean(
    currentUser && ALLOWED_AI_CHAT_ROLES.includes(currentUser.role)
  );

  const userId =
    currentUser?._id || (currentUser as { id?: string } | null)?.id || null;
  const storageKey = userId ? `${STORAGE_KEY_PREFIX}_${userId}` : null;

  const activeDocContext = useMemo(
    () => extractDocumentContextFromPath(location.pathname),
    [location.pathname]
  );

  const suggestedQueries = useMemo(
    () => getContextualPrompts(location.pathname, currentLang),
    [location.pathname, currentLang]
  );

  const scopeLabel = useMemo(() => {
    if (!currentUser) return t('ai.assistant.scopeActive');
    if (['Admin', 'Director', 'Directeur', 'AdminTuningDesk'].includes(currentUser.role)) {
      return t('ai.assistant.scopeAll');
    }
    if (currentUser.activeDepartment?.name) {
      return `${t('ai.assistant.scopeDepartment')} ${currentUser.activeDepartment.name}`;
    }
    return t('ai.assistant.scopeActive');
  }, [currentUser, t]);

  const [isOpen, setIsOpen] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  const [copiedMessageId, setCopiedMessageId] = useState<string | null>(null);
  const [viewportSize, setViewportSize] = useState(() => ({
    width: typeof window !== 'undefined' ? window.innerWidth : 1280,
    height: typeof window !== 'undefined' ? window.innerHeight : 800,
  }));

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  const [hasStickyFooter, setHasStickyFooter] = useState(false);
  const [stickyClearance, setStickyClearance] = useState(0);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const loadedStorageKeyRef = useRef<string | null>(null);
  const activeAbortRef = useRef<AbortController | null>(null);

  // Load & isolate per-user chat history; clear when logged out
  useEffect(() => {
    try {
      localStorage.removeItem(LEGACY_STORAGE_KEY);
    } catch {
      // Ignore storage cleanup error
    }
    if (!storageKey) {
      loadedStorageKeyRef.current = null;
      setMessages([]);
      setIsOpen(false);
      return;
    }
    try {
      const saved = localStorage.getItem(storageKey);
      const parsed = saved ? JSON.parse(saved) : [];
      setMessages(Array.isArray(parsed) ? parsed : []);
    } catch {
      setMessages([]);
    }
    loadedStorageKeyRef.current = storageKey;
  }, [storageKey]);

  // Persist chat history scoped to the current user
  useEffect(() => {
    if (!storageKey || loadedStorageKeyRef.current !== storageKey) return;
    try {
      localStorage.setItem(storageKey, JSON.stringify(messages));
    } catch (e) {
      console.error('Failed to save AI chat history to localStorage:', e);
    }
  }, [messages, storageKey]);

  // Clear legacy persisted drag position so the launcher stays anchored in bottom-left
  useEffect(() => {
    try {
      localStorage.removeItem('ai_chat_position');
    } catch {
      // Ignore storage cleanup error
    }
  }, []);

  // Detect sticky/fixed bottom footer bars (e.g. Create/Edit form footers, AttendancePage validation bar)
  useEffect(() => {
    const measureBottomBars = () => {
      const selectors = '[data-sticky-validation-bar], .sticky.bottom-4, .sticky.bottom-0, .fixed.bottom-0';
      const nodes = document.querySelectorAll(selectors);
      let stickyDetected = false;
      let requiredBottom = 0;

      nodes.forEach((node) => {
        const el = node as HTMLElement;
        if (el.closest('[data-floating-ai-chat]')) return;
        const rect = el.getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0) return;
        const distanceFromBottom = window.innerHeight - rect.top;
        if (
          rect.bottom >= window.innerHeight - 48 &&
          distanceFromBottom > 0 &&
          distanceFromBottom <= 140
        ) {
          stickyDetected = true;
          requiredBottom = Math.max(requiredBottom, Math.ceil(distanceFromBottom + 12));
        }
      });

      setHasStickyFooter(stickyDetected);
      setStickyClearance(requiredBottom);
    };

    measureBottomBars();
    const timer = window.setTimeout(measureBottomBars, 200);

    const mutationObserver = new MutationObserver(measureBottomBars);
    mutationObserver.observe(document.body, { childList: true, subtree: true });

    window.addEventListener('resize', measureBottomBars);
    window.addEventListener('scroll', measureBottomBars, true);

    return () => {
      window.clearTimeout(timer);
      mutationObserver.disconnect();
      window.removeEventListener('resize', measureBottomBars);
      window.removeEventListener('scroll', measureBottomBars, true);
    };
  }, [location.pathname, isOpen]);

  const effectiveBottom = hasStickyFooter
    ? Math.max(STICKY_BOTTOM, stickyClearance)
    : BASE_BOTTOM;

  // Viewport-clamped panel anchored above the bottom-left launcher
  const getPanelPosition = () => {
    const baseWidth = isExpanded
      ? EXPANDED_WIDTH
      : viewportSize.width >= 640
      ? DEFAULT_WIDTH_SM
      : DEFAULT_WIDTH_MOBILE;
    const targetWidth = Math.min(baseWidth, viewportSize.width - 2 * MARGIN);
    const targetHeight = isExpanded ? EXPANDED_HEIGHT : COLLAPSED_HEIGHT;

    const bottom = Math.max(
      MARGIN,
      Math.min(effectiveBottom + ICON_SIZE + GAP, viewportSize.height - 320 - MARGIN)
    );
    const left = Math.max(
      MARGIN,
      Math.min(BASE_LEFT, viewportSize.width - targetWidth - MARGIN)
    );
    const availableHeight = viewportSize.height - bottom - MARGIN;
    const maxHeight = Math.max(320, Math.min(targetHeight, availableHeight));

    return {
      bottom,
      left,
      maxHeight,
      maxWidth: targetWidth,
    };
  };

  // Update viewport size on window resize
  useEffect(() => {
    const onResize = () => {
      setViewportSize({ width: window.innerWidth, height: window.innerHeight });
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Auto-scroll to bottom
  const scrollToBottom = useCallback(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, []);

  useEffect(() => {
    if (isOpen) {
      scrollToBottom();
    }
  }, [messages, isLoading, isOpen, scrollToBottom]);

  // Close with Escape key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isOpen) {
        setIsOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen]);

  // Focus textarea when opened
  useEffect(() => {
    if (isOpen) {
      setTimeout(() => textareaRef.current?.focus(), 150);
    }
  }, [isOpen]);

  // Auto-expand textarea height up to 120px
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    const nextHeight = Math.min(el.scrollHeight, 120);
    el.style.height = `${Math.max(44, nextHeight)}px`;
  }, [input, isOpen, isExpanded]);

  const handleSendMessage = async (textToSend?: string) => {
    const queryText = (textToSend ?? input).trim();
    if (!queryText || isLoading) return;

    const historyPayload = messages
      .filter((m) => !m.isError && m.content.trim().length > 0)
      .slice(-4)
      .map((m) => ({
        role: m.role,
        content: m.content.slice(0, 300),
      }));

    const userMessage: ChatMessage = {
      id: `user-${Date.now()}`,
      role: 'user',
      content: queryText,
      timestamp: Date.now(),
    };

    const assistantMsgId = `assistant-${Date.now() + 1}`;
    let hasStreamed = false;

    activeAbortRef.current?.abort();
    const abortController = new AbortController();
    activeAbortRef.current = abortController;

    setMessages((prev) => [...prev, userMessage]);
    setInput('');
    setIsLoading(true);

    try {
      const res = await askAIAssistant(queryText, {
        documentId: activeDocContext.documentId,
        documentType: activeDocContext.documentType,
        language: isFr ? 'fr' : 'ar',
        history: historyPayload,
        stream: true,
        signal: abortController.signal,
        onToken: (token) => {
          if (!token) return;
          if (!hasStreamed) {
            hasStreamed = true;
            setMessages((prev) => [
              ...prev,
              {
                id: assistantMsgId,
                role: 'assistant',
                content: token,
                timestamp: Date.now(),
              },
            ]);
          } else {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantMsgId ? { ...m, content: m.content + token } : m
              )
            );
          }
        },
      });

      const finalContent = res.summary || t('ai.requestProcessed');
      if (hasStreamed) {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantMsgId
              ? {
                  ...m,
                  content: m.content || finalContent,
                  sources: res.sources || [],
                }
              : m
          )
        );
      } else {
        setMessages((prev) => [
          ...prev,
          {
            id: assistantMsgId,
            role: 'assistant',
            content: finalContent,
            sources: res.sources || [],
            timestamp: Date.now(),
          },
        ]);
      }
    } catch (err: unknown) {
      if ((err as { name?: string })?.name === 'AbortError') {
        return;
      }
      console.error('[AI Chat] Erreur:', err);
      const errorObj = err as { response?: { data?: { message?: string } }; message?: string };
      const errorMessage =
        errorObj?.response?.data?.message || errorObj?.message || t('ai.errorMessage');

      const errorAssistantMessage: ChatMessage = {
        id: assistantMsgId,
        role: 'assistant',
        content: errorMessage,
        timestamp: Date.now(),
        isError: true,
      };

      setMessages((prev) =>
        hasStreamed
          ? prev.map((m) => (m.id === assistantMsgId ? errorAssistantMessage : m))
          : [...prev, errorAssistantMessage]
      );
    } finally {
      if (activeAbortRef.current === abortController) {
        activeAbortRef.current = null;
      }
      setIsLoading(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSendMessage();
    }
  };

  const clearHistory = () => {
    activeAbortRef.current?.abort();
    setMessages([]);
    if (storageKey) {
      localStorage.removeItem(storageKey);
    }
    localStorage.removeItem(LEGACY_STORAGE_KEY);
    toast.success(t('ai.assistant.clearHistory'));
  };

  const handleCopyReply = async (msgId: string, content: string) => {
    try {
      await navigator.clipboard.writeText(content);
      setCopiedMessageId(msgId);
      toast.success(t('ai.assistant.copied'));
      window.setTimeout(() => {
        setCopiedMessageId((prev) => (prev === msgId ? null : prev));
      }, 2000);
    } catch {
      toast.error(t('ai.assistant.copyError'));
    }
  };

  const handleNavigateToDocument = (source: ChatSource) => {
    const basePath =
      source.documentType === 'incoming'
        ? '/dashboard/mail/incoming'
        : '/dashboard/mail/outgoing';
    navigate(`${basePath}/${source.documentId}`);
    setIsOpen(false);
  };

  if (!isRoleAuthorized) {
    return null;
  }

  return (
    <>
      {/* Floating launcher button anchored cleanly in bottom-left */}
      {!isOpen && (
        <button
          type="button"
          data-floating-ai-chat="true"
          onClick={() => setIsOpen(true)}
          style={{
            ...(hasStickyFooter && stickyClearance > STICKY_BOTTOM + 4
              ? { bottom: `${stickyClearance}px` }
              : {}),
            width: `${ICON_SIZE}px`,
            height: `${ICON_SIZE}px`,
          }}
          className={`fixed left-5 z-40 ${
            hasStickyFooter ? 'bottom-20' : 'bottom-5'
          } rounded-full bg-primary hover:bg-primary-dark
                    
                     text-white shadow-lg flex items-center justify-center cursor-pointer
                     ring-2 ring-white/20
                     transition-all duration-150 select-none print:hidden
                     focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-primary focus-visible:ring-offset-2`}
          aria-label={t('ai.assistant.openAria')}
          title={t('ai.assistant.title')}
        >
          <Sparkles className="w-6 h-6 animate-pulse" />
        </button>
      )}

      {/* Floating chat panel */}
      {isOpen &&
        (() => {
          const pos = getPanelPosition();
          return (
            <div
              dir={dir}
              data-floating-ai-chat="true"
              role="dialog"
              aria-label={t('ai.assistant.title')}
              style={{
                bottom: `${pos.bottom}px`,
                left: `${pos.left}px`,
                width: `${pos.maxWidth}px`,
                maxHeight: `${pos.maxHeight}px`,
                height: `${pos.maxHeight}px`,
              }}
              className="fixed z-50 flex flex-col overflow-hidden
                         w-[380px] sm:w-[420px]
                         bg-white
                         shadow-2xl border border-slate-200 rounded-2xl
                         transition-[width,height,box-shadow] duration-200
                         print:hidden
                         max-sm:!top-0 max-sm:!bottom-0 max-sm:!inset-x-0
                         max-sm:!w-full max-sm:!h-full
                         max-sm:!max-h-full max-sm:!rounded-none"
            >
              {/* Header */}
              <div
                data-surface="dark"
                className="bg-primary text-white px-4 py-2.5 flex items-center
                           justify-between gap-2 flex-shrink-0 select-none border-b border-white/10"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-lg bg-white/15 border border-white/15 flex items-center justify-center flex-shrink-0">
                    <Sparkles className="w-4 h-4 text-gold" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-sm sm:text-base font-bold text-white truncate leading-tight">
                      {t('ai.assistant.title')}
                    </h2>
                  </div>
                </div>

                <div className="flex items-center gap-1 flex-shrink-0">
                  <button
                    type="button"
                    onClick={clearHistory}
                    disabled={messages.length === 0 || isLoading}
                    className="h-9 px-2.5 flex items-center justify-center gap-1.5 rounded-lg text-xs font-medium
                               text-white/85 hover:text-white hover:bg-white/10
                               disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                    aria-label={t('ai.assistant.newChat')}
                    title={t('ai.assistant.newChat')}
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">{t('ai.assistant.newChat')}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setIsExpanded((prev) => !prev)}
                    className="hidden sm:flex h-9 w-9 items-center justify-center rounded-lg
                               text-white/85 hover:text-white hover:bg-white/10 transition-colors"
                    aria-label={
                      isExpanded ? t('ai.assistant.collapse') : t('ai.assistant.expand')
                    }
                    title={isExpanded ? t('ai.assistant.collapse') : t('ai.assistant.expand')}
                  >
                    {isExpanded ? (
                      <Minimize2 className="w-4 h-4" />
                    ) : (
                      <Maximize2 className="w-4 h-4" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => setIsOpen(false)}
                    className="h-9 w-9 flex items-center justify-center rounded-lg
                               text-white/85 hover:text-white hover:bg-white/10 transition-colors"
                    aria-label={t('ai.assistant.close')}
                    title={t('ai.assistant.close')}
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
              </div>

              {/* Subtle Scope & Status Subtitle Pill Bar */}
              <div className="bg-slate-100 border-b border-slate-200 px-3.5 py-1.5 flex items-center justify-between gap-2 flex-shrink-0">
                <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white border border-slate-300 text-[13px] font-medium text-slate-700 min-w-0 max-w-[70%]">
                  <ShieldCheck className="w-3.5 h-3.5 text-primary flex-shrink-0" />
                  <span className="truncate">{scopeLabel}</span>
                </div>

                <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white border border-slate-300 text-[13px] font-medium text-slate-700 flex-shrink-0">
                  <span
                    className={`w-2 h-2 rounded-full ${
                      isLoading
                        ? 'bg-amber-400 animate-pulse'
                        : 'bg-emerald-500'
                    }`}
                  />
                  <span>
                    {isLoading
                      ? isFr
                        ? 'En cours'
                        : 'جاري البحث'
                      : t('ai.assistant.ready')}
                  </span>
                </div>
              </div>

              {/* Messages Area */}
              <div
                className="flex-1 overflow-y-auto custom-scrollbar p-4 space-y-4 bg-slate-50 flex flex-col"
                aria-live="polite"
              >
                {messages.length === 0 ? (
                  <div className="flex-1 flex flex-col items-center justify-center text-center p-3 text-slate-700 space-y-4">
                    <div className="w-12 h-12 rounded-2xl bg-blue-50 border border-blue-100 text-primary flex items-center justify-center shadow-2xs">
                      <Sparkles className="w-6 h-6" />
                    </div>
                    <div className="space-y-1 max-w-xs">
                      <h3 className="font-semibold text-slate-800 text-sm">
                        {t('ai.assistant.empty')}
                      </h3>
                      <p className="text-xs text-slate-700 leading-relaxed">
                        {t('ai.assistant.subtitle')}
                      </p>
                    </div>

                    <div className="w-full pt-1 space-y-2">
                      <p className="text-[13px] font-medium text-slate-700 text-start">
                        {t('ai.assistant.contextualPrompts')}
                      </p>
                      <div className="flex flex-col gap-2">
                        {suggestedQueries.map((query) => (
                          <button
                            key={query}
                            type="button"
                            onClick={() => handleSendMessage(query)}
                            className="min-h-[44px] text-xs px-3.5 py-2.5 rounded-xl bg-white
                                       border border-slate-200
                                       hover:border-primary
                                       hover:text-primary
                                       hover:bg-blue-50
                                       transition-colors text-slate-800
                                       shadow-2xs text-start flex items-center justify-between gap-2.5 group"
                          >
                            <span className="leading-snug">{query}</span>
                            <Sparkles className="w-3.5 h-3.5 text-slate-500 group-hover:text-primary flex-shrink-0" />
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                ) : (
                  messages.map((msg) => (
                    <div
                      key={msg.id}
                      className={`flex flex-col ${
                        msg.role === 'user' ? 'items-end' : 'items-start'
                      }`}
                    >
                      {msg.role === 'user' ? (
                        <div className="bg-primary text-white rounded-2xl rounded-se-xs px-3.5 py-2.5 text-sm max-w-[85%] leading-relaxed shadow-xs">
                          <div className="whitespace-pre-wrap">{msg.content}</div>
                        </div>
                      ) : (
                        <div
                          className={`border rounded-2xl rounded-ss-xs p-3.5 text-sm max-w-[94%] shadow-2xs space-y-3 leading-relaxed ${
                            msg.isError
                              ? 'border-red-200 bg-red-50 text-red-800'
                              : 'bg-white text-slate-800 border-slate-200'
                          }`}
                        >
                          <div className="whitespace-pre-wrap">{msg.content}</div>

                          {/* Clickable Document Source Cards */}
                          {msg.sources && msg.sources.length > 0 && (
                            <div className="pt-2.5 border-t border-slate-100 space-y-2">
                              <div className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                                <FileText className="w-3.5 h-3.5 text-primary" />
                                <span className="tabular-nums">
                                  {t('ai.assistant.sourcesCount')} ({msg.sources.length})
                                </span>
                              </div>

                              <div className="space-y-2">
                                {msg.sources.map((source) => {
                                  const scorePercent = Math.round((source.score || 0) * 100);
                                  const isIncoming = source.documentType === 'incoming';
                                  const formattedSourceDate = source.date
                                    ? formatShortDate(source.date, '')
                                    : '';

                                  return (
                                    <button
                                      key={source.documentId}
                                      type="button"
                                      onClick={() => handleNavigateToDocument(source)}
                                      className="w-full text-start p-2.5 rounded-xl bg-slate-100
                                                 hover:bg-blue-50
                                                 border border-slate-300
                                                 hover:border-primary/50
                                                 transition-all flex flex-col gap-1.5 group shadow-2xs"
                                    >
                                      <div className="flex items-start justify-between gap-2 w-full">
                                        <div className="flex items-center gap-1.5 min-w-0 flex-1">
                                          <FileText className="w-3.5 h-3.5 text-primary flex-shrink-0" />
                                          <span className="truncate font-semibold text-xs text-slate-800 group-hover:text-primary">
                                            {source.subject || t('ai.assistant.untitled')}
                                          </span>
                                        </div>
                                        <ExternalLink className="w-3.5 h-3.5 text-slate-600 group-hover:text-primary flex-shrink-0 rtl-mirror" />
                                      </div>

                                      <div className="flex flex-wrap items-center gap-1.5 text-[13px]">
                                        {source.serialNumber && (
                                          <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-slate-200 text-slate-800 font-semibold tabular-nums">
                                            <bdi dir="ltr">
                                              #{source.serialNumber}
                                              {source.year ? ` / ${source.year}` : ''}
                                            </bdi>
                                          </span>
                                        )}

                                        <span
                                          className={`inline-flex items-center px-1.5 py-0.5 rounded font-semibold ${
                                            isIncoming
                                              ? 'bg-blue-50 text-primary-dark border border-blue-300'
                                              : 'bg-amber-50 text-amber-800 border border-amber-300'
                                          }`}
                                        >
                                          {isIncoming
                                            ? t('ai.assistant.incoming')
                                            : t('ai.assistant.outgoing')}
                                        </span>

                                        <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 border border-emerald-300 font-semibold tabular-nums">
                                          {scorePercent}%
                                        </span>

                                        {source.source && (
                                          <span className="inline-flex items-center gap-1 text-slate-700 truncate max-w-[140px]">
                                            <Building2 className="w-3 h-3 flex-shrink-0" />
                                            <span className="truncate">{source.source}</span>
                                          </span>
                                        )}

                                        {formattedSourceDate && (
                                          <span className="inline-flex items-center gap-1 text-slate-700 tabular-nums ms-auto">
                                            <Calendar className="w-3 h-3 flex-shrink-0" />
                                            <bdi dir="ltr">{formattedSourceDate}</bdi>
                                          </span>
                                        )}
                                      </div>
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          )}

                          {/* Reply footer: timestamp + Copy action */}
                          {!msg.isError && (
                            <div className="pt-1.5 border-t border-slate-100 flex items-center justify-between gap-2 text-[13px] text-slate-700">
                              <span className="tabular-nums">
                                <bdi dir="ltr">{formatTime(msg.timestamp, false, '')}</bdi>
                              </span>

                              <button
                                type="button"
                                onClick={() => handleCopyReply(msg.id, msg.content)}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-md
                                           text-slate-700
                                           hover:text-primary
                                           hover:bg-slate-100
                                           transition-colors font-medium"
                                aria-label={t('ai.assistant.copyReply')}
                              >
                                {copiedMessageId === msg.id ? (
                                  <>
                                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                                    <span className="text-emerald-700">
                                      {t('ai.assistant.copied')}
                                    </span>
                                  </>
                                ) : (
                                  <>
                                    <Copy className="w-3.5 h-3.5" />
                                    <span>{t('ai.assistant.copyReply')}</span>
                                  </>
                                )}
                              </button>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  ))
                )}

                {/* Animated thinking indicator */}
                {isLoading && (
                  <div className="flex items-center gap-2.5 self-start bg-white border border-slate-200 text-slate-700 rounded-2xl rounded-ss-xs px-3.5 py-2.5 text-xs shadow-2xs">
                    <Sparkles className="w-4 h-4 text-primary animate-pulse flex-shrink-0" />
                    <span className="font-medium">{t('ai.assistant.searching')}</span>
                    <span className="inline-flex items-center gap-1 ms-0.5" aria-hidden="true">
                      <span className="w-1.5 h-1.5 rounded-full bg-primary animate-bounce [animation-delay:-0.3s]" />
                      <span className="w-1.5 h-1.5 rounded-full bg-primary animate-bounce [animation-delay:-0.15s]" />
                      <span className="w-1.5 h-1.5 rounded-full bg-primary animate-bounce" />
                    </span>
                  </div>
                )}

                <div ref={messagesEndRef} />
              </div>

              {/* Input Composer */}
              <div className="border-t border-slate-200 px-3 pt-2.5 pb-2 bg-white flex-shrink-0 space-y-1.5">
                <div className="flex items-end gap-2">
                  <textarea
                    ref={textareaRef}
                    rows={1}
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    onKeyDown={handleKeyDown}
                    disabled={isLoading}
                    placeholder={t('ai.assistant.placeholder')}
                    className="flex-1 min-h-[44px] max-h-[120px] resize-none bg-slate-50
                               border border-slate-300 rounded-xl px-3 py-2.5 text-sm
                               focus:outline-none focus:ring-2 focus:ring-primary
                               focus:bg-white
                               text-slate-900 font-medium placeholder:font-normal placeholder:text-slate-600
                               disabled:opacity-50 overflow-y-auto leading-relaxed transition-colors"
                  />

                  <button
                    type="button"
                    onClick={() => handleSendMessage()}
                    disabled={isLoading || !input.trim()}
                    className="h-11 w-11 min-w-[44px] min-h-[44px] rounded-xl bg-primary hover:bg-primary-dark
                               text-white
                               disabled:opacity-40 disabled:cursor-not-allowed transition-all
                               flex items-center justify-center flex-shrink-0 shadow-xs"
                    aria-label={t('ai.assistant.send')}
                    title={t('ai.assistant.send')}
                  >
                    <Send className="w-4 h-4 rtl-mirror" />
                  </button>
                </div>

                <div className="flex items-center justify-between text-[13px] text-slate-700 px-1">
                  <span>{t('ai.assistant.composerHint')}</span>
                </div>
              </div>
            </div>
          );
        })()}
    </>
  );
};

export default FloatingAIChat;
