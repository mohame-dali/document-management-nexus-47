'use strict';

const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'personnel_rbac_test_secret_2026';

const User = require('../models/User');
const Department = require('../models/Department');
const { authorize, checkRHAccess } = require('../middleware/auth');
const OrganizationSettings = require('../models/OrganizationSettings');
const { getUsers, getAssignableUsers } = require('../controllers/users/listControllers');
const { getUser } = require('../controllers/users/detailControllers');
const {
  createUser,
  updateUser,
  deleteUser,
  restoreUser,
  permanentDeleteUser,
} = require('../controllers/users/managementControllers');
const {
  deactivateUser,
  resetPassword,
  unlockUser,
} = require('../controllers/users/accountControllers');
const { uploadPhoto } = require('../controllers/users/photoControllers');
const { updateUserPassword } = require('../controllers/auth/passwordController');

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

test('backend/routes/users.js restricts all user management endpoints exclusively to Admin while preserving messaging/assignable/photo', () => {
  const routeSrc = fs.readFileSync(path.resolve(__dirname, '../routes/users.js'), 'utf8');

  // Ensure no user management route uses AdminDepartment or Director
  assert.match(routeSrc, /\.get\(authorize\('Admin'\),\s*getUsers\)/);
  assert.match(routeSrc, /\.post\(\s*authorize\('Admin'\),[\s\S]*?createUser\s*\)/);
  assert.match(routeSrc, /\.get\(authorize\('Admin'\),\s*getUser\)/);
  assert.match(routeSrc, /\.put\(\s*authorize\('Admin'\),[\s\S]*?updateUser\s*\)/);
  assert.match(routeSrc, /\.delete\(\s*authorize\('Admin'\),[\s\S]*?deleteUser\s*\)/);
  assert.match(routeSrc, /router\.route\('\/:id\/restore'\)[\s\S]*?\.patch\(\s*authorize\('Admin'\)[\s\S]*?\.put\(\s*authorize\('Admin'\)/);
  assert.match(routeSrc, /router\.delete\('\/:id\/permanent',\s*authorize\('Admin'\)/);
  assert.match(routeSrc, /router\.put\('\/:id\/deactivate',\s*authorize\('Admin'\)/);
  assert.match(routeSrc, /router\.put\('\/:id\/resetpassword',\s*authorize\('Admin'\)/);
  assert.match(routeSrc, /router\.put\('\/:id\/unlock',\s*authorize\('Admin'\)/);
  assert.match(routeSrc, /router\.put\('\/:id\/password',\s*authorize\('Admin'\)/);

  // Messaging & assignable remain intact
  assert.match(routeSrc, /router\.get\('\/messaging',\s*getUsers\)/);
  assert.match(routeSrc, /router\.get\('\/assignable',\s*authorize\('Director',\s*'Admin',\s*'AdminDepartment'\),\s*getAssignableUsers\)/);

  // Check authorize('Admin') middleware directly rejects non-Admin roles via ErrorResponse(403)
  const adminOnlyMw = authorize('Admin');
  for (const role of ['AdminDepartment', 'Director', 'Directeur', 'AdminTuningDesk', 'User']) {
    let nextErr = null;
    const res = createMockRes();
    adminOnlyMw({ user: { role }, originalUrl: '/api/users' }, res, (err) => { nextErr = err || null; });
    assert.ok(nextErr, `authorize('Admin') must reject ${role}`);
    assert.equal(nextErr.statusCode, 403);
  }
  {
    let nextErr = 'unset';
    const res = createMockRes();
    adminOnlyMw({ user: { role: 'Admin' }, originalUrl: '/api/users' }, res, (err) => { nextErr = err; });
    assert.equal(nextErr, undefined);
  }
});

test('User Management controllers deny rh_manager, Director, non-RH AdminDepartment, AdminTuningDesk, and User with 403 while preserving messaging/assignable and RH access', async () => {
  const rhDeptId = new mongoose.Types.ObjectId();
  const qtDeptId = new mongoose.Types.ObjectId();
  const targetUserId = new mongoose.Types.ObjectId();

  const actors = {
    admin: { _id: new mongoose.Types.ObjectId(), role: 'Admin', username: 'sysadmin' },
    rhManager: { _id: new mongoose.Types.ObjectId(), role: 'AdminDepartment', activeDepartment: rhDeptId, username: 'rh_mgr' },
    director: { _id: new mongoose.Types.ObjectId(), role: 'Director', username: 'director' },
    nonRhDept: { _id: new mongoose.Types.ObjectId(), role: 'AdminDepartment', activeDepartment: qtDeptId, username: 'qt_mgr' },
    tuningDesk: { _id: new mongoose.Types.ObjectId(), role: 'AdminTuningDesk', username: 'bo_mgr' },
    standardUser: { _id: new mongoose.Types.ObjectId(), role: 'User', activeDepartment: qtDeptId, username: 'agent1' },
  };

  const nonAdminActors = [
    actors.rhManager,
    actors.director,
    actors.nonRhDept,
    actors.tuningDesk,
    actors.standardUser,
  ];

  await withStubs(
    [
      [OrganizationSettings, 'findOne', () => createChainableQuery({ rhDepartmentId: rhDeptId })],
      [Department, 'find', () => createChainableQuery([{ _id: rhDeptId, name: 'RH', parentDepartment: null }])],
      [User, 'find', () => createChainableQuery([{ _id: targetUserId, username: 'agent_list', role: 'User' }])],
      [User, 'findOne', () => createChainableQuery({
        _id: targetUserId,
        username: 'agent_list',
        role: 'User',
        departments: [qtDeptId],
        isDeleted: false,
        async save() { return this; },
      })],
    ],
    async () => {
      for (const actor of nonAdminActors) {
        // 1. getUsers management list
        let err = null;
        await getUsers({ baseUrl: '/api/users', path: '/', originalUrl: '/api/users', query: {}, user: actor }, createMockRes(), (e) => { err = e; });
        assert.equal(err?.statusCode, 403, `getUsers should deny ${actor.role}`);

        // 2. getUser detail
        err = null;
        await getUser({ params: { id: String(targetUserId) }, user: actor }, createMockRes(), (e) => { err = e; });
        assert.equal(err?.statusCode, 403, `getUser should deny ${actor.role}`);

        // 3. createUser
        err = null;
        await createUser({ body: { username: 'x', password: 'Password1!', role: 'User' }, user: actor }, createMockRes(), (e) => { err = e; });
        assert.equal(err?.statusCode, 403, `createUser should deny ${actor.role}`);

        // 4. updateUser
        err = null;
        await updateUser({ params: { id: String(targetUserId) }, body: { username: 'y' }, user: actor }, createMockRes(), (e) => { err = e; });
        assert.equal(err?.statusCode, 403, `updateUser should deny ${actor.role}`);

        // 5. deleteUser
        err = null;
        await deleteUser({ params: { id: String(targetUserId) }, user: actor }, createMockRes(), (e) => { err = e; });
        assert.equal(err?.statusCode, 403, `deleteUser should deny ${actor.role}`);

        // 6. restoreUser
        err = null;
        await restoreUser({ params: { id: String(targetUserId) }, user: actor }, createMockRes(), (e) => { err = e; });
        assert.equal(err?.statusCode, 403, `restoreUser should deny ${actor.role}`);

        // 7. permanentDeleteUser
        err = null;
        await permanentDeleteUser({ params: { id: String(targetUserId) }, user: actor }, createMockRes(), (e) => { err = e; });
        assert.equal(err?.statusCode, 403, `permanentDeleteUser should deny ${actor.role}`);

        // 8. deactivateUser
        err = null;
        await deactivateUser({ params: { id: String(targetUserId) }, body: { isActive: false }, user: actor }, createMockRes(), (e) => { err = e; });
        assert.equal(err?.statusCode, 403, `deactivateUser should deny ${actor.role}`);

        // 9. resetPassword
        err = null;
        await resetPassword({ params: { id: String(targetUserId) }, body: {}, user: actor }, createMockRes(), (e) => { err = e; });
        assert.equal(err?.statusCode, 403, `resetPassword should deny ${actor.role}`);

        // 10. unlockUser
        err = null;
        await unlockUser({ params: { id: String(targetUserId) }, user: actor }, createMockRes(), (e) => { err = e; });
        assert.equal(err?.statusCode, 403, `unlockUser should deny ${actor.role}`);

        // 11. updateUserPassword
        err = null;
        await updateUserPassword({ params: { id: String(targetUserId) }, body: { newPassword: 'Password1!' }, user: actor }, createMockRes(), (e) => { err = e; });
        assert.equal(err?.statusCode, 403, `updateUserPassword should deny ${actor.role}`);

        // 12. uploadPhoto for another user
        err = null;
        await uploadPhoto({ params: { id: String(targetUserId) }, file: { filename: 'a.png' }, user: actor }, createMockRes(), (e) => { err = e; });
        assert.equal(err?.statusCode, 403, `uploadPhoto for another user should deny ${actor.role}`);
      }

      // Admin CAN view management user list
      const adminListRes = createMockRes();
      let adminListErr = null;
      await getUsers({ baseUrl: '/api/users', path: '/', originalUrl: '/api/users', query: {}, user: actors.admin }, adminListRes, (e) => { adminListErr = e; });
      assert.equal(adminListErr, null);
      assert.equal(adminListRes.statusCode, 200);
      assert.equal(adminListRes.body.success, true);

      // All roles CAN still access /messaging lookup
      const msgRes = createMockRes();
      let msgErr = null;
      await getUsers({ baseUrl: '/api/users', path: '/messaging', originalUrl: '/api/users/messaging', query: {}, user: actors.rhManager }, msgRes, (e) => { msgErr = e; });
      assert.equal(msgErr, null);
      assert.equal(msgRes.statusCode, 200);

      // Department managers / Director / Admin CAN still access /assignable
      const assignRes = createMockRes();
      let assignErr = null;
      await getAssignableUsers({ user: actors.rhManager }, assignRes, (e) => { assignErr = e; });
      assert.equal(assignErr, null);
      assert.equal(assignRes.statusCode, 200);

      // RH Manager still retains full HR access via checkRHAccess
      const rhGateRes = createMockRes();
      let rhGateNext = false;
      await checkRHAccess({ user: actors.rhManager }, rhGateRes, () => { rhGateNext = true; });
      assert.equal(rhGateNext, true);
    }
  );
});
