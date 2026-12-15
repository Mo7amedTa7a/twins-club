import { User } from '../models/User.js';
import { AppError } from '../utils/AppError.js';
import { catchAsync } from '../utils/catchAsync.js';
import { verifyAccessToken } from '../utils/tokens.js';

async function resolveAuthenticatedUser(req) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    throw new AppError('Not authenticated', 401);
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    throw new AppError('Not authenticated', 401);
  }

  let payload;
  try {
    payload = verifyAccessToken(token);
  } catch {
    throw new AppError('Not authenticated', 401);
  }

  // Always resolve user & role from DB rather than trusting token claims
  const user = await User.findById(payload.sub);
  if (!user || user.isActive === false) {
    throw new AppError('Not authenticated', 401);
  }

  return {
    id: user.id,
    role: user.role,
    name: user.name,
    phone: user.phone,
    staffPermissions: Array.isArray(user.staffPermissions) ? user.staffPermissions : [],
    isActive: user.isActive !== false,
  };
}

export const authenticate = catchAsync(async (req, _res, next) => {
  req.user = await resolveAuthenticatedUser(req);
  next();
});

export const optionalAuthenticate = catchAsync(async (req, _res, next) => {
  if (!req.headers.authorization) {
    return next();
  }
  req.user = await resolveAuthenticatedUser(req);
  next();
});
