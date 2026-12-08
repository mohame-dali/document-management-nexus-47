import type { AuditLog } from '@/services/auditService';

export type AuditLang = 'ar' | 'fr';

export type AuditTone =
  | 'success'
  | 'info'
  | 'danger'
  | 'view'
  | 'warning'
  | 'neutral';

export type AuditIconKey =
  | 'plus'
  | 'edit'
  | 'trash'
  | 'eye'
  | 'download'
  | 'folder'
  | 'folder-minus'
  | 'user'
  | 'login'
  | 'logout'
  | 'lock'
  | 'unlock'
  | 'shield'
  | 'calendar'
  | 'check'
  | 'x'
  | 'refresh'
  | 'restore'
  | 'link'
  | 'unlink'
  | 'camera'
  | 'sliders'
  | 'database';

export interface AuditActionMeta {
  value: string;
  labelAr: string;
  labelFr: string;
  tone: AuditTone;
  icon: AuditIconKey;
}

export interface AuditEntityMeta {
  value: string;
  labelAr: string;
  labelFr: string;
  tone: AuditTone;
  icon: 'document' | 'folder' | 'user' | 'trash' | 'message' | 'personnel' | 'calendar' | 'settings' | 'stage' | 'shield';
}

const ACTION_DEFINITIONS: AuditActionMeta[] = [
  { value: 'document_create', labelAr: 'إنشاء مستند', labelFr: 'Création de document', tone: 'success', icon: 'plus' },
  { value: 'document_update', labelAr: 'تحديث مستند', labelFr: 'Mise à jour de document', tone: 'info', icon: 'edit' },
  { value: 'document_delete', labelAr: 'حذف مستند', labelFr: 'Suppression de document', tone: 'danger', icon: 'trash' },
  { value: 'document_view', labelAr: 'عرض مستند', labelFr: 'Consultation de document', tone: 'view', icon: 'eye' },
  { value: 'document_download', labelAr: 'تحميل مستند', labelFr: 'Téléchargement de document', tone: 'view', icon: 'download' },
  { value: 'document_moved_to_folder', labelAr: 'تصنيف في مجلد', labelFr: 'Classement dans un dossier', tone: 'info', icon: 'folder' },
  { value: 'document_removed_from_folder', labelAr: 'إزالة من مجلد', labelFr: 'Retrait du dossier', tone: 'warning', icon: 'folder-minus' },

  { value: 'folder_create', labelAr: 'إنشاء مجلد', labelFr: 'Création de dossier', tone: 'success', icon: 'plus' },
  { value: 'folder_update', labelAr: 'تحديث مجلد', labelFr: 'Mise à jour de dossier', tone: 'info', icon: 'edit' },
  { value: 'folder_delete', labelAr: 'حذف مجلد', labelFr: 'Suppression de dossier', tone: 'danger', icon: 'trash' },

  { value: 'user_create', labelAr: 'إنشاء مستخدم', labelFr: 'Création d’utilisateur', tone: 'success', icon: 'plus' },
  { value: 'user_update', labelAr: 'تحديث مستخدم', labelFr: 'Mise à jour d’utilisateur', tone: 'info', icon: 'edit' },
  { value: 'user_delete', labelAr: 'حذف مستخدم', labelFr: 'Suppression d’utilisateur', tone: 'danger', icon: 'trash' },
  { value: 'user_login', labelAr: 'تسجيل دخول', labelFr: 'Connexion', tone: 'warning', icon: 'login' },
  { value: 'user_logout', labelAr: 'تسجيل خروج', labelFr: 'Déconnexion', tone: 'warning', icon: 'logout' },
  { value: 'LOGIN_FAILED', labelAr: 'محاولة دخول فاشلة', labelFr: 'Échec de connexion', tone: 'danger', icon: 'lock' },
  { value: 'ACCOUNT_LOCKED', labelAr: 'قفل حساب أمني', labelFr: 'Compte verrouillé', tone: 'danger', icon: 'lock' },
  { value: 'UNLOCK_ACCOUNT', labelAr: 'فك قفل الحساب', labelFr: 'Déverrouillage de compte', tone: 'success', icon: 'unlock' },

  { value: 'PERMANENT_DELETE', labelAr: 'حذف نهائي', labelFr: 'Suppression définitive', tone: 'danger', icon: 'trash' },
  { value: 'EMPTY_TRASH', labelAr: 'إفراغ سلة المحذوفات', labelFr: 'Vidage de la corbeille', tone: 'danger', icon: 'trash' },

  { value: 'attendance_batch_save', labelAr: 'تسجيل الحضور الجماعي', labelFr: 'Saisie groupée de présence', tone: 'success', icon: 'calendar' },
  { value: 'attendance_range_plan', labelAr: 'تخطيط إجازة / وضعية من التقويم السنوي', labelFr: 'Planification de congé / statut annuel', tone: 'info', icon: 'calendar' },
  { value: 'attendance_range_clear', labelAr: 'إلغاء تخطيط من التقويم السنوي', labelFr: 'Suppression de planification annuelle', tone: 'danger', icon: 'trash' },
  { value: 'presence_settings_balance_change', labelAr: 'تعديل رصيد الإجازات', labelFr: 'Modification du solde annuel', tone: 'warning', icon: 'sliders' },

  { value: 'personnel_create', labelAr: 'إضافة موظف', labelFr: 'Ajout d’agent', tone: 'success', icon: 'plus' },
  { value: 'personnel_update', labelAr: 'تحديث ملف موظف', labelFr: 'Mise à jour d’agent', tone: 'info', icon: 'edit' },
  { value: 'personnel_delete', labelAr: 'حذف ملف موظف', labelFr: 'Suppression d’agent', tone: 'danger', icon: 'trash' },
  { value: 'personnel_restore', labelAr: 'استعادة ملف موظف', labelFr: 'Restauration d’agent', tone: 'success', icon: 'restore' },
  { value: 'personnel_link_user', labelAr: 'ربط موظف بحساب', labelFr: 'Liaison agent / compte', tone: 'info', icon: 'link' },
  { value: 'personnel_photo_upload', labelAr: 'تحديث صورة موظف', labelFr: 'Mise à jour photo agent', tone: 'view', icon: 'camera' },
  { value: 'personnel_document_link', labelAr: 'ربط وثيقة بموظف', labelFr: 'Liaison document / agent', tone: 'info', icon: 'link' },
  { value: 'personnel_document_unlink', labelAr: 'فك ارتباط وثيقة', labelFr: 'Dissociation document / agent', tone: 'warning', icon: 'unlink' },

  { value: 'attendance_declaration_create', labelAr: 'تقديم تصريح غياب', labelFr: 'Déclaration d’absence', tone: 'info', icon: 'calendar' },
  { value: 'attendance_declaration_approve', labelAr: 'المصادقة على تصريح', labelFr: 'Approbation de déclaration', tone: 'success', icon: 'check' },
  { value: 'attendance_declaration_reject', labelAr: 'رفض تصريح غياب', labelFr: 'Rejet de déclaration', tone: 'danger', icon: 'x' },

  { value: 'rh_stage_create', labelAr: 'إضافة تربص', labelFr: 'Création de stage', tone: 'success', icon: 'plus' },
  { value: 'rh_stage_update', labelAr: 'تحديث تربص', labelFr: 'Mise à jour de stage', tone: 'info', icon: 'edit' },
  { value: 'rh_stage_delete', labelAr: 'حذف تربص', labelFr: 'Suppression de stage', tone: 'danger', icon: 'trash' },

  { value: 'folder_move', labelAr: 'نقل مجلد', labelFr: 'Déplacement de dossier', tone: 'info', icon: 'folder' },
  { value: 'document_folder_assigned', labelAr: 'تصنيف مستند في مجلد', labelFr: 'Affectation de dossier', tone: 'info', icon: 'folder' },
  { value: 'documents_batch_moved', labelAr: 'نقل جماعي للمستندات', labelFr: 'Déplacement groupé de documents', tone: 'info', icon: 'folder' },
  { value: 'backup_policy_update', labelAr: 'تحديث سياسة النسخ الاحتياطي', labelFr: 'Mise à jour politique de sauvegarde', tone: 'warning', icon: 'sliders' },
  { value: 'backup_create', labelAr: 'إنشاء نسخة احتياطية', labelFr: 'Création de sauvegarde', tone: 'success', icon: 'database' },
  { value: 'admin_collection_export', labelAr: 'تصدير بيانات النظام', labelFr: 'Export de collection JSON', tone: 'info', icon: 'database' },
  { value: 'admin_documents_json_import', labelAr: 'استيراد أرشيف JSON', labelFr: 'Import d’archives JSON', tone: 'success', icon: 'database' },
  { value: 'admin_courrier_pdfs_upload', labelAr: 'رفع دفعة ملفات PDF للأرشيف', labelFr: 'Import en lot de PDF d’archives', tone: 'success', icon: 'plus' },

  { value: 'REINDEX', labelAr: 'إعادة فهرسة البحث', labelFr: 'Réindexation de recherche', tone: 'view', icon: 'refresh' },
  { value: 'BACKUP_CREATE', labelAr: 'إنشاء نسخة احتياطية', labelFr: 'Création de sauvegarde', tone: 'success', icon: 'database' },
  { value: 'BACKUP_RESTORE', labelAr: 'استعادة نسخة احتياطية', labelFr: 'Restauration de sauvegarde', tone: 'warning', icon: 'database' },
  { value: 'CREATE', labelAr: 'إنشاء', labelFr: 'Création', tone: 'success', icon: 'plus' },
  { value: 'UPDATE', labelAr: 'تحديث', labelFr: 'Mise à jour', tone: 'info', icon: 'edit' },
  { value: 'DELETE', labelAr: 'حذف', labelFr: 'Suppression', tone: 'danger', icon: 'trash' },
];

const ENTITY_DEFINITIONS: AuditEntityMeta[] = [
  { value: 'document', labelAr: 'مستند', labelFr: 'Document', tone: 'info', icon: 'document' },
  { value: 'incoming', labelAr: 'مراسلة واردة', labelFr: 'Courrier entrant', tone: 'info', icon: 'document' },
  { value: 'outgoing', labelAr: 'مراسلة صادرة', labelFr: 'Courrier sortant', tone: 'info', icon: 'document' },
  { value: 'folder', labelAr: 'مجلد', labelFr: 'Dossier', tone: 'warning', icon: 'folder' },
  { value: 'user', labelAr: 'مستخدم', labelFr: 'Utilisateur', tone: 'success', icon: 'user' },
  { value: 'trash', labelAr: 'سلة المحذوفات', labelFr: 'Corbeille', tone: 'danger', icon: 'trash' },
  { value: 'message', labelAr: 'رسالة', labelFr: 'Message', tone: 'view', icon: 'message' },
  { value: 'personnel', labelAr: 'موظف', labelFr: 'Personnel', tone: 'success', icon: 'personnel' },
  { value: 'Personnel', labelAr: 'موظف', labelFr: 'Personnel', tone: 'success', icon: 'personnel' },
  { value: 'Attendance', labelAr: 'سجل الحضور', labelFr: 'Présence', tone: 'info', icon: 'calendar' },
  { value: 'PresenceSettings', labelAr: 'إعدادات الحضور', labelFr: 'Paramètres RH', tone: 'warning', icon: 'settings' },
  { value: 'RHStage', labelAr: 'تربص', labelFr: 'Stage', tone: 'view', icon: 'stage' },
  { value: 'AttendanceDeclaration', labelAr: 'تصريح غياب', labelFr: 'Déclaration', tone: 'warning', icon: 'calendar' },
  { value: 'Backup', labelAr: 'نسخة احتياطية', labelFr: 'Sauvegarde', tone: 'neutral', icon: 'shield' },
];

const ACTION_LOOKUP = new Map<string, AuditActionMeta>();
for (const def of ACTION_DEFINITIONS) {
  ACTION_LOOKUP.set(def.value, def);
  ACTION_LOOKUP.set(def.value.toLowerCase(), def);
  ACTION_LOOKUP.set(def.value.toLowerCase().replace(/[\s-]+/g, '_'), def);
}

const ENTITY_LOOKUP = new Map<string, AuditEntityMeta>();
for (const def of ENTITY_DEFINITIONS) {
  ENTITY_LOOKUP.set(def.value, def);
  ENTITY_LOOKUP.set(def.value.toLowerCase(), def);
}

export const AUDIT_ACTION_FILTER_OPTIONS = ACTION_DEFINITIONS.filter(
  (item) => !['CREATE', 'UPDATE', 'DELETE', 'BACKUP_CREATE', 'BACKUP_RESTORE'].includes(item.value)
);

export const AUDIT_ENTITY_FILTER_OPTIONS = ENTITY_DEFINITIONS.filter(
  (item) => item.value !== 'personnel' // Keep capitalized 'Personnel' from enum alongside lowercase variants in lookup
);

export function normalizeAuditAction(action: string): string {
  const raw = String(action || '').trim();
  if (ACTION_LOOKUP.has(raw)) return ACTION_LOOKUP.get(raw)!.value;
  const snake = raw.toLowerCase().replace(/[\s-]+/g, '_');
  if (ACTION_LOOKUP.has(snake)) return ACTION_LOOKUP.get(snake)!.value;
  return raw;
}

export function getAuditActionMeta(action: string): AuditActionMeta {
  const raw = String(action || '').trim();
  const normalized = normalizeAuditAction(raw);
  const found = ACTION_LOOKUP.get(normalized) || ACTION_LOOKUP.get(raw.toLowerCase());
  if (found) return found;

  const lower = raw.toLowerCase();
  let tone: AuditTone = 'neutral';
  let icon: AuditIconKey = 'shield';
  if (lower.includes('delete') || lower.includes('purge') || lower.includes('trash') || lower.includes('reject') || lower.includes('fail') || lower.includes('lock')) {
    tone = 'danger';
    icon = 'trash';
  } else if (lower.includes('create') || lower.includes('approve') || lower.includes('restore') || lower.includes('save') || lower.includes('unlock')) {
    tone = 'success';
    icon = 'plus';
  } else if (lower.includes('update') || lower.includes('move') || lower.includes('plan') || lower.includes('link')) {
    tone = 'info';
    icon = 'edit';
  } else if (lower.includes('view') || lower.includes('download') || lower.includes('reindex')) {
    tone = 'view';
    icon = 'eye';
  } else if (lower.includes('login') || lower.includes('logout') || lower.includes('balance')) {
    tone = 'warning';
    icon = 'login';
  }

  const fallbackLabel = raw.replace(/_/g, ' ');
  return {
    value: raw,
    labelAr: fallbackLabel,
    labelFr: fallbackLabel,
    tone,
    icon,
  };
}

export function getAuditEntityMeta(entityType: string): AuditEntityMeta {
  const raw = String(entityType || '').trim();
  const found = ENTITY_LOOKUP.get(raw) || ENTITY_LOOKUP.get(raw.toLowerCase());
  if (found) return found;
  return {
    value: raw,
    labelAr: raw,
    labelFr: raw,
    tone: 'neutral',
    icon: 'shield',
  };
}

export function getToneBadgeClasses(tone: AuditTone): string {
  switch (tone) {
    case 'success':
      return 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800/70';
    case 'info':
      return 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/50 dark:text-blue-300 dark:border-blue-800/70';
    case 'danger':
      return 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800/70';
    case 'view':
      return 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/50 dark:text-indigo-300 dark:border-indigo-800/70';
    case 'warning':
      return 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800/70';
    default:
      return 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700';
  }
}

export function localizeUserRole(role: string | undefined, lang: AuditLang): string {
  const r = String(role || '').trim();
  const map: Record<string, { ar: string; fr: string }> = {
    Admin: { ar: 'مدير النظام', fr: 'Administrateur' },
    Director: { ar: 'المدير العام', fr: 'Directeur' },
    AdminDepartment: { ar: 'آمر المصلحة', fr: 'Chef de département' },
    AdminTuningDesk: { ar: 'مكتب الضبط', fr: 'Bureau d’ordre' },
    User: { ar: 'مستخدم', fr: 'Utilisateur' },
    'Unknown Role': { ar: 'دور غير محدد', fr: 'Rôle inconnu' },
  };
  return map[r]?.[lang] || r || (lang === 'ar' ? 'غير محدد' : 'Non défini');
}

function asRecord(val: unknown): Record<string, unknown> {
  if (val && typeof val === 'object' && !Array.isArray(val)) {
    return val as Record<string, unknown>;
  }
  return {};
}

function str(val: unknown): string {
  if (val === null || val === undefined) return '';
  if (typeof val === 'string') return val.trim();
  if (typeof val === 'number' || typeof val === 'boolean') return String(val);
  return '';
}

function num(val: unknown): number | null {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string' && val.trim() !== '' && !Number.isNaN(Number(val))) {
    return Number(val);
  }
  return null;
}

function pluralAr(count: number, one: string, two: string, few: string, many: string): string {
  if (count === 1) return `1 ${one}`;
  if (count === 2) return two;
  if (count >= 3 && count <= 10) return `${count} ${few}`;
  return `${count} ${many}`;
}

function formatDocumentTypeLabel(docType: string, lang: AuditLang): string {
  const lower = docType.toLowerCase();
  if (lower.includes('incoming') || lower === 'وارد') {
    return lang === 'ar' ? 'وارد' : 'entrant';
  }
  if (lower.includes('outgoing') || lower === 'صادر') {
    return lang === 'ar' ? 'صادر' : 'sortant';
  }
  return docType;
}

function formatAttendanceStatusLabel(status: string, lang: AuditLang): string {
  const s = status.trim().toLowerCase();
  const map: Record<string, { ar: string; fr: string }> = {
    present: { ar: 'حضور', fr: 'présence' },
    absent: { ar: 'غياب', fr: 'absence' },
    conge: { ar: 'عطلة / إجازة', fr: 'congé' },
    congé: { ar: 'عطلة / إجازة', fr: 'congé' },
    mission: { ar: 'مهمة', fr: 'mission' },
    maladie: { ar: 'رخصة مرضية', fr: 'congé maladie' },
    formation: { ar: 'تكوين', fr: 'formation' },
    retard: { ar: 'تأخير', fr: 'retard' },
  };
  return map[s]?.[lang] || status;
}

function formatIsoDateShort(raw: unknown): string {
  const s = str(raw);
  if (!s) return '';
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const parsed = new Date(s);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toISOString().slice(0, 10);
  }
  return s;
}

export function formatAuditSummary(log: Partial<AuditLog>, lang: AuditLang = 'ar'): string {
  const action = normalizeAuditAction(String(log.action || ''));
  const entityType = String(log.entityType || '');
  const entityId = str(log.entityId);
  const details = asRecord(log.details);
  const actionMeta = getAuditActionMeta(action);
  const entityMeta = getAuditEntityMeta(entityType);

  // 1. EMPTY_TRASH
  if (action === 'EMPTY_TRASH') {
    const incoming = num(details.incoming) || 0;
    const outgoing = num(details.outgoing) || 0;
    const folder = num(details.folder) || 0;
    const message = num(details.message) || num(details.messageCount) || 0;
    const personnel = num(details.personnel) || 0;
    const filesDeleted = num(details.totalFilesDeleted) || 0;
    const fallbackTotal = num(details.deletedCount) || num(details.count) || 0;

    if (lang === 'ar') {
      const parts: string[] = [];
      if (incoming > 0) parts.push(pluralAr(incoming, 'مستند وارد', 'مستندان وارودان', 'مستندات واردة', 'مستنداً وارداً'));
      if (outgoing > 0) parts.push(pluralAr(outgoing, 'مستند صادر', 'مستندان صادران', 'مستندات صادرة', 'مستنداً صادراً'));
      if (folder > 0) parts.push(pluralAr(folder, 'مجلد', 'مجلدان', 'مجلدات', 'مجلداً'));
      if (message > 0) parts.push(pluralAr(message, 'رسالة', 'رسالتان', 'رسائل', 'رسالة'));
      if (personnel > 0) parts.push(pluralAr(personnel, 'ملف موظف', 'ملفا موظفين', 'ملفات موظفين', 'ملف موظف'));
      if (parts.length === 0 && fallbackTotal > 0) {
        parts.push(pluralAr(fallbackTotal, 'عنصر', 'عنصران', 'عناصر', 'عنصراً'));
      }
      const filesSuffix = filesDeleted > 0 ? ` (${pluralAr(filesDeleted, 'مرفق محذوف', 'مرفقان محذوفان', 'مرفقات محذوفة', 'مرفقاً محذوفاً')})` : '';
      return parts.length > 0
        ? `إفراغ سلة المحذوفات: ${parts.join('، ')}${filesSuffix}`
        : 'إفراغ سلة المحذوفات بالكامل';
    }

    const partsFr: string[] = [];
    if (incoming > 0) partsFr.push(`${incoming} entrant${incoming > 1 ? 's' : ''}`);
    if (outgoing > 0) partsFr.push(`${outgoing} sortant${outgoing > 1 ? 's' : ''}`);
    if (folder > 0) partsFr.push(`${folder} dossier${folder > 1 ? 's' : ''}`);
    if (message > 0) partsFr.push(`${message} message${message > 1 ? 's' : ''}`);
    if (personnel > 0) partsFr.push(`${personnel} fiche${personnel > 1 ? 's' : ''} personnel`);
    if (partsFr.length === 0 && fallbackTotal > 0) {
      partsFr.push(`${fallbackTotal} élément${fallbackTotal > 1 ? 's' : ''}`);
    }
    const filesSuffixFr = filesDeleted > 0 ? ` (${filesDeleted} fichier${filesDeleted > 1 ? 's' : ''} supprimé${filesDeleted > 1 ? 's' : ''})` : '';
    return partsFr.length > 0
      ? `Vidage de la corbeille : ${partsFr.join(', ')}${filesSuffixFr}`
      : 'Vidage complet de la corbeille';
  }

  // 2. PERMANENT_DELETE (also backup restore audit logged with details.action === 'RESTORE_BACKUP')
  if (action === 'PERMANENT_DELETE') {
    if (str(details.action) === 'RESTORE_BACKUP') {
      const backupDate = formatIsoDateShort(details.backupDate);
      return lang === 'ar'
        ? `استعادة نسخة احتياطية${backupDate ? ` بتاريخ ${backupDate}` : ''}`
        : `Restauration de sauvegarde${backupDate ? ` du ${backupDate}` : ''}`;
    }

    const deletedFiles = num(details.deletedFilesCount) || 0;
    const hardDeleted = details.hardDeleted;
    if (entityType.toLowerCase() === 'message') {
      if (lang === 'ar') {
        const base = hardDeleted === false
          ? 'حذف نهائي لرسالة من سلة المستخدم الحالي'
          : 'حذف نهائي كامل لرسالة ومرفقاتها';
        return deletedFiles > 0 ? `${base} (${deletedFiles} مرفق)` : base;
      }
      const baseFr = hardDeleted === false
        ? 'Suppression définitive d’un message pour l’utilisateur courant'
        : 'Suppression définitive complète d’un message';
      return deletedFiles > 0 ? `${baseFr} (${deletedFiles} pièce${deletedFiles > 1 ? 's' : ''})` : baseFr;
    }

    if (lang === 'ar') {
      return `حذف نهائي لـ ${entityMeta.labelAr}${deletedFiles > 0 ? ` (مع ${deletedFiles} ملف مرفق)` : ''}`;
    }
    return `Suppression définitive (${entityMeta.labelFr})${deletedFiles > 0 ? ` avec ${deletedFiles} fichier(s)` : ''}`;
  }

  // 3. Attendance Batch Save
  if (action === 'attendance_batch_save') {
    const count = num(details.count) ?? num(details.savedCount) ?? 0;
    const date = formatIsoDateShort(details.date || entityId);
    if (lang === 'ar') {
      return `تسجيل حضور ${pluralAr(count, 'موظف', 'موظفين', 'موظفين', 'موظفاً')}${date ? ` ليوم ${date}` : ''}`;
    }
    return `Enregistrement de la présence de ${count} agent${count > 1 ? 's' : ''}${date ? ` pour le ${date}` : ''}`;
  }

  // 4. Annual Calendar Range Plan / Clear
  if (action === 'attendance_range_plan') {
    const count = num(details.count) ?? 0;
    const statusLabel = formatAttendanceStatusLabel(str(details.status) || 'conge', lang);
    const start = formatIsoDateShort(details.startDate);
    const end = formatIsoDateShort(details.endDate);
    const reason = str(details.reason);
    const isBatchDates = str(details.mode) === 'batch_dates';

    if (lang === 'ar') {
      const rangePart = isBatchDates
        ? `${pluralAr(count, 'يوم محدد', 'يومين محددين', 'أيام محددة', 'يوماً محدداً')}`
        : start && end && start !== end
        ? `من ${start} إلى ${end} (${count} أيام)`
        : start
        ? `ليوم ${start}`
        : `${count} أيام`;
      return `تخطيط ${statusLabel} — ${rangePart}${reason ? ` (${reason})` : ''}`;
    }
    const rangePartFr = isBatchDates
      ? `${count} jour${count > 1 ? 's' : ''} sélectionné${count > 1 ? 's' : ''}`
      : start && end && start !== end
      ? `du ${start} au ${end} (${count} j)`
      : start
      ? `le ${start}`
      : `${count} jour(s)`;
    return `Planification (${statusLabel}) — ${rangePartFr}${reason ? ` : ${reason}` : ''}`;
  }

  if (action === 'attendance_range_clear') {
    const count = num(details.deletedCount) ?? 0;
    const start = formatIsoDateShort(details.startDate);
    const end = formatIsoDateShort(details.endDate);
    if (lang === 'ar') {
      const rangeText = start && end && start !== end ? ` (${start} ← ${end})` : start ? ` (${start})` : '';
      return `إلغاء ${pluralAr(count, 'تسجيل حضور مخطط', 'تسجيلين مخططين', 'تسجيلات مخططة', 'تسجيلاً مخططاً')}${rangeText}`;
    }
    const rangeTextFr = start && end && start !== end ? ` (${start} → ${end})` : start ? ` (${start})` : '';
    return `Suppression de ${count} jour${count > 1 ? 's' : ''} planifié${count > 1 ? 's' : ''}${rangeTextFr}`;
  }

  // 5. Presence Settings Balance Change
  if (action === 'presence_settings_balance_change') {
    const year = str(details.year || entityId);
    const oldBalance = num(details.oldBalance);
    const newBalance = num(details.newBalance);
    if (lang === 'ar') {
      return `تعديل رصيد الإجازات السنوي${year ? ` لسنة ${year}` : ''}: من ${oldBalance ?? '—'} إلى ${newBalance ?? '—'} يوم`;
    }
    return `Solde annuel${year ? ` ${year}` : ''} modifié : ${oldBalance ?? '—'} → ${newBalance ?? '—'} j`;
  }

  // 6. Auth / Security events
  if (action === 'user_login') {
    const uname = str(details.username) || str(log.userDetails?.username);
    return lang === 'ar'
      ? `تسجيل دخول ناجح${uname ? ` للمستخدم « ${uname} »` : ''}`
      : `Connexion réussie${uname ? ` de « ${uname} »` : ''}`;
  }
  if (action === 'user_logout') {
    const uname = str(details.username) || str(log.userDetails?.username);
    return lang === 'ar'
      ? `تسجيل خروج${uname ? ` المستخدم « ${uname} »` : ''}`
      : `Déconnexion${uname ? ` de « ${uname} »` : ''}`;
  }
  if (action === 'LOGIN_FAILED' || action === 'ACCOUNT_LOCKED') {
    const uname = str(details.username) || str(details.email) || str(log.userDetails?.username);
    const attempts = num(details.attempts) ?? num(details.failedAttempts);
    if (lang === 'ar') {
      return `${action === 'ACCOUNT_LOCKED' ? 'قفل الحساب تلقائياً' : 'محاولة دخول فاشلة'}${uname ? ` للحساب « ${uname} »` : ''}${attempts ? ` (${attempts} محاولات)` : ''}`;
    }
    return `${action === 'ACCOUNT_LOCKED' ? 'Compte verrouillé' : 'Tentative de connexion échouée'}${uname ? ` pour « ${uname} »` : ''}${attempts ? ` (${attempts} tentatives)` : ''}`;
  }
  if (action === 'UNLOCK_ACCOUNT') {
    const uname = str(details.username) || str(log.userDetails?.username);
    return lang === 'ar'
      ? `فك قفل الحساب${uname ? ` « ${uname} »` : ''}`
      : `Déverrouillage du compte${uname ? ` « ${uname} »` : ''}`;
  }

  // 7. Documents
  if (action.startsWith('document_')) {
    const docType = str(details.documentType);
    const docTypeLabel = docType ? formatDocumentTypeLabel(docType, lang) : '';
    const serial = str(details.serialNumber);
    const subject = str(details.subject);
    const folderName = str(details.folderName);

    if (action === 'document_moved_to_folder' || action === 'document_removed_from_folder') {
      const target = subject || serial || (entityId && entityId !== 'none' ? `#${entityId.slice(-6)}` : '');
      if (lang === 'ar') {
        const verb = action === 'document_moved_to_folder' ? 'تصنيف المستند في مجلد' : 'إزالة المستند من مجلد';
        return `${verb}${folderName ? ` « ${folderName} »` : ''}${target ? ` — ${target}` : ''}`;
      }
      const verbFr = action === 'document_moved_to_folder' ? 'Classement dans le dossier' : 'Retrait du dossier';
      return `${verbFr}${folderName ? ` « ${folderName} »` : ''}${target ? ` — ${target}` : ''}`;
    }

    if (lang === 'ar') {
      const prefix = docTypeLabel ? `${actionMeta.labelAr} (${docTypeLabel})` : actionMeta.labelAr;
      const refPart = serial ? ` رقم ${serial}` : '';
      const subjPart = subject ? `: ${subject}` : '';
      return `${prefix}${refPart}${subjPart}`;
    }
    const prefixFr = docTypeLabel ? `${actionMeta.labelFr} (${docTypeLabel})` : actionMeta.labelFr;
    const refPartFr = serial ? ` n° ${serial}` : '';
    const subjPartFr = subject ? ` : ${subject}` : '';
    return `${prefixFr}${refPartFr}${subjPartFr}`;
  }

  // 8. Folders
  if (action.startsWith('folder_')) {
    const folderName = str(details.folderName) || str(details.name);
    return lang === 'ar'
      ? `${actionMeta.labelAr}${folderName ? ` « ${folderName} »` : ''}`
      : `${actionMeta.labelFr}${folderName ? ` « ${folderName} »` : ''}`;
  }

  // 9. Users
  if (action.startsWith('user_')) {
    const uname = str(details.username);
    const roleLabel = details.role ? localizeUserRole(str(details.role), lang) : '';
    if (lang === 'ar') {
      return `${actionMeta.labelAr}${uname ? ` « ${uname} »` : ''}${roleLabel ? ` (${roleLabel})` : ''}`;
    }
    return `${actionMeta.labelFr}${uname ? ` « ${uname} »` : ''}${roleLabel ? ` (${roleLabel})` : ''}`;
  }

  // 10. Personnel
  if (action.startsWith('personnel_')) {
    const fullName = [str(details.prenom), str(details.nom)].filter(Boolean).join(' ') || str(details.fullName);
    const linkedUsername = str(details.username);
    if (action === 'personnel_link_user' && linkedUsername) {
      return lang === 'ar'
        ? `ربط ملف الموظف بحساب المستخدم « ${linkedUsername} »`
        : `Liaison de l’agent au compte « ${linkedUsername} »`;
    }
    if (action === 'personnel_photo_upload') {
      return lang === 'ar' ? 'رفع وتحديث الصورة الشخصية للموظف' : 'Mise à jour de la photo de l’agent';
    }
    const docSubject = str(details.subject) || str(details.documentType);
    if ((action === 'personnel_document_link' || action === 'personnel_document_unlink') && docSubject) {
      return lang === 'ar'
        ? `${actionMeta.labelAr}: ${docSubject}`
        : `${actionMeta.labelFr} : ${docSubject}`;
    }
    return lang === 'ar'
      ? `${actionMeta.labelAr}${fullName ? ` — ${fullName}` : ''}`
      : `${actionMeta.labelFr}${fullName ? ` — ${fullName}` : ''}`;
  }

  // 11. Attendance declarations & Stages
  if (action.startsWith('attendance_declaration_')) {
    const reason = str(details.reason) || str(details.type) || str(details.motif);
    const date = formatIsoDateShort(details.date || details.startDate);
    return lang === 'ar'
      ? `${actionMeta.labelAr}${reason ? `: ${reason}` : ''}${date ? ` (${date})` : ''}`
      : `${actionMeta.labelFr}${reason ? ` : ${reason}` : ''}${date ? ` (${date})` : ''}`;
  }

  if (action.startsWith('rh_stage_')) {
    const title = str(details.title) || str(details.nom) || str(details.stagiaire);
    return lang === 'ar'
      ? `${actionMeta.labelAr}${title ? ` — ${title}` : ''}`
      : `${actionMeta.labelFr}${title ? ` — ${title}` : ''}`;
  }

  // 12. Reindex / Backups
  if (action === 'REINDEX') {
    const count = num(details.count) ?? num(details.indexedCount);
    return lang === 'ar'
      ? `إعادة فهرسة محرك البحث${count !== null ? ` (${count} وثيقة)` : ''}`
      : `Réindexation du moteur de recherche${count !== null ? ` (${count} document(s))` : ''}`;
  }

  // 13. Fallback from remaining readable keys
  const ignoredKeys = new Set(['userAgent', 'password', 'token', 'stack']);
  const summaryPairs = Object.entries(details)
    .filter(([k, v]) => !ignoredKeys.has(k) && v !== null && v !== undefined && v !== '' && typeof v !== 'object')
    .slice(0, 3)
    .map(([k, v]) => `${k}: ${String(v)}`);

  if (summaryPairs.length > 0) {
    return `${lang === 'ar' ? actionMeta.labelAr : actionMeta.labelFr} — ${summaryPairs.join(' · ')}`;
  }

  const ref = entityId && entityId !== 'none' && entityId !== 'bulk' ? ` (${entityId.slice(-8)})` : '';
  return `${lang === 'ar' ? actionMeta.labelAr : actionMeta.labelFr} — ${lang === 'ar' ? entityMeta.labelAr : entityMeta.labelFr}${ref}`;
}
