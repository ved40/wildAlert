import mongoose from 'mongoose';

const { Schema } = mongoose;

const entrySchema = new Schema(
  {
    region: { type: String, required: true, trim: true, maxlength: 80 },
    name: { type: String, required: true, trim: true, maxlength: 140 },
    number: { type: String, required: true, trim: true, maxlength: 30 },
    note: { type: String, trim: true, maxlength: 240, default: '' },
    verifiedSource: { type: String, trim: true, maxlength: 160, default: '' },
    verified: { type: Boolean, default: false },
    bounds: {
      type: {
        minLat: Number,
        maxLat: Number,
        minLng: Number,
        maxLng: Number,
      },
      default: null,
      _id: false,
    },
  },
  { _id: false }
);

const helplineConfigSchema = new Schema(
  {
    key: { type: String, unique: true, default: 'default' },
    entries: { type: [entrySchema], default: [] },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true }
);

export const HelplineConfig = mongoose.model('HelplineConfig', helplineConfigSchema);
