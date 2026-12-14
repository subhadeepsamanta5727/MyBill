import mongoose, { Schema, type Document, type Types } from 'mongoose';

export interface IPaymentAllocation {
  invoiceId: Types.ObjectId;
  invoiceNumber: string;
  allocatedPaise: number;
}

export interface IPayment extends Document {
  paymentNumber: string;
  direction: 'IN' | 'OUT';
  partyId: Types.ObjectId;
  partyName: string;
  paymentDate: Date;
  amountPaise: number;
  discountPaise: number;
  mode: 'CASH' | 'UPI' | 'BANK_TRANSFER' | 'CARD' | 'CHEQUE';
  referenceNo: string;
  proofImageUrl?: string;
  proofImagePublicId?: string;
  notes: string;
  allocations: IPaymentAllocation[];
  createdBy?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const paymentSchema = new Schema<IPayment>(
  {
    paymentNumber: { type: String, required: true, unique: true, maxlength: 16 },
    direction: { type: String, enum: ['IN', 'OUT'], required: true, index: true },
    partyId: { type: Schema.Types.ObjectId, ref: 'Party', required: true, index: true },
    partyName: { type: String, required: true },
    paymentDate: { type: Date, required: true, index: true },
    amountPaise: { type: Number, required: true, min: 0 },
    discountPaise: { type: Number, default: 0, min: 0 },
    mode: {
      type: String,
      enum: ['CASH', 'UPI', 'BANK_TRANSFER', 'CARD', 'CHEQUE'],
      default: 'UPI',
    },
    referenceNo: { type: String, default: '' },
    proofImageUrl: { type: String, default: '', trim: true },
    proofImagePublicId: { type: String, default: '', trim: true },
    notes: { type: String, default: '' },
    allocations: [
      {
        _id: false,
        invoiceId: { type: Schema.Types.ObjectId, ref: 'Invoice', required: true },
        invoiceNumber: { type: String, required: true },
        allocatedPaise: { type: Number, required: true, min: 1 },
      },
    ],
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

paymentSchema.index({ paymentDate: -1, createdAt: -1 });
paymentSchema.index({ direction: 1, paymentDate: -1, createdAt: -1 });
paymentSchema.index({ partyId: 1, paymentDate: -1, createdAt: -1 });

export const Payment = mongoose.model<IPayment>('Payment', paymentSchema);
