'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'personnel_grade_sync_test_secret_2026';

const Personnel = require('../models/Personnel');
const RHPromotion = require('../models/rh/RHPromotion');
const User = require('../models/User');
const AuditLog = require('../models/AuditLog');
const {
  createPersonnel,
  updatePersonnel,
} = require('../controllers/personnelController');
const {
  createPromotion,
  updatePromotion,
  deletePromotion,
} = require('../controllers/rh/rhPersonnelHistoryController');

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

function withStubs(stubs, fn) {
  const originals = stubs.map(([obj, key]) => [obj, key, obj[key]]);
  for (const [obj, key, impl] of stubs) {
    obj[key] = impl;
  }
  return Promise.resolve()
    .then(fn)
    .finally(() => {
      for (const [obj, key, orig] of originals) {
        obj[key] = orig;
      }
    });
}

test('Personnel schema defines trimmed grade field with empty default', () => {
  const gradePath = Personnel.schema.path('grade');
  assert.ok(gradePath, 'Personnel schema must define grade');
  assert.equal(gradePath.instance, 'String');
  assert.equal(gradePath.options.trim, true);
  assert.equal(gradePath.options.default, '');
});

test('createPersonnel persists grade and creates initial RHPromotion record', async () => {
  const createdPersonnelId = new mongoose.Types.ObjectId();
  const actorId = new mongoose.Types.ObjectId();
  let capturedPersonnelData = null;
  let capturedPromotionData = null;

  await withStubs(
    [
      [Personnel, 'findOne', () => createChainableQuery(null)],
      [User, 'findOne', () => createChainableQuery(null)],
      [AuditLog, 'create', async () => ({ _id: new mongoose.Types.ObjectId() })],
      [
        Personnel,
        'create',
        async (data) => {
          capturedPersonnelData = data;
          return {
            ...data,
            _id: createdPersonnelId,
          };
        },
      ],
      [
        RHPromotion,
        'create',
        async (data) => {
          capturedPromotionData = data;
          return {
            ...data,
            _id: new mongoose.Types.ObjectId(),
          };
        },
      ],
    ],
    async () => {
      const req = {
        user: { _id: actorId, role: 'Admin' },
        ip: '127.0.0.1',
        body: {
          nom: 'Ben Ali',
          prenom: 'Karim',
          cin: '12345678',
          grade: '  ملازم أول  ',
          numeroArmee: '9876/A',
          arme: 'الإشارة',
          dateEngagement: '2024-03-15T00:00:00.000Z',
        },
      };
      const res = createMockRes();
      let nextErr = null;

      await createPersonnel(req, res, (err) => {
        nextErr = err;
      });

      assert.equal(nextErr, null);
      assert.equal(res.statusCode, 201);
      assert.equal(capturedPersonnelData.grade, 'ملازم أول');
      assert.equal(res.body.data.grade, 'ملازم أول');
      assert.ok(capturedPromotionData, 'Initial RHPromotion should be created');
      assert.equal(String(capturedPromotionData.personnelId), String(createdPersonnelId));
      assert.equal(capturedPromotionData.gradePrecedent, '');
      assert.equal(capturedPromotionData.gradeNouveau, 'ملازم أول');
      assert.equal(capturedPromotionData.datePromotion, '2024-03-15T00:00:00.000Z');
      assert.equal(String(capturedPromotionData.createdBy), String(actorId));
    }
  );
});

test('createPersonnel supports rank alias and skips initial RHPromotion when grade is empty', async () => {
  const createdPersonnelId = new mongoose.Types.ObjectId();
  let promotionCreateCalls = 0;
  let capturedPersonnelData = null;

  await withStubs(
    [
      [Personnel, 'findOne', () => createChainableQuery(null)],
      [User, 'findOne', () => createChainableQuery(null)],
      [AuditLog, 'create', async () => ({ _id: new mongoose.Types.ObjectId() })],
      [
        Personnel,
        'create',
        async (data) => {
          capturedPersonnelData = data;
          return { ...data, _id: createdPersonnelId };
        },
      ],
      [
        RHPromotion,
        'create',
        async () => {
          promotionCreateCalls += 1;
          return { _id: new mongoose.Types.ObjectId() };
        },
      ],
    ],
    async () => {
      // Case 1: Empty grade -> no RHPromotion created
      const resEmpty = createMockRes();
      await createPersonnel(
        {
          user: { _id: new mongoose.Types.ObjectId(), role: 'Admin' },
          ip: '127.0.0.1',
          body: { nom: 'Trabelsi', prenom: 'Sami', grade: '   ' },
        },
        resEmpty,
        (err) => {
          throw err;
        }
      );
      assert.equal(resEmpty.statusCode, 201);
      assert.equal(capturedPersonnelData.grade, '');
      assert.equal(promotionCreateCalls, 0);

      // Case 2: rank alias -> persists grade and creates RHPromotion
      const resRank = createMockRes();
      await createPersonnel(
        {
          user: { _id: new mongoose.Types.ObjectId(), role: 'Admin' },
          ip: '127.0.0.1',
          body: { nom: 'Trabelsi', prenom: 'Youssef', rank: 'نقيب' },
        },
        resRank,
        (err) => {
          throw err;
        }
      );
      assert.equal(resRank.statusCode, 201);
      assert.equal(capturedPersonnelData.grade, 'نقيب');
      assert.equal(promotionCreateCalls, 1);
    }
  );
});

test('updatePersonnel updates grade field cleanly', async () => {
  const personnelId = new mongoose.Types.ObjectId();
  const personnelDoc = {
    _id: personnelId,
    nom: 'Gharbi',
    prenom: 'Amine',
    grade: 'ملازم',
    poste: 'Chef de section',
    posteActuel: 'Chef de section',
    activeDepartment: null,
    departments: [],
    historiqueAffectations: [],
    userId: null,
    async save() {
      return this;
    },
  };

  await withStubs(
    [
      [Personnel, 'findOne', () => createChainableQuery(personnelDoc)],
      [AuditLog, 'create', async () => ({ _id: new mongoose.Types.ObjectId() })],
    ],
    async () => {
      const req = {
        params: { id: String(personnelId) },
        user: { _id: new mongoose.Types.ObjectId(), role: 'Admin' },
        ip: '127.0.0.1',
        body: { grade: '  نقيب  ' },
      };
      const res = createMockRes();
      let nextErr = null;

      await updatePersonnel(req, res, (err) => {
        nextErr = err;
      });

      assert.equal(nextErr, null);
      assert.equal(res.statusCode, 200);
      assert.equal(personnelDoc.grade, 'نقيب');
    }
  );
});

test('Promotion create, update, and delete synchronize Personnel.grade with latest RHPromotion', async () => {
  const personnelId = new mongoose.Types.ObjectId();
  const promoId = new mongoose.Types.ObjectId();
  const syncedGrades = [];
  let latestPromotionResult = {
    _id: promoId,
    personnelId,
    gradePrecedent: 'ملازم',
    gradeNouveau: 'ملازم أول',
    datePromotion: new Date('2026-01-10'),
  };

  await withStubs(
    [
      [
        Personnel,
        'findOne',
        () =>
          createChainableQuery({
            _id: personnelId,
            grade: 'ملازم',
          }),
      ],
      [
        Personnel,
        'findByIdAndUpdate',
        async (_id, update) => {
          syncedGrades.push(update.grade);
          return { _id, ...update };
        },
      ],
      [
        RHPromotion,
        'create',
        async (payload) => ({
          _id: promoId,
          ...payload,
        }),
      ],
      [
        RHPromotion,
        'findOne',
        () => createChainableQuery(latestPromotionResult),
      ],
      [
        RHPromotion,
        'findByIdAndUpdate',
        async (_id, update) => ({
          _id,
          personnelId,
          ...update,
        }),
      ],
      [
        RHPromotion,
        'findByIdAndDelete',
        async () => ({
          _id: promoId,
          personnelId,
        }),
      ],
    ],
    async () => {
      // 1. Create promotion -> updates Personnel.grade to 'ملازم أول'
      const createRes = createMockRes();
      await createPromotion(
        {
          params: { personnelId: String(personnelId) },
          user: { _id: new mongoose.Types.ObjectId() },
          body: {
            gradePrecedent: 'ملازم',
            gradeNouveau: 'ملازم أول',
            datePromotion: '2026-01-10',
          },
        },
        createRes,
        (err) => {
          throw err;
        }
      );
      assert.equal(createRes.statusCode, 201);
      assert.equal(syncedGrades.at(-1), 'ملازم أول');

      // 2. Update promotion -> updates Personnel.grade to 'نقيب'
      latestPromotionResult = {
        _id: promoId,
        personnelId,
        gradePrecedent: 'ملازم',
        gradeNouveau: 'نقيب',
        datePromotion: new Date('2026-02-15'),
      };
      const updateRes = createMockRes();
      await updatePromotion(
        {
          params: { id: String(promoId) },
          user: { _id: new mongoose.Types.ObjectId() },
          body: { gradeNouveau: 'نقيب' },
        },
        updateRes,
        (err) => {
          throw err;
        }
      );
      assert.equal(updateRes.statusCode, 200);
      assert.equal(syncedGrades.at(-1), 'نقيب');

      // 3. Delete promotion with remaining earlier promotion -> reverts Personnel.grade to 'ملازم'
      latestPromotionResult = {
        _id: new mongoose.Types.ObjectId(),
        personnelId,
        gradePrecedent: '',
        gradeNouveau: 'ملازم',
        datePromotion: new Date('2024-01-01'),
      };
      const deleteRes = createMockRes();
      await deletePromotion(
        {
          params: { id: String(promoId) },
        },
        deleteRes,
        (err) => {
          throw err;
        }
      );
      assert.equal(deleteRes.statusCode, 200);
      assert.equal(syncedGrades.at(-1), 'ملازم');
    }
  );
});
