import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.resolve(__dirname, '../.env') });

function requireEnv(name) {
  const value = process.env[name];
  if (!value || !value.trim()) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value.trim();
}

function parseNumberEnv(name, fallback) {
  const raw = process.env[name];
  if (raw === undefined || raw === '') {
    return fallback;
  }
  const num = Number(raw);
  if (!Number.isFinite(num)) {
    throw new Error(`Environment variable ${name} must be a valid number`);
  }
  return num;
}

export const config = {
  mongodbUri: requireEnv('MONGODB_URI'),
  port: parseNumberEnv('PORT', 5000),
  gstRate: parseNumberEnv('GST_RATE', 18),
  lowStockThreshold: parseNumberEnv('LOW_STOCK_THRESHOLD', 10),
  clientOrigin: process.env.CLIENT_ORIGIN ? process.env.CLIENT_ORIGIN.trim() : '*',
  maxDiscountPercent: parseNumberEnv('MAX_DISCOUNT_PERCENT', 10),
  minMarginPercent: parseNumberEnv('MIN_MARGIN_PERCENT', 8),
  noCostMaxDiscountPercent: parseNumberEnv('NO_COST_MAX_DISCOUNT_PERCENT', 3),
};
