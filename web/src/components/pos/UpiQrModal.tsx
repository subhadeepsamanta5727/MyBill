import { useEffect, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { CheckCircle2, Copy, Printer, Share2, Smartphone } from 'lucide-react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  buildUpiUri,
  formatINR,
  paiseToRupeesInput,
  rupeesToPaise,
} from '@mybill/shared';
import { apiFetch } from '../../api/client';
import { Modal } from '../common/Modal';
import {
  ProofImageField,
  needsPaymentProof,
  uploadProofImageIfPresent,
} from '../common/ProofImageField';
import type { CompressedBillImage } from '../../utils/imageCompress';

type SettlementMode = 'UPI' | 'CASH' | 'BANK_TRANSFER' | 'CHEQUE';

const SETTLEMENT_MODES: SettlementMode[] = ['UPI', 'CASH', 'BANK_TRANSFER', 'CHEQUE'];

export interface InvoiceRecord {
  _id: string;
  invoiceType: 'SALE' | 'PURCHASE' | 'ESTIMATE' | 'CREDIT_NOTE';
  invoiceNumber: string;
  invoiceDate: string;
  partyId: string;
  placeOfSupplyStateCode: string;
  isIntraState: boolean;
  sellerSnapshot: {
    legalName: string;
    tradeName: string;
    gstin: string;
    stateCode: string;
    address: string;
    phone: string;
    upiId: string;
    upiPayeeName: string;
    logoDataUrl?: string;
    signatureDataUrl?: string;
  };
  customerSnapshot: {
    name: string;
    type: string;
    phone: string;
    address: string;
    gstin: string;
    stateCode: string;
  };
  lines: Array<{
    itemId?: string;
    itemName: string;
    sku: string;
    hsnCode: string;
    serialNumber?: string;
    unitUsed: 'BASE' | 'SECONDARY';
    unitLabel: string;
    enteredQty: number;
    conversionFactor: number;
    baseQty: number;
    unitPricePaise: number;
    baseUnitPricePaise: number;
    discountAppliedPaise: number;
    taxInclusive: boolean;
    gstRate: number;
    taxableValuePaise: number;
    cgstRate: number;
    sgstRate: number;
    igstRate: number;
    cgstPaise: number;
    sgstPaise: number;
    igstPaise: number;
    totalTaxPaise: number;
    lineTotalPaise: number;
  }>;
  subTotalTaxablePaise: number;
  totalDiscountPaise: number;
  totalCgstPaise: number;
  totalSgstPaise: number;
  totalIgstPaise: number;
  totalTaxPaise: number;
  billDiscountPaise?: number;
  shippingLabel?: string;
  shippingPaise?: number;
  otherChargesPaise?: number;
  extraCharges?: Array<{ label: string; amountPaise: number }>;
  beforeRoundOffPaise: number;
  roundOffPaise: number;
  grandTotalPaise: number;
  paidPaise: number;
  balanceDuePaise: number;
  paymentStatus: 'UNPAID' | 'PARTIAL' | 'PAID' | 'CONVERTED';
  paymentMode: string;
  isQuickSale?: boolean;
  gstEnabled?: boolean;
  challanNumber?: string;
  billImageUrl?: string;
  billImagePublicId?: string;
  notes: string;
  customerSignatureDataUrl?: string;
}

interface UpiQrModalProps {
  invoice: InvoiceRecord | null;
  onClose: () => void;
  onOpenPrint: (invoice: InvoiceRecord, format: 'A4' | 'THERMAL') => void;
  onInvoiceUpdated?: (invoice: InvoiceRecord) => void;
}

export function UpiQrModal({
  invoice,
  onClose,
  onOpenPrint,
  onInvoiceUpdated,
}: UpiQrModalProps) {
  const qc = useQueryClient();
  const [payMode, setPayMode] = useState<SettlementMode>('UPI');
  const [payAmountRupees, setPayAmountRupees] = useState('');
  const [discountRupees, setDiscountRupees] = useState('');
  const [autoSyncPaid, setAutoSyncPaid] = useState(true);
  const [utrRef, setUtrRef] = useState('');
  const [copied, setCopied] = useState(false);
  const [proofPhoto, setProofPhoto] = useState<CompressedBillImage | null>(null);
  const [proofErr, setProofErr] = useState('');

  useEffect(() => {
    if (invoice) {
      setPayAmountRupees(
        invoice.balanceDuePaise > 0 ? paiseToRupeesInput(invoice.balanceDuePaise) : ''
      );
      setDiscountRupees('');
      setAutoSyncPaid(true);
      setUtrRef('');
      setProofPhoto(null);
      setProofErr('');
      setPayMode('UPI');
    }
  }, [invoice?._id, invoice?.balanceDuePaise]);

  const enteredPaidPaise = Math.max(0, rupeesToPaise(payAmountRupees));
  const enteredDiscountPaise = Math.max(0, rupeesToPaise(discountRupees));
  const totalSettledPaise = enteredPaidPaise + enteredDiscountPaise;
  const exceedsBalance = Boolean(invoice && totalSettledPaise > invoice.balanceDuePaise);
  const remainingAfterPayPaise = invoice
    ? Math.max(0, invoice.balanceDuePaise - totalSettledPaise)
    : 0;

  const verifyPaymentMutation = useMutation({
    mutationFn: async () => {
      if (!invoice) throw new Error('No invoice selected');
      if (totalSettledPaise <= 0) {
        throw new Error('Enter a paid amount or discount greater than 0');
      }
      if (totalSettledPaise > invoice.balanceDuePaise) {
        throw new Error('Paid amount + Discount cannot exceed Balance Due');
      }
      const proof = needsPaymentProof(payMode)
        ? await uploadProofImageIfPresent(proofPhoto)
        : { url: '', publicId: '' };
      await apiFetch('/api/payments', {
        method: 'POST',
        body: JSON.stringify({
          direction: invoice.invoiceType === 'PURCHASE' ? 'OUT' : 'IN',
          partyId: invoice.partyId,
          amountPaise: enteredPaidPaise,
          discountPaise: enteredDiscountPaise,
          mode: payMode,
          referenceNo: utrRef.trim() || `${payMode}-${invoice.invoiceNumber}`,
          proofImageUrl: proof.url,
          proofImagePublicId: proof.publicId,
          notes: `Payment recorded for ${invoice.invoiceNumber}`,
          allocations: [
            {
              invoiceId: invoice._id,
              allocatedPaise: totalSettledPaise,
            },
          ],
        }),
      });
      return apiFetch<InvoiceRecord>(`/api/invoices/${invoice._id}`);
    },
    onSuccess: (updated) => {
      qc.invalidateQueries({ queryKey: ['invoices'] });
      qc.invalidateQueries({ queryKey: ['parties'] });
      qc.invalidateQueries({ queryKey: ['payments'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      qc.invalidateQueries({ queryKey: ['report-day-book'] });
      qc.invalidateQueries({ queryKey: ['report-party-stmt'] });
      setProofPhoto(null);
      onInvoiceUpdated?.(updated);
    },
  });

  if (!invoice) return null;

  const qrAmountPaise =
    invoice.balanceDuePaise > 0
      ? enteredPaidPaise > 0
        ? Math.min(invoice.balanceDuePaise, enteredPaidPaise)
        : 0
      : invoice.grandTotalPaise;
  const showUpiQr =
    qrAmountPaise > 0 &&
    invoice.invoiceType !== 'ESTIMATE' &&
    invoice.invoiceType !== 'PURCHASE';
  const upiUri =
    showUpiQr
      ? buildUpiUri({
          upiId: invoice.sellerSnapshot.upiId,
          payeeName: invoice.sellerSnapshot.upiPayeeName || invoice.sellerSnapshot.tradeName,
          amountPaise: qrAmountPaise,
          invoiceNumber: invoice.invoiceNumber,
          note: `Bill ${invoice.invoiceNumber}`,
        })
      : '';

  const copyUpiLink = async () => {
    if (!upiUri) return;
    await navigator.clipboard.writeText(upiUri);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const whatsappText = encodeURIComponent(
    `*${invoice.sellerSnapshot.tradeName}*\n` +
      `Invoice: *${invoice.invoiceNumber}*\n` +
      `Party: ${invoice.customerSnapshot.name}\n` +
      `Total: *${formatINR(invoice.grandTotalPaise)}*\n` +
      (invoice.balanceDuePaise > 0
        ? `Balance Due: *${formatINR(invoice.balanceDuePaise)}*\nPay via UPI ID: ${invoice.sellerSnapshot.upiId}\nUPI Link: ${upiUri}`
        : `Status: PAID ✅`)
  );

  return (
    <Modal
      open={Boolean(invoice)}
      onClose={onClose}
      title={
        invoice.invoiceType === 'PURCHASE'
          ? `${invoice.invoiceNumber} — Record Vendor Payment`
          : `${invoice.invoiceNumber} — Payment & Dynamic UPI QR`
      }
      subtitle={`${invoice.customerSnapshot.name} • ${invoice.invoiceType}`}
      maxWidthClass="max-w-xl"
    >
      <div className="space-y-5">
        <div className="grid grid-cols-3 gap-3 rounded-xl border border-red-100 bg-red-50/50 p-3.5 text-center">
          <div>
            <div className="text-[11px] font-medium text-neutral-500">Grand Total</div>
            <div className="text-base font-bold text-neutral-900 tabular-nums">
              {formatINR(invoice.grandTotalPaise)}
            </div>
          </div>
          <div>
            <div className="text-[11px] font-medium text-neutral-500">Paid</div>
            <div className="text-base font-bold text-emerald-700 tabular-nums">
              {formatINR(invoice.paidPaise)}
            </div>
          </div>
          <div>
            <div className="text-[11px] font-medium text-neutral-500">Balance Due</div>
            <div className="text-base font-extrabold text-red-600 tabular-nums">
              {formatINR(invoice.balanceDuePaise)}
            </div>
          </div>
        </div>

        {showUpiQr && (
          <div className="flex flex-col items-center rounded-xl border-2 border-red-200 bg-white p-5">
            <div className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-red-700">
              <Smartphone className="h-4 w-4" />
              Scan &amp; Pay via Any UPI App (Zero Fee)
            </div>

            <div className="rounded-xl border border-red-100 bg-white p-3 shadow-sm">
              <QRCodeSVG value={upiUri} size={184} level="M" fgColor="#111827" bgColor="#ffffff" />
            </div>

            <div className="mt-3 text-center">
              <div className="text-lg font-extrabold text-red-600 tabular-nums">
                {formatINR(qrAmountPaise)}
              </div>
              <div className="text-xs font-medium text-neutral-700">
                Payee: <span className="font-semibold">{invoice.sellerSnapshot.upiPayeeName || invoice.sellerSnapshot.tradeName}</span>
              </div>
              <div className="font-mono text-xs text-neutral-500">{invoice.sellerSnapshot.upiId}</div>
            </div>

            <button
              type="button"
              onClick={copyUpiLink}
              className="mt-2.5 inline-flex items-center gap-1.5 rounded-md border border-red-200 bg-red-50 px-2.5 py-1 text-xs font-semibold text-red-700 transition hover:bg-red-100"
            >
              <Copy className="h-3.5 w-3.5" />
              {copied ? 'UPI Link Copied!' : 'Copy upi://pay URI'}
            </button>
          </div>
        )}

        {invoice.balanceDuePaise > 0 && invoice.invoiceType !== 'ESTIMATE' && (
          <div className="rounded-xl border border-red-200 bg-red-50/40 p-4 space-y-3">
            <div>
              <div className="text-xs font-bold text-red-800">
                Record Payment — {invoice.invoiceNumber}
              </div>
              <p className="mt-0.5 text-xs text-neutral-600">
                Select payment mode and enter amount (full or partial) to settle against{' '}
                <span className="font-semibold">{invoice.invoiceNumber}</span>.
              </p>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-neutral-600">
                  Mode
                </label>
                <select
                  value={payMode}
                  onChange={(e) => setPayMode(e.target.value as SettlementMode)}
                  className="w-full rounded-lg border border-red-200 bg-white px-2.5 py-2 text-xs font-semibold outline-none focus:border-red-600"
                >
                  {SETTLEMENT_MODES.map((m) => (
                    <option key={m} value={m}>
                      {m.replace('_', ' ')}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-neutral-600">
                  Paid Amount (₹)
                </label>
                <input
                  type="number"
                  min={0}
                  max={invoice.balanceDuePaise / 100}
                  step="0.01"
                  value={payAmountRupees}
                  onChange={(e) => {
                    setAutoSyncPaid(false);
                    setPayAmountRupees(e.target.value);
                  }}
                  className="w-full rounded-lg border border-red-200 bg-white px-2.5 py-2 text-xs font-bold tabular-nums outline-none focus:border-red-600"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-neutral-600">
                  Discount (₹)
                </label>
                <input
                  type="number"
                  min={0}
                  max={invoice.balanceDuePaise / 100}
                  step="0.01"
                  placeholder="0.00"
                  value={discountRupees}
                  onChange={(e) => {
                    const nextVal = e.target.value;
                    setDiscountRupees(nextVal);
                    if (autoSyncPaid) {
                      const nextDiscPaise = Math.max(0, rupeesToPaise(nextVal));
                      setPayAmountRupees(
                        paiseToRupeesInput(Math.max(0, invoice.balanceDuePaise - nextDiscPaise))
                      );
                    }
                  }}
                  className="w-full rounded-lg border border-red-200 bg-white px-2.5 py-2 text-xs font-semibold tabular-nums outline-none focus:border-red-600"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold text-neutral-600">
                  Ref / UTR (Optional)
                </label>
                <input
                  type="text"
                  value={utrRef}
                  onChange={(e) => setUtrRef(e.target.value)}
                  placeholder="UTR / Cash / Ref #"
                  className="w-full rounded-lg border border-red-200 bg-white px-2.5 py-2 text-xs outline-none focus:border-red-600"
                />
              </div>
            </div>
            {needsPaymentProof(payMode) && (
              <div className="space-y-1">
                <ProofImageField
                  value={proofPhoto}
                  onChange={setProofPhoto}
                  label={
                    payMode === 'CHEQUE'
                      ? 'Cheque Photo (Optional)'
                      : 'Bank Transfer Proof (Optional)'
                  }
                  onError={setProofErr}
                />
                {proofErr && (
                  <p className="text-[11px] font-semibold text-red-700">{proofErr}</p>
                )}
              </div>
            )}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-100 bg-white px-3 py-2 text-[11px]">
              <span className="text-neutral-600 tabular-nums">
                Settled: <strong className="text-neutral-900">{formatINR(totalSettledPaise)}</strong>
                {enteredDiscountPaise > 0 && (
                  <span className="text-emerald-700">
                    {' '}
                    (Pay {formatINR(enteredPaidPaise)} + Disc {formatINR(enteredDiscountPaise)})
                  </span>
                )}
              </span>
              <span className="font-bold text-red-700 tabular-nums">
                Remaining Due: {formatINR(remainingAfterPayPaise)}
              </span>
            </div>
            {exceedsBalance && (
              <p className="text-xs font-semibold text-red-700">
                Paid amount + Discount ({formatINR(totalSettledPaise)}) exceeds Balance Due (
                {formatINR(invoice.balanceDuePaise)}).
              </p>
            )}
            <div className="flex justify-end">
              <button
                type="button"
                disabled={verifyPaymentMutation.isPending || totalSettledPaise <= 0 || exceedsBalance}
                onClick={() => verifyPaymentMutation.mutate()}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-red-600 px-4 py-2 text-sm font-bold text-white transition hover:bg-red-700 disabled:opacity-50"
              >
                <CheckCircle2 className="h-4 w-4" />
                {verifyPaymentMutation.isPending
                  ? 'Processing...'
                  : `Pay Now (${formatINR(enteredPaidPaise)})`}
              </button>
            </div>
            {verifyPaymentMutation.isError && (
              <p className="text-xs text-red-700">
                {(verifyPaymentMutation.error as Error).message}
              </p>
            )}
          </div>
        )}

        {invoice.paymentStatus === 'PAID' && (
          <div className="flex items-center justify-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm font-semibold text-emerald-800">
            <CheckCircle2 className="h-4 w-4" />
            Invoice Fully Paid &amp; Settled
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-red-100 pt-3">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => onOpenPrint(invoice, 'A4')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-red-300 bg-white px-3 py-2 text-xs font-semibold text-red-700 transition hover:bg-red-50"
            >
              <Printer className="h-3.5 w-3.5" />
              A4 GST Invoice
            </button>
            <button
              type="button"
              onClick={() => onOpenPrint(invoice, 'THERMAL')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-red-300 bg-white px-3 py-2 text-xs font-semibold text-red-700 transition hover:bg-red-50"
            >
              <Printer className="h-3.5 w-3.5" />
              80mm Thermal
            </button>
            <a
              href={`https://wa.me/?text=${whatsappText}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-300 bg-white px-3 py-2 text-xs font-semibold text-neutral-700 transition hover:bg-neutral-50"
            >
              <Share2 className="h-3.5 w-3.5" />
              WhatsApp Share
            </a>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-neutral-900 px-4 py-2 text-xs font-semibold text-white hover:bg-neutral-800"
          >
            Done (Esc)
          </button>
        </div>
      </div>
    </Modal>
  );
}
