import mongoose from 'mongoose';
import { User } from '../models/User.js';

export async function findActiveUserByHeader(headerValue) {
  const val = typeof headerValue === 'string' ? headerValue.trim() : '';
  if (!val) return null;

  const query = mongoose.isValidObjectId(val)
    ? { $or: [{ userId: val }, { _id: val }], active: true }
    : { userId: val, active: true };

  return User.findOne(query).lean();
}

export async function requireUser(req, res, next) {
  try {
    const user = await findActiveUserByHeader(req.header('X-User-Id'));
    if (!user) {
      return res.status(401).json({ error: 'Select a valid user' });
    }
    req.currentUser = {
      _id: user._id,
      userId: user.userId,
      name: user.name,
    };
    next();
  } catch (err) {
    next(err);
  }
}
