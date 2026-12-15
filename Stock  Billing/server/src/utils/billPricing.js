import mongoose from 'mongoose';
import { config } from '../config.js';
import { Offer } from '../models/Offer.js';
import { Product } from '../models/Product.js';
import { AppError, parseNonNegativeNumber, parsePositiveNumber, round2 } from './validation.js';

function isWithinOfferDates(offer, now = new Date()) {
  if (offer.validFrom && now < new Date(offer.validFrom)) {
    return { valid: false, reason: 'Offer has not started yet' };
  }
  if (offer.validTo && now > new Date(offer.validTo)) {
    return { valid: false, reason: 'Offer has expired' };
  }
  return { valid: true };
}

export function normalizeBillInput(rawItems) {
  if (!Array.isArray(rawItems) || rawItems.length === 0) {
    throw new AppError(400, 'Bill must include at least one item');
  }

  const merged = new Map();

  for (const entry of rawItems) {
    const productId = entry?.productId ? String(entry.productId).trim() : '';
    if (!mongoose.isValidObjectId(productId)) {
      throw new AppError(400, `Invalid productId: ${entry?.productId ?? ''}`);
    }

    const quantity = parsePositiveNumber(entry?.quantity, 'Quantity');

    const rawOfferId = entry?.offerId ? String(entry.offerId).trim() : null;
    if (rawOfferId && !mongoose.isValidObjectId(rawOfferId)) {
      throw new AppError(400, `Invalid offerId: ${rawOfferId}`);
    }

    const hasManual =
      entry?.manualDiscountPercent !== undefined &&
      entry?.manualDiscountPercent !== null &&
      entry?.manualDiscountPercent !== '';
    const manualDiscountPercent = hasManual
      ? parseNonNegativeNumber(entry.manualDiscountPercent, 'Manual discount percent')
      : 0;

    if (manualDiscountPercent > 100) {
      throw new AppError(400, 'Manual discount percent cannot exceed 100');
    }

    if (rawOfferId && manualDiscountPercent > 0) {
      throw new AppError(400, 'Only one item offer or manual discount is allowed per line');
    }

    const existing = merged.get(productId);
    if (!existing) {
      merged.set(productId, {
        productId,
        quantity,
        offerId: rawOfferId,
        manualDiscountPercent,
      });
    } else {
      const nextOfferId = existing.offerId || rawOfferId;
      const nextManual = existing.manualDiscountPercent || manualDiscountPercent;
      if (
        (existing.offerId && rawOfferId && existing.offerId !== rawOfferId) ||
        (existing.manualDiscountPercent > 0 &&
          manualDiscountPercent > 0 &&
          existing.manualDiscountPercent !== manualDiscountPercent) ||
        (nextOfferId && nextManual > 0)
      ) {
        throw new AppError(400, 'Conflicting offers or manual discounts for the same product');
      }
      existing.quantity += quantity;
      existing.offerId = nextOfferId;
      existing.manualDiscountPercent = nextManual;
    }
  }

  return Array.from(merged.values());
}

export async function evaluateBillPricing({
  rawItems,
  billOfferId = null,
  session = null,
}) {
  const mergedItems = normalizeBillInput(rawItems);

  const normalizedBillOfferId = billOfferId ? String(billOfferId).trim() : null;
  if (normalizedBillOfferId && !mongoose.isValidObjectId(normalizedBillOfferId)) {
    throw new AppError(400, 'Invalid billOfferId');
  }

  const productIds = mergedItems.map((i) => i.productId);
  const prodQuery = Product.find({ _id: { $in: productIds } });
  if (session) prodQuery.session(session);
  const products = await prodQuery;
  const productMap = new Map(products.map((p) => [p._id.toString(), p]));

  const missingIds = productIds.filter((id) => !productMap.has(id));
  if (missingIds.length > 0) {
    throw new AppError(400, `Unknown productId: ${missingIds.join(', ')}`);
  }

  const offerIds = [
    ...mergedItems.map((i) => i.offerId).filter(Boolean),
    ...(normalizedBillOfferId ? [normalizedBillOfferId] : []),
  ];
  const offerMap = new Map();
  if (offerIds.length > 0) {
    const offerQuery = Offer.find({ _id: { $in: offerIds } });
    if (session) offerQuery.session(session);
    const offers = await offerQuery;
    for (const o of offers) {
      offerMap.set(o._id.toString(), o);
    }
  }

  const now = new Date();
  const stockErrors = [];
  const errors = [];
  const warnings = [];
  const rejectedOffers = [];
  const appliedOffers = [];

  const computedLines = [];

  for (const line of mergedItems) {
    const product = productMap.get(line.productId);
    if (product.stock < line.quantity) {
      stockErrors.push(
        `Only ${product.stock} ${product.unit} of ${product.name} available (requested ${line.quantity})`
      );
    }

    const soldPrice = round2(product.price);
    const costPrice =
      product.costPrice !== null && product.costPrice !== undefined
        ? round2(product.costPrice)
        : null;
    const lineSubtotal = round2(soldPrice * line.quantity);

    let itemDiscount = 0;
    let itemAppliedOffer = null;
    let itemRejectedReason = null;

    if (line.offerId) {
      const offer = offerMap.get(line.offerId);
      let failReason = null;

      if (!offer) {
        failReason = 'Offer not found';
      } else if (!offer.active) {
        failReason = 'Offer is inactive';
      } else if (offer.scope !== 'item') {
        failReason = 'Selected offer is not an item-level offer';
      } else if (offer.productId && !offer.productId.equals(product._id)) {
        failReason = `Offer does not apply to ${product.name}`;
      } else if (line.quantity < (offer.minQuantity || 0)) {
        failReason = `Minimum quantity ${offer.minQuantity} ${product.unit} required`;
      } else {
        const dateCheck = isWithinOfferDates(offer, now);
        if (!dateCheck.valid) failReason = dateCheck.reason;
      }

      if (failReason) {
        itemRejectedReason = `Not eligible: ${failReason}`;
        errors.push(`${offer ? offer.name : 'Item offer'}: ${failReason}`);
        rejectedOffers.push({
          offerId: line.offerId,
          name: offer?.name || 'Unknown offer',
          scope: 'item',
          productId: product._id.toString(),
          productName: product.name,
          reason: itemRejectedReason,
        });
      } else {
        itemDiscount =
          offer.type === 'percent'
            ? round2(lineSubtotal * (offer.value / 100))
            : round2(Math.min(offer.value, lineSubtotal));
        itemAppliedOffer = {
          offerId: offer._id,
          name: offer.name,
          scope: 'item',
          type: offer.type,
          value: offer.value,
          discountAmount: itemDiscount,
          productId: product._id,
        };
        appliedOffers.push(itemAppliedOffer);
      }
    } else if (line.manualDiscountPercent > 0) {
      itemDiscount = round2(lineSubtotal * (line.manualDiscountPercent / 100));
      itemAppliedOffer = {
        offerId: null,
        name: `Manual ${line.manualDiscountPercent}% off`,
        scope: 'item',
        type: 'percent',
        value: line.manualDiscountPercent,
        discountAmount: itemDiscount,
        productId: product._id,
      };
      appliedOffers.push(itemAppliedOffer);
    }

    computedLines.push({
      product,
      productId: product._id,
      name: product.name,
      unit: product.unit,
      soldPrice,
      costPrice,
      quantity: line.quantity,
      lineSubtotal,
      itemDiscount,
      allocatedBillDiscount: 0,
      discount: itemDiscount,
      lineTotal: round2(Math.max(0, lineSubtotal - itemDiscount)),
      appliedOffer: itemAppliedOffer,
      rejectedReason: itemRejectedReason,
    });
  }

  const subtotal = round2(computedLines.reduce((sum, l) => sum + l.lineSubtotal, 0));
  const totalItemDiscount = round2(computedLines.reduce((sum, l) => sum + l.itemDiscount, 0));
  const remainingAfterItem = round2(Math.max(0, subtotal - totalItemDiscount));

  let billDiscount = 0;
  let billOfferDoc = null;

  if (normalizedBillOfferId) {
    const offer = offerMap.get(normalizedBillOfferId);
    let failReason = null;

    if (!offer) {
      failReason = 'Bill offer not found';
    } else if (!offer.active) {
      failReason = 'Offer is inactive';
    } else if (offer.scope !== 'bill') {
      failReason = 'Selected offer is not a bill-level offer';
    } else if (subtotal < (offer.minBillAmount || 0)) {
      failReason = `Minimum bill amount of Rs ${Number(offer.minBillAmount).toFixed(2)} required`;
    } else {
      const dateCheck = isWithinOfferDates(offer, now);
      if (!dateCheck.valid) failReason = dateCheck.reason;
    }

    if (failReason) {
      const reasonMsg = `Not eligible: ${failReason}`;
      errors.push(`${offer ? offer.name : 'Bill offer'}: ${failReason}`);
      rejectedOffers.push({
        offerId: normalizedBillOfferId,
        name: offer?.name || 'Unknown bill offer',
        scope: 'bill',
        productId: null,
        productName: null,
        reason: reasonMsg,
      });
    } else {
      billOfferDoc = offer;
      billDiscount =
        offer.type === 'percent'
          ? round2(remainingAfterItem * (offer.value / 100))
          : round2(Math.min(offer.value, remainingAfterItem));

      appliedOffers.push({
        offerId: offer._id,
        name: offer.name,
        scope: 'bill',
        type: offer.type,
        value: offer.value,
        discountAmount: billDiscount,
        productId: null,
      });
    }
  }

  // Allocate bill-level discount proportionally across lines to validate per-line margin rules
  if (billDiscount > 0 && remainingAfterItem > 0) {
    let allocatedSoFar = 0;
    const eligibleLineIndexes = computedLines
      .map((l, idx) => ({ idx, net: Math.max(0, l.lineSubtotal - l.itemDiscount) }))
      .filter((x) => x.net > 0);

    eligibleLineIndexes.forEach(({ idx, net }, pos) => {
      if (pos === eligibleLineIndexes.length - 1) {
        computedLines[idx].allocatedBillDiscount = round2(billDiscount - allocatedSoFar);
      } else {
        const share = round2((billDiscount * net) / remainingAfterItem);
        computedLines[idx].allocatedBillDiscount = share;
        allocatedSoFar = round2(allocatedSoFar + share);
      }
    });
  }

  const discountTotal = round2(totalItemDiscount + billDiscount);
  const totalDiscountPercent = subtotal > 0 ? (discountTotal / subtotal) * 100 : 0;

  // Profit-protection rule (a): total discount percent <= MAX_DISCOUNT_PERCENT
  if (totalDiscountPercent > config.maxDiscountPercent + 0.0001) {
    const msg = `Total bill discount (${round2(totalDiscountPercent)}%) exceeds maximum allowed ${config.maxDiscountPercent}%`;
    errors.push(msg);
    if (billOfferDoc) {
      rejectedOffers.push({
        offerId: billOfferDoc._id.toString(),
        name: billOfferDoc.name,
        scope: 'bill',
        productId: null,
        productName: null,
        reason: `Not eligible: ${msg}`,
      });
    }
  }

  // Profit-protection rules (b) & (c) per line
  for (const line of computedLines) {
    const effectiveLineDiscount = round2(line.itemDiscount + line.allocatedBillDiscount);
    const effectiveLineDiscountPct =
      line.lineSubtotal > 0 ? (effectiveLineDiscount / line.lineSubtotal) * 100 : 0;
    const netAfterAll = round2(Math.max(0, line.lineSubtotal - effectiveLineDiscount));
    const discountedUnitPrice = line.quantity > 0 ? netAfterAll / line.quantity : line.soldPrice;

    if (line.costPrice !== null) {
      const minAllowedPrice = round2(line.costPrice * (1 + config.minMarginPercent / 100));
      line.minAllowedPrice = minAllowedPrice;

      if (discountedUnitPrice + 0.0001 < minAllowedPrice) {
        const msg = `Discount on ${line.name} is too high: minimum allowed price is Rs ${minAllowedPrice.toFixed(2)}`;
        errors.push(msg);
        line.rejectedReason = `Not eligible: ${msg}`;
        if (line.appliedOffer) {
          rejectedOffers.push({
            offerId: line.appliedOffer.offerId ? line.appliedOffer.offerId.toString() : null,
            name: line.appliedOffer.name,
            scope: 'item',
            productId: line.productId.toString(),
            productName: line.name,
            reason: line.rejectedReason,
          });
        }
      }
    } else {
      line.minAllowedPrice = null;
      if (effectiveLineDiscountPct > config.noCostMaxDiscountPercent + 0.0001) {
        const msg = `Discount on ${line.name} exceeds ${config.noCostMaxDiscountPercent}% cap for products without cost price`;
        errors.push(msg);
        line.rejectedReason = `Not eligible: ${msg}`;
        if (line.appliedOffer) {
          rejectedOffers.push({
            offerId: line.appliedOffer.offerId ? line.appliedOffer.offerId.toString() : null,
            name: line.appliedOffer.name,
            scope: 'item',
            productId: line.productId.toString(),
            productName: line.name,
            reason: line.rejectedReason,
          });
        }
      } else if (effectiveLineDiscount > 0) {
        warnings.push(`${line.name} has no cost price (capped at ${config.noCostMaxDiscountPercent}% discount)`);
      }
    }
  }

  const taxableAmount = round2(Math.max(0, subtotal - discountTotal));
  const gst = round2(taxableAmount * (config.gstRate / 100));
  const grandTotal = round2(taxableAmount + gst);

  const allHaveCost = computedLines.every((l) => l.costPrice !== null);
  const costTotal = allHaveCost
    ? round2(computedLines.reduce((sum, l) => sum + l.costPrice * l.quantity, 0))
    : null;

  return {
    lines: computedLines,
    subtotal,
    discountTotal,
    taxableAmount,
    gst,
    grandTotal,
    costTotal,
    appliedOffers,
    rejectedOffers,
    warnings,
    stockErrors,
    errors,
    eligible: errors.length === 0 && stockErrors.length === 0,
  };
}
