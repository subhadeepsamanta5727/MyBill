import { Router } from 'express';
import { createPaymentSchema } from '../shared/index.js';
import { requireAuth } from '../middleware/auth.js';
import { Payment } from '../models/Payment.js';
import { createPaymentTransactional } from '../services/paymentService.js';
import { parseDateRangeFromQuery } from '../utils/dateRange.js';

export const paymentRouter = Router();

paymentRouter.get('/', requireAuth, async (req, res, next) => {
  try {
    const direction = String(req.query.direction ?? '').trim();
    const search = String(req.query.search ?? '').trim();
    const { fromDate, toDate } = parseDateRangeFromQuery(req.query as Record<string, unknown>);

    const query: Record<string, unknown> = {};
    if (direction === 'IN' || direction === 'OUT') {
      query.direction = direction;
    }
    if (search) {
      const rx = new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      query.$or = [{ paymentNumber: rx }, { partyName: rx }, { referenceNo: rx }];
    }
    if (fromDate || toDate) {
      const range: Record<string, Date> = {};
      if (fromDate) range.$gte = fromDate;
      if (toDate) range.$lte = toDate;
      query.paymentDate = range;
    }

    const payments = await Payment.find(query)
      .sort({ paymentDate: -1, createdAt: -1 })
      .limit(2000)
      .lean();
    res.json(payments);
  } catch (err) {
    next(err);
  }
});

paymentRouter.post('/', requireAuth, async (req, res, next) => {
  try {
    const dto = createPaymentSchema.parse(req.body);
    const payment = await createPaymentTransactional(dto, req.user?.id);
    res.status(201).json(payment);
  } catch (err) {
    next(err);
  }
});
