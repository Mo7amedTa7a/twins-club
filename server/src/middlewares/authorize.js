import { AppError } from '../utils/AppError.js';

export function authorize(...roles) {
  return (req, _res, next) => {
    if (!req.user) {
      return next(new AppError('Not authenticated', 401));
    }
    if (req.user.isActive === false) {
      return next(new AppError('Account is disabled', 403));
    }
    if (!roles.includes(req.user.role)) {
      return next(new AppError('Forbidden', 403));
    }
    next();
  };
}

/**
 * Allows full admins/super_admins unconditionally, and grants access to active 'staff'
 * users ONLY if they possess ALL specified granular permissions.
 */
export function authorizePermission(...requiredPermissions) {
  return (req, _res, next) => {
    if (!req.user) {
      return next(new AppError('Not authenticated', 401));
    }
    if (req.user.isActive === false) {
      return next(new AppError('Account is disabled', 403));
    }
    if (req.user.role === 'admin' || req.user.role === 'super_admin') {
      return next();
    }
    if (req.user.role === 'staff') {
      const perms = Array.isArray(req.user.staffPermissions) ? req.user.staffPermissions : [];
      const hasAll = requiredPermissions.every((p) => perms.includes(p));
      if (hasAll) return next();
    }
    return next(new AppError('Forbidden: insufficient permissions', 403));
  };
}

/**
 * Allows full admins/super_admins unconditionally, and grants access to active 'staff'
 * users if they hold AT LEAST ONE of the specified granular permissions.
 */
export function authorizeAnyPermission(...allowedPermissions) {
  return (req, _res, next) => {
    if (!req.user) {
      return next(new AppError('Not authenticated', 401));
    }
    if (req.user.isActive === false) {
      return next(new AppError('Account is disabled', 403));
    }
    if (req.user.role === 'admin' || req.user.role === 'super_admin') {
      return next();
    }
    if (req.user.role === 'staff') {
      const perms = Array.isArray(req.user.staffPermissions) ? req.user.staffPermissions : [];
      const hasAny = allowedPermissions.some((p) => perms.includes(p));
      if (hasAny) return next();
    }
    return next(new AppError('Forbidden: insufficient permissions', 403));
  };
}
