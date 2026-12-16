'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'admin_password_update_test_secret_2026';

const User = require('../models/User');
const { protect } = require('../middleware/auth');
const { updateUserPassword } = require('../controllers/auth/passwordController');
const { resetPassword } = require('../controllers/users/accountControllers');
const { updateUser } = require('../controllers/users/managementControllers');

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

test('updateUserPassword hashes once via User model, invalidates old password, unlocks account, and sets passwordChangedAt', async () => {
  const userId = new mongoose.Types.ObjectId();
  const adminActor = { _id: new mongoose.Types.ObjectId(), role: 'Admin', username: 'sysadmin' };
  const oldPlain = 'OldPass123!';
  const newPlain = 'NewPass456!';

  // Simulate real Mongoose User instance loaded from MongoDB
  const userDoc = new User({
    _id: userId,
    username: 'target_user',
    password: oldPlain,
    role: 'User',
    isActive: true,
    failedLoginAttempts: 5,
    lockUntil: new Date(Date.now() + 15 * 60 * 1000),
  });
  // Simulate initial saved state with hashed old password
  const initialSalt = await bcrypt.genSalt(10);
  userDoc.password = await bcrypt.hash(oldPlain, initialSalt);
  userDoc.$isNew = false;
  userDoc.unmarkModified('password');

  // Override save() to run schema validation + pre('save') logic without live MongoDB
  userDoc.save = async function () {
    await this.validate();
    if (this.isModified('password')) {
      const salt = await bcrypt.genSalt(10);
      this.password = await bcrypt.hash(this.password, salt);
      if (!this.isNew && !this.isModified('passwordChangedAt')) {
        this.passwordChangedAt = new Date();
      }
    }
    this.unmarkModified('password');
    this.unmarkModified('passwordChangedAt');
    return this;
  };

  await withStubs(
    [[User, 'findOne', () => createChainableQuery(userDoc)]],
    async () => {
      // Weak password should fail cleanly with 400 without modifying stored hash
      const weakRes = createMockRes();
      let weakErr = null;
      await updateUserPassword(
        { params: { id: String(userId) }, body: { newPassword: 'weak' }, user: adminActor },
        weakRes,
        (err) => { weakErr = err; }
      );
      assert.equal(weakErr?.statusCode, 400);
      assert.equal(await userDoc.matchPassword(oldPlain), true);

      // Valid admin password change
      const beforeChangeMs = Date.now();
      const res = createMockRes();
      let nextErr = null;
      await updateUserPassword(
        { params: { id: String(userId) }, body: { newPassword: newPlain }, user: adminActor },
        res,
        (err) => { nextErr = err; }
      );

      assert.equal(nextErr, null);
      assert.equal(res.statusCode, 200);
      assert.equal(res.body.success, true);

      // Old password MUST fail and new password MUST pass
      assert.equal(await userDoc.matchPassword(oldPlain), false, 'Old password must no longer match');
      assert.equal(await userDoc.matchPassword(newPlain), true, 'New password must match');

      // Lockout counters reset and passwordChangedAt recorded
      assert.equal(userDoc.failedLoginAttempts, 0);
      assert.equal(userDoc.lockUntil, null);
      assert.ok(userDoc.passwordChangedAt instanceof Date);
      assert.ok(userDoc.passwordChangedAt.getTime() >= beforeChangeMs - 5);
    }
  );
});

test('resetPassword updates MongoDB with single bcrypt hash, unlocks account, and records passwordChangedAt', async () => {
  const userId = new mongoose.Types.ObjectId();
  const adminActor = { _id: new mongoose.Types.ObjectId(), role: 'Admin', username: 'sysadmin' };
  const oldPlain = 'OldPass123!';
  const newPlain = 'ResetPass789!';
  let persistedUpdate = null;

  await withStubs(
    [
      [User, 'findOne', () => createChainableQuery({ _id: userId, username: 'agent_x', role: 'User', isDeleted: false })],
      [User, 'findByIdAndUpdate', (_id, update) => {
        persistedUpdate = update;
        return createChainableQuery({ _id: userId, username: 'agent_x' });
      }],
    ],
    async () => {
      const res = createMockRes();
      let nextErr = null;
      await resetPassword(
        { params: { id: String(userId) }, body: { newPassword: newPlain }, user: adminActor },
        res,
        (err) => { nextErr = err; }
      );

      assert.equal(nextErr, null);
      assert.equal(res.statusCode, 200);
      assert.equal(res.body.newPassword, newPlain);
      assert.ok(persistedUpdate?.$set?.password);
      assert.equal(await bcrypt.compare(oldPlain, persistedUpdate.$set.password), false);
      assert.equal(await bcrypt.compare(newPlain, persistedUpdate.$set.password), true);
      assert.equal(persistedUpdate.$set.failedLoginAttempts, 0);
      assert.equal(persistedUpdate.$set.lockUntil, null);
      assert.ok(persistedUpdate.$set.passwordChangedAt instanceof Date);
    }
  );
});

test('updateUser (PUT /api/users/:id) updates password when Admin supplies non-empty password and leaves it unchanged when empty', async () => {
  const userId = new mongoose.Types.ObjectId();
  const adminActor = { _id: new mongoose.Types.ObjectId(), role: 'Admin', username: 'sysadmin' };
  const oldPlain = 'OldPass123!';
  const newPlain = 'EditedPass99!';

  const userDoc = new User({
    _id: userId,
    username: 'edit_target',
    password: oldPlain,
    role: 'User',
    isActive: true,
    failedLoginAttempts: 3,
    lockUntil: new Date(Date.now() + 10000),
  });
  const initialSalt = await bcrypt.genSalt(10);
  userDoc.password = await bcrypt.hash(oldPlain, initialSalt);
  userDoc.$isNew = false;
  userDoc.unmarkModified('password');

  userDoc.save = async function () {
    await this.validate();
    if (this.isModified('password')) {
      const salt = await bcrypt.genSalt(10);
      this.password = await bcrypt.hash(this.password, salt);
      if (!this.isNew && !this.isModified('passwordChangedAt')) {
        this.passwordChangedAt = new Date();
      }
    }
    this.unmarkModified('password');
    this.unmarkModified('passwordChangedAt');
    return this;
  };

  await withStubs(
    [
      [User, 'findOne', () => createChainableQuery(userDoc)],
      [User, 'findById', () => createChainableQuery(userDoc)],
    ],
    async () => {
      // Empty password string (EditUser default) should NOT fail or alter existing password
      const resNoPwd = createMockRes();
      let errNoPwd = null;
      await updateUser(
        { params: { id: String(userId) }, body: { password: '', isActive: true }, user: adminActor },
        resNoPwd,
        (err) => { errNoPwd = err; }
      );
      assert.equal(errNoPwd, null);
      assert.equal(resNoPwd.statusCode, 200);
      assert.equal(await userDoc.matchPassword(oldPlain), true);

      // Non-empty password supplied by Admin SHOULD update password with single hash
      const resWithPwd = createMockRes();
      let errWithPwd = null;
      await updateUser(
        { params: { id: String(userId) }, body: { password: newPlain }, user: adminActor },
        resWithPwd,
        (err) => { errWithPwd = err; }
      );
      assert.equal(errWithPwd, null);
      assert.equal(resWithPwd.statusCode, 200);
      assert.equal(await userDoc.matchPassword(oldPlain), false);
      assert.equal(await userDoc.matchPassword(newPlain), true);
      assert.equal(userDoc.failedLoginAttempts, 0);
      assert.equal(userDoc.lockUntil, null);
      assert.ok(userDoc.passwordChangedAt instanceof Date);
    }
  );
});

test('protect middleware rejects JWT issued before passwordChangedAt and accepts JWT issued after', async () => {
  const userId = new mongoose.Types.ObjectId();
  const oldTokenIssuedAtMs = Date.now() - 5000;
  const passwordChangedAt = new Date(oldTokenIssuedAtMs + 2500);
  const newTokenIssuedAtMs = passwordChangedAt.getTime() + 100;

  const userDoc = new User({
    _id: userId,
    username: 'session_user',
    password: 'StrongPassword1',
    role: 'User',
    isActive: true,
    isDeleted: false,
    passwordChangedAt,
  });

  const oldToken = jwt.sign(
    { id: String(userId), iatMs: oldTokenIssuedAtMs },
    process.env.JWT_SECRET,
    { expiresIn: '1h' }
  );
  const newToken = jwt.sign(
    { id: String(userId), iatMs: newTokenIssuedAtMs },
    process.env.JWT_SECRET,
    { expiresIn: '1h' }
  );

  // Also test legacy token without iatMs (using standard seconds `iat`)
  const legacyOldToken = jwt.sign(
    { id: String(userId), iat: Math.floor(passwordChangedAt.getTime() / 1000) - 5 },
    process.env.JWT_SECRET,
    { expiresIn: '1h' }
  );

  const originalReadyState = mongoose.connection.readyState;
  Object.defineProperty(mongoose.connection, 'readyState', { value: 1, configurable: true });

  try {
    await withStubs(
      [[User, 'findById', () => createChainableQuery(userDoc)]],
      async () => {
        // Old token rejected with 401
        let oldErr = null;
        await protect(
          { headers: { authorization: `Bearer ${oldToken}` }, cookies: {}, query: {} },
          createMockRes(),
          (err) => { oldErr = err || null; }
        );
        assert.equal(oldErr?.statusCode, 401);

        // Legacy old token rejected with 401
        let legacyErr = null;
        await protect(
          { headers: { authorization: `Bearer ${legacyOldToken}` }, cookies: {}, query: {} },
          createMockRes(),
          (err) => { legacyErr = err || null; }
        );
        assert.equal(legacyErr?.statusCode, 401);

        // New token issued after passwordChangedAt accepted
        let newErr = null;
        const req = { headers: { authorization: `Bearer ${newToken}` }, cookies: {}, query: {} };
        await protect(req, createMockRes(), (err) => { newErr = err || null; });
        assert.equal(newErr, null);
        assert.equal(String(req.user._id), String(userId));
      }
    );
  } finally {
    Object.defineProperty(mongoose.connection, 'readyState', { value: originalReadyState, configurable: true });
  }
});
