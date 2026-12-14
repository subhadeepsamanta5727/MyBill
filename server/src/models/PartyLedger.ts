import mongoose, { Schema, type Document, type Types } from 'mongoose';

export type PartyLedgerRefType =
  | 'INVOICE_SALE'
  | 'INVOICE_PURCHASE'
  | 'CREDIT_NOTE'
  | 'PAYMENT_IN'
  | 'PAYMENT_OUT'
  | 'DISCOUNT'
  | 'OPENING';

export interface IPartyLedger extends Document {
  partyId: Types.ObjectId;
  partyName: string;
  refType: PartyLedgerRefType;
  refId?: Types.ObjectId;
  refNumber: string;
  debitPaise: number;
  creditPaise: number;
  balanceAfterPaise: number;
  note: string;
  createdBy?: Types.ObjectId;
  createdAt: Date;
}

const partyLedgerSchema = new Schema<IPartyLedger>(
  {
    partyId: { type: Schema.Types.ObjectId, ref: 'Party', required: true, index: true },
    partyName: { type: String, required: true },
    refType: {
      type: String,
      enum: [
        'INVOICE_SALE',
        'INVOICE_PURCHASE',
        'CREDIT_NOTE',
        'PAYMENT_IN',
        'PAYMENT_OUT',
        'DISCOUNT',
        'OPENING',
      ],
      required: true,
    },
    refId: { type: Schema.Types.ObjectId },
    refNumber: { type: String, default: '' },
    debitPaise: { type: Number, required: true, min: 0 },
    creditPaise: { type: Number, required: true, min: 0 },
    balanceAfterPaise: { type: Number, required: true },
    note: { type: String, default: '' },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

partyLedgerSchema.index({ partyId: 1, createdAt: -1 });

export const PartyLedger = mongoose.model<IPartyLedger>('PartyLedger', partyLedgerSchema);
