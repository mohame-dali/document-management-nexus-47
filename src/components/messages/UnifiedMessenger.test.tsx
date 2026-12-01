import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import MessagesPage from '@/pages/messages/MessagesPage';
import * as messageService from '@/services/messageService';
import * as orgService from '@/services/organizationSettingsService';
import { MessageInput } from './MessageInput';
import { getMessageDepartmentTheme } from '@/utils/messageDepartmentTheme';

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    currentUser: {
      _id: 'user-me',
      username: 'me_user',
      role: 'AdminDepartment',
      activeDepartment: { _id: 'dept-bo', name: 'BO' },
      departments: [],
      photo: '',
      isActive: true,
      createdAt: '2026-01-01T00:00:00Z',
    },
  }),
}));

vi.mock('@/contexts/LanguageProvider', () => ({
  useLanguage: () => ({
    language: 'ar',
    t: (key: string, params?: Record<string, unknown>) => {
      const dict: Record<string, string> = {
        'messages.messengerTitle': 'الرسائل',
        'messages.newConversationBtn': 'محادثة جديدة',
        'messages.searchByNameOrDept': 'بحث بالاسم أو المصلحة...',
        'messages.filterAll': 'الكل',
        'messages.filterUnread': 'غير مقروءة',
        'messages.filterGroups': 'المجموعات',
        'messages.filterAria': 'تصفية المحادثات',
        'messages.markAllAsRead': 'تحديد الكل كمقروء',
        'messages.refresh': 'تحديث',
        'messages.onlineNow': 'متصل الآن',
        'messages.offline': 'غير متصل',
        'messages.sharedAttachments': 'المرفقات المشتركة',
        'messages.noSharedAttachments': 'لا توجد مرفقات في هذه المحادثة',
        'messages.searchInThread': 'بحث في المحادثة',
        'messages.searchInThreadPlaceholder': 'ابحث داخل هذه المحادثة...',
        'messages.deleteConversation': 'نقل المحادثة إلى سلة المحذوفات',
        'messages.send': 'إرسال',
        'messages.composerPlaceholder': 'اكتب رسالتك هنا...',
        'messages.attachmentsHint': 'الحد الأقصى: 3 ملفات، 10 ميغا لكل ملف',
        'messages.groupThreadPrefix': 'مجموعة',
        'messages.instantChat': 'محادثة فورية',
        'messages.readStatus': 'تمت القراءة',
        'messages.sentStatus': 'تم الإرسال',
        'messages.attachmentOrDoc': 'مرفق أو مستند',
        'common.today': 'اليوم',
        'common.kb': 'ك.ب',
        'common.preview': 'معاينة',
        'common.download': 'تحميل',
        'common.view': 'عرض',
        'common.close': 'إغلاق',
        'roles.AdminDepartment': 'آمر المصلحة',
        'roles.Director': 'المدير العام',
      };
      let val = dict[key] || key;
      if (params) {
        Object.entries(params).forEach(([k, v]) => {
          val = val.replace(`{{${k}}}`, String(v));
        });
      }
      if (key === 'messages.groupMembersCount') {
        return `${params?.count} مشاركين`;
      }
      if (key === 'messages.searchMatchesCount') {
        return `${params?.count} نتيجة`;
      }
      return val;
    },
  }),
}));

vi.mock('@/i18n/useDirection', () => ({
  useDirection: () => ({ dir: 'rtl', isRTL: true }),
}));

vi.mock('@/hooks/useOnlineUsers', () => ({
  useOnlineUsers: () => ({
    onlineUsers: ['user-labo'],
    onlineSet: new Set(['user-labo']),
    isUserOnline: (id?: string) => id === 'user-labo',
  }),
}));

vi.mock('@/services/messageService', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/messageService')>();
  return {
    ...actual,
    getMessages: vi.fn(),
    sendMessage: vi.fn(),
    markAsRead: vi.fn(),
    markAllAsRead: vi.fn(),
    deleteMessage: vi.fn(),
  };
});

vi.mock('@/services/organizationSettingsService', () => ({
  getOrganizationSettings: vi.fn(),
}));

describe('Unified Split-Pane Messenger', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    if (!Element.prototype.scrollIntoView) {
      Element.prototype.scrollIntoView = vi.fn();
    }
    vi.mocked(orgService.getOrganizationSettings).mockResolvedValue({
      _id: 'org-1',
      nomAdministration: 'المعهد',
      rhDepartmentId: 'dept-rh',
      bureauOrdreDepartmentId: 'dept-bo',
      bureauDirecteurDepartmentId: 'dept-dir',
    } as never);
  });

  it('resolves color-coded department themes for RH, LABO, Direction, and BO', () => {
    const settings = {
      rhDepartmentId: 'dept-rh',
      bureauOrdreDepartmentId: 'dept-bo',
      bureauDirecteurDepartmentId: 'dept-dir',
    };

    expect(getMessageDepartmentTheme({ _id: 'dept-rh', name: 'RH' }, 'AdminDepartment', settings, 'ar').colorKey).toBe('rh');
    expect(getMessageDepartmentTheme({ _id: 'dept-labo', name: 'LABO' }, 'AdminDepartment', settings, 'ar').colorKey).toBe('labo');
    expect(getMessageDepartmentTheme({ _id: 'dept-dir', name: 'Direction' }, 'Director', settings, 'ar').colorKey).toBe('direction');
    expect(getMessageDepartmentTheme({ _id: 'dept-bo', name: 'BO' }, 'AdminTuningDesk', settings, 'ar').colorKey).toBe('bo');
  });

  it('auto-selects the most recent conversation, filters pills, and toggles thread search', async () => {
    vi.mocked(messageService.getMessages).mockResolvedValue({
      count: 2,
      unreadCount: 1,
      oneToOneCount: 1,
      groupCount: 1,
      data: [
        {
          _id: 'msg-1',
          sender: {
            _id: 'user-labo',
            username: 'sami_labo',
            prenom: 'سامي',
            nom: 'المخبر',
            role: 'AdminDepartment',
            activeDepartment: { _id: 'dept-labo', name: 'LABO' },
          } as never,
          recipients: [{ user: 'user-me', read: false }],
          subject: 'تقرير التحاليل',
          content: 'تم رفع نتائج المخبر',
          messageType: 'one-to-one',
          isRead: false,
          isSender: false,
          createdAt: '2026-11-29T07:00:00.000Z',
        },
        {
          _id: 'msg-2',
          sender: {
            _id: 'user-me',
            username: 'me_user',
            role: 'AdminDepartment',
          } as never,
          recipients: [
            {
              user: {
                _id: 'user-rh',
                username: 'nadia_rh',
                prenom: 'نادية',
                nom: 'الموارد',
                role: 'AdminDepartment',
                activeDepartment: { _id: 'dept-rh', name: 'RH' },
              } as never,
              read: true,
            },
            {
              user: {
                _id: 'user-dir',
                username: 'director',
                prenom: 'كريم',
                nom: 'المدير',
                role: 'Director',
                activeDepartment: { _id: 'dept-dir', name: 'Direction' },
              } as never,
              read: false,
            },
          ],
          subject: 'اجتماع تنسيقي',
          content: 'يرجى تأكيد الحضور',
          messageType: 'one-to-many',
          isRead: true,
          isSender: true,
          createdAt: '2026-11-29T06:00:00.000Z',
        },
      ],
    });
    vi.mocked(messageService.markAsRead).mockResolvedValue({} as never);

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <QueryClientProvider client={queryClient}>
        <MessagesPage />
      </QueryClientProvider>
    );

    // Auto-selected the unread conversation on load
    await waitFor(() => {
      expect(screen.getAllByText('سامي المخبر').length).toBeGreaterThan(0);
    });
    expect(screen.getAllByText('تم رفع نتائج المخبر').length).toBeGreaterThan(0);
    expect(screen.getAllByText('المخبر').length).toBeGreaterThan(0);

    // Filter to groups
    fireEvent.click(screen.getByRole('button', { name: /المجموعات/ }));
    expect(screen.getByText('نادية الموارد، كريم المدير')).toBeTruthy();

    // Open thread search
    fireEvent.click(screen.getByRole('button', { name: 'بحث في المحادثة' }));
    expect(screen.getByPlaceholderText('ابحث داخل هذه المحادثة...')).toBeTruthy();
  });

  it('sends on Enter and preserves Shift+Enter newline in MessageInput', () => {
    const onSend = vi.fn();
    render(<MessageInput onSend={onSend} />);

    const textarea = screen.getByPlaceholderText('اكتب رسالتك هنا...');
    fireEvent.change(textarea, { target: { value: 'مرحباً' } });

    // Shift+Enter does not submit
    fireEvent.keyDown(textarea, { key: 'Enter', shiftKey: true });
    expect(onSend).not.toHaveBeenCalled();

    // Enter submits
    fireEvent.keyDown(textarea, { key: 'Enter', shiftKey: false });
    expect(onSend).toHaveBeenCalledWith('مرحباً', []);
  });

  it('restores focus to message textarea after Enter, Send button click, and temporary isSending disabled re-renders', async () => {
    const Wrapper: React.FC = () => {
      const [isSending, setIsSending] = React.useState(false);
      return (
        <MessageInput
          disabled={isSending}
          onSend={() => {
            setIsSending(true);
            setTimeout(() => setIsSending(false), 20);
          }}
        />
      );
    };

    render(<Wrapper />);
    const textarea = screen.getByPlaceholderText('اكتب رسالتك هنا...') as HTMLTextAreaElement;

    // 1. Send via Enter
    textarea.focus();
    expect(document.activeElement).toBe(textarea);
    fireEvent.change(textarea, { target: { value: 'رسالة أولى' } });
    fireEvent.keyDown(textarea, { key: 'Enter', shiftKey: false });

    await waitFor(() => {
      expect(textarea.disabled).toBe(false);
      expect(document.activeElement).toBe(textarea);
    });

    // 2. Send via Send button click (move focus to button before click to simulate mouse click)
    fireEvent.change(textarea, { target: { value: 'رسالة ثانية' } });
    const sendButton = screen.getByRole('button', { name: 'إرسال' });
    sendButton.focus();
    expect(document.activeElement).toBe(sendButton);
    fireEvent.click(sendButton);

    await waitFor(() => {
      expect(textarea.disabled).toBe(false);
      expect(document.activeElement).toBe(textarea);
    });
  });

  it('restores focus to composer on conversation switch and after sending in MessagesPage', async () => {
    vi.mocked(messageService.getMessages).mockResolvedValue({
      count: 2,
      unreadCount: 1,
      oneToOneCount: 1,
      groupCount: 1,
      data: [
        {
          _id: 'msg-1',
          sender: {
            _id: 'user-labo',
            username: 'sami_labo',
            prenom: 'سامي',
            nom: 'المخبر',
            role: 'AdminDepartment',
            activeDepartment: { _id: 'dept-labo', name: 'LABO' },
          } as never,
          recipients: [{ user: 'user-me', read: false }],
          subject: 'تقرير التحاليل',
          content: 'تم رفع نتائج المخبر',
          messageType: 'one-to-one',
          isRead: false,
          isSender: false,
          createdAt: '2026-11-29T07:00:00.000Z',
        },
        {
          _id: 'msg-2',
          sender: {
            _id: 'user-me',
            username: 'me_user',
            role: 'AdminDepartment',
          } as never,
          recipients: [
            {
              user: {
                _id: 'user-rh',
                username: 'nadia_rh',
                prenom: 'نادية',
                nom: 'الموارد',
                role: 'AdminDepartment',
                activeDepartment: { _id: 'dept-rh', name: 'RH' },
              } as never,
              read: true,
            },
          ],
          subject: 'موضوع إداري',
          content: 'مرحباً نادية',
          messageType: 'one-to-one',
          isRead: true,
          isSender: true,
          createdAt: '2026-11-29T06:00:00.000Z',
        },
      ],
    });
    vi.mocked(messageService.markAsRead).mockResolvedValue({} as never);
    vi.mocked(messageService.sendMessage).mockResolvedValue({ data: { _id: 'msg-3' } } as never);

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <QueryClientProvider client={queryClient}>
        <MessagesPage />
      </QueryClientProvider>
    );

    const textarea = await screen.findByPlaceholderText('اكتب رسالتك هنا...');
    await waitFor(() => {
      expect(document.activeElement).toBe(textarea);
    });

    // Switch conversation to نادية الموارد
    fireEvent.click(screen.getByText('نادية الموارد'));
    await waitFor(() => {
      expect(document.activeElement).toBe(textarea);
    });

    // Send via button click and verify focus returns to textarea
    fireEvent.change(textarea, { target: { value: 'شكراً جزيلاً' } });
    const sendButton = screen.getByRole('button', { name: 'إرسال' });
    sendButton.focus();
    fireEvent.click(sendButton);

    await waitFor(() => {
      expect(messageService.sendMessage).toHaveBeenCalledTimes(1);
      expect((textarea as HTMLTextAreaElement).disabled).toBe(false);
      expect(document.activeElement).toBe(textarea);
    });
  });
});
