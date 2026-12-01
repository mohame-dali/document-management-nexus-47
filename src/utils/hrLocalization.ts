export type HrUiLanguage = 'ar' | 'fr';

interface BilingualEntry {
  ar: string;
  fr: string;
}

const ARABIC_CHAR_RE = /[\u0600-\u06FF]/;

/**
 * Normalize raw keys/labels for accent-, case-, punctuation-, and underscore-insensitive lookup.
 */
export function normalizeHrKey(value: string | null | undefined): string {
  if (!value) return '';
  return String(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[_/\\\-’'`]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const LEAVE_REASON_DICT: Record<string, BilingualEntry> = {
  // Seeded canonical codes + raw/typo variants
  'conge annuel': { ar: 'عطلة سنوية', fr: 'Congé annuel' },
  'conge annuelle': { ar: 'عطلة سنوية', fr: 'Congé annuel' },
  'annuel': { ar: 'عطلة سنوية', fr: 'Congé annuel' },
  'عطلة سنوية': { ar: 'عطلة سنوية', fr: 'Congé annuel' },
  'إجازة سنوية': { ar: 'إجازة سنوية', fr: 'Congé annuel' },

  'conge mensul': { ar: 'إجازة شهرية', fr: 'Congé mensuel' },
  'conge mensuel': { ar: 'إجازة شهرية', fr: 'Congé mensuel' },
  'conge mensuelle': { ar: 'إجازة شهرية', fr: 'Congé mensuel' },
  'mensuel': { ar: 'إجازة شهرية', fr: 'Congé mensuel' },
  'mensul': { ar: 'إجازة شهرية', fr: 'Congé mensuel' },
  'إجازة شهرية': { ar: 'إجازة شهرية', fr: 'Congé mensuel' },

  'conge exceptionnel': { ar: 'عطلة استثنائية', fr: 'Congé exceptionnel' },
  'exceptionnel': { ar: 'عطلة استثنائية', fr: 'Congé exceptionnel' },
  'عطلة استثنائية': { ar: 'عطلة استثنائية', fr: 'Congé exceptionnel' },

  'conge maladie': { ar: 'عطلة مرضية', fr: 'Congé maladie' },
  'maladie': { ar: 'عطلة مرضية', fr: 'Congé maladie' },
  'malade': { ar: 'عطلة مرضية', fr: 'Congé maladie' },
  'عطلة مرضية': { ar: 'عطلة مرضية', fr: 'Congé maladie' },

  'conge maternite': { ar: 'عطلة أمومة', fr: 'Congé de maternité' },
  'maternite': { ar: 'عطلة أمومة', fr: 'Congé de maternité' },
  'عطلة أمومة': { ar: 'عطلة أمومة', fr: 'Congé de maternité' },

  'conge paternite': { ar: 'عطلة أبوة', fr: 'Congé de paternité' },
  'paternite': { ar: 'عطلة أبوة', fr: 'Congé de paternité' },
  'عطلة أبوة': { ar: 'عطلة أبوة', fr: 'Congé de paternité' },

  'conge sans solde': { ar: 'عطلة بدون راتب', fr: 'Congé sans solde' },
  'sans solde': { ar: 'عطلة بدون راتب', fr: 'Congé sans solde' },
  'عطلة بدون راتب': { ar: 'عطلة بدون راتب', fr: 'Congé sans solde' },

  'absence injustifiee': { ar: 'غياب غير مبرر', fr: 'Absence injustifiée' },
  'absence injustifie': { ar: 'غياب غير مبرر', fr: 'Absence injustifiée' },
  'absence': { ar: 'غياب غير مبرر', fr: 'Absence injustifiée' },
  'absent': { ar: 'غائب', fr: 'Absent' },
  'غياب غير مبرر': { ar: 'غياب غير مبرر', fr: 'Absence injustifiée' },

  'formation': { ar: 'تكوين', fr: 'Formation' },
  'en formation': { ar: 'تكوين', fr: 'Formation' },
  'تكوين': { ar: 'تكوين', fr: 'Formation' },

  'mission': { ar: 'مهمة عمل', fr: 'Mission' },
  'en mission': { ar: 'مهمة عمل', fr: 'Mission' },
  'ordre de mission': { ar: 'مهمة عمل', fr: 'Mission' },
  'مهمة عمل': { ar: 'مهمة عمل', fr: 'Mission' },

  'service': { ar: 'تكليف بخدمة', fr: 'Service / Commission' },
  'en service': { ar: 'تكليف بخدمة', fr: 'Service / Commission' },
  'commission de service': { ar: 'تكليف بخدمة', fr: 'Service / Commission' },
  'تكليف بخدمة': { ar: 'تكليف بخدمة', fr: 'Service / Commission' },

  'recuperation': { ar: 'إسترجاع', fr: 'Récupération' },
  'recup': { ar: 'إسترجاع', fr: 'Récupération' },
  'إسترجاع': { ar: 'إسترجاع', fr: 'Récupération' },
  'استرجاع': { ar: 'إسترجاع', fr: 'Récupération' },

  'detachement externe': { ar: 'إلحاق خارجي', fr: 'Détachement externe' },
  'detachement': { ar: 'إلحاق خارجي', fr: 'Détachement externe' },
  'إلحاق خارجي': { ar: 'إلحاق خارجي', fr: 'Détachement externe' },

  'disponibilite': { ar: 'إحالة على عدم المباشرة', fr: 'Mise en disponibilité' },
  'mise en disponibilite': { ar: 'إحالة على عدم المباشرة', fr: 'Mise en disponibilité' },
  'إحالة على عدم المباشرة': { ar: 'إحالة على عدم المباشرة', fr: 'Mise en disponibilité' },

  'greve': { ar: 'إضراب', fr: 'Grève' },
  'إضراب': { ar: 'إضراب', fr: 'Grève' },

  'retard': { ar: 'تأخر', fr: 'En retard' },
  'en retard': { ar: 'تأخر', fr: 'En retard' },
  'تأخر': { ar: 'تأخر', fr: 'En retard' },

  'present': { ar: 'حاضر', fr: 'Présent' },
  'presente': { ar: 'حاضر', fr: 'Présent' },
  'حاضر': { ar: 'حاضر', fr: 'Présent' },

  'unrecorded': { ar: 'غير مسجل', fr: 'Non saisi' },
  'non saisi': { ar: 'غير مسجل', fr: 'Non saisi' },
  'غير مسجل': { ar: 'غير مسجل', fr: 'Non saisi' },

  'autre': { ar: 'أخرى', fr: 'Autre' },
  'other': { ar: 'أخرى', fr: 'Autre' },
};

const DEPARTMENT_DICT: Record<string, BilingualEntry> = {
  'bureau director': { ar: 'مكتب المدير', fr: 'Bureau Directeur' },
  'bureau directeur': { ar: 'مكتب المدير', fr: 'Bureau Directeur' },
  'bureau du directeur': { ar: 'مكتب المدير', fr: 'Bureau Directeur' },
  'direction generale': { ar: 'الإدارة العامة', fr: 'Direction Générale' },
  'direction': { ar: 'الإدارة العامة', fr: 'Direction' },
  'dg': { ar: 'الإدارة العامة', fr: 'Direction Générale' },
  'bd': { ar: 'مكتب المدير', fr: 'Bureau Directeur' },
  'dir': { ar: 'مكتب المدير', fr: 'Bureau Directeur' },
  'مكتب المدير': { ar: 'مكتب المدير', fr: 'Bureau Directeur' },
  'الإدارة العامة': { ar: 'الإدارة العامة', fr: 'Direction Générale' },

  'rh': { ar: 'الموارد البشرية', fr: 'Ressources Humaines' },
  'hr': { ar: 'الموارد البشرية', fr: 'Ressources Humaines' },
  'ressources humaines': { ar: 'الموارد البشرية', fr: 'Ressources Humaines' },
  'departement rh': { ar: 'الموارد البشرية', fr: 'Ressources Humaines' },
  'service rh': { ar: 'مصلحة الموارد البشرية', fr: 'Service Ressources Humaines' },
  'الموارد البشرية': { ar: 'الموارد البشرية', fr: 'Ressources Humaines' },

  'bo': { ar: 'مكتب الضبط', fr: "Bureau d'Ordre" },
  'bureau d ordre': { ar: 'مكتب الضبط', fr: "Bureau d'Ordre" },
  'bureau ordre': { ar: 'مكتب الضبط', fr: "Bureau d'Ordre" },
  'مكتب الضبط': { ar: 'مكتب الضبط', fr: "Bureau d'Ordre" },

  'labo': { ar: 'المخبر', fr: 'Laboratoire' },
  'laboratoire': { ar: 'المخبر', fr: 'Laboratoire' },
  'service labo': { ar: 'مصلحة المخبر', fr: 'Service Laboratoire' },
  'service laboratoire': { ar: 'مصلحة المخبر', fr: 'Service Laboratoire' },
  'departement laboratoire': { ar: 'مصلحة المخبر', fr: 'Département Laboratoire' },
  'المخبر': { ar: 'المخبر', fr: 'Laboratoire' },

  'qt': { ar: 'الجودة', fr: 'Qualité' },
  'qualite': { ar: 'الجودة', fr: 'Qualité' },
  'service qualite': { ar: 'مصلحة الجودة', fr: 'Service Qualité' },
  'controle qualite': { ar: 'مراقبة الجودة', fr: 'Contrôle Qualité' },
  'الجودة': { ar: 'الجودة', fr: 'Qualité' },

  'it': { ar: 'الإعلامية', fr: 'Informatique' },
  'informatique': { ar: 'الإعلامية', fr: 'Informatique' },
  'service informatique': { ar: 'مصلحة الإعلامية', fr: 'Service Informatique' },
  'systemes d information': { ar: 'نظم المعلومات', fr: "Systèmes d'Information" },
  'systeme d information': { ar: 'نظم المعلومات', fr: "Système d'Information" },
  'الإعلامية': { ar: 'الإعلامية', fr: 'Informatique' },

  'finance': { ar: 'الشؤون المالية', fr: 'Finances' },
  'finances': { ar: 'الشؤون المالية', fr: 'Finances' },
  'comptabilite': { ar: 'المحاسبة', fr: 'Comptabilité' },
  'finances et comptabilite': { ar: 'الشؤون المالية والمحاسبة', fr: 'Finances et Comptabilité' },
  'service financier': { ar: 'المصلحة المالية', fr: 'Service Financier' },
  'affaires financieres': { ar: 'الشؤون المالية', fr: 'Affaires Financières' },

  'technique': { ar: 'المصلحة التقنية', fr: 'Service Technique' },
  'service technique': { ar: 'المصلحة التقنية', fr: 'Service Technique' },
  'maintenance': { ar: 'الصيانة', fr: 'Maintenance' },
  'service maintenance': { ar: 'مصلحة الصيانة', fr: 'Service Maintenance' },
  'securite': { ar: 'الأمن والسلامة', fr: 'Sécurité' },
  'archive': { ar: 'الأرشيف', fr: 'Archives' },
  'archives': { ar: 'الأرشيف', fr: 'Archives' },
  'logistique': { ar: 'اللوجستيك', fr: 'Logistique' },
  'moyens generaux': { ar: 'الوسائل العامة', fr: 'Moyens Généraux' },
  'juridique': { ar: 'الشؤون القانونية', fr: 'Affaires Juridiques' },
  'affaires juridiques': { ar: 'الشؤون القانونية', fr: 'Affaires Juridiques' },
  'administratif': { ar: 'الشؤون الإدارية', fr: 'Affaires Administratives' },
  'affaires administratives': { ar: 'الشؤون الإدارية', fr: 'Affaires Administratives' },
  'secretariat': { ar: 'الكتابة العامة', fr: 'Secrétariat' },
};

const ROLE_OR_POSTE_DICT: Record<string, BilingualEntry> = {
  'chef labo': { ar: 'رئيس المخبر', fr: 'Chef de laboratoire' },
  'chef de labo': { ar: 'رئيس المخبر', fr: 'Chef de laboratoire' },
  'chef laboratoire': { ar: 'رئيس المخبر', fr: 'Chef de laboratoire' },
  'chef de laboratoire': { ar: 'رئيس المخبر', fr: 'Chef de laboratoire' },
  'رئيس المخبر': { ar: 'رئيس المخبر', fr: 'Chef de laboratoire' },

  'chef service': { ar: 'رئيس مصلحة', fr: 'Chef de service' },
  'chef de service': { ar: 'رئيس مصلحة', fr: 'Chef de service' },
  'رئيس مصلحة': { ar: 'رئيس مصلحة', fr: 'Chef de service' },

  'chef departement': { ar: 'آمر المصلحة', fr: 'Chef de département' },
  'chef de departement': { ar: 'آمر المصلحة', fr: 'Chef de département' },
  'admindepartment': { ar: 'آمر المصلحة', fr: 'Chef de département' },
  'رئيس قسم': { ar: 'آمر المصلحة', fr: 'Chef de département' },

  'bureau director': { ar: 'مكتب المدير', fr: 'Bureau Directeur' },
  'bureau directeur': { ar: 'مكتب المدير', fr: 'Bureau Directeur' },
  'directeur': { ar: 'المدير', fr: 'Directeur' },
  'director': { ar: 'المدير', fr: 'Directeur' },
  'directeur general': { ar: 'المدير العام', fr: 'Directeur Général' },

  'responsable rh': { ar: 'مسؤول الموارد البشرية', fr: 'Responsable RH' },
  'chef rh': { ar: 'رئيس مصلحة الموارد البشرية', fr: 'Chef Service RH' },
  'gestionnaire rh': { ar: 'متصرف الموارد البشرية', fr: 'Gestionnaire RH' },
  'rh manager': { ar: 'مسؤول الموارد البشرية', fr: 'Responsable RH' },

  'admintuningdesk': { ar: 'عون مكتب الضبط', fr: "Agent Bureau d'Ordre" },
  'agent bo': { ar: 'عون مكتب الضبط', fr: "Agent Bureau d'Ordre" },
  'responsable bo': { ar: 'مسؤول مكتب الضبط', fr: "Responsable Bureau d'Ordre" },
  'admin': { ar: 'مدير النظام', fr: 'Administrateur' },
  'administrateur': { ar: 'مدير النظام', fr: 'Administrateur' },
  'user': { ar: 'عون', fr: 'Agent' },
  'utilisateur': { ar: 'مستخدم', fr: 'Utilisateur' },
  'agent': { ar: 'عون', fr: 'Agent' },
  'employe': { ar: 'موظف', fr: 'Employé' },
  'technicien': { ar: 'تقني', fr: 'Technicien' },
  'technicien superieur': { ar: 'تقني سامي', fr: 'Technicien Supérieur' },
  'ingenieur': { ar: 'مهندس', fr: 'Ingénieur' },
  'secretaire': { ar: 'كاتب إدارة', fr: 'Secrétaire' },
  'stagiaire': { ar: 'متربص', fr: 'Stagiaire' },
  'chauffeur': { ar: 'سائق', fr: 'Chauffeur' },
  'gardien': { ar: 'حارس', fr: 'Gardien' },
  'agent de securite': { ar: 'عون أمن', fr: 'Agent de sécurité' },
};

const MONTH_ENTRIES: Record<number, BilingualEntry> = {
  1: { ar: 'جانفي', fr: 'Janvier' },
  2: { ar: 'فيفري', fr: 'Février' },
  3: { ar: 'مارس', fr: 'Mars' },
  4: { ar: 'أفريل', fr: 'Avril' },
  5: { ar: 'ماي', fr: 'Mai' },
  6: { ar: 'جوان', fr: 'Juin' },
  7: { ar: 'جويلية', fr: 'Juillet' },
  8: { ar: 'أوت', fr: 'Août' },
  9: { ar: 'سبتمبر', fr: 'Septembre' },
  10: { ar: 'أكتوبر', fr: 'Octobre' },
  11: { ar: 'نوفمبر', fr: 'Novembre' },
  12: { ar: 'ديسمبر', fr: 'Décembre' },
};

const MONTH_NAME_TO_NUMBER: Record<string, number> = {
  janvier: 1,
  january: 1,
  jan: 1,
  fevrier: 2,
  february: 2,
  feb: 2,
  mars: 3,
  march: 3,
  mar: 3,
  avril: 4,
  april: 4,
  apr: 4,
  mai: 5,
  may: 5,
  juin: 6,
  june: 6,
  jun: 6,
  juillet: 7,
  july: 7,
  jul: 7,
  aout: 8,
  august: 8,
  aug: 8,
  septembre: 9,
  september: 9,
  sep: 9,
  sept: 9,
  octobre: 10,
  october: 10,
  oct: 10,
  novembre: 11,
  november: 11,
  nov: 11,
  decembre: 12,
  december: 12,
  dec: 12,
};

function looksLikeRawKey(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return false;
  if (trimmed.includes('_')) return true;
  const normalized = normalizeHrKey(trimmed);
  return Boolean(
    LEAVE_REASON_DICT[normalized] ||
      DEPARTMENT_DICT[normalized] ||
      ROLE_OR_POSTE_DICT[normalized]
  );
}

/**
 * Localize an HR leave/absence reason code or raw label to clean Arabic or French.
 * Handles DB codes (`conge_annuel`), raw French strings/typos (`conge mensul`), and partial DB labels.
 */
export function localizeLeaveReason(
  codeOrLabel: string | null | undefined,
  options?: {
    labelAr?: string | null;
    labelFr?: string | null;
  },
  lang: HrUiLanguage = 'ar'
): string {
  const candidates = [codeOrLabel, options?.labelAr, options?.labelFr];

  // Check if any candidate maps to our canonical dictionary first when raw DB key/typo is suspected
  for (const candidate of candidates) {
    if (!candidate) continue;
    const normalized = normalizeHrKey(candidate);
    const dictHit = LEAVE_REASON_DICT[normalized];
    if (dictHit) {
      return lang === 'ar' ? dictHit.ar : dictHit.fr;
    }
  }

  // Otherwise use explicit DB localized label if it matches target language script and isn't a raw key
  if (lang === 'ar' && options?.labelAr && ARABIC_CHAR_RE.test(options.labelAr) && !looksLikeRawKey(options.labelAr)) {
    return options.labelAr.trim();
  }
  if (lang === 'fr' && options?.labelFr && !ARABIC_CHAR_RE.test(options.labelFr) && !looksLikeRawKey(options.labelFr)) {
    return options.labelFr.trim();
  }

  if (lang === 'ar' && options?.labelAr?.trim()) {
    return options.labelAr.trim();
  }
  if (lang === 'fr' && options?.labelFr?.trim()) {
    return options.labelFr.trim();
  }

  const raw = (codeOrLabel || '').trim();
  if (!raw) {
    return lang === 'ar' ? 'غائب' : 'Absent';
  }
  return raw.includes('_') ? raw.replace(/_/g, ' ') : raw;
}

/**
 * Localize a department name or raw key (e.g. `bureau director`, `rh`, `labo`).
 */
export function localizeDepartmentName(
  rawName: string | null | undefined,
  lang: HrUiLanguage = 'ar'
): string {
  const trimmed = (rawName || '').trim();
  if (!trimmed) return '';

  const normalized = normalizeHrKey(trimmed);
  const directHit = DEPARTMENT_DICT[normalized];
  if (directHit) {
    return lang === 'ar' ? directHit.ar : directHit.fr;
  }

  return trimmed;
}

/**
 * Localize an employee role / job title (`poste`, `posteActuel`, role key).
 */
export function localizeRoleOrPoste(
  rawPosteOrRole: string | null | undefined,
  lang: HrUiLanguage = 'ar'
): string {
  const trimmed = (rawPosteOrRole || '').trim();
  if (!trimmed) return '';

  const normalized = normalizeHrKey(trimmed);
  const dictHit = ROLE_OR_POSTE_DICT[normalized];
  if (dictHit) {
    return lang === 'ar' ? dictHit.ar : dictHit.fr;
  }

  return trimmed;
}

/**
 * Localize a month number (1-12) or raw month name to clean Arabic or French.
 */
export function localizeMonthName(
  month: number | string | null | undefined,
  lang: HrUiLanguage = 'ar'
): string {
  if (month === null || month === undefined || month === '') return '';

  if (typeof month === 'number') {
    const entry = MONTH_ENTRIES[month];
    return entry ? (lang === 'ar' ? entry.ar : entry.fr) : String(month);
  }

  const trimmed = String(month).trim();
  const numeric = Number(trimmed);
  if (Number.isInteger(numeric) && MONTH_ENTRIES[numeric]) {
    return lang === 'ar' ? MONTH_ENTRIES[numeric].ar : MONTH_ENTRIES[numeric].fr;
  }

  const normalized = normalizeHrKey(trimmed);
  const mappedNum = MONTH_NAME_TO_NUMBER[normalized];
  if (mappedNum && MONTH_ENTRIES[mappedNum]) {
    return lang === 'ar' ? MONTH_ENTRIES[mappedNum].ar : MONTH_ENTRIES[mappedNum].fr;
  }

  return trimmed;
}
