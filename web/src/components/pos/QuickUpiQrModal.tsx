import { useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { CheckCircle2, Copy, Smartphone } from 'lucide-react';
import { buildUpiUri, formatINR } from '@mybill/shared';
import { Modal } from '../common/Modal';

export interface QuickUpiQrModalProps {
  open: boolean;
  onClose: () => void;
  onConfirmAction?: () => void;
  confirmLabel?: string;
  confirmDisabled?: boolean;
  upiId?: string;
  payeeName?: string;
  tradeName?: string;
  amountPaise: number;
  referenceLabel: string;
  note?: string;
}

/**
 * Reusable pre-save "Scan & Pay via UPI" QR modal for receiving money via UPI
 * across Quick Sale, New Sale Bill, and Payment In.
 */
export function QuickUpiQrModal({
  open,
  onClose,
  onConfirmAction,
  confirmLabel = 'Payment Received • Done',
  confirmDisabled = false,
  upiId,
  payeeName,
  tradeName,
  amountPaise,
  referenceLabel,
  note,
}: QuickUpiQrModalProps) {
  const [copied, setCopied] = useState(false);

  const cleanUpiId = upiId?.trim() ?? '';
  const hasAmount = amountPaise > 0;
  const upiUri =
    cleanUpiId && hasAmount
      ? buildUpiUri({
          upiId: cleanUpiId,
          payeeName: payeeName?.trim() || tradeName?.trim() || 'MyBill',
          amountPaise,
          invoiceNumber: referenceLabel,
          note: note?.trim() || undefined,
        })
      : '';

  const copyUpiUri = async () => {
    if (!upiUri) return;
    await navigator.clipboard.writeText(upiUri);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Scan & Pay via UPI"
      subtitle={tradeName ? `${tradeName} • ${referenceLabel}` : referenceLabel}
      maxWidthClass="max-w-sm"
    >
      <div className="space-y-4 text-center">
        <div className="rounded-xl border border-red-100 bg-red-50/40 px-4 py-3">
          <div className="text-[11px] font-bold uppercase tracking-wider text-neutral-500">
            Amount to Collect
          </div>
          <div className="mt-0.5 text-2xl font-extrabold text-red-600 tabular-nums">
            {formatINR(Math.max(0, amountPaise))}
          </div>
        </div>

        {upiUri ? (
          <div className="flex flex-col items-center rounded-xl border border-red-200 bg-white p-4">
            <div className="rounded-lg border border-red-100 bg-white p-2 shadow-sm">
              <QRCodeSVG value={upiUri} size={200} level="M" />
            </div>
            <div className="mt-3 flex items-center gap-1.5 text-xs font-semibold text-neutral-700">
              <Smartphone className="h-3.5 w-3.5 text-red-600" />
              Scan with GPay / PhonePe / Paytm / BHIM
            </div>
            <div className="mt-1 font-mono text-[11px] font-semibold text-neutral-600">
              {cleanUpiId}
            </div>
            <button
              type="button"
              onClick={copyUpiUri}
              className="mt-2.5 inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50/50 px-3 py-1.5 text-[11px] font-semibold text-red-700 hover:bg-red-100"
            >
              <Copy className="h-3 w-3" />
              {copied ? 'Copied UPI Link' : 'Copy UPI Payment Link'}
            </button>
          </div>
        ) : !cleanUpiId ? (
          <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-xs text-red-700">
            UPI ID is not configured. Go to <strong>Settings → Business Profile</strong> and add
            your Merchant UPI ID (e.g. <span className="font-mono">store@okicici</span>) to display
            the Scan &amp; Pay QR.
          </div>
        ) : (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs font-medium text-amber-800">
            Add bill items or enter an amount greater than ₹0.00 to generate the exact UPI QR code.
          </div>
        )}

        <div className="flex flex-wrap justify-end gap-2 border-t border-red-100 pt-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-red-200 px-4 py-2 text-xs font-bold text-neutral-700 hover:bg-red-50"
          >
            Close
          </button>
          {onConfirmAction && (
            <button
              type="button"
              disabled={confirmDisabled}
              onClick={onConfirmAction}
              className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-4 py-2 text-xs font-extrabold text-white shadow-sm hover:bg-red-700 disabled:opacity-50"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              {confirmLabel}
            </button>
          )}
        </div>
      </div>
    </Modal>
  );
}
