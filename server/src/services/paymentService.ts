import { Types } from 'mongoose';
import type { CreatePaymentDto } from '../shared/index.js';
import { sessionOpts, withDbTransaction } from '../db/connect.js';
import { AppError } from '../middleware/errorHandler.js';
import { BusinessProfile } from '../models/BusinessProfile.js';
import { Invoice } from '../models/Invoice.js';
import { Party } from '../models/Party.js';
import { PartyLedger } from '../models/PartyLedger.js';
import { Payment, type IPayment } from '../models/Payment.js';

export async function createPaymentTransactional(
  dto: CreatePaymentDto,
  userId?: string
): Promise<IPayment> {
  return withDbTransaction(async (session) => {
    const opts = sessionOpts(session);

    const party = await Party.findById(dto.partyId, null, opts);
    if (!party) {
      throw new AppError(404, 'Party not found');
    }

    const discountPaise = dto.discountPaise ?? 0;
    const totalSettledPaise = dto.amountPaise + discountPaise;
    if (totalSettledPaise <= 0) {
      throw new AppError(400, 'Payment amount or discount must be > 0');
    }

    const totalAllocated = dto.allocations.reduce((s, a) => s + a.allocatedPaise, 0);
    if (totalAllocated > totalSettledPaise) {
      throw new AppError(400, 'Allocated total cannot exceed payment amount + discount');
    }

    const seqField = dto.direction === 'IN' ? 'nextPaymentInSeq' : 'nextPaymentOutSeq';
    const prefixField = dto.direction === 'IN' ? 'paymentInPrefix' : 'paymentOutPrefix';

    const profile = await BusinessProfile.findOneAndUpdate(
      { key: 'DEFAULT' },
      { $inc: { [seqField]: 1 } },
      { new: false, ...opts }
    );
    const prefix = String(profile?.[prefixField] ?? (dto.direction === 'IN' ? 'RCPT-' : 'PAY-'));
    const seq = Number(profile?.[seqField] ?? 1);
    const paymentNumber = `${prefix}${String(seq).padStart(5, '0')}`.slice(0, 16);

    const resolvedAllocations: {
      invoiceId: Types.ObjectId;
      invoiceNumber: string;
      allocatedPaise: number;
    }[] = [];

    for (const alloc of dto.allocations) {
      const inv = await Invoice.findById(alloc.invoiceId, null, opts);
      if (!inv) {
        throw new AppError(404, `Allocated invoice ${alloc.invoiceId} not found`);
      }
      if (inv.invoiceType === 'ESTIMATE') {
        throw new AppError(400, 'Cannot allocate payment to an estimate');
      }
      if (alloc.allocatedPaise > inv.balanceDuePaise) {
        throw new AppError(
          400,
          `Allocation for ${inv.invoiceNumber} exceeds remaining balance due`
        );
      }

      inv.paidPaise += alloc.allocatedPaise;
      inv.balanceDuePaise = Math.max(0, inv.grandTotalPaise - inv.paidPaise);
      inv.paymentStatus =
        inv.balanceDuePaise === 0 ? 'PAID' : inv.paidPaise > 0 ? 'PARTIAL' : 'UNPAID';
      await inv.save(opts);

      resolvedAllocations.push({
        invoiceId: inv._id,
        invoiceNumber: inv.invoiceNumber,
        allocatedPaise: alloc.allocatedPaise,
      });
    }

    const [payment] = await Payment.create(
      [
        {
          paymentNumber,
          direction: dto.direction,
          partyId: party._id,
          partyName: party.name,
          paymentDate: dto.paymentDate ? new Date(dto.paymentDate) : new Date(),
          amountPaise: dto.amountPaise,
          discountPaise,
          mode: dto.mode,
          referenceNo: dto.referenceNo,
          proofImageUrl: dto.proofImageUrl?.trim() || '',
          proofImagePublicId: dto.proofImagePublicId?.trim() || '',
          notes: dto.notes,
          allocations: resolvedAllocations,
          createdBy: userId ? new Types.ObjectId(userId) : undefined,
        },
      ],
      opts
    );

    let runningBalance = party.currentBalancePaise;
    const ledgerDocs: Array<{
      partyId: Types.ObjectId;
      partyName: string;
      refType: 'PAYMENT_IN' | 'PAYMENT_OUT' | 'DISCOUNT';
      refId: Types.ObjectId;
      refNumber: string;
      debitPaise: number;
      creditPaise: number;
      balanceAfterPaise: number;
      note: string;
      createdBy?: Types.ObjectId;
    }> = [];

    if (dto.amountPaise > 0) {
      runningBalance =
        dto.direction === 'IN'
          ? runningBalance - dto.amountPaise
          : runningBalance + dto.amountPaise;

      ledgerDocs.push({
        partyId: party._id,
        partyName: party.name,
        refType: dto.direction === 'IN' ? 'PAYMENT_IN' : 'PAYMENT_OUT',
        refId: payment._id,
        refNumber: paymentNumber,
        debitPaise: dto.direction === 'OUT' ? dto.amountPaise : 0,
        creditPaise: dto.direction === 'IN' ? dto.amountPaise : 0,
        balanceAfterPaise: runningBalance,
        note:
          dto.notes ||
          `Payment ${dto.direction} (${dto.mode})${dto.referenceNo ? ` Ref: ${dto.referenceNo}` : ''}`,
        createdBy: userId ? new Types.ObjectId(userId) : undefined,
      });
    }

    if (discountPaise > 0) {
      runningBalance =
        dto.direction === 'IN'
          ? runningBalance - discountPaise
          : runningBalance + discountPaise;

      ledgerDocs.push({
        partyId: party._id,
        partyName: party.name,
        refType: 'DISCOUNT',
        refId: payment._id,
        refNumber: paymentNumber,
        debitPaise: dto.direction === 'OUT' ? discountPaise : 0,
        creditPaise: dto.direction === 'IN' ? discountPaise : 0,
        balanceAfterPaise: runningBalance,
        note: dto.notes
          ? `Discount (${dto.notes})`
          : `Settlement discount on ${paymentNumber}`,
        createdBy: userId ? new Types.ObjectId(userId) : undefined,
      });
    }

    party.currentBalancePaise = runningBalance;
    await party.save(opts);

    for (const doc of ledgerDocs) {
      await PartyLedger.create([doc], opts);
    }

    return payment;
  });
}
