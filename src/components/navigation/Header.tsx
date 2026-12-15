
import React from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useSidebar } from '@/contexts/SidebarContext';
import { useLanguage } from '@/contexts/LanguageProvider';
import { useQuery } from '@tanstack/react-query';
import { getUnreadCount } from '@/services/messageService';
import { getMyProfile } from '@/services/hr/personnelApi';
import PersonnelAvatar from '@/components/hr/PersonnelAvatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  MessageSquare,
  User,
  Menu,
  LogOut,
  FileText,
  Users,
  Settings,
  Network,
  ChevronDown,
  Key,
  Building2,
  History,
  BookOpen,
  Contrast,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import NotificationBell from '@/components/notifications/NotificationBell';
import { useSetupStatus } from '@/hooks/useSetupStatus';
import LanguageSwitcher from '@/components/common/LanguageSwitcher';
import GlobalSearch from '@/components/navigation/GlobalSearch';
import { resolveSafeLogoUrl } from '@/utils/logoUrl';

const Header = () => {
  const { currentUser, logout } = useAuth();
  const { toggle } = useSidebar();
  const { t, language } = useLanguage();
  const navigate = useNavigate();
  const { nomAdmin, settings: orgSettings } = useSetupStatus();
  const isRTL = language !== 'fr';
  const safeLogoUrl = React.useMemo(
    () => resolveSafeLogoUrl(orgSettings?.logoAdministration),
    [orgSettings?.logoAdministration]
  );
  const [logoLoadError, setLogoLoadError] = React.useState(false);
  const [highContrast, setHighContrast] = React.useState<boolean>(() => {
    try {
      return localStorage.getItem('dms_high_contrast') === 'true';
    } catch {
      return false;
    }
  });

  React.useEffect(() => {
    document.documentElement.classList.toggle('high-contrast', highContrast);
    try {
      localStorage.setItem('dms_high_contrast', String(highContrast));
    } catch {
      // ignore storage errors
    }
  }, [highContrast]);

  React.useEffect(() => {
    setLogoLoadError(false);
  }, [safeLogoUrl]);

  // Charger la fiche Personnel liée via React Query
  const { data: myProfile } = useQuery({
    queryKey: ['hr', 'my-profile'],
    queryFn: getMyProfile,
    enabled: !!currentUser,
    staleTime: 1000 * 60 * 5, // 5 minutes
    retry: false, // Ne pas insister si pas de fiche Personnel (ex: admin système)
    refetchOnWindowFocus: false,
  });

  // Fetch unread message count
  const { data: unreadData } = useQuery({
    queryKey: ['unread-messages-count'],
    queryFn: getUnreadCount,
    enabled: !!currentUser,
    refetchInterval: 60000, // Refetch every 60 seconds
    staleTime: 0, // Always consider data stale to ensure fresh counts
  });

  const unreadCount = unreadData?.count || 0;

  const handleNotificationClick = () => {
    navigate('/dashboard/messages');
  };

  if (!currentUser) return null;

  // Priorité 1 : photo du compte User (mise à jour immédiate), Priorité 2 : photo fiche Personnel
  const photoSource = currentUser?.photo || myProfile?.photo;

  return (
    <header className="sticky top-0 z-30 shrink-0 flex justify-between items-center h-16 px-3 sm:px-4 md:px-6 bg-white border-b border-slate-300 shadow-sm select-none gap-2 min-w-0 w-full transition-colors duration-200 print:hidden">
      {/* Branding à DROITE (RTL: premier élément) */}
      <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1 sm:flex-initial sm:max-w-[240px] lg:max-w-[300px] xl:max-w-sm">
        <Button 
          variant="ghost" 
          size="icon" 
          onClick={toggle}
          title={t('header.toggleSidebar')}
          aria-label={t('header.toggleSidebar') || t('header.sidebarFallback')}
          className="h-10 w-10 sm:min-w-[44px] sm:min-h-[44px] shrink-0 text-slate-800 hover:text-slate-950 hover:bg-slate-100 rounded-lg transition-colors duration-200"
        >
          <Menu className="h-5 w-5" />
        </Button>

        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          <div className="hidden lg:flex w-9 h-9 items-center justify-center bg-primary-light text-primary border border-blue-300 rounded-lg shrink-0 overflow-hidden">
            {safeLogoUrl && !logoLoadError ? (
              <img
                src={safeLogoUrl}
                alt={nomAdmin || t('header.title')}
                onError={() => setLogoLoadError(true)}
                className="w-full h-full object-contain p-1"
              />
            ) : (
              <FileText className="h-5 w-5" />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <h1 className="text-sm sm:text-base md:text-lg font-bold text-primary leading-tight truncate">
              {nomAdmin || t('header.title')}
            </h1>
            <p className="hidden md:block text-xs text-slate-800 truncate">
              {currentUser.role === 'AdminDepartment' && currentUser.activeDepartment
                ? currentUser.activeDepartment.name
                : t('header.subtitle')}
            </p>
          </div>
        </div>
      </div>

      {/* Recherche globale multi-modules (Centré) */}
      <div className="hidden sm:block flex-1 max-w-md mx-2 lg:mx-6 min-w-0">
        <GlobalSearch />
      </div>

      {/* Actions & Profil à GAUCHE */}
      <div className="flex items-center gap-2 sm:gap-3 shrink-0">
        {/* Utility Controls Cluster */}
        <div className="flex items-center gap-1.5 sm:gap-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setHighContrast((prev) => !prev)}
            aria-pressed={highContrast}
            aria-label={t('header.highContrast')}
            title={t('header.highContrast')}
            className={`h-9 sm:h-10 px-2.5 flex items-center gap-1.5 text-xs sm:text-sm font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 border ${
              highContrast
                ? 'bg-slate-950 text-white border-slate-950 hover:bg-slate-900 hover:text-white'
                : 'text-slate-800 border-transparent hover:text-primary hover:bg-slate-100'
            }`}
          >
            <Contrast className="w-4 h-4 shrink-0" />
            <span className="hidden md:inline">{t('header.highContrast')}</span>
          </Button>
          <LanguageSwitcher />
          <NotificationBell />

          <div className="relative">
            <Button 
              variant="ghost" 
              size="icon" 
              onClick={handleNotificationClick}
              title={t('header.unreadMessagesCount')}
              aria-label={t('header.unreadMessagesCount')}
              className="h-9 w-9 sm:h-10 sm:w-10 text-slate-800 hover:text-primary hover:bg-slate-100 rounded-lg relative transition-colors duration-200 flex items-center justify-center"
            >
              <MessageSquare className="h-4 w-4 sm:h-5 sm:w-5" />
              {unreadCount > 0 && (
                <span className="absolute -top-0.5 -end-0.5 min-w-[18px] h-[18px] bg-primary text-white text-[12px] font-bold rounded-full flex items-center justify-center border-2 border-white px-1 leading-none tabular-nums">
                  <bdi dir="ltr">{unreadCount > 9 ? '9+' : unreadCount}</bdi>
                </span>
              )}
            </Button>
          </div>
        </div>

        {/* PROFIL UTILISATEUR (à gauche) */}
        <div className="border-s border-slate-300 ps-2 sm:ps-3">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button 
                aria-label={t('header.userMenu')}
                className="flex items-center min-h-[40px] gap-2 bg-white hover:bg-slate-200 border border-slate-300 rounded-lg p-1 lg:px-2.5 lg:py-1 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-primary focus-visible:ring-offset-2 shadow-2xs"
              >
                <PersonnelAvatar
                  photo={photoSource}
                  nom={myProfile?.nom}
                  prenom={myProfile?.prenom}
                  username={currentUser.username}
                  size="md"
                  className="w-8 h-8 sm:w-9 sm:h-9 rounded-full border border-slate-300 shrink-0"
                />
                <div className="hidden lg:block text-start max-w-[140px] min-w-0">
                  <p className="text-sm font-bold text-slate-950 leading-tight truncate">
                    {currentUser.username}
                  </p>
                  <p className="text-xs text-slate-800 leading-tight mt-0.5 truncate">
                    {t(`roles.${currentUser.role}`)}
                  </p>
                </div>
                <ChevronDown className="hidden lg:block h-4 w-4 text-slate-800 shrink-0" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-60 text-start">
              <DropdownMenuItem onClick={() => navigate('/dashboard/profile/my-profile')} className="cursor-pointer">
                <User className="w-4 h-4 ms-2" />
                <span>{t('header.myProfile')}</span>
              </DropdownMenuItem>

              <DropdownMenuItem
                onClick={() => navigate('/dashboard/profile/my-profile?action=change-password')}
                className="cursor-pointer"
              >
                <Key className="w-4 h-4 ms-2" />
                <span>{isRTL ? 'كلمة المرور والأمان' : 'Mot de passe & sécurité'}</span>
              </DropdownMenuItem>

              {currentUser.role !== 'Admin' && (
                <DropdownMenuItem onClick={() => navigate('/dashboard/organization/chart')} className="cursor-pointer">
                  <Network className="w-4 h-4 ms-2" />
                  <span>{t('header.organizationChart')}</span>
                </DropdownMenuItem>
              )}

              {(currentUser.role === 'Admin' || currentUser.role === 'Director' || currentUser.role === 'Directeur') && (
                <>
                  <DropdownMenuSeparator />
                  {currentUser.role === 'Admin' && (
                    <DropdownMenuItem onClick={() => navigate('/dashboard/admin/users')} className="cursor-pointer">
                      <Users className="w-4 h-4 ms-2" />
                      <span>{t('sidebar.users')}</span>
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuItem onClick={() => navigate('/dashboard/admin/departments')} className="cursor-pointer">
                    <Building2 className="w-4 h-4 ms-2" />
                    <span>{t('sidebar.departments')}</span>
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => navigate('/dashboard/admin/audit-trail')} className="cursor-pointer">
                    <History className="w-4 h-4 ms-2" />
                    <span>{t('sidebar.auditTrail')}</span>
                  </DropdownMenuItem>
                  {currentUser.role === 'Admin' && (
                    <DropdownMenuItem
                      onClick={() => navigate('/dashboard/admin/settings')}
                      className="cursor-pointer"
                    >
                      <Settings className="w-4 h-4 ms-2" />
                      <span>{isRTL ? 'إعدادات النظام' : 'Paramètres système'}</span>
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuItem onClick={() => navigate('/dashboard/admin/guide')} className="cursor-pointer">
                    <BookOpen className="w-4 h-4 ms-2" />
                    <span>{t('sidebar.setupGuide')}</span>
                  </DropdownMenuItem>
                </>
              )}

              <DropdownMenuSeparator />

              <DropdownMenuItem 
                onClick={logout} 
                className="cursor-pointer text-red-600 hover:text-red-700 hover:bg-red-50 focus:text-red-700 focus:bg-red-50"
              >
                <LogOut className="w-4 h-4 ms-2" />
                <span>{t('header.logout')}</span>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    </header>
  );
};

export default Header;
