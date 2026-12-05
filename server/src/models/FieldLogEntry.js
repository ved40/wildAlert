import mongoose from 'mongoose';

const { Schema } = mongoose;

export const LOG_TYPES = ['visit', 'survey', 'interview', 'meeting', 'pilot', 'permission', 'other'];

// A dated record of field work: supports the "dated evidence" and "project diary" requirements.
const fieldLogSchema = new Schema(
  {
    date: { type: Date, required: true },
    type: { type: String, enum: LOG_TYPES, required: true },
    place: { type: String, trim: true, maxlength: 120 },
    summary: { type: String, required: true, trim: true, minlength: 5, maxlength: 1000 },
    members: { type: [{ type: String, trim: true, maxlength: 80 }], default: [] },
    peopleReached: { type: Number, min: 0, max: 100000 },
    photoUrl: String,
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

fieldLogSchema.index({ date: -1 });
fieldLogSchema.index({ type: 1, date: -1 });

export const FieldLogEntry = mongoose.model('FieldLogEntry', fieldLogSchema);
