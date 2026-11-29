'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');

process.env.NODE_ENV = 'test';

const Department = require('../models/Department');
const OrganizationSettings = require('../models/OrganizationSettings');
const Personnel = require('../models/Personnel');
const Attendance = require('../models/Attendance');
const PresenceSettings = require('../models/PresenceSettings');
const LeaveReason = require('../models/LeaveReason');
const User = require('../models/User');
const AuditLog = require('../models/AuditLog');

const {
  getPersonnelAnnualCalendar,
  planPersonnelLeaveRange,
  clearPersonnelLeaveRange,
} = require('../controllers/hr/annualCalendarController');

function createChainableQuery(resolvedValue) {
  const query = {
    populate() { return query; },
    select() { return query; },
    sort() { return query; },
    limit() { return query; },
    lean() { return Promise.resolve(resolvedValue); },
    then(onFulfilled, onRejected) {
      return Promise.resolve(resolvedValue).then(onFulfilled, onRejected);
    },
    catch(onRejected) {
      return Promise.resolve(resolvedValue).catch(onRejected);
    },
  };
  return query;
}

function makeRes() {
  return {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
}

const RH_DEPT_ID = new mongoose.Types.ObjectId().toString();
const BD_DEPT_ID = new mongoose.Types.ObjectId().toString();
const BO_DEPT_ID = new mongoose.Types.ObjectId().toString();
const LABO_DEPT_ID = new mongoose.Types.ObjectId().toString();

const AGENT_LABO_ID = new mongoose.Types.ObjectId().toString();
const AGENT_BO_ID = new mongoose.Types.ObjectId().toString();
const ACTOR_ID = new mongoose.Types.ObjectId().toString();

const ALL_DEPARTMENTS = [
  { _id: RH_DEPT_ID, name: 'RH', description: 'Ressources Humaines (RH)', isActive: true },
  { _id: BD_DEPT_ID, name: 'Bureau Directeur', description: 'Direction Générale (DG)', isActive: true },
  { _id: BO_DEPT_ID, name: "Bureau d'Ordre", description: "Bureau d'Ordre (BO)", isActive: true },
  { _id: LABO_DEPT_ID, name: 'LABO', description: 'Laboratoire', isActive: true },
];

const ALL_PERSONNEL = [
  {
    _id: AGENT_LABO_ID,
    nom: 'Guesmi',
    prenom: 'Ali',
    cin: '04040404',
    matricule: 'MAT-04',
    poste: 'Technicien',
    activeDepartment: { _id: LABO_DEPT_ID, name: 'LABO', code: 'LABO' },
    departments: [LABO_DEPT_ID],
    statut: 'actif',
  },
  {
    _id: AGENT_BO_ID,
    nom: 'Ordre',
    prenom: 'Nadia',
    cin: '03030303',
    matricule: 'MAT-03',
    poste: 'Agent BO',
    activeDepartment: { _id: BO_DEPT_ID, name: "Bureau d'Ordre", code: 'BO' },
    departments: [BO_DEPT_ID],
    statut: 'actif',
  },
];

test('Annual Calendar & Leave Range Planning API', async (t) => {
  const originals = {
    orgFindOne: OrganizationSettings.findOne,
    deptFind: Department.find,
    persFindOne: Personnel.findOne,
    attFind: Attendance.find,
    attFindOneAndUpdate: Attendance.findOneAndUpdate,
    attDeleteMany: Attendance.deleteMany,
    psFindOne: PresenceSettings.findOne,
    lrFind: LeaveReason.find,
    userFind: User.find,
    auditCreate: AuditLog.create,
  };

  let capturedUpserts = [];
  let capturedDeletes = [];
  let mockAttendanceRecords = [];

  t.beforeEach(() => {
    capturedUpserts = [];
    capturedDeletes = [];
    mockAttendanceRecords = [];

    OrganizationSettings.findOne = () =>
      createChainableQuery({
        rhDepartmentId: RH_DEPT_ID,
        bureauDirecteurDepartmentId: BD_DEPT_ID,
        bureauOrdreDepartmentId: BO_DEPT_ID,
      });

    Department.find = () => createChainableQuery(ALL_DEPARTMENTS);

    Personnel.findOne = (filter) => {
      const found = ALL_PERSONNEL.find((p) => String(p._id) === String(filter?._id)) || null;
      return createChainableQuery(found);
    };

    Attendance.find = () => createChainableQuery(mockAttendanceRecords);

    Attendance.findOneAndUpdate = async (filter, update) => {
      capturedUpserts.push({ filter, update });
      return { _id: new mongoose.Types.ObjectId(), ...filter, ...update.$set };
    };

    Attendance.deleteMany = async (filter) => {
      capturedDeletes.push(filter);
      return { deletedCount: 3 };
    };

    PresenceSettings.findOne = () =>
      createChainableQuery({
        annee: 2026,
        soldeAnnuelDefaut: 45,
        motifsDeductibles: ['conge_annuel', 'conge_mensuel', 'absence_injustifiee'],
        joursWeekend: [0, 6],
        joursFeries: [{ date: '2026-07-08T00:00:00.000Z', libelle: 'Fête test' }],
      });

    LeaveReason.find = () =>
      createChainableQuery([
        {
          _id: new mongoose.Types.ObjectId().toString(),
          code: 'conge_annuel',
          labelAr: 'إجازة سنوية',
          labelFr: 'Congé annuel',
          impacteSolde: true,
          isActive: true,
        },
        {
          _id: new mongoose.Types.ObjectId().toString(),
          code: 'mission',
          labelAr: 'مهمة',
          labelFr: 'Mission',
          impacteSolde: false,
          isActive: true,
        },
      ]);

    User.find = () => createChainableQuery([]);
    AuditLog.create = async () => ({});
  });

  t.after(() => {
    OrganizationSettings.findOne = originals.orgFindOne;
    Department.find = originals.deptFind;
    Personnel.findOne = originals.persFindOne;
    Attendance.find = originals.attFind;
    Attendance.findOneAndUpdate = originals.attFindOneAndUpdate;
    Attendance.deleteMany = originals.attDeleteMany;
    PresenceSettings.findOne = originals.psFindOne;
    LeaveReason.find = originals.lrFind;
    User.find = originals.userFind;
    AuditLog.create = originals.auditCreate;
  });

  await t.test('GET annual-calendar calculates usedDays, plannedDays, remainingDays, and excludes weekends/holidays', async () => {
    const today = new Date();
    const pastDate = new Date(Date.UTC(today.getUTCFullYear() - 1, 2, 3)); // 2025-03-03 (Monday)
    const futureDate1 = new Date(Date.UTC(today.getUTCFullYear() + 1, 2, 3)); // Future weekday
    const futureDate2 = new Date(Date.UTC(today.getUTCFullYear() + 1, 2, 4)); // Future weekday
    const futureWeekend = new Date(Date.UTC(2026, 6, 4)); // 2026-07-04 (Saturday)
    const futureHoliday = new Date(Date.UTC(2026, 6, 8)); // 2026-07-08 (configured holiday)

    mockAttendanceRecords = [
      { _id: '1', date: pastDate.toISOString(), statut: 'absent', motif: 'conge_annuel', impacteSolde: true },
      { _id: '2', date: futureDate1.toISOString(), statut: 'absent', motif: 'conge_mensuel', impacteSolde: true },
      { _id: '3', date: futureDate2.toISOString(), statut: 'absent', motif: 'mission', impacteSolde: false },
      { _id: '4', date: pastDate.toISOString(), statut: 'present', heureArrivee: '08:40' },
      { _id: '5', date: futureWeekend.toISOString(), statut: 'absent', motif: 'conge_annuel', impacteSolde: true },
      { _id: '6', date: futureHoliday.toISOString(), statut: 'absent', motif: 'conge_annuel', impacteSolde: true },
    ];

    const req = {
      params: { id: AGENT_LABO_ID },
      query: { year: '2026' },
      user: { _id: ACTOR_ID, role: 'AdminDepartment', activeDepartment: RH_DEPT_ID },
      isAdminRH: true,
    };
    const res = makeRes();
    await getPersonnelAnnualCalendar(req, res, (e) => { throw e; });

    assert.equal(res.statusCode, 200);
    assert.equal(res.body.success, true);
    assert.equal(res.body.data.year, 2026);
    assert.equal(res.body.data.summary.totalDays, 45);
    assert.equal(res.body.data.summary.usedDays, 1);
    assert.equal(res.body.data.summary.plannedDays, 1);
    assert.equal(res.body.data.summary.remainingDays, 43);
    assert.equal(res.body.data.summary.presentDays, 1);
    assert.equal(res.body.data.summary.lateDays, 1);
    assert.equal(res.body.data.summary.missionDays, 1);
  });

  await t.test('RBAC: non-RH LABO manager can access LABO agent but gets 403 for BO agent', async () => {
    const allowedReq = {
      params: { id: AGENT_LABO_ID },
      query: { year: '2026' },
      user: { _id: ACTOR_ID, role: 'AdminDepartment', activeDepartment: LABO_DEPT_ID },
    };
    const allowedRes = makeRes();
    await getPersonnelAnnualCalendar(allowedReq, allowedRes, (e) => { throw e; });
    assert.equal(allowedRes.statusCode, 200);

    const deniedReq = {
      params: { id: AGENT_BO_ID },
      query: { year: '2026' },
      user: { _id: ACTOR_ID, role: 'AdminDepartment', activeDepartment: LABO_DEPT_ID },
    };
    const deniedRes = makeRes();
    await getPersonnelAnnualCalendar(deniedReq, deniedRes, (e) => { throw e; });
    assert.equal(deniedRes.statusCode, 403);
  });

  await t.test('POST plan-leave schedules multi-day conge_mensuel range skipping weekends and configured holidays', async () => {
    // 2026-07-03 (Fri) to 2026-07-09 (Thu):
    // Jul 3 Fri (workday)
    // Jul 4 Sat (weekend - skipped)
    // Jul 5 Sun (weekend - skipped)
    // Jul 6 Mon (workday)
    // Jul 7 Tue (workday)
    // Jul 8 Wed (configured holiday - skipped)
    // Jul 9 Thu (workday)
    // => 4 workdays saved, 3 skipped
    const req = {
      params: { id: AGENT_LABO_ID },
      user: { _id: ACTOR_ID, role: 'Directeur', activeDepartment: BD_DEPT_ID },
      body: {
        startDate: '2026-07-03',
        endDate: '2026-07-09',
        status: 'leave',
        reason: 'conge_mensuel',
        note: 'Planification mensuelle',
        skipWeekends: true,
      },
    };
    const res = makeRes();
    await planPersonnelLeaveRange(req, res, (e) => { throw e; });

    assert.equal(res.statusCode, 200);
    assert.equal(res.body.success, true);
    assert.equal(res.body.count, 4);
    assert.equal(res.body.skippedCount, 3);
    assert.deepEqual(res.body.savedDates, [
      '2026-07-03',
      '2026-07-06',
      '2026-07-07',
      '2026-07-09',
    ]);
    assert.equal(capturedUpserts.length, 4);
    assert.equal(capturedUpserts[0].update.$set.statut, 'absent');
    assert.equal(capturedUpserts[0].update.$set.motif, 'conge_mensuel');
    assert.equal(capturedUpserts[0].update.$set.impacteSolde, true);
    assert.equal(capturedUpserts[0].update.$set.detailsMotif.commentaire, 'Planification mensuelle');
  });

  await t.test('POST plan-leave rejects invalid date ranges and unknown motifs', async () => {
    const badRangeReq = {
      params: { id: AGENT_LABO_ID },
      user: { _id: ACTOR_ID, role: 'Admin', activeDepartment: RH_DEPT_ID },
      body: {
        startDate: '2026-07-10',
        endDate: '2026-07-05',
        status: 'leave',
        reason: 'conge_annuel',
      },
    };
    const badRangeRes = makeRes();
    await planPersonnelLeaveRange(badRangeReq, badRangeRes, (e) => { throw e; });
    assert.equal(badRangeRes.statusCode, 400);

    const badMotifReq = {
      params: { id: AGENT_LABO_ID },
      user: { _id: ACTOR_ID, role: 'Admin', activeDepartment: RH_DEPT_ID },
      body: {
        startDate: '2026-07-10',
        endDate: '2026-07-10',
        status: 'leave',
        reason: 'non_existent_reason',
      },
    };
    const badMotifRes = makeRes();
    await planPersonnelLeaveRange(badMotifReq, badMotifRes, (e) => { throw e; });
    assert.equal(badMotifRes.statusCode, 400);
  });

  await t.test('DELETE plan-leave removes records in range and enforces scope', async () => {
    const req = {
      params: { id: AGENT_LABO_ID },
      user: { _id: ACTOR_ID, role: 'AdminDepartment', activeDepartment: RH_DEPT_ID },
      isAdminRH: true,
      query: { startDate: '2026-07-03', endDate: '2026-07-05' },
    };
    const res = makeRes();
    await clearPersonnelLeaveRange(req, res, (e) => { throw e; });

    assert.equal(res.statusCode, 200);
    assert.equal(res.body.success, true);
    assert.equal(res.body.deletedCount, 3);
    assert.equal(capturedDeletes.length, 1);

    const deniedReq = {
      params: { id: AGENT_BO_ID },
      user: { _id: ACTOR_ID, role: 'AdminDepartment', activeDepartment: LABO_DEPT_ID },
      body: { startDate: '2026-07-03', endDate: '2026-07-05' },
    };
    const deniedRes = makeRes();
    await clearPersonnelLeaveRange(deniedReq, deniedRes, (e) => { throw e; });
    assert.equal(deniedRes.statusCode, 403);
  });

  await t.test('POST plan-leave supports explicit non-contiguous dates[] array (deduped & sorted)', async () => {
    const req = {
      params: { id: AGENT_LABO_ID },
      user: { _id: ACTOR_ID, role: 'Admin', activeDepartment: RH_DEPT_ID },
      body: {
        dates: ['2026-08-12', '2026-07-03', '2026-07-09', '2026-07-03'],
        status: 'leave',
        reason: 'conge_maladie',
        note: 'Certificat médical',
      },
    };
    const res = makeRes();
    await planPersonnelLeaveRange(req, res, (e) => { throw e; });

    assert.equal(res.statusCode, 200);
    assert.equal(res.body.success, true);
    assert.equal(res.body.count, 3);
    assert.deepEqual(res.body.savedDates, ['2026-07-03', '2026-07-09', '2026-08-12']);
    assert.equal(capturedUpserts.length, 3);
    assert.equal(capturedUpserts[0].update.$set.motif, 'conge_maladie');
    assert.equal(capturedUpserts[0].update.$set.detailsMotif.commentaire, 'Certificat médical');
  });

  await t.test('POST plan-leave rejects empty or malformed dates[] array', async () => {
    const emptyReq = {
      params: { id: AGENT_LABO_ID },
      user: { _id: ACTOR_ID, role: 'Admin', activeDepartment: RH_DEPT_ID },
      body: { dates: [], status: 'present' },
    };
    const emptyRes = makeRes();
    await planPersonnelLeaveRange(emptyReq, emptyRes, (e) => { throw e; });
    assert.equal(emptyRes.statusCode, 400);

    const invalidReq = {
      params: { id: AGENT_LABO_ID },
      user: { _id: ACTOR_ID, role: 'Admin', activeDepartment: RH_DEPT_ID },
      body: { dates: ['2026-02-31'], status: 'present' },
    };
    const invalidRes = makeRes();
    await planPersonnelLeaveRange(invalidReq, invalidRes, (e) => { throw e; });
    assert.equal(invalidRes.statusCode, 400);
  });

  await t.test('DELETE plan-leave supports explicit non-contiguous dates[] array and enforces scope', async () => {
    const req = {
      params: { id: AGENT_LABO_ID },
      user: { _id: ACTOR_ID, role: 'AdminDepartment', activeDepartment: RH_DEPT_ID },
      isAdminRH: true,
      body: { dates: ['2026-07-03', '2026-08-12'] },
    };
    const res = makeRes();
    await clearPersonnelLeaveRange(req, res, (e) => { throw e; });

    assert.equal(res.statusCode, 200);
    assert.equal(res.body.success, true);
    assert.equal(res.body.deletedCount, 3);
    assert.equal(capturedDeletes.length, 1);
    assert.equal(Array.isArray(capturedDeletes[0].$or), true);
    assert.equal(capturedDeletes[0].$or.length, 2);
  });

  await t.test('AuditLog Mongoose schema accepts attendance_range_plan and attendance_range_clear actions', () => {
    const planLog = new AuditLog({
      action: 'attendance_range_plan',
      entityType: 'Attendance',
      entityId: AGENT_LABO_ID,
      userId: new mongoose.Types.ObjectId(),
      userDetails: { username: 'rh.manager', role: 'AdminDepartment' },
      details: { count: 3, status: 'absent', reason: 'conge_annuel' },
    });
    const clearLog = new AuditLog({
      action: 'attendance_range_clear',
      entityType: 'Attendance',
      entityId: AGENT_LABO_ID,
      userId: new mongoose.Types.ObjectId(),
      userDetails: { username: 'rh.manager', role: 'AdminDepartment' },
      details: { deletedCount: 2 },
    });

    assert.equal(planLog.validateSync(), undefined);
    assert.equal(clearLog.validateSync(), undefined);
  });
});
