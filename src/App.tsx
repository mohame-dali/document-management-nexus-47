
import { Suspense } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, useLocation, useParams } from 'react-router-dom';
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { Toaster } from '@/components/ui/sonner';
import { DndProvider } from 'react-dnd';
import { HTML5Backend } from 'react-dnd-html5-backend';

import { AuthProvider, useAuth } from './contexts/AuthContext';
import { LanguageProvider } from './contexts/LanguageProvider';
import { DepartmentProvider } from './components/department/DepartmentContext';
import ProtectedRoute from './components/ProtectedRoute';
import { getOrganizationSettings } from './services/hr/personnelApi';
import { isRHDeptMeta } from './utils/attendanceScope';
import DashboardLayout from './components/layouts/DashboardLayout';
import {
  MailHubLayout,
  HRHubLayout,
  OrganizationHubLayout,
  ProfileHubLayout,
  AdminHubLayout,
} from './components/layouts/HubLayouts';
import { ENABLE_REDIRECTS } from './config/routeRedirects';

// Lazy load components
import LandingPage from './pages/LandingPage';
import LoginPage from './pages/LoginPage';
import DashboardPage from './pages/DashboardPage';
import DepartmentsPage from './pages/DepartmentsPage';
import CreateDepartment from './pages/departments/CreateDepartment';
import EditDepartment from './pages/departments/EditDepartment';
import UsersPage from './pages/UsersPage';
import CreateUser from './pages/users/CreateUser';
import EditUser from './pages/users/EditUser';
import IncomingDocumentsPage from './pages/documents/IncomingDocumentsPage';
import OutgoingDocumentsPage from './pages/documents/OutgoingDocumentsPage';
import CreateIncomingDocument from './pages/documents/CreateIncomingDocument';
import CreateOutgoingDocument from './pages/documents/CreateOutgoingDocument';
import ViewIncomingDocument from './pages/documents/ViewIncomingDocument';
import ViewOutgoingDocument from './pages/documents/ViewOutgoingDocument';
import EditIncomingDocument from './pages/documents/EditIncomingDocument';
import EditOutgoingDocument from './pages/documents/EditOutgoingDocument';
import ScanDocumentPage from './pages/documents/ScanDocumentPage';
import ErrorBoundary from './components/common/ErrorBoundary';
import FoldersPage from './pages/folders/FolderManagementPage';
import MessagesPage from './pages/messages/MessagesPage';
import AdvancedSearchPage from './pages/AdvancedSearchPage';
import DocumentOptionsPage from './pages/documents/DocumentOptionsPage';
import NotFound from './pages/NotFound';
import ForbiddenPage from './pages/ForbiddenPage';
import TemplatesPage from './pages/templates/TemplatesPage';
import AuditTrailPage from './pages/audit/AuditTrailPage';
import SettingsPage from './pages/settings/SettingsPage';
import MessageRetentionPage from './pages/settings/MessageRetentionPage';
import BackupSettingsPage from './pages/settings/BackupSettingsPage';
import PersonnelListPage from './pages/hr/PersonnelListPage';
import PersonnelFormPage from './pages/hr/PersonnelFormPage';
import PersonnelDetailPage from './pages/hr/PersonnelDetailPage';
import EmployeeAnnualCalendarPage from './pages/hr/EmployeeAnnualCalendarPage';
import MyProfilePage from './pages/hr/MyProfilePage';
import LeaveReasonsManagementPage from './pages/hr/LeaveReasonsManagementPage';
import AttendancePage from './pages/hr/AttendancePage';
import MonthlyAttendanceReport from './pages/hr/MonthlyAttendanceReport';
import AttendanceDeclarationsPage from './pages/hr/AttendanceDeclarationsPage';
import MyAttendanceCalendarPage from './pages/hr/MyAttendanceCalendarPage';
import AllPersonnelSituationPage from './pages/hr/AllPersonnelSituationPage';
import RHStagesPage from './pages/hr/RHStagesPage';
import OrganizationChartPage from './pages/organization/OrganizationChartPage';
import AccessMigrationPage from './pages/organization/AccessMigrationPage';
import TrashPage from './pages/trash/TrashPage';
import SetupWizardPage from './pages/setup/SetupWizardPage';
import InstallationGuidePage from './pages/guide/InstallationGuidePage';
import KeyboardShortcuts from './components/common/KeyboardShortcuts';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Réduit de 5min à 30sec — données plus fraîches
      staleTime: 30 * 1000,

      // Cache 5 minutes après dernier usage
      gcTime: 5 * 60 * 1000,

      // Refetch au retour sur l'onglet navigateur
      refetchOnWindowFocus: true,

      // Refetch quand la connexion réseau revient
      refetchOnReconnect: true,

      // Refetch au montage du composant
      refetchOnMount: 'always',

      // Conserver la logique retry existante avec 429, 401 et 503 (pas de retry en boucle si BD hors ligne)
      retry: (failureCount, error: unknown) => {
        const status = (error as { response?: { status?: number } })?.response?.status;
        if (status === 429 || status === 401 || status === 503) return false;
        return failureCount < 2;
      },

      // Backoff exponentiel entre retries
      retryDelay: (attemptIndex) => Math.min(1000 * 2 ** attemptIndex, 30000),
    },
    mutations: {
      retry: 0,
    },
  },
});

/** Helper pour les redirections rétrocompatibles conservant l'ID */
const RedirectWithId = ({ toPrefix, suffix = '' }: { toPrefix: string; suffix?: string }) => {
  const { id } = useParams<{ id: string }>();
  return <Navigate to={`${toPrefix}/${id || ''}${suffix ? `/${suffix}` : ''}`} replace />;
};

/** Garde RH : Admin, Director, ou AdminDepartment rattaché au département RH */
const HRProtectedRoute = ({ children }: { children: React.ReactNode }) => {
  const { currentUser, loading } = useAuth();
  const isDeptAdmin = currentUser?.role === 'AdminDepartment';

  const { data: orgSettings, isLoading: orgLoading } = useQuery({
    queryKey: ['organization-settings'],
    queryFn: getOrganizationSettings,
    staleTime: 5 * 60 * 1000,
    enabled: Boolean(isDeptAdmin),
  });

  if (loading || (isDeptAdmin && orgLoading)) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-primary"></div>
      </div>
    );
  }

  if (!currentUser) {
    return <Navigate to="/" replace />;
  }

  if (['Admin', 'Director', 'Directeur'].includes(String(currentUser.role || ''))) {
    return <>{children}</>;
  }

  if (currentUser.role === 'AdminDepartment') {
    const rhDepartmentId =
      typeof orgSettings?.rhDepartmentId === 'object' && orgSettings?.rhDepartmentId !== null
        ? (orgSettings.rhDepartmentId as { _id?: string })._id
        : orgSettings?.rhDepartmentId;
    const userActiveDeptId =
      typeof currentUser.activeDepartment === 'object' && currentUser.activeDepartment !== null
        ? currentUser.activeDepartment._id
        : currentUser.activeDepartment;
    const activeDeptObj =
      typeof currentUser.activeDepartment === 'object' && currentUser.activeDepartment !== null
        ? currentUser.activeDepartment
        : null;

    if (
      (Boolean(rhDepartmentId) &&
        Boolean(userActiveDeptId) &&
        String(userActiveDeptId) === String(rhDepartmentId)) ||
      (activeDeptObj && isRHDeptMeta(activeDeptObj))
    ) {
      return <>{children}</>;
    }

    return <Navigate to="/dashboard/mail/incoming" replace />;
  }

  return <Navigate to="/403" replace />;
};

/** Garde Hub Administration : Admin/Director complets, Bureau d'Ordre (/admin/document-options*) */
const AdminHubProtectedRoute = ({ children }: { children: React.ReactNode }) => {
  const { currentUser, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-primary"></div>
      </div>
    );
  }

  if (!currentUser) {
    return <Navigate to="/" replace />;
  }

  const role = String(currentUser.role || '');
  if (['Admin', 'Director', 'Directeur'].includes(role)) {
    return <>{children}</>;
  }

  if (role === 'AdminTuningDesk') {
    if (location.pathname.startsWith('/dashboard/admin/document-options')) {
      return <>{children}</>;
    }
    return <Navigate to="/403" replace />;
  }

  return <Navigate to="/403" replace />;
};

/** Redirection par défaut de l'index /dashboard/admin selon le rôle autorisé */
const AdminHubIndexRedirect = () => {
  const { currentUser } = useAuth();
  const role = String(currentUser?.role || '');
  if (role === 'Admin') {
    return <Navigate to="/dashboard/admin/users" replace />;
  }
  if (role === 'AdminTuningDesk') {
    return <Navigate to="/dashboard/admin/document-options" replace />;
  }
  return <Navigate to="/dashboard/admin/departments" replace />;
};

/** Bloque l'accès de l'Admin système aux écrans métier (Modèles, Organigramme, Options de documents) */
const NonAdminRoute = ({
  children,
  allowedRoles,
}: {
  children: React.ReactNode;
  allowedRoles?: string[];
}) => {
  const { currentUser, loading } = useAuth();

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-primary"></div>
      </div>
    );
  }

  if (!currentUser) {
    return <Navigate to="/" replace />;
  }

  const role = String(currentUser.role || '');
  if (role === 'Admin') {
    return <Navigate to="/dashboard/admin/users" replace />;
  }

  if (allowedRoles && allowedRoles.length > 0 && !allowedRoles.includes(role)) {
    return <Navigate to="/403" replace />;
  }

  return <>{children}</>;
};

/** Redirection par défaut de l'index /dashboard/organization */
const OrganizationHubIndexRedirect = () => {
  const { currentUser } = useAuth();
  if (currentUser?.role === 'Admin') {
    return <Navigate to="/dashboard/admin/users" replace />;
  }
  return <Navigate to="/dashboard/organization/templates" replace />;
};

function App() {
  return (
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <DndProvider backend={HTML5Backend}>
          <Router>
            <LanguageProvider>
              <AuthProvider>
                <DepartmentProvider>
                  <KeyboardShortcuts />
                  <div className="min-h-screen bg-background">
                    <Suspense fallback={
                      <div className="flex items-center justify-center min-h-screen">
                        <div className="animate-spin rounded-full h-32 w-32 border-b-2 border-primary"></div>
                      </div>
                    }>
                      <Routes>
                        {/* Landing page as default */}
                        <Route path="/" element={<LandingPage />} />
                        <Route path="/login" element={<LoginPage />} />
                        <Route path="/scan" element={<Navigate to="/dashboard/scan" replace />} />
                        
                        {/* Setup Wizard route - Admin only */}
                        <Route path="/setup" element={
                          <ProtectedRoute allowedRoles={['Admin']}>
                            <SetupWizardPage />
                          </ProtectedRoute>
                        } />
                        
                        <Route path="/dashboard" element={
                          <ProtectedRoute>
                            <DashboardLayout />
                          </ProtectedRoute>
                        }>
                          <Route index element={
                            <ProtectedRoute requireExecutiveDashboard redirectTo="/dashboard/mail/incoming">
                              <DashboardPage />
                            </ProtectedRoute>
                          } />
                          
                          {/* Route Scanner */}
                          <Route path="scan" element={
                            <ProtectedRoute allowedRoles={['Admin', 'AdminTuningDesk']}>
                              <ScanDocumentPage />
                            </ProtectedRoute>
                          } />
                        
                        {/* ======================================================== */}
                        {/* NOUVELLES ROUTES HUBS (Architecture Gmail à 5 Hubs)     */}
                        {/* ======================================================== */}

                        {/* Hub 1 : البريد والمستندات (Courrier & Documents - 4 onglets) */}
                        <Route path="mail" element={<MailHubLayout />}>
                          <Route index element={<Navigate to="/dashboard/mail/incoming" replace />} />
                          <Route path="incoming" element={<IncomingDocumentsPage />} />
                          <Route path="incoming/create" element={
                            <ProtectedRoute allowedRoles={['Admin', 'AdminTuningDesk']}>
                              <CreateIncomingDocument />
                            </ProtectedRoute>
                          } />
                          <Route path="incoming/:id" element={<ViewIncomingDocument />} />
                          <Route path="incoming/:id/edit" element={
                            <ProtectedRoute allowedRoles={['Admin', 'AdminTuningDesk']}>
                              <EditIncomingDocument />
                            </ProtectedRoute>
                          } />
                          <Route path="outgoing" element={<OutgoingDocumentsPage />} />
                          <Route path="outgoing/create" element={
                            <ProtectedRoute allowedRoles={['Admin', 'AdminTuningDesk']}>
                              <CreateOutgoingDocument />
                            </ProtectedRoute>
                          } />
                          <Route path="outgoing/:id" element={<ViewOutgoingDocument />} />
                          <Route path="outgoing/:id/edit" element={
                            <ProtectedRoute allowedRoles={['Admin', 'AdminTuningDesk']}>
                              <EditOutgoingDocument />
                            </ProtectedRoute>
                          } />
                          <Route path="folders" element={<Navigate to="/dashboard/folders" replace />} />
                          <Route path="search" element={<AdvancedSearchPage />} />
                        </Route>

                        {/* Hub 2 : الموارد البشرية (Ressources Humaines - 7 onglets) */}
                        <Route path="hr" element={
                          <HRProtectedRoute>
                            <HRHubLayout />
                          </HRProtectedRoute>
                        }>
                          <Route index element={<Navigate to="/dashboard/hr/personnel" replace />} />
                          <Route path="personnel" element={<PersonnelListPage />} />
                          <Route path="personnel/new" element={
                            <ProtectedRoute allowedRoles={['Admin', 'AdminDepartment']}>
                              <PersonnelFormPage />
                            </ProtectedRoute>
                          } />
                          <Route path="personnel/create" element={
                            <ProtectedRoute allowedRoles={['Admin', 'AdminDepartment']}>
                              <PersonnelFormPage />
                            </ProtectedRoute>
                          } />
                          <Route path="personnel/:id" element={<PersonnelDetailPage />} />
                          <Route path="personnel/:id/calendar" element={<EmployeeAnnualCalendarPage />} />
                          <Route path="personnel/:id/edit" element={
                            <ProtectedRoute allowedRoles={['Admin', 'AdminDepartment']}>
                              <PersonnelFormPage />
                            </ProtectedRoute>
                          } />
                          <Route path="attendance" element={<AttendancePage />} />
                          <Route path="attendance/report" element={<MonthlyAttendanceReport />} />
                          <Route path="all-personnel-situation" element={<AllPersonnelSituationPage />} />
                          <Route path="situation" element={<AllPersonnelSituationPage />} />
                          <Route path="attendance-declarations" element={<AttendanceDeclarationsPage />} />
                          <Route path="declarations" element={<AttendanceDeclarationsPage />} />
                          <Route path="leave-reasons" element={<LeaveReasonsManagementPage />} />
                          <Route path="stages" element={<RHStagesPage />} />
                        </Route>

                        {/* Hub 3 : الإدارة والنماذج (Administration & Modèles) */}
                        <Route path="organization" element={<OrganizationHubLayout />}>
                          <Route index element={<OrganizationHubIndexRedirect />} />
                          <Route path="templates" element={
                            <NonAdminRoute>
                              <TemplatesPage />
                            </NonAdminRoute>
                          } />
                          <Route path="chart" element={
                            <NonAdminRoute>
                              <OrganizationChartPage />
                            </NonAdminRoute>
                          } />
                          <Route path="settings" element={
                            <ProtectedRoute allowedRoles={['Admin']}>
                              <SettingsPage />
                            </ProtectedRoute>
                          } />
                          <Route path="document-options" element={
                            <NonAdminRoute allowedRoles={['AdminTuningDesk']}>
                              <DocumentOptionsPage />
                            </NonAdminRoute>
                          } />
                          <Route path="access-migration" element={
                            <ProtectedRoute allowedRoles={['Admin']}>
                              <AccessMigrationPage />
                            </ProtectedRoute>
                          } />
                        </Route>

                        {/* Redirections rétrocompatibles de l'ancien Hub الأدوات */}
                        <Route path="tools">
                          <Route index element={<Navigate to="/dashboard/organization/templates" replace />} />
                          <Route path="templates" element={<Navigate to="/dashboard/organization/templates" replace />} />
                          <Route path="document-options" element={<Navigate to="/dashboard/organization/document-options" replace />} />
                        </Route>

                        {/* Hub 4 : الملف والحضور (Profil & Présence - 2 onglets) */}
                        <Route path="profile" element={<ProfileHubLayout />}>
                          <Route index element={<Navigate to="/dashboard/profile/my-profile" replace />} />
                          <Route path="my-profile" element={<MyProfilePage />} />
                          <Route path="my-attendance" element={<MyAttendanceCalendarPage />} />
                        </Route>

                        {/* Redirection rétrocompatible Organigramme (/dashboard/admin/organization-chart -> /dashboard/organization/chart) */}
                        <Route
                          path="admin/organization-chart"
                          element={<Navigate to="/dashboard/organization/chart" replace />}
                        />

                        {/* Hub 5 : الإدارة (Administration - onglets complets) */}
                        <Route path="admin" element={
                          <AdminHubProtectedRoute>
                            <AdminHubLayout />
                          </AdminHubProtectedRoute>
                        }>
                          <Route index element={<AdminHubIndexRedirect />} />
                          <Route path="users" element={
                            <ProtectedRoute allowedRoles={['Admin']}>
                              <UsersPage />
                            </ProtectedRoute>
                          } />
                          <Route path="users/create" element={
                            <ProtectedRoute allowedRoles={['Admin']}>
                              <CreateUser />
                            </ProtectedRoute>
                          } />
                          <Route path="users/edit/:id" element={
                            <ProtectedRoute allowedRoles={['Admin']}>
                              <EditUser />
                            </ProtectedRoute>
                          } />
                          <Route path="departments" element={
                            <ProtectedRoute allowedRoles={['Admin', 'Director']}>
                              <DepartmentsPage />
                            </ProtectedRoute>
                          } />
                          <Route path="departments/create" element={
                            <ProtectedRoute allowedRoles={['Admin']}>
                              <CreateDepartment />
                            </ProtectedRoute>
                          } />
                          <Route path="departments/edit/:id" element={
                            <ProtectedRoute allowedRoles={['Admin']}>
                              <EditDepartment />
                            </ProtectedRoute>
                          } />
                          <Route path="audit-trail" element={
                            <ProtectedRoute allowedRoles={['Admin', 'Director']}>
                              <AuditTrailPage />
                            </ProtectedRoute>
                          } />
                          <Route path="document-options" element={
                            <NonAdminRoute allowedRoles={['AdminTuningDesk']}>
                              <DocumentOptionsPage />
                            </NonAdminRoute>
                          } />
                          <Route path="settings" element={
                            <ProtectedRoute allowedRoles={['Admin']}>
                              <SettingsPage />
                            </ProtectedRoute>
                          } />
                          <Route path="settings/message-retention" element={
                            <ProtectedRoute allowedRoles={['Admin']}>
                              <MessageRetentionPage />
                            </ProtectedRoute>
                          } />
                          <Route path="settings/backup" element={
                            <ProtectedRoute allowedRoles={['Admin']}>
                              <BackupSettingsPage />
                            </ProtectedRoute>
                          } />
                          <Route path="guide" element={
                            <ProtectedRoute allowedRoles={['Admin', 'Director']}>
                              <InstallationGuidePage />
                            </ProtectedRoute>
                          } />
                        </Route>

                        {/* Restricted admin-department route (redirects non-executives to mail, executives to /dashboard) */}
                        <Route path="admin-department" element={
                          <ProtectedRoute requireExecutiveDashboard redirectTo="/dashboard/mail/incoming">
                            <Navigate to="/dashboard" replace />
                          </ProtectedRoute>
                        } />
                        
                        {/* ======================================================== */}
                        {/* ROUTES ANCIENNES (Conservées pour rétrocompatibilité)    */}
                        {/* ======================================================== */}

                        {/* Audit Trail route */}
                        <Route path="audit-trail" element={
                          ENABLE_REDIRECTS ? (
                            <Navigate to="/dashboard/admin/audit-trail" replace />
                          ) : (
                            <ProtectedRoute allowedRoles={['Admin', 'Director']}>
                              <AuditTrailPage />
                            </ProtectedRoute>
                          )
                        } />
                        
                        {/* Department routes */}
                        <Route path="departments" element={
                          ENABLE_REDIRECTS ? (
                            <Navigate to="/dashboard/admin/departments" replace />
                          ) : (
                            <ProtectedRoute allowedRoles={['Admin', 'Director']}>
                              <DepartmentsPage />
                            </ProtectedRoute>
                          )
                        } />
                        <Route path="departments/create" element={
                          ENABLE_REDIRECTS ? (
                            <Navigate to="/dashboard/admin/departments/create" replace />
                          ) : (
                            <ProtectedRoute allowedRoles={['Admin']}>
                              <CreateDepartment />
                            </ProtectedRoute>
                          )
                        } />
                        <Route path="departments/edit/:id" element={
                          ENABLE_REDIRECTS ? (
                            <RedirectWithId toPrefix="/dashboard/admin/departments/edit" />
                          ) : (
                            <ProtectedRoute allowedRoles={['Admin']}>
                              <EditDepartment />
                            </ProtectedRoute>
                          )
                        } />
                        
                        {/* User routes */}
                        <Route path="users" element={
                          ENABLE_REDIRECTS ? (
                            <Navigate to="/dashboard/admin/users" replace />
                          ) : (
                            <ProtectedRoute allowedRoles={['Admin']}>
                              <UsersPage />
                            </ProtectedRoute>
                          )
                        } />
                        <Route path="users/create" element={
                          ENABLE_REDIRECTS ? (
                            <Navigate to="/dashboard/admin/users/create" replace />
                          ) : (
                            <ProtectedRoute allowedRoles={['Admin']}>
                              <CreateUser />
                            </ProtectedRoute>
                          )
                        } />
                        <Route path="users/edit/:id" element={
                          ENABLE_REDIRECTS ? (
                            <RedirectWithId toPrefix="/dashboard/admin/users/edit" />
                          ) : (
                            <ProtectedRoute allowedRoles={['Admin']}>
                              <EditUser />
                            </ProtectedRoute>
                          )
                        } />
                        
                        {/* Document routes */}
                        <Route path="incoming-documents" element={
                          ENABLE_REDIRECTS ? (
                            <Navigate to="/dashboard/mail/incoming" replace />
                          ) : (
                            <ProtectedRoute>
                              <IncomingDocumentsPage />
                            </ProtectedRoute>
                          )
                        } />
                        <Route path="incoming-documents/create" element={
                          ENABLE_REDIRECTS ? (
                            <Navigate to="/dashboard/mail/incoming/create" replace />
                          ) : (
                            <ProtectedRoute allowedRoles={['Admin', 'AdminTuningDesk']}>
                              <CreateIncomingDocument />
                            </ProtectedRoute>
                          )
                        } />
                        <Route path="incoming-documents/:id" element={
                          ENABLE_REDIRECTS ? (
                            <RedirectWithId toPrefix="/dashboard/mail/incoming" />
                          ) : (
                            <ProtectedRoute>
                              <ViewIncomingDocument />
                            </ProtectedRoute>
                          )
                        } />
                        <Route path="incoming-documents/:id/edit" element={
                          ENABLE_REDIRECTS ? (
                            <RedirectWithId toPrefix="/dashboard/mail/incoming" suffix="edit" />
                          ) : (
                            <ProtectedRoute allowedRoles={['Admin', 'AdminTuningDesk']}>
                              <EditIncomingDocument />
                            </ProtectedRoute>
                          )
                        } />
                        <Route path="outgoing-documents" element={
                          ENABLE_REDIRECTS ? (
                            <Navigate to="/dashboard/mail/outgoing" replace />
                          ) : (
                            <ProtectedRoute>
                              <OutgoingDocumentsPage />
                            </ProtectedRoute>
                          )
                        } />
                        <Route path="outgoing-documents/create" element={
                          ENABLE_REDIRECTS ? (
                            <Navigate to="/dashboard/mail/outgoing/create" replace />
                          ) : (
                            <ProtectedRoute allowedRoles={['Admin', 'AdminTuningDesk']}>
                              <CreateOutgoingDocument />
                            </ProtectedRoute>
                          )
                        } />
                        <Route path="outgoing-documents/:id" element={
                          ENABLE_REDIRECTS ? (
                            <RedirectWithId toPrefix="/dashboard/mail/outgoing" />
                          ) : (
                            <ProtectedRoute>
                              <ViewOutgoingDocument />
                            </ProtectedRoute>
                          )
                        } />
                        <Route path="outgoing-documents/:id/edit" element={
                          ENABLE_REDIRECTS ? (
                            <RedirectWithId toPrefix="/dashboard/mail/outgoing" suffix="edit" />
                          ) : (
                            <ProtectedRoute allowedRoles={['Admin', 'AdminTuningDesk']}>
                              <EditOutgoingDocument />
                            </ProtectedRoute>
                          )
                        } />
                        
                        {/* Document Options route */}
                        <Route path="document-options" element={
                          ENABLE_REDIRECTS ? (
                            <Navigate to="/dashboard/organization/document-options" replace />
                          ) : (
                            <NonAdminRoute allowedRoles={['AdminTuningDesk']}>
                              <DocumentOptionsPage />
                            </NonAdminRoute>
                          )
                        } />
                        
                        {/* Templates route */}
                        <Route path="templates" element={
                          ENABLE_REDIRECTS ? (
                            <Navigate to="/dashboard/organization/templates" replace />
                          ) : (
                            <NonAdminRoute>
                              <TemplatesPage />
                            </NonAdminRoute>
                          )
                        } />
                        
                        {/* Folder routes (promoted primary route) */}
                        <Route path="folders" element={
                          <ProtectedRoute>
                            <FoldersPage />
                          </ProtectedRoute>
                        } />
                        
                        {/* Advanced Search route */}
                        <Route path="advanced-search" element={
                          ENABLE_REDIRECTS ? (
                            <Navigate to="/dashboard/mail/search" replace />
                          ) : (
                            <ProtectedRoute>
                              <AdvancedSearchPage />
                            </ProtectedRoute>
                          )
                        } />
                        
                        {/* Message routes */}
                        <Route path="messages" element={
                          <ProtectedRoute>
                            <MessagesPage />
                          </ProtectedRoute>
                        } />
                        
                        {/* Settings routes */}
                        <Route path="settings" element={
                          ENABLE_REDIRECTS ? (
                            <Navigate to="/dashboard/admin/settings" replace />
                          ) : (
                            <ProtectedRoute allowedRoles={['Admin']}>
                              <SettingsPage />
                            </ProtectedRoute>
                          )
                        } />
                        <Route path="settings/message-retention" element={
                          ENABLE_REDIRECTS ? (
                            <Navigate to="/dashboard/admin/settings/message-retention" replace />
                          ) : (
                            <ProtectedRoute allowedRoles={['Admin']}>
                              <MessageRetentionPage />
                            </ProtectedRoute>
                          )
                        } />
                        <Route path="settings/backup" element={
                          ENABLE_REDIRECTS ? (
                            <Navigate to="/dashboard/admin/settings/backup" replace />
                          ) : (
                            <ProtectedRoute allowedRoles={['Admin']}>
                              <BackupSettingsPage />
                            </ProtectedRoute>
                          )
                        } />
                        
                        {/* HR Personnel profile routes (redirection vers Hub Profile) */}
                        <Route path="hr/my-profile" element={
                          ENABLE_REDIRECTS ? (
                            <Navigate to="/dashboard/profile/my-profile" replace />
                          ) : (
                            <ProtectedRoute>
                              <MyProfilePage />
                            </ProtectedRoute>
                          )
                        } />
                        <Route path="hr/my-attendance" element={
                          ENABLE_REDIRECTS ? (
                            <Navigate to="/dashboard/profile/my-attendance" replace />
                          ) : (
                            <ProtectedRoute>
                              <MyAttendanceCalendarPage />
                            </ProtectedRoute>
                          )
                        } />

                        {/* Organization Chart route */}
                        <Route path="organization-chart" element={
                          ENABLE_REDIRECTS ? (
                            <Navigate to="/dashboard/organization/chart" replace />
                          ) : (
                            <NonAdminRoute>
                              <OrganizationChartPage />
                            </NonAdminRoute>
                          )
                        } />

                        {/* Installation Guide route */}
                        <Route path="guide" element={
                          ENABLE_REDIRECTS ? (
                            <Navigate to="/dashboard/admin/guide" replace />
                          ) : (
                            <ProtectedRoute allowedRoles={['Admin', 'Director']}>
                              <InstallationGuidePage />
                            </ProtectedRoute>
                          )
                        } />

                        {/* Document view alias routes */}
                        <Route path="documents/incoming/:id" element={
                          <ProtectedRoute>
                            <ViewIncomingDocument />
                          </ProtectedRoute>
                        } />
                        <Route path="documents/outgoing/:id" element={
                          <ProtectedRoute>
                            <ViewOutgoingDocument />
                          </ProtectedRoute>
                        } />

                        {/* Trash route */}
                        <Route path="trash" element={
                          <ProtectedRoute allowedRoles={['Admin', 'AdminTuningDesk', 'AdminDepartment']}>
                            <TrashPage />
                          </ProtectedRoute>
                        } />
                      </Route>
                      
                      {/* Catch all other routes and show 404 */}
                      <Route path="/403" element={<ForbiddenPage />} />
                      <Route path="*" element={<NotFound />} />
                    </Routes>
                  </Suspense>
                  <Toaster />
                </div>
              </DepartmentProvider>
            </AuthProvider>
          </LanguageProvider>
        </Router>
      </DndProvider>
    </QueryClientProvider>
    </ErrorBoundary>
  );
}

export default App;
