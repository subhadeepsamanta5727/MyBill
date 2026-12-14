import mongoose, { Schema, type Document } from 'mongoose';
import type { GstRate } from '../shared/index.js';

export interface IItem extends Document {
  name: string;
  category: string;
  sku: string;
  barcode: string;
  hsnCode: string;
  gstRate: GstRate;
  taxInclusive: boolean;
  baseUnit: string;
  secondaryUnit: string;
  conversionFactor: number;
  salePricePaise: number;
  purchasePricePaise: number;
  mrpPaise: number;
  saleDiscountPercent: number;
  purchaseDiscountPercent: number;
  currentStockBase: number;
  lowStockThresholdBase: number;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const itemSchema = new Schema<IItem>(
  {
    name: { type: String, required: true, trim: true, index: true },
    category: { type: String, default: '', trim: true, index: true },
    sku: { type: String, required: true, unique: true, trim: true, uppercase: true },
    barcode: { type: String, default: '', trim: true, index: true },
    hsnCode: { type: String, default: '', trim: true },
    gstRate: { type: Number, enum: [0, 5, 18, 40], default: 18 },
    taxInclusive: { type: Boolean, default: false },
    baseUnit: { type: String, required: true, uppercase: true, trim: true, default: 'PCS' },
    secondaryUnit: { type: String, default: '', uppercase: true, trim: true },
    conversionFactor: { type: Number, default: 1, min: 0.001 },
    salePricePaise: { type: Number, required: true, min: 0 },
    purchasePricePaise: { type: Number, default: 0, min: 0 },
    mrpPaise: { type: Number, default: 0, min: 0 },
    saleDiscountPercent: { type: Number, default: 0, min: 0, max: 100 },
    purchaseDiscountPercent: { type: Number, default: 0, min: 0, max: 100 },
    currentStockBase: { type: Number, default: 0 },
    lowStockThresholdBase: { type: Number, default: 5, min: 0 },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

itemSchema.index({ isActive: 1, name: 1 });
itemSchema.index({ isActive: 1, category: 1, name: 1 });

export const Item = mongoose.model<IItem>('Item', itemSchema);
