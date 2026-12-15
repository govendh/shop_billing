import express from 'express';
import mongoose from 'mongoose';
import { requireUser } from '../middleware/requireUser.js';
import { Bill } from '../models/Bill.js';
import { Product } from '../models/Product.js';
import { recordAudit } from '../utils/audit.js';
import { evaluateBillPricing } from '../utils/billPricing.js';
import { runWithTransactionRetry } from '../utils/transactions.js';
import { AppError } from '../utils/validation.js';

const router = express.Router();

router.get('/', async (req, res, next) => {
  try {
    const rawLimit = Number(req.query.limit ?? 100);
    const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(rawLimit, 100) : 100;
    const rawPage = Number(req.query.page ?? 1);
    const page = Number.isFinite(rawPage) && rawPage >= 1 ? Math.floor(rawPage) : 1;
    const skip = (page - 1) * limit;

    const bills = await Bill.find({})
      .sort({ createdAt: -1, billNumber: -1 })
      .skip(skip)
      .limit(limit)
      .lean();

    res.json(bills);
  } catch (err) {
    next(err);
  }
});

router.get('/:id', async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      throw new AppError(400, 'Invalid bill ID');
    }

    const bill = await Bill.findById(id).lean();
    if (!bill) {
      throw new AppError(404, 'Bill not found');
    }

    res.json(bill);
  } catch (err) {
    next(err);
  }
});

router.post('/preview', requireUser, async (req, res, next) => {
  try {
    const pricing = await evaluateBillPricing({
      rawItems: req.body?.items,
      billOfferId: req.body?.billOfferId || null,
    });

    res.json({
      items: pricing.lines.map((l) => ({
        productId: l.productId,
        name: l.name,
        unit: l.unit,
        soldPrice: l.soldPrice,
        costPrice: l.costPrice,
        quantity: l.quantity,
        lineSubtotal: l.lineSubtotal,
        discount: l.discount,
        allocatedBillDiscount: l.allocatedBillDiscount,
        lineTotal: l.lineTotal,
        minAllowedPrice: l.minAllowedPrice,
        appliedOffer: l.appliedOffer,
        rejectedReason: l.rejectedReason,
      })),
      subtotal: pricing.subtotal,
      discountTotal: pricing.discountTotal,
      taxableAmount: pricing.taxableAmount,
      gst: pricing.gst,
      grandTotal: pricing.grandTotal,
      costTotal: pricing.costTotal,
      appliedOffers: pricing.appliedOffers,
      rejectedOffers: pricing.rejectedOffers,
      warnings: pricing.warnings,
      stockErrors: pricing.stockErrors,
      errors: pricing.errors,
      eligible: pricing.eligible,
    });
  } catch (err) {
    next(err);
  }
});

router.post('/', requireUser, async (req, res, next) => {
  try {
    if (req.body?.approval?.confirmed !== true) {
      throw new AppError(400, 'Bill must be reviewed and approved');
    }

    const createdBill = await runWithTransactionRetry(async (session) => {
      const pricing = await evaluateBillPricing({
        rawItems: req.body?.items,
        billOfferId: req.body?.billOfferId || null,
        session,
      });

      if (pricing.stockErrors.length > 0) {
        throw new AppError(400, pricing.stockErrors.join('; '));
      }
      if (pricing.errors.length > 0) {
        throw new AppError(400, pricing.errors.join('; '));
      }

      const snapshotItems = [];
      for (const line of pricing.lines) {
        const updateResult = await Product.updateOne(
          { _id: line.productId, stock: { $gte: line.quantity } },
          { $inc: { stock: -line.quantity } },
          { session }
        );

        if (updateResult.matchedCount === 0) {
          const latest = await Product.findById(line.productId).session(session);
          const avail = latest ? latest.stock : 0;
          const unit = latest ? latest.unit : line.unit;
          const name = latest ? latest.name : line.name;
          throw new AppError(
            400,
            `Only ${avail} ${unit} of ${name} available (requested ${line.quantity})`
          );
        }

        snapshotItems.push({
          productId: line.productId,
          name: line.name,
          unit: line.unit,
          soldPrice: line.soldPrice,
          costPrice: line.costPrice,
          quantity: line.quantity,
          discount: line.discount,
          lineTotal: line.lineTotal,
        });
      }

      const lastBill = await Bill.findOne({}, { billNumber: 1 })
        .sort({ billNumber: -1 })
        .session(session);
      const billNumber = lastBill ? lastBill.billNumber + 1 : 1;
      const now = new Date();

      const [bill] = await Bill.create(
        [
          {
            billNumber,
            items: snapshotItems,
            subtotal: pricing.subtotal,
            discountTotal: pricing.discountTotal,
            taxableAmount: pricing.taxableAmount,
            gst: pricing.gst,
            grandTotal: pricing.grandTotal,
            appliedOffers: pricing.appliedOffers,
            costTotal: pricing.costTotal,
            status: 'active',
            createdBy: {
              userId: req.currentUser.userId,
              name: req.currentUser.name,
            },
            approvedBy: {
              userId: req.currentUser.userId,
              name: req.currentUser.name,
            },
            approvedAt: now,
            createdAt: now,
            returnedAt: null,
          },
        ],
        { session }
      );

      await recordAudit(
        {
          action: 'BILL_CREATED',
          entityType: 'bill',
          entityId: bill._id,
          user: req.currentUser,
          details: {
            billNumber: bill.billNumber,
            subtotal: bill.subtotal,
            discountTotal: bill.discountTotal,
            grandTotal: bill.grandTotal,
            itemCount: bill.items.length,
          },
        },
        session
      );

      return bill;
    });

    res.status(201).json(createdBill);
  } catch (err) {
    next(err);
  }
});

router.post('/:id/return', requireUser, async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
      throw new AppError(400, 'Invalid bill ID');
    }

    const updatedBill = await runWithTransactionRetry(async (session) => {
      const now = new Date();
      const bill = await Bill.findOneAndUpdate(
        { _id: id, status: 'active' },
        {
          $set: {
            status: 'returned',
            returnedAt: now,
            returnedBy: {
              userId: req.currentUser.userId,
              name: req.currentUser.name,
              at: now,
            },
          },
        },
        { new: true, session }
      );

      if (!bill) {
        const existing = await Bill.findById(id).session(session);
        if (!existing) {
          throw new AppError(404, 'Bill not found');
        }
        throw new AppError(400, 'Bill has already been returned');
      }

      for (const item of bill.items) {
        await Product.updateOne(
          { _id: item.productId },
          { $inc: { stock: item.quantity } },
          { session }
        );
      }

      await recordAudit(
        {
          action: 'BILL_RETURNED',
          entityType: 'bill',
          entityId: bill._id,
          user: req.currentUser,
          details: {
            billNumber: bill.billNumber,
            grandTotal: bill.grandTotal,
            restoredItems: bill.items.length,
          },
        },
        session
      );

      return bill;
    });

    res.json(updatedBill);
  } catch (err) {
    next(err);
  }
});

export default router;
