import express from 'express';
import { config } from '../config.js';
import { Bill } from '../models/Bill.js';
import { Product } from '../models/Product.js';
import { getKolkataDayRange, getKolkataMonthRange } from '../utils/dates.js';
import { round2 } from '../utils/validation.js';

const router = express.Router();

router.get('/low-stock', async (req, res, next) => {
  try {
    const threshold = config.lowStockThreshold;
    const products = await Product.find({ stock: { $lt: threshold } })
      .sort({ stock: 1, name: 1 })
      .lean();

    res.json({
      threshold,
      count: products.length,
      products,
    });
  } catch (err) {
    next(err);
  }
});

router.get('/today', async (req, res, next) => {
  try {
    const { dateStr, start, end, timezone } = getKolkataDayRange();

    const activeBills = await Bill.find({
      status: 'active',
      createdAt: { $gte: start, $lt: end },
    }).lean();

    let totalSales = 0;
    let revenue = 0;
    let discountGiven = 0;
    let coveredRevenue = 0;
    let coveredCost = 0;
    let hasAnyCost = false;
    let missingCostItemsCount = 0;

    for (const bill of activeBills) {
      const billDiscount = Number(bill.discountTotal || 0);
      const billTaxable =
        bill.taxableAmount !== null && bill.taxableAmount !== undefined
          ? Number(bill.taxableAmount)
          : round2(Number(bill.subtotal || 0) - billDiscount);

      totalSales = round2(totalSales + Number(bill.grandTotal || 0));
      revenue = round2(revenue + billTaxable);
      discountGiven = round2(discountGiven + billDiscount);

      if (bill.costTotal !== null && bill.costTotal !== undefined) {
        hasAnyCost = true;
        coveredRevenue = round2(coveredRevenue + billTaxable);
        coveredCost = round2(coveredCost + Number(bill.costTotal));
      } else {
        const items = Array.isArray(bill.items) ? bill.items : [];
        const sumItemLineTotals = items.reduce((s, it) => s + Number(it.lineTotal || 0), 0);
        const billOnlyDiscount = Math.max(0, round2(sumItemLineTotals - billTaxable));

        for (const item of items) {
          if (item.costPrice !== null && item.costPrice !== undefined) {
            hasAnyCost = true;
            const share =
              sumItemLineTotals > 0
                ? (Number(item.lineTotal || 0) / sumItemLineTotals) * billOnlyDiscount
                : 0;
            const itemNetRevenue = Math.max(0, Number(item.lineTotal || 0) - share);
            coveredRevenue = round2(coveredRevenue + itemNetRevenue);
            coveredCost = round2(coveredCost + Number(item.costPrice) * Number(item.quantity || 0));
          } else {
            missingCostItemsCount += 1;
          }
        }
      }
    }

    let estimatedProfit = null;
    let profitStatus = 'na';
    if (activeBills.length === 0) {
      estimatedProfit = 0;
      profitStatus = 'empty';
    } else if (hasAnyCost && missingCostItemsCount === 0) {
      estimatedProfit = round2(coveredRevenue - coveredCost);
      profitStatus = 'complete';
    } else if (hasAnyCost && missingCostItemsCount > 0) {
      estimatedProfit = round2(coveredRevenue - coveredCost);
      profitStatus = 'partial';
    }

    res.json({
      date: dateStr,
      timezone,
      totalSales,
      billCount: activeBills.length,
      revenue,
      discountGiven,
      estimatedProfit,
      profitStatus,
      missingCostItemsCount,
    });
  } catch (err) {
    next(err);
  }
});

router.get('/best-sellers', async (req, res, next) => {
  try {
    const { monthStr, start, end, timezone } = getKolkataMonthRange();

    const rows = await Bill.aggregate([
      {
        $match: {
          status: 'active',
          createdAt: { $gte: start, $lt: end },
        },
      },
      { $unwind: '$items' },
      {
        $group: {
          _id: '$items.productId',
          name: { $last: '$items.name' },
          unit: { $last: '$items.unit' },
          totalQuantity: { $sum: '$items.quantity' },
          totalRevenue: { $sum: '$items.lineTotal' },
        },
      },
      { $sort: { totalQuantity: -1, totalRevenue: -1, name: 1 } },
      { $limit: 10 },
    ]);

    const items = rows.map((row) => ({
      productId: row._id,
      name: row.name,
      unit: row.unit,
      totalQuantity: Math.round(row.totalQuantity * 1000) / 1000,
      totalRevenue: round2(row.totalRevenue),
    }));

    res.json({
      month: monthStr,
      timezone,
      items,
    });
  } catch (err) {
    next(err);
  }
});

export default router;
