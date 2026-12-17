import { QRCodeSVG } from 'qrcode.react';
import {
  amountInWordsINR,
  buildUpiUri,
  formatINR,
  getStateName,
  type NormalPrinterTheme,
  type PrintFormat,
  type ThermalPrinterTheme,
} from '@mybill/shared';
import type { InvoiceRecord } from './UpiQrModal';

export interface InvoicePrintThemeConfig {
  format: PrintFormat;
  normalTheme: NormalPrinterTheme;
  thermalTheme: ThermalPrinterTheme;
  invoiceColor?: string;
  showLineGst: boolean;
  showQrOnPrint: boolean;
  showTermsOnPrint: boolean;
  invoiceFooterNote: string;
}

function normalizeHexColor(raw?: string): string {
  return raw && /^#[0-9a-fA-F]{6}$/.test(raw.trim()) ? raw.trim() : '#dc2626';
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = normalizeHexColor(hex).slice(1);
  const r = Number.parseInt(clean.slice(0, 2), 16);
  const g = Number.parseInt(clean.slice(2, 4), 16);
  const b = Number.parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

interface InvoicePrintDocumentProps {
  invoice: InvoiceRecord;
  config: InvoicePrintThemeConfig;
  id?: string;
}

export function InvoicePrintDocument({
  invoice,
  config,
  id = 'print-section',
}: InvoicePrintDocumentProps) {
  const {
    format,
    normalTheme,
    thermalTheme,
    invoiceColor,
    showLineGst,
    showQrOnPrint,
    showTermsOnPrint,
    invoiceFooterNote,
  } = config;
  const accentColor = normalizeHexColor(invoiceColor);
  const isNonGstBill = invoice.gstEnabled === false;
  const showTaxBreakdown = !invoice.isQuickSale && !isNonGstBill;
  const effectiveShowLineGst = showTaxBreakdown && showLineGst;

  const qrAmountPaise =
    invoice.balanceDuePaise > 0 ? invoice.balanceDuePaise : invoice.grandTotalPaise;
  const upiUri =
    qrAmountPaise > 0 && invoice.sellerSnapshot.upiId
      ? buildUpiUri({
          upiId: invoice.sellerSnapshot.upiId,
          payeeName: invoice.sellerSnapshot.upiPayeeName || invoice.sellerSnapshot.tradeName,
          amountPaise: qrAmountPaise,
          invoiceNumber: invoice.invoiceNumber,
        })
      : '';

  const showQr =
    showQrOnPrint &&
    Boolean(upiUri) &&
    qrAmountPaise > 0 &&
    invoice.invoiceType !== 'ESTIMATE' &&
    invoice.invoiceType !== 'PURCHASE';

  const docTitle =
    invoice.invoiceType === 'SALE'
      ? 'TAX INVOICE'
      : invoice.invoiceType === 'PURCHASE'
        ? 'PURCHASE BILL'
        : invoice.invoiceType === 'ESTIMATE'
          ? 'ESTIMATE / QUOTATION'
          : 'CREDIT NOTE';

  const formattedDate = `${new Date(invoice.invoiceDate).toLocaleDateString('en-IN')} ${new Date(
    invoice.invoiceDate
  ).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}`;

  if (format === 'A4') {
    const isCrimson = normalTheme === 'CRIMSON_CLASSIC';
    const isGrid = normalTheme === 'GST_GRID_PRO';

    return (
      <div
        id={id}
        style={
          isCrimson ? { borderColor: hexToRgba(accentColor, 0.3) } : undefined
        }
        className={`w-full max-w-[780px] bg-white p-6 text-neutral-900 shadow-sm ${
          isGrid
            ? 'border-2 border-neutral-800'
            : isCrimson
              ? 'border'
              : 'border border-neutral-200'
        }`}
      >
        {/* Header */}
        <div
          style={isCrimson ? { borderBottomColor: accentColor } : undefined}
          className={`flex items-start justify-between pb-4 ${
            isGrid
              ? 'border-b-2 border-neutral-800'
              : isCrimson
                ? 'border-b-2'
                : 'border-b border-neutral-300'
          }`}
        >
          <div className="flex items-start gap-3">
            {invoice.sellerSnapshot.logoDataUrl && (
              <img
                src={invoice.sellerSnapshot.logoDataUrl}
                alt={`${invoice.sellerSnapshot.tradeName} logo`}
                className="h-14 w-14 shrink-0 rounded-lg border border-neutral-200 object-contain p-1"
              />
            )}
            <div>
              <h1
                style={isCrimson ? { color: accentColor } : undefined}
                className="text-xl font-extrabold text-neutral-900"
              >
                {invoice.sellerSnapshot.tradeName}
              </h1>
              <p className="text-xs font-medium text-neutral-600">
                {invoice.sellerSnapshot.legalName}
              </p>
              <p className="mt-1 max-w-sm text-xs text-neutral-600">
                {invoice.sellerSnapshot.address}
              </p>
              <p className="mt-1 text-xs text-neutral-700">
                <span className="font-semibold">GSTIN:</span>{' '}
                <span className="font-mono">
                  {invoice.sellerSnapshot.gstin || 'UNREGISTERED'}
                </span>
                {' • '}
                <span className="font-semibold">State:</span> {invoice.sellerSnapshot.stateCode} (
                {getStateName(invoice.sellerSnapshot.stateCode)})
              </p>
              {invoice.sellerSnapshot.phone && (
                <p className="text-xs text-neutral-600">Ph: {invoice.sellerSnapshot.phone}</p>
              )}
            </div>
          </div>

          <div className="text-right">
            <div
              style={!isGrid ? { backgroundColor: accentColor } : undefined}
              className={`inline-block rounded px-3 py-1 text-xs font-extrabold tracking-wider text-white ${
                isGrid ? 'border border-neutral-900 bg-neutral-900' : ''
              }`}
            >
              {docTitle}
            </div>
            <div className="mt-2 font-mono text-base font-bold text-neutral-900">
              {invoice.invoiceNumber}
            </div>
            <div className="text-xs text-neutral-600">Date: {formattedDate}</div>
            {invoice.challanNumber && (
              <div className="text-xs text-neutral-700">
                Challan No: <span className="font-mono font-semibold">{invoice.challanNumber}</span>
              </div>
            )}
            {!isNonGstBill && (
              <div
                style={isCrimson ? { color: accentColor } : undefined}
                className="mt-1 text-xs font-semibold text-neutral-700"
              >
                {invoice.isIntraState ? 'Intra-State (CGST + SGST)' : 'Inter-State (IGST)'}
              </div>
            )}
          </div>
        </div>

        {/* Bill To & Place of Supply */}
        <div
          style={
            isCrimson
              ? {
                  borderColor: hexToRgba(accentColor, 0.2),
                  backgroundColor: hexToRgba(accentColor, 0.05),
                }
              : undefined
          }
          className={`mt-4 grid grid-cols-2 gap-4 p-3 text-xs ${
            isGrid
              ? 'border border-neutral-800 bg-neutral-50'
              : isCrimson
                ? 'rounded-lg border'
                : 'rounded-lg border border-neutral-200 bg-neutral-50/60'
          }`}
        >
          <div>
            <div
              style={isCrimson ? { color: accentColor } : undefined}
              className="text-[10px] font-bold uppercase tracking-wider text-neutral-500"
            >
              Bill To
            </div>
            <div className="mt-0.5 text-sm font-bold text-neutral-900">
              {invoice.customerSnapshot.name}
            </div>
            {invoice.customerSnapshot.address && (
              <div className="text-neutral-600">{invoice.customerSnapshot.address}</div>
            )}
            <div className="mt-0.5 text-neutral-700">
              {invoice.customerSnapshot.phone && `Ph: ${invoice.customerSnapshot.phone}`}
              {invoice.customerSnapshot.gstin && (
                <span className="ml-2 font-mono">
                  GSTIN: {invoice.customerSnapshot.gstin}
                </span>
              )}
            </div>
          </div>
          <div className="text-right">
            <div
              style={isCrimson ? { color: accentColor } : undefined}
              className="text-[10px] font-bold uppercase tracking-wider text-neutral-500"
            >
              Place of Supply
            </div>
            <div className="mt-0.5 font-semibold text-neutral-900">
              {invoice.placeOfSupplyStateCode} — {getStateName(invoice.placeOfSupplyStateCode)}
            </div>
            <div className="mt-1 text-neutral-600">
              Payment Status:{' '}
              <span className="font-bold text-neutral-900">{invoice.paymentStatus}</span>
            </div>
          </div>
        </div>

        {/* Line Items Table */}
        <table className="mt-4 w-full border-collapse text-xs">
          <thead>
            <tr
              style={isCrimson ? { backgroundColor: accentColor, color: '#ffffff' } : undefined}
              className={
                isCrimson
                  ? 'text-white'
                  : isGrid
                    ? 'bg-neutral-900 text-white'
                    : 'border-y border-neutral-300 bg-neutral-100 text-neutral-900'
              }
            >
              <th
                style={isCrimson ? { borderColor: accentColor } : undefined}
                className={`px-2 py-1.5 text-left ${
                  isGrid
                    ? 'border border-neutral-800'
                    : isCrimson
                      ? 'border'
                      : ''
                }`}
              >
                #
              </th>
              <th
                style={isCrimson ? { borderColor: accentColor } : undefined}
                className={`px-2 py-1.5 text-left ${
                  isGrid
                    ? 'border border-neutral-800'
                    : isCrimson
                      ? 'border'
                      : ''
                }`}
              >
                {invoice.isQuickSale ? 'Item' : 'Item & HSN'}
              </th>
              <th
                style={isCrimson ? { borderColor: accentColor } : undefined}
                className={`px-2 py-1.5 text-right ${
                  isGrid
                    ? 'border border-neutral-800'
                    : isCrimson
                      ? 'border'
                      : ''
                }`}
              >
                Qty
              </th>
              <th
                style={isCrimson ? { borderColor: accentColor } : undefined}
                className={`px-2 py-1.5 text-right ${
                  isGrid
                    ? 'border border-neutral-800'
                    : isCrimson
                      ? 'border'
                      : ''
                }`}
              >
                Rate
              </th>
              {showTaxBreakdown && (
                <>
                  <th
                    style={isCrimson ? { borderColor: accentColor } : undefined}
                    className={`px-2 py-1.5 text-right ${
                      isGrid
                        ? 'border border-neutral-800'
                        : isCrimson
                          ? 'border'
                          : ''
                    }`}
                  >
                    Taxable
                  </th>
                  {effectiveShowLineGst && (
                    <th
                      style={isCrimson ? { borderColor: accentColor } : undefined}
                      className={`px-2 py-1.5 text-right ${
                        isGrid
                          ? 'border border-neutral-800'
                          : isCrimson
                            ? 'border'
                            : ''
                      }`}
                    >
                      GST
                    </th>
                  )}
                </>
              )}
              <th
                style={isCrimson ? { borderColor: accentColor } : undefined}
                className={`px-2 py-1.5 text-right ${
                  isGrid
                    ? 'border border-neutral-800'
                    : isCrimson
                      ? 'border'
                      : ''
                }`}
              >
                {invoice.isQuickSale ? 'Amount' : 'Total'}
              </th>
            </tr>
          </thead>
          <tbody>
            {invoice.lines.map((l, idx) => {
              const cellBorder = isGrid
                ? 'border border-neutral-800'
                : isCrimson
                  ? 'border border-neutral-200'
                  : 'border-b border-neutral-200';
              return (
                <tr key={`${l.itemId ?? 'quick'}-${idx}`}>
                  <td className={`${cellBorder} px-2 py-1.5 tabular-nums`}>{idx + 1}</td>
                  <td className={`${cellBorder} px-2 py-1.5`}>
                    <div className="font-semibold text-neutral-900">{l.itemName}</div>
                    {!invoice.isQuickSale && l.serialNumber && (
                      <div className="mt-0.5 text-[11px] font-extrabold text-neutral-900">
                        S/N: {l.serialNumber}
                      </div>
                    )}
                    {!invoice.isQuickSale && (
                      <div className="text-[10px] text-neutral-500">
                        HSN: {l.hsnCode || '-'}
                        {effectiveShowLineGst
                          ? ` • ${l.gstRate}% ${l.taxInclusive ? '(Incl.)' : '(Excl.)'}`
                          : ''}
                      </div>
                    )}
                  </td>
                  <td className={`${cellBorder} px-2 py-1.5 text-right tabular-nums`}>
                    {invoice.isQuickSale ? l.enteredQty : `${l.enteredQty} ${l.unitLabel}`}
                  </td>
                  <td className={`${cellBorder} px-2 py-1.5 text-right tabular-nums`}>
                    {formatINR(l.unitPricePaise)}
                  </td>
                  {showTaxBreakdown && (
                    <>
                      <td className={`${cellBorder} px-2 py-1.5 text-right tabular-nums`}>
                        {formatINR(l.taxableValuePaise)}
                      </td>
                      {effectiveShowLineGst && (
                        <td className={`${cellBorder} px-2 py-1.5 text-right tabular-nums`}>
                          {formatINR(l.totalTaxPaise)}
                          <div className="text-[10px] text-neutral-500">
                            {invoice.isIntraState
                              ? `C:${formatINR(l.cgstPaise)} S:${formatINR(l.sgstPaise)}`
                              : `I:${formatINR(l.igstPaise)}`}
                          </div>
                        </td>
                      )}
                    </>
                  )}
                  <td
                    className={`${cellBorder} px-2 py-1.5 text-right font-semibold tabular-nums`}
                  >
                    {formatINR(l.lineTotalPaise)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>

        {/* Footer: UPI QR + Totals */}
        <div className="mt-5 grid grid-cols-12 gap-4">
          <div
            style={
              isCrimson
                ? { borderColor: hexToRgba(accentColor, 0.2) }
                : undefined
            }
            className={`col-span-7 flex flex-col justify-between p-3 ${
              isGrid
                ? 'border border-neutral-800'
                : isCrimson
                  ? 'rounded-lg border'
                  : 'rounded-lg border border-neutral-200'
            }`}
          >
            <div>
              <div
                style={isCrimson ? { color: accentColor } : undefined}
                className="text-[10px] font-bold uppercase text-neutral-500"
              >
                Amount in Words
              </div>
              <div className="mt-0.5 text-xs font-semibold text-neutral-900">
                {amountInWordsINR(invoice.grandTotalPaise)}
              </div>
            </div>
            {showQr && (
              <div
                style={
                  !isGrid ? { borderTopColor: hexToRgba(accentColor, 0.2) } : undefined
                }
                className={`mt-3 flex items-center gap-3 pt-3 ${
                  isGrid ? 'border-t border-neutral-400' : 'border-t'
                }`}
              >
                <QRCodeSVG value={upiUri} size={84} level="M" />
                <div className="text-[11px] text-neutral-700">
                  <div
                    style={isCrimson ? { color: accentColor } : undefined}
                    className="font-bold text-neutral-900"
                  >
                    Scan to Pay via UPI
                  </div>
                  <div>UPI ID: {invoice.sellerSnapshot.upiId}</div>
                  <div>Amount: {formatINR(qrAmountPaise)}</div>
                </div>
              </div>
            )}
          </div>

          <div
            style={
              isCrimson
                ? {
                    borderColor: hexToRgba(accentColor, 0.3),
                    backgroundColor: hexToRgba(accentColor, 0.05),
                  }
                : undefined
            }
            className={`col-span-5 space-y-1.5 p-3 text-xs ${
              isGrid
                ? 'border-2 border-neutral-800 bg-neutral-50'
                : isCrimson
                  ? 'rounded-lg border'
                  : 'rounded-lg border border-neutral-200 bg-neutral-50/60'
            }`}
          >
            {invoice.isQuickSale || isNonGstBill ? (
              <>
                <div className="flex justify-between">
                  <span className="text-neutral-600">Total Items</span>
                  <span className="font-semibold tabular-nums">{invoice.lines.length}</span>
                </div>
                {(invoice.billDiscountPaise ?? 0) > 0 && (
                  <div className="flex justify-between">
                    <span className="text-neutral-600">Total Amount</span>
                    <span className="font-semibold tabular-nums">
                      {formatINR(invoice.subTotalTaxablePaise)}
                    </span>
                  </div>
                )}
              </>
            ) : (
              <>
                <div className="flex justify-between">
                  <span className="text-neutral-600">Taxable Value</span>
                  <span className="font-semibold tabular-nums">
                    {formatINR(invoice.subTotalTaxablePaise)}
                  </span>
                </div>
                {invoice.isIntraState ? (
                  <>
                    <div className="flex justify-between">
                      <span className="text-neutral-600">CGST</span>
                      <span className="tabular-nums">{formatINR(invoice.totalCgstPaise)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-neutral-600">SGST</span>
                      <span className="tabular-nums">{formatINR(invoice.totalSgstPaise)}</span>
                    </div>
                  </>
                ) : (
                  <div className="flex justify-between">
                    <span className="text-neutral-600">IGST</span>
                    <span className="tabular-nums">{formatINR(invoice.totalIgstPaise)}</span>
                  </div>
                )}
              </>
            )}
            {(invoice.billDiscountPaise ?? 0) > 0 && (
              <div className="flex justify-between text-emerald-700">
                <span>Bill Discount</span>
                <span className="tabular-nums">
                  -{formatINR(invoice.billDiscountPaise ?? 0)}
                </span>
              </div>
            )}
            {(invoice.shippingPaise ?? 0) > 0 && (
              <div className="flex justify-between">
                <span className="text-neutral-600">{invoice.shippingLabel || 'Shipping Charges'}</span>
                <span className="tabular-nums">+{formatINR(invoice.shippingPaise ?? 0)}</span>
              </div>
            )}
            {(invoice.extraCharges ?? []).length > 0
              ? (invoice.extraCharges ?? []).map((c, idx) => (
                  <div key={`${c.label}-${idx}`} className="flex justify-between">
                    <span className="text-neutral-600">{c.label}</span>
                    <span className="tabular-nums">+{formatINR(c.amountPaise)}</span>
                  </div>
                ))
              : (invoice.otherChargesPaise ?? 0) > 0 && (
                  <div className="flex justify-between">
                    <span className="text-neutral-600">Other Charges</span>
                    <span className="tabular-nums">+{formatINR(invoice.otherChargesPaise ?? 0)}</span>
                  </div>
                )}
            <div className="flex justify-between">
              <span className="text-neutral-600">Round Off</span>
              <span className="tabular-nums">{formatINR(invoice.roundOffPaise, true)}</span>
            </div>
            <div
              style={
                !isGrid
                  ? {
                      borderTopColor: hexToRgba(accentColor, 0.35),
                      color: accentColor,
                    }
                  : undefined
              }
              className={`flex justify-between border-t pt-1.5 text-sm font-extrabold ${
                isGrid ? 'border-neutral-800 text-neutral-900' : ''
              }`}
            >
              <span>Grand Total</span>
              <span className="tabular-nums">{formatINR(invoice.grandTotalPaise)}</span>
            </div>
            <div className="flex justify-between pt-1 text-[11px]">
              <span className="text-neutral-600">Paid / Balance</span>
              <span className="tabular-nums font-semibold">
                {formatINR(invoice.paidPaise)} / {formatINR(invoice.balanceDuePaise)}
              </span>
            </div>
          </div>
        </div>

        {showTermsOnPrint && (
          <div className="mt-6 border-t border-neutral-200 pt-3 text-[11px] text-neutral-500">
            <div className="mb-4 whitespace-pre-line text-neutral-600">
              <span className="font-semibold text-neutral-800">Notes / Terms: </span>
              {invoice.notes || invoiceFooterNote || 'Thank you for your business!'}
            </div>
            <div className="grid grid-cols-2 items-end gap-6 pt-1">
              <div className="text-left">
                <div className="flex h-12 items-end justify-start">
                  {invoice.customerSignatureDataUrl && (
                    <img
                      src={invoice.customerSignatureDataUrl}
                      alt="Customer Signature"
                      className="max-h-12 max-w-[160px] object-contain"
                    />
                  )}
                </div>
                <div className="mt-1 w-44 border-t border-neutral-400 pt-1 text-[10px] font-semibold text-neutral-700">
                  Customer Signature
                </div>
              </div>

              <div className="text-right">
                <div className="flex h-12 items-end justify-end">
                  {invoice.sellerSnapshot.signatureDataUrl && (
                    <img
                      src={invoice.sellerSnapshot.signatureDataUrl}
                      alt="Authorised Signatory"
                      className="max-h-12 max-w-[160px] object-contain"
                    />
                  )}
                </div>
                <div className="ml-auto mt-1 w-48 border-t border-neutral-400 pt-1">
                  <div className="font-semibold text-neutral-800">
                    For {invoice.sellerSnapshot.tradeName}
                  </div>
                  <div className="text-[10px]">Authorised Signatory</div>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // THERMAL PRINTER LAYOUTS (80mm Standard, 80mm Compact, 58mm Mini)
  const is58mm = thermalTheme === 'THERMAL_58MM_MINI';
  const isCompact = thermalTheme === 'THERMAL_80MM_COMPACT';

  return (
    <div
      id={id}
      className={`${
        is58mm ? 'thermal-58mm w-[220px] p-2 text-[9.5px]' : 'thermal-80mm w-[302px] p-3 text-[11px]'
      } border border-neutral-300 bg-white font-mono text-black shadow-sm`}
    >
      <div className="border-b border-dashed border-black pb-2 text-center">
        {invoice.sellerSnapshot.logoDataUrl && !isCompact && (
          <img
            src={invoice.sellerSnapshot.logoDataUrl}
            alt="Logo"
            className="mx-auto mb-1 max-h-10 max-w-[120px] object-contain"
          />
        )}
        <div className={`${is58mm ? 'text-xs' : 'text-sm'} font-bold`}>
          {invoice.sellerSnapshot.tradeName}
        </div>
        {!isCompact && (
          <div className="text-[10px]">{invoice.sellerSnapshot.address}</div>
        )}
        {invoice.sellerSnapshot.gstin && (
          <div className="text-[10px]">GSTIN: {invoice.sellerSnapshot.gstin}</div>
        )}
        <div className="mt-1 font-bold">{docTitle}</div>
      </div>

      <div className="border-b border-dashed border-black py-1.5 text-[10px]">
        <div className="flex justify-between gap-1">
          <span className="font-semibold">{invoice.invoiceNumber}</span>
          <span>{formattedDate}</span>
        </div>
        {invoice.challanNumber && (
          <div>Challan No: {invoice.challanNumber}</div>
        )}
        <div className="truncate">Party: {invoice.customerSnapshot.name}</div>
      </div>

      <div className="border-b border-dashed border-black py-1.5">
        <div className="flex justify-between font-bold">
          <span>Item</span>
          <span>Amt</span>
        </div>
        {invoice.lines.map((l, idx) =>
          isCompact || is58mm ? (
            <div key={`${l.itemId ?? 'quick'}-${idx}`} className="mt-1 text-[10px]">
              <div className="flex justify-between gap-1">
                <span className="truncate">
                  {invoice.isQuickSale
                    ? `${l.itemName} (${l.enteredQty}×${formatINR(l.unitPricePaise)})`
                    : `${l.itemName} (${l.enteredQty}${l.unitLabel})`}
                </span>
                <span className="shrink-0 tabular-nums font-semibold">
                  {formatINR(l.lineTotalPaise)}
                </span>
              </div>
              {l.serialNumber && (
                <div className="font-extrabold">S/N: {l.serialNumber}</div>
              )}
            </div>
          ) : invoice.isQuickSale ? (
            <div key={`${l.itemId ?? 'quick'}-${idx}`} className="mt-1">
              <div className="font-semibold">{l.itemName}</div>
              <div className="flex justify-between text-[10px]">
                <span>
                  {l.enteredQty} × {formatINR(l.unitPricePaise)}
                </span>
                <span className="tabular-nums font-semibold">{formatINR(l.lineTotalPaise)}</span>
              </div>
            </div>
          ) : (
            <div key={`${l.itemId ?? 'quick'}-${idx}`} className="mt-1">
              <div className="truncate font-semibold">{l.itemName}</div>
              {l.serialNumber && (
                <div className="text-[10px] font-extrabold">S/N: {l.serialNumber}</div>
              )}
              <div className="flex justify-between text-[10px]">
                <span>
                  {l.enteredQty} {l.unitLabel} x {formatINR(l.unitPricePaise)}
                  {isNonGstBill ? '' : ` (${l.gstRate}%)`}
                </span>
                <span className="tabular-nums">{formatINR(l.lineTotalPaise)}</span>
              </div>
            </div>
          )
        )}
      </div>

      <div className="space-y-0.5 border-b border-dashed border-black py-1.5 text-[10px]">
        {invoice.isQuickSale || isNonGstBill ? (
          <>
            <div className="flex justify-between">
              <span>Total Items:</span>
              <span>{invoice.lines.length}</span>
            </div>
            {(invoice.billDiscountPaise ?? 0) > 0 && (
              <div className="flex justify-between">
                <span>Total Amt:</span>
                <span>{formatINR(invoice.subTotalTaxablePaise)}</span>
              </div>
            )}
          </>
        ) : (
          <>
            <div className="flex justify-between">
              <span>Taxable:</span>
              <span>{formatINR(invoice.subTotalTaxablePaise)}</span>
            </div>
            {invoice.isIntraState ? (
              <>
                <div className="flex justify-between">
                  <span>CGST:</span>
                  <span>{formatINR(invoice.totalCgstPaise)}</span>
                </div>
                <div className="flex justify-between">
                  <span>SGST:</span>
                  <span>{formatINR(invoice.totalSgstPaise)}</span>
                </div>
              </>
            ) : (
              <div className="flex justify-between">
                <span>IGST:</span>
                <span>{formatINR(invoice.totalIgstPaise)}</span>
              </div>
            )}
          </>
        )}
        {(invoice.billDiscountPaise ?? 0) > 0 && (
          <div className="flex justify-between">
            <span>Bill Disc:</span>
            <span>-{formatINR(invoice.billDiscountPaise ?? 0)}</span>
          </div>
        )}
        {(invoice.shippingPaise ?? 0) > 0 && (
          <div className="flex justify-between">
            <span>{invoice.shippingLabel || 'Shipping'}:</span>
            <span>+{formatINR(invoice.shippingPaise ?? 0)}</span>
          </div>
        )}
        {(invoice.extraCharges ?? []).length > 0
          ? (invoice.extraCharges ?? []).map((c, idx) => (
              <div key={`${c.label}-${idx}`} className="flex justify-between">
                <span>{c.label}:</span>
                <span>+{formatINR(c.amountPaise)}</span>
              </div>
            ))
          : (invoice.otherChargesPaise ?? 0) > 0 && (
              <div className="flex justify-between">
                <span>Other Chg:</span>
                <span>+{formatINR(invoice.otherChargesPaise ?? 0)}</span>
              </div>
            )}
        <div className="flex justify-between">
          <span>Round Off:</span>
          <span>{formatINR(invoice.roundOffPaise, true)}</span>
        </div>
        <div className="flex justify-between pt-1 text-xs font-bold">
          <span>TOTAL:</span>
          <span>{formatINR(invoice.grandTotalPaise)}</span>
        </div>
        <div className="flex justify-between">
          <span>Paid / Due:</span>
          <span>
            {formatINR(invoice.paidPaise)} / {formatINR(invoice.balanceDuePaise)}
          </span>
        </div>
      </div>

      {showQr && (
        <div className="flex flex-col items-center py-2 text-center">
          <div className="mb-1 text-[10px] font-bold">SCAN TO PAY VIA UPI</div>
          <QRCodeSVG value={upiUri} size={is58mm ? 84 : isCompact ? 92 : 108} level="M" />
          <div className="mt-1 text-[9.5px]">{invoice.sellerSnapshot.upiId}</div>
        </div>
      )}

      {showTermsOnPrint && (
        <div className="border-t border-dashed border-black pt-1.5 text-center text-[9.5px]">
          {invoiceFooterNote || 'Thank you! Visit Again.'}
        </div>
      )}
    </div>
  );
}
