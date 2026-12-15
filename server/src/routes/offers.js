import express from 'express';
import mongoose from 'mongoose';
import { config } from '../config.js';
import { requireUser } from '../middleware/requireUser.js';
import { Offer } from '../models/Offer.js';
import { Product } from '../models/Product.js';
import { recordAudit } from '../utils/audit.js';
import {
  AppError,
  parseNonNegativeNumber,
  parsePositiveNumber,
  round2,
} from '../utils/validation.js';

const router = express.Router();

function parseOptionalDate(val, label) {
  if (val === undefined || val === null || val === '') return null;
  const dt = new Date(val);
  if (Number.isNaN(dt.getTime())) {
    throw new AppError(400, `${label} must be a valid date`);
  }
  return dt;
}

router.get('/', async (req, res, next) => {
  try {
    const activeOnly = req.query.active === 'true';
    const filter = activeOnly ? { active: true } : {};
    const offers = await Offer.find(filter)
      .populate('productId', 'name unit price')
      .sort({ active: -1, createdAt: -1 })
      .lean();
    res.json(offers);
  } catch (err) {
    next(err);
  }
});

router.post('/', requireUser, async (req, res, next) => {
  try {
    const {
      name,
      scope,
      type,
      value,
      productId,
      minQuantity,
      minBillAmount,
      validFrom,
      validTo,
      active = true,
    } = req.body ?? {};

    if (typeof name !== 'string' || !name.trim()) {
      throw new AppError(400, 'Offer name is required');
    }
    if (!['item', 'bill'].includes(scope)) {
      throw new AppError(400, 'Offer scope must be "item" or "bill"');
    }
    if (!['percent', 'flat'].includes(type)) {
      throw new AppError(400, 'Offer type must be "percent" or "flat"');
    }

    const parsedValue = round2(parsePositiveNumber(value, 'Offer value'));
    if (type === 'percent' && parsedValue > config.maxDiscountPercent) {
      throw new AppError(
        400,
        `Percent offer cannot exceed maximum discount cap of ${config.maxDiscountPercent}%`
      );
    }

    let resolvedProductId = null;
    if (scope === 'item' && productId) {
      if (!mongoose.isValidObjectId(productId)) {
        throw new AppError(400, 'Invalid productId for item offer');
      }
      const product = await Product.findById(productId).lean();
      if (!product) {
        throw new AppError(404, 'Product not found for item offer');
      }
      resolvedProductId = product._id;
    }

    const parsedMinQuantity =
      scope === 'item' && minQuantity !== undefined && minQuantity !== ''
        ? parseNonNegativeNumber(minQuantity, 'Minimum quantity')
        : 1;

    const parsedMinBillAmount =
      scope === 'bill' && minBillAmount !== undefined && minBillAmount !== ''
        ? round2(parseNonNegativeNumber(minBillAmount, 'Minimum bill amount'))
        : 0;

    const parsedValidFrom = parseOptionalDate(validFrom, 'Valid from date');
    const parsedValidTo = parseOptionalDate(validTo, 'Valid to date');
    if (parsedValidFrom && parsedValidTo && parsedValidFrom > parsedValidTo) {
      throw new AppError(400, 'Valid from date cannot be after valid to date');
    }

    const offer = await Offer.create({
      name: name.trim(),
      scope,
      type,
      value: parsedValue,
      productId: resolvedProductId,
      minQuantity: parsedMinQuantity,
      minBillAmount: parsedMinBillAmount,
      validFrom: parsedValidFrom,
      validTo: parsedValidTo,
      active: Boolean(active),
      createdBy: {
        userId: req.currentUser.userId,
        name: req.currentUser.name,
      },
      createdAt: new Date(),
    });

    await recordAudit({
      action: 'OFFER_CREATED',
      entityType: 'offer',
      entityId: offer._id,
      user: req.currentUser,
      details: {
        name: offer.name,
        scope: offer.scope,
        type: offer.type,
        value: offer.value,
      },
    });

    const populated = await Offer.findById(offer._id)
      .populate('productId', 'name unit price')
      .lean();
    res.status(201).json(populated);
  } catch (err) {
    next(err);
  }
});

router.patch('/:id', requireUser, async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      throw new AppError(400, 'Invalid offer ID');
    }

    const existing = await Offer.findById(id);
    if (!existing) {
      throw new AppError(404, 'Offer not found');
    }

    const { name, type, value, minQuantity, minBillAmount, validFrom, validTo, active } =
      req.body ?? {};
    const updates = {};

    if (name !== undefined) {
      if (typeof name !== 'string' || !name.trim()) {
        throw new AppError(400, 'Offer name cannot be empty');
      }
      updates.name = name.trim();
    }

    const nextType = type !== undefined ? type : existing.type;
    if (type !== undefined) {
      if (!['percent', 'flat'].includes(type)) {
        throw new AppError(400, 'Offer type must be "percent" or "flat"');
      }
      updates.type = type;
    }

    const nextValue =
      value !== undefined ? round2(parsePositiveNumber(value, 'Offer value')) : existing.value;
    if (value !== undefined) {
      updates.value = nextValue;
    }

    if (nextType === 'percent' && nextValue > config.maxDiscountPercent) {
      throw new AppError(
        400,
        `Percent offer cannot exceed maximum discount cap of ${config.maxDiscountPercent}%`
      );
    }

    if (minQuantity !== undefined) {
      updates.minQuantity = parseNonNegativeNumber(minQuantity, 'Minimum quantity');
    }
    if (minBillAmount !== undefined) {
      updates.minBillAmount = round2(parseNonNegativeNumber(minBillAmount, 'Minimum bill amount'));
    }
    if (validFrom !== undefined) {
      updates.validFrom = parseOptionalDate(validFrom, 'Valid from date');
    }
    if (validTo !== undefined) {
      updates.validTo = parseOptionalDate(validTo, 'Valid to date');
    }
    if (active !== undefined) {
      if (typeof active !== 'boolean') {
        throw new AppError(400, 'Active must be a boolean');
      }
      updates.active = active;
    }

    if (Object.keys(updates).length === 0) {
      throw new AppError(400, 'No valid fields provided for update');
    }

    const updated = await Offer.findByIdAndUpdate(id, { $set: updates }, { new: true })
      .populate('productId', 'name unit price')
      .lean();

    await recordAudit({
      action: 'OFFER_UPDATED',
      entityType: 'offer',
      entityId: updated._id,
      user: req.currentUser,
      details: {
        name: updated.name,
        updates,
      },
    });

    res.json(updated);
  } catch (err) {
    next(err);
  }
});

export default router;
