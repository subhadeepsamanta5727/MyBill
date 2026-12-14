import { Router } from 'express';
import { z } from 'zod';
import { partyInputSchema } from '../shared/index.js';
import { sessionOpts, withDbTransaction } from '../db/connect.js';
import { requireAuth } from '../middleware/auth.js';
import { AppError } from '../middleware/errorHandler.js';
import { Invoice } from '../models/Invoice.js';
import { Party } from '../models/Party.js';
import { PartyLedger } from '../models/PartyLedger.js';
import { parseDateRangeFromQuery } from '../utils/dateRange.js';

export const partyRouter = Router();

partyRouter.get('/', requireAuth, async (req, res, next) => {
  try {
    const search = String(req.query.search ?? '').trim();
    const type = String(req.query.type ?? '').trim();

    const query: Record<string, unknown> = {};
    if (search) {
      const rx = new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      query.$or = [{ name: rx }, { phone: rx }, { gstin: rx }];
    }
    if (type && ['CUSTOMER', 'SUPPLIER', 'BOTH'].includes(type)) {
      query.type = { $in: [type, 'BOTH'] };
    }

    const parties = await Party.find(query).sort({ name: 1 }).lean();
    res.json(parties);
  } catch (err) {
    next(err);
  }
});

partyRouter.post('/', requireAuth, async (req, res, next) => {
  try {
    const dto = partyInputSchema.parse(req.body);
    const created = await withDbTransaction(async (session) => {
      const opts = sessionOpts(session);
      const [party] = await Party.create(
        [{ ...dto, currentBalancePaise: dto.openingBalancePaise }],
        opts
      );

      if (dto.openingBalancePaise !== 0) {
        await PartyLedger.create(
          [
            {
              partyId: party._id,
              partyName: party.name,
              refType: 'OPENING',
              refId: party._id,
              refNumber: 'OPENING',
              debitPaise: dto.openingBalancePaise > 0 ? dto.openingBalancePaise : 0,
              creditPaise: dto.openingBalancePaise < 0 ? Math.abs(dto.openingBalancePaise) : 0,
              balanceAfterPaise: dto.openingBalancePaise,
              note: 'Opening party balance',
            },
          ],
          opts
        );
      }
      return party;
    });

    res.status(201).json(created);
  } catch (err) {
    next(err);
  }
});

partyRouter.patch('/:id', requireAuth, async (req, res, next) => {
  try {
    const dto = partyInputSchema.partial().parse(req.body);
    const updated = await Party.findByIdAndUpdate(
      req.params.id,
      { $set: dto },
      { new: true }
    ).lean();
    if (!updated) throw new AppError(404, 'Party not found');
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

partyRouter.post('/bulk', requireAuth, async (req, res, next) => {
  try {
    const rows = z.array(partyInputSchema).min(1).parse(req.body.rows ?? req.body);
    const result = await withDbTransaction(async (session) => {
      const opts = sessionOpts(session);
      let created = 0;
      let updated = 0;

      for (const row of rows) {
        const matchQuery = row.phone
          ? { $or: [{ phone: row.phone }, { name: row.name }] }
          : { name: row.name };
        const existing = await Party.findOne(matchQuery, null, opts);
        if (existing) {
          existing.name = row.name;
          existing.type = row.type;
          existing.phone = row.phone;
          existing.email = row.email;
          existing.address = row.address;
          existing.gstin = row.gstin;
          existing.stateCode = row.stateCode;
          await existing.save(opts);
          updated += 1;
        } else {
          const [party] = await Party.create(
            [{ ...row, currentBalancePaise: row.openingBalancePaise }],
            opts
          );
          if (row.openingBalancePaise !== 0) {
            await PartyLedger.create(
              [
                {
                  partyId: party._id,
                  partyName: party.name,
                  refType: 'OPENING',
                  refId: party._id,
                  refNumber: 'TSV-PASTE',
                  debitPaise: row.openingBalancePaise > 0 ? row.openingBalancePaise : 0,
                  creditPaise: row.openingBalancePaise < 0 ? Math.abs(row.openingBalancePaise) : 0,
                  balanceAfterPaise: row.openingBalancePaise,
                  note: 'Opening balance via bulk paste',
                },
              ],
              opts
            );
          }
          created += 1;
        }
      }
      return { created, updated };
    });

    res.json(result);
  } catch (err) {
    next(err);
  }
});

partyRouter.get('/:id/ledger', requireAuth, async (req, res, next) => {
  try {
    const { fromStr, toStr, fromDate, toDate } = parseDateRangeFromQuery(
      req.query as Record<string, unknown>
    );

    const party = await Party.findById(req.params.id).lean();
    if (!party) throw new AppError(404, 'Party not found');

    const ledgerQuery: Record<string, unknown> = { partyId: party._id };
    if (fromDate || toDate) {
      const range: Record<string, Date> = {};
      if (fromDate) range.$gte = fromDate;
      if (toDate) range.$lte = toDate;
      ledgerQuery.createdAt = range;
    }

    const limitCount = fromDate || toDate ? 5000 : 150;

    const [rawLedgerDesc, priorEntry, openInvoices] = await Promise.all([
      PartyLedger.find(ledgerQuery).sort({ createdAt: -1, _id: -1 }).limit(limitCount).lean(),
      fromDate
        ? PartyLedger.findOne({ partyId: party._id, createdAt: { $lt: fromDate } })
            .sort({ createdAt: -1, _id: -1 })
            .lean()
        : Promise.resolve(null),
      Invoice.find({
        partyId: req.params.id,
        invoiceType: { $in: ['SALE', 'PURCHASE'] },
        paymentStatus: { $in: ['UNPAID', 'PARTIAL'] },
      })
        .sort({ invoiceDate: 1 })
        .lean(),
    ]);

    // Chronological order (oldest to newest)
    const ledger = [...rawLedgerDesc].reverse();

    const openingBalancePaise = fromDate ? (priorEntry?.balanceAfterPaise ?? 0) : 0;
    const totalDebitPaise = ledger.reduce((sum, row) => sum + row.debitPaise, 0);
    const totalCreditPaise = ledger.reduce((sum, row) => sum + row.creditPaise, 0);
    const closingBalancePaise =
      ledger.length > 0
        ? ledger[ledger.length - 1].balanceAfterPaise
        : fromDate || toDate
          ? openingBalancePaise
          : party.currentBalancePaise;

    res.json({
      party,
      ledger,
      openInvoices,
      summary: {
        openingBalancePaise,
        totalDebitPaise,
        totalCreditPaise,
        closingBalancePaise,
        from: fromStr ?? null,
        to: toStr ?? null,
      },
    });
  } catch (err) {
    next(err);
  }
});
