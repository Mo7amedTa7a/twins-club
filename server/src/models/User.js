import crypto from 'node:crypto';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { config } from '../config/env.js';
import { STAFF_PERMISSIONS } from '../constants/permissions.js';

const MEMBER_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateMemberCode() {
  const bytes = crypto.randomBytes(6);
  let suffix = '';
  for (let i = 0; i < 6; i += 1) {
    suffix += MEMBER_ALPHABET[bytes[i] % MEMBER_ALPHABET.length];
  }
  return `TCU-${suffix}`;
}

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Name is required'],
      trim: true,
      minlength: [2, 'Name must be at least 2 characters'],
      maxlength: [60, 'Name must be at most 60 characters'],
    },
    phone: {
      type: String,
      required: [true, 'Phone number is required'],
      trim: true,
      unique: true,
      index: true,
    },
    email: {
      type: String,
      trim: true,
      lowercase: true,
      unique: true,
      sparse: true,
    },
    passwordHash: {
      type: String,
      required: [true, 'Password is required'],
      select: false,
    },
    role: {
      type: String,
      enum: ['customer', 'staff', 'admin', 'super_admin'],
      default: 'customer',
    },
    staffPermissions: {
      type: [String],
      enum: STAFF_PERMISSIONS,
      default: [],
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
    },
    isVerified: {
      type: Boolean,
      default: false,
    },
    pointsBalance: {
      type: Number,
      default: 0,
      min: 0,
    },
    lifetimePointsEarned: {
      type: Number,
      default: 0,
      min: 0,
    },
    freeBookingsEarned: {
      type: Number,
      default: 0,
      min: 0,
    },
    memberCode: {
      type: String,
      trim: true,
      uppercase: true,
      unique: true,
      sparse: true,
      index: true,
    },
    // Stores the SHA-256 hash of the active refresh token (never the raw JWT).
    // Single-field design enforces one active session per user (new login replaces prior session).
    refreshToken: {
      type: String,
      select: false,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        ret.id = ret._id.toString();
        delete ret._id;
        delete ret.__v;
        delete ret.passwordHash;
        delete ret.refreshToken;
        return ret;
      },
    },
  }
);

userSchema.pre('save', function ensureMemberCode() {
  if (this.isNew && !this.memberCode) {
    this.memberCode = generateMemberCode();
  }
});

userSchema.methods.comparePassword = function comparePassword(plainPassword) {
  return bcrypt.compare(plainPassword, this.passwordHash);
};

userSchema.statics.hashPassword = function hashPassword(plainPassword) {
  return bcrypt.hash(plainPassword, config.bcryptRounds);
};

export const User = mongoose.model('User', userSchema);
