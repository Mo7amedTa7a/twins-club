import { matchedData } from 'express-validator';
import { STAFF_PERMISSIONS } from '../constants/permissions.js';
import { Booking } from '../models/Booking.js';
import { User } from '../models/User.js';
import { AppError } from '../utils/AppError.js';
import { catchAsync } from '../utils/catchAsync.js';

export const listStaff = catchAsync(async (_req, res) => {
  const staff = await User.find({ role: 'staff' })
    .populate('createdBy', 'name phone')
    .sort({ createdAt: -1 });

  res.status(200).json({
    status: 'success',
    results: staff.length,
    data: {
      staff,
      availablePermissions: STAFF_PERMISSIONS,
    },
  });
});

export const createStaff = catchAsync(async (req, res, next) => {
  const data = matchedData(req, { locations: ['body'], includeOptionals: false });

  const existingPhone = await User.findOne({ phone: data.phone });
  if (existingPhone) {
    return next(new AppError('Phone number is already registered', 409));
  }

  if (data.email) {
    const existingEmail = await User.findOne({ email: data.email });
    if (existingEmail) {
      return next(new AppError('Email is already registered', 409));
    }
  }

  const uniquePermissions = [...new Set(data.staffPermissions)];
  const passwordHash = await User.hashPassword(data.password);

  const created = await User.create({
    name: data.name,
    phone: data.phone,
    ...(data.email ? { email: data.email } : {}),
    passwordHash,
    role: 'staff',
    staffPermissions: uniquePermissions,
    isVerified: true,
    isActive: true,
    createdBy: req.user.id,
  });

  res.status(201).json({
    status: 'success',
    data: {
      staff: created,
    },
  });
});

export const updateStaff = catchAsync(async (req, res, next) => {
  const { id } = matchedData(req, { locations: ['params'] });
  const updates = matchedData(req, { locations: ['body'], includeOptionals: false });

  if (Object.keys(updates).length === 0) {
    return next(new AppError('At least one field must be provided to update', 400));
  }

  const target = await User.findById(id).select('+refreshToken');
  if (!target) {
    return next(new AppError('Staff account not found', 404));
  }

  // Strictly prevent Admins from modifying admin, super_admin, or customer accounts via /api/staff
  if (target.role !== 'staff') {
    return next(new AppError('Only staff accounts can be updated through this endpoint', 403));
  }

  if (updates.name !== undefined) {
    target.name = updates.name;
  }
  if (updates.email !== undefined) {
    if (updates.email && updates.email !== target.email) {
      const existingEmail = await User.findOne({ email: updates.email, _id: { $ne: target._id } });
      if (existingEmail) {
        return next(new AppError('Email is already registered', 409));
      }
    }
    target.email = updates.email || undefined;
  }
  if (updates.staffPermissions !== undefined) {
    target.staffPermissions = [...new Set(updates.staffPermissions)];
  }
  if (updates.isActive !== undefined) {
    target.isActive = updates.isActive;
    if (updates.isActive === false) {
      target.refreshToken = undefined;
    }
  }
  if (updates.password) {
    target.passwordHash = await User.hashPassword(updates.password);
    target.refreshToken = undefined;
  }

  await target.save();

  res.status(200).json({
    status: 'success',
    data: {
      staff: target,
    },
  });
});

export const deleteStaff = catchAsync(async (req, res, next) => {
  const { id } = matchedData(req, { locations: ['params'] });
  const target = await User.findById(id);

  if (!target) {
    return next(new AppError('Staff account not found', 404));
  }
  if (target.role !== 'staff') {
    return next(new AppError('Only staff accounts can be removed through this endpoint', 403));
  }

  const linkedBookingsCount = await Booking.countDocuments({
    $or: [{ createdBy: target._id }, { user: target._id }],
  });

  if (linkedBookingsCount > 0) {
    return next(
      new AppError(
        'Cannot delete a staff account with recorded bookings; disable the account instead to preserve audit history.',
        409
      )
    );
  }

  await target.deleteOne();

  res.status(200).json({
    status: 'success',
    data: { deleted: true },
  });
});
