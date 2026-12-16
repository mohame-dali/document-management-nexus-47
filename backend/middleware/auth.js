
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const ErrorResponse = require('../utils/errorResponse');
const OrganizationSettings = require('../models/OrganizationSettings');
const { isRHAdminDepartment, isDirectorRole } = require('../utils/rhAuthHelper');

// Protect routes
exports.protect = async (req, res, next) => {
  let token;

  if (
    req.headers.authorization &&
    req.headers.authorization.startsWith('Bearer')
  ) {
    // Set token from Bearer token in header
    token = req.headers.authorization.split(' ')[1];
  } 
  // Check for token in cookies as fallback
  else if (req.cookies && req.cookies.token) {
    token = req.cookies.token;
  }
  // Check for token in query parameter for iframe previews and file downloads
  else if (req.query && req.query.token) {
    token = req.query.token;
  }

  // Make sure token exists
  if (!token) {
    return next(new ErrorResponse('Not authorized to access this route', 401));
  }

  try {
    // Check if JWT_SECRET is available
    if (!process.env.JWT_SECRET) {
      console.error('JWT_SECRET environment variable is not set');
      return next(new ErrorResponse('Server configuration error', 500));
    }

    // Verify token
    const decoded = jwt.verify(token, process.env.JWT_SECRET);

    // Refuse access with 503 if MongoDB is unavailable
    const mongoose = require('mongoose');
    if (mongoose.connection.readyState !== 1) {
      return res.status(503).json({
        success: false,
        message: 'Service temporairement indisponible (base de données hors ligne)'
      });
    }

    // Find the user and populate departments
    let user = null;
    try {
      user = await User.findById(decoded.id).populate('departments activeDepartment');
    } catch (_dbErr) {
      return res.status(503).json({
        success: false,
        message: 'Service temporairement indisponible (base de données hors ligne)'
      });
    }

    if (!user) {
      return next(new ErrorResponse('Not authorized - user not found', 401));
    }

    if (!user.isActive || user.isDeleted) {
      return next(new ErrorResponse('Your account has been deactivated', 401));
    }

    const passwordInvalidated =
      typeof user.changedPasswordAfter === 'function'
        ? user.changedPasswordAfter(decoded)
        : Boolean(
            user.passwordChangedAt &&
              (typeof decoded.iatMs === 'number'
                ? decoded.iatMs < new Date(user.passwordChangedAt).getTime()
                : typeof decoded.iat === 'number' &&
                  decoded.iat < Math.floor(new Date(user.passwordChangedAt).getTime() / 1000))
          );

    if (passwordInvalidated) {
      return next(new ErrorResponse('User recently changed password! Please log in again.', 401));
    }

    // Set the user on the request object
    req.user = user;
    
    next();
  } catch (err) {
    // Clear any invalid tokens to force re-login
    if (err.name === 'JsonWebTokenError') {
      return next(new ErrorResponse('Invalid token - please login again', 401));
    } else if (err.name === 'TokenExpiredError') {
      return next(new ErrorResponse('Token expired - please login again', 401));
    }
    
    return next(new ErrorResponse('Authentication failed - please login again', 401));
  }
};

// Grant access to specific roles
exports.authorize = (...roles) => {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      console.log(`Access denied for ${req.user ? req.user.role : 'unauthenticated'} to route: ${req.originalUrl}`);
      return next(
        new ErrorResponse(
          `User role ${req.user ? req.user.role : 'unauthenticated'} is not authorized to access this route`,
          403
        )
      );
    }
    
    console.log(`Role-based access granted for ${req.user.role} to: ${req.originalUrl}`);
    next();
  };
};

// Check if user has access to the department
exports.checkDepartmentAccess = (checkActiveDepartment = true) => {
  return async (req, res, next) => {
    // Director, Admin and AdminTuningDesk have access to all departments
    if (['Director', 'Admin', 'AdminTuningDesk'].includes(req.user.role)) {
      console.log(`${req.user.role} has full access to all departments`);
      return next();
    }

    // For AdminDepartment and User roles, check department access
    const departmentId = req.params.departmentId || req.body.departmentId;
    
    if (!departmentId && checkActiveDepartment) {
      // Check if user has an active department
      if (!req.user.activeDepartment) {
        console.log(`User ${req.user.username} has no active department`);
        return next(
          new ErrorResponse('No active department selected. Please contact your administrator to assign you to a department.', 403)
        );
      }
      console.log(`User ${req.user.username} is using active department: ${req.user.activeDepartment._id}`);
      return next();
    }

    // Enhanced skip logic for messaging routes - allow cross-role messaging for ALL users
    const skipDepartmentCheck = [
      '/api/incoming-documents',
      '/api/outgoing-documents',
      '/api/folders',
      '/api/messages',
      '/api/users/messaging'
    ];
    
    // Check if the current route should skip department validation
    if (skipDepartmentCheck.some(route => req.originalUrl.startsWith(route))) {
      console.log(`Skipping department check for cross-role messaging route: ${req.originalUrl} (User: ${req.user.role})`);
      return next();
    }

    // If we have a departmentId to check, verify user has access to it
    if (departmentId) {
      // Check if user has access to the department
      const hasDepartmentAccess = req.user.departments.some(
        (dept) => dept._id.toString() === departmentId
      );

      if (!hasDepartmentAccess) {
        console.log(`User ${req.user.username} does not have access to department: ${departmentId}`);
        return next(
          new ErrorResponse('Not authorized to access this department', 403)
        );
      }
      
      console.log(`User ${req.user.username} has access to department: ${departmentId}`);
    }

    next();
  };
};

// Check if user has access to HR module
exports.checkRHAccess = async (req, res, next) => {
  try {
    // a. Vérifier que req.user existe (sinon 401)
    if (!req.user) {
      return res.status(401).json({
        success: false,
        message: 'Non autorisé à accéder à cette ressource'
      });
    }

    const { role } = req.user;

    // b. Si role === 'Admin', 'Director' ou 'Directeur' → next() (accès autorisé en lecture ; écriture protégée par authorize() sur les routes)
    if (role === 'Admin' || isDirectorRole(role)) {
      return next();
    }

    // d. Si role === 'AdminDepartment' : vérifier appartenance RH via settings.rhDepartmentId ou métadonnées RH/HR
    if (role === 'AdminDepartment') {
      const isRH = await isRHAdminDepartment(req.user);
      if (isRH) {
        return next();
      }

      return res.status(403).json({
        success: false,
        message: 'Accès réservé au département RH'
      });
    }

    // e. Sinon → 403 "Accès refusé"
    return res.status(403).json({
      success: false,
      message: 'Accès refusé'
    });
  } catch (error) {
    next(error);
  }
};

const EXECUTIVE_DASHBOARD_ROLES = new Set(['admin', 'director', 'directeur']);

exports.isExecutiveDashboardUser = (user) => {
  if (!user) return false;
  const role = String(user.role || '').trim().toLowerCase();
  const position = String(user.position || user.title || user.poste || '').trim().toLowerCase();
  return EXECUTIVE_DASHBOARD_ROLES.has(role) || EXECUTIVE_DASHBOARD_ROLES.has(position);
};

exports.authorizeExecutiveDashboard = (req, res, next) => {
  if (!req.user) {
    return res.status(401).json({
      success: false,
      message: 'Not authorized to access this route'
    });
  }

  if (!exports.isExecutiveDashboardUser(req.user)) {
    return res.status(403).json({
      success: false,
      message: 'Dashboard access is restricted to Admin and Director roles'
    });
  }

  next();
};

