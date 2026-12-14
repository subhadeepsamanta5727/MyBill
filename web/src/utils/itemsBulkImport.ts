import ExcelJS from 'exceljs';
import {
  calcDiscountPercentFromMrpAndPrice,
  calcPriceFromMrpAndDiscount,
  clampDiscountPercent,
  GST_RATES,
  rupeesToPaise,
  type GstRate,
} from '@mybill/shared';

export interface ParsedBulkItemPayload {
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
  mrpPaise: number;
  saleDiscountPercent: number;
  salePricePaise: number;
  purchaseDiscountPercent: number;
  purchasePricePaise: number;
  currentStockBase: number;
  lowStockThresholdBase: number;
  isActive: boolean;
}

const SAMPLE_HEADERS = [
  'Name',
  'Category',
  'SKU',
  'Barcode',
  'HSN',
  'GST',
  'TaxIncl',
  'BaseUnit',
  'SecUnit',
  'Conv',
  'MRPINR',
  'SellDiscPct',
  'SaleINR',
  'PurDiscPct',
  'PurINR',
  'Stock',
  'LowStockAlert',
];

const SAMPLE_ROWS: (string | number)[][] = [
  ['Gel Pen Black', 'Stationery', 'PEN-BLK-01', '890111222333', '9608', 18, 'NO', 'PCS', 'BOX', 12, 10, 20, 8, 50, 5, 120, 10],
  ['Premium Notebook A4', 'Stationery', 'NB-A4-200', '890111222444', '4820', 18, 'YES', 'PCS', 'PACK', 6, 100, 15, 85, 35, 65, 60, 12],
];

type CanonicalField =
  | 'name'
  | 'category'
  | 'sku'
  | 'barcode'
  | 'hsnCode'
  | 'gstRate'
  | 'taxInclusive'
  | 'baseUnit'
  | 'secondaryUnit'
  | 'conversionFactor'
  | 'mrp'
  | 'saleDisc'
  | 'salePrice'
  | 'purDisc'
  | 'purPrice'
  | 'stock'
  | 'lowStock';

const HEADER_ALIASES: Record<string, CanonicalField> = {
  name: 'name',
  itemname: 'name',
  productname: 'name',
  product: 'name',
  category: 'category',
  cat: 'category',
  itemcategory: 'category',
  group: 'category',
  sku: 'sku',
  itemcode: 'sku',
  code: 'sku',
  barcode: 'barcode',
  ean: 'barcode',
  hsn: 'hsnCode',
  hsncode: 'hsnCode',
  gst: 'gstRate',
  gstrate: 'gstRate',
  gstpct: 'gstRate',
  taxrate: 'gstRate',
  taxincl: 'taxInclusive',
  taxinclusive: 'taxInclusive',
  inclusive: 'taxInclusive',
  baseunit: 'baseUnit',
  unit: 'baseUnit',
  uom: 'baseUnit',
  secunit: 'secondaryUnit',
  secondaryunit: 'secondaryUnit',
  conv: 'conversionFactor',
  conversion: 'conversionFactor',
  conversionfactor: 'conversionFactor',
  mrp: 'mrp',
  mrpinr: 'mrp',
  selldisc: 'saleDisc',
  selldiscpct: 'saleDisc',
  selldiscount: 'saleDisc',
  saledisc: 'saleDisc',
  salediscpct: 'saleDisc',
  salediscount: 'saleDisc',
  saleprice: 'salePrice',
  saleinr: 'salePrice',
  sellingprice: 'salePrice',
  sellprice: 'salePrice',
  purdisc: 'purDisc',
  purdiscpct: 'purDisc',
  purdiscount: 'purDisc',
  purchasedisc: 'purDisc',
  purchasediscpct: 'purDisc',
  purchasediscount: 'purDisc',
  purinr: 'purPrice',
  costprice: 'purPrice',
  purchaseprice: 'purPrice',
  purprice: 'purPrice',
  cost: 'purPrice',
  stock: 'stock',
  currentstock: 'stock',
  openingstock: 'stock',
  qty: 'stock',
  lowstock: 'lowStock',
  lowstockalert: 'lowStock',
  lowstockthreshold: 'lowStock',
};

function normalizeHeader(raw: string): string {
  return raw.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
}

function parseBoolFlag(raw: string | undefined): boolean {
  if (!raw) return false;
  const v = raw.trim().toLowerCase();
  return v === 'true' || v === 'yes' || v === 'y' || v === '1' || v === 'incl';
}

function parseNumber(raw: string | undefined): number {
  if (!raw) return Number.NaN;
  const cleaned = raw.replace(/[₹,\s%]/g, '');
  const num = Number.parseFloat(cleaned);
  return Number.isFinite(num) ? num : Number.NaN;
}

function normalizeGst(raw: string | undefined): GstRate {
  const n = Math.round(parseNumber(raw));
  return (GST_RATES as readonly number[]).includes(n) ? (n as GstRate) : 18;
}

/** Parses CSV text (handles UTF-8 BOM, quoted commas, and escaped quotes). */
export function parseCsvToGrid(text: string): string[][] {
  const clean = text.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean[i];
    const next = clean[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field.trim());
      field = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(field.trim());
      if (row.some((c) => c.length > 0)) rows.push(row);
      row = [];
      field = '';
      i += 1;
    } else if (ch === '\n' || ch === '\r') {
      row.push(field.trim());
      if (row.some((c) => c.length > 0)) rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  row.push(field.trim());
  if (row.some((c) => c.length > 0)) rows.push(row);
  return rows;
}

function extractExcelCellText(val: unknown): string {
  if (val === null || val === undefined) return '';
  if (typeof val === 'string' || typeof val === 'number' || typeof val === 'boolean') {
    return String(val).trim();
  }
  if (val instanceof Date) return val.toISOString();
  if (typeof val === 'object') {
    const obj = val as Record<string, unknown>;
    if (obj.result !== undefined && obj.result !== null) {
      return extractExcelCellText(obj.result);
    }
    if (Array.isArray(obj.richText)) {
      return obj.richText.map((part) => String((part as { text?: string }).text ?? '')).join('').trim();
    }
    if (typeof obj.text === 'string') return obj.text.trim();
  }
  return String(val).trim();
}

/** Maps parsed table rows (with optional header row) into structured item payloads. */
export function mapTabularRowsToItems(grid: string[][]): ParsedBulkItemPayload[] {
  if (grid.length === 0) return [];

  const headerMap = new Map<CanonicalField, number>();
  grid[0].forEach((cell, idx) => {
    const field = HEADER_ALIASES[normalizeHeader(cell)];
    if (field && !headerMap.has(field)) {
      headerMap.set(field, idx);
    }
  });

  const hasHeader = headerMap.has('name') && headerMap.has('sku');
  const dataRows = hasHeader ? grid.slice(1) : grid;

  const parsed: ParsedBulkItemPayload[] = [];
  for (const r of dataRows) {
    const getByHeader = (f: CanonicalField): string => {
      const idx = headerMap.get(f);
      return idx !== undefined ? r[idx] ?? '' : '';
    };

    const name = (hasHeader ? getByHeader('name') : r[0] ?? '').trim();
    const skuRaw = (hasHeader ? getByHeader('sku') : r[1] ?? '').trim().toUpperCase();
    if (!name || !skuRaw || name.toLowerCase() === 'name') continue;

    let category = '';
    let barcode = '';
    let hsnCode = '';
    let gstRate: GstRate = 18;
    let taxInclusive = false;
    let baseUnit = 'PCS';
    let secondaryUnit = '';
    let conversionFactor = 1;
    let mrpPaise = 0;
    let saleDiscInput = Number.NaN;
    let salePriceInput = Number.NaN;
    let purDiscInput = Number.NaN;
    let purPriceInput = Number.NaN;
    let currentStockBase = 0;
    let lowStockThresholdBase = 5;

    if (hasHeader) {
      category = getByHeader('category').trim();
      barcode = getByHeader('barcode');
      hsnCode = getByHeader('hsnCode');
      gstRate = normalizeGst(getByHeader('gstRate'));
      taxInclusive = parseBoolFlag(getByHeader('taxInclusive'));
      baseUnit = (getByHeader('baseUnit') || 'PCS').toUpperCase();
      secondaryUnit = getByHeader('secondaryUnit').toUpperCase();
      const convNum = parseNumber(getByHeader('conversionFactor'));
      conversionFactor = convNum > 0 ? convNum : 1;

      const mrpNum = parseNumber(getByHeader('mrp'));
      mrpPaise = Number.isFinite(mrpNum) && mrpNum > 0 ? rupeesToPaise(mrpNum) : 0;

      saleDiscInput = parseNumber(getByHeader('saleDisc'));
      salePriceInput = parseNumber(getByHeader('salePrice'));
      purDiscInput = parseNumber(getByHeader('purDisc'));
      purPriceInput = parseNumber(getByHeader('purPrice'));

      const stockNum = parseNumber(getByHeader('stock'));
      currentStockBase = Number.isFinite(stockNum) ? stockNum : 0;
      const lowNum = parseNumber(getByHeader('lowStock'));
      lowStockThresholdBase = Number.isFinite(lowNum) && lowNum >= 0 ? lowNum : 5;
    } else {
      // Positional layout: 12-col includes MRPINR at index 8; 11-col legacy puts SaleINR at index 8
      barcode = r[2] ?? '';
      hsnCode = r[3] ?? '';
      gstRate = normalizeGst(r[4]);
      baseUnit = (r[5] || 'PCS').toUpperCase();
      secondaryUnit = (r[6] || '').toUpperCase();
      const convNum = parseNumber(r[7]);
      conversionFactor = convNum > 0 ? convNum : 1;

      const hasMrpCol = r.length >= 12;
      const mrpNum = hasMrpCol ? parseNumber(r[8]) : 0;
      mrpPaise = Number.isFinite(mrpNum) && mrpNum > 0 ? rupeesToPaise(mrpNum) : 0;
      salePriceInput = parseNumber(hasMrpCol ? r[9] : r[8]);
      purPriceInput = parseNumber(hasMrpCol ? r[10] : r[9]);
      const stockNum = parseNumber(hasMrpCol ? r[11] : r[10]);
      currentStockBase = Number.isFinite(stockNum) ? stockNum : 0;
    }

    // Resolve bidirectional Sale Price <-> Sell Disc %
    let salePricePaise = 0;
    let saleDiscountPercent = 0;
    if (Number.isFinite(salePriceInput) && salePriceInput >= 0) {
      salePricePaise = rupeesToPaise(salePriceInput);
      saleDiscountPercent =
        mrpPaise > 0 ? calcDiscountPercentFromMrpAndPrice(mrpPaise, salePricePaise) : 0;
    } else if (mrpPaise > 0 && Number.isFinite(saleDiscInput)) {
      saleDiscountPercent = clampDiscountPercent(saleDiscInput);
      salePricePaise = calcPriceFromMrpAndDiscount(mrpPaise, saleDiscountPercent);
    } else if (mrpPaise > 0) {
      salePricePaise = mrpPaise;
    }

    // Resolve bidirectional Cost Price <-> Pur Disc %
    let purchasePricePaise = 0;
    let purchaseDiscountPercent = 0;
    if (Number.isFinite(purPriceInput) && purPriceInput >= 0) {
      purchasePricePaise = rupeesToPaise(purPriceInput);
      purchaseDiscountPercent =
        mrpPaise > 0 ? calcDiscountPercentFromMrpAndPrice(mrpPaise, purchasePricePaise) : 0;
    } else if (mrpPaise > 0 && Number.isFinite(purDiscInput)) {
      purchaseDiscountPercent = clampDiscountPercent(purDiscInput);
      purchasePricePaise = calcPriceFromMrpAndDiscount(mrpPaise, purchaseDiscountPercent);
    }

    parsed.push({
      name,
      category,
      sku: skuRaw,
      barcode,
      hsnCode,
      gstRate,
      taxInclusive,
      baseUnit,
      secondaryUnit,
      conversionFactor,
      mrpPaise,
      saleDiscountPercent,
      salePricePaise,
      purchaseDiscountPercent,
      purchasePricePaise,
      currentStockBase,
      lowStockThresholdBase,
      isActive: true,
    });
  }

  return parsed;
}

/** Parses an uploaded .xlsx or .csv file into bulk item payloads. */
export async function parseItemsUploadFile(file: File): Promise<ParsedBulkItemPayload[]> {
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.csv')) {
    const text = await file.text();
    return mapTabularRowsToItems(parseCsvToGrid(text));
  }

  if (lower.endsWith('.xlsx')) {
    const buffer = await file.arrayBuffer();
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer);
    const sheet = wb.worksheets[0];
    if (!sheet) throw new Error('Excel workbook contains no worksheets');

    const grid: string[][] = [];
    sheet.eachRow({ includeEmpty: false }, (excelRow) => {
      const cells: string[] = [];
      const maxCol = excelRow.cellCount;
      for (let c = 1; c <= maxCol; c += 1) {
        cells.push(extractExcelCellText(excelRow.getCell(c).value));
      }
      if (cells.some((v) => v.length > 0)) grid.push(cells);
    });
    return mapTabularRowsToItems(grid);
  }

  throw new Error('Unsupported file type. Please upload an .xlsx or .csv file.');
}

/** Downloads a formatted sample .xlsx template for Excel bulk upload. */
export async function downloadSampleItemsExcel(): Promise<void> {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Items Template');
  ws.addRow(SAMPLE_HEADERS);
  const headerRow = ws.getRow(1);
  headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  headerRow.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FFDC2626' },
  };
  for (const row of SAMPLE_ROWS) {
    ws.addRow(row);
  }
  ws.columns.forEach((col) => {
    col.width = 16;
  });

  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'MyBill-Items-Template.xlsx';
  a.click();
  URL.revokeObjectURL(url);
}

/** Downloads a sample .csv template for CSV bulk upload. */
export function downloadSampleItemsCsv(): void {
  const esc = (v: string | number) => `"${String(v).replaceAll('"', '""')}"`;
  const csv = [
    SAMPLE_HEADERS.map(esc).join(','),
    ...SAMPLE_ROWS.map((r) => r.map(esc).join(',')),
  ].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'MyBill-Items-Template.csv';
  a.click();
  URL.revokeObjectURL(url);
}
