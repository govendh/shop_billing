import cors from 'cors';
import express from 'express';
import { config } from './config.js';
import auditRouter from './routes/audit.js';
import billsRouter from './routes/bills.js';
import offersRouter from './routes/offers.js';
import productsRouter from './routes/products.js';
import reportsRouter from './routes/reports.js';
import usersRouter from './routes/users.js';

export function createApp() {
  const app = express();

  const allowedOrigins = config.clientOrigin
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  app.use(
    cors({
      origin: allowedOrigins.includes('*') ? '*' : allowedOrigins,
    })
  );
  app.use(express.json());

  app.get('/api/health', (req, res) => {
    res.json({
      status: 'ok',
      gstRate: config.gstRate,
      lowStockThreshold: config.lowStockThreshold,
      maxDiscountPercent: config.maxDiscountPercent,
      minMarginPercent: config.minMarginPercent,
      noCostMaxDiscountPercent: config.noCostMaxDiscountPercent,
    });
  });

  app.use('/api/users', usersRouter);
  app.use('/api/products', productsRouter);
  app.use('/api/offers', offersRouter);
  app.use('/api/bills', billsRouter);
  app.use('/api/reports', reportsRouter);
  app.use('/api/audit', auditRouter);

  app.use((req, res) => {
    res.status(404).json({ error: `Route not found: ${req.method} ${req.originalUrl}` });
  });

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (err?.type === 'entity.parse.failed') {
      return res.status(400).json({ error: 'Invalid JSON request body' });
    }
    if (err?.isAppError) {
      return res.status(err.statusCode).json({ error: err.message });
    }
    if (err?.name === 'ValidationError') {
      const firstMsg = Object.values(err.errors || {})[0]?.message || 'Validation error';
      return res.status(400).json({ error: firstMsg });
    }
    console.error('Unhandled error:', err);
    res.status(500).json({ error: err?.message || 'Internal server error' });
  });

  return app;
}
