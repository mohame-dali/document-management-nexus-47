const mongoose = require('mongoose');
const Department = require('../models/Department');
const OrganizationSettings = require('../models/OrganizationSettings');

function extractId(value) {
  if (!value) return null;
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed || null;
  }
  if (value._bsontype === 'ObjectId' || value.constructor?.name === 'ObjectId') {
    const str = value.toString();
    return str || null;
  }
  if (typeof value === 'object') {
    if (value._id && value._id !== value) return extractId(value._id);
    if (value.id && value.id !== value) return extractId(value.id);
    if (typeof value.toString === 'function') {
      const str = value.toString();
      return str === '[object Object]' ? null : str;
    }
  }
  return String(value);
}

function normalizeText(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[’'`]/g, "'");
}

function isDirectorRole(role) {
  const normalized = normalizeText(role);
  return normalized === 'director' || normalized === 'directeur';
}

function isBureauDirecteurDept(dept, orgSettings = null) {
  if (!dept) return false;
  const deptId = extractId(dept);
  const configuredId = extractId(orgSettings?.bureauDirecteurDepartmentId);
  if (configuredId && deptId && configuredId === deptId) {
    return true;
  }
  if (typeof dept !== 'object') {
    return false;
  }

  const code = normalizeText(dept.code);
  const name = normalizeText(dept.name);
  const desc = normalizeText(dept.description);

  if (['dg', 'bd', 'dir', 'director', 'bureau_director', 'bureau-director'].includes(code)) {
    return true;
  }

  return (
    /^(dg|bd|dir)$/i.test(name) ||
    /bureau\s*(du\s*)?direct(eur|or)/i.test(name) ||
    /^direct(ion(\s+g[ée]n[ée]rale)?|or|eur)$/i.test(name) ||
    /مكتب\s*المدير/i.test(name) ||
    /المديرية/i.test(name) ||
    desc.includes('(dir)') ||
    desc.includes('(dg)') ||
    desc.includes('(bd)')
  );
}

function isBureauOrdreDept(dept, orgSettings = null) {
  if (!dept) return false;
  const deptId = extractId(dept);
  const configuredId = extractId(orgSettings?.bureauOrdreDepartmentId);
  if (configuredId && deptId && configuredId === deptId) {
    return true;
  }
  if (typeof dept !== 'object') {
    return false;
  }

  const code = normalizeText(dept.code);
  const name = normalizeText(dept.name);
  const desc = normalizeText(dept.description);

  if (['bo', 'bo1'].includes(code)) {
    return true;
  }

  return (
    /\bbo1?\b/i.test(name) ||
    /bureau\s*d['’]?\s*ordre/i.test(name) ||
    /bureau\s*ordre/i.test(name) ||
    /مكتب\s*الضبط/i.test(name) ||
    /مكتب\s*التنسيق/i.test(name) ||
    desc.includes('(bo)')
  );
}

async function resolveOrganizationDeptContext() {
  let orgSettings = null;
  const bdDeptIds = new Set();
  const boDeptIds = new Set();

  const canQueryOrgSettings =
    mongoose.connection.readyState === 1 ||
    OrganizationSettings.findOne !== mongoose.Model.findOne;

  if (canQueryOrgSettings) {
    try {
      orgSettings = await OrganizationSettings.findOne()
        .select('bureauDirecteurDepartmentId bureauOrdreDepartmentId rhDepartmentId')
        .lean();
    } catch (_err) {
      orgSettings = null;
    }
  }

  const configuredBdId = extractId(orgSettings?.bureauDirecteurDepartmentId);
  const configuredBoId = extractId(orgSettings?.bureauOrdreDepartmentId);
  if (configuredBdId) bdDeptIds.add(configuredBdId);
  if (configuredBoId) boDeptIds.add(configuredBoId);

  const canQueryDepartments =
    mongoose.connection.readyState === 1 ||
    Department.find !== mongoose.Model.find;

  if (canQueryDepartments && (!configuredBdId || !configuredBoId)) {
    try {
      const departments = await Department.find({ isActive: { $ne: false } })
        .select('_id name code description')
        .lean();
      if (Array.isArray(departments)) {
        for (const dept of departments) {
          const id = extractId(dept?._id);
          if (!id) continue;
          if (isBureauDirecteurDept(dept, orgSettings)) {
            bdDeptIds.add(id);
          }
          if (isBureauOrdreDept(dept, orgSettings)) {
            boDeptIds.add(id);
          }
        }
      }
    } catch (_err) {
      // Ignore query errors in isolated unit tests
    }
  }

  return { orgSettings, bdDeptIds, boDeptIds };
}

function getUserDepartmentIds(user) {
  const ids = new Set();
  const activeId = extractId(user?.activeDepartment);
  if (activeId) ids.add(activeId);
  if (Array.isArray(user?.departments)) {
    for (const dept of user.departments) {
      const id = extractId(dept);
      if (id) ids.add(id);
    }
  }
  return Array.from(ids);
}

async function resolveIncomingAccessContext(user) {
  if (!user) {
    return {
      isAdmin: false,
      isDirectorRole: false,
      isDirectorDeptUser: false,
      isAdminTuningDesk: false,
      isBureauOrdreDeptUser: false,
      hasPrivilegedIncomingAccess: false,
      activeDeptId: null,
      userDeptIds: [],
      orgSettings: null,
      bdDeptIds: new Set(),
      boDeptIds: new Set(),
    };
  }

  const isAdmin = user.role === 'Admin';
  const dirRole = isDirectorRole(user.role);
  const isAdminTuningDesk = user.role === 'AdminTuningDesk';
  const activeDeptId = extractId(user.activeDepartment);
  const userDeptIds = getUserDepartmentIds(user);

  // Fast path: role already grants full incoming document visibility
  if (isAdmin || dirRole || isAdminTuningDesk) {
    return {
      isAdmin,
      isDirectorRole: dirRole,
      isDirectorDeptUser: false,
      isAdminTuningDesk,
      isBureauOrdreDeptUser: false,
      hasPrivilegedIncomingAccess: true,
      activeDeptId,
      userDeptIds,
      orgSettings: null,
      bdDeptIds: new Set(),
      boDeptIds: new Set(),
    };
  }

  const { orgSettings, bdDeptIds, boDeptIds } = await resolveOrganizationDeptContext();

  const deptCandidates = [];
  if (user.activeDepartment) deptCandidates.push(user.activeDepartment);
  if (Array.isArray(user.departments)) {
    deptCandidates.push(...user.departments);
  }

  let isDirectorDeptUser = false;
  let isBureauOrdreDeptUser = false;

  for (const candidate of deptCandidates) {
    const id = extractId(candidate);
    if ((id && bdDeptIds.has(id)) || isBureauDirecteurDept(candidate, orgSettings)) {
      isDirectorDeptUser = true;
    }
    if ((id && boDeptIds.has(id)) || isBureauOrdreDept(candidate, orgSettings)) {
      isBureauOrdreDeptUser = true;
    }
  }

  return {
    isAdmin: false,
    isDirectorRole: false,
    isDirectorDeptUser,
    isAdminTuningDesk: false,
    isBureauOrdreDeptUser,
    hasPrivilegedIncomingAccess: isDirectorDeptUser || isBureauOrdreDeptUser,
    activeDeptId,
    userDeptIds,
    orgSettings,
    bdDeptIds,
    boDeptIds,
  };
}

function getIncomingAssignedDeptIds(doc) {
  const ids = new Set();
  if (!doc) return [];
  if (Array.isArray(doc.assignedTo)) {
    for (const entry of doc.assignedTo) {
      const id = extractId(entry?.departmentId || entry?.id || entry);
      if (id) ids.add(id);
    }
  }
  const singleDept = extractId(doc.departmentId);
  if (singleDept) ids.add(singleDept);
  return Array.from(ids);
}

function isIncomingDocAssignedToDirector(doc, orgContext = null) {
  if (!doc) return false;
  const bdDeptIds = orgContext?.bdDeptIds || new Set();
  const orgSettings = orgContext?.orgSettings || null;

  if (Array.isArray(doc.assignedTo)) {
    for (const entry of doc.assignedTo) {
      const deptObj = entry?.id && typeof entry.id === 'object' ? entry.id : entry;
      const id = extractId(entry?.departmentId || entry?.id || entry);
      if ((id && bdDeptIds.has(id)) || isBureauDirecteurDept(deptObj, orgSettings)) {
        return true;
      }
      if (entry?.name && isBureauDirecteurDept({ name: entry.name }, orgSettings)) {
        return true;
      }
    }
  }
  return false;
}

async function canUserAccessIncomingDocument(user, doc, options = {}) {
  const actor = await resolveIncomingAccessContext(user);
  if (!user || !doc) {
    return { allowed: false, reason: 'invalid', actor };
  }

  if (actor.hasPrivilegedIncomingAccess) {
    return { allowed: true, actor };
  }

  if (!['AdminDepartment', 'User'].includes(user.role)) {
    return { allowed: false, reason: 'role', actor };
  }

  const candidateDeptIds = options.useAllUserDepts
    ? actor.userDeptIds
    : actor.activeDeptId
      ? [actor.activeDeptId]
      : [];

  if (candidateDeptIds.length === 0) {
    return { allowed: false, reason: 'no_active_department', actor };
  }

  const assignedDeptIds = getIncomingAssignedDeptIds(doc);
  if (assignedDeptIds.length === 0) {
    return { allowed: false, reason: 'unassigned', actor };
  }

  const allowed = candidateDeptIds.some((deptId) => assignedDeptIds.includes(deptId));
  return {
    allowed,
    reason: allowed ? undefined : 'not_assigned',
    actor,
  };
}

module.exports = {
  extractId,
  normalizeText,
  isDirectorRole,
  isBureauDirecteurDept,
  isBureauOrdreDept,
  resolveOrganizationDeptContext,
  getUserDepartmentIds,
  resolveIncomingAccessContext,
  getIncomingAssignedDeptIds,
  isIncomingDocAssignedToDirector,
  canUserAccessIncomingDocument,
};
