import type {
  BusinessProfileDto,
  ExpenseCategory,
  GstRate,
  InvoiceType,
  PartyType,
  PaymentMode,
  UserRole,
} from '../shared';

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
}

export interface CategoryRecord {
  _id: string;
  name: string;
}

export interface ItemRecord {
  _id: string;
  name: string;
  category?: string;
  sku: string;
  barcode?: string;
  hsnCode?: string;
  gstRate: GstRate;
  taxInclusive: boolean;
  baseUnit: string;
  secondaryUnit?: string;
  conversionFactor: number;
  salePricePaise: number;
  purchasePricePaise: number;
  mrpPaise: number;
  saleDiscountPercent: number;
  purchaseDiscountPercent: number;
  currentStockBase: number;
  lowStockThresholdBase: number;
  isActive: boolean;
}

export interface PartyRecord {
  _id: string;
  name: string;
  type: PartyType;
  phone?: string;
  email?: string;
  address?: string;
  gstin?: string;
  stateCode: string;
  openingBalancePaise: number;
  currentBalancePaise: number;
  isWalkIn?: boolean;
}

export interface InvoiceLineRecord {
  itemId: string;
  itemName: string;
  sku?: string;
  hsnCode?: string;
  serialNumber?: string;
  unitUsed: 'BASE' | 'SECONDARY';
  unitLabel: string;
  enteredQty: number;
  baseQty: number;
  unitPricePaise: number;
  discountMode?: 'FLAT' | 'PERCENT';
  discountPaise: number;
  discountAppliedPaise?: number;
  discountPercent?: number;
  gstRate: GstRate;
  taxInclusive: boolean;
  taxableValuePaise: number;
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
  totalTaxPaise?: number;
  lineTotalPaise: number;
}

export interface InvoiceRecord {
  _id: string;
  invoiceNumber: string;
  invoiceType: InvoiceType;
  invoiceDate: string;
  isQuickSale?: boolean;
  gstEnabled?: boolean;
  challanNumber?: string;
  billImageUrl?: string;
  billImagePublicId?: string;
  partyId: string;
  sellerSnapshot?: {
    legalName?: string;
    tradeName?: string;
    gstin?: string;
    stateCode?: string;
    address?: string;
    phone?: string;
    upiId?: string;
    upiPayeeName?: string;
    logoDataUrl?: string;
    signatureDataUrl?: string;
  };
  customerSnapshot: {
    name: string;
    phone?: string;
    address?: string;
    gstin?: string;
    stateCode: string;
  };
  placeOfSupplyStateCode: string;
  isIntraState: boolean;
  lines: InvoiceLineRecord[];
  subTotalTaxablePaise: number;
  totalDiscountPaise?: number;
  totalCgstPaise: number;
  totalSgstPaise: number;
  totalIgstPaise: number;
  totalTaxPaise: number;
  billDiscountPaise: number;
  shippingLabel?: string;
  shippingPaise: number;
  otherChargesPaise: number;
  extraCharges?: Array<{ label: string; amountPaise: number }>;
  roundOffPaise: number;
  grandTotalPaise: number;
  paidPaise: number;
  balanceDuePaise: number;
  paymentStatus: 'UNPAID' | 'PARTIAL' | 'PAID' | 'CONVERTED';
  paymentMode: PaymentMode;
  paymentRef?: string;
  notes?: string;
  customerSignatureDataUrl?: string;
}

export interface PaymentRecord {
  _id: string;
  paymentNumber: string;
  direction: 'IN' | 'OUT';
  partyId: string;
  partyName: string;
  paymentDate: string;
  amountPaise: number;
  discountPaise: number;
  mode: string;
  referenceNo?: string;
  proofImageUrl?: string;
  notes?: string;
}

export interface ExpenseRecord {
  _id: string;
  expenseNumber: string;
  expenseDate: string;
  category: ExpenseCategory;
  title: string;
  vendorName?: string;
  amountPaise: number;
  gstPaise: number;
  paymentMode: string;
  referenceNo?: string;
  proofImageUrl?: string;
  notes?: string;
}

export interface DashboardSummary {
  todaySalesPaise: number;
  todayInvoiceCount: number;
  todayExpensesPaise: number;
  totalReceivablePaise: number;
  totalPayablePaise: number;
  lowStockCount: number;
  stockValuationPaise: number;
  recentInvoices: InvoiceRecord[];
  lowStockItems: ItemRecord[];
}

export interface DayBookEntry {
  _id: string;
  date: string;
  docNumber: string;
  type: string;
  partyName: string;
  mode: string;
  amountPaise: number;
  status: string;
}

export interface DayBookReport {
  entries: DayBookEntry[];
  totals: {
    salesPaise: number;
    purchasesPaise: number;
    moneyInPaise: number;
    moneyOutPaise: number;
    expensesPaise: number;
    paymentLeftDuePaise: number;
    payableDuePaise: number;
    cashInHandPaise: number;
  };
}

export interface PartyLedgerEntry {
  _id: string;
  partyId: string;
  partyName: string;
  refType: string;
  refId: string;
  refNumber: string;
  debitPaise: number;
  creditPaise: number;
  balanceAfterPaise: number;
  note: string;
  createdAt: string;
}

export interface PartyLedgerResponse {
  party: PartyRecord;
  ledger: PartyLedgerEntry[];
  openInvoices: InvoiceRecord[];
  summary: {
    openingBalancePaise: number;
    totalDebitPaise: number;
    totalCreditPaise: number;
    closingBalancePaise: number;
    from: string | null;
    to: string | null;
  };
}

export interface StockLedgerEntry {
  _id: string;
  itemId: string;
  itemName: string;
  sku: string;
  refType: string;
  refNumber: string;
  baseQtyDelta: number;
  balanceAfterBase: number;
  unitCostPaise: number;
  note: string;
  createdAt: string;
}

export interface StockSummaryRow {
  _id: string;
  name: string;
  sku: string;
  hsnCode?: string;
  baseUnit: string;
  secondaryUnit?: string;
  conversionFactor: number;
  currentStockBase: number;
  lowStockThresholdBase: number;
  isLowStock: boolean;
  purchasePricePaise: number;
  salePricePaise: number;
  stockValuePaise: number;
  retailValuePaise: number;
}

export interface StockSummaryReport {
  rows: StockSummaryRow[];
  totals: {
    totalStockValuePaise: number;
    totalRetailValuePaise: number;
    lowStockCount: number;
  };
}

export interface ItemProfitRow {
  itemId: string;
  itemName: string;
  sku: string;
  soldQtyBase: number;
  returnedQtyBase: number;
  netQtyBase: number;
  revenueTaxablePaise: number;
  cogsPaise: number;
  grossProfitPaise: number;
  marginPercent: number;
}

export interface ItemProfitReport {
  rows: ItemProfitRow[];
  totals: {
    revenueTaxablePaise: number;
    cogsPaise: number;
    grossProfitPaise: number;
  };
}

export interface HsnSummaryRow {
  hsnCode: string;
  uqc: string;
  gstRate: number;
  totalQty: number;
  taxableValuePaise: number;
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
  totalTaxPaise: number;
  totalValuePaise: number;
}

export interface GstReport {
  gstr1: {
    b2bCount: number;
    b2cCount: number;
    invoices: InvoiceRecord[];
  };
  hsnSummary: HsnSummaryRow[];
  gstr3b: {
    outwardSupplies: {
      taxablePaise: number;
      cgstPaise: number;
      sgstPaise: number;
      igstPaise: number;
      totalTaxPaise: number;
    };
    inwardItc: {
      taxablePaise: number;
      cgstPaise: number;
      sgstPaise: number;
      igstPaise: number;
      totalTaxPaise: number;
    };
    netTaxPayable: {
      cgstPaise: number;
      sgstPaise: number;
      igstPaise: number;
      totalPaise: number;
    };
  };
}

export type { BusinessProfileDto };
