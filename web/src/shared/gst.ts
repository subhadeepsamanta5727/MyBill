import type { GstRate } from './constants.js';

export type UnitUsed = 'BASE' | 'SECONDARY';
export type DiscountMode = 'FLAT' | 'PERCENT';

export interface GstLineInput {
  itemId: string;
  itemName: string;
  sku?: string;
  hsnCode?: string;
  serialNumber?: string;
  unitUsed: UnitUsed;
  baseUnit: string;
  secondaryUnit?: string;
  conversionFactor: number;
  enteredQty: number;
  unitPricePaise: number;
  discountMode?: DiscountMode;
  discountPaise?: number;
  discountPercent?: number;
  gstRate: GstRate;
  taxInclusive: boolean;
}

export interface GstLineResult extends GstLineInput {
  unitLabel: string;
  baseQty: number;
  baseUnitPricePaise: number;
  grossAmountPaise: number;
  discountAppliedPaise: number;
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

export interface BillAdjustmentsInput {
  billDiscountMode?: DiscountMode;
  billDiscountPaise?: number;
  billDiscountPercent?: number;
  shippingPaise?: number;
  otherChargesPaise?: number;
}

export interface InvoiceTaxSummary {
  isIntraState: boolean;
  sellerStateCode: string;
  placeOfSupplyStateCode: string;
  lines: GstLineResult[];
  subTotalTaxablePaise: number;
  totalDiscountPaise: number;
  totalCgstPaise: number;
  totalSgstPaise: number;
  totalIgstPaise: number;
  totalTaxPaise: number;
  linesTotalPaise: number;
  billDiscountAppliedPaise: number;
  shippingAppliedPaise: number;
  otherChargesAppliedPaise: number;
  beforeRoundOffPaise: number;
  roundOffPaise: number;
  grandTotalPaise: number;
}

export function roundQty(val: number): number {
  return Math.round(val * 1000) / 1000;
}

/**
 * Computes GST breakdown using integer paise math.
 * - Tax-inclusive reverses GST cleanly so taxable + tax === netLinePaise.
 * - Intra-state splits tax into CGST & SGST using floor division + remainder
 *   so odd paise never vanish.
 * - Inter-state applies full tax as IGST.
 */
export function calculateGstLine(
  input: GstLineInput,
  sellerStateCode: string,
  placeOfSupplyStateCode: string
): GstLineResult {
  const safeConversion = input.conversionFactor > 0 ? input.conversionFactor : 1;
  const safeQty = input.enteredQty > 0 ? input.enteredQty : 0;
  const safePrice = Math.max(0, Math.round(input.unitPricePaise));
  const isSecondary = input.unitUsed === 'SECONDARY' && Boolean(input.secondaryUnit);
  const unitLabel = isSecondary && input.secondaryUnit ? input.secondaryUnit : input.baseUnit;
  const baseQty = isSecondary ? roundQty(safeQty * safeConversion) : roundQty(safeQty);
  const baseUnitPricePaise = isSecondary ? Math.round(safePrice / safeConversion) : safePrice;

  const grossAmountPaise = Math.round(safeQty * safePrice);
  const requestedDiscount =
    input.discountMode === 'PERCENT'
      ? Math.round(
          (grossAmountPaise * Math.max(0, Math.min(100, input.discountPercent ?? 0))) / 100
        )
      : Math.max(0, Math.round(input.discountPaise ?? 0));
  const discountAppliedPaise = Math.min(grossAmountPaise, requestedDiscount);
  const netLinePaise = grossAmountPaise - discountAppliedPaise;

  let taxableValuePaise = 0;
  let totalTaxPaise = 0;
  let lineTotalPaise = 0;

  if (input.taxInclusive) {
    taxableValuePaise = Math.round((netLinePaise * 100) / (100 + input.gstRate));
    totalTaxPaise = netLinePaise - taxableValuePaise;
    lineTotalPaise = netLinePaise;
  } else {
    taxableValuePaise = netLinePaise;
    totalTaxPaise = Math.round((taxableValuePaise * input.gstRate) / 100);
    lineTotalPaise = taxableValuePaise + totalTaxPaise;
  }

  const isIntraState = sellerStateCode.trim() === placeOfSupplyStateCode.trim();
  let cgstPaise = 0;
  let sgstPaise = 0;
  let igstPaise = 0;
  let cgstRate = 0;
  let sgstRate = 0;
  let igstRate = 0;

  if (isIntraState) {
    cgstPaise = Math.floor(totalTaxPaise / 2);
    sgstPaise = totalTaxPaise - cgstPaise;
    cgstRate = input.gstRate / 2;
    sgstRate = input.gstRate / 2;
  } else {
    igstPaise = totalTaxPaise;
    igstRate = input.gstRate;
  }

  return {
    ...input,
    discountPaise: discountAppliedPaise,
    unitLabel,
    baseQty,
    baseUnitPricePaise,
    grossAmountPaise,
    discountAppliedPaise,
    taxableValuePaise,
    cgstRate,
    sgstRate,
    igstRate,
    cgstPaise,
    sgstPaise,
    igstPaise,
    totalTaxPaise,
    lineTotalPaise,
  };
}

export function calculateInvoiceTaxSummary(
  linesInput: GstLineInput[],
  sellerStateCode: string,
  placeOfSupplyStateCode: string,
  enableRoundOff = true,
  adjustments: BillAdjustmentsInput = {}
): InvoiceTaxSummary {
  const isIntraState = sellerStateCode.trim() === placeOfSupplyStateCode.trim();
  const lines = linesInput.map((line) =>
    calculateGstLine(line, sellerStateCode, placeOfSupplyStateCode)
  );

  let subTotalTaxablePaise = 0;
  let totalDiscountPaise = 0;
  let totalCgstPaise = 0;
  let totalSgstPaise = 0;
  let totalIgstPaise = 0;
  let totalTaxPaise = 0;
  let linesTotalPaise = 0;

  for (const line of lines) {
    subTotalTaxablePaise += line.taxableValuePaise;
    totalDiscountPaise += line.discountAppliedPaise;
    totalCgstPaise += line.cgstPaise;
    totalSgstPaise += line.sgstPaise;
    totalIgstPaise += line.igstPaise;
    totalTaxPaise += line.totalTaxPaise;
    linesTotalPaise += line.lineTotalPaise;
  }

  const rawBillDiscount =
    adjustments.billDiscountMode === 'PERCENT'
      ? Math.round(
          (linesTotalPaise *
            Math.max(0, Math.min(100, adjustments.billDiscountPercent ?? 0))) /
            100
        )
      : Math.max(0, Math.round(adjustments.billDiscountPaise ?? 0));
  const billDiscountAppliedPaise = Math.min(linesTotalPaise, rawBillDiscount);
  const shippingAppliedPaise = Math.max(0, Math.round(adjustments.shippingPaise ?? 0));
  const otherChargesAppliedPaise = Math.max(0, Math.round(adjustments.otherChargesPaise ?? 0));

  const beforeRoundOffPaise = Math.max(
    0,
    linesTotalPaise -
      billDiscountAppliedPaise +
      shippingAppliedPaise +
      otherChargesAppliedPaise
  );

  const grandTotalPaise = enableRoundOff
    ? Math.round(beforeRoundOffPaise / 100) * 100
    : beforeRoundOffPaise;
  const roundOffPaise = grandTotalPaise - beforeRoundOffPaise;

  return {
    isIntraState,
    sellerStateCode,
    placeOfSupplyStateCode,
    lines,
    subTotalTaxablePaise,
    totalDiscountPaise: totalDiscountPaise + billDiscountAppliedPaise,
    totalCgstPaise,
    totalSgstPaise,
    totalIgstPaise,
    totalTaxPaise,
    linesTotalPaise,
    billDiscountAppliedPaise,
    shippingAppliedPaise,
    otherChargesAppliedPaise,
    beforeRoundOffPaise,
    roundOffPaise,
    grandTotalPaise,
  };
}

export interface QuickSaleParsedItem {
  rawTerm: string;
  termIndex: number;
  qty: number;
  unitPricePaise: number;
  amountPaise: number;
}

const POSITIVE_NUM_RX = /^(?:\d+(?:\.\d*)?|\.\d+)$/;

/**
 * Parses a Quick Sale calculator expression (e.g. `100+300`, `1.235*120`, `3*4*12`, `.250*120`).
 * For multi-factor `*` terms, all preceding factors multiply into `qty` (rounded to 3 decimals)
 * and the final factor is the per-unit rate in rupees.
 */
export function parseQuickSaleExpression(expr: string): {
  items: QuickSaleParsedItem[];
  totalPaise: number;
} {
  const rawTerms = expr.split('+');
  const items: QuickSaleParsedItem[] = [];

  rawTerms.forEach((raw, idx) => {
    const trimmed = raw.trim();
    if (!trimmed) return;

    const starParts = trimmed.split('*').map((p) => p.trim());
    if (starParts.length === 1) {
      if (!POSITIVE_NUM_RX.test(trimmed)) return;
      const val = Number.parseFloat(trimmed);
      if (!Number.isFinite(val) || val <= 0) return;
      const amountPaise = Math.round(val * 100);
      if (amountPaise > 0) {
        items.push({
          rawTerm: trimmed,
          termIndex: idx,
          qty: 1,
          unitPricePaise: amountPaise,
          amountPaise,
        });
      }
      return;
    }

    if (starParts.some((p) => !POSITIVE_NUM_RX.test(p))) return;
    const nums = starParts.map((p) => Number.parseFloat(p));
    if (nums.some((n) => !Number.isFinite(n) || n <= 0)) return;

    const rateRupees = nums[nums.length - 1];
    const qtyProduct = nums.slice(0, -1).reduce((acc, n) => acc * n, 1);
    const qty = roundQty(qtyProduct);
    const unitPricePaise = Math.round(rateRupees * 100);
    const amountPaise = Math.round(qtyProduct * rateRupees * 100);

    if (qty > 0 && amountPaise > 0) {
      items.push({
        rawTerm: trimmed,
        termIndex: idx,
        qty,
        unitPricePaise,
        amountPaise,
      });
    }
  });

  const totalPaise = items.reduce((s, it) => s + it.amountPaise, 0);
  return { items, totalPaise };
}
