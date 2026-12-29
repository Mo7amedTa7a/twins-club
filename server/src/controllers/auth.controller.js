import bcrypt from 'bcryptjs';
import { matchedData } from 'express-validator';
import { User, generateMemberCode } from '../models/User.js';
import { AppError } from '../utils/AppError.js';
import { catchAsync } from '../utils/catchAsync.js';
import {
  clearRefreshCookie,
  extractRefreshTokenCandidates,
  hashToken,
  setRefreshCookie,
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken,
} from '../utils/tokens.js';

// Precomputed dummy bcrypt hash (cost 12) to equalize login timing when phone does not exist
const DUMMY_PASSWORD_HASH = bcrypt.hashSync('TwinsClubTimingGuard!2026', 12);

export const register = catchAsync(async (req, res) => {
  const { name, phone, email, password } = matchedData(req, {
    locations: ['body'],
    includeOptionals: false,
  });

  const passwordHash = await User.hashPassword(password);

  const createPayload = {
    name,
    phone,
    passwordHash,
  };
  if (email) {
    createPayload.email = email;
  }

  const user = await User.create(createPayload);

  const accessToken = signAccessToken(user);
  const refreshToken = signRefreshToken(user);
  user.refreshToken = hashToken(refreshToken);
  await user.save();

  setRefreshCookie(res, refreshToken);

  res.status(201).json({
    status: 'success',
    data: {
      user,
      accessToken,
    },
  });
});

export const login = catchAsync(async (req, res, next) => {
  const { phone, password } = matchedData(req, { locations: ['body'] });

  const user = await User.findOne({ phone }).select('+passwordHash');
  const candidateHash = user ? user.passwordHash : DUMMY_PASSWORD_HASH;
  const isMatch = await bcrypt.compare(password, candidateHash);

  if (!user || !isMatch) {
    return next(new AppError('Invalid phone or password', 401));
  }

  if (user.isActive === false) {
    return next(
      new AppError('This staff account is disabled. Please contact the club admin.', 403)
    );
  }

  const accessToken = signAccessToken(user);
  const refreshToken = signRefreshToken(user);
  user.refreshToken = hashToken(refreshToken);
  if (!user.memberCode) {
    user.memberCode = generateMemberCode();
  }
  await user.save();

  setRefreshCookie(res, refreshToken);

  res.status(200).json({
    status: 'success',
    data: {
      user,
      accessToken,
    },
  });
});

export const refresh = catchAsync(async (req, res, next) => {
  const isOptionalBootstrap = req.query?.optional === '1';
  const sendUnauthenticated = (message = 'Not authenticated') => {
    if (isOptionalBootstrap) {
      return res.status(200).json({
        status: 'success',
        data: {
          user: null,
          accessToken: null,
          authenticated: false,
        },
      });
    }
    return next(new AppError(message, 401));
  };

  const candidates = extractRefreshTokenCandidates(req);
  if (candidates.length === 0) {
    return sendUnauthenticated('Not authenticated');
  }

  let incomingToken = null;
  let payload = null;
  for (const candidate of candidates) {
    try {
      payload = verifyRefreshToken(candidate);
      incomingToken = candidate;
      break;
    } catch {
      // Ignore stale/foreign shadow cookies on other paths if a valid refreshToken also exists
    }
  }

  if (!payload || !incomingToken) {
    clearRefreshCookie(res);
    return sendUnauthenticated('Not authenticated');
  }

  const incomingHash = hashToken(incomingToken);
  const newRefreshToken = signRefreshToken({ id: payload.sub });
  const newRefreshHash = hashToken(newRefreshToken);

  // Atomic rotation: only succeeds if the presented token hash matches the stored active hash
  const user = await User.findOneAndUpdate(
    { _id: payload.sub, refreshToken: incomingHash },
    { refreshToken: newRefreshHash },
    { returnDocument: 'after' }
  );

  if (!user) {
    // Reuse detection or invalidated session: revoke any active refresh token for this user
    await User.updateOne({ _id: payload.sub }, { $unset: { refreshToken: 1 } });
    clearRefreshCookie(res);
    return sendUnauthenticated('Session expired, please log in again');
  }

  if (user.isActive === false) {
    await User.updateOne({ _id: user._id }, { $unset: { refreshToken: 1 } });
    clearRefreshCookie(res);
    return next(new AppError('Account is disabled', 403));
  }

  if (!user.memberCode) {
    user.memberCode = generateMemberCode();
    await user.save();
  }

  const accessToken = signAccessToken(user);
  setRefreshCookie(res, newRefreshToken);

  res.status(200).json({
    status: 'success',
    data: {
      user,
      accessToken,
    },
  });
});

export const logout = catchAsync(async (req, res) => {
  const candidates = extractRefreshTokenCandidates(req);
  for (const candidate of candidates) {
    try {
      const payload = verifyRefreshToken(candidate);
      await User.updateOne(
        { _id: payload.sub, refreshToken: hashToken(candidate) },
        { $unset: { refreshToken: 1 } }
      );
    } catch {
      // Ignore invalid/expired token on logout; always clear cookies
    }
  }

  clearRefreshCookie(res);
  res.status(204).send();
});

export const me = catchAsync(async (req, res, next) => {
  const user = await User.findById(req.user.id);
  if (!user) {
    return next(new AppError('Not authenticated', 401));
  }

  if (!user.memberCode) {
    user.memberCode = generateMemberCode();
    await user.save();
  }

  res.status(200).json({
    status: 'success',
    data: { user },
  });
});

export const updateMe = catchAsync(async (req, res, next) => {
  const updates = matchedData(req, { locations: ['body'], includeOptionals: false });
  if (Object.keys(updates).length === 0) {
    return next(new AppError('At least one profile field must be provided', 400));
  }

  const user = await User.findById(req.user.id);
  if (!user) {
    return next(new AppError('Not authenticated', 401));
  }

  if (updates.name !== undefined) user.name = updates.name;
  if (updates.email !== undefined) user.email = updates.email;
  if (!user.memberCode) user.memberCode = generateMemberCode();

  await user.save();

  res.status(200).json({
    status: 'success',
    data: { user },
  });
});
