import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Download, FileSpreadsheet } from 'lucide-react';
import { formatINR, type BusinessProfileDto } from '@mybill/shared';
import { apiFetch } from '../api/client';
import {
  DatePresetFilterBar,
  getDatePresetRange,
  paginateSlice,
  PaginationBar,
  type DatePreset,
} from '../components/common/ListFilterPagination';
import type { InvoiceRecord } from '../components/pos/UpiQrModal';
import type { PartyRecord } from '../store/posStore';

type ReportTab = 'DAY_BOOK' | 'PARTY_STATEMENT' | 'STOCK_SUMMARY' | 'ITEM_PROFIT' | 'GST';

async function exportRowsToExcel(
  filename: string,
  sheetName: string,
  headers: string[],
  rows: (string | number)[][]
) {
  const { default: ExcelJS } = await import('exceljs');
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(sheetName);
  ws.addRow(headers);
  const headerRow = ws.getRow(1);
  headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  headerRow.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FFDC2626' },
  };
  for (const r of rows) ws.addRow(r);

  ws.columns.forEach((col) => {
    col.width = 18;
  });

  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${filename}.xlsx`;
  a.click();
  URL.revokeObjectURL(url);
}

function exportRowsToCsv(filename: string, headers: string[], rows: (string | number)[][]) {
  const esc = (v: string | number) => `"${String(v).replaceAll('"', '""')}"`;
  const csv = [headers.map(esc).join(','), ...rows.map((r) => r.map(esc).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${filename}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export function ReportsPage() {
  const [tab, setTab] = useState<ReportTab>('DAY_BOOK');
  const [datePreset, setDatePreset] = useState<DatePreset>('ALL');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [selectedPartyId, setSelectedPartyId] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  useEffect(() => {
    setPage(1);
  }, [tab, from, to, datePreset, selectedPartyId]);

  const handlePresetChange = (next: DatePreset) => {
    setDatePreset(next);
    const range = getDatePresetRange(next);
    setFrom(range.from);
    setTo(range.to);
  };

  const { data: parties = [] } = useQuery({
    queryKey: ['parties'],
    queryFn: () => apiFetch<PartyRecord[]>('/api/parties'),
  });

  useEffect(() => {
    if (!selectedPartyId && parties.length > 0) {
      setSelectedPartyId(parties[0]._id);
    }
  }, [selectedPartyId, parties]);

  const qs = `?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}&tzOffset=${new Date().getTimezoneOffset()}`;

  const dayBook = useQuery({
    queryKey: ['report-day-book', from, to],
    enabled: tab === 'DAY_BOOK',
    queryFn: () =>
      apiFetch<{
        entries: Array<{
          id: string;
          date: string;
          docNumber: string;
          type: string;
          partyName: string;
          mode: string;
          debitPaise: number;
          creditPaise: number;
          amountPaise: number;
          status: string;
        }>;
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
      }>(`/api/reports/day-book${qs}`),
  });

  const partyStmt = useQuery({
    queryKey: ['report-party-stmt', selectedPartyId, from, to],
    enabled: tab === 'PARTY_STATEMENT' && Boolean(selectedPartyId),
    queryFn: () =>
      apiFetch<{
        party: PartyRecord;
        entries: Array<{
          _id: string;
          createdAt: string;
          refType: string;
          refNumber: string;
          debitPaise: number;
          creditPaise: number;
          balanceAfterPaise: number;
          note: string;
        }>;
        summary?: {
          openingBalancePaise: number;
          totalDebitPaise: number;
          totalCreditPaise: number;
          closingBalancePaise: number;
          from: string | null;
          to: string | null;
        };
      }>(`/api/reports/party-statement/${selectedPartyId}${qs}`),
  });

  const { data: profile } = useQuery({
    queryKey: ['business-profile'],
    queryFn: () => apiFetch<BusinessProfileDto>('/api/business-profile'),
  });
  const stockEnabled = profile?.enableStockHandling ?? true;

  useEffect(() => {
    if (!stockEnabled && tab === 'STOCK_SUMMARY') {
      setTab('DAY_BOOK');
    }
  }, [stockEnabled, tab]);

  const stockSummary = useQuery({
    queryKey: ['report-stock-summary'],
    enabled: stockEnabled && tab === 'STOCK_SUMMARY',
    queryFn: () =>
      apiFetch<{
        rows: Array<{
          _id: string;
          name: string;
          sku: string;
          hsnCode: string;
          baseUnit: string;
          currentStockBase: number;
          isLowStock: boolean;
          purchasePricePaise: number;
          salePricePaise: number;
          stockValuePaise: number;
          retailValuePaise: number;
        }>;
        totals: {
          totalStockValuePaise: number;
          totalRetailValuePaise: number;
          lowStockCount: number;
        };
      }>('/api/reports/stock-summary'),
  });

  const itemProfit = useQuery({
    queryKey: ['report-item-profit', from, to],
    enabled: tab === 'ITEM_PROFIT',
    queryFn: () =>
      apiFetch<{
        rows: Array<{
          itemId: string;
          itemName: string;
          sku: string;
          netQtyBase: number;
          revenueTaxablePaise: number;
          cogsPaise: number;
          grossProfitPaise: number;
          marginPercent: number;
        }>;
        totals: {
          revenueTaxablePaise: number;
          cogsPaise: number;
          grossProfitPaise: number;
        };
      }>(`/api/reports/item-profit${qs}`),
  });

  const gstReport = useQuery({
    queryKey: ['report-gst', from, to],
    enabled: tab === 'GST',
    queryFn: () =>
      apiFetch<{
        gstr1: { b2bCount: number; b2cCount: number; invoices: InvoiceRecord[] };
        hsnSummary: Array<{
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
        }>;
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
      }>(`/api/reports/gst${qs}`),
  });

  const dayBookEntries = dayBook.data?.entries ?? [];
  const partyEntries = partyStmt.data?.entries ?? [];
  const stockRows = stockSummary.data?.rows ?? [];
  const profitRows = itemProfit.data?.rows ?? [];
  const hsnRows = gstReport.data?.hsnSummary ?? [];

  const pagedDayBook = useMemo(
    () => paginateSlice(dayBookEntries, page, pageSize),
    [dayBookEntries, page, pageSize]
  );
  const pagedPartyEntries = useMemo(
    () => paginateSlice(partyEntries, page, pageSize),
    [partyEntries, page, pageSize]
  );
  const pagedStockRows = useMemo(
    () => paginateSlice(stockRows, page, pageSize),
    [stockRows, page, pageSize]
  );
  const pagedProfitRows = useMemo(
    () => paginateSlice(profitRows, page, pageSize),
    [profitRows, page, pageSize]
  );
  const pagedHsnRows = useMemo(
    () => paginateSlice(hsnRows, page, pageSize),
    [hsnRows, page, pageSize]
  );

  const getExportData = (): {
    filename: string;
    sheet: string;
    headers: string[];
    rows: (string | number)[][];
  } => {
    if (tab === 'DAY_BOOK') {
      return {
        filename: 'MyBill-DayBook',
        sheet: 'Day Book',
        headers: ['Date', 'Doc #', 'Type', 'Party', 'Mode', 'Amount (INR)', 'Status'],
        rows: (dayBook.data?.entries ?? []).map((e) => [
          new Date(e.date).toLocaleDateString('en-IN'),
          e.docNumber,
          e.type,
          e.partyName,
          e.mode,
          (e.amountPaise / 100).toFixed(2),
          e.status,
        ]),
      };
    }
    if (tab === 'PARTY_STATEMENT') {
      const s = partyStmt.data?.summary;
      return {
        filename: `Party-Statement-${partyStmt.data?.party.name ?? 'Party'}`,
        sheet: 'Party Ledger',
        headers: ['Date', 'Type', 'Ref #', 'Debit (INR)', 'Credit (INR)', 'Balance (INR)', 'Note'],
        rows: [
          ...(s
            ? [
                [
                  from || 'Start',
                  'OPENING B/F',
                  '-',
                  '0.00',
                  '0.00',
                  (s.openingBalancePaise / 100).toFixed(2),
                  'Opening Balance',
                ],
              ]
            : []),
          ...(partyStmt.data?.entries ?? []).map((e) => [
            new Date(e.createdAt).toLocaleDateString('en-IN'),
            e.refType,
            e.refNumber,
            (e.debitPaise / 100).toFixed(2),
            (e.creditPaise / 100).toFixed(2),
            (e.balanceAfterPaise / 100).toFixed(2),
            e.note,
          ]),
          ...(s
            ? [
                [
                  'Closing C/F',
                  'TOTALS',
                  `${(partyStmt.data?.entries ?? []).length} entries`,
                  (s.totalDebitPaise / 100).toFixed(2),
                  (s.totalCreditPaise / 100).toFixed(2),
                  (s.closingBalancePaise / 100).toFixed(2),
                  'Closing Balance',
                ],
              ]
            : []),
        ],
      };
    }
    if (tab === 'STOCK_SUMMARY') {
      return {
        filename: 'MyBill-Stock-Valuation',
        sheet: 'Stock Summary',
        headers: ['Item', 'SKU', 'HSN', 'Qty', 'Unit', 'Cost (INR)', 'Stock Value (INR)'],
        rows: (stockSummary.data?.rows ?? []).map((r) => [
          r.name,
          r.sku,
          r.hsnCode,
          r.currentStockBase,
          r.baseUnit,
          (r.purchasePricePaise / 100).toFixed(2),
          (r.stockValuePaise / 100).toFixed(2),
        ]),
      };
    }
    if (tab === 'ITEM_PROFIT') {
      return {
        filename: 'MyBill-Item-Profit',
        sheet: 'Item Profit',
        headers: ['Item', 'SKU', 'Net Qty', 'Revenue (INR)', 'COGS (INR)', 'Profit (INR)', 'Margin %'],
        rows: (itemProfit.data?.rows ?? []).map((r) => [
          r.itemName,
          r.sku,
          r.netQtyBase,
          (r.revenueTaxablePaise / 100).toFixed(2),
          (r.cogsPaise / 100).toFixed(2),
          (r.grossProfitPaise / 100).toFixed(2),
          r.marginPercent,
        ]),
      };
    }
    return {
      filename: 'MyBill-HSN-GSTR1',
      sheet: 'HSN Summary',
      headers: [
        'HSN',
        'UQC',
        'GST %',
        'Qty',
        'Taxable (INR)',
        'CGST (INR)',
        'SGST (INR)',
        'IGST (INR)',
        'Total Value (INR)',
      ],
      rows: (gstReport.data?.hsnSummary ?? []).map((h) => [
        h.hsnCode,
        h.uqc,
        h.gstRate,
        h.totalQty,
        (h.taxableValuePaise / 100).toFixed(2),
        (h.cgstPaise / 100).toFixed(2),
        (h.sgstPaise / 100).toFixed(2),
        (h.igstPaise / 100).toFixed(2),
        (h.totalValuePaise / 100).toFixed(2),
      ]),
    };
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold tracking-tight text-neutral-900">
            Financial Reports &amp; GST Returns
          </h1>
          <p className="text-xs text-neutral-500">
            Day Book, Party Statements, Stock Valuation, Item Profit &amp; HSN/GSTR-1/GSTR-3B
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              const d = getExportData();
              exportRowsToCsv(d.filename, d.headers, d.rows);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-50"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={() => {
              const d = getExportData();
              void exportRowsToExcel(d.filename, d.sheet, d.headers, d.rows);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3.5 py-2 text-xs font-bold text-white shadow-sm hover:bg-red-700"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            Export Excel (.xlsx)
          </button>
        </div>
      </div>

      {/* Tabs + Date Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-100 bg-white p-3 shadow-sm">
        <div className="flex flex-wrap gap-1.5">
          {[
            { id: 'DAY_BOOK', label: 'Day Book' },
            { id: 'PARTY_STATEMENT', label: 'Party Statement' },
            ...(stockEnabled ? [{ id: 'STOCK_SUMMARY', label: 'Stock Valuation' }] : []),
            { id: 'ITEM_PROFIT', label: 'Item-wise Profit' },
            { id: 'GST', label: 'HSN / GSTR-1 / 3B' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id as ReportTab)}
              className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                tab === t.id
                  ? 'bg-red-600 text-white'
                  : 'bg-red-50 text-red-800 hover:bg-red-100'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          {tab === 'PARTY_STATEMENT' && (
            <select
              value={selectedPartyId}
              onChange={(e) => setSelectedPartyId(e.target.value)}
              className="rounded-lg border border-red-200 px-2.5 py-1.5 font-semibold outline-none focus:border-red-600"
            >
              {parties.map((p) => (
                <option key={p._id} value={p._id}>
                  {p.name}
                </option>
              ))}
            </select>
          )}
          <DatePresetFilterBar value={datePreset} onChange={handlePresetChange} />
          <input
            type="date"
            value={from}
            onChange={(e) => {
              setDatePreset('ALL');
              setFrom(e.target.value);
            }}
            className="rounded-lg border border-red-200 px-2.5 py-1.5 outline-none focus:border-red-600"
          />
          <span className="text-neutral-400">to</span>
          <input
            type="date"
            value={to}
            onChange={(e) => {
              setDatePreset('ALL');
              setTo(e.target.value);
            }}
            className="rounded-lg border border-red-200 px-2.5 py-1.5 outline-none focus:border-red-600"
          />
        </div>
      </div>

      {/* TAB 1: DAY BOOK */}
      {tab === 'DAY_BOOK' && (
        <div className="space-y-4">
          <div
            className={`grid grid-cols-2 gap-3 sm:grid-cols-5 text-xs transition-opacity ${
              dayBook.isFetching ? 'opacity-60' : ''
            }`}
          >
            <div className="rounded-xl border border-red-100 bg-white p-3">
              <div className="text-neutral-500">Total Sales</div>
              <div className="mt-1 text-base font-extrabold tabular-nums">
                {formatINR(dayBook.data?.totals.salesPaise ?? 0)}
              </div>
            </div>
            <div className="rounded-xl border border-red-100 bg-white p-3">
              <div className="text-neutral-500">Total Purchases</div>
              <div className="mt-1 text-base font-extrabold tabular-nums">
                {formatINR(dayBook.data?.totals.purchasesPaise ?? 0)}
              </div>
            </div>
            <div className="rounded-xl border border-red-100 bg-white p-3">
              <div className="text-neutral-500">Expenses</div>
              <div className="mt-1 text-base font-extrabold text-red-700 tabular-nums">
                {formatINR(dayBook.data?.totals.expensesPaise ?? 0)}
              </div>
            </div>
            <div className="rounded-xl border border-red-100 bg-white p-3">
              <div className="text-neutral-500">Payment Left (Due)</div>
              <div className="mt-1 text-base font-extrabold text-red-600 tabular-nums">
                {formatINR(dayBook.data?.totals.paymentLeftDuePaise ?? 0)}
              </div>
              {(dayBook.data?.totals.payableDuePaise ?? 0) > 0 && (
                <div className="mt-0.5 text-[10px] text-neutral-500 tabular-nums">
                  To Pay: {formatINR(dayBook.data?.totals.payableDuePaise ?? 0)}
                </div>
              )}
            </div>
            <div className="rounded-xl border border-red-100 bg-white p-3">
              <div className="text-neutral-500">Cash in Hand</div>
              <div
                className={`mt-1 text-base font-extrabold tabular-nums ${
                  (dayBook.data?.totals.cashInHandPaise ?? 0) >= 0
                    ? 'text-emerald-700'
                    : 'text-red-600'
                }`}
              >
                {formatINR(dayBook.data?.totals.cashInHandPaise ?? 0, true)}
              </div>
              <div className="mt-0.5 text-[10px] text-neutral-500">
                Payments In - Payments Out - Expenses
              </div>
            </div>
          </div>

          <div className="overflow-x-auto rounded-xl border border-red-200 bg-white shadow-sm">
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className="bg-red-600 text-white">
                  <th className="px-3 py-2 text-left">Date</th>
                  <th className="px-3 py-2 text-left">Doc #</th>
                  <th className="px-3 py-2 text-left">Type</th>
                  <th className="px-3 py-2 text-left">Party</th>
                  <th className="px-3 py-2 text-left">Mode</th>
                  <th className="px-3 py-2 text-right">Amount</th>
                  <th className="px-3 py-2 text-center">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200">
                {pagedDayBook.items.map((e) => (
                  <tr key={e.id} className="hover:bg-red-50/30">
                    <td className="px-3 py-2 text-neutral-600">
                      {new Date(e.date).toLocaleDateString('en-IN')}
                    </td>
                    <td className="px-3 py-2 font-mono font-bold text-red-700">{e.docNumber}</td>
                    <td className="px-3 py-2 font-semibold">{e.type}</td>
                    <td className="px-3 py-2">{e.partyName}</td>
                    <td className="px-3 py-2">{e.mode}</td>
                    <td className="px-3 py-2 text-right font-bold tabular-nums">
                      {formatINR(e.amountPaise)}
                    </td>
                    <td className="px-3 py-2 text-center">{e.status}</td>
                  </tr>
                ))}
                {pagedDayBook.items.length === 0 && (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-neutral-500">
                      No day book entries found for the selected filter.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <PaginationBar
            page={pagedDayBook.safePage}
            pageSize={pageSize}
            totalItems={dayBookEntries.length}
            onPageChange={setPage}
            onPageSizeChange={setPageSize}
          />
        </div>
      )}

      {/* TAB 2: PARTY STATEMENT */}
      {tab === 'PARTY_STATEMENT' && (
        <div className="space-y-3">
          {partyStmt.data?.summary && (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-xl border border-red-100 bg-white p-3">
                <div className="text-[11px] font-semibold text-neutral-500">Opening Balance</div>
                <div className="text-base font-extrabold text-neutral-900 tabular-nums">
                  {formatINR(partyStmt.data.summary.openingBalancePaise, true)}
                </div>
              </div>
              <div className="rounded-xl border border-red-100 bg-white p-3">
                <div className="text-[11px] font-semibold text-neutral-500">Total Debit (+)</div>
                <div className="text-base font-extrabold text-red-700 tabular-nums">
                  {formatINR(partyStmt.data.summary.totalDebitPaise)}
                </div>
              </div>
              <div className="rounded-xl border border-red-100 bg-white p-3">
                <div className="text-[11px] font-semibold text-neutral-500">Total Credit (-)</div>
                <div className="text-base font-extrabold text-emerald-700 tabular-nums">
                  {formatINR(partyStmt.data.summary.totalCreditPaise)}
                </div>
              </div>
              <div className="rounded-xl border border-red-200 bg-red-50/40 p-3">
                <div className="text-[11px] font-bold text-red-700">Closing Balance</div>
                <div className="text-base font-extrabold text-red-700 tabular-nums">
                  {formatINR(partyStmt.data.summary.closingBalancePaise, true)}
                </div>
              </div>
            </div>
          )}

          <div className="overflow-x-auto rounded-xl border border-red-200 bg-white shadow-sm">
            <div className="flex items-center justify-between border-b border-red-100 bg-red-50/40 px-4 py-3 text-xs">
              <div className="font-bold text-neutral-900">
                {partyStmt.data?.party.name} ({partyStmt.data?.party.type})
              </div>
              <div className="font-extrabold text-red-700 tabular-nums">
                Closing Balance:{' '}
                {formatINR(
                  partyStmt.data?.summary?.closingBalancePaise ??
                    partyStmt.data?.party.currentBalancePaise ??
                    0,
                  true
                )}
              </div>
            </div>
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className="bg-red-600 text-white">
                  <th className="px-3 py-2 text-left">Date</th>
                  <th className="px-3 py-2 text-left">Type</th>
                  <th className="px-3 py-2 text-left">Ref #</th>
                  <th className="px-3 py-2 text-right">Debit (+)</th>
                  <th className="px-3 py-2 text-right">Credit (-)</th>
                  <th className="px-3 py-2 text-right">Balance</th>
                  <th className="px-3 py-2 text-left">Note</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200">
                {pagedPartyEntries.safePage === 1 && partyStmt.data?.summary && (
                  <tr className="bg-amber-50/60 font-semibold text-neutral-800">
                    <td className="px-3 py-2 text-neutral-600">{from || 'Start'}</td>
                    <td className="px-3 py-2 font-bold">OPENING B/F</td>
                    <td className="px-3 py-2 font-mono text-neutral-500">—</td>
                    <td className="px-3 py-2 text-right tabular-nums text-neutral-400">—</td>
                    <td className="px-3 py-2 text-right tabular-nums text-neutral-400">—</td>
                    <td className="px-3 py-2 text-right font-extrabold tabular-nums text-neutral-900">
                      {formatINR(partyStmt.data.summary.openingBalancePaise, true)}
                    </td>
                    <td className="px-3 py-2 text-neutral-600">Opening Balance</td>
                  </tr>
                )}
                {pagedPartyEntries.items.map((row) => (
                  <tr key={row._id}>
                    <td className="px-3 py-2 text-neutral-600">
                      {new Date(row.createdAt).toLocaleDateString('en-IN')}
                    </td>
                    <td className="px-3 py-2 font-semibold">{row.refType}</td>
                    <td className="px-3 py-2 font-mono text-red-700">{row.refNumber}</td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      {row.debitPaise ? formatINR(row.debitPaise) : '—'}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums text-emerald-700">
                      {row.creditPaise ? formatINR(row.creditPaise) : '—'}
                    </td>
                    <td className="px-3 py-2 text-right font-bold tabular-nums">
                      {formatINR(row.balanceAfterPaise, true)}
                    </td>
                    <td className="px-3 py-2 text-neutral-600">{row.note}</td>
                  </tr>
                ))}
                {pagedPartyEntries.items.length === 0 && (
                  <tr>
                    <td colSpan={7} className="py-6 text-center text-neutral-500">
                      No statement entries found for this party.
                    </td>
                  </tr>
                )}
              </tbody>
              {partyStmt.data?.summary && (
                <tfoot className="border-t-2 border-red-200 bg-red-50 text-xs font-extrabold">
                  <tr>
                    <td colSpan={3} className="px-3 py-2.5 text-red-800">
                      Closing Balance / Totals ({partyEntries.length} entries)
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums text-red-700">
                      {formatINR(partyStmt.data.summary.totalDebitPaise)}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums text-emerald-700">
                      {formatINR(partyStmt.data.summary.totalCreditPaise)}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums text-red-700">
                      {formatINR(partyStmt.data.summary.closingBalancePaise, true)}
                    </td>
                    <td className="px-3 py-2.5 text-[11px] font-semibold text-neutral-600">
                      {partyStmt.data.summary.closingBalancePaise > 0
                        ? 'Receivable'
                        : partyStmt.data.summary.closingBalancePaise < 0
                          ? 'Payable'
                          : 'Settled'}
                    </td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
          <PaginationBar
            page={pagedPartyEntries.safePage}
            pageSize={pageSize}
            totalItems={partyEntries.length}
            onPageChange={setPage}
            onPageSizeChange={setPageSize}
          />
        </div>
      )}

      {/* TAB 3: STOCK SUMMARY */}
      {tab === 'STOCK_SUMMARY' && (
        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-3 text-xs">
            <div className="rounded-xl border border-red-100 bg-white p-3">
              <div className="text-neutral-500">Stock Valuation (Cost)</div>
              <div className="mt-1 text-base font-extrabold tabular-nums">
                {formatINR(stockSummary.data?.totals.totalStockValuePaise ?? 0)}
              </div>
            </div>
            <div className="rounded-xl border border-red-100 bg-white p-3">
              <div className="text-neutral-500">Potential Retail Value</div>
              <div className="mt-1 text-base font-extrabold text-emerald-700 tabular-nums">
                {formatINR(stockSummary.data?.totals.totalRetailValuePaise ?? 0)}
              </div>
            </div>
            <div className="rounded-xl border border-red-100 bg-white p-3">
              <div className="text-neutral-500">Low Stock SKUs</div>
              <div className="mt-1 text-base font-extrabold text-red-600 tabular-nums">
                {stockSummary.data?.totals.lowStockCount ?? 0}
              </div>
            </div>
          </div>
          <div className="overflow-x-auto rounded-xl border border-red-200 bg-white shadow-sm">
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className="bg-red-600 text-white">
                  <th className="px-3 py-2 text-left">Item</th>
                  <th className="px-3 py-2 text-left">SKU</th>
                  <th className="px-3 py-2 text-left">HSN</th>
                  <th className="px-3 py-2 text-right">Stock (Base)</th>
                  <th className="px-3 py-2 text-right">Cost / Unit</th>
                  <th className="px-3 py-2 text-right">Sale / Unit</th>
                  <th className="px-3 py-2 text-right">Stock Value</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200">
                {pagedStockRows.items.map((r) => (
                  <tr key={r._id} className={r.isLowStock ? 'bg-red-50/50' : ''}>
                    <td className="px-3 py-2 font-semibold">{r.name}</td>
                    <td className="px-3 py-2 font-mono">{r.sku}</td>
                    <td className="px-3 py-2 font-mono">{r.hsnCode || '—'}</td>
                    <td
                      className={`px-3 py-2 text-right font-bold tabular-nums ${
                        r.isLowStock ? 'text-red-600' : ''
                      }`}
                    >
                      {r.currentStockBase} {r.baseUnit}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      {formatINR(r.purchasePricePaise)}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      {formatINR(r.salePricePaise)}
                    </td>
                    <td className="px-3 py-2 text-right font-bold tabular-nums">
                      {formatINR(r.stockValuePaise)}
                    </td>
                  </tr>
                ))}
                {pagedStockRows.items.length === 0 && (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-neutral-500">
                      No stock items found.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <PaginationBar
            page={pagedStockRows.safePage}
            pageSize={pageSize}
            totalItems={stockRows.length}
            onPageChange={setPage}
            onPageSizeChange={setPageSize}
          />
        </div>
      )}

      {/* TAB 4: ITEM PROFIT */}
      {tab === 'ITEM_PROFIT' && (
        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-3 text-xs">
            <div className="rounded-xl border border-red-100 bg-white p-3">
              <div className="text-neutral-500">Net Taxable Revenue</div>
              <div className="mt-1 text-base font-extrabold tabular-nums">
                {formatINR(itemProfit.data?.totals.revenueTaxablePaise ?? 0)}
              </div>
            </div>
            <div className="rounded-xl border border-red-100 bg-white p-3">
              <div className="text-neutral-500">COGS</div>
              <div className="mt-1 text-base font-extrabold tabular-nums">
                {formatINR(itemProfit.data?.totals.cogsPaise ?? 0)}
              </div>
            </div>
            <div className="rounded-xl border border-red-100 bg-white p-3">
              <div className="text-neutral-500">Gross Profit</div>
              <div className="mt-1 text-base font-extrabold text-red-600 tabular-nums">
                {formatINR(itemProfit.data?.totals.grossProfitPaise ?? 0)}
              </div>
            </div>
          </div>
          <div className="overflow-x-auto rounded-xl border border-red-200 bg-white shadow-sm">
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className="bg-red-600 text-white">
                  <th className="px-3 py-2 text-left">Item</th>
                  <th className="px-3 py-2 text-left">SKU</th>
                  <th className="px-3 py-2 text-right">Net Qty Sold</th>
                  <th className="px-3 py-2 text-right">Taxable Revenue</th>
                  <th className="px-3 py-2 text-right">COGS</th>
                  <th className="px-3 py-2 text-right">Gross Profit</th>
                  <th className="px-3 py-2 text-right">Margin %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200">
                {pagedProfitRows.items.map((r) => (
                  <tr key={r.itemId}>
                    <td className="px-3 py-2 font-semibold">{r.itemName}</td>
                    <td className="px-3 py-2 font-mono">{r.sku}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{r.netQtyBase}</td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      {formatINR(r.revenueTaxablePaise)}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">{formatINR(r.cogsPaise)}</td>
                    <td className="px-3 py-2 text-right font-bold text-red-700 tabular-nums">
                      {formatINR(r.grossProfitPaise)}
                    </td>
                    <td className="px-3 py-2 text-right font-bold tabular-nums">
                      {r.marginPercent}%
                    </td>
                  </tr>
                ))}
                {pagedProfitRows.items.length === 0 && (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-neutral-500">
                      No item sales found for the selected filter.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <PaginationBar
            page={pagedProfitRows.safePage}
            pageSize={pageSize}
            totalItems={profitRows.length}
            onPageChange={setPage}
            onPageSizeChange={setPageSize}
          />
        </div>
      )}

      {/* TAB 5: HSN / GSTR-1 / GSTR-3B */}
      {tab === 'GST' && gstReport.data && (
        <div className="space-y-6">
          {/* GSTR-3B Summary */}
          <div className="rounded-xl border border-red-200 bg-white p-4 shadow-sm">
            <h2 className="mb-3 text-sm font-extrabold text-red-700">
              GSTR-3B Summary (Outward Tax vs Input Tax Credit)
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-xs">
                <thead>
                  <tr className="bg-red-600 text-white">
                    <th className="px-3 py-2 text-left">Nature of Supply</th>
                    <th className="px-3 py-2 text-right">Taxable Value</th>
                    <th className="px-3 py-2 text-right">CGST</th>
                    <th className="px-3 py-2 text-right">SGST</th>
                    <th className="px-3 py-2 text-right">IGST</th>
                    <th className="px-3 py-2 text-right">Total Tax</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-200">
                  <tr>
                    <td className="px-3 py-2 font-semibold">3.1 Outward Taxable Supplies (Net)</td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      {formatINR(gstReport.data.gstr3b.outwardSupplies.taxablePaise)}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      {formatINR(gstReport.data.gstr3b.outwardSupplies.cgstPaise)}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      {formatINR(gstReport.data.gstr3b.outwardSupplies.sgstPaise)}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      {formatINR(gstReport.data.gstr3b.outwardSupplies.igstPaise)}
                    </td>
                    <td className="px-3 py-2 text-right font-bold tabular-nums">
                      {formatINR(gstReport.data.gstr3b.outwardSupplies.totalTaxPaise)}
                    </td>
                  </tr>
                  <tr>
                    <td className="px-3 py-2 font-semibold">4. Eligible ITC (Purchases)</td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      {formatINR(gstReport.data.gstr3b.inwardItc.taxablePaise)}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      {formatINR(gstReport.data.gstr3b.inwardItc.cgstPaise)}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      {formatINR(gstReport.data.gstr3b.inwardItc.sgstPaise)}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      {formatINR(gstReport.data.gstr3b.inwardItc.igstPaise)}
                    </td>
                    <td className="px-3 py-2 text-right font-bold text-emerald-700 tabular-nums">
                      {formatINR(gstReport.data.gstr3b.inwardItc.totalTaxPaise)}
                    </td>
                  </tr>
                  <tr className="bg-red-50/70 font-extrabold text-red-700">
                    <td className="px-3 py-2">Net GST Payable (Outward - ITC)</td>
                    <td className="px-3 py-2 text-right">—</td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      {formatINR(gstReport.data.gstr3b.netTaxPayable.cgstPaise)}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      {formatINR(gstReport.data.gstr3b.netTaxPayable.sgstPaise)}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      {formatINR(gstReport.data.gstr3b.netTaxPayable.igstPaise)}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      {formatINR(gstReport.data.gstr3b.netTaxPayable.totalPaise)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          {/* GSTR-1 HSN Summary */}
          <div className="overflow-x-auto rounded-xl border border-red-200 bg-white shadow-sm">
            <div className="flex items-center justify-between border-b border-red-100 px-4 py-3 text-xs">
              <span className="font-extrabold text-neutral-900">
                GSTR-1 HSN-wise Summary
              </span>
              <span className="font-semibold text-red-700">
                B2B Invoices: {gstReport.data.gstr1.b2bCount} • B2C Invoices:{' '}
                {gstReport.data.gstr1.b2cCount}
              </span>
            </div>
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className="bg-red-600 text-white">
                  <th className="px-3 py-2 text-left">HSN Code</th>
                  <th className="px-3 py-2 text-center">UQC</th>
                  <th className="px-3 py-2 text-right">Rate</th>
                  <th className="px-3 py-2 text-right">Qty</th>
                  <th className="px-3 py-2 text-right">Taxable</th>
                  <th className="px-3 py-2 text-right">CGST</th>
                  <th className="px-3 py-2 text-right">SGST</th>
                  <th className="px-3 py-2 text-right">IGST</th>
                  <th className="px-3 py-2 text-right">Total Value</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200">
                {pagedHsnRows.items.map((h) => (
                  <tr key={`${h.hsnCode}_${h.gstRate}`}>
                    <td className="px-3 py-2 font-mono font-bold">{h.hsnCode}</td>
                    <td className="px-3 py-2 text-center">{h.uqc}</td>
                    <td className="px-3 py-2 text-right">{h.gstRate}%</td>
                    <td className="px-3 py-2 text-right tabular-nums">{h.totalQty}</td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      {formatINR(h.taxableValuePaise)}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">{formatINR(h.cgstPaise)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{formatINR(h.sgstPaise)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{formatINR(h.igstPaise)}</td>
                    <td className="px-3 py-2 text-right font-bold tabular-nums">
                      {formatINR(h.totalValuePaise)}
                    </td>
                  </tr>
                ))}
                {pagedHsnRows.items.length === 0 && (
                  <tr>
                    <td colSpan={9} className="py-8 text-center text-neutral-500">
                      No HSN summary rows found for the selected filter.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <PaginationBar
            page={pagedHsnRows.safePage}
            pageSize={pageSize}
            totalItems={hsnRows.length}
            onPageChange={setPage}
            onPageSizeChange={setPageSize}
          />
        </div>
      )}
    </div>
  );
}
