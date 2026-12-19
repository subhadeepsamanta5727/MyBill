import { Router } from 'express';
import { businessPreferencesPatchSchema, businessProfileSchema } from '../shared/index.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { BusinessProfile } from '../models/BusinessProfile.js';
import { Party } from '../models/Party.js';
import {
  getCachedBusinessProfile,
  invalidateBusinessProfileCache,
} from '../services/businessProfileCache.js';

export const businessRouter = Router();

businessRouter.get('/', requireAuth, async (_req, res, next) => {
  try {
    const profile = await getCachedBusinessProfile();
    res.json(profile);
  } catch (err) {
    next(err);
  }
});

businessRouter.put('/', requireAuth, requireRole('ADMIN'), async (req, res, next) => {
  try {
    const dto = businessProfileSchema.parse(req.body);
    const updated = await BusinessProfile.findOneAndUpdate(
      { key: 'DEFAULT' },
      { $set: { ...dto, key: 'DEFAULT' } },
      { new: true, upsert: true }
    ).lean();
    await Party.updateMany(
      { name: /^walk-in cash customer$/i },
      { $set: { stateCode: dto.stateCode } }
    );
    invalidateBusinessProfileCache();
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

businessRouter.patch('/preferences', requireAuth, requireRole('ADMIN'), async (req, res, next) => {
  try {
    const patch = businessPreferencesPatchSchema.parse(req.body);
    const updated = await BusinessProfile.findOneAndUpdate(
      { key: 'DEFAULT' },
      { $set: patch },
      { new: true }
    ).lean();
    invalidateBusinessProfileCache();
    res.json(updated);
  } catch (err) {
    next(err);
  }
});
