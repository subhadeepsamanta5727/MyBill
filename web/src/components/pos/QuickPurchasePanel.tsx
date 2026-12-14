import { useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Camera,
  CheckCircle2,
  Eye,
  Image as ImageIcon,
  Printer,
  RotateCcw,
  Trash2,
  UserPlus,
  Zap,
} from 'lucide-react';
import {
  formatINR,
  INDIAN_STATES,
  rupeesToPaise,
  type BusinessProfileDto,
} from '@mybill/shared';
import { apiFetch } from '../../api/client';
import { Modal } from '../common/Modal';
import { useGlobalShortcuts } from '../../hooks/useGlobalShortcuts';
import {
  getCurrentLocalTime,
  getTodayLocalDate,
  type PartyRecord,
} from '../../store/posStore';
import { PartyAutocomplete } from './PartyAutocomplete';
import { PrintInvoiceModal } from './PrintInvoiceModal';
import type { InvoiceRecord } from './UpiQrModal';
import {
  compressBillImageFile,
  formatFileSize,
  type CompressedBillImage,
} from '../../utils/imageCompress';

type QuickPurPayMode = 'CASH' | 'UPI' | 'BANK_TRANSFER' | 'CHEQUE';

const QUICK_PAY_MODES: { id: QuickPurPayMode; label: string }[] = [
  { id: 'CASH', label: 'Cash' },
  { id: 'UPI', label: 'UPI' },
  { id: 'BANK_TRANSFER', label: 'Bank Transfer' },
  { id: 'CHEQUE', label: 'Cheque' },
];

export function QuickPurchasePanel() {
  const qc = useQueryClient();
  const totalInputRef = useRef<HTMLInputElement>(null);

  const [selectedVendor, setSelectedVendor] = useState<PartyRecord | null>(null);
  const [invoiceDate, setInvoiceDate] = useState(getTodayLocalDate);
  const [invoiceTime, setInvoiceTime] = useState(getCurrentLocalTime);
  const [vendorBillNo, setVendorBillNo] = useState('');
  const [totalRupees, setTotalRupees] = useState('');
  const [fullPaidChecked, setFullPaidChecked] = useState(true);
  const [paidRupees, setPaidRupees] = useState('');
  const [paymentMode, setPaymentMode] = useState<QuickPurPayMode>('CASH');
  const [paymentRef, setPaymentRef] = useState('');
  const [notes, setNotes] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [compressedPhoto, setCompressedPhoto] = useState<CompressedBillImage | null>(null);
  const [compressingPhoto, setCompressingPhoto] = useState(false);
  const [previewPhotoModal, setPreviewPhotoModal] = useState<{
    url: string;
    title: string;
  } | null>(null);

  const [lastSavedInvoice, setLastSavedInvoice] = useState<InvoiceRecord | null>(null);
  const [printState, setPrintState] = useState<{
    invoice: InvoiceRecord;
    format: 'A4' | 'THERMAL';
  } | null>(null);

  const [showNewVendorModal, setShowNewVendorModal] = useState(false);
  const [newVendorError, setNewVendorError] = useState('');
  const [newVendorForm, setNewVendorForm] = useState({
    name: '',
    phone: '',
    gstin: '',
    address: '',
    stateCode: '27',
  });

  const { data: profile } = useQuery({
    queryKey: ['business-profile'],
    queryFn: () => apiFetch<BusinessProfileDto>('/api/business-profile'),
  });

  const { data: allParties = [] } = useQuery({
    queryKey: ['parties'],
    queryFn: () => apiFetch<PartyRecord[]>('/api/parties'),
  });

  const { data: recentPurchases = [] } = useQuery({
    queryKey: ['invoices', 'PURCHASE', 'quick-recent'],
    queryFn: () => apiFetch<InvoiceRecord[]>('/api/invoices?type=PURCHASE'),
  });

  const { data: cloudinaryStatus } = useQuery({
    queryKey: ['cloudinary-status'],
    queryFn: () => apiFetch<{ configured: boolean; folder: string }>('/api/uploads/cloudinary-status'),
  });

  const vendorList = useMemo(() => {
    const suppliers = allParties.filter(
      (p) => p.type === 'SUPPLIER' || p.type === 'BOTH'
    );
    return suppliers.length > 0 ? suppliers : allParties;
  }, [allParties]);

  const totalAmountPaise = useMemo(() => {
    const n = Number.parseFloat(totalRupees);
    if (!Number.isFinite(n) || n <= 0) return 0;
    return rupeesToPaise(n);
  }, [totalRupees]);

  const rawPaidPaise = useMemo(() => {
    if (fullPaidChecked) return totalAmountPaise;
    const n = Number.parseFloat(paidRupees);
    if (!Number.isFinite(n) || n <= 0) return 0;
    return rupeesToPaise(n);
  }, [fullPaidChecked, paidRupees, totalAmountPaise]);

  const effectivePaidPaise = Math.min(totalAmountPaise, rawPaidPaise);
  const balanceDuePaise = Math.max(0, totalAmountPaise - effectivePaidPaise);
  const paymentStatus: 'PAID' | 'PARTIAL' | 'UNPAID' =
    totalAmountPaise > 0 && balanceDuePaise === 0
      ? 'PAID'
      : effectivePaidPaise > 0
        ? 'PARTIAL'
        : 'UNPAID';

  const openNewVendorModal = (prefillName = '') => {
    setNewVendorError('');
    setNewVendorForm({
      name: prefillName,
      phone: '',
      gstin: '',
      address: '',
      stateCode: profile?.stateCode || '27',
    });
    setShowNewVendorModal(true);
  };

  const createVendorMutation = useMutation({
    mutationFn: () =>
      apiFetch<PartyRecord>('/api/parties', {
        method: 'POST',
        body: JSON.stringify({
          name: newVendorForm.name,
          type: 'SUPPLIER',
          phone: newVendorForm.phone,
          email: '',
          address: newVendorForm.address,
          gstin: newVendorForm.gstin,
          stateCode: newVendorForm.stateCode || profile?.stateCode || '27',
          openingBalancePaise: 0,
        }),
      }),
    onSuccess: (created) => {
      qc.setQueryData<PartyRecord[]>(['parties'], (old = []) => [...old, created]);
      qc.invalidateQueries({ queryKey: ['parties'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      setSelectedVendor(created);
      setShowNewVendorModal(false);
      setNewVendorError('');
      setErrorMsg('');
      setTimeout(() => totalInputRef.current?.focus(), 0);
    },
    onError: (err: Error) => setNewVendorError(err.message),
  });

  const resetForm = () => {
    setSelectedVendor(null);
    setVendorBillNo('');
    setTotalRupees('');
    setFullPaidChecked(true);
    setPaidRupees('');
    setPaymentRef('');
    setNotes('');
    setCompressedPhoto(null);
    setErrorMsg('');
  };

  const handleBillImageSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErrorMsg('');
    setCompressingPhoto(true);
    try {
      const compressed = await compressBillImageFile(file);
      setCompressedPhoto(compressed);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to compress image');
    } finally {
      setCompressingPhoto(false);
    }
  };

  const saveQuickPurchaseMutation = useMutation({
    mutationFn: async () => {
      if (!selectedVendor) {
        throw new Error('Select or add a Vendor Name first');
      }
      if (totalAmountPaise <= 0) {
        throw new Error('Enter a valid Total Amount greater than ₹0');
      }

      const safeDate = invoiceDate || getTodayLocalDate();
      const safeTime = invoiceTime || getCurrentLocalTime();
      const combined = new Date(`${safeDate}T${safeTime}:00`);

      let billImageUrl = '';
      let billImagePublicId = '';
      if (compressedPhoto) {
        const uploaded = await apiFetch<{ url: string; publicId: string }>(
          '/api/uploads/bill-image',
          {
            method: 'POST',
            body: JSON.stringify({ imageDataUrl: compressedPhoto.dataUrl }),
          }
        );
        billImageUrl = uploaded.url;
        billImagePublicId = uploaded.publicId;
      }

      return apiFetch<InvoiceRecord>('/api/invoices/quick-purchase', {
        method: 'POST',
        body: JSON.stringify({
          invoiceDate: Number.isNaN(combined.getTime())
            ? new Date().toISOString()
            : combined.toISOString(),
          partyId: selectedVendor._id,
          vendorBillNo,
          totalAmountPaise,
          paidPaise: effectivePaidPaise,
          paymentMode,
          paymentRef,
          notes,
          billImageUrl,
          billImagePublicId,
        }),
      });
    },
    onSuccess: (created) => {
      setErrorMsg('');
      setSuccessMsg(
        `Saved ${created.invoiceNumber} (${created.customerSnapshot.name}) — Total ${formatINR(created.grandTotalPaise)}, Paid ${formatINR(created.paidPaise)}, Balance ${formatINR(created.balanceDuePaise)}`
      );
      resetForm();

      qc.invalidateQueries({ queryKey: ['invoices'] });
      qc.invalidateQueries({ queryKey: ['payments'] });
      qc.invalidateQueries({ queryKey: ['parties'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      qc.invalidateQueries({ queryKey: ['report-day-book'] });
      qc.invalidateQueries({ queryKey: ['report-gst'] });
      qc.invalidateQueries({ queryKey: ['report-party-stmt'] });

      setLastSavedInvoice(created);
      setPrintState({
        invoice: created,
        format: profile?.defaultPrintFormat ?? 'A4',
      });
    },
    onError: (err: Error) => {
      setSuccessMsg('');
      setErrorMsg(err.message);
    },
  });

  useGlobalShortcuts({
    onFocusSearch: () => totalInputRef.current?.focus(),
    onSaveAndQr: () => {
      if (
        selectedVendor &&
        totalAmountPaise > 0 &&
        !saveQuickPurchaseMutation.isPending &&
        !printState &&
        !showNewVendorModal
      ) {
        saveQuickPurchaseMutation.mutate();
      }
    },
    onPrintBill: () => {
      if (printState) window.print();
      else if (lastSavedInvoice && !showNewVendorModal) {
        setPrintState({
          invoice: lastSavedInvoice,
          format: profile?.defaultPrintFormat ?? 'A4',
        });
      }
    },
    onEscape: () => {
      if (showNewVendorModal) setShowNewVendorModal(false);
      else if (printState) setPrintState(null);
    },
  });

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left: Quick Purchase Entry Card */}
        <div className="space-y-4 rounded-xl border border-red-200 bg-white p-4 shadow-sm lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-red-100 pb-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-red-600 text-white shadow-sm">
                <Zap className="h-4 w-4" />
              </div>
              <div>
                <h2 className="text-sm font-extrabold text-neutral-900">
                  Quick Purchase Entry
                </h2>
                <p className="text-[11px] text-neutral-500">
                  Fast vendor bill entry (Vendor, Total, Paid &amp; Balance Due)
                </p>
              </div>
            </div>

            <div className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50/30 px-2 py-1 text-xs">
              <span className="text-[10px] font-bold uppercase text-red-700">Date</span>
              <input
                type="date"
                value={invoiceDate}
                onChange={(e) => setInvoiceDate(e.target.value)}
                aria-label="Purchase Date"
                className="bg-transparent font-semibold text-neutral-900 outline-none"
              />
              <span className="text-red-200">|</span>
              <input
                type="time"
                value={invoiceTime}
                onChange={(e) => setInvoiceTime(e.target.value)}
                aria-label="Purchase Time"
                className="bg-transparent font-semibold text-neutral-900 outline-none"
              />
              <button
                type="button"
                onClick={() => {
                  setInvoiceDate(getTodayLocalDate());
                  setInvoiceTime(getCurrentLocalTime());
                }}
                className="ml-1 rounded bg-red-100 px-1.5 py-0.5 text-[10px] font-bold text-red-700 hover:bg-red-600 hover:text-white"
              >
                Now
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {/* Vendor Name */}
            <div className="sm:col-span-1">
              <div className="mb-1 flex items-center justify-between">
                <label className="text-xs font-bold text-neutral-700">Vendor Name *</label>
                <button
                  type="button"
                  onClick={() => openNewVendorModal('')}
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-red-600 hover:underline"
                >
                  <UserPlus className="h-3 w-3" />
                  New Vendor
                </button>
              </div>
              <PartyAutocomplete
                parties={vendorList}
                selectedParty={selectedVendor}
                partyLabel="Vendor"
                onSelect={(p) => {
                  setSelectedVendor(p);
                  setErrorMsg('');
                }}
                onCreateNew={(typed) => openNewVendorModal(typed)}
              />
              {selectedVendor && (
                <div className="mt-1 flex items-center justify-between text-[11px] text-neutral-500">
                  <span>{selectedVendor.phone ? `Ph: ${selectedVendor.phone}` : 'Supplier'}</span>
                  <span
                    className={`font-semibold tabular-nums ${
                      selectedVendor.currentBalancePaise < 0
                        ? 'text-red-700'
                        : 'text-emerald-700'
                    }`}
                  >
                    Bal: {formatINR(selectedVendor.currentBalancePaise, true)}
                  </span>
                </div>
              )}
            </div>

            {/* Vendor Bill Ref No */}
            <div>
              <label
                htmlFor="quick-pur-bill-no"
                className="mb-1 block text-xs font-bold text-neutral-700"
              >
                Vendor Bill / Ref No. (Optional)
              </label>
              <input
                id="quick-pur-bill-no"
                type="text"
                value={vendorBillNo}
                onChange={(e) => setVendorBillNo(e.target.value)}
                placeholder="e.g. SUP-INV-402"
                className="w-full rounded-lg border border-red-200 px-3 py-1.5 text-xs font-medium outline-none focus:border-red-600 focus:ring-2 focus:ring-red-100"
              />
            </div>
          </div>

          {/* Total Amount -> Paid Amount -> Balance Amount */}
          <div className="space-y-3 rounded-xl border border-red-200 bg-red-50/35 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <label
                htmlFor="quick-pur-total"
                className="text-xs font-extrabold uppercase tracking-wider text-neutral-800"
              >
                Total Amount (₹) *
              </label>
              <div className="relative w-48">
                <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm font-bold text-red-600">
                  ₹
                </span>
                <input
                  id="quick-pur-total"
                  ref={totalInputRef}
                  type="number"
                  min={0}
                  step="0.01"
                  value={totalRupees}
                  onFocus={(e) => e.target.select()}
                  onChange={(e) => {
                    setTotalRupees(e.target.value);
                    setErrorMsg('');
                    setSuccessMsg('');
                  }}
                  placeholder="0.00"
                  className="w-full rounded-lg border border-red-200 bg-white py-2 pl-7 pr-3 text-right font-mono text-base font-extrabold text-neutral-900 outline-none focus:border-red-600 focus:ring-2 focus:ring-red-100"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-red-200 pt-2.5">
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-bold text-neutral-800">
                <input
                  type="checkbox"
                  checked={
                    fullPaidChecked ||
                    (totalAmountPaise > 0 && effectivePaidPaise === totalAmountPaise)
                  }
                  onChange={(e) => {
                    setErrorMsg('');
                    if (e.target.checked) {
                      setFullPaidChecked(true);
                      setPaidRupees('');
                    } else {
                      setFullPaidChecked(false);
                      setPaidRupees('0');
                    }
                  }}
                  className="h-3.5 w-3.5 accent-red-600"
                />
                <span>Paid Amount (₹)</span>
              </label>
              <div className="relative w-48">
                <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-neutral-500">
                  ₹
                </span>
                <input
                  id="quick-pur-paid"
                  type="number"
                  min={0}
                  step="0.01"
                  value={
                    fullPaidChecked
                      ? totalAmountPaise > 0
                        ? (totalAmountPaise / 100).toFixed(2)
                        : ''
                      : paidRupees
                  }
                  onFocus={(e) => e.target.select()}
                  onChange={(e) => {
                    setFullPaidChecked(false);
                    setPaidRupees(e.target.value);
                    setErrorMsg('');
                  }}
                  placeholder="0.00"
                  aria-label="Paid Amount"
                  className="w-full rounded-lg border border-red-200 bg-white py-2 pl-7 pr-3 text-right font-mono text-sm font-bold text-neutral-900 outline-none focus:border-red-600 focus:ring-2 focus:ring-red-100"
                />
              </div>
            </div>

            <div className="flex items-center justify-between rounded-lg border border-red-200 bg-white px-3 py-2.5">
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-neutral-800">Balance Amount</span>
                {totalAmountPaise > 0 && (
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                      paymentStatus === 'PAID'
                        ? 'bg-emerald-100 text-emerald-800'
                        : paymentStatus === 'PARTIAL'
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-red-100 text-red-700'
                    }`}
                  >
                    {paymentStatus}
                  </span>
                )}
              </div>
              <span
                className={`text-lg font-extrabold tabular-nums ${
                  balanceDuePaise > 0 ? 'text-red-700' : 'text-emerald-700'
                }`}
              >
                {formatINR(balanceDuePaise)}
              </span>
            </div>
          </div>

          {/* Payment Mode, Ref & Notes */}
          <div className="space-y-3">
            <div>
              <label className="mb-1.5 block text-xs font-bold text-neutral-700">
                Payment Mode
              </label>
              <div className="flex flex-wrap gap-1.5">
                {QUICK_PAY_MODES.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setPaymentMode(m.id)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                      paymentMode === m.id
                        ? 'bg-red-600 text-white shadow-sm'
                        : 'border border-red-200 bg-red-50/40 text-red-800 hover:bg-red-100'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-neutral-600">
                  Payment Ref / UTR (Optional)
                </label>
                <input
                  type="text"
                  value={paymentRef}
                  onChange={(e) => setPaymentRef(e.target.value)}
                  placeholder="UTR / Cheque / Ref No."
                  className="w-full rounded-lg border border-red-100 px-3 py-2 text-xs outline-none focus:border-red-600"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-neutral-600">
                  Purchase Note / Particulars
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="e.g. Wholesale lot / Carton stock"
                  className="w-full rounded-lg border border-red-100 px-3 py-2 text-xs outline-none focus:border-red-600"
                />
              </div>
            </div>
            {/* Optional Compressed Supplier Bill Photo (Cloudinary) */}
            <div className="rounded-xl border border-dashed border-red-200 bg-red-50/20 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="flex items-center gap-1.5 text-xs font-bold text-neutral-800">
                    <ImageIcon className="h-3.5 w-3.5 text-red-600" />
                    Supplier Bill Photo (Optional)
                  </div>
                  <p className="text-[11px] text-neutral-500">
                    Auto-compressed before uploading to Cloudinary
                  </p>
                </div>

                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-bold text-red-700 hover:bg-red-50">
                  <Camera className="h-3.5 w-3.5" />
                  {compressingPhoto
                    ? 'Compressing...'
                    : compressedPhoto
                      ? 'Replace Photo'
                      : 'Upload Photo'}
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleBillImageSelect}
                    disabled={compressingPhoto}
                    className="sr-only"
                  />
                </label>
              </div>

              {compressedPhoto && (
                <div className="mt-2.5 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-100 bg-white p-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <img
                      src={compressedPhoto.dataUrl}
                      alt="Compressed supplier bill preview"
                      className="h-12 w-12 rounded-md border border-neutral-200 object-cover"
                    />
                    <div className="min-w-0 text-[11px]">
                      <div className="truncate font-bold text-neutral-900">
                        {compressedPhoto.filename}
                      </div>
                      <div className="font-semibold text-emerald-700 tabular-nums">
                        Compressed: {formatFileSize(compressedPhoto.originalBytes)} →{' '}
                        {formatFileSize(compressedPhoto.compressedBytes)} ({compressedPhoto.width}×
                        {compressedPhoto.height})
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        setPreviewPhotoModal({
                          url: compressedPhoto.dataUrl,
                          title: `Compressed Bill Photo (${formatFileSize(compressedPhoto.compressedBytes)})`,
                        })
                      }
                      className="inline-flex items-center gap-1 rounded border border-red-200 px-2 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-50"
                    >
                      <Eye className="h-3 w-3" />
                      Preview
                    </button>
                    <button
                      type="button"
                      onClick={() => setCompressedPhoto(null)}
                      className="inline-flex items-center gap-1 rounded border border-red-200 px-2 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-50"
                      title="Remove attached photo"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              )}

              {compressedPhoto && cloudinaryStatus && !cloudinaryStatus.configured && (
                <p className="mt-2 text-[11px] font-semibold text-amber-700">
                  Cloudinary credentials are not set yet in <code>server/.env</code>{' '}
                  (<code>CLOUDINARY_CLOUD_NAME</code>, <code>CLOUDINARY_API_KEY</code>,{' '}
                  <code>CLOUDINARY_API_SECRET</code>).
                </p>
              )}
            </div>
          </div>

          {errorMsg && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
              {errorMsg}
            </div>
          )}
          {successMsg && (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800">
              {successMsg}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-red-100 pt-3">
            <button
              type="button"
              onClick={resetForm}
              className="inline-flex items-center gap-1.5 rounded-xl border border-neutral-300 px-3.5 py-2.5 text-xs font-bold text-neutral-700 hover:bg-neutral-50"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Clear
            </button>

            <button
              type="button"
              disabled={
                saveQuickPurchaseMutation.isPending ||
                !selectedVendor ||
                totalAmountPaise <= 0
              }
              onClick={() => saveQuickPurchaseMutation.mutate()}
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-red-600 px-5 py-2.5 text-sm font-extrabold text-white shadow-md shadow-red-600/20 transition hover:bg-red-700 disabled:opacity-50"
            >
              <CheckCircle2 className="h-4 w-4" />
              {saveQuickPurchaseMutation.isPending
                ? 'Saving Purchase...'
                : balanceDuePaise > 0
                  ? `Save Purchase (${formatINR(effectivePaidPaise)} Paid • ${formatINR(balanceDuePaise)} Bal)`
                  : `Save Quick Purchase (${formatINR(totalAmountPaise)})`}
              <kbd className="rounded bg-red-700 px-1.5 py-0.5 font-mono text-[10px]">
                Alt+S
              </kbd>
            </button>
          </div>
        </div>

        {/* Right: Summary & Recent Purchase Bills */}
        <div className="space-y-4 lg:col-span-5">
          <div className="rounded-xl border border-red-200 bg-white p-4 shadow-sm">
            <h3 className="border-b border-red-100 pb-2 text-xs font-extrabold uppercase tracking-wider text-neutral-800">
              Purchase Summary
            </h3>
            <div className="mt-3 space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-neutral-500">Vendor</span>
                <span className="font-bold text-neutral-900">
                  {selectedVendor?.name || 'Not selected'}
                </span>
              </div>
              {vendorBillNo && (
                <div className="flex justify-between">
                  <span className="text-neutral-500">Vendor Bill No.</span>
                  <span className="font-mono font-semibold text-neutral-800">
                    {vendorBillNo}
                  </span>
                </div>
              )}
              <div className="flex justify-between">
                <span className="text-neutral-500">Total Amount</span>
                <span className="font-extrabold text-neutral-900 tabular-nums">
                  {formatINR(totalAmountPaise)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-neutral-500">Paid Amount ({paymentMode})</span>
                <span className="font-bold text-emerald-700 tabular-nums">
                  {formatINR(effectivePaidPaise)}
                </span>
              </div>
              <div className="flex justify-between border-t border-red-100 pt-2">
                <span className="font-bold text-neutral-800">Balance Amount</span>
                <span
                  className={`text-base font-extrabold tabular-nums ${
                    balanceDuePaise > 0 ? 'text-red-700' : 'text-emerald-700'
                  }`}
                >
                  {formatINR(balanceDuePaise)}
                </span>
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-red-100 bg-white p-4 shadow-sm">
            <div className="mb-2 flex items-center justify-between border-b border-red-50 pb-2">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-neutral-800">
                Recent Purchases
              </h3>
              <span className="rounded bg-red-50 px-2 py-0.5 text-[10px] font-bold text-red-700">
                Latest {Math.min(6, recentPurchases.length)}
              </span>
            </div>

            {recentPurchases.length === 0 ? (
              <p className="py-6 text-center text-xs text-neutral-400">
                No purchase bills recorded yet.
              </p>
            ) : (
              <div className="divide-y divide-neutral-100 text-xs">
                {recentPurchases.slice(0, 6).map((inv) => (
                  <div
                    key={inv._id}
                    className="flex items-center justify-between gap-2 py-2"
                  >
                    <div className="min-w-0">
                      <div className="truncate font-bold text-neutral-900">
                        {inv.customerSnapshot.name}
                      </div>
                      <div className="font-mono text-[10px] text-neutral-500">
                        {inv.invoiceNumber} •{' '}
                        {new Date(inv.invoiceDate).toLocaleDateString('en-IN')}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <div className="text-right tabular-nums">
                        <div className="font-bold text-neutral-900">
                          {formatINR(inv.grandTotalPaise)}
                        </div>
                        <div
                          className={`text-[10px] font-semibold ${
                            inv.balanceDuePaise > 0 ? 'text-red-600' : 'text-emerald-700'
                          }`}
                        >
                          {inv.balanceDuePaise > 0
                            ? `Bal: ${formatINR(inv.balanceDuePaise)}`
                            : 'PAID'}
                        </div>
                      </div>
                      {inv.billImageUrl && (
                        <button
                          type="button"
                          onClick={() =>
                            setPreviewPhotoModal({
                              url: inv.billImageUrl!,
                              title: `${inv.invoiceNumber} — Supplier Bill Photo`,
                            })
                          }
                          title="View Uploaded Bill Photo"
                          className="rounded border border-red-200 p-1.5 text-red-700 hover:bg-red-600 hover:text-white"
                        >
                          <ImageIcon className="h-3.5 w-3.5" />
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
                        title="Print / Download Purchase Bill"
                        className="rounded border border-red-200 p-1.5 text-red-700 hover:bg-red-600 hover:text-white"
                      >
                        <Printer className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      <PrintInvoiceModal
        invoice={printState?.invoice ?? null}
        format={printState?.format ?? 'A4'}
        onChangeFormat={(format) =>
          setPrintState((prev) => (prev ? { ...prev, format } : null))
        }
        onClose={() => setPrintState(null)}
      />

      {/* Add New Vendor Modal */}
      <Modal
        open={showNewVendorModal}
        onClose={() => {
          setShowNewVendorModal(false);
          setNewVendorError('');
        }}
        title="Add New Vendor / Supplier"
        subtitle="Create supplier details and attach directly to this Quick Purchase"
        maxWidthClass="max-w-lg"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createVendorMutation.mutate();
          }}
          className="grid gap-3 text-xs sm:grid-cols-2"
        >
          {newVendorError && (
            <div className="sm:col-span-2 rounded-lg border border-red-200 bg-red-100 px-3 py-2 font-semibold text-red-800">
              {newVendorError}
            </div>
          )}

          <div>
            <label className="mb-1 block font-semibold">Vendor Name *</label>
            <input
              required
              autoFocus
              value={newVendorForm.name}
              onChange={(e) =>
                setNewVendorForm({ ...newVendorForm, name: e.target.value })
              }
              placeholder="e.g. Apex Wholesalers"
              className="w-full rounded-lg border border-red-200 px-3 py-2 outline-none focus:border-red-600"
            />
          </div>

          <div>
            <label className="mb-1 block font-semibold">Phone</label>
            <input
              value={newVendorForm.phone}
              onChange={(e) =>
                setNewVendorForm({ ...newVendorForm, phone: e.target.value })
              }
              placeholder="e.g. 9876543210"
              className="w-full rounded-lg border border-red-200 px-3 py-2 outline-none focus:border-red-600"
            />
          </div>

          <div>
            <label className="mb-1 block font-semibold">GSTIN (Optional)</label>
            <input
              value={newVendorForm.gstin}
              onChange={(e) =>
                setNewVendorForm({
                  ...newVendorForm,
                  gstin: e.target.value.toUpperCase(),
                })
              }
              maxLength={15}
              placeholder="15-char GSTIN"
              className="w-full rounded-lg border border-red-200 px-3 py-2 font-mono uppercase outline-none focus:border-red-600"
            />
          </div>

          <div>
            <label className="mb-1 block font-semibold">State</label>
            <select
              value={newVendorForm.stateCode}
              onChange={(e) =>
                setNewVendorForm({ ...newVendorForm, stateCode: e.target.value })
              }
              className="w-full rounded-lg border border-red-200 px-3 py-2 outline-none focus:border-red-600"
            >
              {INDIAN_STATES.map((s) => (
                <option key={s.code} value={s.code}>
                  {s.code} - {s.name}
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-2">
            <label className="mb-1 block font-semibold">Address (Optional)</label>
            <input
              value={newVendorForm.address}
              onChange={(e) =>
                setNewVendorForm({ ...newVendorForm, address: e.target.value })
              }
              placeholder="Street, City, Pin"
              className="w-full rounded-lg border border-red-200 px-3 py-2 outline-none focus:border-red-600"
            />
          </div>

          <div className="sm:col-span-2 flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => {
                setShowNewVendorModal(false);
                setNewVendorError('');
              }}
              className="rounded-lg border border-neutral-300 px-4 py-2 font-semibold text-neutral-700 hover:bg-neutral-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={createVendorMutation.isPending}
              className="rounded-lg bg-red-600 px-4 py-2 font-bold text-white hover:bg-red-700 disabled:opacity-50"
            >
              {createVendorMutation.isPending ? 'Saving...' : 'Save Vendor'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(previewPhotoModal)}
        onClose={() => setPreviewPhotoModal(null)}
        title={previewPhotoModal?.title ?? 'Supplier Bill Photo'}
        maxWidthClass="max-w-2xl"
      >
        {previewPhotoModal && (
          <div className="space-y-3 text-center">
            <img
              src={previewPhotoModal.url}
              alt={previewPhotoModal.title}
              className="mx-auto max-h-[70vh] rounded-lg border border-neutral-200 object-contain"
            />
            {/^https?:\/\//i.test(previewPhotoModal.url) && (
              <div className="text-right">
                <a
                  href={previewPhotoModal.url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-block rounded-lg border border-red-200 px-3 py-1.5 text-xs font-bold text-red-700 hover:bg-red-50"
                >
                  Open Original in New Tab
                </a>
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
