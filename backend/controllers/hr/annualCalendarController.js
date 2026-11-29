const mongoose = require('mongoose');
const Attendance = require('../../models/Attendance');
const PresenceSettings = require('../../models/PresenceSettings');
const LeaveReason = require('../../models/LeaveReason');
const Personnel = require('../../models/Personnel');
const User = require('../../models/User');
const { logAuditAction } = require('../../utils/auditLogger');
const { extractId, resolveAttendanceDepartmentScope } = require('../../utils/attendanceScopeHelper');

const DEFAULT_DEDUCTIBLE_MOTIFS = [
  'conge_annuel',
  'conge_mensuel',
  'absence_injustifiee',
  'recuperation',
  'conge_exceptionnel',
];

const SYSTEM_MOTIFS = [
  'conge_annuel',
  'conge_mensuel',
  'absence_injustifiee',
  'recuperation',
  'conge_exceptionnel',
  'conge_maladie',
  'conge_maternite',
  'conge_paternite',
  'formation',
  'mission',
  'service',
  'detachement_externe',
  'disponibilite',
  'greve',
  'sans_solde',
  'conge_sans_solde',
];

const MAX_PLANNING_RANGE_DAYS = 366;
const TIME_HHMM_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

const toTrimmedString = (value, maxLength = 500) => {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLength);
};

const parseDateToUTCStartOfDay = (dateInput) => {
  if (dateInput === undefined || dateInput === null || dateInput === '') {
    const now = new Date();
    return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 0, 0, 0, 0));
  }
  if (typeof dateInput !== 'string' && !(dateInput instanceof Date)) {
    throw new Error('Format de date invalide');
  }
  const str = dateInput instanceof Date ? dateInput.toISOString() : String(dateInput).trim();
  const ymdMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(str);
  if (ymdMatch) {
    const year = parseInt(ymdMatch[1], 10);
    const month = parseInt(ymdMatch[2], 10);
    const day = parseInt(ymdMatch[3], 10);
    const d = new Date(Date.UTC(year, month - 1, day, 0, 0, 0, 0));
    if (d.getUTCFullYear() !== year || d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day) {
      throw new Error('Format de date invalide');
    }
    return d;
  }
  const d = new Date(str);
  if (Number.isNaN(d.getTime())) {
    throw new Error('Format de date invalide');
  }
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 0, 0, 0, 0));
};

const getHolidayDateStringsSet = (joursFeries = []) => {
  const set = new Set();
  if (!Array.isArray(joursFeries)) return set;
  for (const jf of joursFeries) {
    const rawDate = jf && typeof jf === 'object' && jf.date ? jf.date : jf;
    if (!rawDate) continue;
    try {
      const utcStart = parseDateToUTCStartOfDay(rawDate);
      set.add(utcStart.toISOString().split('T')[0]);
    } catch {
      // Ignore invalid holiday entries
    }
  }
  return set;
};

const isWeekendOrHoliday = (dateInput, joursWeekend = [0, 6], holidayDatesSet = new Set()) => {
  if (!dateInput) return false;
  let utcStart;
  try {
    utcStart = parseDateToUTCStartOfDay(dateInput);
  } catch {
    return false;
  }
  const weekendDays = Array.isArray(joursWeekend) && joursWeekend.length > 0 ? joursWeekend : [0, 6];
  if (weekendDays.includes(utcStart.getUTCDay())) {
    return true;
  }
  const isoDay = utcStart.toISOString().split('T')[0];
  return holidayDatesSet.has(isoDay);
};

const normalizeDetailsMotif = (raw, fallbackComment = '') => {
  const safeRaw = raw && typeof raw === 'object' ? raw : {};
  let formationDocId = safeRaw.formationDocumentId || null;
  if (formationDocId && typeof formationDocId === 'object' && formationDocId._id) {
    formationDocId = formationDocId._id;
  }
  if (!formationDocId || !mongoose.Types.ObjectId.isValid(String(formationDocId))) {
    formationDocId = null;
  }

  return {
    serviceNom: toTrimmedString(safeRaw.serviceNom ?? safeRaw.nomService, 200),
    missionLieu: toTrimmedString(safeRaw.missionLieu ?? safeRaw.lieuMission, 200),
    missionObjet: toTrimmedString(safeRaw.missionObjet ?? safeRaw.objetMission, 300),
    formationIntitule: toTrimmedString(safeRaw.formationIntitule ?? safeRaw.intituleFormation, 200),
    formationOrganisme: toTrimmedString(safeRaw.formationOrganisme ?? safeRaw.organismeFormation, 200),
    formationDuree: toTrimmedString(safeRaw.formationDuree ?? safeRaw.dureeFormation, 100),
    formationDocumentId: formationDocId,
    commentaire: toTrimmedString(
      safeRaw.commentaire ?? safeRaw.notes ?? safeRaw.remarks ?? fallbackComment,
      500
    ),
  };
};

const withDetailsMotifAliases = (attendance) => {
  if (!attendance || !attendance.detailsMotif || typeof attendance.detailsMotif !== 'object') {
    return attendance;
  }
  const d = attendance.detailsMotif;
  const serviceNom = d.serviceNom ?? d.nomService ?? '';
  const missionLieu = d.missionLieu ?? d.lieuMission ?? '';
  const missionObjet = d.missionObjet ?? d.objetMission ?? '';
  const formationIntitule = d.formationIntitule ?? d.intituleFormation ?? '';
  const formationOrganisme = d.formationOrganisme ?? d.organismeFormation ?? '';
  const formationDuree = d.formationDuree ?? d.dureeFormation ?? '';

  return {
    ...attendance,
    detailsMotif: {
      ...d,
      serviceNom,
      missionLieu,
      missionObjet,
      formationIntitule,
      formationOrganisme,
      formationDuree,
      nomService: serviceNom,
      lieuMission: missionLieu,
      objetMission: missionObjet,
      intituleFormation: formationIntitule,
      organismeFormation: formationOrganisme,
      dureeFormation: formationDuree,
    },
  };
};

const resolveLinkedDepartmentForPersonnel = async (personnel, scope) => {
  const direct = extractId(personnel.activeDepartment);
  if (direct) return direct;
  if (Array.isArray(personnel.departments) && personnel.departments.length > 0) {
    const firstDept = extractId(personnel.departments[0]);
    if (firstDept) return firstDept;
  }

  try {
    const linkedUsers = await User.find({
      $or: [
        { personnelId: personnel._id },
        ...(personnel.userId ? [{ _id: personnel.userId }] : []),
      ],
      isDeleted: { $ne: true },
    })
      .select('_id role activeDepartment')
      .lean();
    const linked = Array.isArray(linkedUsers) ? linkedUsers[0] : null;
    if (linked) {
      const uDept = extractId(linked.activeDepartment);
      if (uDept) return uDept;
      if (linked.role === 'Director' && scope.bdDeptId) return scope.bdDeptId;
      if (linked.role === 'AdminTuningDesk' && scope.boDeptId) return scope.boDeptId;
    }
  } catch {
    // Fallback gracefully in isolated unit tests
  }

  return null;
};

const verifyPersonnelScope = async (req, personnelId) => {
  if (!mongoose.Types.ObjectId.isValid(String(personnelId))) {
    return { errorStatus: 400, errorMessage: 'Identifiant de personnel invalide' };
  }

  const personnel = await Personnel.findOne({
    _id: personnelId,
    isDeleted: { $ne: true },
  })
    .select('nom prenom cin matricule grade poste posteActuel photo statut activeDepartment departments userId')
    .populate('activeDepartment', 'name code description')
    .lean();

  if (!personnel) {
    return { errorStatus: 404, errorMessage: 'Personnel introuvable' };
  }

  const scope = await resolveAttendanceDepartmentScope(req);
  const resolvedDeptId = await resolveLinkedDepartmentForPersonnel(personnel, scope);

  if (!scope.isUnrestricted) {
    const deptCandidates = [
      resolvedDeptId,
      extractId(personnel.activeDepartment),
      ...(Array.isArray(personnel.departments) ? personnel.departments.map(extractId) : []),
    ].filter(Boolean);

    const hasAllowedDept = deptCandidates.some((dId) => scope.allowedDepartmentIds.includes(dId));
    if (!hasAllowedDept) {
      return {
        errorStatus: 403,
        errorMessage: 'Accès refusé aux agents hors de votre département',
      };
    }
  }

  return {
    errorStatus: null,
    errorMessage: null,
    personnel,
    scope,
    resolvedDepartmentId: resolvedDeptId || scope.userDeptId || extractId(req.user?.activeDepartment),
  };
};

// @desc    Obtenir le calendrier annuel complet et le solde d'un employé
// @route   GET /api/hr/personnel/:id/annual-calendar
// @access  Private (Admin, Director/Directeur, AdminDepartment RH ou du département)
const getPersonnelAnnualCalendar = async (req, res, next) => {
  try {
    const { id } = req.params;
    const rawYear = req.query.year;

    const targetYear = rawYear !== undefined ? parseInt(String(rawYear), 10) : new Date().getUTCFullYear();
    if (Number.isNaN(targetYear) || targetYear < 1900 || targetYear > 2100) {
      return res.status(400).json({ success: false, message: 'Année invalide' });
    }

    const access = await verifyPersonnelScope(req, id);
    if (access.errorStatus) {
      return res.status(access.errorStatus).json({ success: false, message: access.errorMessage });
    }

    const start = new Date(Date.UTC(targetYear, 0, 1, 0, 0, 0, 0));
    const end = new Date(Date.UTC(targetYear, 11, 31, 23, 59, 59, 999));

    const [rawRecords, rawSettings, leaveReasons] = await Promise.all([
      Attendance.find({
        personnelId: id,
        date: { $gte: start, $lte: end },
      })
        .sort({ date: 1 })
        .populate('detailsMotif.formationDocumentId', 'label reference dateDocument')
        .lean(),
      PresenceSettings.findOne({ annee: targetYear }).lean(),
      LeaveReason.find({ isActive: true }).sort({ order: 1 }).lean(),
    ]);

    const settings = rawSettings || {
      annee: targetYear,
      soldeAnnuelDefaut: 45,
      motifsDeductibles: DEFAULT_DEDUCTIBLE_MOTIFS,
      joursWeekend: [0, 6],
      joursFeries: [],
      autoriserSaisieFuture: true,
      autoriserSaisieRetroactive: true,
    };

    const weekendDays =
      Array.isArray(settings.joursWeekend) && settings.joursWeekend.length > 0
        ? settings.joursWeekend
        : [0, 6];
    const holidayDatesSet = getHolidayDateStringsSet(settings.joursFeries);
    const totalDays = Number(settings.soldeAnnuelDefaut) || 45;

    const deductibleCodesSet = new Set(
      (Array.isArray(leaveReasons) ? leaveReasons : [])
        .filter((r) => r && r.impacteSolde && r.code)
        .map((r) => String(r.code).trim().toLowerCase())
    );
    const fallbackDeductibles = Array.isArray(settings.motifsDeductibles)
      ? settings.motifsDeductibles
      : DEFAULT_DEDUCTIBLE_MOTIFS;
    fallbackDeductibles.forEach((c) => deductibleCodesSet.add(String(c).trim().toLowerCase()));

    const todayStr = new Date().toISOString().split('T')[0];

    let usedDays = 0;
    let plannedDays = 0;
    let presentDays = 0;
    let lateDays = 0;
    let missionDays = 0;
    let serviceDays = 0;
    let formationDays = 0;
    let absentDays = 0;
    const byMotif = {};

    const records = (Array.isArray(rawRecords) ? rawRecords : []).map(withDetailsMotifAliases);

    for (const r of records) {
      const dateStr = r.date ? new Date(r.date).toISOString().split('T')[0] : '';
      const isOffDay = isWeekendOrHoliday(r.date, weekendDays, holidayDatesSet);

      if (r.statut === 'present') {
        presentDays++;
        if (r.heureArrivee && String(r.heureArrivee).trim() !== '') {
          lateDays++;
        }
      } else if (r.statut === 'absent') {
        absentDays++;
        const motifCode = r.motif ? String(r.motif).trim().toLowerCase() : '';
        if (motifCode) {
          byMotif[motifCode] = (byMotif[motifCode] || 0) + 1;
        }
        if (motifCode === 'mission') missionDays++;
        if (motifCode === 'service') serviceDays++;
        if (motifCode === 'formation') formationDays++;

        const isDeductibleRecord =
          Boolean(r.impacteSolde) || (motifCode && deductibleCodesSet.has(motifCode));
        if (isDeductibleRecord && !isOffDay) {
          if (dateStr && dateStr > todayStr) {
            plannedDays++;
          } else {
            usedDays++;
          }
        }
      }
    }

    const remainingDays = totalDays - usedDays - plannedDays;

    return res.json({
      success: true,
      data: {
        personnel: access.personnel,
        year: targetYear,
        settings: {
          annee: targetYear,
          soldeAnnuelDefaut: totalDays,
          motifsDeductibles: Array.from(deductibleCodesSet),
          joursWeekend: weekendDays,
          joursFeries: Array.isArray(settings.joursFeries) ? settings.joursFeries : [],
        },
        leaveReasons: Array.isArray(leaveReasons) ? leaveReasons : [],
        summary: {
          totalDays,
          usedDays,
          plannedDays,
          remainingDays,
          presentDays,
          lateDays,
          missionDays,
          serviceDays,
          formationDays,
          absentDays,
          byMotif,
        },
        records,
      },
    });
  } catch (error) {
    next(error);
  }
};

const parseExplicitDatesList = (rawDates) => {
  if (!Array.isArray(rawDates) || rawDates.length === 0) {
    throw new Error('Liste de dates invalide');
  }
  if (rawDates.length > MAX_PLANNING_RANGE_DAYS) {
    throw new Error(`La sélection ne peut pas dépasser ${MAX_PLANNING_RANGE_DAYS} jours`);
  }
  const uniqueMap = new Map();
  for (const item of rawDates) {
    if (typeof item !== 'string' || !item.trim()) {
      throw new Error('Format de date invalide');
    }
    const utcDay = parseDateToUTCStartOfDay(item.trim());
    const iso = utcDay.toISOString().split('T')[0];
    if (!uniqueMap.has(iso)) {
      uniqueMap.set(iso, utcDay);
    }
  }
  return Array.from(uniqueMap.entries())
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([, dateObj]) => dateObj);
};

// @desc    Planifier une plage de congés / missions / présence pour un employé
// @route   POST /api/hr/personnel/:id/plan-leave
// @access  Private (Admin, Director/Directeur, AdminDepartment RH ou du département)
const planPersonnelLeaveRange = async (req, res, next) => {
  try {
    const { id } = req.params;
    const {
      startDate,
      endDate,
      dates: rawDates,
      status = 'leave',
      reason,
      motif,
      leaveType,
      leaveReasonId: rawLeaveReasonId,
      note,
      detailsMotif: rawDetailsMotif,
      heureArrivee: rawHeureArrivee,
      skipWeekends,
    } = req.body || {};

    const hasExplicitDates = rawDates !== undefined;
    let targetDatesUTC = [];
    let startUTC;
    let endUTC;

    if (hasExplicitDates) {
      try {
        targetDatesUTC = parseExplicitDatesList(rawDates);
      } catch (err) {
        return res.status(400).json({
          success: false,
          message: err instanceof Error ? err.message : 'Format de date invalide',
        });
      }
      startUTC = targetDatesUTC[0];
      endUTC = targetDatesUTC[targetDatesUTC.length - 1];
    } else {
      if (typeof startDate !== 'string' || !startDate.trim()) {
        return res.status(400).json({ success: false, message: 'Date de début requise' });
      }
      const effectiveEndStr =
        typeof endDate === 'string' && endDate.trim() ? endDate.trim() : startDate.trim();

      try {
        startUTC = parseDateToUTCStartOfDay(startDate);
        endUTC = parseDateToUTCStartOfDay(effectiveEndStr);
      } catch {
        return res.status(400).json({ success: false, message: 'Format de date invalide' });
      }

      if (startUTC.getTime() > endUTC.getTime()) {
        return res.status(400).json({
          success: false,
          message: 'La date de début doit être antérieure ou égale à la date de fin',
        });
      }

      const totalCalendarDays = Math.floor((endUTC.getTime() - startUTC.getTime()) / 86400000) + 1;
      if (totalCalendarDays > MAX_PLANNING_RANGE_DAYS) {
        return res.status(400).json({
          success: false,
          message: `La plage ne peut pas dépasser ${MAX_PLANNING_RANGE_DAYS} jours`,
        });
      }

      for (let offset = 0; offset < totalCalendarDays; offset++) {
        targetDatesUTC.push(new Date(startUTC.getTime() + offset * 86400000));
      }
    }

    const access = await verifyPersonnelScope(req, id);
    if (access.errorStatus) {
      return res.status(access.errorStatus).json({ success: false, message: access.errorMessage });
    }

    if (
      !access.resolvedDepartmentId ||
      !mongoose.Types.ObjectId.isValid(String(access.resolvedDepartmentId))
    ) {
      return res.status(400).json({
        success: false,
        message: `Aucun département assigné pour l'agent ${access.personnel.nom} ${access.personnel.prenom}`,
      });
    }

    const rawStatus = typeof status === 'string' ? status.trim().toLowerCase() : 'leave';
    let isPresent = false;
    let isLate = false;
    if (rawStatus === 'present') {
      isPresent = true;
    } else if (rawStatus === 'late') {
      isPresent = true;
      isLate = true;
    } else if (['absent', 'leave', 'mission', 'leave_mission'].includes(rawStatus)) {
      isPresent = false;
    } else {
      return res.status(400).json({ success: false, message: `Statut invalide : ${rawStatus}` });
    }

    const leaveReasons = await LeaveReason.find().lean();
    const leaveReasonByCode = new Map();
    const leaveReasonById = new Map();
    (Array.isArray(leaveReasons) ? leaveReasons : []).forEach((lr) => {
      if (lr.code) leaveReasonByCode.set(String(lr.code).trim().toLowerCase(), lr);
      if (lr._id) leaveReasonById.set(lr._id.toString(), lr);
    });

    const rawReasonInput = reason ?? motif ?? leaveType ?? null;
    const validLeaveReasonId =
      rawLeaveReasonId && mongoose.Types.ObjectId.isValid(String(rawLeaveReasonId))
        ? String(rawLeaveReasonId)
        : null;

    let normalizedMotif =
      !isPresent && typeof rawReasonInput === 'string' && rawReasonInput.trim()
        ? rawReasonInput.trim().toLowerCase()
        : null;

    if (!isPresent && !normalizedMotif && validLeaveReasonId && leaveReasonById.has(validLeaveReasonId)) {
      normalizedMotif = String(leaveReasonById.get(validLeaveReasonId).code).trim().toLowerCase();
    }

    if (!isPresent && !normalizedMotif) {
      normalizedMotif =
        rawStatus === 'mission'
          ? 'mission'
          : rawStatus === 'absent'
          ? 'absence_injustifiee'
          : 'conge_annuel';
    }

    if (!isPresent && normalizedMotif) {
      const isKnownReason =
        leaveReasonByCode.has(normalizedMotif) || SYSTEM_MOTIFS.includes(normalizedMotif);
      if (!isKnownReason) {
        return res.status(400).json({
          success: false,
          message: `Motif d'absence inconnu : ${normalizedMotif}`,
        });
      }
    }

    const settingsByYear = new Map();
    const getSettingsForYear = async (yr) => {
      if (!settingsByYear.has(yr)) {
        const s = await PresenceSettings.findOne({ annee: yr }).lean();
        settingsByYear.set(yr, s || null);
      }
      return settingsByYear.get(yr);
    };

    const sanitizedNote = toTrimmedString(note, 500);
    const trimmedArrival =
      typeof rawHeureArrivee === 'string' && TIME_HHMM_RE.test(rawHeureArrivee.trim())
        ? rawHeureArrivee.trim()
        : null;
    const heureArrivee = isPresent ? trimmedArrival || (isLate ? '09:00' : null) : null;

    const detailsMotif = isPresent
      ? sanitizedNote
        ? { commentaire: sanitizedNote }
        : {}
      : normalizeDetailsMotif(rawDetailsMotif, sanitizedNote);

    const actorId = req.user._id || req.user.id;
    const shouldSkipWeekends =
      skipWeekends === undefined ? !hasExplicitDates : Boolean(skipWeekends);
    const savedDates = [];
    let skippedCount = 0;

    for (const dayUTC of targetDatesUTC) {
      const dayYear = dayUTC.getUTCFullYear();
      const settings = await getSettingsForYear(dayYear);
      const weekendDays =
        Array.isArray(settings?.joursWeekend) && settings.joursWeekend.length > 0
          ? settings.joursWeekend
          : [0, 6];
      const holidayDatesSet = getHolidayDateStringsSet(settings?.joursFeries);

      if (shouldSkipWeekends && isWeekendOrHoliday(dayUTC, weekendDays, holidayDatesSet)) {
        skippedCount++;
        continue;
      }

      let impacteSolde = false;
      let resolvedLeaveReasonId = null;
      if (!isPresent && normalizedMotif) {
        const foundReason = leaveReasonByCode.get(normalizedMotif);
        if (foundReason) {
          impacteSolde = Boolean(foundReason.impacteSolde);
          resolvedLeaveReasonId = foundReason._id;
        } else {
          const motifsDeductibles = settings?.motifsDeductibles || DEFAULT_DEDUCTIBLE_MOTIFS;
          impacteSolde = motifsDeductibles.includes(normalizedMotif);
        }
      }

      const updatePayload = {
        $set: {
          departmentId: access.resolvedDepartmentId,
          statut: isPresent ? 'present' : 'absent',
          motif: normalizedMotif,
          leaveReasonId: resolvedLeaveReasonId,
          impacteSolde,
          detailsMotif,
          heureArrivee,
          modifiePar: actorId,
        },
        $setOnInsert: {
          saisiPar: actorId,
        },
      };

      const filterQuery = { personnelId: id, date: dayUTC };

      try {
        await Attendance.findOneAndUpdate(filterQuery, updatePayload, {
          upsert: true,
          new: true,
          setDefaultsOnInsert: true,
          runValidators: true,
        });
      } catch (upsertErr) {
        if (upsertErr && upsertErr.code === 11000) {
          await Attendance.findOneAndUpdate(
            filterQuery,
            { $set: updatePayload.$set },
            { upsert: false, new: true, runValidators: true }
          );
        } else {
          throw upsertErr;
        }
      }

      savedDates.push(dayUTC.toISOString().split('T')[0]);
    }

    if (savedDates.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'لا توجد أيام عمل ضمن الفترة المحددة / Aucun jour ouvré dans la plage sélectionnée',
      });
    }

    await logAuditAction(
      'attendance_range_plan',
      'Attendance',
      String(id),
      actorId,
      req.user,
      {
        personnelId: String(id),
        mode: hasExplicitDates ? 'batch_dates' : 'range',
        dates: hasExplicitDates ? savedDates : undefined,
        startDate: startUTC.toISOString().split('T')[0],
        endDate: endUTC.toISOString().split('T')[0],
        status: rawStatus,
        reason: normalizedMotif,
        count: savedDates.length,
        skippedCount,
      }
    );

    return res.json({
      success: true,
      message: `${savedDates.length} jour(s) planifié(s) avec succès`,
      count: savedDates.length,
      skippedCount,
      savedDates,
    });
  } catch (error) {
    next(error);
  }
};

// @desc    Supprimer des enregistrements planifiés sur un jour, une plage de dates ou une liste de dates
// @route   DELETE /api/hr/personnel/:id/plan-leave
// @access  Private (Admin, Director/Directeur, AdminDepartment RH ou du département)
const clearPersonnelLeaveRange = async (req, res, next) => {
  try {
    const { id } = req.params;
    const rawDatesInput = req.body?.dates ?? req.query?.dates;
    const hasExplicitDates = rawDatesInput !== undefined;

    if (hasExplicitDates) {
      const normalizedInputArray = Array.isArray(rawDatesInput)
        ? rawDatesInput
        : typeof rawDatesInput === 'string'
        ? rawDatesInput
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
        : null;

      let targetDatesUTC;
      try {
        targetDatesUTC = parseExplicitDatesList(normalizedInputArray);
      } catch (err) {
        return res.status(400).json({
          success: false,
          message: err instanceof Error ? err.message : 'Format de date invalide',
        });
      }

      const access = await verifyPersonnelScope(req, id);
      if (access.errorStatus) {
        return res.status(access.errorStatus).json({ success: false, message: access.errorMessage });
      }

      const dayRanges = targetDatesUTC.map((dayUTC) => ({
        date: {
          $gte: dayUTC,
          $lte: new Date(
            Date.UTC(
              dayUTC.getUTCFullYear(),
              dayUTC.getUTCMonth(),
              dayUTC.getUTCDate(),
              23,
              59,
              59,
              999
            )
          ),
        },
      }));

      const deleteResult = await Attendance.deleteMany({
        personnelId: id,
        $or: dayRanges,
      });

      const deletedCount = deleteResult?.deletedCount || 0;
      const actorId = req.user._id || req.user.id;
      const isoDates = targetDatesUTC.map((d) => d.toISOString().split('T')[0]);

      await logAuditAction(
        'attendance_range_clear',
        'Attendance',
        String(id),
        actorId,
        req.user,
        {
          personnelId: String(id),
          mode: 'batch_dates',
          dates: isoDates,
          startDate: isoDates[0],
          endDate: isoDates[isoDates.length - 1],
          deletedCount,
        }
      );

      return res.json({
        success: true,
        message: `${deletedCount} enregistrement(s) supprimé(s)`,
        deletedCount,
      });
    }

    const rawStart = req.query?.startDate ?? req.body?.startDate;
    const rawEnd = req.query?.endDate ?? req.body?.endDate ?? rawStart;

    if (typeof rawStart !== 'string' || !rawStart.trim()) {
      return res.status(400).json({ success: false, message: 'Date de début requise' });
    }

    let startUTC;
    let endUTC;
    try {
      startUTC = parseDateToUTCStartOfDay(rawStart);
      endUTC = parseDateToUTCStartOfDay(typeof rawEnd === 'string' && rawEnd.trim() ? rawEnd : rawStart);
    } catch {
      return res.status(400).json({ success: false, message: 'Format de date invalide' });
    }

    if (startUTC.getTime() > endUTC.getTime()) {
      return res.status(400).json({
        success: false,
        message: 'La date de début doit être antérieure ou égale à la date de fin',
      });
    }

    const totalCalendarDays = Math.floor((endUTC.getTime() - startUTC.getTime()) / 86400000) + 1;
    if (totalCalendarDays > MAX_PLANNING_RANGE_DAYS) {
      return res.status(400).json({
        success: false,
        message: `La plage ne peut pas dépasser ${MAX_PLANNING_RANGE_DAYS} jours`,
      });
    }

    const access = await verifyPersonnelScope(req, id);
    if (access.errorStatus) {
      return res.status(access.errorStatus).json({ success: false, message: access.errorMessage });
    }

    const endUTCEndOfDay = new Date(
      Date.UTC(endUTC.getUTCFullYear(), endUTC.getUTCMonth(), endUTC.getUTCDate(), 23, 59, 59, 999)
    );

    const deleteResult = await Attendance.deleteMany({
      personnelId: id,
      date: { $gte: startUTC, $lte: endUTCEndOfDay },
    });

    const deletedCount = deleteResult?.deletedCount || 0;
    const actorId = req.user._id || req.user.id;

    await logAuditAction(
      'attendance_range_clear',
      'Attendance',
      String(id),
      actorId,
      req.user,
      {
        personnelId: String(id),
        startDate: startUTC.toISOString().split('T')[0],
        endDate: endUTC.toISOString().split('T')[0],
        deletedCount,
      }
    );

    return res.json({
      success: true,
      message: `${deletedCount} enregistrement(s) supprimé(s)`,
      deletedCount,
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getPersonnelAnnualCalendar,
  planPersonnelLeaveRange,
  clearPersonnelLeaveRange,
};
