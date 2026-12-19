import { Router } from 'express';
import {
  createInvoiceSchema,
  createQuickPurchaseSchema,
  createQuickSaleSchema,
} from '../shared/index.js';
import { requireAuth } from '../middleware/auth.js';
import { AppError } from '../middleware/errorHandler.js';
import { Invoice } from '../models/Invoice.js';
import { parseDateRangeFromQuery } from '../utils/dateRange.js';
import {
  convertEstimateToSaleInvoice,
  createInvoiceTransactional,
  createQuickPurchaseTransactional,
  createQuickSaleTransactional,
} from '../services/invoiceService.js';

export const invoiceRouter = Router();

invoiceRouter.get('/', requireAuth, async (req, res, next) => {
  try {
    const type = String(req.query.type ?? '').trim();
    const typesParam = String(req.query.types ?? '').trim();
    const search = String(req.query.search ?? '').trim();
    const status = String(req.query.status ?? '').trim();
    const { fromDate, toDate } = parseDateRangeFromQuery(req.query as Record<string, unknown>);

    const query: Record<string, unknown> = {};
    if (type && ['SALE', 'PURCHASE', 'ESTIMATE', 'CREDIT_NOTE'].includes(type)) {
      query.invoiceType = type;
    } else if (typesParam) {
      const allowed = typesParam
        .split(',')
        .map((t) => t.trim())
        .filter((t) => ['SALE', 'PURCHASE', 'ESTIMATE', 'CREDIT_NOTE'].includes(t));
      if (allowed.length > 0) {
        query.invoiceType = { $in: allowed };
      }
    }
    if (status && ['UNPAID', 'PARTIAL', 'PAID', 'CONVERTED'].includes(status)) {
      query.paymentStatus = status;
    }
    if (search) {
      const rx = new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      query.$or = [
        { invoiceNumber: rx },
        { challanNumber: rx },
        { 'customerSnapshot.name': rx },
        { 'lines.serialNumber': rx },
      ];
    }
    if (fromDate || toDate) {
      const range: Record<string, Date> = {};
      if (fromDate) range.$gte = fromDate;
      if (toDate) range.$lte = toDate;
      query.invoiceDate = range;
    }

    const rawLimit = Number(req.query.limit);
    const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(Math.floor(rawLimit), 2000) : 2000;
    const rawPage = req.query.page !== undefined ? Number(req.query.page) : undefined;
    const projection = {
      'sellerSnapshot.logoDataUrl': 0,
      'sellerSnapshot.signatureDataUrl': 0,
      customerSignatureDataUrl: 0,
    };

    if (rawPage !== undefined && Number.isFinite(rawPage) && rawPage >= 1) {
      const page = Math.floor(rawPage);
      const skip = (page - 1) * limit;
      const [items, total] = await Promise.all([
        Invoice.find(query)
          .select(projection)
          .sort({ invoiceDate: -1, createdAt: -1 })
          .skip(skip)
          .limit(limit)
          .lean(),
        Invoice.countDocuments(query),
      ]);
      res.json({ items, total, page, limit });
      return;
    }

    const invoices = await Invoice.find(query)
      .select(projection)
      .sort({ invoiceDate: -1, createdAt: -1 })
      .limit(limit)
      .lean();
    res.json(invoices);
  } catch (err) {
    next(err);
  }
});

invoiceRouter.get('/:id', requireAuth, async (req, res, next) => {
  try {
    const inv = await Invoice.findById(req.params.id).lean();
    if (!inv) throw new AppError(404, 'Invoice not found');
    res.json(inv);
  } catch (err) {
    next(err);
  }
});

invoiceRouter.post('/', requireAuth, async (req, res, next) => {
  try {
    const dto = createInvoiceSchema.parse(req.body);
    const created = await createInvoiceTransactional(dto, req.user?.id);
    res.status(201).json(created);
  } catch (err) {
    next(err);
  }
});

invoiceRouter.post('/quick-sale', requireAuth, async (req, res, next) => {
  try {
    const dto = createQuickSaleSchema.parse(req.body);
    const created = await createQuickSaleTransactional(dto, req.user?.id);
    res.status(201).json(created);
  } catch (err) {
    next(err);
  }
});

invoiceRouter.post('/quick-purchase', requireAuth, async (req, res, next) => {
  try {
    const dto = createQuickPurchaseSchema.parse(req.body);
    const created = await createQuickPurchaseTransactional(dto, req.user?.id);
    res.status(201).json(created);
  } catch (err) {
    next(err);
  }
});

invoiceRouter.post('/:id/convert-to-invoice', requireAuth, async (req, res, next) => {
  try {
    const created = await convertEstimateToSaleInvoice(String(req.params.id), req.user?.id);
    res.status(201).json(created);
  } catch (err) {
    next(err);
  }
});
