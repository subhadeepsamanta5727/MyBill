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

export interface BulkImportParseResult {
  items: ParsedBulkItemPayload[];
  skippedRows: number;
  autoSkuCount: number;
  duplicateSkuCount: number;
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
  item: 'name',
  itemname: 'name',
  productname: 'name',
  product: 'name',
  particulars: 'name',
  category: 'category',
  cat: 'category',
  itemcategory: 'category',
  group: 'category',
  sku: 'sku',
  itemcode: 'sku',
  code: 'sku',
  productcode: 'sku',
  barcode: 'barcode',
  ean: 'barcode',
  hsn: 'hsnCode',
  hsncode: 'hsnCode',
  hsnsac: 'hsnCode',
  gst: 'gstRate',
  gstrate: 'gstRate',
  gstpct: 'gstRate',
  taxrate: 'gstRate',
  tax: 'gstRate',
  taxincl: 'taxInclusive',
  taxinclusive: 'taxInclusive',
  inclusive: 'taxInclusive',
  gstincl: 'taxInclusive',
  baseunit: 'baseUnit',
  unit: 'baseUnit',
  units: 'baseUnit',
  uom: 'baseUnit',
  secunit: 'secondaryUnit',
  secondaryunit: 'secondaryUnit',
  conv: 'conversionFactor',
  conversion: 'conversionFactor',
  conversionfactor: 'conversionFactor',
  mrp: 'mrp',
  mrpinr: 'mrp',
  mrpprice: 'mrp',
  selldisc: 'saleDisc',
  selldiscpct: 'saleDisc',
  selldiscount: 'saleDisc',
  saledisc: 'saleDisc',
  salediscpct: 'saleDisc',
  salediscount: 'saleDisc',
  saleprice: 'salePrice',
  saleinr: 'salePrice',
  sellingprice: 'salePrice',
  sellingrate: 'salePrice',
  sellprice: 'salePrice',
  rate: 'salePrice',
  price: 'salePrice',
  purdisc: 'purDisc',
  purdiscpct: 'purDisc',
  purdiscount: 'purDisc',
  purchasedisc: 'purDisc',
  purchasediscpct: 'purDisc',
  purchasediscount: 'purDisc',
  purinr: 'purPrice',
  costprice: 'purPrice',
  costrate: 'purPrice',
  purchaseprice: 'purPrice',
  purchaserate: 'purPrice',
  buyingprice: 'purPrice',
  purprice: 'purPrice',
  cost: 'purPrice',
  stock: 'stock',
  currentstock: 'stock',
  openingstock: 'stock',
  openingqty: 'stock',
  balanceqty: 'stock',
  qty: 'stock',
  lowstock: 'lowStock',
  lowstockalert: 'lowStock',
  lowstockthreshold: 'lowStock',
  minstock: 'lowStock',
  reorderlevel: 'lowStock',
};

function normalizeHeader(raw: string): string {
  return raw.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
}

function parseBoolFlag(raw: string | undefined): boolean {
  if (!raw) return false;
  const v = raw.trim().toLowerCase();
  return v === 'true' || v === 'yes' || v === 'y' || v === '1' || v === 'incl' || v === 'inclusive';
}

function parseNumber(raw: string | undefined): number {
  if (!raw) return Number.NaN;
  const cleaned = raw.replace(/[₹,\s]/g, '');
  const match = cleaned.match(/-?\d+(?:\.\d+)?/);
  if (!match) return Number.NaN;
  const num = Number.parseFloat(match[0]);
  return Number.isFinite(num) ? num : Number.NaN;
}

function normalizeGst(raw: string | undefined): GstRate {
  const parsed = parseNumber(raw);
  if (!Number.isFinite(parsed)) return 18;
  // Handle Excel percentage decimal storage (e.g. 0.05 -> 5, 0.18 -> 18, 0.4 -> 40)
  const scaled = parsed > 0 && parsed < 1 ? Math.round(parsed * 100) : Math.round(parsed);
  return (GST_RATES as readonly number[]).includes(scaled) ? (scaled as GstRate) : 18;
}

function buildAutoSku(name: string, rowIndex: number, usedSkus: Set<string>): string {
  const slug = name
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 10);
  const prefix = slug || 'ITEM';
  let seq = rowIndex + 1;
  let candidate = `${prefix}-${String(seq).padStart(3, '0')}`;
  while (usedSkus.has(candidate)) {
    seq += 1;
    candidate = `${prefix}-${String(seq).padStart(3, '0')}`;
  }
  return candidate;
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

function formatNumberWithNumFmt(num: number, numFmt?: string): string {
  if (!Number.isFinite(num)) return '';
  // Excel percentage cells store 18% as 0.18 with numFmt like "0%" or "0.00%"
  if (numFmt && numFmt.includes('%') && Math.abs(num) <= 1.0001) {
    const pct = Number((num * 100).toFixed(4));
    return String(pct);
  }
  return String(num);
}

function extractExcelCellText(val: unknown, numFmt?: string): string {
  if (val === null || val === undefined) return '';
  if (typeof val === 'number') return formatNumberWithNumFmt(val, numFmt);
  if (typeof val === 'string' || typeof val === 'boolean') return String(val).trim();
  if (val instanceof Date) return val.toISOString();
  if (typeof val === 'object') {
    const obj = val as Record<string, unknown>;
    if ('error' in obj && obj.error !== undefined) return '';
    if (obj.result !== undefined && obj.result !== null) {
      return extractExcelCellText(obj.result, numFmt);
    }
    if ('formula' in obj || 'sharedFormula' in obj) {
      // Formula without cached result -> avoid "[object Object]"
      return '';
    }
    if (Array.isArray(obj.richText)) {
      return obj.richText.map((part) => String((part as { text?: string }).text ?? '')).join('').trim();
    }
    if (typeof obj.text === 'string') return obj.text.trim();
    if (obj.text && typeof obj.text === 'object') {
      return extractExcelCellText(obj.text, numFmt);
    }
  }
  return '';
}

function detectHeaderRow(grid: string[][]): {
  headerRowIdx: number;
  headerMap: Map<CanonicalField, number>;
} {
  const maxScan = Math.min(grid.length, 10);
  for (let rowIdx = 0; rowIdx < maxScan; rowIdx += 1) {
    const candidateMap = new Map<CanonicalField, number>();
    grid[rowIdx].forEach((cell, colIdx) => {
      const field = HEADER_ALIASES[normalizeHeader(cell)];
      if (field && !candidateMap.has(field)) {
        candidateMap.set(field, colIdx);
      }
    });
    const hasNameAndField =
      candidateMap.has('name') &&
      (candidateMap.has('sku') ||
        candidateMap.has('salePrice') ||
        candidateMap.has('mrp') ||
        candidateMap.has('purPrice') ||
        candidateMap.has('gstRate') ||
        candidateMap.has('stock'));
    if (hasNameAndField) {
      return { headerRowIdx: rowIdx, headerMap: candidateMap };
    }
  }
  return { headerRowIdx: -1, headerMap: new Map<CanonicalField, number>() };
}

/** Maps parsed table rows into validated item payloads plus import diagnostics. */
export function mapTabularRowsDetailed(grid: string[][]): BulkImportParseResult {
  if (grid.length === 0) {
    return { items: [], skippedRows: 0, autoSkuCount: 0, duplicateSkuCount: 0 };
  }

  const { headerRowIdx, headerMap } = detectHeaderRow(grid);
  const hasHeader = headerRowIdx >= 0;
  const dataRows = hasHeader ? grid.slice(headerRowIdx + 1) : grid;

  const bySku = new Map<string, ParsedBulkItemPayload>();
  const usedSkus = new Set<string>();
  let skippedRows = 0;
  let autoSkuCount = 0;
  let duplicateSkuCount = 0;

  dataRows.forEach((r, rowOffset) => {
    const getByHeader = (f: CanonicalField): string => {
      const idx = headerMap.get(f);
      return idx !== undefined ? r[idx] ?? '' : '';
    };

    const name = (hasHeader ? getByHeader('name') : r[0] ?? '').trim();
    if (!name || HEADER_ALIASES[normalizeHeader(name)] === 'name') {
      if (r.some((c) => c.trim().length > 0)) skippedRows += 1;
      return;
    }

    let skuRaw = (hasHeader ? getByHeader('sku') : r[1] ?? '').trim().toUpperCase();
    if (!skuRaw) {
      if (!hasHeader) {
        skippedRows += 1;
        return;
      }
      skuRaw = buildAutoSku(name, rowOffset, usedSkus);
      autoSkuCount += 1;
    }
    usedSkus.add(skuRaw);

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
      barcode = getByHeader('barcode').trim();
      hsnCode = getByHeader('hsnCode').trim();
      gstRate = normalizeGst(getByHeader('gstRate'));
      taxInclusive = parseBoolFlag(getByHeader('taxInclusive'));
      baseUnit = (getByHeader('baseUnit').trim() || 'PCS').toUpperCase();
      secondaryUnit = getByHeader('secondaryUnit').trim().toUpperCase();
      const convNum = parseNumber(getByHeader('conversionFactor'));
      conversionFactor = Number.isFinite(convNum) && convNum > 0 ? convNum : 1;

      const mrpNum = parseNumber(getByHeader('mrp'));
      mrpPaise = Number.isFinite(mrpNum) && mrpNum > 0 ? Math.max(0, Math.round(rupeesToPaise(mrpNum))) : 0;

      saleDiscInput = parseNumber(getByHeader('saleDisc'));
      salePriceInput = parseNumber(getByHeader('salePrice'));
      purDiscInput = parseNumber(getByHeader('purDisc'));
      purPriceInput = parseNumber(getByHeader('purPrice'));

      const stockNum = parseNumber(getByHeader('stock'));
      currentStockBase = Number.isFinite(stockNum) ? stockNum : 0;
      const lowNum = parseNumber(getByHeader('lowStock'));
      lowStockThresholdBase = Number.isFinite(lowNum) && lowNum >= 0 ? lowNum : 5;
    } else {
      barcode = (r[2] ?? '').trim();
      hsnCode = (r[3] ?? '').trim();
      gstRate = normalizeGst(r[4]);
      baseUnit = ((r[5] ?? '').trim() || 'PCS').toUpperCase();
      secondaryUnit = (r[6] ?? '').trim().toUpperCase();
      const convNum = parseNumber(r[7]);
      conversionFactor = Number.isFinite(convNum) && convNum > 0 ? convNum : 1;

      const hasMrpCol = r.length >= 12;
      const mrpNum = hasMrpCol ? parseNumber(r[8]) : 0;
      mrpPaise = Number.isFinite(mrpNum) && mrpNum > 0 ? Math.max(0, Math.round(rupeesToPaise(mrpNum))) : 0;
      salePriceInput = parseNumber(hasMrpCol ? r[9] : r[8]);
      purPriceInput = parseNumber(hasMrpCol ? r[10] : r[9]);
      const stockNum = parseNumber(hasMrpCol ? r[11] : r[10]);
      currentStockBase = Number.isFinite(stockNum) ? stockNum : 0;
    }

    // Resolve bidirectional Sale Price <-> Sell Disc %
    let salePricePaise = 0;
    let saleDiscountPercent = 0;
    if (Number.isFinite(salePriceInput) && salePriceInput >= 0) {
      salePricePaise = Math.max(0, Math.round(rupeesToPaise(salePriceInput)));
      saleDiscountPercent =
        mrpPaise > 0 ? clampDiscountPercent(calcDiscountPercentFromMrpAndPrice(mrpPaise, salePricePaise)) : 0;
    } else if (mrpPaise > 0 && Number.isFinite(saleDiscInput)) {
      saleDiscountPercent = clampDiscountPercent(saleDiscInput);
      salePricePaise = Math.max(0, Math.round(calcPriceFromMrpAndDiscount(mrpPaise, saleDiscountPercent)));
    } else if (mrpPaise > 0) {
      salePricePaise = mrpPaise;
    }

    // Resolve bidirectional Cost Price <-> Pur Disc %
    let purchasePricePaise = 0;
    let purchaseDiscountPercent = 0;
    if (Number.isFinite(purPriceInput) && purPriceInput >= 0) {
      purchasePricePaise = Math.max(0, Math.round(rupeesToPaise(purPriceInput)));
      purchaseDiscountPercent =
        mrpPaise > 0
          ? clampDiscountPercent(calcDiscountPercentFromMrpAndPrice(mrpPaise, purchasePricePaise))
          : 0;
    } else if (mrpPaise > 0 && Number.isFinite(purDiscInput)) {
      purchaseDiscountPercent = clampDiscountPercent(purDiscInput);
      purchasePricePaise = Math.max(
        0,
        Math.round(calcPriceFromMrpAndDiscount(mrpPaise, purchaseDiscountPercent))
      );
    }

    if (bySku.has(skuRaw)) {
      duplicateSkuCount += 1;
    }
    bySku.set(skuRaw, {
      name,
      category,
      sku: skuRaw,
      barcode,
      hsnCode,
      gstRate,
      taxInclusive,
      baseUnit: baseUnit || 'PCS',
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
  });

  return {
    items: Array.from(bySku.values()),
    skippedRows,
    autoSkuCount,
    duplicateSkuCount,
  };
}

/** Maps parsed table rows (with optional header row) into structured item payloads. */
export function mapTabularRowsToItems(grid: string[][]): ParsedBulkItemPayload[] {
  return mapTabularRowsDetailed(grid).items;
}

/** Parses an uploaded .xlsx or .csv file into bulk item payloads and diagnostics. */
export async function parseItemsUploadFileDetailed(file: File): Promise<BulkImportParseResult> {
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.csv')) {
    const text = await file.text();
    return mapTabularRowsDetailed(parseCsvToGrid(text));
  }

  if (lower.endsWith('.xls')) {
    throw new Error('Legacy .xls format is not supported. Please save the sheet as .xlsx or .csv in Excel.');
  }

  if (lower.endsWith('.xlsx')) {
    const { default: ExcelJS } = await import('exceljs');
    const buffer = await file.arrayBuffer();
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer);
    const sheet = wb.worksheets.find((ws) => ws.actualRowCount > 0) ?? wb.worksheets[0];
    if (!sheet) throw new Error('Excel workbook contains no worksheets');

    const sheetMaxCol = Math.max(sheet.columnCount || 0, 1);
    const grid: string[][] = [];
    sheet.eachRow({ includeEmpty: false }, (excelRow) => {
      const cells: string[] = [];
      const maxCol = Math.max(excelRow.cellCount || 0, sheetMaxCol);
      for (let c = 1; c <= maxCol; c += 1) {
        const cell = excelRow.getCell(c);
        cells.push(extractExcelCellText(cell.value, cell.numFmt));
      }
      if (cells.some((v) => v.length > 0)) grid.push(cells);
    });
    return mapTabularRowsDetailed(grid);
  }

  throw new Error('Unsupported file type. Please upload an .xlsx or .csv file.');
}

/** Parses an uploaded .xlsx or .csv file into bulk item payloads. */
export async function parseItemsUploadFile(file: File): Promise<ParsedBulkItemPayload[]> {
  const res = await parseItemsUploadFileDetailed(file);
  return res.items;
}

/** Downloads a formatted sample .xlsx template for Excel bulk upload. */
export async function downloadSampleItemsExcel(): Promise<void> {
  const { default: ExcelJS } = await import('exceljs');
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
