import { Types, type ClientSession } from 'mongoose';
import {
  calculateInvoiceTaxSummary,
  type CreateInvoiceDto,
  type CreateQuickPurchaseDto,
  type CreateQuickSaleDto,
  type GstLineInput,
  type InvoiceType,
  type PaymentMode,
  roundQty,
} from '../shared/index.js';
import { sessionOpts, withDbTransaction } from '../db/connect.js';
import { AppError } from '../middleware/errorHandler.js';
import { BusinessProfile, type IBusinessProfile } from '../models/BusinessProfile.js';
import { Invoice, type IInvoice } from '../models/Invoice.js';
import { Item } from '../models/Item.js';
import { Party } from '../models/Party.js';
import { PartyLedger } from '../models/PartyLedger.js';
import { Payment } from '../models/Payment.js';
import { StockLedger } from '../models/StockLedger.js';
import { invalidateBusinessProfileCache } from './businessProfileCache.js';

function formatDocNumber(prefix: string, seq: number): string {
  const padded = String(seq).padStart(5, '0');
  const full = `${prefix}${padded}`;
  return full.length <= 16 ? full : full.slice(0, 16);
}

async function allocateSequenceNumber(
  invoiceType: InvoiceType,
  session: ClientSession | null
): Promise<{ number: string; profile: IBusinessProfile }> {
  const map: Record<
    InvoiceType,
    { prefixField: keyof IBusinessProfile; seqField: keyof IBusinessProfile }
  > = {
    SALE: { prefixField: 'invoicePrefix', seqField: 'nextInvoiceSeq' },
    PURCHASE: { prefixField: 'purchasePrefix', seqField: 'nextPurchaseSeq' },
    ESTIMATE: { prefixField: 'estimatePrefix', seqField: 'nextEstimateSeq' },
    CREDIT_NOTE: { prefixField: 'creditNotePrefix', seqField: 'nextCreditNoteSeq' },
  };

  const { prefixField, seqField } = map[invoiceType];
  const opts = { new: false, ...sessionOpts(session) };
  const profile = await BusinessProfile.findOneAndUpdate(
    { key: 'DEFAULT' },
    { $inc: { [seqField as string]: 1 } },
    opts
  );

  if (!profile) {
    throw new AppError(400, 'Business profile is not configured yet');
  }
  invalidateBusinessProfileCache();

  const prefix = String(profile[prefixField] ?? 'DOC-');
  const seq = Number(profile[seqField] ?? 1);
  return {
    number: formatDocNumber(prefix, seq),
    profile,
  };
}

export async function createInvoiceTransactional(
  dto: CreateInvoiceDto,
  userId?: string
): Promise<IInvoice> {
  return withDbTransaction(async (session) => {
    const opts = sessionOpts(session);

    const party = await Party.findById(dto.partyId, null, opts);
    if (!party) {
      throw new AppError(404, 'Party not found');
    }

    const { number: invoiceNumber, profile } = await allocateSequenceNumber(
      dto.invoiceType,
      session
    );

    const effectiveGstEnabled =
      dto.invoiceType === 'PURCHASE' ? true : (dto.gstEnabled ?? profile.enableGstOnSale ?? true);

    const uniqueItemIds = [...new Set(dto.lines.map((l) => l.itemId))];
    const itemDocs = await Item.find({ _id: { $in: uniqueItemIds } }, null, opts);
    const itemMap = new Map(itemDocs.map((item) => [item._id.toString(), item]));

    const gstLinesInput: GstLineInput[] = dto.lines.map((line) => {
      const item = itemMap.get(line.itemId);
      if (!item) {
        throw new AppError(404, `Item ${line.itemId} not found`);
      }
      if (line.unitUsed === 'SECONDARY' && !item.secondaryUnit) {
        throw new AppError(400, `Item "${item.name}" has no secondary unit configured`);
      }
      return {
        itemId: item._id.toString(),
        itemName: item.name,
        sku: item.sku,
        hsnCode: item.hsnCode,
        serialNumber: line.serialNumber?.trim() ?? '',
        unitUsed: line.unitUsed,
        baseUnit: item.baseUnit,
        secondaryUnit: item.secondaryUnit || undefined,
        conversionFactor: item.conversionFactor || 1,
        enteredQty: line.enteredQty,
        unitPricePaise: line.unitPricePaise,
        discountMode: line.discountMode ?? 'FLAT',
        discountPaise: line.discountPaise ?? 0,
        discountPercent: line.discountPercent ?? 0,
        gstRate: effectiveGstEnabled ? item.gstRate : 0,
        taxInclusive: effectiveGstEnabled ? item.taxInclusive : false,
      };
    });

    const placeOfSupplyStateCode =
      dto.placeOfSupplyStateCode ?? party.stateCode ?? profile.stateCode;

    const extraChargesClean = (dto.extraCharges ?? []).filter((c) => c.amountPaise > 0);
    const effectiveOtherChargesPaise =
      extraChargesClean.length > 0
        ? extraChargesClean.reduce((s, c) => s + c.amountPaise, 0)
        : (dto.otherChargesPaise ?? 0);

    const taxSummary = calculateInvoiceTaxSummary(
      gstLinesInput,
      profile.stateCode,
      placeOfSupplyStateCode,
      dto.enableRoundOff,
      {
        billDiscountMode: dto.billDiscountMode,
        billDiscountPaise: dto.billDiscountPaise,
        billDiscountPercent: dto.billDiscountPercent,
        shippingPaise: dto.shippingPaise,
        otherChargesPaise: effectiveOtherChargesPaise,
      }
    );

    const effectivePaidPaise =
      dto.invoiceType === 'ESTIMATE'
        ? 0
        : Math.min(taxSummary.grandTotalPaise, Math.max(0, dto.paidPaise ?? 0));
    const balanceDuePaise = taxSummary.grandTotalPaise - effectivePaidPaise;
    const paymentStatus =
      dto.invoiceType === 'ESTIMATE'
        ? 'UNPAID'
        : balanceDuePaise === 0
          ? 'PAID'
          : effectivePaidPaise > 0
            ? 'PARTIAL'
            : 'UNPAID';

    const [createdInvoice] = await Invoice.create(
      [
        {
          invoiceType: dto.invoiceType,
          invoiceNumber,
          invoiceDate: dto.invoiceDate ? new Date(dto.invoiceDate) : new Date(),
          partyId: party._id,
          placeOfSupplyStateCode,
          isIntraState: taxSummary.isIntraState,
          gstEnabled: effectiveGstEnabled,
          sellerSnapshot: {
            legalName: profile.legalName,
            tradeName: profile.tradeName,
            gstin: profile.gstin,
            stateCode: profile.stateCode,
            address: profile.address,
            phone: profile.phone,
            upiId: profile.upiId,
            upiPayeeName: profile.upiPayeeName || profile.tradeName,
            logoDataUrl: profile.logoDataUrl ?? '',
            signatureDataUrl: profile.signatureDataUrl ?? '',
          },
          customerSnapshot: {
            name: party.name,
            type: party.type,
            phone: party.phone,
            address: party.address,
            gstin: party.gstin,
            stateCode: party.stateCode,
          },
          lines: taxSummary.lines.map((line) => {
            const item = itemMap.get(line.itemId)!;
            return {
              itemId: new Types.ObjectId(line.itemId),
              itemName: line.itemName,
              sku: line.sku ?? '',
              hsnCode: line.hsnCode ?? '',
              serialNumber: line.serialNumber?.trim() ?? '',
              unitUsed: line.unitUsed,
              unitLabel: line.unitLabel,
              enteredQty: line.enteredQty,
              conversionFactor: line.conversionFactor,
              baseQty: line.baseQty,
              unitPricePaise: line.unitPricePaise,
              baseUnitPricePaise: line.baseUnitPricePaise,
              purchaseCostPaise: item.purchasePricePaise,
              discountAppliedPaise: line.discountAppliedPaise,
              taxInclusive: line.taxInclusive,
              gstRate: line.gstRate,
              taxableValuePaise: line.taxableValuePaise,
              cgstRate: line.cgstRate,
              sgstRate: line.sgstRate,
              igstRate: line.igstRate,
              cgstPaise: line.cgstPaise,
              sgstPaise: line.sgstPaise,
              igstPaise: line.igstPaise,
              totalTaxPaise: line.totalTaxPaise,
              lineTotalPaise: line.lineTotalPaise,
            };
          }),
          subTotalTaxablePaise: taxSummary.subTotalTaxablePaise,
          totalDiscountPaise: taxSummary.totalDiscountPaise,
          totalCgstPaise: taxSummary.totalCgstPaise,
          totalSgstPaise: taxSummary.totalSgstPaise,
          totalIgstPaise: taxSummary.totalIgstPaise,
          totalTaxPaise: taxSummary.totalTaxPaise,
          billDiscountPaise: taxSummary.billDiscountAppliedPaise,
          shippingLabel: dto.shippingLabel?.trim() || 'Shipping Charges',
          shippingPaise: taxSummary.shippingAppliedPaise,
          otherChargesPaise: taxSummary.otherChargesAppliedPaise,
          extraCharges: extraChargesClean,
          beforeRoundOffPaise: taxSummary.beforeRoundOffPaise,
          roundOffPaise: taxSummary.roundOffPaise,
          grandTotalPaise: taxSummary.grandTotalPaise,
          paidPaise: effectivePaidPaise,
          balanceDuePaise,
          paymentStatus,
          paymentMode: dto.paymentMode,
          challanNumber: dto.challanNumber ?? '',
          billImageUrl: dto.billImageUrl?.trim() || '',
          billImagePublicId: dto.billImagePublicId?.trim() || '',
          notes: dto.notes,
          customerSignatureDataUrl: dto.customerSignatureDataUrl ?? '',
          sourceEstimateId: dto.sourceEstimateId
            ? new Types.ObjectId(dto.sourceEstimateId)
            : undefined,
          createdBy: userId ? new Types.ObjectId(userId) : undefined,
        },
      ],
      opts
    );

    if (dto.sourceEstimateId && dto.invoiceType === 'SALE') {
      await Invoice.findByIdAndUpdate(
        dto.sourceEstimateId,
        {
          paymentStatus: 'CONVERTED',
          convertedToInvoiceId: createdInvoice._id,
        },
        opts
      );
    }

    // Estimates do not alter inventory or party accounting ledgers
    if (dto.invoiceType === 'ESTIMATE') {
      return createdInvoice;
    }

    // 1. Update stock & append immutable StockLedger entries (when stock handling is enabled)
    if (profile.enableStockHandling ?? true) {
      const stockSign = dto.invoiceType === 'SALE' ? -1 : 1;
      const stockRefType =
        dto.invoiceType === 'SALE'
          ? 'INVOICE_SALE'
          : dto.invoiceType === 'PURCHASE'
            ? 'INVOICE_PURCHASE'
            : 'CREDIT_NOTE';

      const touchedItemIds = new Set<string>();
      const stockLedgerDocs: Array<Record<string, unknown>> = [];

      for (const line of createdInvoice.lines) {
        const itemIdStr = line.itemId!.toString();
        const item = itemMap.get(itemIdStr)!;
        const delta = roundQty(line.baseQty * stockSign);
        const nextStock = roundQty(item.currentStockBase + delta);
        item.currentStockBase = nextStock;
        touchedItemIds.add(itemIdStr);

        stockLedgerDocs.push({
          itemId: item._id,
          itemName: item.name,
          sku: item.sku,
          refType: stockRefType,
          refId: createdInvoice._id,
          refNumber: invoiceNumber,
          baseQtyDelta: delta,
          balanceAfterBase: nextStock,
          unitCostPaise:
            dto.invoiceType === 'PURCHASE' ? line.baseUnitPricePaise : item.purchasePricePaise,
          note: `${dto.invoiceType} ${invoiceNumber} (${line.enteredQty} ${line.unitLabel})`,
          createdBy: userId ? new Types.ObjectId(userId) : undefined,
        });
      }

      if (touchedItemIds.size > 0) {
        await Item.bulkWrite(
          [...touchedItemIds].map((id) => {
            const item = itemMap.get(id)!;
            return {
              updateOne: {
                filter: { _id: item._id },
                update: { $set: { currentStockBase: item.currentStockBase } },
              },
            };
          }),
          opts
        );
      }

      if (stockLedgerDocs.length > 0) {
        await StockLedger.insertMany(stockLedgerDocs, opts);
      }
    }

    // 2. Update party balance & append immutable PartyLedger entry
    const total = taxSummary.grandTotalPaise;
    let runningBalance = party.currentBalancePaise;

    if (dto.invoiceType === 'SALE') {
      runningBalance += total;
      await PartyLedger.create(
        [
          {
            partyId: party._id,
            partyName: party.name,
            refType: 'INVOICE_SALE',
            refId: createdInvoice._id,
            refNumber: invoiceNumber,
            debitPaise: total,
            creditPaise: 0,
            balanceAfterPaise: runningBalance,
            note: `Sale Invoice ${invoiceNumber}`,
            createdBy: userId ? new Types.ObjectId(userId) : undefined,
          },
        ],
        opts
      );
    } else if (dto.invoiceType === 'PURCHASE') {
      runningBalance -= total;
      await PartyLedger.create(
        [
          {
            partyId: party._id,
            partyName: party.name,
            refType: 'INVOICE_PURCHASE',
            refId: createdInvoice._id,
            refNumber: invoiceNumber,
            debitPaise: 0,
            creditPaise: total,
            balanceAfterPaise: runningBalance,
            note: `Purchase Bill ${invoiceNumber}`,
            createdBy: userId ? new Types.ObjectId(userId) : undefined,
          },
        ],
        opts
      );
    } else if (dto.invoiceType === 'CREDIT_NOTE') {
      runningBalance -= total;
      await PartyLedger.create(
        [
          {
            partyId: party._id,
            partyName: party.name,
            refType: 'CREDIT_NOTE',
            refId: createdInvoice._id,
            refNumber: invoiceNumber,
            debitPaise: 0,
            creditPaise: total,
            balanceAfterPaise: runningBalance,
            note: `Credit Note ${invoiceNumber}`,
            createdBy: userId ? new Types.ObjectId(userId) : undefined,
          },
        ],
        opts
      );
    }

    // 3. If immediate payment was collected/paid on invoice, create Payment + PartyLedger entry
    if (effectivePaidPaise > 0 && (dto.invoiceType === 'SALE' || dto.invoiceType === 'PURCHASE')) {
      const direction = dto.invoiceType === 'SALE' ? 'IN' : 'OUT';
      const seqField = direction === 'IN' ? 'nextPaymentInSeq' : 'nextPaymentOutSeq';
      const prefixField = direction === 'IN' ? 'paymentInPrefix' : 'paymentOutPrefix';

      const updatedProfile = await BusinessProfile.findOneAndUpdate(
        { key: 'DEFAULT' },
        { $inc: { [seqField]: 1 } },
        { new: false, ...opts }
      );
      const pPrefix = String(updatedProfile?.[prefixField] ?? (direction === 'IN' ? 'RCPT-' : 'PAY-'));
      const pSeq = Number(updatedProfile?.[seqField] ?? 1);
      const paymentNumber = formatDocNumber(pPrefix, pSeq);

      const safeMode =
        dto.paymentMode === 'CREDIT' ? 'CASH' : dto.paymentMode;

      const [paymentDoc] = await Payment.create(
        [
          {
            paymentNumber,
            direction,
            partyId: party._id,
            partyName: party.name,
            paymentDate: createdInvoice.invoiceDate,
            amountPaise: effectivePaidPaise,
            mode: safeMode,
            referenceNo: dto.paymentRef || '',
            notes: `Counter payment for ${invoiceNumber}`,
            allocations: [
              {
                invoiceId: createdInvoice._id,
                invoiceNumber,
                allocatedPaise: effectivePaidPaise,
              },
            ],
            createdBy: userId ? new Types.ObjectId(userId) : undefined,
          },
        ],
        opts
      );

      if (direction === 'IN') {
        runningBalance -= effectivePaidPaise;
        await PartyLedger.create(
          [
            {
              partyId: party._id,
              partyName: party.name,
              refType: 'PAYMENT_IN',
              refId: paymentDoc._id,
              refNumber: paymentNumber,
              debitPaise: 0,
              creditPaise: effectivePaidPaise,
              balanceAfterPaise: runningBalance,
              note: `Payment In (${safeMode}) vs ${invoiceNumber}`,
              createdBy: userId ? new Types.ObjectId(userId) : undefined,
            },
          ],
          opts
        );
      } else {
        runningBalance += effectivePaidPaise;
        await PartyLedger.create(
          [
            {
              partyId: party._id,
              partyName: party.name,
              refType: 'PAYMENT_OUT',
              refId: paymentDoc._id,
              refNumber: paymentNumber,
              debitPaise: effectivePaidPaise,
              creditPaise: 0,
              balanceAfterPaise: runningBalance,
              note: `Payment Out (${safeMode}) vs ${invoiceNumber}`,
              createdBy: userId ? new Types.ObjectId(userId) : undefined,
            },
          ],
          opts
        );
      }
    }

    party.currentBalancePaise = runningBalance;
    await party.save(opts);

    return createdInvoice;
  });
}

export async function convertEstimateToSaleInvoice(
  estimateId: string,
  userId?: string
): Promise<IInvoice> {
  const estimate = await Invoice.findById(estimateId);
  if (!estimate) {
    throw new AppError(404, 'Estimate not found');
  }
  if (estimate.invoiceType !== 'ESTIMATE') {
    throw new AppError(400, 'Only ESTIMATE documents can be converted');
  }
  if (estimate.paymentStatus === 'CONVERTED' && estimate.convertedToInvoiceId) {
    throw new AppError(400, 'Estimate is already converted to an invoice');
  }

  return createInvoiceTransactional(
    {
      invoiceType: 'SALE',
      partyId: estimate.partyId.toString(),
      placeOfSupplyStateCode: estimate.placeOfSupplyStateCode,
      lines: estimate.lines
        .filter((l) => Boolean(l.itemId))
        .map((l) => ({
          itemId: l.itemId!.toString(),
          unitUsed: l.unitUsed,
          enteredQty: l.enteredQty,
          unitPricePaise: l.unitPricePaise,
          discountPaise: l.discountAppliedPaise,
          serialNumber: l.serialNumber ?? '',
        })),
      billDiscountMode: 'FLAT',
      billDiscountPaise: estimate.billDiscountPaise ?? 0,
      shippingPaise: estimate.shippingPaise ?? 0,
      otherChargesPaise: estimate.otherChargesPaise ?? 0,
      paidPaise: 0,
      paymentMode: 'CREDIT',
      paymentRef: '',
      enableRoundOff: estimate.roundOffPaise !== 0,
      gstEnabled: estimate.gstEnabled,
      notes: estimate.notes
        ? `${estimate.notes} (Converted from ${estimate.invoiceNumber})`
        : `Converted from ${estimate.invoiceNumber}`,
      sourceEstimateId: estimate._id.toString(),
    },
    userId
  );
}

/**
 * Records a calculator-style Quick Sale bill for Walk-in Customer without product names
 * (prints Item 1, Item 2, ...). Paid immediately and linked to Payment + PartyLedger.
 */
export async function createQuickSaleTransactional(
  dto: CreateQuickSaleDto,
  userId?: string
): Promise<IInvoice> {
  return withDbTransaction(async (session) => {
    const opts = sessionOpts(session);
    const { number: invoiceNumber, profile } = await allocateSequenceNumber('SALE', session);

    let party = dto.partyId
      ? await Party.findById(dto.partyId, null, opts)
      : await Party.findOne({ name: /walk[\s-]*in/i }, null, opts);

    if (dto.partyId && !party) {
      throw new AppError(404, 'Selected customer not found');
    }

    if (!party) {
      const [createdWalkIn] = await Party.create(
        [
          {
            name: 'Walk-in Cash Customer',
            type: 'CUSTOMER',
            phone: '',
            address: '',
            gstin: '',
            stateCode: profile.stateCode,
            openingBalancePaise: 0,
            currentBalancePaise: 0,
          },
        ],
        opts
      );
      party = createdWalkIn;
    }

    const invoiceDate = dto.invoiceDate ? new Date(dto.invoiceDate) : new Date();
    const lines = dto.lines.map((l, idx) => {
      const unitPricePaise =
        l.unitPricePaise !== undefined && l.unitPricePaise > 0
          ? l.unitPricePaise
          : Math.round(l.amountPaise / l.qty);
      return {
        itemName: `Item ${idx + 1}`,
        sku: '',
        hsnCode: '',
        unitUsed: 'BASE' as const,
        unitLabel: 'QTY',
        enteredQty: l.qty,
        conversionFactor: 1,
        baseQty: l.qty,
        unitPricePaise,
        baseUnitPricePaise: unitPricePaise,
        purchaseCostPaise: 0,
        discountAppliedPaise: 0,
        taxInclusive: true,
        gstRate: 0 as const,
        taxableValuePaise: l.amountPaise,
        cgstRate: 0,
        sgstRate: 0,
        igstRate: 0,
        cgstPaise: 0,
        sgstPaise: 0,
        igstPaise: 0,
        totalTaxPaise: 0,
        lineTotalPaise: l.amountPaise,
      };
    });

    const subTotalPaise = lines.reduce((sum, l) => sum + l.lineTotalPaise, 0);
    const billDiscountPaise = Math.max(
      0,
      Math.min(subTotalPaise, dto.billDiscountPaise ?? 0)
    );
    const grandTotalPaise = Math.max(0, subTotalPaise - billDiscountPaise);
    const paidPaise =
      dto.paidPaise !== undefined
        ? Math.max(0, Math.min(grandTotalPaise, dto.paidPaise))
        : grandTotalPaise;
    const balanceDuePaise = Math.max(0, grandTotalPaise - paidPaise);
    const paymentStatus: 'PAID' | 'PARTIAL' | 'UNPAID' =
      balanceDuePaise === 0 ? 'PAID' : paidPaise > 0 ? 'PARTIAL' : 'UNPAID';

    if (balanceDuePaise > 0 && /walk[\s-]*in/i.test(party.name)) {
      throw new AppError(
        400,
        'Add or select a customer to record a Quick Sale bill with balance due.'
      );
    }

    const placeOfSupplyStateCode = party.stateCode || profile.stateCode;
    const isIntraState = placeOfSupplyStateCode === profile.stateCode;

    const [createdInvoice] = await Invoice.create(
      [
        {
          invoiceType: 'SALE',
          invoiceNumber,
          invoiceDate: Number.isNaN(invoiceDate.getTime()) ? new Date() : invoiceDate,
          partyId: party._id,
          placeOfSupplyStateCode,
          isIntraState,
          sellerSnapshot: {
            legalName: profile.legalName,
            tradeName: profile.tradeName,
            gstin: profile.gstin,
            stateCode: profile.stateCode,
            address: profile.address,
            phone: profile.phone,
            upiId: profile.upiId,
            upiPayeeName: profile.upiPayeeName || profile.tradeName,
            logoDataUrl: profile.logoDataUrl ?? '',
            signatureDataUrl: profile.signatureDataUrl ?? '',
          },
          customerSnapshot: {
            name: party.name,
            type: party.type,
            phone: party.phone,
            address: party.address,
            gstin: party.gstin,
            stateCode: placeOfSupplyStateCode,
          },
          lines,
          subTotalTaxablePaise: subTotalPaise,
          totalDiscountPaise: billDiscountPaise,
          totalCgstPaise: 0,
          totalSgstPaise: 0,
          totalIgstPaise: 0,
          totalTaxPaise: 0,
          billDiscountPaise,
          shippingPaise: 0,
          otherChargesPaise: 0,
          beforeRoundOffPaise: grandTotalPaise,
          roundOffPaise: 0,
          grandTotalPaise,
          paidPaise,
          balanceDuePaise,
          paymentStatus,
          paymentMode: dto.paymentMode as PaymentMode,
          isQuickSale: true,
          billImageUrl: dto.billImageUrl?.trim() || '',
          billImagePublicId: dto.billImagePublicId?.trim() || '',
          notes: dto.notes || `Quick Sale (${lines.length} item${lines.length === 1 ? '' : 's'})`,
          customerSignatureDataUrl: '',
          createdBy: userId ? new Types.ObjectId(userId) : undefined,
        },
      ],
      opts
    );

    let runningBalance = party.currentBalancePaise + grandTotalPaise;
    await PartyLedger.create(
      [
        {
          partyId: party._id,
          partyName: party.name,
          refType: 'INVOICE_SALE',
          refId: createdInvoice._id,
          refNumber: invoiceNumber,
          debitPaise: grandTotalPaise,
          creditPaise: 0,
          balanceAfterPaise: runningBalance,
          note: `Quick Sale ${invoiceNumber}`,
          createdBy: userId ? new Types.ObjectId(userId) : undefined,
        },
      ],
      opts
    );

    if (paidPaise > 0) {
      const updatedProfile = await BusinessProfile.findOneAndUpdate(
        { key: 'DEFAULT' },
        { $inc: { nextPaymentInSeq: 1 } },
        { new: false, ...opts }
      );
      const pPrefix = String(updatedProfile?.paymentInPrefix ?? 'RCPT-');
      const pSeq = Number(updatedProfile?.nextPaymentInSeq ?? 1);
      const paymentNumber = formatDocNumber(pPrefix, pSeq);

      const [paymentDoc] = await Payment.create(
        [
          {
            paymentNumber,
            direction: 'IN',
            partyId: party._id,
            partyName: party.name,
            paymentDate: createdInvoice.invoiceDate,
            amountPaise: paidPaise,
            discountPaise: 0,
            mode: dto.paymentMode,
            referenceNo: dto.paymentRef || '',
            notes: `Quick Sale (${dto.paymentMode}) vs ${invoiceNumber}`,
            allocations: [
              {
                invoiceId: createdInvoice._id,
                invoiceNumber,
                allocatedPaise: paidPaise,
              },
            ],
            createdBy: userId ? new Types.ObjectId(userId) : undefined,
          },
        ],
        opts
      );

      runningBalance -= paidPaise;
      await PartyLedger.create(
        [
          {
            partyId: party._id,
            partyName: party.name,
            refType: 'PAYMENT_IN',
            refId: paymentDoc._id,
            refNumber: paymentNumber,
            debitPaise: 0,
            creditPaise: paidPaise,
            balanceAfterPaise: runningBalance,
            note: `Payment In (${dto.paymentMode}) vs ${invoiceNumber}`,
            createdBy: userId ? new Types.ObjectId(userId) : undefined,
          },
        ],
        opts
      );
    }

    party.currentBalancePaise = runningBalance;
    await party.save(opts);

    return createdInvoice;
  });
}

/**
 * Records a lump-sum Quick Purchase bill for a Vendor/Supplier (Total, Paid, Balance)
 * and updates PartyLedger + Payment Out transactionally.
 */
export async function createQuickPurchaseTransactional(
  dto: CreateQuickPurchaseDto,
  userId?: string
): Promise<IInvoice> {
  return withDbTransaction(async (session) => {
    const opts = sessionOpts(session);
    const { number: invoiceNumber, profile } = await allocateSequenceNumber('PURCHASE', session);

    let party = dto.partyId
      ? await Party.findById(dto.partyId, null, opts)
      : null;

    if (dto.partyId && !party) {
      throw new AppError(404, 'Selected vendor not found');
    }

    if (!party && dto.vendorName?.trim()) {
      const cleanName = dto.vendorName.trim();
      const rx = new RegExp(`^${cleanName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i');
      party = await Party.findOne({ name: rx }, null, opts);
      if (!party) {
        const [createdVendor] = await Party.create(
          [
            {
              name: cleanName,
              type: 'SUPPLIER',
              phone: '',
              address: '',
              gstin: '',
              stateCode: profile.stateCode,
              openingBalancePaise: 0,
              currentBalancePaise: 0,
            },
          ],
          opts
        );
        party = createdVendor;
      }
    }

    if (!party) {
      throw new AppError(400, 'Select or enter a vendor name');
    }

    const invoiceDate = dto.invoiceDate ? new Date(dto.invoiceDate) : new Date();
    const totalAmountPaise = dto.totalAmountPaise;
    const paidPaise = Math.max(0, Math.min(totalAmountPaise, dto.paidPaise ?? 0));
    const balanceDuePaise = Math.max(0, totalAmountPaise - paidPaise);
    const paymentStatus: 'PAID' | 'PARTIAL' | 'UNPAID' =
      balanceDuePaise === 0 ? 'PAID' : paidPaise > 0 ? 'PARTIAL' : 'UNPAID';

    const placeOfSupplyStateCode = party.stateCode || profile.stateCode;
    const isIntraState = placeOfSupplyStateCode === profile.stateCode;

    const lineLabel = dto.vendorBillNo
      ? `Quick Purchase (Bill #${dto.vendorBillNo})`
      : 'Quick Purchase';

    const [createdInvoice] = await Invoice.create(
      [
        {
          invoiceType: 'PURCHASE',
          invoiceNumber,
          invoiceDate: Number.isNaN(invoiceDate.getTime()) ? new Date() : invoiceDate,
          partyId: party._id,
          placeOfSupplyStateCode,
          isIntraState,
          sellerSnapshot: {
            legalName: profile.legalName,
            tradeName: profile.tradeName,
            gstin: profile.gstin,
            stateCode: profile.stateCode,
            address: profile.address,
            phone: profile.phone,
            upiId: profile.upiId,
            upiPayeeName: profile.upiPayeeName || profile.tradeName,
            logoDataUrl: profile.logoDataUrl ?? '',
            signatureDataUrl: profile.signatureDataUrl ?? '',
          },
          customerSnapshot: {
            name: party.name,
            type: party.type,
            phone: party.phone,
            address: party.address,
            gstin: party.gstin,
            stateCode: placeOfSupplyStateCode,
          },
          lines: [
            {
              itemName: lineLabel,
              sku: dto.vendorBillNo || '',
              hsnCode: '',
              unitUsed: 'BASE' as const,
              unitLabel: 'BILL',
              enteredQty: 1,
              conversionFactor: 1,
              baseQty: 1,
              unitPricePaise: totalAmountPaise,
              baseUnitPricePaise: totalAmountPaise,
              purchaseCostPaise: totalAmountPaise,
              discountAppliedPaise: 0,
              taxInclusive: true,
              gstRate: 0 as const,
              taxableValuePaise: totalAmountPaise,
              cgstRate: 0,
              sgstRate: 0,
              igstRate: 0,
              cgstPaise: 0,
              sgstPaise: 0,
              igstPaise: 0,
              totalTaxPaise: 0,
              lineTotalPaise: totalAmountPaise,
            },
          ],
          subTotalTaxablePaise: totalAmountPaise,
          totalDiscountPaise: 0,
          totalCgstPaise: 0,
          totalSgstPaise: 0,
          totalIgstPaise: 0,
          totalTaxPaise: 0,
          billDiscountPaise: 0,
          shippingPaise: 0,
          otherChargesPaise: 0,
          beforeRoundOffPaise: totalAmountPaise,
          roundOffPaise: 0,
          grandTotalPaise: totalAmountPaise,
          paidPaise,
          balanceDuePaise,
          paymentStatus,
          paymentMode: dto.paymentMode as PaymentMode,
          isQuickSale: false,
          billImageUrl: dto.billImageUrl?.trim() || '',
          billImagePublicId: dto.billImagePublicId?.trim() || '',
          notes:
            dto.notes ||
            (dto.vendorBillNo
              ? `Quick Purchase • Vendor Bill ${dto.vendorBillNo}`
              : 'Quick Purchase'),
          customerSignatureDataUrl: '',
          createdBy: userId ? new Types.ObjectId(userId) : undefined,
        },
      ],
      opts
    );

    let runningBalance = party.currentBalancePaise - totalAmountPaise;
    await PartyLedger.create(
      [
        {
          partyId: party._id,
          partyName: party.name,
          refType: 'INVOICE_PURCHASE',
          refId: createdInvoice._id,
          refNumber: invoiceNumber,
          debitPaise: 0,
          creditPaise: totalAmountPaise,
          balanceAfterPaise: runningBalance,
          note: `Quick Purchase ${invoiceNumber}`,
          createdBy: userId ? new Types.ObjectId(userId) : undefined,
        },
      ],
      opts
    );

    if (paidPaise > 0) {
      const updatedProfile = await BusinessProfile.findOneAndUpdate(
        { key: 'DEFAULT' },
        { $inc: { nextPaymentOutSeq: 1 } },
        { new: false, ...opts }
      );
      const pPrefix = String(updatedProfile?.paymentOutPrefix ?? 'PAY-');
      const pSeq = Number(updatedProfile?.nextPaymentOutSeq ?? 1);
      const paymentNumber = formatDocNumber(pPrefix, pSeq);

      const [paymentDoc] = await Payment.create(
        [
          {
            paymentNumber,
            direction: 'OUT',
            partyId: party._id,
            partyName: party.name,
            paymentDate: createdInvoice.invoiceDate,
            amountPaise: paidPaise,
            discountPaise: 0,
            mode: dto.paymentMode,
            referenceNo: dto.paymentRef || '',
            notes: `Quick Purchase (${dto.paymentMode}) vs ${invoiceNumber}`,
            allocations: [
              {
                invoiceId: createdInvoice._id,
                invoiceNumber,
                allocatedPaise: paidPaise,
              },
            ],
            createdBy: userId ? new Types.ObjectId(userId) : undefined,
          },
        ],
        opts
      );

      runningBalance += paidPaise;
      await PartyLedger.create(
        [
          {
            partyId: party._id,
            partyName: party.name,
            refType: 'PAYMENT_OUT',
            refId: paymentDoc._id,
            refNumber: paymentNumber,
            debitPaise: paidPaise,
            creditPaise: 0,
            balanceAfterPaise: runningBalance,
            note: `Payment Out (${dto.paymentMode}) vs ${invoiceNumber}`,
            createdBy: userId ? new Types.ObjectId(userId) : undefined,
          },
        ],
        opts
      );
    }

    party.currentBalancePaise = runningBalance;
    await party.save(opts);

    return createdInvoice;
  });
}
