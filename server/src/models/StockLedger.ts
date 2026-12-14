import mongoose, { Schema, type Document, type Types } from 'mongoose';

export type StockLedgerRefType =
  | 'INVOICE_SALE'
  | 'INVOICE_PURCHASE'
  | 'CREDIT_NOTE'
  | 'ADJUSTMENT'
  | 'OPENING';

export interface IStockLedger extends Document {
  itemId: Types.ObjectId;
  itemName: string;
  sku: string;
  refType: StockLedgerRefType;
  refId?: Types.ObjectId;
  refNumber: string;
  baseQtyDelta: number;
  balanceAfterBase: number;
  unitCostPaise: number;
  note: string;
  createdBy?: Types.ObjectId;
  createdAt: Date;
}

const stockLedgerSchema = new Schema<IStockLedger>(
  {
    itemId: { type: Schema.Types.ObjectId, ref: 'Item', required: true, index: true },
    itemName: { type: String, required: true },
    sku: { type: String, default: '' },
    refType: {
      type: String,
      enum: ['INVOICE_SALE', 'INVOICE_PURCHASE', 'CREDIT_NOTE', 'ADJUSTMENT', 'OPENING'],
      required: true,
    },
    refId: { type: Schema.Types.ObjectId },
    refNumber: { type: String, default: '' },
    baseQtyDelta: { type: Number, required: true },
    balanceAfterBase: { type: Number, required: true },
    unitCostPaise: { type: Number, default: 0 },
    note: { type: String, default: '' },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

stockLedgerSchema.index({ itemId: 1, createdAt: -1 });

export const StockLedger = mongoose.model<IStockLedger>('StockLedger', stockLedgerSchema);
