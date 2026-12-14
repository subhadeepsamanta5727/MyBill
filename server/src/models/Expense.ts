import mongoose, { Schema, type Document, type Types } from 'mongoose';
import type { ExpenseCategory } from '../shared/index.js';

export interface IExpense extends Document {
  expenseNumber: string;
  expenseDate: Date;
  category: ExpenseCategory;
  title: string;
  vendorName: string;
  amountPaise: number;
  gstPaise: number;
  paymentMode: 'CASH' | 'UPI' | 'BANK_TRANSFER' | 'CARD' | 'CHEQUE';
  referenceNo: string;
  proofImageUrl?: string;
  proofImagePublicId?: string;
  notes: string;
  createdBy?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const expenseSchema = new Schema<IExpense>(
  {
    expenseNumber: { type: String, required: true, unique: true, maxlength: 16 },
    expenseDate: { type: Date, required: true, index: true },
    category: {
      type: String,
      enum: [
        'RENT',
        'ELECTRICITY',
        'SALARY',
        'TRANSPORT',
        'PACKAGING',
        'MAINTENANCE',
        'MARKETING',
        'OFFICE',
        'OTHER',
      ],
      default: 'OTHER',
      index: true,
    },
    title: { type: String, required: true, trim: true },
    vendorName: { type: String, default: '', trim: true },
    amountPaise: { type: Number, required: true, min: 1 },
    gstPaise: { type: Number, default: 0, min: 0 },
    paymentMode: {
      type: String,
      enum: ['CASH', 'UPI', 'BANK_TRANSFER', 'CARD', 'CHEQUE'],
      default: 'UPI',
    },
    referenceNo: { type: String, default: '', trim: true },
    proofImageUrl: { type: String, default: '', trim: true },
    proofImagePublicId: { type: String, default: '', trim: true },
    notes: { type: String, default: '', trim: true },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

expenseSchema.index({ expenseDate: -1, createdAt: -1 });
expenseSchema.index({ category: 1, expenseDate: -1, createdAt: -1 });

export const Expense = mongoose.model<IExpense>('Expense', expenseSchema);
