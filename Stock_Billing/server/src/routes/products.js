import express from 'express';
import mongoose from 'mongoose';
import { requireUser } from '../middleware/requireUser.js';
import { Product } from '../models/Product.js';
import { recordAudit } from '../utils/audit.js';
import { runWithTransactionRetry } from '../utils/transactions.js';
import {
  AppError,
  escapeRegex,
  parseNonNegativeNumber,
  parsePositiveNumber,
  round2,
} from '../utils/validation.js';

const router = express.Router();

function parseOptionalCostPrice(value) {
  if (value === undefined || value === null || value === '') {
    return null;
  }
  return round2(parseNonNegativeNumber(value, 'Cost price'));
}

router.get('/', async (req, res, next) => {
  try {
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const filter = search
      ? { name: { $regex: escapeRegex(search), $options: 'i' } }
      : {};

    const products = await Product.find(filter).sort({ name: 1 }).lean();
    res.json(products);
  } catch (err) {
    next(err);
  }
});

router.post('/', requireUser, async (req, res, next) => {
  try {
    const { name, unit, price, costPrice, stock } = req.body ?? {};

    if (typeof name !== 'string' || !name.trim()) {
      throw new AppError(400, 'Product name is required');
    }
    if (typeof unit !== 'string' || !unit.trim()) {
      throw new AppError(400, 'Unit is required');
    }

    const parsedPrice = round2(parseNonNegativeNumber(price, 'Price'));
    const parsedCostPrice = parseOptionalCostPrice(costPrice);
    const parsedStock = parseNonNegativeNumber(stock, 'Stock');

    const product = await Product.create({
      name: name.trim(),
      unit: unit.trim(),
      price: parsedPrice,
      costPrice: parsedCostPrice,
      stock: parsedStock,
      createdBy: {
        userId: req.currentUser.userId,
        name: req.currentUser.name,
      },
    });

    await recordAudit({
      action: 'PRODUCT_ADDED',
      entityType: 'product',
      entityId: product._id,
      user: req.currentUser,
      details: {
        name: product.name,
        unit: product.unit,
        price: product.price,
        costPrice: product.costPrice,
        stock: product.stock,
      },
    });

    res.status(201).json(product);
  } catch (err) {
    if (err?.code === 11000) {
      return next(new AppError(409, 'A product with this name already exists'));
    }
    next(err);
  }
});

router.patch('/:id', requireUser, async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      throw new AppError(400, 'Invalid product ID');
    }

    const updates = {};
    const { name, unit, price, costPrice } = req.body ?? {};

    if (name !== undefined) {
      if (typeof name !== 'string' || !name.trim()) {
        throw new AppError(400, 'Product name cannot be empty');
      }
      updates.name = name.trim();
    }

    if (unit !== undefined) {
      if (typeof unit !== 'string' || !unit.trim()) {
        throw new AppError(400, 'Unit cannot be empty');
      }
      updates.unit = unit.trim();
    }

    if (price !== undefined) {
      updates.price = round2(parseNonNegativeNumber(price, 'Price'));
    }

    if (costPrice !== undefined) {
      updates.costPrice = parseOptionalCostPrice(costPrice);
    }

    if (Object.keys(updates).length === 0) {
      throw new AppError(400, 'No valid fields provided for update');
    }

    const updated = await Product.findByIdAndUpdate(id, { $set: updates }, { new: true });
    if (!updated) {
      throw new AppError(404, 'Product not found');
    }

    await recordAudit({
      action: 'PRODUCT_UPDATED',
      entityType: 'product',
      entityId: updated._id,
      user: req.currentUser,
      details: {
        name: updated.name,
        updates,
      },
    });

    res.json(updated);
  } catch (err) {
    if (err?.code === 11000) {
      return next(new AppError(409, 'A product with this name already exists'));
    }
    next(err);
  }
});

router.post('/:id/restock', requireUser, async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      throw new AppError(400, 'Invalid product ID');
    }

    const quantity = parsePositiveNumber(req.body?.quantity, 'Restock quantity');

    const updated = await runWithTransactionRetry(async (session) => {
      const prod = await Product.findByIdAndUpdate(
        id,
        { $inc: { stock: quantity } },
        { new: true, session }
      );

      if (!prod) {
        throw new AppError(404, 'Product not found');
      }

      await recordAudit(
        {
          action: 'STOCK_ADDED',
          entityType: 'product',
          entityId: prod._id,
          user: req.currentUser,
          details: {
            name: prod.name,
            unit: prod.unit,
            quantityAdded: quantity,
            newStock: prod.stock,
          },
        },
        session
      );

      return prod;
    });

    res.json(updated);
  } catch (err) {
    next(err);
  }
});

export default router;
