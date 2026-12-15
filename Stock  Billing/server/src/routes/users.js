import express from 'express';
import mongoose from 'mongoose';
import { findActiveUserByHeader, requireUser } from '../middleware/requireUser.js';
import { User } from '../models/User.js';
import { recordAudit } from '../utils/audit.js';
import { AppError } from '../utils/validation.js';

const router = express.Router();

async function generateNextUserId() {
  const users = await User.find({}, { userId: 1 }).lean();
  let maxNum = 0;
  for (const u of users) {
    const match = /^U(\d+)$/i.exec(u.userId || '');
    if (match) {
      const n = Number(match[1]);
      if (n > maxNum) maxNum = n;
    }
  }
  return `U${String(maxNum + 1).padStart(3, '0')}`;
}

function validatePhone(rawPhone) {
  const phone = typeof rawPhone === 'string' ? rawPhone.trim() : String(rawPhone ?? '').trim();
  if (!/^\d{10}$/.test(phone)) {
    throw new AppError(400, 'Phone number must be exactly 10 digits');
  }
  return phone;
}

router.get('/', async (req, res, next) => {
  try {
    const includeInactive = req.query.includeInactive === 'true' || req.query.all === 'true';
    const filter = includeInactive ? {} : { active: true };
    const users = await User.find(filter).sort({ userId: 1 }).lean();
    res.json(users);
  } catch (err) {
    next(err);
  }
});

router.post('/', async (req, res, next) => {
  try {
    const headerId = req.header('X-User-Id');
    let actor = null;
    if (headerId && headerId.trim()) {
      actor = await findActiveUserByHeader(headerId);
      if (!actor) {
        return res.status(401).json({ error: 'Select a valid user' });
      }
    }

    const { name, phone } = req.body ?? {};
    if (typeof name !== 'string' || !name.trim()) {
      throw new AppError(400, 'User name is required');
    }
    const cleanPhone = validatePhone(phone);
    const userId = await generateNextUserId();

    const created = await User.create({
      userId,
      name: name.trim(),
      phone: cleanPhone,
      active: true,
      createdAt: new Date(),
    });

    await recordAudit({
      action: 'USER_ADDED',
      entityType: 'user',
      entityId: created._id,
      user: actor || { userId: created.userId, name: created.name },
      details: {
        createdUserId: created.userId,
        name: created.name,
        phone: created.phone,
      },
    });

    res.status(201).json(created);
  } catch (err) {
    if (err?.code === 11000) {
      return next(new AppError(409, 'A user with this phone number or ID already exists'));
    }
    next(err);
  }
});

router.patch('/:id', requireUser, async (req, res, next) => {
  try {
    const { id } = req.params;
    const query = mongoose.isValidObjectId(id) ? { _id: id } : { userId: id };

    const { name, phone, active } = req.body ?? {};
    const updates = {};

    if (name !== undefined) {
      if (typeof name !== 'string' || !name.trim()) {
        throw new AppError(400, 'User name cannot be empty');
      }
      updates.name = name.trim();
    }

    if (phone !== undefined) {
      updates.phone = validatePhone(phone);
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

    const updated = await User.findOneAndUpdate(query, { $set: updates }, { new: true });
    if (!updated) {
      throw new AppError(404, 'User not found');
    }

    await recordAudit({
      action: 'USER_UPDATED',
      entityType: 'user',
      entityId: updated._id,
      user: req.currentUser,
      details: {
        targetUserId: updated.userId,
        updates,
      },
    });

    res.json(updated);
  } catch (err) {
    if (err?.code === 11000) {
      return next(new AppError(409, 'A user with this phone number already exists'));
    }
    next(err);
  }
});

export default router;
