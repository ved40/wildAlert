import mongoose from 'mongoose';
import { ROLES, SPECIES } from './constants.js';

const { Schema } = mongoose;

const pointSchema = new Schema(
  {
    type: { type: String, enum: ['Point'], required: true },
    coordinates: { type: [Number], required: true },
  },
  { _id: false }
);

const fcmTokenSchema = new Schema(
  {
    token: { type: String, required: true, maxlength: 500 },
    deviceLabel: { type: String, trim: true, maxlength: 80 },
    updatedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const userSchema = new Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: ROLES, required: true },
    phone: { type: String, trim: true, maxlength: 30 },
    organization: { type: String, trim: true, maxlength: 160 },
    licenseNumber: { type: String, trim: true, maxlength: 80 },

    // Admin must verify a responder's license before they receive dispatches.
    verified: { type: Boolean, default: false },
    available: { type: Boolean, default: true },
    species: { type: [{ type: String, enum: SPECIES }], default: [] },
    serviceRadiusKm: { type: Number, default: 25, min: 1, max: 500 },

    // GeoJSON Point [lng, lat]. Must stay undefined until set, otherwise the
    // 2dsphere index rejects the document.
    location: { type: pointSchema, default: undefined },
    locationUpdatedAt: Date,

    // Registered Firebase Cloud Messaging tokens for push notifications (phone + laptop).
    fcmTokens: { type: [fcmTokenSchema], default: [] },

    // Optional active hours in IST (UTC+05:30). Supports midnight-crossing windows (e.g. 22:00-06:00).
    schedule: {
      enabled: { type: Boolean, default: false },
      startHour: { type: Number, default: 7, min: 0, max: 23 },
      endHour: { type: Number, default: 21, min: 0, max: 23 },
      allowCriticalOverride: { type: Boolean, default: true },
    },
    lastActiveAt: Date,

    stats: {
      attended: { type: Number, default: 0 },
      rescued: { type: Number, default: 0 },
      treated: { type: Number, default: 0 },
      declined: { type: Number, default: 0 },
    },
  },
  { timestamps: true }
);

userSchema.index({ location: '2dsphere' });
userSchema.index({ role: 1, verified: 1, available: 1 });

userSchema.methods.toSafeJSON = function toSafeJSON() {
  const o = this.toObject();
  delete o.passwordHash;
  delete o.__v;
  o.pushDeviceCount = Array.isArray(o.fcmTokens) ? o.fcmTokens.length : 0;
  delete o.fcmTokens;
  return o;
};

export const User = mongoose.model('User', userSchema);
