import { Types } from 'mongoose';
import { BusinessProfile } from '../models/BusinessProfile.js';
import { Expense } from '../models/Expense.js';
import { Invoice } from '../models/Invoice.js';
import { Item } from '../models/Item.js';
import { Party } from '../models/Party.js';
import { PartyLedger } from '../models/PartyLedger.js';
import { Payment } from '../models/Payment.js';
import { parseLocalDateBoundary } from '../utils/dateRange.js';
import { getCachedBusinessProfile } from './businessProfileCache.js';

function buildDateFilter(from?: string, to?: string, tzOffsetMinutes?: number) {
  if (!from && !to) return undefined;
  const range: Record<string, Date> = {};
  const fromDate = parseLocalDateBoundary(from, false, tzOffsetMinutes);
  const toDate = parseLocalDateBoundary(to, true, tzOffsetMinutes);
  if (fromDate) range.$gte = fromDate;
  if (toDate) range.$lte = toDate;
  return range;
}

export async function getDashboardSummary() {
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);

  const profile = await getCachedBusinessProfile();
  const stockEnabled = (profile?.enableStockHandling as boolean | undefined) ?? true;

  const [
    todaySalesAgg,
    todayExpensesAgg,
    receivablesAgg,
    payablesAgg,
    lowStockCount,
    recentInvoices,
    lowStockItems,
    stockValuationAgg,
  ] = await Promise.all([
    Invoice.aggregate([
      { $match: { invoiceType: 'SALE', invoiceDate: { $gte: startOfToday } } },
      {
        $group: {
          _id: null,
          totalPaise: { $sum: '$grandTotalPaise' },
          count: { $sum: 1 },
        },
      },
    ]),
    Expense.aggregate([
      { $match: { expenseDate: { $gte: startOfToday } } },
      { $group: { _id: null, totalPaise: { $sum: '$amountPaise' } } },
    ]),
    Party.aggregate([
      { $match: { currentBalancePaise: { $gt: 0 } } },
      { $group: { _id: null, totalPaise: { $sum: '$currentBalancePaise' } } },
    ]),
    Party.aggregate([
      { $match: { currentBalancePaise: { $lt: 0 } } },
      { $group: { _id: null, totalPaise: { $sum: '$currentBalancePaise' } } },
    ]),
    stockEnabled
      ? Item.countDocuments({
          isActive: true,
          $expr: { $lte: ['$currentStockBase', '$lowStockThresholdBase'] },
        })
      : Promise.resolve(0),
    Invoice.find()
      .select({ 'sellerSnapshot.logoDataUrl': 0, 'sellerSnapshot.signatureDataUrl': 0 })
      .sort({ invoiceDate: -1, createdAt: -1 })
      .limit(8)
      .lean(),
    stockEnabled
      ? Item.find({
          isActive: true,
          $expr: { $lte: ['$currentStockBase', '$lowStockThresholdBase'] },
        })
          .sort({ currentStockBase: 1 })
          .limit(8)
          .lean()
      : Promise.resolve([]),
    stockEnabled
      ? Item.aggregate([
          { $match: { isActive: true, currentStockBase: { $gt: 0 } } },
          {
            $group: {
              _id: null,
              totalPaise: {
                $sum: {
                  $round: [{ $multiply: ['$currentStockBase', '$purchasePricePaise'] }, 0],
                },
              },
            },
          },
        ])
      : Promise.resolve([]),
  ]);

  const stockValuationPaise = stockEnabled ? (stockValuationAgg[0]?.totalPaise ?? 0) : 0;

  return {
    todaySalesPaise: todaySalesAgg[0]?.totalPaise ?? 0,
    todayInvoiceCount: todaySalesAgg[0]?.count ?? 0,
    todayExpensesPaise: todayExpensesAgg[0]?.totalPaise ?? 0,
    totalReceivablePaise: receivablesAgg[0]?.totalPaise ?? 0,
    totalPayablePaise: Math.abs(payablesAgg[0]?.totalPaise ?? 0),
    lowStockCount,
    stockValuationPaise,
    recentInvoices,
    lowStockItems,
  };
}

export async function getDayBookReport(from?: string, to?: string, tzOffsetMinutes?: number) {
  const dateFilter = buildDateFilter(from, to, tzOffsetMinutes);
  const invMatch = dateFilter ? { invoiceDate: dateFilter } : {};
  const payMatch = dateFilter ? { paymentDate: dateFilter } : {};
  const expMatch = dateFilter ? { expenseDate: dateFilter } : {};

  const [invoices, payments, expenses] = await Promise.all([
    Invoice.find(invMatch).sort({ invoiceDate: -1, createdAt: -1 }).lean(),
    Payment.find(payMatch).sort({ paymentDate: -1, createdAt: -1 }).lean(),
    Expense.find(expMatch).sort({ expenseDate: -1, createdAt: -1 }).lean(),
  ]);

  const entries = [
    ...invoices.map((inv) => ({
      id: inv._id.toString(),
      date: inv.invoiceDate,
      docNumber: inv.invoiceNumber,
      type: inv.invoiceType,
      partyName: inv.customerSnapshot.name,
      mode: inv.paymentMode,
      debitPaise: inv.invoiceType === 'SALE' ? inv.grandTotalPaise : 0,
      creditPaise:
        inv.invoiceType === 'PURCHASE' || inv.invoiceType === 'CREDIT_NOTE'
          ? inv.grandTotalPaise
          : 0,
      amountPaise: inv.grandTotalPaise,
      status: inv.paymentStatus,
    })),
    ...payments.map((pay) => ({
      id: pay._id.toString(),
      date: pay.paymentDate,
      docNumber: pay.paymentNumber,
      type: pay.direction === 'IN' ? 'PAYMENT_IN' : 'PAYMENT_OUT',
      partyName: pay.partyName,
      mode: pay.mode,
      debitPaise: pay.direction === 'OUT' ? pay.amountPaise : 0,
      creditPaise: pay.direction === 'IN' ? pay.amountPaise : 0,
      amountPaise: pay.amountPaise,
      status: 'SETTLED',
    })),
    ...expenses.map((exp) => ({
      id: exp._id.toString(),
      date: exp.expenseDate,
      docNumber: exp.expenseNumber,
      type: `EXPENSE (${exp.category})`,
      partyName: exp.vendorName || exp.title,
      mode: exp.paymentMode,
      debitPaise: exp.amountPaise,
      creditPaise: 0,
      amountPaise: exp.amountPaise,
      status: 'PAID',
    })),
  ].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

  const totals = entries.reduce(
    (acc, e) => {
      if (e.type === 'SALE') acc.salesPaise += e.amountPaise;
      if (e.type === 'PURCHASE') acc.purchasesPaise += e.amountPaise;
      if (e.type === 'PAYMENT_IN') acc.moneyInPaise += e.amountPaise;
      if (e.type === 'PAYMENT_OUT') acc.moneyOutPaise += e.amountPaise;
      if (e.type.startsWith('EXPENSE')) acc.expensesPaise += e.amountPaise;
      return acc;
    },
    {
      salesPaise: 0,
      purchasesPaise: 0,
      moneyInPaise: 0,
      moneyOutPaise: 0,
      expensesPaise: 0,
      paymentLeftDuePaise: 0,
      payableDuePaise: 0,
      cashInHandPaise: 0,
    }
  );

  for (const inv of invoices) {
    if (inv.invoiceType === 'SALE') {
      totals.paymentLeftDuePaise += inv.balanceDuePaise;
    } else if (inv.invoiceType === 'PURCHASE') {
      totals.payableDuePaise += inv.balanceDuePaise;
    }
  }

  totals.cashInHandPaise =
    totals.moneyInPaise -
    totals.moneyOutPaise -
    totals.expensesPaise;

  return { entries, totals };
}

export async function buildPartyLedgerReport(
  partyId: string,
  opts: {
    fromStr?: string;
    toStr?: string;
    fromDate?: Date;
    toDate?: Date;
    limitCount?: number;
  } = {}
) {
  const party = await Party.findById(partyId).lean();
  if (!party) return null;

  const { fromStr, toStr, fromDate, toDate, limitCount = 5000 } = opts;
  const query: Record<string, unknown> = { partyId: party._id };
  if (fromDate || toDate) {
    const range: Record<string, Date> = {};
    if (fromDate) range.$gte = fromDate;
    if (toDate) range.$lte = toDate;
    query.createdAt = range;
  }

  const [rawLedgerDesc, priorAtFrom] = await Promise.all([
    PartyLedger.find(query).sort({ createdAt: -1, _id: -1 }).limit(limitCount).lean(),
    fromDate
      ? PartyLedger.findOne({ partyId: party._id, createdAt: { $lt: fromDate } })
          .sort({ createdAt: -1, _id: -1 })
          .lean()
      : Promise.resolve(null),
  ]);

  // Chronological order (oldest to newest)
  let ledger = [...rawLedgerDesc].reverse();
  let openingBalancePaise = priorAtFrom ? priorAtFrom.balanceAfterPaise : 0;

  if (!priorAtFrom) {
    // If truncated by limitCount on unfiltered fetch, resolve balance just before oldest shown row
    if (!fromDate && rawLedgerDesc.length === limitCount && ledger.length > 0) {
      const oldest = ledger[0];
      const priorBeforeOldest = await PartyLedger.findOne({
        partyId: party._id,
        $or: [
          { createdAt: { $lt: oldest.createdAt } },
          { createdAt: oldest.createdAt, _id: { $lt: oldest._id } },
        ],
      })
        .sort({ createdAt: -1, _id: -1 })
        .lean();
      if (priorBeforeOldest) {
        openingBalancePaise = priorBeforeOldest.balanceAfterPaise;
      } else if (oldest.refType === 'OPENING') {
        openingBalancePaise = oldest.balanceAfterPaise;
        ledger = ledger.slice(1);
      }
    } else if (ledger.length > 0 && ledger[0].refType === 'OPENING') {
      // Initial opening balance entry becomes the Opening B/F row rather than a period debit/credit
      openingBalancePaise = ledger[0].balanceAfterPaise;
      ledger = ledger.slice(1);
    } else if (ledger.length === 0 && !fromDate && !toDate) {
      openingBalancePaise = party.openingBalancePaise ?? 0;
    }
  }

  const totalDebitPaise = ledger.reduce((sum, row) => sum + row.debitPaise, 0);
  const totalCreditPaise = ledger.reduce((sum, row) => sum + row.creditPaise, 0);
  const closingBalancePaise =
    ledger.length > 0
      ? ledger[ledger.length - 1].balanceAfterPaise
      : fromDate || toDate
        ? openingBalancePaise
        : party.currentBalancePaise;

  return {
    party,
    entries: ledger,
    summary: {
      openingBalancePaise,
      totalDebitPaise,
      totalCreditPaise,
      closingBalancePaise,
      from: fromStr ?? null,
      to: toStr ?? null,
    },
  };
}

export async function getPartyStatementReport(
  partyId: string,
  from?: string,
  to?: string,
  tzOffsetMinutes?: number
) {
  const fromDate = parseLocalDateBoundary(from, false, tzOffsetMinutes);
  const toDate = parseLocalDateBoundary(to, true, tzOffsetMinutes);
  return buildPartyLedgerReport(partyId, {
    fromStr: from,
    toStr: to,
    fromDate,
    toDate,
  });
}

export async function getStockSummaryReport() {
  const items = await Item.find({ isActive: true })
    .select(
      'name sku hsnCode baseUnit secondaryUnit conversionFactor currentStockBase lowStockThresholdBase purchasePricePaise salePricePaise'
    )
    .sort({ name: 1 })
    .lean();
  const rows = items.map((item) => {
    const stockValuePaise = Math.round(Math.max(0, item.currentStockBase) * item.purchasePricePaise);
    const retailValuePaise = Math.round(Math.max(0, item.currentStockBase) * item.salePricePaise);
    const isLowStock = item.currentStockBase <= item.lowStockThresholdBase;
    return {
      _id: item._id,
      name: item.name,
      sku: item.sku,
      hsnCode: item.hsnCode,
      baseUnit: item.baseUnit,
      secondaryUnit: item.secondaryUnit,
      conversionFactor: item.conversionFactor,
      currentStockBase: item.currentStockBase,
      lowStockThresholdBase: item.lowStockThresholdBase,
      isLowStock,
      purchasePricePaise: item.purchasePricePaise,
      salePricePaise: item.salePricePaise,
      stockValuePaise,
      retailValuePaise,
    };
  });

  const totals = rows.reduce(
    (acc, r) => {
      acc.totalStockValuePaise += r.stockValuePaise;
      acc.totalRetailValuePaise += r.retailValuePaise;
      if (r.isLowStock) acc.lowStockCount += 1;
      return acc;
    },
    { totalStockValuePaise: 0, totalRetailValuePaise: 0, lowStockCount: 0 }
  );

  return { rows, totals };
}

export async function getItemProfitReport(
  from?: string,
  to?: string,
  tzOffsetMinutes?: number
) {
  const dateFilter = buildDateFilter(from, to, tzOffsetMinutes);
  const match: Record<string, unknown> = { invoiceType: { $in: ['SALE', 'CREDIT_NOTE'] } };
  if (dateFilter) match.invoiceDate = dateFilter;

  const aggregated = await Invoice.aggregate<{
    _id: Types.ObjectId;
    itemName: string;
    sku: string;
    soldQtyBase: number;
    returnedQtyBase: number;
    netQtyBase: number;
    revenueTaxablePaise: number;
    cogsPaise: number;
  }>([
    { $match: match },
    { $unwind: '$lines' },
    { $match: { 'lines.itemId': { $ne: null } } },
    {
      $project: {
        itemId: '$lines.itemId',
        itemName: '$lines.itemName',
        sku: '$lines.sku',
        sign: { $cond: [{ $eq: ['$invoiceType', 'CREDIT_NOTE'] }, -1, 1] },
        baseQty: '$lines.baseQty',
        taxableValuePaise: '$lines.taxableValuePaise',
        lineCogsPaise: {
          $round: [
            { $multiply: ['$lines.baseQty', { $ifNull: ['$lines.purchaseCostPaise', 0] }] },
            0,
          ],
        },
      },
    },
    {
      $group: {
        _id: '$itemId',
        itemName: { $first: '$itemName' },
        sku: { $first: '$sku' },
        soldQtyBase: { $sum: { $cond: [{ $eq: ['$sign', 1] }, '$baseQty', 0] } },
        returnedQtyBase: { $sum: { $cond: [{ $eq: ['$sign', -1] }, '$baseQty', 0] } },
        netQtyBase: { $sum: { $multiply: ['$baseQty', '$sign'] } },
        revenueTaxablePaise: { $sum: { $multiply: ['$taxableValuePaise', '$sign'] } },
        cogsPaise: { $sum: { $multiply: ['$lineCogsPaise', '$sign'] } },
      },
    },
  ]);

  const rows = aggregated.map((r) => {
    const grossProfitPaise = r.revenueTaxablePaise - r.cogsPaise;
    return {
      itemId: r._id.toString(),
      itemName: r.itemName,
      sku: r.sku,
      soldQtyBase: r.soldQtyBase,
      returnedQtyBase: r.returnedQtyBase,
      netQtyBase: r.netQtyBase,
      revenueTaxablePaise: r.revenueTaxablePaise,
      cogsPaise: r.cogsPaise,
      grossProfitPaise,
      marginPercent:
        r.revenueTaxablePaise > 0
          ? Math.round((grossProfitPaise / r.revenueTaxablePaise) * 10000) / 100
          : 0,
    };
  });

  const totals = rows.reduce(
    (acc, r) => {
      acc.revenueTaxablePaise += r.revenueTaxablePaise;
      acc.cogsPaise += r.cogsPaise;
      acc.grossProfitPaise += r.grossProfitPaise;
      return acc;
    },
    { revenueTaxablePaise: 0, cogsPaise: 0, grossProfitPaise: 0 }
  );

  return { rows, totals };
}

export async function getGstReport(from?: string, to?: string, tzOffsetMinutes?: number) {
  const dateFilter = buildDateFilter(from, to, tzOffsetMinutes);
  const match: Record<string, unknown> = {
    invoiceType: { $in: ['SALE', 'PURCHASE', 'CREDIT_NOTE'] },
  };
  if (dateFilter) match.invoiceDate = dateFilter;

  const invoices = await Invoice.find(match)
    .select({
      'sellerSnapshot.logoDataUrl': 0,
      'sellerSnapshot.signatureDataUrl': 0,
      customerSignatureDataUrl: 0,
    })
    .sort({ invoiceDate: -1 })
    .lean();

  const salesAndReturns = invoices.filter(
    (i) => i.invoiceType === 'SALE' || i.invoiceType === 'CREDIT_NOTE'
  );
  const purchases = invoices.filter((i) => i.invoiceType === 'PURCHASE');

  const gstr1B2B = salesAndReturns.filter((i) => Boolean(i.customerSnapshot.gstin));
  const gstr1B2C = salesAndReturns.filter((i) => !i.customerSnapshot.gstin);

  const hsnMap = new Map<
    string,
    {
      hsnCode: string;
      uqc: string;
      gstRate: number;
      totalQty: number;
      taxableValuePaise: number;
      cgstPaise: number;
      sgstPaise: number;
      igstPaise: number;
      totalTaxPaise: number;
      totalValuePaise: number;
    }
  >();

  for (const inv of salesAndReturns) {
    const sign = inv.invoiceType === 'CREDIT_NOTE' ? -1 : 1;
    for (const line of inv.lines) {
      const hsn = line.hsnCode || 'UNCLASSIFIED';
      const key = `${hsn}_${line.gstRate}`;
      const row = hsnMap.get(key) ?? {
        hsnCode: hsn,
        uqc: line.unitLabel,
        gstRate: line.gstRate,
        totalQty: 0,
        taxableValuePaise: 0,
        cgstPaise: 0,
        sgstPaise: 0,
        igstPaise: 0,
        totalTaxPaise: 0,
        totalValuePaise: 0,
      };
      row.totalQty += line.baseQty * sign;
      row.taxableValuePaise += line.taxableValuePaise * sign;
      row.cgstPaise += line.cgstPaise * sign;
      row.sgstPaise += line.sgstPaise * sign;
      row.igstPaise += line.igstPaise * sign;
      row.totalTaxPaise += line.totalTaxPaise * sign;
      row.totalValuePaise += line.lineTotalPaise * sign;
      hsnMap.set(key, row);
    }
  }

  const outward = salesAndReturns.reduce(
    (acc, inv) => {
      const sign = inv.invoiceType === 'CREDIT_NOTE' ? -1 : 1;
      acc.taxablePaise += inv.subTotalTaxablePaise * sign;
      acc.cgstPaise += inv.totalCgstPaise * sign;
      acc.sgstPaise += inv.totalSgstPaise * sign;
      acc.igstPaise += inv.totalIgstPaise * sign;
      acc.totalTaxPaise += inv.totalTaxPaise * sign;
      return acc;
    },
    { taxablePaise: 0, cgstPaise: 0, sgstPaise: 0, igstPaise: 0, totalTaxPaise: 0 }
  );

  const inwardItc = purchases.reduce(
    (acc, inv) => {
      acc.taxablePaise += inv.subTotalTaxablePaise;
      acc.cgstPaise += inv.totalCgstPaise;
      acc.sgstPaise += inv.totalSgstPaise;
      acc.igstPaise += inv.totalIgstPaise;
      acc.totalTaxPaise += inv.totalTaxPaise;
      return acc;
    },
    { taxablePaise: 0, cgstPaise: 0, sgstPaise: 0, igstPaise: 0, totalTaxPaise: 0 }
  );

  const gstr3b = {
    outwardSupplies: outward,
    inwardItc,
    netTaxPayable: {
      cgstPaise: outward.cgstPaise - inwardItc.cgstPaise,
      sgstPaise: outward.sgstPaise - inwardItc.sgstPaise,
      igstPaise: outward.igstPaise - inwardItc.igstPaise,
      totalPaise: outward.totalTaxPaise - inwardItc.totalTaxPaise,
    },
  };

  return {
    gstr1: {
      b2bCount: gstr1B2B.length,
      b2cCount: gstr1B2C.length,
      invoices: salesAndReturns,
    },
    hsnSummary: [...hsnMap.values()],
    gstr3b,
  };
}
