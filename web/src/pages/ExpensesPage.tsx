import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, Image as ImageIcon, Plus, Receipt, Search, Trash2 } from 'lucide-react';
import {
  EXPENSE_CATEGORIES,
  formatINR,
  rupeesToPaise,
  type ExpenseCategory,
} from '@mybill/shared';
import { apiFetch } from '../api/client';
import {
  buildDatePresetQuery,
  DatePresetFilterBar,
  paginateSlice,
  PaginationBar,
  type DatePreset,
} from '../components/common/ListFilterPagination';
import {
  ProofImageField,
  ProofImageViewerModal,
  needsPaymentProof,
  uploadProofImageIfPresent,
} from '../components/common/ProofImageField';
import { getCurrentLocalTime, getTodayLocalDate } from '../store/posStore';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import type { CompressedBillImage } from '../utils/imageCompress';

interface ExpenseRecord {
  _id: string;
  expenseNumber: string;
  expenseDate: string;
  category: ExpenseCategory;
  title: string;
  vendorName: string;
  amountPaise: number;
  gstPaise: number;
  paymentMode: 'CASH' | 'UPI' | 'BANK_TRANSFER' | 'CHEQUE';
  referenceNo: string;
  proofImageUrl?: string;
  notes: string;
}

export function ExpensesPage() {
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search, 300);
  const [categoryFilter, setCategoryFilter] = useState('');
  const [datePreset, setDatePreset] = useState<DatePreset>('ALL');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [msg, setMsg] = useState('');
  const [proofPhoto, setProofPhoto] = useState<CompressedBillImage | null>(null);
  const [photoViewer, setPhotoViewer] = useState<{ url: string; title: string } | null>(null);

  useEffect(() => {
    setPage(1);
  }, [debouncedSearch, categoryFilter, datePreset]);

  const [form, setForm] = useState({
    expenseDate: getTodayLocalDate(),
    expenseTime: getCurrentLocalTime(),
    category: 'RENT' as ExpenseCategory,
    title: '',
    vendorName: '',
    amountRupees: '',
    gstRupees: '0',
    paymentMode: 'UPI' as ExpenseRecord['paymentMode'],
    referenceNo: '',
    notes: '',
  });

  const { data: expenses = [], isLoading } = useQuery({
    queryKey: ['expenses', debouncedSearch, categoryFilter, datePreset],
    queryFn: () => {
      const params = buildDatePresetQuery(datePreset);
      if (debouncedSearch) params.set('search', debouncedSearch);
      if (categoryFilter) params.set('category', categoryFilter);
      return apiFetch<ExpenseRecord[]>(`/api/expenses?${params.toString()}`);
    },
  });

  const { items: pagedExpenses, safePage } = useMemo(
    () => paginateSlice(expenses, page, pageSize),
    [expenses, page, pageSize]
  );

  const summary = useMemo(() => {
    return expenses.reduce(
      (acc, e) => {
        acc.totalPaise += e.amountPaise;
        acc.gstPaise += e.gstPaise;
        if (e.paymentMode === 'CASH') acc.cashPaise += e.amountPaise;
        else acc.digitalPaise += e.amountPaise;
        return acc;
      },
      { totalPaise: 0, gstPaise: 0, cashPaise: 0, digitalPaise: 0 }
    );
  }, [expenses]);

  const createMutation = useMutation({
    mutationFn: async () => {
      const dt = new Date(`${form.expenseDate || getTodayLocalDate()}T${form.expenseTime || getCurrentLocalTime()}:00`);
      const proof = needsPaymentProof(form.paymentMode)
        ? await uploadProofImageIfPresent(proofPhoto)
        : { url: '', publicId: '' };
      return apiFetch<ExpenseRecord>('/api/expenses', {
        method: 'POST',
        body: JSON.stringify({
          expenseDate: Number.isNaN(dt.getTime()) ? new Date().toISOString() : dt.toISOString(),
          category: form.category,
          title: form.title,
          vendorName: form.vendorName,
          amountPaise: rupeesToPaise(form.amountRupees),
          gstPaise: rupeesToPaise(form.gstRupees || '0'),
          paymentMode: form.paymentMode,
          referenceNo: form.referenceNo,
          proofImageUrl: proof.url,
          proofImagePublicId: proof.publicId,
          notes: form.notes,
        }),
      });
    },
    onSuccess: (created) => {
      qc.invalidateQueries({ queryKey: ['expenses'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      qc.invalidateQueries({ queryKey: ['report-day-book'] });
      setProofPhoto(null);
      setForm({
        expenseDate: getTodayLocalDate(),
        expenseTime: getCurrentLocalTime(),
        category: form.category,
        title: '',
        vendorName: '',
        amountRupees: '',
        gstRupees: '0',
        paymentMode: form.paymentMode,
        referenceNo: '',
        notes: '',
      });
      setMsg(`Saved ${created.expenseNumber} (${formatINR(created.amountPaise)})`);
    },
    onError: (err: Error) => setMsg(`Error: ${err.message}`),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/expenses/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['expenses'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      qc.invalidateQueries({ queryKey: ['report-day-book'] });
    },
  });

  const exportCsv = () => {
    const headers = ['Voucher #', 'Date', 'Category', 'Description', 'Vendor', 'Mode', 'GST (INR)', 'Amount (INR)'];
    const esc = (v: string | number) => `"${String(v).replaceAll('"', '""')}"`;
    const rows = expenses.map((e) => [
      e.expenseNumber,
      new Date(e.expenseDate).toLocaleDateString('en-IN'),
      e.category,
      e.title,
      e.vendorName,
      e.paymentMode,
      (e.gstPaise / 100).toFixed(2),
      (e.amountPaise / 100).toFixed(2),
    ]);
    const csv = [headers.map(esc).join(','), ...rows.map((r) => r.map(esc).join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'MyBill-Expenses.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold tracking-tight text-neutral-900">
            Business Expenses Section
          </h1>
          <p className="text-xs text-neutral-500">
            Track rent, electricity, salaries, freight, packaging, and operating overheads
          </p>
        </div>
        <div className="flex items-center gap-2">
          {msg && (
            <span className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white">
              {msg}
            </span>
          )}
          <button
            type="button"
            onClick={exportCsv}
            className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-50"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 text-xs">
        <div className="rounded-xl border border-red-200 bg-red-600 p-3.5 text-white shadow-sm">
          <div className="text-red-100">Total Expenses</div>
          <div className="mt-1 text-xl font-extrabold tabular-nums">
            {formatINR(summary.totalPaise)}
          </div>
          <div className="mt-0.5 text-[11px] text-red-100">{expenses.length} voucher(s)</div>
        </div>
        <div className="rounded-xl border border-red-100 bg-white p-3.5 shadow-sm">
          <div className="text-neutral-500">Cash Outflow</div>
          <div className="mt-1 text-lg font-extrabold text-neutral-900 tabular-nums">
            {formatINR(summary.cashPaise)}
          </div>
        </div>
        <div className="rounded-xl border border-red-100 bg-white p-3.5 shadow-sm">
          <div className="text-neutral-500">UPI / Bank / Card</div>
          <div className="mt-1 text-lg font-extrabold text-red-700 tabular-nums">
            {formatINR(summary.digitalPaise)}
          </div>
        </div>
        <div className="rounded-xl border border-red-100 bg-white p-3.5 shadow-sm">
          <div className="text-neutral-500">Included GST</div>
          <div className="mt-1 text-lg font-extrabold text-neutral-900 tabular-nums">
            {formatINR(summary.gstPaise)}
          </div>
        </div>
      </div>

      {/* Split Form & Register */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createMutation.mutate();
          }}
          className="lg:col-span-4 space-y-3 rounded-xl border border-red-200 bg-white p-4 shadow-sm text-xs"
        >
          <div className="flex items-center gap-2 border-b border-red-100 pb-2 text-sm font-extrabold text-neutral-900">
            <Receipt className="h-4 w-4 text-red-600" />
            Record New Expense
          </div>

          <div>
            <label className="mb-1 block font-semibold">Category *</label>
            <select
              value={form.category}
              onChange={(e) =>
                setForm({ ...form, category: e.target.value as ExpenseCategory })
              }
              className="w-full rounded-lg border border-red-200 px-2.5 py-2 font-semibold outline-none focus:border-red-600"
            >
              {EXPENSE_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block font-semibold">Date *</label>
              <input
                type="date"
                required
                value={form.expenseDate}
                onChange={(e) => setForm({ ...form, expenseDate: e.target.value })}
                className="w-full rounded-lg border border-red-200 px-2.5 py-2 outline-none focus:border-red-600"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold">Time *</label>
              <input
                type="time"
                required
                value={form.expenseTime}
                onChange={(e) => setForm({ ...form, expenseTime: e.target.value })}
                className="w-full rounded-lg border border-red-200 px-2.5 py-2 outline-none focus:border-red-600"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block font-semibold">Expense Title / Description *</label>
            <input
              required
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              placeholder="e.g. Shop Electricity Bill / Staff Tea"
              className="w-full rounded-lg border border-red-200 px-3 py-2 outline-none focus:border-red-600"
            />
          </div>

          <div>
            <label className="mb-1 block font-semibold">Paid To / Vendor</label>
            <input
              value={form.vendorName}
              onChange={(e) => setForm({ ...form, vendorName: e.target.value })}
              placeholder="Vendor or payee name"
              className="w-full rounded-lg border border-red-200 px-3 py-2 outline-none focus:border-red-600"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block font-semibold">Amount (₹) *</label>
              <input
                required
                type="number"
                step="0.01"
                min="0.01"
                value={form.amountRupees}
                onChange={(e) => setForm({ ...form, amountRupees: e.target.value })}
                placeholder="0.00"
                className="w-full rounded-lg border border-red-200 px-3 py-2 text-sm font-bold tabular-nums outline-none focus:border-red-600"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold">GST Component (₹)</label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={form.gstRupees}
                onChange={(e) => setForm({ ...form, gstRupees: e.target.value })}
                className="w-full rounded-lg border border-red-200 px-3 py-2 tabular-nums outline-none focus:border-red-600"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block font-semibold">Payment Mode</label>
              <select
                value={form.paymentMode}
                onChange={(e) =>
                  setForm({ ...form, paymentMode: e.target.value as ExpenseRecord['paymentMode'] })
                }
                className="w-full rounded-lg border border-red-200 px-2.5 py-2 outline-none focus:border-red-600"
              >
                <option value="UPI">UPI</option>
                <option value="CASH">CASH</option>
                <option value="BANK_TRANSFER">BANK TRANSFER</option>
                <option value="CHEQUE">CHEQUE</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block font-semibold">Ref / Bill #</label>
              <input
                value={form.referenceNo}
                onChange={(e) => setForm({ ...form, referenceNo: e.target.value })}
                placeholder="UTR / Bill #"
                className="w-full rounded-lg border border-red-200 px-2.5 py-2 outline-none focus:border-red-600"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block font-semibold">Notes</label>
            <input
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              placeholder="Optional notes..."
              className="w-full rounded-lg border border-red-200 px-3 py-2 outline-none focus:border-red-600"
            />
          </div>

          {needsPaymentProof(form.paymentMode) && (
            <ProofImageField
              value={proofPhoto}
              onChange={setProofPhoto}
              label={
                form.paymentMode === 'CHEQUE'
                  ? 'Cheque Photo (Optional)'
                  : 'Bank Transfer Proof (Optional)'
              }
              onError={(err) => {
                if (err) setMsg(`Error: ${err}`);
              }}
            />
          )}

          <button
            type="submit"
            disabled={createMutation.isPending}
            className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-red-600 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-red-700 disabled:opacity-50"
          >
            <Plus className="h-4 w-4" />
            {createMutation.isPending ? 'Saving...' : 'Save Expense Voucher'}
          </button>
        </form>

        <div className="lg:col-span-8 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-100 bg-white p-3 shadow-sm">
            <div className="relative flex-1 min-w-[180px]">
              <Search className="pointer-events-none absolute left-3 top-2 h-4 w-4 text-red-500" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search expense title, vendor, or voucher #..."
                className="w-full rounded-lg border border-red-200 py-1.5 pl-9 pr-3 text-xs outline-none focus:border-red-600"
              />
            </div>
            <DatePresetFilterBar value={datePreset} onChange={setDatePreset} />
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-semibold outline-none focus:border-red-600"
            >
              <option value="">All Categories</option>
              {EXPENSE_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div className="overflow-x-auto rounded-xl border border-red-200 bg-white shadow-sm">
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className="bg-red-600 text-white">
                  <th className="px-3 py-2.5 text-left">Voucher #</th>
                  <th className="px-3 py-2.5 text-left">Date</th>
                  <th className="px-3 py-2.5 text-left">Category</th>
                  <th className="px-3 py-2.5 text-left">Description &amp; Payee</th>
                  <th className="px-3 py-2.5 text-left">Mode</th>
                  <th className="px-3 py-2.5 text-right">Amount</th>
                  <th className="px-2 py-2.5"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200">
                {isLoading ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-neutral-500">
                      Loading expenses...
                    </td>
                  </tr>
                ) : pagedExpenses.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-neutral-500">
                      No expenses recorded.
                    </td>
                  </tr>
                ) : (
                  pagedExpenses.map((exp) => (
                    <tr key={exp._id} className="hover:bg-red-50/40">
                      <td className="px-3 py-2.5 font-mono font-bold text-red-700">
                        {exp.expenseNumber}
                      </td>
                      <td className="px-3 py-2.5 text-neutral-600 whitespace-nowrap">
                        <div>{new Date(exp.expenseDate).toLocaleDateString('en-IN')}</div>
                        <div className="text-[10px] text-neutral-400">
                          {new Date(exp.expenseDate).toLocaleTimeString('en-IN', {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </div>
                      </td>
                      <td className="px-3 py-2.5">
                        <span className="rounded border border-red-200 bg-red-50 px-1.5 py-0.5 text-[10px] font-bold text-red-700">
                          {exp.category}
                        </span>
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="font-semibold text-neutral-900">{exp.title}</div>
                        <div className="text-[10px] text-neutral-500">
                          {exp.vendorName || '—'} {exp.referenceNo ? `• Ref: ${exp.referenceNo}` : ''}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 font-medium">
                        <div>{exp.paymentMode}</div>
                        {exp.proofImageUrl && (
                          <button
                            type="button"
                            onClick={() =>
                              setPhotoViewer({
                                url: exp.proofImageUrl!,
                                title: `${exp.expenseNumber} — Payment Proof`,
                              })
                            }
                            className="mt-1 inline-flex items-center gap-1 rounded border border-red-200 bg-red-50 px-1.5 py-0.5 text-[10px] font-bold text-red-700 hover:bg-red-100"
                          >
                            <ImageIcon className="h-3 w-3" />
                            Photo
                          </button>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-right font-bold text-red-700 tabular-nums">
                        {formatINR(exp.amountPaise)}
                      </td>
                      <td className="px-2 py-2.5 text-center">
                        <button
                          type="button"
                          onClick={() => deleteMutation.mutate(exp._id)}
                          className="rounded p-1 text-neutral-400 hover:bg-red-50 hover:text-red-600"
                          title="Delete expense"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <PaginationBar
            page={safePage}
            pageSize={pageSize}
            totalItems={expenses.length}
            onPageChange={setPage}
            onPageSizeChange={setPageSize}
          />
        </div>
      </div>

      <ProofImageViewerModal photo={photoViewer} onClose={() => setPhotoViewer(null)} />
    </div>
  );
}
