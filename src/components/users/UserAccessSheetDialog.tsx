import React, { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Printer, Copy, Check, Building2, ShieldCheck, User as UserIcon, KeyRound, Dices, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { User } from '@/types';
import { getOrganizationSettings } from '@/services/organizationSettingsService';
import { updateUserPassword } from '@/services/userService';
import { getPhotoUrl } from '@/services/hr/personnelApi';

type AccessSheetUserRef = Pick<User, '_id'> & { username?: string | null };

const normalizeUsername = (username?: string | null): string =>
  typeof username === 'string' ? username.trim().toLowerCase() : '';

export const cacheUserAccessPassword = (
  user: AccessSheetUserRef | null | undefined,
  plainPassword?: string | null
): void => {
  if (!user || !plainPassword) return;
  try {
    if (user._id) {
      sessionStorage.setItem(`dms_temp_pwd_${user._id}`, plainPassword);
    }
    const normalized = normalizeUsername(user.username);
    if (normalized) {
      sessionStorage.setItem(`dms_temp_pwd_${normalized}`, plainPassword);
    }
  } catch {
    /* storage unavailable */
  }
};

export const getCachedUserAccessPassword = (
  user: AccessSheetUserRef | null | undefined
): string | null => {
  if (!user) return null;
  try {
    if (user._id) {
      const byId = sessionStorage.getItem(`dms_temp_pwd_${user._id}`);
      if (byId) return byId;
    }
    const normalized = normalizeUsername(user.username);
    if (normalized) {
      const byNormalized = sessionStorage.getItem(`dms_temp_pwd_${normalized}`);
      if (byNormalized) return byNormalized;
    }
    if (user.username && user.username !== normalized) {
      const byRawUsername = sessionStorage.getItem(`dms_temp_pwd_${user.username}`);
      if (byRawUsername) return byRawUsername;
    }
  } catch {
    /* storage unavailable */
  }
  return null;
};

const escapeHtml = (value: string): string =>
  value.replace(/[&<>"']/g, (ch) => {
    switch (ch) {
      case '&': return '&amp;';
      case '<': return '&lt;';
      case '>': return '&gt;';
      case '"': return '&quot;';
      default: return '&#39;';
    }
  });

// Generates a strong readable password like "Dms@4829" (>= 8 chars)
const generateReadablePassword = (): string => {
  const letters = 'abcdefghjkmnpqrstuvwxyz';
  const digits = '23456789';
  const pick = (chars: string, n: number) =>
    Array.from({ length: n }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
  return `Dms@${pick(letters, 2)}${pick(digits, 3)}`;
};

interface UserAccessSheetDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  user: User | null;
  /** Plain-text password, only available right after account creation / password change. */
  initialPassword?: string | null;
}

const ROLE_BADGE_KEYS: Record<string, string> = {
  Director: 'users.badge.director',
  Admin: 'users.badge.admin',
  AdminDepartment: 'users.badge.adminDepartment',
  AdminTuningDesk: 'users.badge.adminTuningDesk',
  User: 'users.badge.user',
};

const UserAccessSheetDialog: React.FC<UserAccessSheetDialogProps> = ({
  open,
  onOpenChange,
  user,
  initialPassword,
}) => {
  const { t, i18n } = useTranslation();
  const queryClient = useQueryClient();
  const isFr = i18n.language === 'fr';
  const [copied, setCopied] = useState(false);
  const [customPassword, setCustomPassword] = useState('');
  const [passwordBusy, setPasswordBusy] = useState(false);
  // Password shown on the sheet: prop > session cache > just-generated
  const [sessionPassword, setSessionPassword] = useState<string | null>(null);

  const { data: orgSettings } = useQuery({
    queryKey: ['organization-settings', 'access-sheet'],
    queryFn: getOrganizationSettings,
    enabled: open,
    staleTime: 60 * 1000,
    retry: 1,
  });

  const organizationName = orgSettings?.nomAdministration || '';
  const organizationLogo = orgSettings?.logoAdministration || '';

  // Cache the plaintext password for this session so the Printer button on the
  // users table can reprint the sheet with the real password later.
  useEffect(() => {
    if (!open || !user) return;
    if (initialPassword) {
      cacheUserAccessPassword(user, initialPassword);
      setSessionPassword(initialPassword);
      return;
    }
    setSessionPassword(getCachedUserAccessPassword(user));
  }, [open, user, initialPassword]);

  useEffect(() => {
    if (!open) {
      setCustomPassword('');
      setSessionPassword(null);
    }
  }, [open]);

  const fullName = useMemo(() => {
    if (!user) return '';
    const composed = [user.prenom, user.nom].filter(Boolean).join(' ').trim();
    return user.name || composed || '';
  }, [user]);

  const departmentNames = useMemo(() => {
    if (!user?.departments || user.departments.length === 0) return [];
    return user.departments.map((d) =>
      typeof d === 'object' && d !== null && 'name' in d ? (d as { name?: string }).name || '' : String(d)
    ).filter(Boolean);
  }, [user]);

  const roleLabel = user ? t(ROLE_BADGE_KEYS[user.role] || 'users.badge.user') : '';
  const issueDate = useMemo(() => new Date().toLocaleDateString(isFr ? 'fr-FR' : 'ar-DZ'), [isFr]);
  const accessUrl = typeof window !== 'undefined' ? window.location.origin : '';

  const displayedPassword = initialPassword || sessionPassword || null;

  const systemTitle = t('users.accessSheet.systemTitle', 'نظام إدارة المستندات والمراسلات - DMS');

  const sheetFields: { label: string; value: string; ltr?: boolean }[] = user
    ? [
        { label: t('users.accessSheet.accessUrl', 'رابط الولوج إلى النظام'), value: accessUrl, ltr: true },
        { label: t('users.accessSheet.username', 'اسم المستخدم'), value: user.username, ltr: true },
        { label: t('users.accessSheet.fullName', 'الاسم واللقب'), value: fullName || '—' },
        { label: t('users.accessSheet.role', 'الدور'), value: roleLabel },
        {
          label: t('users.accessSheet.departments', 'المصلحة / المصالح'),
          value: departmentNames.length > 0 ? departmentNames.join('، ') : t('users.accessSheet.noDepartments', 'غير محدد'),
        },
      ]
    : [];

  const buildCopyText = () => {
    const lines = [
      organizationName ? `${organizationName}` : '',
      systemTitle,
      '',
      ...sheetFields.map((f) => `${f.label}: ${f.value}`),
      `${t('users.accessSheet.initialPassword', 'كلمة المرور الأولية')}: ${
        displayedPassword || t('users.accessSheet.passwordManualNote', '')
      }`,
      '',
      `${t('users.accessSheet.issueDate', 'تاريخ الإصدار')}: ${issueDate}`,
    ];
    return lines.filter((l, i) => l !== '' || (i > 0 && lines[i - 1] !== '')).join('\n');
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(buildCopyText());
      setCopied(true);
      toast.success(t('users.accessSheet.copied', 'تم نسخ بيانات البطاقة'));
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error(t('users.accessSheet.copyFailed', 'تعذّر نسخ البيانات'));
    }
  };

  const applyPassword = async (pwd: string) => {
    if (!user?._id) return;
    if (pwd.length < 8) {
      toast.error(t('users.accessSheet.passwordTooShort', 'كلمة المرور يجب أن تكون 8 أحرف على الأقل'));
      return;
    }
    if (!/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,}$/.test(pwd)) {
      toast.error(
        t(
          'users.accessSheet.passwordComplexity',
          'كلمة المرور يجب أن تحتوي على 8 أحرف على الأقل، تشمل حرفاً كبيراً وحرفاً صغيراً ورقماً'
        )
      );
      return;
    }
    setPasswordBusy(true);
    try {
      await updateUserPassword(user._id, pwd);
      cacheUserAccessPassword(user, pwd);
      setSessionPassword(pwd);
      setCustomPassword('');
      queryClient.invalidateQueries({ queryKey: ['users'] });
      toast.success(t('users.accessSheet.passwordSet', 'تم تعيين كلمة المرور الجديدة'));
    } catch (err) {
      const msg = (err as { response?: { data?: { message?: string; error?: string } } })?.response?.data
        ?.message || (err as { response?: { data?: { error?: string } } })?.response?.data?.error;
      toast.error(msg || t('users.accessSheet.passwordSetFailed', 'فشل تعيين كلمة المرور'));
    } finally {
      setPasswordBusy(false);
    }
  };

  const handleGenerate = () => {
    const pwd = generateReadablePassword();
    void applyPassword(pwd);
  };

  // ── Standalone print document (hidden iframe) ──────────────────────────
  // Prints ONLY the official slip: no dialog chrome, no browser URL headers.
  const buildPrintHtml = (): string => {
    const now = new Date();
    const issueDatePrint = `${now.getFullYear()}/${String(now.getMonth() + 1).padStart(2, '0')}/${String(now.getDate()).padStart(2, '0')}`;
    const logoUrl = getPhotoUrl(organizationLogo || undefined);
    const logoImg = logoUrl
      ? `<img src="${escapeHtml(logoUrl)}" alt="" style="width:56px;height:56px;object-fit:contain;background:#fff;border-radius:8px;padding:4px;" />`
      : `<div style="width:56px;height:56px;border-radius:8px;background:rgba(255,255,255,.12);display:flex;align-items:center;justify-content:center;font-size:28px;">${escapeHtml(organizationName ? organizationName.charAt(0) : 'D')}</div>`;

    const fieldRows = sheetFields
      .map(
        (f, idx) => `
        <tr style="background:${idx % 2 === 0 ? '#f8fafc' : '#ffffff'};">
          <td style="width:38%;border:1px solid #cbd5e1;padding:8px 12px;font-weight:700;color:#334155;vertical-align:top;">${escapeHtml(f.label)}</td>
          <td dir="${f.ltr ? 'ltr' : 'rtl'}" style="border:1px solid #cbd5e1;padding:8px 12px;color:#0f172a;word-break:break-all;text-align:${f.ltr ? 'left' : 'right'};direction:${f.ltr ? 'ltr' : 'rtl'};unicode-bidi:embed;">${escapeHtml(f.value)}</td>
        </tr>`
      )
      .join('');

    const passwordCell = displayedPassword
      ? `<span dir="ltr" style="font-family:'Courier New',monospace;font-weight:700;font-size:18px;letter-spacing:2px;background:#fffbeb;border:1px solid #fcd34d;border-radius:6px;padding:6px 14px;display:inline-block;color:#111827;">${escapeHtml(displayedPassword)}</span>`
      : `<span style="border-bottom:2px dashed #94a3b8;display:inline-block;min-width:220px;height:20px;">&nbsp;</span>
         <div style="font-size:11px;color:#64748b;margin-top:6px;">${escapeHtml(t('users.accessSheet.passwordManualNote', 'كلمة المرور محددة من طرف المستخدم — يمكن تركها أو كتابتها يدوياً أدناه'))}</div>`;

    return `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(t('users.accessSheet.subtitle', 'بطاقة حساب مستخدم للولوج إلى النظام'))}</title>
<style>
  @page { size: A4 portrait; margin: 10mm; }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; }
  body {
    font-family: 'Cairo', 'Tajawal', 'Segoe UI', Tahoma, Arial, sans-serif;
    direction: rtl;
    unicode-bidi: embed;
    color: #0f172a;
    background: #ffffff;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  .sheet { border: 2px solid #1e293b; page-break-inside: avoid; }
  .header { background: #0f172a; color: #fff; padding: 14px 20px; display: flex; align-items: center; gap: 14px; page-break-inside: avoid; }
  .header .org { font-size: 13px; font-weight: 600; color: #cbd5e1; }
  .header .sys { font-size: 16px; font-weight: 700; }
  .badge-wrap { text-align: center; padding: 12px 0 4px; }
  .badge { display: inline-block; border: 1px solid #94a3b8; border-radius: 6px; padding: 6px 18px; font-size: 14px; font-weight: 700; color: #1e293b; }
  table.fields { width: 100%; border-collapse: collapse; margin: 8px 0; }
  table.fields td { border: 1px solid #cbd5e1; }
  .pwd-box { margin: 0 0 12px; }
  .pwd-box .lbl { font-size: 14px; font-weight: 700; color: #1e293b; margin-bottom: 6px; display: flex; align-items: center; gap: 6px; }
  .notice { margin: 0 0 12px; border: 1px solid #fcd34d; background: #fffbeb; border-radius: 8px; padding: 10px 14px; font-size: 12px; line-height: 1.7; color: #78350f; page-break-inside: avoid; }
  .footer { display: flex; gap: 16px; align-items: flex-end; padding: 0 0 16px; }
  .footer .col { flex: 1; }
  .footer .lbl { font-size: 12px; font-weight: 700; color: #334155; margin-bottom: 6px; }
  .footer .box { border: 1px solid #94a3b8; border-radius: 6px; height: 64px; background: #fff; }
  .footer .date-box { border: 1px solid #94a3b8; border-radius: 6px; padding: 8px 12px; font-size: 14px; background: #fff; }
  @media print {
    body { margin: 0; }
    .sheet { border-width: 2px; }
  }
</style>
</head>
<body>
  <div class="sheet">
    <div class="header">
      ${logoImg}
      <div>
        ${organizationName ? `<div class="org">${escapeHtml(organizationName)}</div>` : ''}
        <div class="sys">${escapeHtml(systemTitle)}</div>
      </div>
    </div>
    <div class="badge-wrap"><span class="badge">${escapeHtml(t('users.accessSheet.subtitle', 'بطاقة حساب مستخدم للولوج إلى النظام'))}</span></div>
    <div style="padding:0 24px;">
      <table class="fields"><tbody>${fieldRows}</tbody></table>
      <div class="pwd-box">
        <div class="lbl">${escapeHtml(t('users.accessSheet.initialPassword', 'كلمة المرور الأولية'))}</div>
        ${passwordCell}
      </div>
      <div class="notice">${escapeHtml(t('users.accessSheet.securityNotice', 'يرجى تغيير كلمة المرور عند أول دخول إلى النظام. يحتفظ هذا المستند بمعلومات حساسة ولا يجوز إعادة إنتاجه أو إبرازه للغير.'))}</div>
      <div class="footer">
        <div class="col">
          <div class="lbl">${escapeHtml(t('users.accessSheet.issueDate', 'تاريخ الإصدار'))}</div>
          <div class="date-box">${issueDatePrint}</div>
        </div>
        <div class="col">
          <div class="lbl">${escapeHtml(t('users.accessSheet.adminSignature', 'توقيع مدير النظام'))}</div>
          <div class="box"></div>
        </div>
        <div class="col">
          <div class="lbl">${escapeHtml(t('users.accessSheet.recipientSignature', 'توقيع المستفيد'))}</div>
          <div class="box"></div>
        </div>
      </div>
    </div>
  </div>
</body>
</html>`;
  };

  const handlePrint = () => {
    try {
      const iframe = document.createElement('iframe');
      iframe.setAttribute('aria-hidden', 'true');
      iframe.style.position = 'fixed';
      iframe.style.right = '0';
      iframe.style.bottom = '0';
      iframe.style.width = '0';
      iframe.style.height = '0';
      iframe.style.border = '0';
      document.body.appendChild(iframe);

      const cleanup = () => {
        try {
          iframe.remove();
        } catch {
          /* noop */
        }
      };

      const win = iframe.contentWindow;
      const doc = iframe.contentDocument || win?.document;
      if (!win || !doc) {
        cleanup();
        toast.error(t('users.accessSheet.printFailed', 'تعذّر فتح نافذة الطباعة'));
        return;
      }

      win.addEventListener('afterprint', cleanup, { once: true });
      doc.open();
      doc.write(buildPrintHtml());
      doc.close();
      win.focus();
      // Small delay so the document layout settles before printing
      setTimeout(() => {
        try {
          win.print();
        } catch {
          cleanup();
        }
      }, 50);
    } catch {
      toast.error(t('users.accessSheet.printFailed', 'تعذّر فتح نافذة الطباعة'));
    }
  };

  if (!user) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader className="pe-16">
          <DialogTitle className="flex items-center gap-2">
            <UserIcon className="w-5 h-5 text-primary" />
            {t('users.accessSheet.title', 'بطاقة حساب مستخدم')}
          </DialogTitle>
          <DialogDescription>
            {t('users.accessSheet.subtitle', 'بطاقة حساب مستخدم للولوج إلى النظام')}
          </DialogDescription>
        </DialogHeader>

        {/* Printable sheet area — the ONLY element printed by window.print() */}
        <div
          className="user-access-sheet-print-area bg-white border-2 border-slate-800 rounded-lg overflow-hidden"
          dir="rtl"
        >
          {/* Administration header */}
          <div className="bg-slate-900 text-white px-6 py-4 flex items-center gap-4">
            {organizationLogo ? (
              <img
                src={organizationLogo}
                alt={organizationName || 'logo'}
                className="h-12 w-12 rounded bg-white object-contain p-1 shrink-0"
              />
            ) : (
              <div className="h-12 w-12 rounded bg-white/10 flex items-center justify-center shrink-0">
                <Building2 className="h-6 w-6 text-amber-300" />
              </div>
            )}
            <div className="min-w-0">
              {organizationName && (
                <div className="text-sm font-semibold text-slate-200 truncate">{organizationName}</div>
              )}
              <div className="text-base font-bold">{systemTitle}</div>
            </div>
          </div>

          {/* Sheet subtitle */}
          <div className="px-6 pt-4 pb-2 text-center">
            <div className="inline-block border border-slate-400 rounded px-4 py-1.5 text-sm font-bold text-slate-800">
              {t('users.accessSheet.subtitle', 'بطاقة حساب مستخدم للولوج إلى النظام')}
            </div>
          </div>

          {/* Credential fields */}
          <div className="px-6 pb-4">
            <table className="w-full border border-slate-400 text-sm">
              <tbody>
                {sheetFields.map((field, idx) => (
                  <tr key={field.label} className={idx % 2 === 0 ? 'bg-slate-50' : 'bg-white'}>
                    <td className="w-2/5 border border-slate-300 px-3 py-2.5 font-bold text-slate-700 align-top">
                      {field.label}
                    </td>
                    <td className="border border-slate-300 px-3 py-2.5 text-slate-900 break-all" dir={field.ltr ? 'ltr' : 'rtl'} style={{ textAlign: field.ltr ? 'left' : 'right' }}>
                      {field.value}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Password section */}
          <div className="px-6 pb-4">
            <div className="border border-slate-400 rounded p-3">
              <div className="text-sm font-bold text-slate-800 mb-2 flex items-center gap-1.5">
                <KeyRound className="w-4 h-4" />
                {t('users.accessSheet.initialPassword', 'كلمة المرور الأولية')}
              </div>
              {displayedPassword ? (
                <div className="font-mono text-lg font-bold tracking-widest text-slate-900 bg-amber-50 border border-amber-300 rounded px-3 py-2 inline-block" dir="ltr">
                  {displayedPassword}
                </div>
              ) : (
                <>
                  <p className="text-xs text-slate-600 mb-3 leading-relaxed">
                    {t(
                      'users.accessSheet.passwordManualNote',
                      'كلمة المرور محددة من طرف المستخدم — يمكن تركها أو كتابتها يدوياً أدناه'
                    )}
                  </p>
                  {/* Generate / custom password controls — never printed */}
                  <div className="user-access-sheet-no-print space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <Input
                        type="text"
                        value={customPassword}
                        onChange={(e) => setCustomPassword(e.target.value)}
                        placeholder={t('users.accessSheet.customPasswordPlaceholder', 'أو اكتب كلمة مرور مخصصة (8 أحرف على الأقل)')}
                        className="h-9 text-sm flex-1 min-w-[200px]"
                        dir="ltr"
                        disabled={passwordBusy}
                      />
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => void applyPassword(customPassword.trim())}
                        disabled={passwordBusy || customPassword.trim().length < 8}
                        className="border-slate-300 rounded-lg text-xs gap-1.5"
                      >
                        {passwordBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                        <span>{t('users.accessSheet.applyPassword', 'تعيين')}</span>
                      </Button>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      onClick={handleGenerate}
                      disabled={passwordBusy}
                      className="bg-primary hover:bg-primary-dark text-white rounded-lg text-xs gap-1.5"
                    >
                      {passwordBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Dices className="w-3.5 h-3.5" />}
                      <span>{t('users.accessSheet.generatePassword', 'توليد كلمة مرور جديدة وتعيينها')}</span>
                    </Button>
                  </div>
                  <div className="border-b-2 border-dashed border-slate-400 h-8 mt-3" />
                </>
              )}
            </div>
          </div>

          {/* Security notice */}
          <div className="px-6 pb-4">
            <div className="flex items-start gap-2 bg-amber-50 border border-amber-300 rounded p-3">
              <ShieldCheck className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <p className="text-xs text-amber-900 leading-relaxed">
                {t(
                  'users.accessSheet.securityNotice',
                  'يرجى تغيير كلمة المرور عند أول دخول إلى النظام. يحتفظ هذا المستند بمعلومات حساسة ولا يجوز إعادة إنتاجه أو إبرازه للغير.'
                )}
              </p>
            </div>
          </div>

          {/* Issue date + signatures */}
          <div className="px-6 pb-6 grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
            <div>
              <div className="text-xs font-bold text-slate-700 mb-1">
                {t('users.accessSheet.issueDate', 'تاريخ الإصدار')}
              </div>
              <div className="border border-slate-400 rounded px-3 py-2 text-sm text-slate-800 bg-white">
                {issueDate}
              </div>
            </div>
            <div>
              <div className="text-xs font-bold text-slate-700 mb-1">
                {t('users.accessSheet.adminSignature', 'توقيع مدير النظام')}
              </div>
              <div className="border border-slate-400 rounded h-16 bg-white" />
            </div>
            <div>
              <div className="text-xs font-bold text-slate-700 mb-1">
                {t('users.accessSheet.recipientSignature', 'توقيع المستفيد')}
              </div>
              <div className="border border-slate-400 rounded h-16 bg-white" />
            </div>
          </div>
        </div>

        {/* Action buttons (hidden when printing) */}
        <div className="user-access-sheet-no-print flex flex-wrap items-center gap-2 pt-1">
          <Button
            type="button"
            onClick={handlePrint}
            className="bg-primary hover:bg-primary-dark text-white rounded-lg text-sm gap-2"
          >
            <Printer className="w-4 h-4" />
            <span>{t('users.accessSheet.print', 'طباعة البطاقة')}</span>
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => void handleCopy()}
            className="border-slate-300 rounded-lg text-sm gap-2"
          >
            {copied ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
            <span>{copied ? t('users.accessSheet.copied', 'تم النسخ') : t('users.accessSheet.copy', 'نسخ البيانات')}</span>
          </Button>
          <Button
            type="button"
            variant="ghost"
            onClick={() => onOpenChange(false)}
            className="rounded-lg text-sm ms-auto"
          >
            {t('common.close', 'إغلاق')}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default UserAccessSheetDialog;
