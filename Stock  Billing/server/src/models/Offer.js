import mongoose from 'mongoose';

const userSnapshotSchema = new mongoose.Schema(
  {
    userId: { type: String, required: true },
    name: { type: String, required: true },
  },
  { _id: false }
);

const offerSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Offer name is required'],
      trim: true,
    },
    scope: {
      type: String,
      enum: ['item', 'bill'],
      required: [true, 'Offer scope is required'],
    },
    type: {
      type: String,
      enum: ['percent', 'flat'],
      required: [true, 'Offer type is required'],
    },
    value: {
      type: Number,
      required: [true, 'Offer value is required'],
      min: [0, 'Offer value cannot be negative'],
    },
    productId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Product',
      default: null,
    },
    minQuantity: {
      type: Number,
      default: 1,
      min: 0,
    },
    minBillAmount: {
      type: Number,
      default: 0,
      min: 0,
    },
    validFrom: {
      type: Date,
      default: null,
    },
    validTo: {
      type: Date,
      default: null,
    },
    active: {
      type: Boolean,
      default: true,
      required: true,
    },
    createdBy: {
      type: userSnapshotSchema,
      default: null,
    },
    createdAt: {
      type: Date,
      default: Date.now,
      required: true,
    },
  },
  {
    collection: 'offers',
    versionKey: false,
  }
);

offerSchema.index({ active: 1, scope: 1 });

export const Offer = mongoose.model('Offer', offerSchema);
