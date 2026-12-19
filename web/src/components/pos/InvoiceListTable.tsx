import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRightLeft, Image as ImageIcon, IndianRupee, Printer, Search } from 'lucide-react';
import { formatINR, type BusinessProfileDto, type InvoiceType } from '@mybill/shared';
import { apiFetch } from '../../api/client';
import {
  buildDatePresetQuery,
  DatePresetFilterBar,
  paginateSlice,
  PaginationBar,
  type DatePreset,
} from '../common/ListFilterPagination';
import { Modal } from '../common/Modal';
import { PrintInvoiceModal } from './PrintInvoiceModal';
import { UpiQrModal, type InvoiceRecord } from './UpiQrModal';
import { useDebouncedValue } from '../../hooks/useDebouncedValue';

interface InvoiceListTableProps {
  allowedTypes?: InvoiceType[];
  showTypeFilters?: boolean;
}

export function InvoiceListTable({
  allowedTypes,
  showTypeFilters = true,
}: InvoiceListTableProps) {
  const qc = useQueryClient();
  const [typeFilter, setTypeFilter] = useState<string>(
    allowedTypes && allowedTypes.length === 1 ? allowedTypes[0] : ''
  );
  const [datePreset, setDatePreset] = useState<DatePreset>('ALL');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search, 300);
  const [qrInvoice, setQrInvoice] = useState<InvoiceRecord | null>(null);
  const [printState, setPrintState] = useState<{
    invoice: InvoiceRecord;
    format: 'A4' | 'THERMAL';
  } | null>(null);
  const [photoPreview, setPhotoPreview] = useState<{ url: string; title: string } | null>(null);
  const [feedback, setFeedback] = useState('');

  useEffect(() => {
    setPage(1);
  }, [typeFilter, debouncedSearch, datePreset]);

  const { data: profile } = useQuery({
    queryKey: ['business-profile'],
    queryFn: () => apiFetch<BusinessProfileDto>('/api/business-profile'),
  });

  const allowedTypesKey = allowedTypes?.join(',') ?? '';

  const { data: invoices = [], isLoading } = useQuery({
    queryKey: ['invoices', typeFilter, allowedTypesKey, debouncedSearch, datePreset],
    queryFn: () => {
      const params = buildDatePresetQuery(datePreset);
      if (typeFilter) params.set('type', typeFilter);
      if (allowedTypesKey) params.set('types', allowedTypesKey);
      if (debouncedSearch) params.set('search', debouncedSearch);
      return apiFetch<InvoiceRecord[]>(`/api/invoices?${params.toString()}`);
    },
  });

  const visibleInvoices = useMemo(() => {
    if (!allowedTypes || allowedTypes.length === 0) return invoices;
    return invoices.filter((inv) => allowedTypes.includes(inv.invoiceType));
  }, [invoices, allowedTypes]);

  const { items: pagedInvoices, safePage } = useMemo(
    () => paginateSlice(visibleInvoices, page, pageSize),
    [visibleInvoices, page, pageSize]
  );

  const convertMutation = useMutation({
    mutationFn: (id: string) =>
      apiFetch<InvoiceRecord>(`/api/invoices/${id}/convert-to-invoice`, {
        method: 'POST',
      }),
    onSuccess: (newInv) => {
      qc.invalidateQueries({ queryKey: ['invoices'] });
      qc.invalidateQueries({ queryKey: ['items'] });
      qc.invalidateQueries({ queryKey: ['parties'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      setFeedback(`Converted to Sale Invoice ${newInv.invoiceNumber}`);
      setQrInvoice(newInv);
    },
    onError: (err: Error) => setFeedback(`Error: ${err.message}`),
  });

  const filterChips = allowedTypes ?? ['SALE', 'PURCHASE', 'ESTIMATE', 'CREDIT_NOTE'];

  return (
    <div className="space-y-4">
      {feedback && (
        <div className="rounded-lg bg-red-600 px-3 py-2 text-xs font-semibold text-white">
          {feedback}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-100 bg-white p-3 shadow-sm">
        {showTypeFilters && filterChips.length > 1 ? (
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setTypeFilter('')}
              className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                typeFilter === ''
                  ? 'bg-red-600 text-white'
                  : 'bg-red-50 text-red-700 hover:bg-red-100'
              }`}
            >
              All
            </button>
            {filterChips.map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTypeFilter(t)}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                  typeFilter === t
                    ? 'bg-red-600 text-white'
                    : 'bg-red-50 text-red-700 hover:bg-red-100'
                }`}
              >
                {t}
              </button>
            ))}
          </div>
        ) : (
          <div className="text-xs font-bold text-red-700">
            Showing {visibleInvoices.length} document(s)
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <DatePresetFilterBar value={datePreset} onChange={setDatePreset} />
          <div className="relative min-w-[220px]">
            <Search className="pointer-events-none absolute left-3 top-2 h-4 w-4 text-red-500" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search doc # or party..."
              className="w-full rounded-lg border border-red-200 py-1.5 pl-9 pr-3 text-xs outline-none focus:border-red-600"
            />
          </div>
        </div>
      </div>

      <div className="overflow-x-auto rounded-xl border border-red-200 bg-white shadow-sm">
        <table className="w-full border-collapse text-xs">
          <thead>
            <tr className="bg-red-600 text-white">
              <th className="px-3 py-2.5 text-left">Doc #</th>
              <th className="px-3 py-2.5 text-left">Date</th>
              <th className="px-3 py-2.5 text-left">Type</th>
              <th className="px-3 py-2.5 text-left">Party</th>
              <th className="px-3 py-2.5 text-right">Taxable</th>
              <th className="px-3 py-2.5 text-right">GST</th>
              <th className="px-3 py-2.5 text-right">Grand Total</th>
              <th className="px-3 py-2.5 text-right">Balance Due</th>
              <th className="px-3 py-2.5 text-center">Status</th>
              <th className="px-3 py-2.5 text-center">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-200">
            {isLoading ? (
              <tr>
                <td colSpan={10} className="py-10 text-center text-neutral-500">
                  Loading records...
                </td>
              </tr>
            ) : pagedInvoices.length === 0 ? (
              <tr>
                <td colSpan={10} className="py-10 text-center text-neutral-500">
                  No documents found.
                </td>
              </tr>
            ) : (
              pagedInvoices.map((inv) => (
                <tr key={inv._id} className="hover:bg-red-50/40">
                  <td className="px-3 py-2.5 font-mono font-bold text-red-700">
                    <div>{inv.invoiceNumber}</div>
                    {inv.challanNumber && (
                      <div className="text-[10px] font-medium text-neutral-500">
                        Challan: {inv.challanNumber}
                      </div>
                    )}
                  </td>
                  <td className="px-3 py-2.5 text-neutral-600 whitespace-nowrap">
                    <div>{new Date(inv.invoiceDate).toLocaleDateString('en-IN')}</div>
                    <div className="text-[10px] text-neutral-400">
                      {new Date(inv.invoiceDate).toLocaleTimeString('en-IN', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </div>
                  </td>
                  <td className="px-3 py-2.5">
                    <span className="rounded bg-neutral-100 px-1.5 py-0.5 text-[10px] font-bold">
                      {inv.invoiceType}
                    </span>
                  </td>
                  <td className="px-3 py-2.5 font-medium text-neutral-900">
                    {inv.customerSnapshot.name}
                    <div className="text-[10px] text-neutral-500">
                      {inv.isIntraState ? 'Intra (CGST+SGST)' : 'Inter (IGST)'}
                    </div>
                  </td>
                  <td className="px-3 py-2.5 text-right tabular-nums">
                    {formatINR(inv.subTotalTaxablePaise)}
                  </td>
                  <td className="px-3 py-2.5 text-right tabular-nums">
                    {formatINR(inv.totalTaxPaise)}
                  </td>
                  <td className="px-3 py-2.5 text-right font-bold tabular-nums">
                    {formatINR(inv.grandTotalPaise)}
                  </td>
                  <td className="px-3 py-2.5 text-right font-bold text-red-600 tabular-nums">
                    {formatINR(inv.balanceDuePaise)}
                  </td>
                  <td className="px-3 py-2.5 text-center">
                    <span
                      className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        inv.paymentStatus === 'PAID'
                          ? 'bg-emerald-50 text-emerald-700'
                          : inv.paymentStatus === 'PARTIAL'
                            ? 'bg-amber-50 text-amber-700'
                            : inv.paymentStatus === 'CONVERTED'
                              ? 'bg-neutral-200 text-neutral-700'
                              : 'bg-red-50 text-red-700'
                      }`}
                    >
                      {inv.paymentStatus}
                    </span>
                  </td>
                  <td className="px-3 py-2.5 text-center whitespace-nowrap">
                    <div className="inline-flex items-center gap-1">
                      {inv.invoiceType === 'ESTIMATE' && inv.paymentStatus !== 'CONVERTED' && (
                        <button
                          type="button"
                          disabled={convertMutation.isPending}
                          onClick={() => convertMutation.mutate(inv._id)}
                          className="rounded border border-red-300 bg-red-600 px-2 py-1 text-[10px] font-bold text-white hover:bg-red-700"
                          title="Convert Estimate to Sale Invoice"
                        >
                          <ArrowRightLeft className="inline h-3 w-3 mr-1" />
                          Convert
                        </button>
                      )}
                      {inv.invoiceType !== 'ESTIMATE' &&
                        inv.paymentStatus !== 'PAID' &&
                        inv.paymentStatus !== 'CONVERTED' &&
                        inv.balanceDuePaise > 0 && (
                        <button
                          type="button"
                          onClick={() => setQrInvoice(inv)}
                          className="rounded border border-red-600 bg-red-600 px-2 py-1 text-[10px] font-bold text-white transition hover:bg-red-700"
                          title="Pay Now &amp; UPI QR"
                        >
                          <IndianRupee className="inline h-3 w-3 mr-0.5" />
                          Pay Now
                        </button>
                      )}
                      {inv.billImageUrl && (
                        <button
                          type="button"
                          onClick={() =>
                            setPhotoPreview({
                              url: inv.billImageUrl!,
                              title: `${inv.invoiceNumber} — Supplier Bill Photo`,
                            })
                          }
                          className="rounded border border-red-200 bg-red-50 px-2 py-1 text-[10px] font-semibold text-red-700 hover:bg-red-100"
                          title="View Uploaded Bill Photo"
                        >
                          <ImageIcon className="inline h-3 w-3 mr-1" />
                          Photo
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          setPrintState({
                            invoice: inv,
                            format: profile?.defaultPrintFormat ?? 'A4',
                          })
                        }
                        className="rounded border border-neutral-200 bg-white px-2 py-1 text-[10px] font-semibold text-neutral-700 hover:bg-neutral-50"
                        title="Print A4 / Thermal"
                      >
                        <Printer className="inline h-3 w-3 mr-1" />
                        Print
                      </button>
                    </div>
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
        totalItems={visibleInvoices.length}
        onPageChange={setPage}
        onPageSizeChange={setPageSize}
      />

      <UpiQrModal
        invoice={qrInvoice}
        onClose={() => setQrInvoice(null)}
        onInvoiceUpdated={(updated) => setQrInvoice(updated)}
        onOpenPrint={(inv, format) => {
          setQrInvoice(null);
          setPrintState({ invoice: inv, format });
        }}
      />

      <PrintInvoiceModal
        invoice={printState?.invoice ?? null}
        format={printState?.format ?? 'A4'}
        onChangeFormat={(format) =>
          setPrintState((prev) => (prev ? { ...prev, format } : null))
        }
        onClose={() => setPrintState(null)}
      />

      <Modal
        open={Boolean(photoPreview)}
        onClose={() => setPhotoPreview(null)}
        title={photoPreview?.title ?? 'Bill Photo'}
        maxWidthClass="max-w-2xl"
      >
        {photoPreview && (
          <div className="space-y-3 text-center">
            <img
              src={photoPreview.url}
              alt={photoPreview.title}
              className="mx-auto max-h-[70vh] rounded-lg border border-neutral-200 object-contain"
            />
            <div className="text-right">
              <a
                href={photoPreview.url}
                target="_blank"
                rel="noreferrer"
                className="inline-block rounded-lg border border-red-200 px-3 py-1.5 text-xs font-bold text-red-700 hover:bg-red-50"
              >
                Open Original in New Tab
              </a>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
