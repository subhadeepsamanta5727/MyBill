import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Download, Printer, Share2 } from 'lucide-react';
import {
  buildUpiUri,
  formatINR,
  type BusinessProfileDto,
} from '@mybill/shared';
import { apiFetch } from '../../api/client';
import { captureSvgQrAsPng, downloadInvoicePdf } from '../../utils/invoicePdf';
import { Modal } from '../common/Modal';
import { InvoicePrintDocument } from './InvoicePrintDocument';
import type { InvoiceRecord } from './UpiQrModal';

interface PrintInvoiceModalProps {
  invoice: InvoiceRecord | null;
  format: 'A4' | 'THERMAL';
  onChangeFormat: (fmt: 'A4' | 'THERMAL') => void;
  onClose: () => void;
}

export function PrintInvoiceModal({
  invoice,
  format,
  onChangeFormat,
  onClose,
}: PrintInvoiceModalProps) {
  const { data: profile } = useQuery({
    queryKey: ['business-profile'],
    queryFn: () => apiFetch<BusinessProfileDto>('/api/business-profile'),
  });
  const [downloadingPdf, setDownloadingPdf] = useState(false);

  useEffect(() => {
    if (!invoice) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'F2') {
        e.preventDefault();
        e.stopImmediatePropagation();
        window.print();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [invoice]);

  if (!invoice) return null;

  const mergedInvoice: InvoiceRecord = {
    ...invoice,
    sellerSnapshot: {
      ...invoice.sellerSnapshot,
      logoDataUrl: invoice.sellerSnapshot.logoDataUrl || profile?.logoDataUrl || '',
      signatureDataUrl:
        invoice.sellerSnapshot.signatureDataUrl || profile?.signatureDataUrl || '',
    },
  };

  const showLineGst = profile?.showLineGst ?? true;
  const showQrOnPrint =
    (profile?.showQrOnPrint ?? true) &&
    invoice.invoiceType !== 'ESTIMATE' &&
    invoice.invoiceType !== 'PURCHASE';
  const showTermsOnPrint = profile?.showTermsOnPrint ?? true;
  const invoiceFooterNote =
    profile?.invoiceFooterNote ??
    'Thank you for your business! Goods once sold are subject to store terms.';
  const invoiceColor = profile?.invoiceColor ?? '#dc2626';

  const handleDownloadPdf = async () => {
    setDownloadingPdf(true);
    try {
      const qrPngDataUrl = showQrOnPrint ? await captureSvgQrAsPng('print-section') : undefined;
      await downloadInvoicePdf(mergedInvoice, {
        showLineGst,
        showQrOnPrint,
        showTermsOnPrint,
        invoiceFooterNote,
        invoiceColor,
        qrPngDataUrl,
      });
    } finally {
      setDownloadingPdf(false);
    }
  };

  const qrAmountPaise =
    invoice.balanceDuePaise > 0 ? invoice.balanceDuePaise : invoice.grandTotalPaise;
  const upiUri =
    qrAmountPaise > 0 &&
    invoice.sellerSnapshot.upiId &&
    invoice.invoiceType !== 'ESTIMATE' &&
    invoice.invoiceType !== 'PURCHASE'
      ? buildUpiUri({
          upiId: invoice.sellerSnapshot.upiId,
          payeeName: invoice.sellerSnapshot.upiPayeeName || invoice.sellerSnapshot.tradeName,
          amountPaise: qrAmountPaise,
          invoiceNumber: invoice.invoiceNumber,
        })
      : '';

  const whatsappItemsText = invoice.isQuickSale
    ? invoice.lines
        .map(
          (l) =>
            `${l.itemName} (${l.enteredQty} x ${formatINR(l.unitPricePaise)} = ${formatINR(l.lineTotalPaise)})`
        )
        .join(', ')
    : invoice.lines.map((l) => `${l.itemName} x${l.enteredQty} ${l.unitLabel}`).join(', ');

  const whatsappText = encodeURIComponent(
    `*${invoice.sellerSnapshot.tradeName}* (${invoice.invoiceNumber})\n` +
      `Date: ${new Date(invoice.invoiceDate).toLocaleDateString('en-IN')}\n` +
      `Customer: ${invoice.customerSnapshot.name}\n` +
      `Items: ${whatsappItemsText}\n` +
      `Total: *${formatINR(invoice.grandTotalPaise)}*\n` +
      (upiUri ? `Pay via UPI: ${upiUri}` : '')
  );

  return (
    <Modal
      open={Boolean(invoice)}
      onClose={onClose}
      title={`Print Preview — ${invoice.invoiceNumber}`}
      subtitle="Switch between Normal Printer (A4) and Thermal Printer (80mm / 58mm)"
      maxWidthClass="max-w-4xl"
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-100 bg-red-50/50 p-2.5 no-print">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onChangeFormat('A4')}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                format === 'A4'
                  ? 'bg-red-600 text-white shadow-sm'
                  : 'bg-white text-neutral-700 hover:bg-red-100'
              }`}
            >
              Normal Printer (A4)
            </button>
            <button
              type="button"
              onClick={() => onChangeFormat('THERMAL')}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                format === 'THERMAL'
                  ? 'bg-red-600 text-white shadow-sm'
                  : 'bg-white text-neutral-700 hover:bg-red-100'
              }`}
            >
              Thermal Printer ({profile?.thermalTheme === 'THERMAL_58MM_MINI' ? '58mm' : '80mm'})
            </button>
          </div>
          <div className="text-xs font-semibold text-neutral-600">
            Status:{' '}
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                mergedInvoice.paymentStatus === 'PAID'
                  ? 'bg-emerald-100 text-emerald-800'
                  : mergedInvoice.paymentStatus === 'PARTIAL'
                    ? 'bg-amber-100 text-amber-800'
                    : 'bg-red-100 text-red-700'
              }`}
            >
              {mergedInvoice.paymentStatus}
            </span>
          </div>
        </div>

        <div className="flex justify-center overflow-x-auto rounded-lg border border-neutral-200 bg-neutral-100 p-4">
          <InvoicePrintDocument
            invoice={mergedInvoice}
            config={{
              format,
              normalTheme: profile?.normalTheme ?? 'CRIMSON_CLASSIC',
              thermalTheme: profile?.thermalTheme ?? 'THERMAL_80MM_STD',
              invoiceColor,
              showLineGst,
              showQrOnPrint,
              showTermsOnPrint,
              invoiceFooterNote,
            }}
          />
        </div>

        {/* Action Buttons Directly Under Invoice */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-red-100 pt-3 no-print">
          <div className="flex flex-wrap items-center gap-2">
            <a
              href={`https://wa.me/?text=${whatsappText}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3.5 py-2 text-xs font-bold text-emerald-800 transition hover:bg-emerald-100"
            >
              <Share2 className="h-3.5 w-3.5" />
              Share in WhatsApp
            </a>
            <button
              type="button"
              disabled={downloadingPdf}
              onClick={handleDownloadPdf}
              className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3.5 py-2 text-xs font-bold text-red-700 transition hover:bg-red-50 disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5" />
              {downloadingPdf ? 'Generating PDF...' : 'Download PDF'}
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-red-700"
            >
              <Printer className="h-3.5 w-3.5" />
              Print Bill
              <kbd className="rounded bg-red-700 px-1.5 py-0.5 font-mono text-[10px]">F2</kbd>
            </button>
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
