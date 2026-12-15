import express from 'express';
import { AuditLog } from '../models/AuditLog.js';

const router = express.Router();

router.get('/', async (req, res, next) => {
  try {
    const rawLimit = Number(req.query.limit ?? 100);
    const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(Math.floor(rawLimit), 200) : 100;

    const filter = {};
    if (typeof req.query.userId === 'string' && req.query.userId.trim()) {
      filter.userId = req.query.userId.trim();
    }

    const logs = await AuditLog.find(filter)
      .sort({ createdAt: -1 })
      .limit(limit)
      .lean();

    res.json(logs);
  } catch (err) {
    next(err);
  }
});

export default router;
