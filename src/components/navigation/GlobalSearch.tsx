import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import axios from 'axios';
import {
  Search,
  Inbox,
  Send,
  UserCheck,
  Users,
  Loader2,
  X,
  FileText,
  CornerDownLeft,
  Compass,
  LayoutDashboard,
  FolderOpen,
  CalendarCheck,
  GraduationCap,
  MessageCircle,
  Network,
  Trash2,
  ClipboardList,
  Plus,
  Zap,
  Info,
  Building2,
  Settings,
  History,
  BookOpen,
  User,
} from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@/components/ui/dialog';
import { useLanguage } from '@/contexts/LanguageProvider';
import { useAuth } from '@/contexts/AuthContext';
import { getOrganizationSettings } from '@/services/hr/personnelApi';
import { isExecutiveDashboardUser } from '@/utils/roleUtils';

interface IncomingSearchResult {
  _id: string;
  serialNumber: number;
  year: number;
  subject: string;
  correspondenceNumber?: string;
  arrivalDate?: string;
  typeDocument?: string;
}

interface OutgoingSearchResult {
  _id: string;
  serialNumber: number;
  year: number;
  subject: string;
  issueDate?: string;
  typeDocument?: string;
}

interface PersonnelSearchResult {
  _id: string;
  nom: string;
  prenom: string;
  cin?: string;
  poste?: string;
  activeDepartment?: {
    _id?: string;
    name?: string;
  };
  statut?: string;
}

interface UserSearchResult {
  _id: string;
  username: string;
  role: string;
  activeDepartment?: {
    _id?: string;
    name?: string;
  };
}

interface SearchResultsData {
  incoming: IncomingSearchResult[];
  outgoing: OutgoingSearchResult[];
  personnel: PersonnelSearchResult[];
  users: UserSearchResult[];
}

interface QuickAccessItem {
  id: string;
  url: string;
  labelAr: string;
  labelFr: string;
  badgeAr: string;
  badgeFr: string;
  keywords: string;
  icon: React.ComponentType<{ className?: string }>;
}

interface NavigableItem {
  id: string;
  url: string;
}

interface QuickActionShortcut {
  id: string;
  url: string;
  labelAr: string;
  labelFr: string;
  badgeAr: string;
  badgeFr: string;
  tone: 'primary' | 'emerald' | 'slate';
  icon: React.ComponentType<{ className?: string }>;
}

const GlobalSearch: React.FC = () => {
  const navigate = useNavigate();
  const { language } = useLanguage();
  const { currentUser } = useAuth();
  const isRtl = language !== 'fr';

  const [isOpen, setIsOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const itemRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  // Check HR access matching Sidebar rules
  const { data: orgSettings } = useQuery({
    queryKey: ['organization-settings'],
    queryFn: getOrganizationSettings,
    staleTime: 5 * 60 * 1000,
    enabled: Boolean(currentUser),
  });

  const rhDepartmentId =
    typeof orgSettings?.rhDepartmentId === 'object' && orgSettings?.rhDepartmentId !== null
      ? (orgSettings.rhDepartmentId as { _id?: string })._id
      : orgSettings?.rhDepartmentId;

  const userActiveDeptId =
    typeof currentUser?.activeDepartment === 'object'
      ? currentUser?.activeDepartment?._id
      : currentUser?.activeDepartment;

  const activeDeptObj =
    typeof currentUser?.activeDepartment === 'object' && currentUser?.activeDepartment !== null
      ? currentUser.activeDepartment
      : null;

  const isRHByName = (() => {
    if (!activeDeptObj) return false;
    const norm = (v?: string | null) => String(v || '').trim().toLowerCase();
    const name = norm(activeDeptObj.name);
    const code = norm((activeDeptObj as { code?: string }).code);
    const desc = norm(activeDeptObj.description);
    return (
      code === 'rh' ||
      code === 'hr' ||
      name === 'rh' ||
      name === 'hr' ||
      name.includes('ressources humaines') ||
      name.includes('human resources') ||
      name.includes('الموارد البشرية') ||
      desc.includes('(rh)') ||
      desc.includes('(hr)')
    );
  })();

  const canAccessHR =
    currentUser?.role === 'Director' ||
    String(currentUser?.role || '') === 'Directeur' ||
    currentUser?.role === 'Admin' ||
    (currentUser?.role === 'AdminDepartment' &&
      ((Boolean(rhDepartmentId) &&
        Boolean(userActiveDeptId) &&
        String(userActiveDeptId) === String(rhDepartmentId)) ||
        isRHByName));

  // Listen for Ctrl+K / Cmd+K open event
  useEffect(() => {
    const handleOpen = () => {
      setIsOpen(true);
    };
    window.addEventListener('open-global-search', handleOpen);
    return () => window.removeEventListener('open-global-search', handleOpen);
  }, []);

  // Focus input when dialog opens
  useEffect(() => {
    if (isOpen) {
      setActiveIndex(0);
      const timer = window.setTimeout(() => {
        inputRef.current?.focus();
        inputRef.current?.select();
      }, 30);
      return () => window.clearTimeout(timer);
    }
  }, [isOpen]);

  // Debounce 250ms
  useEffect(() => {
    const handler = window.setTimeout(() => {
      setDebouncedQuery(searchTerm.trim());
    }, 250);
    return () => window.clearTimeout(handler);
  }, [searchTerm]);

  // Query search endpoint
  const { data, isLoading, isFetching } = useQuery<SearchResultsData>({
    queryKey: ['globalSearch', debouncedQuery],
    queryFn: async () => {
      if (debouncedQuery.length < 2) {
        return { incoming: [], outgoing: [], personnel: [], users: [] };
      }
      const token = localStorage.getItem('token');
      const res = await axios.get('/api/search', {
        params: { q: debouncedQuery },
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      const payload = res.data?.data || res.data || {};
      return {
        incoming: Array.isArray(payload.incoming) ? payload.incoming : [],
        outgoing: Array.isArray(payload.outgoing) ? payload.outgoing : [],
        personnel: Array.isArray(payload.personnel) ? payload.personnel : [],
        users: Array.isArray(payload.users) ? payload.users : [],
      };
    },
    enabled: isOpen && debouncedQuery.length >= 2,
    staleTime: 1000 * 30,
  });

  // Role-filtered Quick Access destinations
  const quickAccessAll: QuickAccessItem[] = useMemo(() => {
    const role = currentUser?.role;
    const canAccessDashboard = isExecutiveDashboardUser(currentUser);
    const items: QuickAccessItem[] = [
      ...(canAccessDashboard
        ? [
            {
              id: 'qa-dashboard',
              url: '/dashboard',
              labelAr: 'لوحة التحكم الرئيسية',
              labelFr: 'Tableau de bord principal',
              badgeAr: 'الرئيسية',
              badgeFr: 'Accueil',
              keywords: 'dashboard home accueil لوحة التحكم الرئيسية',
              icon: LayoutDashboard,
            },
          ]
        : []),
      {
        id: 'qa-incoming',
        url: '/dashboard/mail/incoming',
        labelAr: 'المراسلات الواردة',
        labelFr: 'Courriers entrants',
        badgeAr: 'وارد',
        badgeFr: 'Entrants',
        keywords: 'incoming mail courrier entrant المراسلات الواردة البريد الوارد',
        icon: Inbox,
      },
      {
        id: 'qa-outgoing',
        url: '/dashboard/mail/outgoing',
        labelAr: 'المراسلات الصادرة',
        labelFr: 'Courriers sortants',
        badgeAr: 'صادر',
        badgeFr: 'Sortants',
        keywords: 'outgoing mail courrier sortant المراسلات الصادرة البريد الصادر',
        icon: Send,
      },
      {
        id: 'qa-folders',
        url: '/dashboard/folders',
        labelAr: 'المجلدات والأرشيف',
        labelFr: 'Dossiers et archives',
        badgeAr: 'مجلدات',
        badgeFr: 'Dossiers',
        keywords: 'folders dossiers archives المجلدات الأرشيف',
        icon: FolderOpen,
      },
      {
        id: 'qa-advanced-search',
        url: '/dashboard/mail/search',
        labelAr: 'البحث المتقدم في الوثائق',
        labelFr: 'Recherche avancée',
        badgeAr: 'بحث',
        badgeFr: 'Recherche',
        keywords: 'advanced search ocr بحث متقدم',
        icon: Search,
      },
      {
        id: 'qa-messages',
        url: '/dashboard/messages',
        labelAr: 'الرسائل الداخلية',
        labelFr: 'Messagerie interne',
        badgeAr: 'رسائل',
        badgeFr: 'Messages',
        keywords: 'messages chat inbox الرسائل المراسلات الداخلية',
        icon: MessageCircle,
      },
      {
        id: 'qa-my-attendance',
        url: '/dashboard/profile/my-attendance',
        labelAr: 'سجل حضوري ورصيدي',
        labelFr: 'Mon suivi de présence',
        badgeAr: 'حضور',
        badgeFr: 'Présence',
        keywords: 'my attendance leave balance حضوري رصيد إجازات',
        icon: CalendarCheck,
      },
      ...(role !== 'Admin'
        ? [
            {
              id: 'qa-organization',
              url: '/dashboard/organization',
              labelAr: 'الإدارة والنماذج',
              labelFr: 'Administration & Modèles',
              badgeAr: 'إدارة',
              badgeFr: 'Modèles',
              keywords: 'administration modeles templates organigramme الإدارة والنماذج النماذج الهيكل التنظيمي',
              icon: Building2,
            },
            {
              id: 'qa-org-chart',
              url: '/dashboard/organization/chart',
              labelAr: 'الهيكل التنظيمي',
              labelFr: 'Organigramme',
              badgeAr: 'الإدارة والنماذج',
              badgeFr: 'Admin & Modèles',
              keywords: 'organization chart organigramme administration modeles الهيكل التنظيمي الإدارة والنماذج',
              icon: Network,
            },
            {
              id: 'qa-templates',
              url: '/dashboard/organization/templates',
              labelAr: 'النماذج الإدارية',
              labelFr: 'Modèles administratifs',
              badgeAr: 'الإدارة والنماذج',
              badgeFr: 'Admin & Modèles',
              keywords: 'templates modèles administration الإدارة والنماذج النماذج القوالب',
              icon: FileText,
            },
          ]
        : []),
    ];

    if (canAccessHR) {
      items.push(
        {
          id: 'qa-personnel',
          url: '/dashboard/hr/personnel',
          labelAr: 'إدارة الموظفين',
          labelFr: 'Gestion du personnel',
          badgeAr: 'الموظفون',
          badgeFr: 'RH',
          keywords: 'personnel employees hr الموظفون الموارد البشرية',
          icon: UserCheck,
        },
        {
          id: 'qa-attendance',
          url: '/dashboard/hr/attendance',
          labelAr: 'ورقة الحضور اليومي',
          labelFr: 'Registre de présence',
          badgeAr: 'الحضور',
          badgeFr: 'Présence',
          keywords: 'attendance daily presence الحضور اليومي',
          icon: ClipboardList,
        },
        {
          id: 'qa-stages',
          url: '/dashboard/hr/stages',
          labelAr: 'التربصات والتكوين',
          labelFr: 'Stages et formations',
          badgeAr: 'تربصات',
          badgeFr: 'Stages',
          keywords: 'stages internships formations التربصات التكوين',
          icon: GraduationCap,
        }
      );
    }

    items.push({
      id: 'qa-my-profile',
      url: '/dashboard/profile/my-profile',
      labelAr: 'ملفي الشخصي وكلمة المرور',
      labelFr: 'Mon profil et sécurité',
      badgeAr: 'الحساب',
      badgeFr: 'Profil',
      keywords: 'profile password security account الملف الشخصي كلمة المرور الأمان',
      icon: User,
    });

    if (role === 'Admin' || role === 'Director') {
      items.push(
        {
          id: 'qa-departments',
          url: '/dashboard/admin/departments',
          labelAr: 'المصالح والوحدات',
          labelFr: 'Départements',
          badgeAr: 'إدارة',
          badgeFr: 'Admin',
          keywords: 'departments services المصالح الوحدات',
          icon: Building2,
        },
        {
          id: 'qa-audit-trail',
          url: '/dashboard/admin/audit-trail',
          labelAr: 'سجل العمليات والمراقبة',
          labelFr:"Piste d'audit",
          badgeAr: 'التدقيق',
          badgeFr: 'Audit',
          keywords: 'audit trail logs history سجل العمليات المراقبة',
          icon: History,
        },
        {
          id: 'qa-setup-guide',
          url: '/dashboard/admin/guide',
          labelAr: 'دليل التثبيت والإعداد',
          labelFr:"Guide d'installation",
          badgeAr: 'دليل',
          badgeFr: 'Guide',
          keywords: 'guide installation setup دليل التثبيت',
          icon: BookOpen,
        }
      );
    }

    if (role === 'Admin') {
      items.push(
        {
          id: 'qa-users',
          url: '/dashboard/admin/users',
          labelAr: 'حسابات المستخدمين',
          labelFr: 'Comptes utilisateurs',
          badgeAr: 'إدارة',
          badgeFr: 'Admin',
          keywords: 'users accounts utilisateurs المستخدمون الحسابات',
          icon: Users,
        },
        {
          id: 'qa-system-settings',
          url: '/dashboard/admin/settings',
          labelAr: 'إعدادات النظام والمؤسسة',
          labelFr: 'Paramètres du système',
          badgeAr: 'الإعدادات',
          badgeFr: 'Paramètres',
          keywords: 'settings backup scanner retention organization الإعدادات النسخ الاحتياطي الماسح حفظ الرسائل',
          icon: Settings,
        }
      );
    }

    if (role && ['Admin', 'AdminTuningDesk', 'AdminDepartment'].includes(role)) {
      items.push({
        id: 'qa-trash',
        url: '/dashboard/trash',
        labelAr: 'سلة المحذوفات',
        labelFr: 'Corbeille',
        badgeAr: 'محذوفات',
        badgeFr: 'Corbeille',
        keywords: 'trash corbeille سلة المحذوفات المهملات',
        icon: Trash2,
      });
    }

    return items;
  }, [currentUser, canAccessHR]);

  const canCreateMail =
    currentUser?.role === 'Admin' || currentUser?.role === 'AdminTuningDesk';

  // Top 1-click Quick-Action Shortcuts shown when query is empty
  const quickActionShortcuts: QuickActionShortcut[] = useMemo(() => {
    const actions: QuickActionShortcut[] = [];
    if (canCreateMail) {
      actions.push(
        {
          id: 'act-create-incoming',
          url: '/dashboard/mail/incoming/create',
          labelAr: '+ تسجيل مراسلة واردة جديدة',
          labelFr: '+ Enregistrer un courrier entrant',
          badgeAr: 'جديد',
          badgeFr: 'Nouveau',
          tone: 'primary',
          icon: Plus,
        },
        {
          id: 'act-create-outgoing',
          url: '/dashboard/mail/outgoing/create',
          labelAr: '+ تسجيل مراسلة صادرة جديدة',
          labelFr: '+ Enregistrer un courrier sortant',
          badgeAr: 'جديد',
          badgeFr: 'Nouveau',
          tone: 'emerald',
          icon: Plus,
        }
      );
    }
    actions.push(
      {
        id: 'act-mail-incoming',
        url: '/dashboard/mail/incoming',
        labelAr: 'البريد الوارد',
        labelFr: 'Courriers entrants',
        badgeAr: 'الوارد',
        badgeFr: 'Entrants',
        tone: 'slate',
        icon: Inbox,
      },
      {
        id: 'act-mail-outgoing',
        url: '/dashboard/mail/outgoing',
        labelAr: 'البريد الصادر',
        labelFr: 'Courriers sortants',
        badgeAr: 'الصادر',
        badgeFr: 'Sortants',
        tone: 'slate',
        icon: Send,
      }
    );
    return actions;
  }, [canCreateMail]);

  const showQuickActions = searchTerm.trim().length === 0;

  const filteredQuickAccess = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) {
      return quickAccessAll
        .filter((item) => item.id !== 'qa-incoming' && item.id !== 'qa-outgoing')
        .slice(0, 5);
    }
    return quickAccessAll.filter(
      (item) =>
        item.labelAr.toLowerCase().includes(q) ||
        item.labelFr.toLowerCase().includes(q) ||
        item.keywords.toLowerCase().includes(q)
    );
  }, [quickAccessAll, searchTerm]);

  const results = useMemo(
    () =>
      debouncedQuery.length >= 2 && data
        ? data
        : { incoming: [], outgoing: [], personnel: [], users: [] },
    [data, debouncedQuery]
  );

  const flatItems: NavigableItem[] = useMemo(() => {
    const list: NavigableItem[] = [];
    if (showQuickActions) {
      quickActionShortcuts.forEach((act) =>
        list.push({ id: act.id, url: act.url })
      );
    }
    results.incoming.forEach((doc) =>
      list.push({ id: `inc-${doc._id}`, url: `/dashboard/mail/incoming/${doc._id}` })
    );
    results.outgoing.forEach((doc) =>
      list.push({ id: `out-${doc._id}`, url: `/dashboard/mail/outgoing/${doc._id}` })
    );
    results.personnel.forEach((p) =>
      list.push({ id: `pers-${p._id}`, url: `/dashboard/hr/personnel/${p._id}` })
    );
    if (currentUser?.role === 'Admin') {
      results.users.forEach((u) =>
        list.push({ id: `usr-${u._id}`, url: '/dashboard/admin/users' })
      );
    }
    filteredQuickAccess.forEach((qa) =>
      list.push({ id: qa.id, url: qa.url })
    );
    return list;
  }, [showQuickActions, quickActionShortcuts, results, filteredQuickAccess, currentUser?.role]);

  const itemIndexMap = useMemo(() => {
    const map = new Map<string, number>();
    flatItems.forEach((item, index) => map.set(item.id, index));
    return map;
  }, [flatItems]);

  // Clamp activeIndex whenever list length changes
  useEffect(() => {
    if (flatItems.length === 0) {
      setActiveIndex(0);
    } else if (activeIndex >= flatItems.length) {
      setActiveIndex(0);
    }
  }, [flatItems.length, activeIndex]);

  // Keep active row scrolled into view
  useEffect(() => {
    const activeItem = flatItems[activeIndex];
    if (!activeItem) return;
    const node = itemRefs.current[activeItem.id];
    node?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex, flatItems]);

  const handleSelect = useCallback(
    (url: string) => {
      setIsOpen(false);
      setSearchTerm('');
      navigate(url);
    },
    [navigate]
  );

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (flatItems.length > 0) {
        setActiveIndex((prev) => (prev + 1) % flatItems.length);
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (flatItems.length > 0) {
        setActiveIndex((prev) => (prev - 1 + flatItems.length) % flatItems.length);
      }
    } else if (e.key === 'Enter') {
      const target = flatItems[activeIndex];
      if (target) {
        e.preventDefault();
        handleSelect(target.url);
      }
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setIsOpen(false);
    }
  };

  const remoteCount =
    results.incoming.length +
    results.outgoing.length +
    results.personnel.length +
    results.users.length;
  const showLoading = debouncedQuery.length >= 2 && (isLoading || isFetching);

  return (
    <div className="relative w-full" dir={isRtl ? 'rtl' : 'ltr'}>
      {/* Header Trigger Pill */}
      <button
        id="global-search-trigger"
        type="button"
        onClick={() => setIsOpen(true)}
        className="relative flex items-center justify-between h-9 w-full ps-9 pe-2.5 text-xs bg-slate-100 border border-slate-300 hover:bg-slate-200 hover:border-slate-400 transition-colors rounded-full text-slate-800 text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        aria-label={isRtl ? 'فتح البحث الشامل (Ctrl+K)' : 'Ouvrir la recherche globale (Ctrl+K)'}
      >
        <Search className="absolute start-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-700 pointer-events-none select-none" />
        <span className="truncate font-medium">
          {isRtl ? 'بحث شامل في النظام...' : 'Recherche globale...'}
        </span>
        <kbd
          dir="ltr"
          className="hidden sm:inline-flex items-center gap-0.5 px-2 py-0.5 text-[12px] leading-none font-mono font-semibold text-slate-800 bg-white border border-slate-300 rounded-full shadow-2xs pointer-events-none select-none tabular-nums shrink-0"
        >
          <span>Ctrl</span>K
        </kbd>
      </button>

      {/* Command Palette Modal */}
      <Dialog open={isOpen} onOpenChange={setIsOpen}>
        <DialogContent
          dir={isRtl ? 'rtl' : 'ltr'}
          className="p-0 gap-0 w-[95vw] sm:max-w-[620px] overflow-hidden bg-white border border-slate-300 shadow-2xl rounded-xl [&>button]:hidden print:hidden"
        >
          <DialogTitle className="sr-only">
            {isRtl ? 'البحث الشامل والوصول السريع' : 'Recherche globale et accès rapide'}
          </DialogTitle>
          <DialogDescription className="sr-only">
            {isRtl
              ? 'ابحث في المراسلات الواردة والصادرة والموظفين أو انتقل بسرعة بين الصفحات'
              : 'Recherchez dans les courriers entrants, sortants, personnel ou accédez rapidement aux modules'}
          </DialogDescription>

          {/* Search Input Header */}
          <div className="relative flex items-center border-b border-slate-200 px-3 py-2.5 bg-slate-100">
            <Search className="h-4 w-4 text-primary shrink-0 me-2.5" />
            <Input
              id="global-search-input"
              ref={inputRef}
              type="text"
              value={searchTerm}
              onChange={(e) => {
                setSearchTerm(e.target.value);
                setActiveIndex(0);
              }}
              onKeyDown={handleInputKeyDown}
              placeholder={
                isRtl
                  ? 'ابحث برقم المراسلة، الموضوع، ب.ت.و، اسم الموظف أو صفحة...'
                  : 'Rechercher par n° courrier, objet, CIN, employé ou page...'
              }
              autoComplete="off"
              className="border-0 bg-transparent shadow-none focus-visible:ring-0 focus-visible:ring-offset-0 h-8 px-0 text-sm text-slate-950 placeholder:text-slate-600"
            />
            <div className="flex items-center gap-1.5 shrink-0 ms-2">
              {showLoading && <Loader2 className="w-4 h-4 animate-spin text-primary" />}
              {searchTerm && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchTerm('');
                    setActiveIndex(0);
                    inputRef.current?.focus();
                  }}
                  className="p-1 text-slate-600 hover:text-slate-900 rounded transition-colors"
                  aria-label={isRtl ? 'مسح البحث' : 'Effacer'}
                >
                  <X className="w-4 h-4" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="px-2 py-0.5 text-[13px] leading-tight font-mono font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-100"
              >
                ESC
              </button>
            </div>
          </div>

          {/* Search Capabilities Helper Hint */}
          <div className="border-b border-slate-200 bg-slate-100 px-3 py-1.5 flex items-center gap-2 text-[12px] text-slate-800">
            <Info className="h-3.5 w-3.5 text-primary shrink-0" />
            <span className="leading-snug">
              {isRtl
                ? 'يمكنك البحث برقم المراسلة (#2/2026)، اسم المرسل أو المرسل إليه، أو النص المستخرج من ملفات PDF الممسوحة ضوئياً.'
                : 'Recherchez par référence (#2/2026), nom d’expéditeur/destinataire, ou texte extrait d’un PDF numérisé.'}
            </span>
          </div>

          {/* Categorized Results List */}
          <div className="max-h-[430px] overflow-y-auto custom-scrollbar p-2.5 space-y-3 text-start">
            {/* 0. إجراءات سريعة (تظهر عند فتح البحث بدون نص) */}
            {showQuickActions && quickActionShortcuts.length > 0 && (
              <div>
                <div className="flex items-center justify-between px-2.5 py-1.5 text-[13px] font-bold text-primary-dark bg-blue-50 rounded-md">
                  <span className="flex items-center gap-1.5">
                    <Zap className="w-3.5 h-3.5 text-primary" />
                    {isRtl ? 'إجراءات سريعة' : 'Actions rapides'}
                  </span>
                  <Badge
                    variant="outline"
                    className="text-[12px] leading-tight px-1.5 py-0 bg-white border-blue-200 text-primary tabular-nums"
                  >
                    <bdi dir="ltr">{quickActionShortcuts.length}</bdi>
                  </Badge>
                </div>
                <div className="mt-1 grid grid-cols-1 sm:grid-cols-2 gap-1">
                  {quickActionShortcuts.map((act) => {
                    const idx = itemIndexMap.get(act.id) ?? -1;
                    const isActive = idx === activeIndex;
                    const Icon = act.icon;
                    const toneIconClass =
                      act.tone === 'primary'
                        ? 'text-primary bg-blue-100'
                        : act.tone === 'emerald'
                          ? 'text-emerald-700 bg-emerald-100'
                          : 'text-slate-700 bg-slate-100';
                    return (
                      <button
                        key={act.id}
                        ref={(el) => {
                          itemRefs.current[act.id] = el;
                        }}
                        type="button"
                        onMouseEnter={() => idx >= 0 && setActiveIndex(idx)}
                        onClick={() => handleSelect(act.url)}
                        className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-md text-start border transition-colors ${
                          isActive
                            ? 'bg-blue-50 border-primary/35'
                            : 'border-slate-300 hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex items-center gap-2 min-w-0 flex-1">
                          <span className={`inline-flex items-center justify-center w-6 h-6 rounded shrink-0 ${toneIconClass}`}>
                            <Icon className="w-3.5 h-3.5" />
                          </span>
                          <span className="text-xs font-semibold text-slate-900 truncate">
                            {isRtl ? act.labelAr : act.labelFr}
                          </span>
                        </div>
                        <CornerDownLeft
                          className={`w-3.5 h-3.5 shrink-0 ${
                            isActive ? 'text-primary' : 'text-slate-600'
                          }`}
                        />
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {showLoading && remoteCount === 0 && (
              <div className="py-5 flex items-center justify-center gap-2 text-xs text-slate-700">
                <Loader2 className="w-4 h-4 animate-spin text-primary" />
                <span>{isRtl ? 'جاري البحث في النظام...' : 'Recherche en cours...'}</span>
              </div>
            )}

            {!showLoading && debouncedQuery.length >= 2 && flatItems.length === 0 && (
              <div className="py-8 text-center space-y-1.5">
                <FileText className="w-8 h-8 text-slate-500 mx-auto" />
                <p className="text-xs font-semibold text-slate-800">
                  {isRtl ? 'لا توجد نتائج مطابقة' : 'Aucun résultat trouvé'}
                </p>
                <p className="text-[13px] text-slate-700">
                  {isRtl
                    ? `لم نتمكن من العثور على أي نتيجة تطابق"${debouncedQuery}"`
                    : `Aucune correspondance pour"${debouncedQuery}"`}
                </p>
              </div>
            )}

            {/* 1. المراسلات الواردة */}
            {results.incoming.length > 0 && (
              <div>
                <div className="flex items-center justify-between px-2.5 py-1.5 text-[13px] font-bold text-primary-dark bg-blue-50 rounded-md">
                  <span className="flex items-center gap-1.5">
                    <Inbox className="w-3.5 h-3.5 text-primary" />
                    {isRtl ? 'المراسلات الواردة' : 'Courriers entrants'}
                  </span>
                  <Badge
                    variant="outline"
                    className="text-[13px] leading-tight px-1.5 py-0 bg-white border-blue-200 text-primary tabular-nums"
                  >
                    <bdi dir="ltr">{results.incoming.length}</bdi>
                  </Badge>
                </div>
                <div className="mt-1 space-y-0.5">
                  {results.incoming.map((doc) => {
                    const key = `inc-${doc._id}`;
                    const idx = itemIndexMap.get(key) ?? -1;
                    const isActive = idx === activeIndex;
                    return (
                      <button
                        key={key}
                        ref={(el) => {
                          itemRefs.current[key] = el;
                        }}
                        type="button"
                        onMouseEnter={() => idx >= 0 && setActiveIndex(idx)}
                        onClick={() => handleSelect(`/dashboard/mail/incoming/${doc._id}`)}
                        className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-md text-start transition-colors ${
                          isActive
                            ? 'bg-blue-50 ring-1 ring-primary/30'
                            : 'hover:bg-slate-50'
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
                            <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[13px] leading-tight font-mono font-bold bg-blue-100 text-primary tabular-nums shrink-0">
                              <bdi dir="ltr">#{doc.serialNumber}/{doc.year}</bdi>
                            </span>
                            <span className="truncate">{doc.subject}</span>
                          </div>
                          {doc.correspondenceNumber && (
                            <p className="text-[13px] text-slate-700 truncate mt-0.5 tabular-nums">
                              {isRtl ? 'رقم الإرسالية: ' : 'Réf : '}
                              <bdi dir="ltr">{doc.correspondenceNumber}</bdi>
                            </p>
                          )}
                        </div>
                        <CornerDownLeft
                          className={`w-3.5 h-3.5 shrink-0 ${
                            isActive ? 'text-primary' : 'text-slate-500'
                          }`}
                        />
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* 2. المراسلات الصادرة */}
            {results.outgoing.length > 0 && (
              <div>
                <div className="flex items-center justify-between px-2.5 py-1.5 text-[13px] font-bold text-emerald-900 bg-emerald-50 rounded-md">
                  <span className="flex items-center gap-1.5">
                    <Send className="w-3.5 h-3.5 text-emerald-600" />
                    {isRtl ? 'المراسلات الصادرة' : 'Courriers sortants'}
                  </span>
                  <Badge
                    variant="outline"
                    className="text-[13px] leading-tight px-1.5 py-0 bg-white border-emerald-200 text-emerald-700 tabular-nums"
                  >
                    <bdi dir="ltr">{results.outgoing.length}</bdi>
                  </Badge>
                </div>
                <div className="mt-1 space-y-0.5">
                  {results.outgoing.map((doc) => {
                    const key = `out-${doc._id}`;
                    const idx = itemIndexMap.get(key) ?? -1;
                    const isActive = idx === activeIndex;
                    return (
                      <button
                        key={key}
                        ref={(el) => {
                          itemRefs.current[key] = el;
                        }}
                        type="button"
                        onMouseEnter={() => idx >= 0 && setActiveIndex(idx)}
                        onClick={() => handleSelect(`/dashboard/mail/outgoing/${doc._id}`)}
                        className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-md text-start transition-colors ${
                          isActive
                            ? 'bg-emerald-50 ring-1 ring-emerald-500/35'
                            : 'hover:bg-slate-50'
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
                            <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[13px] leading-tight font-mono font-bold bg-emerald-100 text-emerald-700 tabular-nums shrink-0">
                              <bdi dir="ltr">#{doc.serialNumber}/{doc.year}</bdi>
                            </span>
                            <span className="truncate">{doc.subject}</span>
                          </div>
                          {doc.typeDocument && (
                            <p className="text-[13px] text-slate-700 truncate mt-0.5">
                              {doc.typeDocument}
                            </p>
                          )}
                        </div>
                        <CornerDownLeft
                          className={`w-3.5 h-3.5 shrink-0 ${
                            isActive ? 'text-emerald-600' : 'text-slate-500'
                          }`}
                        />
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* 3. الموظفون */}
            {results.personnel.length > 0 && (
              <div>
                <div className="flex items-center justify-between px-2.5 py-1.5 text-[13px] font-bold text-purple-900 bg-purple-50/80 rounded-md">
                  <span className="flex items-center gap-1.5">
                    <UserCheck className="w-3.5 h-3.5 text-purple-600" />
                    {isRtl ? 'الموظفون' : 'Personnel RH'}
                  </span>
                  <Badge
                    variant="outline"
                    className="text-[13px] leading-tight px-1.5 py-0 bg-white border-purple-200 text-purple-700 tabular-nums"
                  >
                    <bdi dir="ltr">{results.personnel.length}</bdi>
                  </Badge>
                </div>
                <div className="mt-1 space-y-0.5">
                  {results.personnel.map((p) => {
                    const key = `pers-${p._id}`;
                    const idx = itemIndexMap.get(key) ?? -1;
                    const isActive = idx === activeIndex;
                    return (
                      <button
                        key={key}
                        ref={(el) => {
                          itemRefs.current[key] = el;
                        }}
                        type="button"
                        onMouseEnter={() => idx >= 0 && setActiveIndex(idx)}
                        onClick={() => handleSelect(`/dashboard/hr/personnel/${p._id}`)}
                        className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-md text-start transition-colors ${
                          isActive
                            ? 'bg-purple-50/90 ring-1 ring-purple-500/35'
                            : 'hover:bg-slate-50'
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-semibold text-slate-900 truncate">
                              {p.nom} {p.prenom}
                            </span>
                            {p.cin && (
                              <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[13px] leading-tight font-mono font-semibold bg-purple-100/80 text-purple-700 tabular-nums shrink-0">
                                <bdi dir="ltr">{p.cin}</bdi>
                              </span>
                            )}
                          </div>
                          {(p.poste || p.activeDepartment?.name) && (
                            <p className="text-[13px] text-slate-700 truncate mt-0.5">
                              {[p.poste, p.activeDepartment?.name].filter(Boolean).join(' · ')}
                            </p>
                          )}
                        </div>
                        <CornerDownLeft
                          className={`w-3.5 h-3.5 shrink-0 ${
                            isActive ? 'text-purple-600' : 'text-slate-500'
                          }`}
                        />
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Optional: حسابات المستخدمين */}
            {currentUser?.role === 'Admin' && results.users.length > 0 && (
              <div>
                <div className="flex items-center justify-between px-2.5 py-1.5 text-[13px] font-bold text-amber-900 bg-amber-50 rounded-md">
                  <span className="flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5 text-amber-600" />
                    {isRtl ? 'حسابات المستخدمين' : 'Comptes utilisateurs'}
                  </span>
                  <Badge
                    variant="outline"
                    className="text-[13px] leading-tight px-1.5 py-0 bg-white border-amber-200 text-amber-700 tabular-nums"
                  >
                    <bdi dir="ltr">{results.users.length}</bdi>
                  </Badge>
                </div>
                <div className="mt-1 space-y-0.5">
                  {results.users.map((u) => {
                    const key = `usr-${u._id}`;
                    const idx = itemIndexMap.get(key) ?? -1;
                    const isActive = idx === activeIndex;
                    return (
                      <button
                        key={key}
                        ref={(el) => {
                          itemRefs.current[key] = el;
                        }}
                        type="button"
                        onMouseEnter={() => idx >= 0 && setActiveIndex(idx)}
                        onClick={() => handleSelect('/dashboard/admin/users')}
                        className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-md text-start transition-colors ${
                          isActive
                            ? 'bg-amber-50 ring-1 ring-amber-500/35'
                            : 'hover:bg-slate-50'
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-semibold text-slate-900 font-mono tabular-nums">
                              <bdi dir="ltr">@{u.username}</bdi>
                            </span>
                            <Badge variant="secondary" className="text-[13px] leading-tight py-0 px-1.5 font-medium">
                              {u.role}
                            </Badge>
                          </div>
                          {u.activeDepartment?.name && (
                            <p className="text-[13px] text-slate-700 truncate mt-0.5">
                              {u.activeDepartment.name}
                            </p>
                          )}
                        </div>
                        <CornerDownLeft
                          className={`w-3.5 h-3.5 shrink-0 ${
                            isActive ? 'text-amber-600' : 'text-slate-500'
                          }`}
                        />
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* 4. الوصول السريع */}
            {filteredQuickAccess.length > 0 && (
              <div>
                <div className="flex items-center justify-between px-2.5 py-1.5 text-[13px] font-bold text-slate-800 bg-slate-100 rounded-md">
                  <span className="flex items-center gap-1.5">
                    <Compass className="w-3.5 h-3.5 text-primary" />
                    {isRtl ? 'الوصول السريع' : 'Accès rapide'}
                  </span>
                  <Badge
                    variant="outline"
                    className="text-[13px] leading-tight px-1.5 py-0 bg-white border-slate-300 text-slate-700 tabular-nums"
                  >
                    <bdi dir="ltr">{filteredQuickAccess.length}</bdi>
                  </Badge>
                </div>
                <div className="mt-1 space-y-0.5">
                  {filteredQuickAccess.map((qa) => {
                    const idx = itemIndexMap.get(qa.id) ?? -1;
                    const isActive = idx === activeIndex;
                    const Icon = qa.icon;
                    return (
                      <button
                        key={qa.id}
                        ref={(el) => {
                          itemRefs.current[qa.id] = el;
                        }}
                        type="button"
                        onMouseEnter={() => idx >= 0 && setActiveIndex(idx)}
                        onClick={() => handleSelect(qa.url)}
                        className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-md text-start transition-colors ${
                          isActive
                            ? 'bg-slate-100 ring-1 ring-primary/30'
                            : 'hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0 flex-1">
                          <Icon
                            className={`w-4 h-4 shrink-0 ${
                              isActive
                                ? 'text-primary'
                                : 'text-slate-600'
                            }`}
                          />
                          <span className="text-xs font-semibold text-slate-800 truncate">
                            {isRtl ? qa.labelAr : qa.labelFr}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="text-[13px] leading-tight font-medium px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-300 tabular-nums">
                            {isRtl ? qa.badgeAr : qa.badgeFr}
                          </span>
                          <CornerDownLeft
                            className={`w-3.5 h-3.5 ${
                              isActive ? 'text-primary' : 'text-slate-500'
                            }`}
                          />
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Keyboard Navigation Footer */}
          <div className="border-t border-slate-200 bg-slate-100 px-3 py-2 flex items-center justify-between text-[13px] text-slate-700">
            <div className="flex items-center gap-3">
              <span className="inline-flex items-center gap-1">
                <kbd dir="ltr" className="px-1.5 py-0.5 font-mono text-[13px] leading-none bg-white border border-slate-300 rounded">
                  ↑↓
                </kbd>
                <span>{isRtl ? 'للتنقل' : 'Naviguer'}</span>
              </span>
              <span className="inline-flex items-center gap-1">
                <kbd dir="ltr" className="px-1.5 py-0.5 font-mono text-[13px] leading-none bg-white border border-slate-300 rounded">
                  Enter
                </kbd>
                <span>{isRtl ? 'للفتح' : 'Ouvrir'}</span>
              </span>
            </div>
            <span className="hidden sm:inline">
              {isRtl ? 'اكتب حرفين على الأقل للبحث في السجلات' : 'Tapez au moins 2 caractères pour rechercher'}
            </span>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default GlobalSearch;
