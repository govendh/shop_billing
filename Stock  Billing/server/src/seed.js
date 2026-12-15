import mongoose from 'mongoose';
import { connectDB } from './db.js';
import { Bill } from './models/Bill.js';
import { Product } from './models/Product.js';

const SAMPLE_PRODUCTS = [
  { name: 'Cement 50kg', unit: 'bag', price: 395, costPrice: 330, stock: 45 },
  { name: 'TMT Steel Bar 12mm', unit: 'pcs', price: 620, costPrice: 520, stock: 60 },
  { name: 'PVC Pipe 1 inch (3m)', unit: 'pcs', price: 210, costPrice: 170, stock: 28 },
  { name: 'PVC Elbow 1 inch', unit: 'pcs', price: 22, costPrice: 16, stock: 6 },
  { name: 'Copper Electrical Wire 1.5mm', unit: 'm', price: 24, costPrice: 19, stock: 150 },
  { name: 'Wire Nails 2 inch', unit: 'kg', price: 110, costPrice: 88, stock: 8 },
  { name: 'Wood Screws 1.5 inch', unit: 'box', price: 185, costPrice: 148, stock: 18 },
  { name: 'White Exterior Paint 4L', unit: 'pcs', price: 1250, costPrice: 1020, stock: 5 },
  { name: 'Paint Brush 3 inch', unit: 'pcs', price: 95, costPrice: 72, stock: 22 },
  { name: 'Brass Padlock 50mm', unit: 'pcs', price: 340, costPrice: 275, stock: 7 },
  { name: 'Door Hinge SS 4 inch', unit: 'pcs', price: 75, costPrice: 58, stock: 34 },
  { name: 'Waterproof Plywood 18mm', unit: 'pcs', price: 1850, costPrice: 1520, stock: 4 },
  { name: 'Teflon Thread Seal Tape', unit: 'pcs', price: 25, costPrice: 18, stock: 50 },
  { name: 'Claw Hammer 500g', unit: 'pcs', price: 280, costPrice: 225, stock: 9 },
  { name: 'LED Bulb 9W Cool White', unit: 'pcs', price: 115, costPrice: 90, stock: 40 },
];

async function seed() {
  await connectDB();
  await Product.deleteMany({});
  await Bill.deleteMany({});
  const inserted = await Product.insertMany(SAMPLE_PRODUCTS);
  console.log(`Seeded ${inserted.length} hardware products (cleared existing products and bills).`);
  await mongoose.disconnect();
}

seed().catch(async (err) => {
  console.error('Seed failed:', err);
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});
