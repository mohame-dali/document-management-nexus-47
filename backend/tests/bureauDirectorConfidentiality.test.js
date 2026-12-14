'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

process.env.NODE_ENV = 'test';
process.env.DISABLE_AI_WARMUP = 'true';

const TEST_TEMP_ROOT = fs.mkdtempSync(path.join(os.tmpdir(), 'dms-director-rbac-test-'));
process.env.DOCUMENT_PATH = TEST_TEMP_ROOT;

const IncomingDocument = require('../models/IncomingDocument');
const OutgoingDocument = require('../models/OutgoingDocument');
const Department = require('../models/Department');
const OrganizationSettings = require('../models/OrganizationSettings');
const SemanticIndex = require('../models/SemanticIndex');
const PersonnelDocument = require('../models/PersonnelDocument');
const Personnel = require('../models/Personnel');
const AuditLog = require('../models/AuditLog');
const ollamaService = require('../services/ollamaService');

const {
  isBureauDirecteurDept,
  isBureauOrdreDept,
  resolveIncomingAccessContext,
  isIncomingDocAssignedToDirector,
  canUserAccessIncomingDocument,
} = require('../utils/incomingVisibilityHelper');
const { getIncomingDocuments, getPendingCount } = require('../controllers/incomingDocuments/listControllers');
const { getIncomingDocument } = require('../controllers/incomingDocuments/detailControllers');
const { toggleFlag } = require('../controllers/incomingDocuments/managementControllers/flagController');
const { serveProtectedFile } = require('../controllers/fileController');
const { globalSearch } = require('../controllers/globalSearchController');
const { getDocumentTimeline } = require('../controllers/auditLogs');
const {
  listerDocumentsDuPersonnel,
  listerPersonnelDuDocument,
} = require('../controllers/personnelDocumentController');

function createChainableQuery(resolvedValue) {
  const query = {
    populate() { return query; },
    select() { return query; },
    sort() { return query; },
    skip() { return query; },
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

function createMockRes() {
  const res = {
    statusCode: 200,
    body: null,
    sentFile: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
    sendFile(filePath) {
      this.sentFile = filePath;
      return this;
    },
  };
  return res;
}

const DEPT_IDS = {
  director: '64a000000000000000000001',
  bo: '64a000000000000000000002',
  rh: '64a000000000000000000003',
  labo: '64a000000000000000000004',
  qt: '64a000000000000000000005',
  materils: '64a000000000000000000006',
};

const DEPARTMENTS = [
  { _id: DEPT_IDS.director, name: 'bureau director', code: 'DIR', isActive: true },
  { _id: DEPT_IDS.bo, name: 'BO1', code: 'BO', isActive: true },
  { _id: DEPT_IDS.rh, name: 'RH', code: 'RH', isActive: true },
  { _id: DEPT_IDS.labo, name: 'LABO', code: 'LABO', isActive: true },
  { _id: DEPT_IDS.qt, name: 'QT', code: 'QT', isActive: true },
  { _id: DEPT_IDS.materils, name: 'materils', code: 'MAT', isActive: true },
];

const ORG_SETTINGS = {
  bureauDirecteurDepartmentId: DEPT_IDS.director,
  bureauOrdreDepartmentId: DEPT_IDS.bo,
  rhDepartmentId: DEPT_IDS.rh,
};

function makeUser(role, deptId, deptName, username = 'tester') {
  return {
    _id: `user-${role}-${deptId || 'global'}`,
    id: `user-${role}-${deptId || 'global'}`,
    username,
    role,
    activeDepartment: deptId ? { _id: deptId, name: deptName } : null,
    departments: deptId ? [{ _id: deptId, name: deptName }] : [],
  };
}

function makeIncomingDoc(id, assignedDepts, overrides = {}) {
  return {
    _id: id,
    serialNumber: 101,
    year: 2026,
    subject: 'Confidential Director Note',
    source: 'Ministère',
    correspondenceNumber: 'DIR-2026-01',
    arrivalDate: new Date('2026-12-01'),
    correspondenceDate: new Date('2026-12-01'),
    isDeleted: false,
    assignedTo: assignedDepts.map((d) => ({ id: { _id: d._id, name: d.name }, name: d.name })),
    scannedDocument: '/courrier/2026/Incoming-Doc/101.pdf',
    ...overrides,
  };
}

test('incomingVisibilityHelper identifies bureau director and BO1 variants accurately', () => {
  assert.equal(isBureauDirecteurDept({ _id: DEPT_IDS.director, name: 'bureau director' }), true);
  assert.equal(isBureauDirecteurDept({ _id: '1', name: 'مكتب المدير' }), true);
  assert.equal(isBureauDirecteurDept({ _id: '2', name: 'Bureau du Directeur', code: 'BD' }), true);
  assert.equal(isBureauDirecteurDept({ _id: DEPT_IDS.rh, name: 'RH', code: 'RH' }), false);

  assert.equal(isBureauOrdreDept({ _id: DEPT_IDS.bo, name: 'BO1', code: 'BO' }), true);
  assert.equal(isBureauOrdreDept({ _id: '3', name: 'مكتب الضبط' }), true);
  assert.equal(isBureauOrdreDept({ _id: DEPT_IDS.labo, name: 'LABO', code: 'LABO' }), false);
});

test('Confidential bureau director incoming doc isolation across list, detail, flag, file, search, RAG, timeline, and HR', async () => {
  const originals = {
    orgFindOne: OrganizationSettings.findOne,
    deptFind: Department.find,
    incFind: IncomingDocument.find,
    incCount: IncomingDocument.countDocuments,
    incFindById: IncomingDocument.findById,
    incFindOne: IncomingDocument.findOne,
    outFind: OutgoingDocument.find,
    outFindById: OutgoingDocument.findById,
    semFind: SemanticIndex.find,
    semFindOne: SemanticIndex.findOne,
    persFindOne: Personnel.findOne,
    persDocFind: PersonnelDocument.find,
    auditFind: AuditLog.find,
    getEmb: ollamaService.getEmbeddingWithMeta,
    chatFn: ollamaService.chat,
  };

  try {
    OrganizationSettings.findOne = () => createChainableQuery(ORG_SETTINGS);
    Department.find = () => createChainableQuery(DEPARTMENTS);

    const samplePdfDir = path.join(TEST_TEMP_ROOT, '2026', 'Incoming-Doc');
    fs.mkdirSync(samplePdfDir, { recursive: true });
    fs.writeFileSync(path.join(samplePdfDir, '101.pdf'), '%PDF-1.4\n%test');

    const directorOnlyDoc = makeIncomingDoc('64b000000000000000000101', [DEPARTMENTS[0]]);
    const multiAssignedDoc = makeIncomingDoc('64b000000000000000000102', [DEPARTMENTS[0], DEPARTMENTS[2]], {
      serialNumber: 102,
      subject: 'Director + RH Joint Circular',
    });

    const docsById = new Map([
      [directorOnlyDoc._id, directorOnlyDoc],
      [multiAssignedDoc._id, multiAssignedDoc],
    ]);

    IncomingDocument.findById = (id) => createChainableQuery(docsById.get(String(id)) || null);
    IncomingDocument.findOne = (filter) => {
      if (filter && filter.$or) {
        return createChainableQuery(directorOnlyDoc);
      }
      return createChainableQuery(docsById.get(String(filter?._id)) || null);
    };
    OutgoingDocument.find = () => createChainableQuery([]);
    OutgoingDocument.findById = () => createChainableQuery(null);
    SemanticIndex.findOne = () => createChainableQuery(null);
    AuditLog.find = () => createChainableQuery([{ _id: 'log-1', action: 'view', userId: { username: 'dir', role: 'Director' } }]);

    const boTuningUser = makeUser('AdminTuningDesk', DEPT_IDS.bo, 'BO1', 'BO1');
    const boDeptAdmin = makeUser('AdminDepartment', DEPT_IDS.bo, 'BO1', 'bo_dept');
    const directorRoleUser = makeUser('Director', null, '', 'director');
    const directorDeptUser = makeUser('AdminDepartment', DEPT_IDS.director, 'bureau director', 'bd_user');
    const adminUser = makeUser('Admin', null, '', 'admin');
    const rhManager = makeUser('AdminDepartment', DEPT_IDS.rh, 'RH', 'rh_manager');
    const laboUser = makeUser('AdminDepartment', DEPT_IDS.labo, 'LABO', 'labo_user');
    const qtUser = makeUser('AdminDepartment', DEPT_IDS.qt, 'QT', 'qt_user');
    const materilsUser = makeUser('AdminDepartment', DEPT_IDS.materils, 'materils', 'mat_user');

    // 1. Access helper check
    assert.equal(isIncomingDocAssignedToDirector(directorOnlyDoc, { orgSettings: ORG_SETTINGS, bdDeptIds: new Set([DEPT_IDS.director]) }), true);

    for (const allowedUser of [boTuningUser, boDeptAdmin, directorRoleUser, directorDeptUser, adminUser]) {
      const access = await canUserAccessIncomingDocument(allowedUser, directorOnlyDoc);
      assert.equal(access.allowed, true, `${allowedUser.username} should access directorOnlyDoc`);
    }

    for (const deniedUser of [rhManager, laboUser, qtUser, materilsUser]) {
      const access = await canUserAccessIncomingDocument(deniedUser, directorOnlyDoc);
      assert.equal(access.allowed, false, `${deniedUser.username} must NOT access directorOnlyDoc`);
    }

    // Multi-assigned doc [bureau director, RH]: RH allowed, LABO/QT/materils denied
    assert.equal((await canUserAccessIncomingDocument(rhManager, multiAssignedDoc)).allowed, true);
    assert.equal((await canUserAccessIncomingDocument(laboUser, multiAssignedDoc)).allowed, false);

    // 2. Detail controller returns 403 for RH/LABO/QT/materils and 200 for BO/Director/Admin
    for (const allowedUser of [boTuningUser, boDeptAdmin, directorRoleUser, directorDeptUser, adminUser]) {
      const res = createMockRes();
      let nextErr = null;
      await getIncomingDocument(
        { params: { id: directorOnlyDoc._id }, user: allowedUser },
        res,
        (err) => { nextErr = err; }
      );
      assert.equal(nextErr, null);
      assert.equal(res.statusCode, 200);
      assert.equal(res.body.data._id, directorOnlyDoc._id);
    }

    for (const deniedUser of [rhManager, laboUser, qtUser, materilsUser]) {
      const res = createMockRes();
      let nextErr = null;
      await getIncomingDocument(
        { params: { id: directorOnlyDoc._id }, user: deniedUser },
        res,
        (err) => { nextErr = err; }
      );
      assert.ok(nextErr, `${deniedUser.username} should trigger ErrorResponse`);
      assert.equal(nextErr.statusCode, 403);
    }

    // 3. List & pending count strictly scope non-privileged departments to assignedTo.id = activeDeptId
    let capturedListQuery = null;
    IncomingDocument.find = (q) => {
      capturedListQuery = q;
      return createChainableQuery([]);
    };
    IncomingDocument.countDocuments = async (q) => {
      capturedListQuery = q;
      return 0;
    };

    const laboListRes = createMockRes();
    await getIncomingDocuments({ query: {}, user: laboUser }, laboListRes, () => {});
    assert.equal(capturedListQuery['assignedTo.id'], DEPT_IDS.labo);

    const laboPendingRes = createMockRes();
    await getPendingCount({ user: laboUser, userRestrictedToDepartment: DEPT_IDS.labo }, laboPendingRes, () => {});
    assert.equal(capturedListQuery['assignedTo.id'], DEPT_IDS.labo);
    assert.equal(laboPendingRes.body.data.count, 0);

    // BO / Director Dept user list queries do NOT lock to their own dept ID
    capturedListQuery = null;
    await getIncomingDocuments({ query: {}, user: directorDeptUser }, createMockRes(), () => {});
    assert.equal(capturedListQuery['assignedTo.id'], undefined);

    capturedListQuery = null;
    await getIncomingDocuments({ query: {}, user: boTuningUser }, createMockRes(), () => {});
    assert.equal(capturedListQuery['assignedTo.id'], undefined);

    // 4. Flag controller denies unauthorized dept with 403
    const flagRes = createMockRes();
    let flagErr = null;
    await toggleFlag(
      { params: { id: directorOnlyDoc._id }, body: { flagType: 'important' }, user: qtUser },
      flagRes,
      (err) => { flagErr = err; }
    );
    assert.equal(flagErr.statusCode, 403);

    // 5. Protected file controller denies unauthorized dept with 403 and allows BO/Director
    const fileDeniedRes = createMockRes();
    await serveProtectedFile(
      { params: { type: 'incoming', id: directorOnlyDoc._id, filename: '101.pdf' }, user: materilsUser },
      fileDeniedRes
    );
    assert.equal(fileDeniedRes.statusCode, 403);

    const fileAllowedRes = createMockRes();
    await serveProtectedFile(
      { params: { type: 'incoming', id: directorOnlyDoc._id, filename: '101.pdf' }, user: directorDeptUser },
      fileAllowedRes
    );
    assert.equal(fileAllowedRes.statusCode, 200);
    assert.ok(fileAllowedRes.sentFile.endsWith('101.pdf'));

    // 6. Global Search scopes incoming query for RH/LABO while granting Director/BO full incoming visibility
    const capturedGlobalQueries = [];
    IncomingDocument.find = (q) => {
      capturedGlobalQueries.push(q);
      return createChainableQuery([]);
    };
    const gsRhRes = createMockRes();
    await globalSearch({ query: { q: 'Confidential' }, user: rhManager }, gsRhRes, () => {});
    assert.equal(
      capturedGlobalQueries.some((q) => JSON.stringify(q).includes(DEPT_IDS.rh)),
      true,
      'RH global search must scope incoming docs to RH dept'
    );

    // 7. AI/RAG chatSearch filters metadata.departmentIds for RH/LABO
    const capturedSemFilters = [];
    ollamaService.getEmbeddingWithMeta = async () => ({ vector: [0.1, 0.2], model: 'test', dimension: 2 });
    ollamaService.chat = async () => 'answer';
    delete require.cache[require.resolve('../controllers/ai/chatController')];
    const { chatSearch } = require('../controllers/ai/chatController');
    SemanticIndex.find = (filter) => {
      capturedSemFilters.push(filter);
      return createChainableQuery([]);
    };

    const ragRes = createMockRes();
    await chatSearch({ body: { query: 'Confidential Director Note' }, user: rhManager }, ragRes);
    assert.ok(capturedSemFilters[0]?.$or, 'RH RAG search must enforce department filter');
    assert.equal(JSON.stringify(capturedSemFilters[0]).includes(DEPT_IDS.rh), true);

    capturedSemFilters.length = 0;
    const ragDirRes = createMockRes();
    await chatSearch({ body: { query: 'Confidential Director Note' }, user: directorDeptUser }, ragDirRes);
    assert.equal(
      JSON.stringify(capturedSemFilters[0]).includes('metadata.departmentIds'),
      false,
      'Director dept RAG search must not be restricted to a single department'
    );

    // 8. Audit timeline controller returns 403 for unassigned AdminDepartment
    const timelineRes = createMockRes();
    await getDocumentTimeline({ params: { id: directorOnlyDoc._id }, user: laboUser }, timelineRes, () => {});
    assert.equal(timelineRes.statusCode, 403);

    const timelineDirRes = createMockRes();
    await getDocumentTimeline({ params: { id: directorOnlyDoc._id }, user: directorDeptUser }, timelineDirRes, () => {});
    assert.equal(timelineDirRes.statusCode, 200);

    // 9. Personnel-Document links hide unassigned bureau director incoming doc from rh_manager
    const pdocDeniedRes = createMockRes();
    await listerPersonnelDuDocument(
      { params: { documentType: 'IncomingDocument', documentId: directorOnlyDoc._id }, user: rhManager },
      pdocDeniedRes,
      () => {}
    );
    assert.equal(pdocDeniedRes.statusCode, 403);

    const pdocMultiAllowedRes = createMockRes();
    PersonnelDocument.find = () => createChainableQuery([]);
    await listerPersonnelDuDocument(
      { params: { documentType: 'IncomingDocument', documentId: multiAssignedDoc._id }, user: rhManager },
      pdocMultiAllowedRes,
      () => {}
    );
    assert.equal(pdocMultiAllowedRes.statusCode, 200);

    const validPersonnelId = '64c000000000000000000001';
    Personnel.findOne = () => Promise.resolve({ _id: validPersonnelId, activeDepartment: DEPT_IDS.rh, isDeleted: false });
    PersonnelDocument.find = () => createChainableQuery([
      { _id: 'assoc-1', personnelId: validPersonnelId, documentType: 'IncomingDocument', documentId: directorOnlyDoc._id },
      { _id: 'assoc-2', personnelId: validPersonnelId, documentType: 'IncomingDocument', documentId: multiAssignedDoc._id },
    ]);
    IncomingDocument.find = () => createChainableQuery([directorOnlyDoc, multiAssignedDoc]);
    const listByPersRes = createMockRes();
    await listerDocumentsDuPersonnel({ params: { personnelId: validPersonnelId }, user: rhManager }, listByPersRes, () => {});
    assert.equal(listByPersRes.statusCode, 200);
    assert.equal(listByPersRes.body.data.length, 1);
    assert.equal(listByPersRes.body.data[0].documentId, multiAssignedDoc._id);
  } finally {
    OrganizationSettings.findOne = originals.orgFindOne;
    Department.find = originals.deptFind;
    IncomingDocument.find = originals.incFind;
    IncomingDocument.countDocuments = originals.incCount;
    IncomingDocument.findById = originals.incFindById;
    IncomingDocument.findOne = originals.incFindOne;
    OutgoingDocument.find = originals.outFind;
    OutgoingDocument.findById = originals.outFindById;
    SemanticIndex.find = originals.semFind;
    SemanticIndex.findOne = originals.semFindOne;
    Personnel.findOne = originals.persFindOne;
    PersonnelDocument.find = originals.persDocFind;
    AuditLog.find = originals.auditFind;
    ollamaService.getEmbeddingWithMeta = originals.getEmb;
    ollamaService.chat = originals.chatFn;
    fs.rmSync(TEST_TEMP_ROOT, { recursive: true, force: true });
  }
});
