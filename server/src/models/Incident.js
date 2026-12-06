import mongoose from 'mongoose';
import crypto from 'node:crypto';
import { OUTCOMES, SEVERITIES, SPECIES, STATUSES } from './constants.js';

const { Schema } = mongoose;

const dispatchSchema = new Schema(
  {
    responder: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    round: Number,
    distanceKm: Number,
    notifiedAt: { type: Date, default: Date.now },
    response: { type: String, enum: ['pending', 'declined'], default: 'pending' },
    respondedAt: Date,
  },
  { _id: false }
);

const timelineSchema = new Schema(
  {
    at: { type: Date, default: Date.now },
    status: String,
    note: String,
  },
  { _id: false }
);

const incidentSchema = new Schema(
  {
    // Public, unguessable-enough handle the reporter uses to follow the case.
    trackingCode: {
      type: String,
      unique: true,
      default: () => crypto.randomBytes(5).toString('hex').toUpperCase(),
    },
    // Optional client-generated UUID/token to prevent duplicate offline retries.
    clientReportId: { type: String, trim: true, maxlength: 80 },
    reporter: {
      name: { type: String, trim: true, maxlength: 120 },
      phone: { type: String, trim: true, maxlength: 30 },
      consentToShare: { type: Boolean, default: false },
    },
    reporterUser: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    species: { type: String, enum: SPECIES, required: true },
    description: { type: String, trim: true, maxlength: 2000, default: '' },
    photoUrl: String,

    location: {
      type: { type: String, enum: ['Point'], default: 'Point', required: true },
      coordinates: { type: [Number], required: true },
      _id: false,
    },
    address: { type: String, trim: true, maxlength: 300 },

    triage: {
      severity: { type: String, enum: SEVERITIES, default: 'moderate' },
      summary: String,
      suspectedSpecies: String,
      advice: [String],
      isDangerous: Boolean,
      dangerNote: String,
      responderNeeds: [String],
      confidence: Number,
      source: { type: String, enum: ['ai', 'rules', 'ai+rules', 'gemini', 'gemini+rules'], default: 'rules' },
    },

    status: { type: String, enum: STATUSES, default: 'reported' },
    assignedTo: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    dispatches: { type: [dispatchSchema], default: [] },
    dispatchRound: { type: Number, default: 0 },
    lastDispatchAt: Date,
    needsAdmin: { type: Boolean, default: false },

    // Reporter's rating once the case is closed (evidence of community response).
    feedback: {
      rating: { type: Number, min: 1, max: 5 },
      comment: { type: String, trim: true, maxlength: 500 },
      at: Date,
    },

    outcome: { type: String, enum: OUTCOMES },
    outcomeNote: { type: String, maxlength: 1000 },
    acceptedAt: Date,
    closedAt: Date,

    handover: {
      requested: { type: Boolean, default: false },
      requestedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
      requestedByName: { type: String, trim: true, maxlength: 120 },
      requestedAt: Date,
      note: { type: String, trim: true, maxlength: 500 },
    },

    timeline: { type: [timelineSchema], default: [] },
  },
  { timestamps: true }
);

incidentSchema.index({ location: '2dsphere' });
incidentSchema.index({ status: 1, lastDispatchAt: 1 });
incidentSchema.index({ 'dispatches.responder': 1 });
incidentSchema.index({ assignedTo: 1, status: 1 });
incidentSchema.index({ reporterUser: 1, createdAt: -1 });
incidentSchema.index({ clientReportId: 1 }, { unique: true, sparse: true });

export const Incident = mongoose.model('Incident', incidentSchema);
