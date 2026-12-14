import { Router } from 'express';
import { z } from 'zod';
import { itemInputSchema, roundQty, stockAdjustmentSchema } from '../shared/index.js';
import { sessionOpts, withDbTransaction } from '../db/connect.js';
import { requireAuth } from '../middleware/auth.js';
import { AppError } from '../middleware/errorHandler.js';
import { Category } from '../models/Category.js';
import { Item, type IItem } from '../models/Item.js';
import { StockLedger } from '../models/StockLedger.js';

export const itemRouter = Router();

itemRouter.get('/', requireAuth, async (req, res, next) => {
  try {
    const search = String(req.query.search ?? '').trim();
    const lowStock = req.query.lowStock === 'true';

    const query: Record<string, unknown> = { isActive: true };
    if (search) {
      const rx = new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      query.$or = [{ name: rx }, { category: rx }, { sku: rx }, { barcode: rx }, { hsnCode: rx }];
    }
    if (lowStock) {
      query.$expr = { $lte: ['$currentStockBase', '$lowStockThresholdBase'] };
    }

    const items = await Item.find(query).sort({ name: 1 }).lean();
    res.json(items);
  } catch (err) {
    next(err);
  }
});

itemRouter.post('/', requireAuth, async (req, res, next) => {
  try {
    const dto = itemInputSchema.parse(req.body);
    const created = await withDbTransaction(async (session) => {
      const opts = sessionOpts(session);
      const [item] = await Item.create([{ ...dto, sku: dto.sku.toUpperCase() }], opts);
      if (dto.category) {
        await Category.updateOne(
          { nameLower: dto.category.toLowerCase() },
          { $setOnInsert: { name: dto.category, nameLower: dto.category.toLowerCase() } },
          { upsert: true, ...opts }
        );
      }

      if (item.currentStockBase !== 0) {
        await StockLedger.create(
          [
            {
              itemId: item._id,
              itemName: item.name,
              sku: item.sku,
              refType: 'OPENING',
              refId: item._id,
              refNumber: 'OPENING',
              baseQtyDelta: item.currentStockBase,
              balanceAfterBase: item.currentStockBase,
              unitCostPaise: item.purchasePricePaise,
              note: 'Opening stock balance',
            },
          ],
          opts
        );
      }
      return item;
    });
    res.status(201).json(created);
  } catch (err) {
    next(err);
  }
});

const bulkPatchSchema = z.object({
  updates: z
    .array(
      z.object({
        id: z.string().min(1),
        patch: itemInputSchema.partial(),
      })
    )
    .min(1)
    .max(2000),
});

async function applyItemPatch(
  item: IItem,
  dto: z.infer<ReturnType<typeof itemInputSchema.partial>>,
  opts: ReturnType<typeof sessionOpts>
) {
  const prevStock = item.currentStockBase;
  Object.assign(item, dto);
  if (dto.sku) item.sku = dto.sku.toUpperCase();
  await item.save(opts);

  if (dto.category) {
    await Category.updateOne(
      { nameLower: dto.category.toLowerCase() },
      { $setOnInsert: { name: dto.category, nameLower: dto.category.toLowerCase() } },
      { upsert: true, ...opts }
    );
  }

  if (dto.currentStockBase !== undefined && dto.currentStockBase !== prevStock) {
    const delta = roundQty(item.currentStockBase - prevStock);
    await StockLedger.create(
      [
        {
          itemId: item._id,
          itemName: item.name,
          sku: item.sku,
          refType: 'ADJUSTMENT',
          refId: item._id,
          refNumber: 'GRID-EDIT',
          baseQtyDelta: delta,
          balanceAfterBase: item.currentStockBase,
          unitCostPaise: item.purchasePricePaise,
          note: 'Inline grid stock edit',
        },
      ],
      opts
    );
  }
  return item;
}

itemRouter.patch('/bulk-fields', requireAuth, async (req, res, next) => {
  try {
    const { updates } = bulkPatchSchema.parse(req.body);
    const result = await withDbTransaction(async (session) => {
      const opts = sessionOpts(session);
      const ids = updates.map((u) => u.id);
      const items = await Item.find({ _id: { $in: ids } }, null, opts);
      const byId = new Map(items.map((it) => [it._id.toString(), it]));

      let updatedCount = 0;
      for (const entry of updates) {
        const item = byId.get(entry.id);
        if (!item) continue;
        await applyItemPatch(item, entry.patch, opts);
        updatedCount += 1;
      }
      return { updated: updatedCount };
    });

    res.json(result);
  } catch (err) {
    next(err);
  }
});

itemRouter.patch('/:id', requireAuth, async (req, res, next) => {
  try {
    const partialSchema = itemInputSchema.partial();
    const dto = partialSchema.parse(req.body);

    const updated = await withDbTransaction(async (session) => {
      const opts = sessionOpts(session);
      const item = await Item.findById(req.params.id, null, opts);
      if (!item) throw new AppError(404, 'Item not found');
      return applyItemPatch(item, dto, opts);
    });

    res.json(updated);
  } catch (err) {
    next(err);
  }
});

itemRouter.post('/bulk', requireAuth, async (req, res, next) => {
  try {
    const rows = z.array(itemInputSchema).min(1).parse(req.body.rows ?? req.body);
    const result = await withDbTransaction(async (session) => {
      const opts = sessionOpts(session);
      let created = 0;
      let updated = 0;

      for (const row of rows) {
        const sku = row.sku.toUpperCase();
        const existing = await Item.findOne({ sku }, null, opts);
        if (existing) {
          const prevStock = existing.currentStockBase;
          Object.assign(existing, { ...row, sku });
          await existing.save(opts);
          if (row.currentStockBase !== prevStock) {
            await StockLedger.create(
              [
                {
                  itemId: existing._id,
                  itemName: existing.name,
                  sku: existing.sku,
                  refType: 'ADJUSTMENT',
                  refId: existing._id,
                  refNumber: 'TSV-PASTE',
                  baseQtyDelta: roundQty(existing.currentStockBase - prevStock),
                  balanceAfterBase: existing.currentStockBase,
                  unitCostPaise: existing.purchasePricePaise,
                  note: 'Bulk paste stock update',
                },
              ],
              opts
            );
          }
          updated += 1;
        } else {
          const [item] = await Item.create([{ ...row, sku }], opts);
          if (item.currentStockBase !== 0) {
            await StockLedger.create(
              [
                {
                  itemId: item._id,
                  itemName: item.name,
                  sku: item.sku,
                  refType: 'OPENING',
                  refId: item._id,
                  refNumber: 'TSV-PASTE',
                  baseQtyDelta: item.currentStockBase,
                  balanceAfterBase: item.currentStockBase,
                  unitCostPaise: item.purchasePricePaise,
                  note: 'Opening stock via bulk paste',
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

    const catNames = Array.from(
      new Set(rows.map((r) => r.category?.trim()).filter((c): c is string => Boolean(c)))
    );
    if (catNames.length > 0) {
      await Category.bulkWrite(
        catNames.map((name) => ({
          updateOne: {
            filter: { nameLower: name.toLowerCase() },
            update: { $setOnInsert: { name, nameLower: name.toLowerCase() } },
            upsert: true,
          },
        }))
      );
    }

    res.json(result);
  } catch (err) {
    next(err);
  }
});

itemRouter.post('/adjust-stock', requireAuth, async (req, res, next) => {
  try {
    const dto = stockAdjustmentSchema.parse(req.body);
    const updated = await withDbTransaction(async (session) => {
      const opts = sessionOpts(session);
      const item = await Item.findById(dto.itemId, null, opts);
      if (!item) throw new AppError(404, 'Item not found');

      const nextStock = roundQty(item.currentStockBase + dto.baseQtyDelta);
      item.currentStockBase = nextStock;
      await item.save(opts);

      await StockLedger.create(
        [
          {
            itemId: item._id,
            itemName: item.name,
            sku: item.sku,
            refType: 'ADJUSTMENT',
            refId: item._id,
            refNumber: 'ADJ',
            baseQtyDelta: dto.baseQtyDelta,
            balanceAfterBase: nextStock,
            unitCostPaise: item.purchasePricePaise,
            note: dto.note,
          },
        ],
        opts
      );

      return item;
    });
    res.json(updated);
  } catch (err) {
    next(err);
  }
});

itemRouter.get('/:id/ledger', requireAuth, async (req, res, next) => {
  try {
    const entries = await StockLedger.find({ itemId: req.params.id })
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();
    res.json(entries);
  } catch (err) {
    next(err);
  }
});
