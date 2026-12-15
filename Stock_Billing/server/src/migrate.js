import mongoose from 'mongoose';
import { config } from './config.js';
import { connectDB } from './db.js';
import { Offer } from './models/Offer.js';
import { Product } from './models/Product.js';
import { User } from './models/User.js';

const SEEDED_COST_PRICES = {
  'Cement 50kg': 330,
  'TMT Steel Bar 12mm': 520,
  'PVC Pipe 1 inch (3m)': 170,
  'PVC Elbow 1 inch': 16,
  'Copper Electrical Wire 1.5mm': 19,
  'Wire Nails 2 inch': 88,
  'Wood Screws 1.5 inch': 148,
  'White Exterior Paint 4L': 1020,
  'Paint Brush 3 inch': 72,
  'Brass Padlock 50mm': 275,
  'Door Hinge SS 4 inch': 58,
  'Waterproof Plywood 18mm': 1520,
  'Teflon Thread Seal Tape': 18,
  'Claw Hammer 500g': 225,
  'LED Bulb 9W Cool White': 90,
};

const SAMPLE_USERS = [
  { userId: 'U001', name: 'user1', phone: '9876543210' },
  { userId: 'U002', name: 'user2', phone: '9876543211' },
];

async function ensureUsers() {
  let createdCount = 0;

  for (const seedUser of SAMPLE_USERS) {
    const existing = await User.findOne({
      $or: [
        { userId: seedUser.userId },
        { name: seedUser.name },
        { phone: seedUser.phone },
      ],
    }).lean();

    if (!existing) {
      await User.create({
        userId: seedUser.userId,
        name: seedUser.name,
        phone: seedUser.phone,
        active: true,
        createdAt: new Date(),
      });
      createdCount += 1;
    }
  }

  return createdCount;
}

async function ensureCostPrices() {
  let updatedCount = 0;

  for (const [name, costPrice] of Object.entries(SEEDED_COST_PRICES)) {
    const res = await Product.updateOne(
      {
        name,
        $or: [{ costPrice: null }, { costPrice: { $exists: false } }],
      },
      { $set: { costPrice } }
    );
    if (res.modifiedCount > 0) {
      updatedCount += 1;
    }
  }

  return updatedCount;
}

async function ensureSampleOffers() {
  const cement = await Product.findOne({ name: 'Cement 50kg' }).lean();
  const creator = await User.findOne({ name: 'user1' }).lean();
  const createdBy = creator
    ? { userId: creator.userId, name: creator.name }
    : { userId: 'U001', name: 'user1' };

  const sampleOffers = [
    ...(cement
      ? [
          {
            name: 'Cement 10+ Bags (5% off)',
            scope: 'item',
            type: 'percent',
            value: Math.min(5, config.maxDiscountPercent),
            productId: cement._id,
            minQuantity: 10,
            minBillAmount: 0,
          },
        ]
      : []),
    {
      name: 'Bulk Qty 10+ (4% off)',
      scope: 'item',
      type: 'percent',
      value: Math.min(4, config.maxDiscountPercent),
      productId: null,
      minQuantity: 10,
      minBillAmount: 0,
    },
    {
      name: 'Orders Above ₹5,000 (3% off)',
      scope: 'bill',
      type: 'percent',
      value: Math.min(3, config.maxDiscountPercent),
      productId: null,
      minQuantity: 0,
      minBillAmount: 5000,
    },
    {
      name: 'Orders Above ₹15,000 (5% off)',
      scope: 'bill',
      type: 'percent',
      value: Math.min(5, config.maxDiscountPercent),
      productId: null,
      minQuantity: 0,
      minBillAmount: 15000,
    },
  ];

  let createdCount = 0;
  for (const spec of sampleOffers) {
    const existing = await Offer.findOne({ name: spec.name }).lean();
    if (!existing) {
      await Offer.create({
        ...spec,
        active: true,
        createdBy,
        createdAt: new Date(),
      });
      createdCount += 1;
    }
  }

  return createdCount;
}

async function migrate() {
  await connectDB();
  const usersAdded = await ensureUsers();
  const productsUpdated = await ensureCostPrices();
  const offersAdded = await ensureSampleOffers();
  console.log(
    `Migration complete: ${usersAdded} user(s) added, ${productsUpdated} product costPrice(s) updated, ${offersAdded} offer(s) added.`
  );
  await mongoose.disconnect();
}

migrate().catch(async (err) => {
  console.error('Migration failed:', err);
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});
