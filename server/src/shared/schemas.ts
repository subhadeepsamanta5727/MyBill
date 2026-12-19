import { z } from 'zod';
import {
  EXPENSE_CATEGORIES,
  GST_RATES,
  INVOICE_TYPES,
  NORMAL_PRINTER_THEMES,
  PARTY_TYPES,
  PAYMENT_MODES,
  PRINT_FORMATS,
  THERMAL_PRINTER_THEMES,
  USER_ROLES,
} from './constants.js';

export const gstRateSchema = z
  .number()
  .refine((v): v is (typeof GST_RATES)[number] => (GST_RATES as readonly number[]).includes(v), {
    message: 'GST rate must be 0, 5, 18, or 40',
  });

export const stateCodeSchema = z
  .string()
  .trim()
  .regex(/^\d{2}$/, 'State code must be 2 digits (e.g. 27)');

export const gstinSchema = z
  .string()
  .trim()
  .toUpperCase()
  .refine(
    (v) => v === '' || /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/.test(v),
    'Invalid 15-character GSTIN'
  );

export const businessProfileSchema = z.object({
  legalName: z.string().trim().min(2, 'Legal name is required'),
  tradeName: z.string().trim().min(2, 'Trade name is required'),
  gstin: gstinSchema.default(''),
  stateCode: stateCodeSchema,
  address: z.string().trim().default(''),
  phone: z.string().trim().default(''),
  email: z.string().trim().email().or(z.literal('')).default(''),
  upiId: z.string().trim().min(3, 'UPI ID is required for QR billing'),
  upiPayeeName: z.string().trim().default(''),
  invoicePrefix: z
    .string()
    .trim()
    .min(1)
    .max(8, 'Prefix max 8 chars so invoice number stays <= 16 chars')
    .default('INV-'),
  nextInvoiceSeq: z.number().int().min(1).default(1),
  purchasePrefix: z.string().trim().min(1).max(8).default('PUR-'),
  nextPurchaseSeq: z.number().int().min(1).default(1),
  estimatePrefix: z.string().trim().min(1).max(8).default('EST-'),
  nextEstimateSeq: z.number().int().min(1).default(1),
  creditNotePrefix: z.string().trim().min(1).max(8).default('CN-'),
  nextCreditNoteSeq: z.number().int().min(1).default(1),
  showLineGst: z.boolean().default(true),
  enableGstOnSale: z.boolean().default(true),
  enableStockHandling: z.boolean().default(true),
  showChallanNumber: z.boolean().default(true),
  defaultPrintFormat: z.enum(PRINT_FORMATS).default('A4'),
  normalTheme: z.enum(NORMAL_PRINTER_THEMES).default('CRIMSON_CLASSIC'),
  thermalTheme: z.enum(THERMAL_PRINTER_THEMES).default('THERMAL_80MM_STD'),
  invoiceColor: z
    .string()
    .trim()
    .regex(/^#[0-9a-fA-F]{6}$/, 'Invalid hex color')
    .default('#dc2626'),
  showQrOnPrint: z.boolean().default(true),
  showTermsOnPrint: z.boolean().default(true),
  invoiceFooterNote: z
    .string()
    .trim()
    .default('Thank you for your business! Goods once sold are subject to store terms.'),
  logoDataUrl: z.string().default(''),
  signatureDataUrl: z.string().default(''),
});

export const businessPreferencesPatchSchema = z.object({
  showLineGst: z.boolean().optional(),
  enableGstOnSale: z.boolean().optional(),
  enableStockHandling: z.boolean().optional(),
  showChallanNumber: z.boolean().optional(),
  defaultPrintFormat: z.enum(PRINT_FORMATS).optional(),
  normalTheme: z.enum(NORMAL_PRINTER_THEMES).optional(),
  thermalTheme: z.enum(THERMAL_PRINTER_THEMES).optional(),
  invoiceColor: z
    .string()
    .trim()
    .regex(/^#[0-9a-fA-F]{6}$/, 'Invalid hex color')
    .optional(),
  showQrOnPrint: z.boolean().optional(),
  showTermsOnPrint: z.boolean().optional(),
  invoiceFooterNote: z.string().trim().max(1000).optional(),
  logoDataUrl: z.string().optional(),
  signatureDataUrl: z.string().optional(),
});

export const categoryInputSchema = z.object({
  name: z.string().trim().min(1, 'Category name is required').max(60),
});

export const itemInputSchema = z.object({
  name: z.string().trim().min(1, 'Item name is required'),
  category: z.string().trim().default(''),
  sku: z.string().trim().min(1, 'SKU is required'),
  barcode: z.string().trim().default(''),
  hsnCode: z.string().trim().default(''),
  gstRate: gstRateSchema.default(18),
  taxInclusive: z.boolean().default(false),
  baseUnit: z.string().trim().min(1).toUpperCase().default('PCS'),
  secondaryUnit: z.string().trim().toUpperCase().default(''),
  conversionFactor: z.number().positive().default(1),
  salePricePaise: z.number().int().nonnegative(),
  purchasePricePaise: z.number().int().nonnegative().default(0),
  mrpPaise: z.number().int().nonnegative().default(0),
  saleDiscountPercent: z.number().min(0).max(100).default(0),
  purchaseDiscountPercent: z.number().min(0).max(100).default(0),
  currentStockBase: z.number().default(0),
  lowStockThresholdBase: z.number().nonnegative().default(5),
  isActive: z.boolean().default(true),
});

export const partyInputSchema = z.object({
  name: z.string().trim().min(1, 'Party name is required'),
  type: z.enum(PARTY_TYPES).default('CUSTOMER'),
  phone: z.string().trim().default(''),
  email: z.string().trim().email().or(z.literal('')).default(''),
  address: z.string().trim().default(''),
  gstin: gstinSchema.default(''),
  stateCode: stateCodeSchema.default('27'),
  openingBalancePaise: z.number().int().default(0),
});

export const invoiceLineInputSchema = z.object({
  itemId: z.string().min(1),
  unitUsed: z.enum(['BASE', 'SECONDARY']).default('BASE'),
  enteredQty: z.number().positive('Quantity must be > 0'),
  unitPricePaise: z.number().int().nonnegative(),
  discountMode: z.enum(['FLAT', 'PERCENT']).optional(),
  discountPaise: z.number().int().nonnegative().optional(),
  discountPercent: z.number().min(0).max(100).optional(),
  serialNumber: z.string().trim().max(120).optional(),
});

export const createInvoiceSchema = z.object({
  invoiceType: z.enum(INVOICE_TYPES).default('SALE'),
  invoiceDate: z.string().optional(),
  partyId: z.string().min(1, 'Party is required'),
  placeOfSupplyStateCode: stateCodeSchema.optional(),
  lines: z.array(invoiceLineInputSchema).min(1, 'At least one item is required'),
  billDiscountMode: z.enum(['FLAT', 'PERCENT']).optional(),
  billDiscountPaise: z.number().int().nonnegative().optional(),
  billDiscountPercent: z.number().min(0).max(100).optional(),
  shippingLabel: z.string().trim().max(40).optional(),
  shippingPaise: z.number().int().nonnegative().optional(),
  otherChargesPaise: z.number().int().nonnegative().optional(),
  extraCharges: z
    .array(
      z.object({
        label: z.string().trim().min(1).max(40),
        amountPaise: z.number().int().nonnegative(),
      })
    )
    .optional(),
  paidPaise: z.number().int().nonnegative().default(0),
  paymentMode: z.enum(PAYMENT_MODES).default('CASH'),
  paymentRef: z.string().trim().default(''),
  enableRoundOff: z.boolean().default(true),
  gstEnabled: z.boolean().optional(),
  challanNumber: z.string().trim().max(40).optional(),
  billImageUrl: z.string().trim().optional(),
  billImagePublicId: z.string().trim().optional(),
  notes: z.string().trim().default(''),
  customerSignatureDataUrl: z.string().optional(),
  sourceEstimateId: z.string().optional(),
});

export const quickSaleLineSchema = z.object({
  amountPaise: z.number().int().positive('Amount must be > 0'),
  qty: z.number().positive().default(1),
  unitPricePaise: z.number().int().nonnegative().optional(),
});

export const createQuickSaleSchema = z.object({
  invoiceDate: z.string().optional(),
  partyId: z.string().optional(),
  lines: z.array(quickSaleLineSchema).min(1, 'Enter at least one amount'),
  billDiscountPaise: z.number().int().nonnegative().default(0),
  paidPaise: z.number().int().nonnegative().optional(),
  paymentMode: z.enum(['CASH', 'UPI', 'BANK_TRANSFER', 'CHEQUE']).default('CASH'),
  paymentRef: z.string().trim().default(''),
  billImageUrl: z.string().trim().optional(),
  billImagePublicId: z.string().trim().optional(),
  notes: z.string().trim().default(''),
});

export const createQuickPurchaseSchema = z
  .object({
    invoiceDate: z.string().optional(),
    partyId: z.string().optional(),
    vendorName: z.string().trim().optional(),
    vendorBillNo: z.string().trim().default(''),
    totalAmountPaise: z.number().int().positive('Total amount must be greater than 0'),
    paidPaise: z.number().int().nonnegative().default(0),
    paymentMode: z.enum(['CASH', 'UPI', 'BANK_TRANSFER', 'CHEQUE']).default('CASH'),
    paymentRef: z.string().trim().default(''),
    notes: z.string().trim().default(''),
    billImageUrl: z.string().trim().optional(),
    billImagePublicId: z.string().trim().optional(),
  })
  .refine((d) => Boolean(d.partyId || (d.vendorName && d.vendorName.trim().length > 0)), {
    message: 'Select or enter a vendor name',
  });

export const paymentAllocationSchema = z.object({
  invoiceId: z.string().min(1),
  allocatedPaise: z.number().int().positive(),
});

export const createPaymentSchema = z
  .object({
    direction: z.enum(['IN', 'OUT']),
    partyId: z.string().min(1),
    paymentDate: z.string().optional(),
    amountPaise: z.number().int().nonnegative().default(0),
    discountPaise: z.number().int().nonnegative().default(0),
    mode: z.enum(['CASH', 'UPI', 'BANK_TRANSFER', 'CHEQUE']).default('UPI'),
    referenceNo: z.string().trim().default(''),
    proofImageUrl: z.string().trim().optional(),
    proofImagePublicId: z.string().trim().optional(),
    notes: z.string().trim().default(''),
    allocations: z.array(paymentAllocationSchema).default([]),
  })
  .refine((d) => d.amountPaise + d.discountPaise > 0, {
    message: 'Payment amount or discount must be > 0',
    path: ['amountPaise'],
  });

export const stockAdjustmentSchema = z.object({
  itemId: z.string().min(1),
  baseQtyDelta: z.number().refine((n) => n !== 0, 'Adjustment delta cannot be 0'),
  note: z.string().trim().min(2, 'Reason is required'),
});

export const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(4),
});

export const createUserSchema = z.object({
  name: z.string().trim().min(2),
  email: z.string().trim().email(),
  password: z.string().min(6),
  role: z.enum(USER_ROLES),
});

export const expenseInputSchema = z.object({
  expenseDate: z.string().optional(),
  category: z.enum(EXPENSE_CATEGORIES).default('OTHER'),
  title: z.string().trim().min(2, 'Expense description is required'),
  vendorName: z.string().trim().default(''),
  amountPaise: z.number().int().positive('Amount must be > 0'),
  gstPaise: z.number().int().nonnegative().default(0),
  paymentMode: z.enum(['CASH', 'UPI', 'BANK_TRANSFER', 'CHEQUE']).default('UPI'),
  referenceNo: z.string().trim().default(''),
  proofImageUrl: z.string().trim().optional(),
  proofImagePublicId: z.string().trim().optional(),
  notes: z.string().trim().default(''),
});

export type BusinessProfileDto = z.infer<typeof businessProfileSchema> & { _id?: string };
export type ItemInputDto = z.infer<typeof itemInputSchema>;
export type PartyInputDto = z.infer<typeof partyInputSchema>;
export type CreateInvoiceDto = z.infer<typeof createInvoiceSchema>;
export type CreateQuickSaleDto = z.infer<typeof createQuickSaleSchema>;
export type CreateQuickPurchaseDto = z.infer<typeof createQuickPurchaseSchema>;
export type CreatePaymentDto = z.infer<typeof createPaymentSchema>;
export type StockAdjustmentDto = z.infer<typeof stockAdjustmentSchema>;
export type ExpenseInputDto = z.infer<typeof expenseInputSchema>;
