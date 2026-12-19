import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowDownLeft, ArrowUpRight, CheckCircle2, Image as ImageIcon, Plus, QrCode, Search } from 'lucide-react';
import {
  formatINR,
  paiseToRupeesInput,
  rupeesToPaise,
  type BusinessProfileDto,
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
import { QuickUpiQrModal } from '../components/pos/QuickUpiQrModal';
import type { InvoiceRecord } from '../components/pos/UpiQrModal';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import type { PartyRecord } from '../store/posStore';
import type { CompressedBillImage } from '../utils/imageCompress';

interface PaymentRecord {
  _id: string;
  paymentNumber: string;
  direction: 'IN' | 'OUT';
  partyName: string;
  paymentDate: string;
  amountPaise: number;
  discountPaise?: number;
  mode: string;
  referenceNo: string;
  proofImageUrl?: string;
  notes: string;
  allocations: { invoiceNumber: string; allocatedPaise: number }[];
}

const PAY_MODES: {
  id: 'UPI' | 'CASH' | 'BANK_TRANSFER' | 'CHEQUE';
  label: string;
}[] = [
  { id: 'UPI', label: 'UPI' },
  { id: 'CASH', label: 'Cash' },
  { id: 'BANK_TRANSFER', label: 'Bank Transfer' },
  { id: 'CHEQUE', label: 'Cheque' },
];

export function PaymentsPage() {
  const qc = useQueryClient();
  const [direction, setDirection] = useState<'IN' | 'OUT'>('IN');
  const [partyId, setPartyId] = useState('');
  const [amountRupees, setAmountRupees] = useState('0.00');
  const [discountRupees, setDiscountRupees] = useState('');
  const [mode, setMode] = useState<'UPI' | 'CASH' | 'BANK_TRANSFER' | 'CHEQUE'>('UPI');
  const [referenceNo, setReferenceNo] = useState('');
  const [notes, setNotes] = useState('');
  const [allocMap, setAllocMap] = useState<Record<string, number>>({});
  const [msg, setMsg] = useState('');
  const [showUpiQrModal, setShowUpiQrModal] = useState(false);
  const [proofPhoto, setProofPhoto] = useState<CompressedBillImage | null>(null);
  const [photoViewer, setPhotoViewer] = useState<{ url: string; title: string } | null>(null);

  const [listDirectionFilter, setListDirectionFilter] = useState<'ALL' | 'IN' | 'OUT'>('ALL');
  const [datePreset, setDatePreset] = useState<DatePreset>('ALL');
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search, 300);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  useEffect(() => {
    setPage(1);
  }, [listDirectionFilter, datePreset, debouncedSearch]);

  const { data: profile } = useQuery({
    queryKey: ['business-profile'],
    queryFn: () => apiFetch<BusinessProfileDto>('/api/business-profile'),
  });

  const { data: parties = [] } = useQuery({
    queryKey: ['parties'],
    queryFn: () => apiFetch<PartyRecord[]>('/api/parties'),
  });

  const { data: payments = [] } = useQuery({
    queryKey: ['payments', listDirectionFilter, datePreset, debouncedSearch],
    queryFn: () => {
      const params = buildDatePresetQuery(datePreset);
      if (listDirectionFilter !== 'ALL') params.set('direction', listDirectionFilter);
      if (debouncedSearch.trim()) params.set('search', debouncedSearch.trim());
      return apiFetch<PaymentRecord[]>(`/api/payments?${params.toString()}`);
    },
  });

  const { items: pagedPayments, safePage } = useMemo(
    () => paginateSlice(payments, page, pageSize),
    [payments, page, pageSize]
  );

  const { data: partyLedgerData } = useQuery({
    queryKey: ['party-ledger', partyId],
    enabled: Boolean(partyId),
    queryFn: () =>
      apiFetch<{ party: PartyRecord; openInvoices: InvoiceRecord[] }>(
        `/api/parties/${partyId}/ledger`
      ),
  });

  useEffect(() => {
    if (!partyId && parties.length > 0) {
      const target =
        parties.find((p) => (direction === 'IN' ? p.currentBalancePaise > 0 : p.currentBalancePaise < 0)) ??
        parties[0];
      setPartyId(target._id);
    }
  }, [partyId, parties, direction]);

  const openInvoices = (partyLedgerData?.openInvoices ?? []).filter((inv) =>
    direction === 'IN' ? inv.invoiceType === 'SALE' : inv.invoiceType === 'PURCHASE'
  );

  const toggleInvoiceAllocation = (inv: InvoiceRecord) => {
    setAllocMap((prev) => {
      const next = { ...prev };
      if (next[inv._id]) {
        delete next[inv._id];
      } else {
        next[inv._id] = inv.balanceDuePaise;
      }
      const sumPaise = Object.values(next).reduce((a, b) => a + b, 0);
      const discPaise = Math.max(0, rupeesToPaise(discountRupees));
      if (sumPaise > 0) setAmountRupees(paiseToRupeesInput(Math.max(0, sumPaise - discPaise)));
      return next;
    });
  };

  const handleDiscountChange = (rawDisc: string) => {
    const prevDiscPaise = Math.max(0, rupeesToPaise(discountRupees));
    const nextDiscPaise = Math.max(0, rupeesToPaise(rawDisc));
    const selectedAllocSum = Object.values(allocMap).reduce((a, b) => a + b, 0);
    const curAmountPaise = Math.max(0, rupeesToPaise(amountRupees));

    setDiscountRupees(rawDisc);
    if (selectedAllocSum > 0 && curAmountPaise + prevDiscPaise === selectedAllocSum) {
      setAmountRupees(paiseToRupeesInput(Math.max(0, selectedAllocSum - nextDiscPaise)));
    }
  };

  const amountPaisePreview = Math.max(0, rupeesToPaise(amountRupees));
  const discountPaisePreview = Math.max(0, rupeesToPaise(discountRupees));
  const totalSettledPreview = amountPaisePreview + discountPaisePreview;

  const createPaymentMutation = useMutation({
    mutationFn: async () => {
      const amountPaise = Math.max(0, rupeesToPaise(amountRupees));
      const discountPaise = Math.max(0, rupeesToPaise(discountRupees));
      const allocations = Object.entries(allocMap)
        .filter(([, paise]) => paise > 0)
        .map(([invoiceId, allocatedPaise]) => ({ invoiceId, allocatedPaise }));
      const proof = needsPaymentProof(mode)
        ? await uploadProofImageIfPresent(proofPhoto)
        : { url: '', publicId: '' };

      return apiFetch<PaymentRecord>('/api/payments', {
        method: 'POST',
        body: JSON.stringify({
          direction,
          partyId,
          amountPaise,
          discountPaise,
          mode,
          referenceNo,
          proofImageUrl: proof.url,
          proofImagePublicId: proof.publicId,
          notes,
          allocations,
        }),
      });
    },
    onSuccess: (created) => {
      qc.invalidateQueries({ queryKey: ['payments'] });
      qc.invalidateQueries({ queryKey: ['invoices'] });
      qc.invalidateQueries({ queryKey: ['parties'] });
      qc.invalidateQueries({ queryKey: ['party-ledger', partyId] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      qc.invalidateQueries({ queryKey: ['report-day-book'] });
      qc.invalidateQueries({ queryKey: ['report-party-stmt'] });
      setAllocMap({});
      setAmountRupees('0.00');
      setDiscountRupees('');
      setReferenceNo('');
      setProofPhoto(null);
      setNotes('');
      setMsg(
        `Recorded ${created.paymentNumber} (${formatINR(created.amountPaise)}${
          (created.discountPaise ?? 0) > 0 ? ` + Disc ${formatINR(created.discountPaise ?? 0)}` : ''
        })`
      );
    },
    onError: (err: Error) => setMsg(`Error: ${err.message}`),
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold tracking-tight text-neutral-900">
            Payment In / Out &amp; Invoice Allocation
          </h1>
          <p className="text-xs text-neutral-500">
            Linked atomically to invoices and immutable PartyLedger entries
          </p>
        </div>
        {msg && (
          <span className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white">
            {msg}
          </span>
        )}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Entry Form */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createPaymentMutation.mutate();
          }}
          className="lg:col-span-5 space-y-4 rounded-xl border border-red-200 bg-white p-4 shadow-sm"
        >
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                setDirection('IN');
                setAllocMap({});
              }}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-bold transition ${
                direction === 'IN'
                  ? 'bg-red-600 text-white'
                  : 'border border-red-200 bg-red-50/50 text-red-700'
              }`}
            >
              <ArrowDownLeft className="h-4 w-4" />
              Payment In (Receipt)
            </button>
            <button
              type="button"
              onClick={() => {
                setDirection('OUT');
                setAllocMap({});
              }}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-bold transition ${
                direction === 'OUT'
                  ? 'bg-red-600 text-white'
                  : 'border border-red-200 bg-red-50/50 text-red-700'
              }`}
            >
              <ArrowUpRight className="h-4 w-4" />
              Payment Out (Payout)
            </button>
          </div>

          <div className="space-y-3 text-xs">
            <div>
              <label className="mb-1 block font-semibold">Party *</label>
              <select
                value={partyId}
                onChange={(e) => {
                  setPartyId(e.target.value);
                  setAllocMap({});
                }}
                className="w-full rounded-lg border border-red-200 px-3 py-2 font-semibold outline-none focus:border-red-600"
              >
                {parties.map((p) => (
                  <option key={p._id} value={p._id}>
                    {p.name} (Bal: {formatINR(p.currentBalancePaise, true)})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block font-semibold">Amount (₹)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={amountRupees}
                  onChange={(e) => setAmountRupees(e.target.value)}
                  className="w-full rounded-lg border border-red-200 px-3 py-2 text-sm font-bold tabular-nums outline-none focus:border-red-600"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold">Discount (₹)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  placeholder="0.00"
                  value={discountRupees}
                  onChange={(e) => handleDiscountChange(e.target.value)}
                  className="w-full rounded-lg border border-red-200 px-3 py-2 text-sm font-semibold tabular-nums outline-none focus:border-red-600"
                />
              </div>
            </div>

            {discountPaisePreview > 0 && (
              <div className="flex items-center justify-between rounded-lg border border-red-100 bg-red-50/40 px-3 py-1.5 text-[11px] tabular-nums">
                <span className="text-neutral-600">
                  Paid {formatINR(amountPaisePreview)} + Discount {formatINR(discountPaisePreview)}
                </span>
                <span className="font-bold text-red-700">
                  Total Settled: {formatINR(totalSettledPreview)}
                </span>
              </div>
            )}

            <div className="space-y-3">
              <div>
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <label className="font-semibold">Mode</label>
                  {direction === 'IN' && mode === 'UPI' && (
                    <button
                      type="button"
                      onClick={() => setShowUpiQrModal(true)}
                      className="inline-flex items-center gap-1 rounded-full border border-red-200 bg-red-50 px-2.5 py-0.5 text-[11px] font-bold text-red-700 hover:bg-red-100"
                    >
                      <QrCode className="h-3 w-3" />
                      Show QR
                    </button>
                  )}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {PAY_MODES.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => {
                        setMode(m.id);
                        if (m.id === 'UPI' && direction === 'IN') {
                          setShowUpiQrModal(true);
                        }
                      }}
                      className={`rounded-lg px-2.5 py-1.5 text-[11px] font-bold transition ${
                        mode === m.id
                          ? 'bg-red-600 text-white shadow-sm'
                          : 'border border-red-200 bg-red-50/40 text-red-800 hover:bg-red-100'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="mb-1 block font-semibold">UTR / Reference No.</label>
                <input
                  value={referenceNo}
                  onChange={(e) => setReferenceNo(e.target.value)}
                  placeholder="UPI UTR / Bank Ref / Cheque No"
                  className="w-full rounded-lg border border-red-200 px-3 py-2 outline-none focus:border-red-600"
                />
              </div>

              {needsPaymentProof(mode) && (
                <ProofImageField
                  value={proofPhoto}
                  onChange={setProofPhoto}
                  label={
                    mode === 'CHEQUE'
                      ? 'Cheque Photo (Optional)'
                      : 'Bank Transfer Proof (Optional)'
                  }
                  onError={(err) => {
                    if (err) setMsg(`Error: ${err}`);
                  }}
                />
              )}
            </div>

            {/* Open Invoices Allocation */}
            <div className="rounded-lg border border-red-100 bg-red-50/40 p-3">
              <div className="mb-2 font-bold text-red-800">
                Link to Unpaid Invoices ({openInvoices.length})
              </div>
              {openInvoices.length === 0 ? (
                <div className="text-[11px] text-neutral-500">
                  No pending {direction === 'IN' ? 'sale' : 'purchase'} invoices for this party.
                </div>
              ) : (
                <div className="max-h-40 space-y-1.5 overflow-y-auto">
                  {openInvoices.map((inv) => {
                    const checked = Boolean(allocMap[inv._id]);
                    return (
                      <label
                        key={inv._id}
                        className="flex items-center justify-between rounded border border-red-100 bg-white px-2.5 py-1.5 cursor-pointer hover:border-red-400"
                      >
                        <div className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleInvoiceAllocation(inv)}
                            className="accent-red-600"
                          />
                          <span className="font-mono font-bold text-red-700">
                            {inv.invoiceNumber}
                          </span>
                        </div>
                        <span className="font-semibold tabular-nums">
                          Due: {formatINR(inv.balanceDuePaise)}
                        </span>
                      </label>
                    );
                  })}
                </div>
              )}
            </div>

            <div>
              <label className="mb-1 block font-semibold">Notes</label>
              <input
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Optional narration..."
                className="w-full rounded-lg border border-red-200 px-3 py-2 outline-none focus:border-red-600"
              />
            </div>

            <button
              type="submit"
              disabled={createPaymentMutation.isPending || totalSettledPreview <= 0}
              className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-red-600 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-red-700 disabled:opacity-50"
            >
              <Plus className="h-4 w-4" />
              {createPaymentMutation.isPending ? 'Recording...' : `Record Payment ${direction}`}
            </button>
          </div>
        </form>

        {/* Payment Receipts List */}
        <div className="lg:col-span-7 space-y-3">
          <div className="overflow-hidden rounded-xl border border-red-200 bg-white shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-red-100 px-4 py-3">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-bold text-neutral-900">
                  Payment Receipts &amp; Payouts
                </h2>
                <div className="flex rounded-lg border border-red-200 bg-red-50/40 p-0.5 text-[11px] font-bold">
                  {(['ALL', 'IN', 'OUT'] as const).map((dir) => (
                    <button
                      key={dir}
                      type="button"
                      onClick={() => setListDirectionFilter(dir)}
                      className={`rounded-md px-2 py-0.5 transition ${
                        listDirectionFilter === dir
                          ? 'bg-red-600 text-white'
                          : 'text-red-700 hover:bg-red-100'
                      }`}
                    >
                      {dir}
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <DatePresetFilterBar value={datePreset} onChange={setDatePreset} />
                <div className="relative min-w-[165px]">
                  <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-red-500" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Receipt # or party..."
                    className="w-full rounded-lg border border-red-200 bg-red-50/20 py-1.5 pl-8 pr-2.5 text-xs outline-none focus:border-red-600 focus:bg-white"
                  />
                </div>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-xs">
                <thead>
                  <tr className="bg-red-600 text-white">
                    <th className="px-3 py-2 text-left">Receipt #</th>
                    <th className="px-3 py-2 text-left">Date</th>
                    <th className="px-3 py-2 text-left">Party</th>
                    <th className="px-3 py-2 text-left">Mode / Ref</th>
                    <th className="px-3 py-2 text-left">Allocated</th>
                    <th className="px-3 py-2 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-200">
                  {pagedPayments.map((p) => (
                    <tr key={p._id} className="hover:bg-red-50/40">
                      <td className="px-3 py-2.5 font-mono font-bold text-red-700">
                        {p.paymentNumber}
                        <span
                          className={`ml-1.5 rounded px-1 py-0.5 text-[10px] font-bold ${
                            p.direction === 'IN'
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-red-50 text-red-700'
                          }`}
                        >
                          {p.direction}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-neutral-600">
                        {new Date(p.paymentDate).toLocaleDateString('en-IN')}
                      </td>
                      <td className="px-3 py-2.5 font-medium">{p.partyName}</td>
                      <td className="px-3 py-2.5">
                        <span className="font-semibold">{p.mode}</span>
                        {p.referenceNo && (
                          <div className="font-mono text-[10px] text-neutral-500">
                            {p.referenceNo}
                          </div>
                        )}
                        {p.proofImageUrl && (
                          <button
                            type="button"
                            onClick={() =>
                              setPhotoViewer({
                                url: p.proofImageUrl!,
                                title: `${p.paymentNumber} — Payment Proof`,
                              })
                            }
                            className="mt-1 inline-flex items-center gap-1 rounded border border-red-200 bg-red-50 px-1.5 py-0.5 text-[10px] font-bold text-red-700 hover:bg-red-100"
                          >
                            <ImageIcon className="h-3 w-3" />
                            Photo
                          </button>
                        )}
                      </td>
                      <td className="px-3 py-2.5">
                        {p.allocations.length > 0 ? (
                          p.allocations.map((a) => (
                            <div key={a.invoiceNumber} className="flex items-center gap-1 text-[11px]">
                              <CheckCircle2 className="h-3 w-3 text-emerald-600" />
                              <span className="font-mono">{a.invoiceNumber}</span>
                              <span className="text-neutral-500">({formatINR(a.allocatedPaise)})</span>
                            </div>
                          ))
                        ) : (
                          <span className="text-neutral-400">On-account</span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-right font-bold tabular-nums">
                        <div>{formatINR(p.amountPaise)}</div>
                        {(p.discountPaise ?? 0) > 0 && (
                          <div className="text-[10px] font-semibold text-emerald-700">
                            Disc: {formatINR(p.discountPaise ?? 0)}
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                  {pagedPayments.length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-10 text-center text-neutral-500">
                        No payments recorded for the current filter.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <PaginationBar
            page={safePage}
            pageSize={pageSize}
            totalItems={payments.length}
            onPageChange={setPage}
            onPageSizeChange={setPageSize}
          />
        </div>
      </div>

      <QuickUpiQrModal
        open={showUpiQrModal && direction === 'IN'}
        onClose={() => setShowUpiQrModal(false)}
        upiId={profile?.upiId}
        payeeName={profile?.upiPayeeName}
        tradeName={profile?.tradeName}
        amountPaise={amountPaisePreview}
        referenceLabel="PAYMENT-IN"
        note={notes || 'Payment Receipt'}
        onConfirmAction={
          amountPaisePreview > 0 && Boolean(partyId)
            ? () => {
                setShowUpiQrModal(false);
                createPaymentMutation.mutate();
              }
            : undefined
        }
        confirmLabel={
          amountPaisePreview > 0
            ? `Done • Record Payment (${formatINR(amountPaisePreview)})`
            : undefined
        }
        confirmDisabled={createPaymentMutation.isPending}
      />

      <ProofImageViewerModal photo={photoViewer} onClose={() => setPhotoViewer(null)} />
    </div>
  );
}
