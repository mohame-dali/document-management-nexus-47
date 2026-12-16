import React, { useCallback, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Copy, Printer } from 'lucide-react';
import { toast } from 'sonner';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { getOrganizationSettings } from '@/services/organizationSettingsService';
import { resolveSafeLogoUrl } from '@/utils/logoUrl';
import './UserAccessSheetDialog.css';

const PRINT_ACTIVE_CLASS = 'user-access-sheet-print-active';

const ROLE_LABELS: Record<string, { ar: string; fr: string }> = {
  Director: { ar: 'مدير', fr: 'Directeur' },
  Admin: { ar: 'مدير النظام', fr: 'Administrateur' },
  AdminDepartment: { ar: 'رئيس مصلحة', fr: 'Chef de département' },
  AdminTuningDesk: { ar: 'رئيس مكتب', fr: 'Chef de bureau' },
  User: { ar: 'مستخدم', fr: 'Utilisateur' },
};

export interface UserAccessSheetUser {
  username: string;
  role?: string;
  name?: string;
  nom?: string;
  prenom?: string;
  departments?: Array<{ name?: string } | string | null | undefined>;
  personnelId?: unknown;
}

interface UserAccessSheetDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  user: UserAccessSheetUser | null;
  /** Plain-text password, only known right after account creation. */
  password?: string;
}

interface SheetData {
  organizationName: string;
  logoUrl: string | null;
  accessUrl: string;
  username: string;
  fullName: string;
  role: { ar: string; fr: string };
  departments: string;
  password: string;
  issueDate: string;
}

const getFullName = (user: UserAccessSheetUser): string => {
  const personnel =
    user.personnelId && typeof user.personnelId === 'object'
      ? (user.personnelId as { nom?: string; prenom?: string })
      : null;
  const fromParts = [user.prenom || personnel?.prenom, user.nom || personnel?.nom]
    .filter(Boolean)
    .join(' ')
    .trim();
  return fromParts || (user.name || '').trim();
};

const Row: React.FC<{ ar: string; fr: string; children: React.ReactNode }> = ({ ar, fr, children }) => (
  <tr>
    <th
      scope="row"
      className="w-[38%] border border-slate-400 bg-slate-100 px-3 py-2 text-start align-middle"
    >
      <div className="text-sm font-bold text-slate-900">{ar}</div>
      <div className="text-[11px] font-normal text-slate-600" dir="ltr" lang="fr">
        {fr}
      </div>
    </th>
    <td className="border border-slate-400 px-3 py-2 align-middle text-sm font-semibold text-slate-900">
      {children}
    </td>
  </tr>
);

const SignatureBox: React.FC<{ ar: string; fr: string }> = ({ ar, fr }) => (
  <div className="flex-1 border border-slate-400 p-3 text-center">
    <div className="text-sm font-bold text-slate-900">{ar}</div>
    <div className="text-[11px] text-slate-600" dir="ltr" lang="fr">
      {fr}
    </div>
    <div className="mt-1 text-[11px] text-slate-600">الإمضاء والختم — Signature et cachet</div>
    <div className="h-20" />
  </div>
);

const AccessSheet: React.FC<{ data: SheetData }> = ({ data }) => (
  <div
    dir="rtl"
    lang="ar"
    className="user-access-sheet border-2 border-slate-700 bg-white p-5 text-slate-900"
  >
    <div className="flex items-center justify-between gap-4 border-b-2 border-slate-700 pb-3">
      <div className="min-w-0 flex-1">
        {data.organizationName && (
          <div className="text-base font-bold text-slate-900">{data.organizationName}</div>
        )}
        <div className="text-sm font-semibold text-slate-800">نظام إدارة المستندات والمراسلات - DMS</div>
        <div className="text-[11px] text-slate-600" dir="ltr" lang="fr">
          Système de gestion des documents et des correspondances
        </div>
      </div>
      {data.logoUrl && (
        <img src={data.logoUrl} alt="" className="h-16 w-16 shrink-0 object-contain" />
      )}
    </div>

    <div className="py-4 text-center">
      <div className="text-lg font-bold text-slate-900">بطاقة حساب مستخدم للولوج إلى النظام</div>
      <div className="text-xs text-slate-600" dir="ltr" lang="fr">
        Fiche de compte utilisateur
      </div>
    </div>

    <table className="w-full border-collapse">
      <tbody>
        <Row ar="رابط الولوج إلى النظام" fr="Adresse d'accès">
          <span dir="ltr" className="inline-block break-all font-mono">
            {data.accessUrl}
          </span>
        </Row>
        <Row ar="اسم المستخدم" fr="Nom d'utilisateur">
          <span dir="ltr" className="inline-block break-all font-mono">
            {data.username}
          </span>
        </Row>
        {data.fullName && (
          <Row ar="الاسم واللقب" fr="Nom et prénom">
            {data.fullName}
          </Row>
        )}
        <Row ar="الدور" fr="Rôle">
          {data.role.ar}
          <span className="font-normal text-slate-600" dir="ltr" lang="fr">
            {' '}
            — {data.role.fr}
          </span>
        </Row>
        <Row ar="المصلحة / المصالح" fr="Département(s)">
          {data.departments || '—'}
        </Row>
        <Row ar="كلمة المرور الأولية" fr="Mot de passe initial">
          {data.password ? (
            <span dir="ltr" className="inline-block break-all font-mono text-base tracking-wide">
              {data.password}
            </span>
          ) : (
            <div>
              <div className="text-xs font-normal text-slate-700">
                كلمة المرور محددة من طرف المستخدم — يمكن تركها أو كتابتها يدوياً أدناه
              </div>
              <div className="mt-6 border-b border-dashed border-slate-500" />
            </div>
          )}
        </Row>
        <Row ar="تاريخ الإصدار" fr="Date d'émission">
          <span dir="ltr" className="inline-block tabular-nums">
            {data.issueDate}
          </span>
        </Row>
      </tbody>
    </table>

    <div className="mt-4 border border-slate-400 bg-slate-50 p-3">
      <div className="text-sm font-bold text-slate-900">تنبيه أمني — Avis de sécurité</div>
      <p className="mt-1 text-xs leading-relaxed text-slate-800">
        يجب تغيير كلمة المرور عند أول دخول إلى النظام. هذه البيانات شخصية وسرية ولا يجوز تسليمها أو
        إطلاع الغير عليها.
      </p>
      <p className="mt-1 text-[11px] leading-relaxed text-slate-600" dir="ltr" lang="fr">
        Le mot de passe doit être modifié dès la première connexion. Ces identifiants sont personnels
        et confidentiels.
      </p>
    </div>

    <div className="mt-4 flex gap-4">
      <SignatureBox ar="مدير النظام" fr="Administrateur du système" />
      <SignatureBox ar="المستفيد" fr="Bénéficiaire" />
    </div>
  </div>
);

const UserAccessSheetDialog: React.FC<UserAccessSheetDialogProps> = ({
  open,
  onOpenChange,
  user,
  password,
}) => {
  const { t } = useTranslation();

  const { data: organizationSettings } = useQuery({
    queryKey: ['organization-settings'],
    queryFn: getOrganizationSettings,
    enabled: open,
    staleTime: 5 * 60 * 1000,
    retry: false,
  });

  const data = useMemo<SheetData | null>(() => {
    if (!user) return null;
    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    return {
      organizationName: (organizationSettings?.nomAdministration || '').trim(),
      logoUrl: resolveSafeLogoUrl(organizationSettings?.logoAdministration),
      accessUrl: window.location.origin,
      username: user.username,
      fullName: getFullName(user),
      role: ROLE_LABELS[user.role || ''] || { ar: user.role || '—', fr: user.role || '—' },
      departments: (user.departments || [])
        .map((d) => (d && typeof d === 'object' ? d.name : ''))
        .filter(Boolean)
        .join('، '),
      password: password || '',
      issueDate: `${pad(now.getDate())}/${pad(now.getMonth() + 1)}/${now.getFullYear()}`,
    };
  }, [user, password, organizationSettings]);

  useEffect(() => {
    const clear = () => document.body.classList.remove(PRINT_ACTIVE_CLASS);
    window.addEventListener('afterprint', clear);
    return () => {
      window.removeEventListener('afterprint', clear);
      clear();
    };
  }, []);

  const handlePrint = useCallback(() => {
    document.body.classList.add(PRINT_ACTIVE_CLASS);
    window.print();
  }, []);

  const handleCopy = useCallback(async () => {
    if (!data) return;
    const lines = [
      'نظام إدارة المستندات والمراسلات - DMS',
      `رابط الولوج إلى النظام: ${data.accessUrl}`,
      `اسم المستخدم: ${data.username}`,
      data.fullName ? `الاسم واللقب: ${data.fullName}` : '',
      `الدور: ${data.role.ar}`,
      data.departments ? `المصلحة / المصالح: ${data.departments}` : '',
      data.password ? `كلمة المرور الأولية: ${data.password}` : '',
    ].filter(Boolean);
    try {
      const text = lines.join('\n');
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
      } else {
        const textarea = document.createElement('textarea');
        textarea.value = text;
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        // Inside the dialog so its focus trap does not block the selection.
        const host = document.querySelector('[role="dialog"]') || document.body;
        host.appendChild(textarea);
        textarea.focus();
        textarea.select();
        const copied = document.execCommand('copy');
        host.removeChild(textarea);
        if (!copied) throw new Error('execCommand copy failed');
      }
      toast.success(t('users.accessSheet.copySuccess'));
    } catch {
      toast.error(t('users.accessSheet.copyError'));
    }
  }, [data, t]);

  if (!data) return null;

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-h-[92vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{t('users.accessSheet.title')}</DialogTitle>
            <DialogDescription>
              {password ? t('users.accessSheet.descriptionCreated') : t('users.accessSheet.description')}
            </DialogDescription>
          </DialogHeader>

          <AccessSheet data={data} />

          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} className="h-11">
              {t('users.accessSheet.close')}
            </Button>
            <Button type="button" variant="outline" onClick={handleCopy} className="h-11 gap-2">
              <Copy className="h-4 w-4" />
              <span>{t('users.accessSheet.copy')}</span>
            </Button>
            <Button type="button" onClick={handlePrint} className="h-11 gap-2">
              <Printer className="h-4 w-4" />
              <span>{t('users.accessSheet.print')}</span>
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {open &&
        createPortal(
          <div className="user-access-sheet-print-area" aria-hidden="true">
            <AccessSheet data={data} />
          </div>,
          document.body
        )}
    </>
  );
};

export default UserAccessSheetDialog;
