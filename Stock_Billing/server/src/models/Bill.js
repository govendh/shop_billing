import mongoose from 'mongoose';

const userSnapshotSchema = new mongoose.Schema(
  {
    userId: { type: String, required: true },
    name: { type: String, required: true },
  },
  { _id: false }
);

const returnedBySchema = new mongoose.Schema(
  {
    userId: { type: String, required: true },
    name: { type: String, required: true },
    at: { type: Date, required: true },
  },
  { _id: false }
);

const appliedOfferSchema = new mongoose.Schema(
  {
    offerId: { type: mongoose.Schema.Types.ObjectId, ref: 'Offer', default: null },
    name: { type: String, required: true },
    scope: { type: String, enum: ['item', 'bill'], required: true },
    type: { type: String, enum: ['percent', 'flat'], required: true },
    value: { type: Number, required: true },
    discountAmount: { type: Number, default: 0 },
    productId: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', default: null },
  },
  { _id: false }
);

const billItemSchema = new mongoose.Schema(
  {
    productId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Product',
      required: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
    },
    unit: {
      type: String,
      required: true,
      trim: true,
    },
    soldPrice: {
      type: Number,
      required: true,
      min: 0,
    },
    costPrice: {
      type: Number,
      min: 0,
      default: null,
    },
    quantity: {
      type: Number,
      required: true,
      min: 0.000001,
    },
    discount: {
      type: Number,
      min: 0,
      default: 0,
    },
    lineTotal: {
      type: Number,
      required: true,
      min: 0,
    },
  },
  { _id: false }
);

const billSchema = new mongoose.Schema(
  {
    billNumber: {
      type: Number,
      required: true,
      unique: true,
    },
    items: {
      type: [billItemSchema],
      required: true,
      validate: {
        validator: (arr) => Array.isArray(arr) && arr.length > 0,
        message: 'Bill must contain at least one item',
      },
    },
    subtotal: {
      type: Number,
      required: true,
      min: 0,
    },
    discountTotal: {
      type: Number,
      min: 0,
      default: 0,
    },
    taxableAmount: {
      type: Number,
      min: 0,
      default: null,
    },
    gst: {
      type: Number,
      required: true,
      min: 0,
    },
    grandTotal: {
      type: Number,
      required: true,
      min: 0,
    },
    appliedOffers: {
      type: [appliedOfferSchema],
      default: [],
    },
    costTotal: {
      type: Number,
      min: 0,
      default: null,
    },
    status: {
      type: String,
      enum: ['active', 'returned'],
      default: 'active',
      required: true,
    },
    createdBy: {
      type: userSnapshotSchema,
      default: null,
    },
    approvedBy: {
      type: userSnapshotSchema,
      default: null,
    },
    approvedAt: {
      type: Date,
      default: null,
    },
    returnedBy: {
      type: returnedBySchema,
      default: null,
    },
    createdAt: {
      type: Date,
      default: Date.now,
      required: true,
    },
    returnedAt: {
      type: Date,
      default: null,
    },
  },
  {
    collection: 'bills',
    versionKey: false,
  }
);

billSchema.index({ createdAt: -1, billNumber: -1 });
billSchema.index({ status: 1, createdAt: -1 });

export const Bill = mongoose.model('Bill', billSchema);
