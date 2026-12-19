import mongoose, { Schema, type Document } from 'mongoose';
import type { NormalPrinterTheme, PrintFormat, ThermalPrinterTheme } from '../shared/index.js';

export interface IBusinessProfile extends Document {
  key: string;
  legalName: string;
  tradeName: string;
  gstin: string;
  stateCode: string;
  address: string;
  phone: string;
  email: string;
  upiId: string;
  upiPayeeName: string;
  invoicePrefix: string;
  nextInvoiceSeq: number;
  purchasePrefix: string;
  nextPurchaseSeq: number;
  estimatePrefix: string;
  nextEstimateSeq: number;
  creditNotePrefix: string;
  nextCreditNoteSeq: number;
  paymentInPrefix: string;
  nextPaymentInSeq: number;
  paymentOutPrefix: string;
  nextPaymentOutSeq: number;
  expensePrefix: string;
  nextExpenseSeq: number;
  showLineGst: boolean;
  enableGstOnSale: boolean;
  enableStockHandling: boolean;
  showChallanNumber: boolean;
  defaultPrintFormat: PrintFormat;
  normalTheme: NormalPrinterTheme;
  thermalTheme: ThermalPrinterTheme;
  invoiceColor: string;
  showQrOnPrint: boolean;
  showTermsOnPrint: boolean;
  invoiceFooterNote: string;
  logoDataUrl: string;
  signatureDataUrl: string;
  createdAt: Date;
  updatedAt: Date;
}

const businessProfileSchema = new Schema<IBusinessProfile>(
  {
    key: { type: String, required: true, unique: true, default: 'DEFAULT' },
    legalName: { type: String, required: true, trim: true },
    tradeName: { type: String, required: true, trim: true },
    gstin: { type: String, default: '', uppercase: true, trim: true },
    stateCode: { type: String, required: true, default: '27' },
    address: { type: String, default: '' },
    phone: { type: String, default: '' },
    email: { type: String, default: '' },
    upiId: { type: String, required: true, trim: true },
    upiPayeeName: { type: String, default: '' },
    invoicePrefix: { type: String, default: 'INV-', maxlength: 8 },
    nextInvoiceSeq: { type: Number, default: 1, min: 1 },
    purchasePrefix: { type: String, default: 'PUR-', maxlength: 8 },
    nextPurchaseSeq: { type: Number, default: 1, min: 1 },
    estimatePrefix: { type: String, default: 'EST-', maxlength: 8 },
    nextEstimateSeq: { type: Number, default: 1, min: 1 },
    creditNotePrefix: { type: String, default: 'CN-', maxlength: 8 },
    nextCreditNoteSeq: { type: Number, default: 1, min: 1 },
    paymentInPrefix: { type: String, default: 'RCPT-', maxlength: 8 },
    nextPaymentInSeq: { type: Number, default: 1, min: 1 },
    paymentOutPrefix: { type: String, default: 'PAY-', maxlength: 8 },
    nextPaymentOutSeq: { type: Number, default: 1, min: 1 },
    expensePrefix: { type: String, default: 'EXP-', maxlength: 8 },
    nextExpenseSeq: { type: Number, default: 1, min: 1 },
    showLineGst: { type: Boolean, default: true },
    enableGstOnSale: { type: Boolean, default: true },
    enableStockHandling: { type: Boolean, default: true },
    showChallanNumber: { type: Boolean, default: true },
    defaultPrintFormat: { type: String, enum: ['A4', 'THERMAL'], default: 'A4' },
    normalTheme: {
      type: String,
      enum: ['CRIMSON_CLASSIC', 'EXECUTIVE_CLEAN', 'GST_GRID_PRO'],
      default: 'CRIMSON_CLASSIC',
    },
    thermalTheme: {
      type: String,
      enum: ['THERMAL_80MM_STD', 'THERMAL_80MM_COMPACT', 'THERMAL_58MM_MINI'],
      default: 'THERMAL_80MM_STD',
    },
    invoiceColor: { type: String, default: '#dc2626' },
    showQrOnPrint: { type: Boolean, default: true },
    showTermsOnPrint: { type: Boolean, default: true },
    invoiceFooterNote: {
      type: String,
      default: 'Thank you for your business! Goods once sold are subject to store terms.',
    },
    logoDataUrl: { type: String, default: '' },
    signatureDataUrl: { type: String, default: '' },
  },
  { timestamps: true }
);

export const BusinessProfile = mongoose.model<IBusinessProfile>(
  'BusinessProfile',
  businessProfileSchema
);
