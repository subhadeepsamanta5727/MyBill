import mongoose, { Schema, type Document, type Types } from 'mongoose';
import type { GstRate, InvoiceType, PaymentMode } from '../shared/index.js';

export interface IInvoiceLine {
  itemId?: Types.ObjectId;
  itemName: string;
  sku: string;
  hsnCode: string;
  serialNumber?: string;
  unitUsed: 'BASE' | 'SECONDARY';
  unitLabel: string;
  enteredQty: number;
  conversionFactor: number;
  baseQty: number;
  unitPricePaise: number;
  baseUnitPricePaise: number;
  purchaseCostPaise: number;
  discountAppliedPaise: number;
  taxInclusive: boolean;
  gstRate: GstRate;
  taxableValuePaise: number;
  cgstRate: number;
  sgstRate: number;
  igstRate: number;
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
  totalTaxPaise: number;
  lineTotalPaise: number;
}

export interface IInvoice extends Document {
  invoiceType: InvoiceType;
  invoiceNumber: string;
  invoiceDate: Date;
  partyId: Types.ObjectId;
  placeOfSupplyStateCode: string;
  isIntraState: boolean;
  sellerSnapshot: {
    legalName: string;
    tradeName: string;
    gstin: string;
    stateCode: string;
    address: string;
    phone: string;
    upiId: string;
    upiPayeeName: string;
    logoDataUrl: string;
    signatureDataUrl: string;
  };
  customerSnapshot: {
    name: string;
    type: string;
    phone: string;
    address: string;
    gstin: string;
    stateCode: string;
  };
  lines: IInvoiceLine[];
  subTotalTaxablePaise: number;
  totalDiscountPaise: number;
  totalCgstPaise: number;
  totalSgstPaise: number;
  totalIgstPaise: number;
  totalTaxPaise: number;
  billDiscountPaise: number;
  shippingLabel?: string;
  shippingPaise: number;
  otherChargesPaise: number;
  extraCharges?: Array<{ label: string; amountPaise: number }>;
  beforeRoundOffPaise: number;
  roundOffPaise: number;
  grandTotalPaise: number;
  paidPaise: number;
  balanceDuePaise: number;
  paymentStatus: 'UNPAID' | 'PARTIAL' | 'PAID' | 'CONVERTED';
  paymentMode: PaymentMode;
  isQuickSale?: boolean;
  gstEnabled?: boolean;
  challanNumber?: string;
  billImageUrl?: string;
  billImagePublicId?: string;
  notes: string;
  customerSignatureDataUrl: string;
  sourceEstimateId?: Types.ObjectId;
  convertedToInvoiceId?: Types.ObjectId;
  createdBy?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const invoiceLineSchema = new Schema<IInvoiceLine>(
  {
    itemId: { type: Schema.Types.ObjectId, ref: 'Item', required: false },
    itemName: { type: String, required: true },
    sku: { type: String, default: '' },
    hsnCode: { type: String, default: '' },
    serialNumber: { type: String, default: '' },
    unitUsed: { type: String, enum: ['BASE', 'SECONDARY'], required: true },
    unitLabel: { type: String, required: true },
    enteredQty: { type: Number, required: true },
    conversionFactor: { type: Number, required: true },
    baseQty: { type: Number, required: true },
    unitPricePaise: { type: Number, required: true },
    baseUnitPricePaise: { type: Number, required: true },
    purchaseCostPaise: { type: Number, default: 0 },
    discountAppliedPaise: { type: Number, default: 0 },
    taxInclusive: { type: Boolean, required: true },
    gstRate: { type: Number, enum: [0, 5, 18, 40], required: true },
    taxableValuePaise: { type: Number, required: true },
    cgstRate: { type: Number, required: true },
    sgstRate: { type: Number, required: true },
    igstRate: { type: Number, required: true },
    cgstPaise: { type: Number, required: true },
    sgstPaise: { type: Number, required: true },
    igstPaise: { type: Number, required: true },
    totalTaxPaise: { type: Number, required: true },
    lineTotalPaise: { type: Number, required: true },
  },
  { _id: false }
);

const invoiceSchema = new Schema<IInvoice>(
  {
    invoiceType: {
      type: String,
      enum: ['SALE', 'PURCHASE', 'ESTIMATE', 'CREDIT_NOTE'],
      required: true,
      index: true,
    },
    invoiceNumber: { type: String, required: true, unique: true, maxlength: 16 },
    invoiceDate: { type: Date, required: true, index: true },
    partyId: { type: Schema.Types.ObjectId, ref: 'Party', required: true, index: true },
    placeOfSupplyStateCode: { type: String, required: true },
    isIntraState: { type: Boolean, required: true },
    sellerSnapshot: {
      legalName: { type: String, required: true },
      tradeName: { type: String, required: true },
      gstin: { type: String, default: '' },
      stateCode: { type: String, required: true },
      address: { type: String, default: '' },
      phone: { type: String, default: '' },
      upiId: { type: String, required: true },
      upiPayeeName: { type: String, default: '' },
      logoDataUrl: { type: String, default: '' },
      signatureDataUrl: { type: String, default: '' },
    },
    customerSnapshot: {
      name: { type: String, required: true },
      type: { type: String, required: true },
      phone: { type: String, default: '' },
      address: { type: String, default: '' },
      gstin: { type: String, default: '' },
      stateCode: { type: String, required: true },
    },
    lines: { type: [invoiceLineSchema], required: true },
    subTotalTaxablePaise: { type: Number, required: true },
    totalDiscountPaise: { type: Number, default: 0 },
    totalCgstPaise: { type: Number, required: true },
    totalSgstPaise: { type: Number, required: true },
    totalIgstPaise: { type: Number, required: true },
    totalTaxPaise: { type: Number, required: true },
    billDiscountPaise: { type: Number, default: 0 },
    shippingLabel: { type: String, default: 'Shipping Charges', maxlength: 40 },
    shippingPaise: { type: Number, default: 0 },
    otherChargesPaise: { type: Number, default: 0 },
    extraCharges: {
      type: [
        {
          label: { type: String, required: true, maxlength: 40 },
          amountPaise: { type: Number, required: true },
        },
      ],
      default: [],
    },
    beforeRoundOffPaise: { type: Number, required: true },
    roundOffPaise: { type: Number, required: true },
    grandTotalPaise: { type: Number, required: true },
    paidPaise: { type: Number, default: 0 },
    balanceDuePaise: { type: Number, required: true },
    paymentStatus: {
      type: String,
      enum: ['UNPAID', 'PARTIAL', 'PAID', 'CONVERTED'],
      default: 'UNPAID',
      index: true,
    },
    paymentMode: {
      type: String,
      enum: ['CASH', 'UPI', 'BANK_TRANSFER', 'CARD', 'CHEQUE', 'CREDIT'],
      default: 'CASH',
    },
    isQuickSale: { type: Boolean, default: false },
    gstEnabled: { type: Boolean, default: true },
    challanNumber: { type: String, default: '', trim: true },
    billImageUrl: { type: String, default: '', trim: true },
    billImagePublicId: { type: String, default: '', trim: true },
    notes: { type: String, default: '' },
    customerSignatureDataUrl: { type: String, default: '' },
    sourceEstimateId: { type: Schema.Types.ObjectId, ref: 'Invoice' },
    convertedToInvoiceId: { type: Schema.Types.ObjectId, ref: 'Invoice' },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

invoiceSchema.index({ invoiceDate: -1, createdAt: -1 });
invoiceSchema.index({ invoiceType: 1, invoiceDate: -1, createdAt: -1 });
invoiceSchema.index({ partyId: 1, invoiceDate: -1, createdAt: -1 });
invoiceSchema.index({ invoiceType: 1, paymentStatus: 1, invoiceDate: -1 });

export const Invoice = mongoose.model<IInvoice>('Invoice', invoiceSchema);
