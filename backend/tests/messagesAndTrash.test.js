'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const mongoose = require('mongoose');

process.env.NODE_ENV = 'test';

const Message = require('../models/Message');
const User = require('../models/User');
const AuditLog = require('../models/AuditLog');
const {
  sendMessage,
  deleteMessage,
  markAsRead,
  getMessage,
  getConversation,
} = require('../controllers/messages');
const { restoreItem, permanentDelete } = require('../controllers/trashController');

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

function runController(fn, req, res) {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (err) => {
      if (settled) return;
      settled = true;
      resolve(err || null);
    };
    Promise.resolve(fn(req, res, finish))
      .then(() => {
        if (!settled) {
          settled = true;
          resolve(null);
        }
      })
      .catch(finish);
  });
}

test('Internal Messaging & Trash End-to-End Workflows', async (t) => {
  const SENDER_ID = new mongoose.Types.ObjectId();
  const RECIPIENT_ID = new mongoose.Types.ObjectId();
  const OTHER_ID = new mongoose.Types.ObjectId();
  const DEPT_ID = new mongoose.Types.ObjectId();

  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dms-msg-test-'));

  const originals = {
    userFind: User.find,
    msgCreate: Message.create,
    msgFindById: Message.findById,
    msgFind: Message.find,
    msgFindByIdAndUpdate: Message.findByIdAndUpdate,
    msgFindOneAndUpdate: Message.findOneAndUpdate,
    msgFindByIdAndDelete: Message.findByIdAndDelete,
    auditCreate: AuditLog.create,
  };

  let createdPayloads = [];
  let deletedIds = [];
  let store = new Map();

  function attachDocMethods(doc) {
    doc.saveCalls = doc.saveCalls || 0;
    doc.deleteOneCalled = false;
    doc.save = async () => {
      doc.saveCalls += 1;
      store.set(String(doc._id), doc);
      return doc;
    };
    doc.deleteOne = async () => {
      doc.deleteOneCalled = true;
      store.delete(String(doc._id));
    };
    doc.toObject = () => ({ ...doc });
    return doc;
  }

  t.beforeEach(() => {
    createdPayloads = [];
    deletedIds = [];
    store = new Map();

    AuditLog.create = async () => ({});
    User.find = (filter) => {
      if (filter && filter._id && Array.isArray(filter._id.$in)) {
        const requested = filter._id.$in.map(String);
        const users = [
          { _id: SENDER_ID, username: 'sender', activeDepartment: { _id: DEPT_ID, name: 'RH' }, isActive: true },
          { _id: RECIPIENT_ID, username: 'recipient', activeDepartment: { _id: DEPT_ID, name: 'RH' }, isActive: true },
        ].filter((u) => requested.includes(String(u._id)));
        return createChainableQuery(users);
      }
      return createChainableQuery([]);
    };

    Message.create = async (payload) => {
      createdPayloads.push(payload);
      const doc = attachDocMethods({
        _id: new mongoose.Types.ObjectId(),
        ...payload,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      store.set(String(doc._id), doc);
      return doc;
    };

    Message.findById = (id) => createChainableQuery(store.get(String(id)) || null);
    Message.find = () => createChainableQuery(Array.from(store.values()));
    Message.findByIdAndDelete = async (id) => {
      deletedIds.push(String(id));
      const existing = store.get(String(id)) || null;
      store.delete(String(id));
      return existing;
    };
  });

  t.after(() => {
    User.find = originals.userFind;
    Message.create = originals.msgCreate;
    Message.findById = originals.msgFindById;
    Message.find = originals.msgFind;
    Message.findByIdAndUpdate = originals.msgFindByIdAndUpdate;
    Message.findOneAndUpdate = originals.msgFindOneAndUpdate;
    Message.findByIdAndDelete = originals.msgFindByIdAndDelete;
    AuditLog.create = originals.auditCreate;
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  await t.test('sendMessage rejects missing content/files and cleans up uploaded temp files', async () => {
    const tempFile = path.join(tempDir, 'msg-orphan-empty.pdf');
    fs.writeFileSync(tempFile, '%PDF-1.4\n');

    const req = {
      user: { _id: SENDER_ID, activeDepartment: DEPT_ID },
      body: { recipientIds: [String(RECIPIENT_ID)], subject: 'Test', content: '   ' },
      files: [],
    };
    const res = makeRes();
    const err = await runController(sendMessage, req, res);
    assert.ok(err);
    assert.equal(err.statusCode, 400);

    // Invalid subject (>200 chars) WITH uploaded file must unlink temp file
    const reqLongSubject = {
      user: { _id: SENDER_ID, activeDepartment: DEPT_ID },
      body: { recipientIds: [String(RECIPIENT_ID)], subject: 'x'.repeat(201), content: 'Hello' },
      files: [{ filename: 'msg-orphan-empty.pdf', originalName: 'doc.pdf', path: tempFile, size: 10, mimetype: 'application/pdf' }],
    };
    const err2 = await runController(sendMessage, reqLongSubject, makeRes());
    assert.ok(err2);
    assert.equal(err2.statusCode, 400);
    assert.equal(fs.existsSync(tempFile), false);
  });

  await t.test('sendMessage deduplicates recipients, initializes permanentlyDeletedBy, and attaches metadata', async () => {
    const tempFile = path.join(tempDir, 'msg-valid-attach.pdf');
    fs.writeFileSync(tempFile, '%PDF-1.4\n');

    const req = {
      user: { _id: SENDER_ID, activeDepartment: { _id: DEPT_ID } },
      body: {
        recipientIds: JSON.stringify([String(RECIPIENT_ID), String(RECIPIENT_ID), 'not-an-id']),
        subject: 'Note interne',
        content: 'Bonjour',
        priority: 'high',
      },
      files: [
        {
          filename: 'msg-valid-attach.pdf',
          originalname: 'note.pdf',
          path: tempFile,
          size: 128,
          mimetype: 'application/pdf',
        },
      ],
    };
    const res = makeRes();
    const err = await runController(sendMessage, req, res);
    assert.equal(err, null);
    assert.equal(res.statusCode, 201);
    assert.equal(res.body.success, true);
    assert.equal(createdPayloads.length, 1);
    assert.equal(createdPayloads[0].recipients.length, 1);
    assert.deepEqual(createdPayloads[0].permanentlyDeletedBy, []);
    assert.equal(createdPayloads[0].attachments[0].filename, 'msg-valid-attach.pdf');
    assert.equal(createdPayloads[0].attachments[0].originalName, 'note.pdf');
  });

  await t.test('sendMessage & getMessage decode Multer Latin-1 French/Arabic mojibake filenames to UTF-8', async () => {
    const { normalizeUploadedFilename, getFilenameQueryVariants } = require('../utils/fileSecurity');
    const frenchUtf8 = "Capture d'écran (2).png";
    const frenchMojibake = Buffer.from(frenchUtf8, 'utf8').toString('latin1');
    const arabicUtf8 = 'تقرير شهري.pdf';
    const arabicMojibake = Buffer.from(arabicUtf8, 'utf8').toString('latin1');

    assert.equal(normalizeUploadedFilename(frenchMojibake), frenchUtf8);
    assert.equal(normalizeUploadedFilename(frenchUtf8), frenchUtf8);
    assert.equal(normalizeUploadedFilename(arabicMojibake), arabicUtf8);
    assert.equal(normalizeUploadedFilename(arabicUtf8), arabicUtf8);
    assert.ok(getFilenameQueryVariants(frenchUtf8).includes(frenchMojibake));

    const tempImg = path.join(tempDir, 'msg-french-screen.png');
    fs.writeFileSync(tempImg, 'PNGDATA');

    const req = {
      user: { _id: SENDER_ID, activeDepartment: { _id: DEPT_ID } },
      body: {
        recipientIds: [String(RECIPIENT_ID)],
        subject: 'Capture',
        content: 'Voici la capture',
      },
      files: [
        {
          filename: 'msg-french-screen.png',
          originalname: frenchMojibake,
          path: tempImg,
          size: 512,
          mimetype: 'image/png',
        },
      ],
    };
    const res = makeRes();
    const err = await runController(sendMessage, req, res);
    assert.equal(err, null);
    assert.equal(res.statusCode, 201);
    assert.equal(createdPayloads[0].attachments[0].originalName, frenchUtf8);
    assert.equal(res.body.data.attachments[0].originalName, frenchUtf8);

    // Historical message stored with mojibake originalName is normalized when fetched
    const legacyMsgId = new mongoose.Types.ObjectId();
    const legacyDoc = attachDocMethods({
      _id: legacyMsgId,
      sender: { _id: SENDER_ID, username: 'sender' },
      recipients: [{ user: { _id: RECIPIENT_ID, username: 'recipient' }, read: true }],
      subject: 'Legacy',
      content: 'Old attachment',
      attachments: [{ filename: 'msg-old.png', originalName: frenchMojibake, mimetype: 'image/png' }],
      deletedBy: [],
      permanentlyDeletedBy: [],
    });
    store.set(String(legacyMsgId), legacyDoc);

    const detailRes = makeRes();
    const detailErr = await runController(
      getMessage,
      { user: { _id: SENDER_ID, role: 'User' }, params: { id: String(legacyMsgId) } },
      detailRes
    );
    assert.equal(detailErr, null);
    assert.equal(detailRes.statusCode, 200);
    assert.equal(detailRes.body.data.attachments[0].originalName, frenchUtf8);
  });

  await t.test('getConversation returns 400 on invalid target userId instead of CastError', async () => {
    const req = {
      user: { _id: SENDER_ID },
      params: { userId: 'invalid-object-id' },
    };
    const res = makeRes();
    const err = await runController(getConversation, req, res);
    assert.equal(err, null);
    assert.equal(res.statusCode, 400);
    assert.equal(res.body.success, false);
  });

  await t.test('markAsRead & getMessage update read receipt for recipient and enforce access checks', async () => {
    const msgId = new mongoose.Types.ObjectId();
    const doc = attachDocMethods({
      _id: msgId,
      sender: { _id: SENDER_ID, username: 'sender' },
      recipients: [{ user: { _id: RECIPIENT_ID, username: 'recipient' }, read: false, readAt: null }],
      subject: 'Test',
      content: 'Body',
      deletedBy: [],
      permanentlyDeletedBy: [],
    });
    store.set(String(msgId), doc);

    // Invalid ID -> 400
    const errInvalid = await runController(markAsRead, { user: { _id: RECIPIENT_ID }, params: { id: 'bad-id' } }, makeRes());
    assert.equal(errInvalid.statusCode, 400);

    // Uninvolved user -> 403
    const errForbidden = await runController(getMessage, { user: { _id: OTHER_ID, role: 'User' }, params: { id: String(msgId) } }, makeRes());
    assert.equal(errForbidden.statusCode, 403);

    // Valid markAsRead by recipient -> updates read=true and readAt
    const resRead = makeRes();
    const errRead = await runController(markAsRead, { user: { _id: RECIPIENT_ID }, params: { id: String(msgId) } }, resRead);
    assert.equal(errRead, null);
    assert.equal(resRead.statusCode, 200);
    assert.equal(doc.recipients[0].read, true);
    assert.ok(doc.recipients[0].readAt instanceof Date);
    assert.equal(doc.saveCalls, 1);

    // Second markAsRead should not re-save unnecessarily
    const errRead2 = await runController(markAsRead, { user: { _id: RECIPIENT_ID }, params: { id: String(msgId) } }, makeRes());
    assert.equal(errRead2, null);
    assert.equal(doc.saveCalls, 1);
  });

  await t.test('deleteMessage only soft-deletes per user via deletedBy and NEVER hard-deletes prematurely', async () => {
    const msgId = new mongoose.Types.ObjectId();
    const doc = attachDocMethods({
      _id: msgId,
      sender: SENDER_ID,
      recipients: [{ user: RECIPIENT_ID, read: true }],
      deletedBy: [],
      permanentlyDeletedBy: [],
    });
    store.set(String(msgId), doc);

    Message.findByIdAndUpdate = async (id, update) => {
      const target = store.get(String(id));
      if (!target) return null;
      if (update?.$addToSet?.deletedBy) {
        const val = update.$addToSet.deletedBy;
        if (!target.deletedBy.some((d) => String(d) === String(val))) {
          target.deletedBy.push(val);
        }
      }
      return target;
    };

    // Both sender and recipient soft-delete the message
    const res1 = makeRes();
    assert.equal(await runController(deleteMessage, { user: { _id: SENDER_ID }, params: { id: String(msgId) } }, res1), null);
    assert.equal(res1.statusCode, 200);

    const res2 = makeRes();
    assert.equal(await runController(deleteMessage, { user: { _id: RECIPIENT_ID }, params: { id: String(msgId) } }, res2), null);
    assert.equal(res2.statusCode, 200);

    // Document must STILL exist for Trash restore/purge workflows
    assert.equal(store.has(String(msgId)), true);
    assert.equal(doc.deleteOneCalled, false);
    assert.equal(deletedIds.length, 0);
    assert.equal(doc.deletedBy.length, 2);
  });

  await t.test('Trash restoreItem pulls user from deletedBy and permanentDelete purges document + file ONLY after all active parties purge', async () => {
    const attachmentPath = path.join(tempDir, 'msg-trash-purge.pdf');
    fs.writeFileSync(attachmentPath, '%PDF-1.4\npurge-test');

    const msgId = new mongoose.Types.ObjectId();
    const doc = attachDocMethods({
      _id: msgId,
      sender: SENDER_ID,
      recipients: [{ user: RECIPIENT_ID, read: true }],
      attachments: [{ filename: 'msg-trash-purge.pdf', originalName: 'purge.pdf', path: attachmentPath }],
      deletedBy: [SENDER_ID, RECIPIENT_ID],
      permanentlyDeletedBy: [],
    });
    store.set(String(msgId), doc);

    Message.findOneAndUpdate = async (filter, update) => {
      const target = store.get(String(filter._id));
      if (!target) return null;
      const inDeleted = target.deletedBy.some((d) => String(d) === String(filter.deletedBy));
      const notPerm = !target.permanentlyDeletedBy.some((d) => String(d) === String(filter.permanentlyDeletedBy.$ne));
      if (!inDeleted || !notPerm) return null;
      if (update?.$pull?.deletedBy) {
        target.deletedBy = target.deletedBy.filter((d) => String(d) !== String(update.$pull.deletedBy));
      }
      return target;
    };

    Message.findByIdAndUpdate = async (id, update) => {
      const target = store.get(String(id));
      if (!target) return null;
      if (update?.$addToSet?.permanentlyDeletedBy) {
        const val = update.$addToSet.permanentlyDeletedBy;
        if (!target.permanentlyDeletedBy.some((d) => String(d) === String(val))) {
          target.permanentlyDeletedBy.push(val);
        }
      }
      return target;
    };

    // 1. Sender restores message from Trash
    const restoreRes = makeRes();
    const restoreErr = await runController(
      restoreItem,
      { user: { _id: SENDER_ID, role: 'User' }, params: { type: 'message', id: String(msgId) } },
      restoreRes
    );
    assert.equal(restoreErr, null);
    assert.equal(restoreRes.statusCode, 200);
    assert.equal(doc.deletedBy.some((d) => String(d) === String(SENDER_ID)), false);
    assert.equal(doc.deletedBy.some((d) => String(d) === String(RECIPIENT_ID)), true);

    // 2. Recipient permanently deletes from Trash while sender has NOT purged -> returns 200 OK, keeps doc & file
    const permRes1 = makeRes();
    const permErr1 = await runController(
      permanentDelete,
      { user: { _id: RECIPIENT_ID, username: 'recipient', role: 'User' }, params: { type: 'message', id: String(msgId) }, ip: '127.0.0.1' },
      permRes1
    );
    assert.equal(permErr1, null);
    assert.equal(permRes1.statusCode, 200);
    assert.equal(permRes1.body.data.hardDeleted, false);
    assert.equal(store.has(String(msgId)), true);
    assert.equal(fs.existsSync(attachmentPath), true);

    // 3. Duplicate permanentDelete by same recipient is idempotent (200 OK)
    const permResDup = makeRes();
    assert.equal(
      await runController(
        permanentDelete,
        { user: { _id: RECIPIENT_ID, username: 'recipient', role: 'User' }, params: { type: 'message', id: String(msgId) }, ip: '127.0.0.1' },
        permResDup
      ),
      null
    );
    assert.equal(permResDup.statusCode, 200);
    assert.equal(permResDup.body.data.hardDeleted, false);

    // 4. Sender soft-deletes again, then permanently deletes -> ALL active parties purged => hard-deletes doc + unlinks attachment
    doc.deletedBy.push(SENDER_ID);
    const permRes2 = makeRes();
    const permErr2 = await runController(
      permanentDelete,
      { user: { _id: SENDER_ID, username: 'sender', role: 'User' }, params: { type: 'message', id: String(msgId) }, ip: '127.0.0.1' },
      permRes2
    );
    assert.equal(permErr2, null);
    assert.equal(permRes2.statusCode, 200);
    assert.equal(permRes2.body.data.hardDeleted, true);
    assert.equal(permRes2.body.data.deletedFilesCount, 1);
    assert.equal(store.has(String(msgId)), false);
    assert.equal(fs.existsSync(attachmentPath), false);
  });
});
