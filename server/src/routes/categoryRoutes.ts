import { Router } from 'express';
import { categoryInputSchema } from '../shared/index.js';
import { sessionOpts, withDbTransaction } from '../db/connect.js';
import { requireAuth } from '../middleware/auth.js';
import { AppError } from '../middleware/errorHandler.js';
import { Category } from '../models/Category.js';
import { Item } from '../models/Item.js';

export const categoryRouter = Router();

categoryRouter.get('/', requireAuth, async (_req, res, next) => {
  try {
    const [categories, itemCategories] = await Promise.all([
      Category.find({}).sort({ name: 1 }).lean(),
      Item.distinct('category', { isActive: true, category: { $nin: ['', null] } }),
    ]);

    const seen = new Set(categories.map((c) => c.nameLower));
    const missing = (itemCategories as string[])
      .map((name) => name.trim())
      .filter((name) => name.length > 0 && !seen.has(name.toLowerCase()));

    if (missing.length > 0) {
      await Category.bulkWrite(
        missing.map((name) => ({
          updateOne: {
            filter: { nameLower: name.toLowerCase() },
            update: { $setOnInsert: { name, nameLower: name.toLowerCase() } },
            upsert: true,
          },
        }))
      );
      const refreshed = await Category.find({}).sort({ name: 1 }).lean();
      res.json(refreshed);
      return;
    }

    res.json(categories);
  } catch (err) {
    next(err);
  }
});

categoryRouter.post('/', requireAuth, async (req, res, next) => {
  try {
    const dto = categoryInputSchema.parse(req.body);
    const nameLower = dto.name.toLowerCase();
    const existing = await Category.findOne({ nameLower }).lean();
    if (existing) {
      throw new AppError(409, `Category "${existing.name}" already exists`);
    }
    const created = await Category.create({ name: dto.name, nameLower });
    res.status(201).json(created);
  } catch (err) {
    next(err);
  }
});

categoryRouter.delete('/:id', requireAuth, async (req, res, next) => {
  try {
    const deleted = await withDbTransaction(async (session) => {
      const opts = sessionOpts(session);
      const cat = await Category.findByIdAndDelete(req.params.id, opts);
      if (!cat) throw new AppError(404, 'Category not found');

      await Item.updateMany(
        { category: cat.name },
        { $set: { category: '' } },
        opts
      );
      return cat;
    });
    res.json({ deletedId: deleted._id, name: deleted.name });
  } catch (err) {
    next(err);
  }
});
