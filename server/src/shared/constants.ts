export const GST_RATES = [0, 5, 18, 40] as const;
export type GstRate = (typeof GST_RATES)[number];

export const BASE_UNITS = ['PCS', 'MTR', 'KG', 'LTR', 'GM', 'BOX', 'SET', 'PAIR', 'DOZ'] as const;
export const SECONDARY_UNITS = ['', 'BOX', 'CTN', 'PACK', 'BAG', 'CASE', 'ROLL', 'DOZ', 'BUNDLE'] as const;

export const PARTY_TYPES = ['CUSTOMER', 'SUPPLIER', 'BOTH'] as const;
export type PartyType = (typeof PARTY_TYPES)[number];

export const INVOICE_TYPES = ['SALE', 'PURCHASE', 'ESTIMATE', 'CREDIT_NOTE'] as const;
export type InvoiceType = (typeof INVOICE_TYPES)[number];

export const PAYMENT_MODES = ['CASH', 'UPI', 'BANK_TRANSFER', 'CARD', 'CHEQUE', 'CREDIT'] as const;
export type PaymentMode = (typeof PAYMENT_MODES)[number];

export const USER_ROLES = ['ADMIN', 'CASHIER', 'ACCOUNTANT'] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const EXPENSE_CATEGORIES = [
  'RENT',
  'ELECTRICITY',
  'SALARY',
  'TRANSPORT',
  'PACKAGING',
  'MAINTENANCE',
  'MARKETING',
  'OFFICE',
  'OTHER',
] as const;
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

export const PRINT_FORMATS = ['A4', 'THERMAL'] as const;
export type PrintFormat = (typeof PRINT_FORMATS)[number];

export const NORMAL_PRINTER_THEMES = [
  'CRIMSON_CLASSIC',
  'EXECUTIVE_CLEAN',
  'GST_GRID_PRO',
] as const;
export type NormalPrinterTheme = (typeof NORMAL_PRINTER_THEMES)[number];

export const THERMAL_PRINTER_THEMES = [
  'THERMAL_80MM_STD',
  'THERMAL_80MM_COMPACT',
  'THERMAL_58MM_MINI',
] as const;
export type ThermalPrinterTheme = (typeof THERMAL_PRINTER_THEMES)[number];

export const INVOICE_COLOR_PRESETS = [
  { id: 'CRIMSON', label: 'Crimson Red', hex: '#dc2626' },
  { id: 'ROYAL_BLUE', label: 'Royal Blue', hex: '#2563eb' },
  { id: 'EMERALD', label: 'Emerald Green', hex: '#059669' },
  { id: 'INDIGO', label: 'Indigo', hex: '#4f46e5' },
  { id: 'TEAL', label: 'Ocean Teal', hex: '#0d9488' },
  { id: 'AMBER', label: 'Warm Amber', hex: '#d97706' },
  { id: 'MAROON', label: 'Classic Maroon', hex: '#881337' },
  { id: 'CHARCOAL', label: 'Slate Black', hex: '#1f2937' },
] as const;

export interface IndianState {
  code: string;
  name: string;
}

export const INDIAN_STATES: IndianState[] = [
  { code: '01', name: 'Jammu and Kashmir' },
  { code: '02', name: 'Himachal Pradesh' },
  { code: '03', name: 'Punjab' },
  { code: '04', name: 'Chandigarh' },
  { code: '05', name: 'Uttarakhand' },
  { code: '06', name: 'Haryana' },
  { code: '07', name: 'Delhi' },
  { code: '08', name: 'Rajasthan' },
  { code: '09', name: 'Uttar Pradesh' },
  { code: '10', name: 'Bihar' },
  { code: '11', name: 'Sikkim' },
  { code: '12', name: 'Arunachal Pradesh' },
  { code: '13', name: 'Nagaland' },
  { code: '14', name: 'Manipur' },
  { code: '15', name: 'Mizoram' },
  { code: '16', name: 'Tripura' },
  { code: '17', name: 'Meghalaya' },
  { code: '18', name: 'Assam' },
  { code: '19', name: 'West Bengal' },
  { code: '20', name: 'Jharkhand' },
  { code: '21', name: 'Odisha' },
  { code: '22', name: 'Chhattisgarh' },
  { code: '23', name: 'Madhya Pradesh' },
  { code: '24', name: 'Gujarat' },
  { code: '26', name: 'Dadra & Nagar Haveli and Daman & Diu' },
  { code: '27', name: 'Maharashtra' },
  { code: '29', name: 'Karnataka' },
  { code: '30', name: 'Goa' },
  { code: '31', name: 'Lakshadweep' },
  { code: '32', name: 'Kerala' },
  { code: '33', name: 'Tamil Nadu' },
  { code: '34', name: 'Puducherry' },
  { code: '35', name: 'Andaman & Nicobar Islands' },
  { code: '36', name: 'Telangana' },
  { code: '37', name: 'Andhra Pradesh' },
  { code: '38', name: 'Ladakh' },
  { code: '97', name: 'Other Territory' },
];

export function getStateName(code: string): string {
  return INDIAN_STATES.find((s) => s.code === code)?.name ?? `State ${code}`;
}

export function formatINR(paise: number, showSign = false): string {
  const safePaise = Math.round(paise);
  const absRupees = Math.abs(safePaise) / 100;
  const formatted = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(absRupees);
  if (safePaise < 0) return `-₹${formatted}`;
  if (showSign && safePaise > 0) return `+₹${formatted}`;
  return `₹${formatted}`;
}

export function paiseToRupeesInput(paise: number): string {
  return (Math.round(paise) / 100).toFixed(2);
}

export function rupeesToPaise(rupees: number | string): number {
  const num = typeof rupees === 'string' ? Number.parseFloat(rupees) : rupees;
  if (!Number.isFinite(num)) return 0;
  return Math.round(num * 100);
}

const ONES = [
  '',
  'One',
  'Two',
  'Three',
  'Four',
  'Five',
  'Six',
  'Seven',
  'Eight',
  'Nine',
  'Ten',
  'Eleven',
  'Twelve',
  'Thirteen',
  'Fourteen',
  'Fifteen',
  'Sixteen',
  'Seventeen',
  'Eighteen',
  'Nineteen',
];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

function twoDigitsWords(n: number): string {
  if (n < 20) return ONES[n];
  return `${TENS[Math.floor(n / 10)]}${n % 10 ? ` ${ONES[n % 10]}` : ''}`;
}

function numberToIndianWords(n: number): string {
  if (n === 0) return 'Zero';
  let rem = Math.floor(Math.abs(n));
  const parts: string[] = [];

  const crores = Math.floor(rem / 10000000);
  rem %= 10000000;
  if (crores > 0) parts.push(`${numberToIndianWords(crores)} Crore`);

  const lakhs = Math.floor(rem / 100000);
  rem %= 100000;
  if (lakhs > 0) parts.push(`${twoDigitsWords(lakhs)} Lakh`);

  const thousands = Math.floor(rem / 1000);
  rem %= 1000;
  if (thousands > 0) parts.push(`${twoDigitsWords(thousands)} Thousand`);

  const hundreds = Math.floor(rem / 100);
  rem %= 100;
  if (hundreds > 0) parts.push(`${ONES[hundreds]} Hundred`);

  if (rem > 0) parts.push(twoDigitsWords(rem));

  return parts.join(' ').trim();
}

export function amountInWordsINR(paise: number): string {
  const safe = Math.abs(Math.round(paise));
  const rupees = Math.floor(safe / 100);
  const remPaise = safe % 100;
  const rupeeText = `${numberToIndianWords(rupees)} Rupee${rupees === 1 ? '' : 's'}`;
  if (remPaise === 0) return `INR ${rupeeText} Only`;
  return `INR ${rupeeText} and ${twoDigitsWords(remPaise)} Paise Only`;
}

export function clampDiscountPercent(pct: number): number {
  if (!Number.isFinite(pct)) return 0;
  return Math.max(0, Math.min(100, Math.round(pct * 100) / 100));
}

/** Computes net price in integer paise from MRP (paise) and discount %. */
export function calcPriceFromMrpAndDiscount(mrpPaise: number, discountPercent: number): number {
  if (!Number.isFinite(mrpPaise) || mrpPaise <= 0) return 0;
  const pct = clampDiscountPercent(discountPercent);
  const bpsRemaining = 10000 - Math.round(pct * 100);
  return Math.max(0, Math.round((Math.round(mrpPaise) * bpsRemaining) / 10000));
}

/** Computes discount % (0..100, up to 2 decimals) from MRP and manual net price. */
export function calcDiscountPercentFromMrpAndPrice(mrpPaise: number, pricePaise: number): number {
  if (!Number.isFinite(mrpPaise) || mrpPaise <= 0) return 0;
  if (!Number.isFinite(pricePaise)) return 0;
  const rawPct = ((mrpPaise - pricePaise) / mrpPaise) * 100;
  return clampDiscountPercent(rawPct);
}
