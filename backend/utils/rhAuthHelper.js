const mongoose = require('mongoose');
const Department = require('../models/Department');
const OrganizationSettings = require('../models/OrganizationSettings');

function extractId(value) {
  if (!value) return null;
  if (typeof value === 'string') return value.trim() || null;
  if (typeof value === 'object') {
    if (value._id) return value._id.toString();
    if (value.id) return String(value.id);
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

function isRHDeptMeta(dept) {
  if (!dept || typeof dept !== 'object') return false;
  const name = normalizeText(dept.name);
  const desc = normalizeText(dept.description);
  const code = normalizeText(dept.code);
  return (
    code === 'rh' ||
    code === 'hr' ||
    name === 'rh' ||
    name === 'hr' ||
    name === 'ressources humaines' ||
    name === 'human resources' ||
    name === 'الموارد البشرية' ||
    name.includes('ressources humaines') ||
    name.includes('human resources') ||
    name.includes('الموارد البشرية') ||
    desc.includes('(rh)') ||
    desc.includes('(hr)')
  );
}

function isDirectorRole(role) {
  const normalized = String(role || '').trim().toLowerCase();
  return normalized === 'director' || normalized === 'directeur';
}

async function isRHAdminDepartment(user) {
  if (!user || user.role !== 'AdminDepartment') return false;
  const userDeptId = extractId(user.activeDepartment);

  let rhDeptId = null;
  try {
    const settings = await OrganizationSettings.findOne();
    rhDeptId = extractId(settings?.rhDepartmentId);
  } catch (_err) {
    rhDeptId = null;
  }

  if (rhDeptId && userDeptId && rhDeptId === userDeptId) {
    return true;
  }

  if (typeof user.activeDepartment === 'object' && user.activeDepartment !== null) {
    if (isRHDeptMeta(user.activeDepartment)) {
      return true;
    }
  }

  // Fallback safe query only when DB is connected or Department.findById is explicitly stubbed in tests
  const canQueryDepartment =
    mongoose.connection.readyState === 1 || Department.findById !== mongoose.Model.findById;
  if (!rhDeptId && userDeptId && canQueryDepartment) {
    try {
      const dept = await Department.findById(userDeptId);
      if (dept && isRHDeptMeta(dept)) {
        return true;
      }
    } catch (_err) {
      // Ignore query failures in isolated unit tests
    }
  }

  return false;
}

async function hasFullHRVisibility(user) {
  if (!user) return false;
  if (user.role === 'Admin' || isDirectorRole(user.role)) return true;
  return isRHAdminDepartment(user);
}

module.exports = {
  extractId,
  normalizeText,
  isRHDeptMeta,
  isDirectorRole,
  isRHAdminDepartment,
  hasFullHRVisibility,
};

