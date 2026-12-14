import { Router } from 'express';
import { Types } from 'mongoose';
import { expenseInputSchema } from '../shared/index.js';
import { sessionOpts, withDbTransaction } from '../db/connect.js';
import { requireAuth } from '../middleware/auth.js';
import { AppError } from '../middleware/errorHandler.js';
import { BusinessProfile } from '../models/BusinessProfile.js';
import { Expense } from '../models/Expense.js';
import { parseDateRangeFromQuery } from '../utils/dateRange.js';

export const expenseRouter = Router();

expenseRouter.get('/', requireAuth, async (req, res, next) => {
  try {
    const category = String(req.query.category ?? '').trim();
    const search = String(req.query.search ?? '').trim();
    const { fromDate, toDate } = parseDateRangeFromQuery(req.query as Record<string, unknown>);

    const query: Record<string, unknown> = {};
    if (category) query.category = category;
    if (search) {
      const rx = new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      query.$or = [{ title: rx }, { vendorName: rx }, { expenseNumber: rx }];
    }
    if (fromDate || toDate) {
      const range: Record<string, Date> = {};
      if (fromDate) range.$gte = fromDate;
      if (toDate) range.$lte = toDate;
      query.expenseDate = range;
    }

    const expenses = await Expense.find(query)
      .sort({ expenseDate: -1, createdAt: -1 })
      .limit(2000)
      .lean();
    res.json(expenses);
  } catch (err) {
    next(err);
  }
});

expenseRouter.post('/', requireAuth, async (req, res, next) => {
  try {
    const dto = expenseInputSchema.parse(req.body);
    const created = await withDbTransaction(async (session) => {
      const opts = sessionOpts(session);
      const profile = await BusinessProfile.findOneAndUpdate(
        { key: 'DEFAULT' },
        { $inc: { nextExpenseSeq: 1 } },
        { new: false, ...opts }
      );
      const prefix = profile?.expensePrefix ?? 'EXP-';
      const seq = profile?.nextExpenseSeq ?? 1;
      const expenseNumber = `${prefix}${String(seq).padStart(5, '0')}`.slice(0, 16);

      const [doc] = await Expense.create(
        [
          {
            ...dto,
            expenseNumber,
            expenseDate: dto.expenseDate ? new Date(dto.expenseDate) : new Date(),
            createdBy: req.user?.id ? new Types.ObjectId(req.user.id) : undefined,
          },
        ],
        opts
      );
      return doc;
    });
    res.status(201).json(created);
  } catch (err) {
    next(err);
  }
});

expenseRouter.delete('/:id', requireAuth, async (req, res, next) => {
  try {
    const deleted = await Expense.findByIdAndDelete(req.params.id).lean();
    if (!deleted) throw new AppError(404, 'Expense not found');
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});
