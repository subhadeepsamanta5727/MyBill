import { Router } from 'express';
import { z } from 'zod';
import { partyInputSchema } from '../shared/index.js';
import { sessionOpts, withDbTransaction } from '../db/connect.js';
import { requireAuth } from '../middleware/auth.js';
import { AppError } from '../middleware/errorHandler.js';
import { Invoice } from '../models/Invoice.js';
import { Party } from '../models/Party.js';
import { PartyLedger } from '../models/PartyLedger.js';
import { buildPartyLedgerReport } from '../services/reportService.js';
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
      const phones = Array.from(new Set(rows.map((r) => r.phone).filter((p): p is string => Boolean(p))));
      const names = Array.from(new Set(rows.map((r) => r.name)));

      const orConditions: Array<Record<string, unknown>> = [];
      if (phones.length > 0) orConditions.push({ phone: { $in: phones } });
      if (names.length > 0) orConditions.push({ name: { $in: names } });

      const existingParties =
        orConditions.length > 0 ? await Party.find({ $or: orConditions }, null, opts) : [];

      const byPhone = new Map<string, (typeof existingParties)[number]>();
      const byName = new Map<string, (typeof existingParties)[number]>();
      for (const p of existingParties) {
        if (p.phone) byPhone.set(p.phone, p);
        byName.set(p.name, p);
      }

      const bulkUpdateMap = new Map<string, Record<string, unknown>>();
      const stagedNewDocs: Array<Record<string, unknown> & { currentBalancePaise: number }> = [];
      const stagedNewByPhone = new Map<string, Record<string, unknown>>();
      const stagedNewByName = new Map<string, Record<string, unknown>>();
      let created = 0;
      let updated = 0;

      for (const row of rows) {
        const existing = (row.phone ? byPhone.get(row.phone) : undefined) ?? byName.get(row.name);
        if (existing) {
          const updateFields = {
            name: row.name,
            type: row.type,
            phone: row.phone,
            email: row.email,
            address: row.address,
            gstin: row.gstin,
            stateCode: row.stateCode,
          };
          Object.assign(existing, updateFields);
          if (row.phone) byPhone.set(row.phone, existing);
          byName.set(row.name, existing);
          bulkUpdateMap.set(existing._id.toString(), updateFields);
          updated += 1;
          continue;
        }

        const staged =
          (row.phone ? stagedNewByPhone.get(row.phone) : undefined) ?? stagedNewByName.get(row.name);
        if (staged) {
          staged.name = row.name;
          staged.type = row.type;
          staged.phone = row.phone;
          staged.email = row.email;
          staged.address = row.address;
          staged.gstin = row.gstin;
          staged.stateCode = row.stateCode;
          if (row.phone) stagedNewByPhone.set(row.phone, staged);
          stagedNewByName.set(row.name, staged);
          updated += 1;
        } else {
          const doc = { ...row, currentBalancePaise: row.openingBalancePaise };
          stagedNewDocs.push(doc);
          if (row.phone) stagedNewByPhone.set(row.phone, doc);
          stagedNewByName.set(row.name, doc);
          created += 1;
        }
      }

      if (bulkUpdateMap.size > 0) {
        await Party.bulkWrite(
          [...bulkUpdateMap.entries()].map(([id, setFields]) => ({
            updateOne: {
              filter: { _id: id },
              update: { $set: setFields },
            },
          })),
          opts
        );
      }

      if (stagedNewDocs.length > 0) {
        const insertedParties = await Party.insertMany(stagedNewDocs, opts);
        const ledgerEntries = insertedParties
          .filter((party) => party.currentBalancePaise !== 0)
          .map((party) => ({
            partyId: party._id,
            partyName: party.name,
            refType: 'OPENING',
            refId: party._id,
            refNumber: 'TSV-PASTE',
            debitPaise: party.currentBalancePaise > 0 ? party.currentBalancePaise : 0,
            creditPaise: party.currentBalancePaise < 0 ? Math.abs(party.currentBalancePaise) : 0,
            balanceAfterPaise: party.currentBalancePaise,
            note: 'Opening balance via bulk paste',
          }));

        if (ledgerEntries.length > 0) {
          await PartyLedger.insertMany(ledgerEntries, opts);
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

    const partyId = String(req.params.id);
    const [statement, openInvoices] = await Promise.all([
      buildPartyLedgerReport(partyId, {
        fromStr,
        toStr,
        fromDate,
        toDate,
      }),
      Invoice.find({
        partyId,
        invoiceType: { $in: ['SALE', 'PURCHASE'] },
        paymentStatus: { $in: ['UNPAID', 'PARTIAL'] },
      })
        .sort({ invoiceDate: 1 })
        .lean(),
    ]);

    if (!statement) throw new AppError(404, 'Party not found');

    res.json({
      party: statement.party,
      ledger: statement.entries,
      openInvoices,
      summary: statement.summary,
    });
  } catch (err) {
    next(err);
  }
});
