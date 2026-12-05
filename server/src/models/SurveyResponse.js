import mongoose from 'mongoose';
import { MODES } from '../survey/questions.js';

const { Schema } = mongoose;

// Deliberately holds no name / phone / exact location: responses are anonymous.
const surveyResponseSchema = new Schema(
  {
    group: { type: String, enum: ['public', 'vet', 'rescuer'], required: true },
    consent: { type: Boolean, required: true, validate: (v) => v === true },
    area: { type: String, trim: true, maxlength: 120 }, // village / ward / locality
    mode: { type: String, enum: MODES, default: 'in_person' },
    collectedBy: { type: String, trim: true, maxlength: 80 }, // team member who ran the interview
    surveyDate: { type: Date, default: Date.now },
    answers: { type: Schema.Types.Mixed, default: {} },
  },
  { timestamps: true, minimize: false }
);

surveyResponseSchema.index({ group: 1, createdAt: -1 });

export const SurveyResponse = mongoose.model('SurveyResponse', surveyResponseSchema);
