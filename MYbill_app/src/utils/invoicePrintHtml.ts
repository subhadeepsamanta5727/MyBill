import {
  amountInWordsINR,
  buildUpiUri,
  formatINR,
  getStateName,
  type PrintFormat,
} from '../shared';
import type { BusinessProfileDto, InvoiceRecord } from '../types/api';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const genMatrix = require('react-native-qrcode-svg/src/genMatrix').default as (
  value: string,
  errorCorrectionLevel: string
) => number[][];

export interface InvoicePrintPayload {
  html: string;
  width: number;
  height: number;
}

function escapeHtml(text: string): string {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function normalizeHexColor(raw?: string): string {
  return raw && /^#[0-9a-fA-F]{6}$/.test(raw.trim()) ? raw.trim() : '#dc2626';
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = normalizeHexColor(hex).slice(1);
  return [
    Number.parseInt(clean.slice(0, 2), 16),
    Number.parseInt(clean.slice(2, 4), 16),
    Number.parseInt(clean.slice(4, 6), 16),
  ];
}

function mixWithWhite(rgb: [number, number, number], whiteWeight: number): string {
  const r = Math.round(rgb[0] * (1 - whiteWeight) + 255 * whiteWeight);
  const g = Math.round(rgb[1] * (1 - whiteWeight) + 255 * whiteWeight);
  const b = Math.round(rgb[2] * (1 - whiteWeight) + 255 * whiteWeight);
  return `rgb(${r}, ${g}, ${b})`;
}

function formatDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${d.toLocaleDateString('en-IN')} ${d.toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
  })}`;
}

function buildQrSvgHtml(value: string, sizePx: number): string {
  if (!value) return '';
  try {
    const matrix = genMatrix(value, 'M');
    const count = matrix.length;
    const quiet = 2;
    const total = count + quiet * 2;
    let rects = '';
    for (let r = 0; r < count; r += 1) {
      for (let c = 0; c < count; c += 1) {
        if (matrix[r][c]) {
          rects += `<rect x="${c + quiet}" y="${r + quiet}" width="1" height="1" fill="#000"/>`;
        }
      }
    }
    return `<svg width="${sizePx}" height="${sizePx}" viewBox="0 0 ${total} ${total}" xmlns="http://www.w3.org/2000/svg" shape-rendering="crispEdges">
      <rect width="${total}" height="${total}" fill="#fff"/>
      ${rects}
    </svg>`;
  } catch {
    return '';
  }
}

export function buildInvoicePrintDocument(
  invoice: InvoiceRecord,
  profile?: BusinessProfileDto,
  formatOverride?: PrintFormat
): InvoicePrintPayload {
  const format: PrintFormat = formatOverride ?? profile?.defaultPrintFormat ?? 'A4';
  const thermalTheme = profile?.thermalTheme ?? 'THERMAL_80MM_STD';
  const accent = normalizeHexColor(profile?.invoiceColor);
  const accentRgb = hexToRgb(accent);
  const tintFill = mixWithWhite(accentRgb, 0.93);
  const altRowFill = mixWithWhite(accentRgb, 0.96);
  const tintBorder = mixWithWhite(accentRgb, 0.72);
  const tintLine = mixWithWhite(accentRgb, 0.84);

  const showLineGst = profile?.showLineGst ?? true;
  const showQrOnPrint = profile?.showQrOnPrint ?? true;
  const showTermsOnPrint = profile?.showTermsOnPrint ?? true;
  const footerNote =
    profile?.invoiceFooterNote ??
    'Thank you for your business! Goods once sold are subject to store terms.';

  const isNonGstBill = invoice.gstEnabled === false;
  const effectiveShowLineGst = !isNonGstBill && !invoice.isQuickSale && showLineGst;

  const seller = {
    tradeName: invoice.sellerSnapshot?.tradeName || profile?.tradeName || 'MyBill',
    legalName: invoice.sellerSnapshot?.legalName || profile?.legalName || '',
    gstin: invoice.sellerSnapshot?.gstin ?? profile?.gstin ?? '',
    stateCode: invoice.sellerSnapshot?.stateCode || profile?.stateCode || '27',
    address: invoice.sellerSnapshot?.address ?? profile?.address ?? '',
    phone: invoice.sellerSnapshot?.phone ?? profile?.phone ?? '',
    upiId: invoice.sellerSnapshot?.upiId ?? profile?.upiId ?? '',
    upiPayeeName: invoice.sellerSnapshot?.upiPayeeName ?? profile?.upiPayeeName ?? '',
    logoDataUrl: invoice.sellerSnapshot?.logoDataUrl || profile?.logoDataUrl || '',
    signatureDataUrl: invoice.sellerSnapshot?.signatureDataUrl || profile?.signatureDataUrl || '',
  };

  const qrAmountPaise =
    invoice.balanceDuePaise > 0 ? invoice.balanceDuePaise : invoice.grandTotalPaise;
  const upiUri =
    qrAmountPaise > 0 && seller.upiId
      ? buildUpiUri({
          upiId: seller.upiId,
          payeeName: seller.upiPayeeName || seller.tradeName,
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
      ? isNonGstBill
        ? 'BILL OF SUPPLY'
        : 'TAX INVOICE'
      : invoice.invoiceType === 'PURCHASE'
        ? 'PURCHASE BILL'
        : invoice.invoiceType === 'ESTIMATE'
          ? 'ESTIMATE / QUOTATION'
          : 'CREDIT NOTE';

  const formattedDate = formatDateTime(invoice.invoiceDate);

  if (format === 'THERMAL') {
    const is58mm = thermalTheme === 'THERMAL_58MM_MINI';
    const isCompact = thermalTheme === 'THERMAL_80MM_COMPACT';
    const pageWidthPt = is58mm ? 164 : 227;
    const qrSize = is58mm ? 78 : isCompact ? 86 : 102;
    const qrSvg = showQr ? buildQrSvgHtml(upiUri, qrSize) : '';

    const itemsHtml = invoice.lines
      .map((l) => {
        const lineDisc = l.discountAppliedPaise ?? l.discountPaise ?? 0;
        if (isCompact || is58mm) {
          return `
            <div class="item">
              <div class="row">
                <span class="item-title">${
                  invoice.isQuickSale
                    ? `${escapeHtml(l.itemName)} (${l.enteredQty}×${escapeHtml(formatINR(l.unitPricePaise))})`
                    : `${escapeHtml(l.itemName)} (${l.enteredQty} ${escapeHtml(l.unitLabel)})`
                }</span>
                <span class="num bold">${escapeHtml(formatINR(l.lineTotalPaise))}</span>
              </div>
              ${l.serialNumber ? `<div class="sn">S/N: ${escapeHtml(l.serialNumber)}</div>` : ''}
              ${lineDisc > 0 ? `<div class="meta-line">Disc: -${escapeHtml(formatINR(lineDisc))}</div>` : ''}
            </div>`;
        }
        if (invoice.isQuickSale) {
          return `
            <div class="item">
              <div class="bold">${escapeHtml(l.itemName)}</div>
              <div class="row meta-line">
                <span>${l.enteredQty} × ${escapeHtml(formatINR(l.unitPricePaise))}</span>
                <span class="num bold">${escapeHtml(formatINR(l.lineTotalPaise))}</span>
              </div>
            </div>`;
        }
        return `
          <div class="item">
            <div class="bold">${escapeHtml(l.itemName)}</div>
            ${l.serialNumber ? `<div class="sn">S/N: ${escapeHtml(l.serialNumber)}</div>` : ''}
            <div class="row meta-line">
              <span>${l.enteredQty} ${escapeHtml(l.unitLabel)} × ${escapeHtml(formatINR(l.unitPricePaise))}${isNonGstBill ? '' : ` (${l.gstRate}%)`}</span>
              <span class="num bold">${escapeHtml(formatINR(l.lineTotalPaise))}</span>
            </div>
            ${lineDisc > 0 ? `<div class="meta-line">Disc: -${escapeHtml(formatINR(lineDisc))}</div>` : ''}
          </div>`;
      })
      .join('');

    const thermalTotalsLeftHtml =
      invoice.isQuickSale || isNonGstBill
        ? `
          <div class="row"><span>Total Items:</span><span class="num">${invoice.lines.length}</span></div>
          ${(invoice.billDiscountPaise ?? 0) > 0 ? `<div class="row"><span>Total Amt:</span><span class="num">${escapeHtml(formatINR(invoice.subTotalTaxablePaise))}</span></div>` : ''}
        `
        : `
          <div class="row"><span>Taxable:</span><span class="num">${escapeHtml(formatINR(invoice.subTotalTaxablePaise))}</span></div>
          ${
            invoice.isIntraState
              ? `<div class="row"><span>CGST:</span><span class="num">${escapeHtml(formatINR(invoice.totalCgstPaise))}</span></div>
                 <div class="row"><span>SGST:</span><span class="num">${escapeHtml(formatINR(invoice.totalSgstPaise))}</span></div>`
              : `<div class="row"><span>IGST:</span><span class="num">${escapeHtml(formatINR(invoice.totalIgstPaise))}</span></div>`
          }
        `;

    const extraChargesThermal =
      (invoice.extraCharges ?? []).length > 0
        ? (invoice.extraCharges ?? [])
            .map(
              (c) =>
                `<div class="row"><span>${escapeHtml(c.label)}:</span><span class="num">+${escapeHtml(formatINR(c.amountPaise))}</span></div>`
            )
            .join('')
        : (invoice.otherChargesPaise ?? 0) > 0
          ? `<div class="row"><span>Other Chg:</span><span class="num">+${escapeHtml(formatINR(invoice.otherChargesPaise ?? 0))}</span></div>`
          : '';

    const estimatedHeight = Math.max(
      380,
      260 +
        invoice.lines.length * (is58mm ? 28 : 36) +
        (showQr ? qrSize + 52 : 0) +
        (showTermsOnPrint ? 36 : 0)
    );

    const html = `<!DOCTYPE html>
<html>
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <style>
      @page { size: ${pageWidthPt}pt ${estimatedHeight}pt; margin: 0; }
      * { box-sizing: border-box; }
      body {
        margin: 0;
        padding: ${is58mm ? '7px' : '10px'};
        font-family: 'Courier New', Courier, monospace;
        font-size: ${is58mm ? '9px' : isCompact ? '9.5px' : '10.5px'};
        color: #000;
        background: #fff;
        width: 100%;
      }
      .center { text-align: center; }
      .bold { font-weight: 700; }
      .num { font-variant-numeric: tabular-nums; white-space: nowrap; }
      .row { display: flex; justify-content: space-between; gap: 6px; align-items: baseline; }
      .sec { border-bottom: 1px dashed #000; padding: 6px 0; }
      .logo { max-height: 36px; max-width: 110px; object-fit: contain; margin: 0 auto 4px; display: block; }
      .brand { font-size: ${is58mm ? '11px' : '13px'}; font-weight: 700; }
      .meta-line { font-size: ${is58mm ? '8.5px' : '9.5px'}; }
      .item { margin-top: 4px; }
      .item-title { flex: 1; word-break: break-word; }
      .sn { font-size: ${is58mm ? '8px' : '9px'}; font-weight: 700; }
      .grand { font-size: ${is58mm ? '11px' : '12.5px'}; font-weight: 700; padding-top: 4px; border-top: 1px dashed #000; margin-top: 4px; }
      .qr-box { text-align: center; padding: 8px 0; }
      .footer { padding-top: 6px; text-align: center; font-size: ${is58mm ? '8.5px' : '9.5px'}; }
    </style>
  </head>
  <body>
    <div class="sec center">
      ${seller.logoDataUrl && !isCompact ? `<img src="${seller.logoDataUrl}" class="logo" />` : ''}
      <div class="brand">${escapeHtml(seller.tradeName)}</div>
      ${!isCompact && seller.address ? `<div class="meta-line">${escapeHtml(seller.address)}</div>` : ''}
      ${!isCompact && seller.phone ? `<div class="meta-line">Ph: ${escapeHtml(seller.phone)}</div>` : ''}
      ${seller.gstin ? `<div class="meta-line">GSTIN: ${escapeHtml(seller.gstin)}</div>` : ''}
      <div class="bold" style="margin-top:4px">${escapeHtml(docTitle)}</div>
    </div>

    <div class="sec meta-line">
      <div class="row"><span class="bold">${escapeHtml(invoice.invoiceNumber)}</span><span>${escapeHtml(formattedDate)}</span></div>
      ${invoice.challanNumber ? `<div>Challan: ${escapeHtml(invoice.challanNumber)}</div>` : ''}
      <div>Party: ${escapeHtml(invoice.customerSnapshot.name)}</div>
      ${!isCompact && invoice.customerSnapshot.phone ? `<div>Ph: ${escapeHtml(invoice.customerSnapshot.phone)}</div>` : ''}
      ${!isCompact && invoice.customerSnapshot.gstin ? `<div>Party GSTIN: ${escapeHtml(invoice.customerSnapshot.gstin)}</div>` : ''}
      <div class="row"><span>Mode: ${escapeHtml(invoice.paymentMode)}</span><span>${escapeHtml(invoice.paymentStatus)}</span></div>
    </div>

    <div class="sec">
      <div class="row bold"><span>Item</span><span>Amt</span></div>
      ${itemsHtml}
    </div>

    <div class="sec meta-line">
      ${thermalTotalsLeftHtml}
      ${(invoice.billDiscountPaise ?? 0) > 0 ? `<div class="row"><span>Bill Disc:</span><span class="num">-${escapeHtml(formatINR(invoice.billDiscountPaise ?? 0))}</span></div>` : ''}
      ${(invoice.shippingPaise ?? 0) > 0 ? `<div class="row"><span>${escapeHtml(invoice.shippingLabel || 'Shipping')}:</span><span class="num">+${escapeHtml(formatINR(invoice.shippingPaise ?? 0))}</span></div>` : ''}
      ${extraChargesThermal}
      <div class="row"><span>Round Off:</span><span class="num">${escapeHtml(formatINR(invoice.roundOffPaise ?? 0, true))}</span></div>
      <div class="row grand"><span>TOTAL:</span><span class="num">${escapeHtml(formatINR(invoice.grandTotalPaise))}</span></div>
      ${
        invoice.invoiceType !== 'ESTIMATE'
          ? `<div class="row" style="margin-top:3px"><span>Paid / Due:</span><span class="num">${escapeHtml(formatINR(invoice.paidPaise))} / ${escapeHtml(formatINR(invoice.balanceDuePaise))}</span></div>`
          : ''
      }
    </div>

    ${
      qrSvg
        ? `<div class="sec qr-box">
             <div class="bold meta-line" style="margin-bottom:4px">SCAN TO PAY VIA UPI</div>
             ${qrSvg}
             <div class="meta-line" style="margin-top:3px">${escapeHtml(seller.upiId)}</div>
           </div>`
        : ''
    }

    ${invoice.notes ? `<div class="sec meta-line"><span class="bold">Note:</span> ${escapeHtml(invoice.notes)}</div>` : ''}

    ${
      showTermsOnPrint
        ? `<div class="footer">${escapeHtml(footerNote || 'Thank you! Visit Again.')}</div>`
        : ''
    }
  </body>
</html>`;

    return { html, width: pageWidthPt, height: estimatedHeight };
  }

  // A4 PDF LAYOUT — matches Web downloadInvoicePdf (web/src/utils/invoicePdf.ts)
  const sellerMeta = [
    seller.gstin ? `GSTIN: ${seller.gstin}` : '',
    seller.phone ? `Ph: ${seller.phone}` : '',
  ]
    .filter(Boolean)
    .join('  |  ');

  const custMeta = [
    invoice.customerSnapshot.phone ? `Ph: ${invoice.customerSnapshot.phone}` : '',
    invoice.customerSnapshot.gstin ? `GSTIN: ${invoice.customerSnapshot.gstin}` : '',
  ]
    .filter(Boolean)
    .join('  |  ');

  const tableHeaders = invoice.isQuickSale
    ? `<th>#</th><th>Item</th><th class="num">Qty</th><th class="num">Rate</th><th class="num">Amount</th>`
    : effectiveShowLineGst
      ? `<th>#</th><th>Item &amp; HSN</th><th class="num">Qty</th><th class="num">Rate</th><th class="num">Disc</th><th class="num">GST</th><th class="num">Amount</th>`
      : `<th>#</th><th>Item &amp; HSN</th><th class="num">Qty</th><th class="num">Rate</th><th class="num">Disc</th><th class="num">Amount</th>`;

  const tableRows = invoice.lines
    .map((l, idx) => {
      if (invoice.isQuickSale) {
        return `
          <tr>
            <td style="text-align:center">${idx + 1}</td>
            <td><strong>${escapeHtml(l.itemName)}</strong></td>
            <td class="num">${l.enteredQty}</td>
            <td class="num">${escapeHtml(formatINR(l.unitPricePaise))}</td>
            <td class="num bold">${escapeHtml(formatINR(l.lineTotalPaise))}</td>
          </tr>`;
      }
      const lineDisc = l.discountAppliedPaise ?? l.discountPaise ?? 0;
      const lineTax = l.totalTaxPaise ?? l.cgstPaise + l.sgstPaise + l.igstPaise;
      return `
        <tr>
          <td style="text-align:center">${idx + 1}</td>
          <td>
            <div class="bold">${escapeHtml(l.itemName)}</div>
            ${l.serialNumber ? `<div class="sn">S/N: ${escapeHtml(l.serialNumber)}</div>` : ''}
            ${l.hsnCode ? `<div class="sub">HSN: ${escapeHtml(l.hsnCode)}</div>` : ''}
          </td>
          <td class="num">${l.enteredQty} ${escapeHtml(l.unitLabel)}</td>
          <td class="num">${escapeHtml(formatINR(l.unitPricePaise))}</td>
          <td class="num">${lineDisc > 0 ? `-${escapeHtml(formatINR(lineDisc))}` : '-'}</td>
          ${
            effectiveShowLineGst
              ? `<td class="num">
                   <div>${l.gstRate}%</div>
                   <div class="sub">${escapeHtml(formatINR(lineTax))}</div>
                 </td>`
              : ''
          }
          <td class="num bold">${escapeHtml(formatINR(l.lineTotalPaise))}</td>
        </tr>`;
    })
    .join('');

  const leftBreakdownHtml =
    invoice.isQuickSale || isNonGstBill
      ? `
        <div class="row"><span>Total Items</span><span class="num">${invoice.lines.length}</span></div>
        ${
          (invoice.billDiscountPaise ?? 0) > 0
            ? `<div class="row"><span>Total Amount</span><span class="num">${escapeHtml(formatINR(invoice.subTotalTaxablePaise))}</span></div>`
            : ''
        }
      `
      : `
        <div class="row"><span>Taxable Subtotal</span><span class="num">${escapeHtml(formatINR(invoice.subTotalTaxablePaise))}</span></div>
        ${
          invoice.isIntraState
            ? `<div class="row"><span>CGST</span><span class="num">${escapeHtml(formatINR(invoice.totalCgstPaise))}</span></div>
               <div class="row"><span>SGST</span><span class="num">${escapeHtml(formatINR(invoice.totalSgstPaise))}</span></div>`
            : `<div class="row"><span>IGST</span><span class="num">${escapeHtml(formatINR(invoice.totalIgstPaise))}</span></div>`
        }
      `;

  const extraChargesHtmlA4 =
    (invoice.extraCharges ?? []).length > 0
      ? (invoice.extraCharges ?? [])
          .map(
            (c) =>
              `<div class="row"><span>${escapeHtml(c.label)}</span><span class="num">${escapeHtml(formatINR(c.amountPaise))}</span></div>`
          )
          .join('')
      : (invoice.otherChargesPaise ?? 0) > 0
        ? `<div class="row"><span>Other Charges</span><span class="num">${escapeHtml(formatINR(invoice.otherChargesPaise ?? 0))}</span></div>`
        : '';

  const qrSvgA4 = showQr ? buildQrSvgHtml(upiUri, 68) : '';

  const statusColor =
    invoice.balanceDuePaise > 0 ? '#b91c1c' : '#047857';

  const html = `<!DOCTYPE html>
<html>
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <style>
      @page { size: 595pt 842pt; margin: 0; }
      * { box-sizing: border-box; }
      html, body {
        margin: 0;
        padding: 0;
        font-family: Arial, Helvetica, sans-serif;
        font-size: 10.5px;
        color: #262626;
        background: #fff;
      }
      .header-band {
        background: ${accent};
        color: #fff;
        padding: 16px 28px;
        display: flex;
        justify-content: space-between;
        align-items: flex-start;
        gap: 14px;
      }
      .seller-left { display: flex; align-items: flex-start; gap: 12px; flex: 1; }
      .logo-badge {
        width: 48px;
        height: 48px;
        background: #fff;
        border-radius: 6px;
        padding: 3px;
        display: flex;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;
      }
      .logo { max-width: 100%; max-height: 100%; object-fit: contain; }
      .brand { font-size: 17px; font-weight: 800; margin: 0; color: #fff; }
      .hdr-meta { font-size: 10px; margin-top: 3px; color: rgba(255,255,255,0.95); line-height: 1.35; }
      .doc-right { text-align: right; white-space: nowrap; }
      .doc-title { font-size: 14.5px; font-weight: 800; letter-spacing: 0.4px; }
      .content { padding: 16px 28px 24px; }
      .party-card {
        display: flex;
        justify-content: space-between;
        gap: 14px;
        padding: 10px 12px;
        background: ${tintFill};
        border: 1px solid ${tintBorder};
        border-radius: 6px;
      }
      .cap { font-size: 9px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.4px; color: ${accent}; }
      .party-name { font-size: 12.5px; font-weight: 700; color: #171717; margin-top: 3px; }
      .meta-sm { font-size: 10px; color: #404040; margin-top: 3px; line-height: 1.35; }
      table { width: 100%; border-collapse: collapse; margin-top: 14px; font-size: 10px; }
      th {
        background: ${accent};
        color: #fff;
        padding: 6px 7px;
        text-align: left;
        border: 1px solid ${accent};
        font-weight: 700;
      }
      td {
        padding: 6px 7px;
        border: 1px solid #e5e5e5;
        vertical-align: middle;
      }
      tbody tr:nth-child(even) { background: ${altRowFill}; }
      .num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
      .bold { font-weight: 700; }
      .sn { font-size: 9.5px; font-weight: 700; color: #171717; margin-top: 1px; }
      .sub { font-size: 9px; color: #737373; margin-top: 1px; }
      .summary-grid { display: flex; gap: 14px; margin-top: 14px; align-items: stretch; }
      .box {
        flex: 1;
        padding: 10px 12px;
        border: 1px solid ${tintBorder};
        border-radius: 6px;
        background: #fff;
        display: flex;
        flex-direction: column;
        justify-content: space-between;
      }
      .row { display: flex; justify-content: space-between; gap: 8px; margin-bottom: 4px; font-size: 10px; color: #404040; }
      .words { margin-top: 8px; padding-top: 6px; border-top: 1px solid ${tintLine}; }
      .words-val { font-size: 10px; font-weight: 700; color: #171717; margin-top: 2px; line-height: 1.35; }
      .grand-strip {
        display: flex;
        justify-content: space-between;
        align-items: center;
        background: ${accent};
        color: #fff;
        padding: 7px 10px;
        margin-top: 6px;
        font-size: 11.5px;
        font-weight: 800;
        border-radius: 2px;
      }
      .paid-row { display: flex; justify-content: space-between; font-size: 10px; margin-top: 6px; color: #171717; }
      .notes-line { margin-top: 12px; font-size: 9.5px; color: #404040; }
      .bottom-row { display: flex; gap: 12px; margin-top: 12px; align-items: stretch; }
      .sig-box {
        flex: 1;
        border: 1px solid #e5e5e5;
        height: 68px;
        padding: 6px;
        display: flex;
        flex-direction: column;
        justify-content: flex-end;
        align-items: center;
      }
      .sig-img { max-height: 40px; max-width: 140px; object-fit: contain; margin-bottom: 3px; }
      .sig-lbl { font-size: 9px; color: #525252; }
      .qr-side {
        width: 84px;
        text-align: center;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
      }
      .qr-cap { font-size: 8.5px; color: #525252; margin-top: 3px; }
      .footer-bar {
        margin-top: 14px;
        padding-top: 6px;
        border-top: 1px solid #efefef;
        display: flex;
        justify-content: space-between;
        gap: 12px;
        font-size: 9px;
        color: #737373;
      }
    </style>
  </head>
  <body>
    <div class="header-band">
      <div class="seller-left">
        ${
          seller.logoDataUrl
            ? `<div class="logo-badge"><img src="${seller.logoDataUrl}" class="logo" /></div>`
            : ''
        }
        <div>
          <h1 class="brand">${escapeHtml(seller.tradeName || seller.legalName)}</h1>
          ${sellerMeta ? `<div class="hdr-meta">${escapeHtml(sellerMeta)}</div>` : ''}
          ${seller.address ? `<div class="hdr-meta">${escapeHtml(seller.address)}</div>` : ''}
        </div>
      </div>
      <div class="doc-right">
        <div class="doc-title">${escapeHtml(docTitle)}</div>
        <div class="hdr-meta">No: ${escapeHtml(invoice.invoiceNumber)}</div>
        <div class="hdr-meta">Date: ${escapeHtml(formattedDate)}</div>
        ${invoice.challanNumber ? `<div class="hdr-meta">Challan No: ${escapeHtml(invoice.challanNumber)}</div>` : ''}
      </div>
    </div>

    <div class="content">
      <div class="party-card">
        <div style="flex:1">
          <div class="cap">BILL TO / PARTY DETAILS</div>
          <div class="party-name">${escapeHtml(invoice.customerSnapshot.name)}</div>
          ${custMeta ? `<div class="meta-sm">${escapeHtml(custMeta)}</div>` : ''}
          ${invoice.customerSnapshot.address ? `<div class="meta-sm">${escapeHtml(invoice.customerSnapshot.address)}</div>` : ''}
        </div>
        <div style="text-align:right">
          <div class="meta-sm" style="margin-top:6px">
            Place of Supply: ${escapeHtml(invoice.placeOfSupplyStateCode)} - ${escapeHtml(getStateName(invoice.placeOfSupplyStateCode))}
          </div>
          <div class="meta-sm">Payment Mode: ${escapeHtml(invoice.paymentMode.replace('_', ' '))}</div>
          <div class="meta-sm" style="font-weight:700;color:${accent}">Status: ${escapeHtml(invoice.paymentStatus)}</div>
        </div>
      </div>

      <table>
        <thead><tr>${tableHeaders}</tr></thead>
        <tbody>${tableRows}</tbody>
      </table>

      <div class="summary-grid">
        <div class="box">
          <div>${leftBreakdownHtml}</div>
          <div class="words">
            <div class="cap">GRAND TOTAL (IN WORDS)</div>
            <div class="words-val">${escapeHtml(amountInWordsINR(invoice.grandTotalPaise))}</div>
          </div>
        </div>

        <div class="box">
          <div>
            ${(invoice.billDiscountPaise ?? 0) > 0 ? `<div class="row"><span>Bill Discount</span><span class="num">-${escapeHtml(formatINR(invoice.billDiscountPaise ?? 0))}</span></div>` : ''}
            ${(invoice.shippingPaise ?? 0) > 0 ? `<div class="row"><span>${escapeHtml(invoice.shippingLabel || 'Shipping Charges')}</span><span class="num">${escapeHtml(formatINR(invoice.shippingPaise ?? 0))}</span></div>` : ''}
            ${extraChargesHtmlA4}
            <div class="row"><span>Round-Off</span><span class="num">${escapeHtml(formatINR(invoice.roundOffPaise ?? 0, true))}</span></div>
          </div>
          <div>
            <div class="grand-strip">
              <span>GRAND TOTAL</span>
              <span class="num">${escapeHtml(formatINR(invoice.grandTotalPaise))}</span>
            </div>
            ${
              invoice.invoiceType !== 'ESTIMATE'
                ? `<div class="paid-row">
                     <span>${invoice.invoiceType === 'PURCHASE' ? 'Paid' : 'Received'}</span>
                     <span class="num">${escapeHtml(formatINR(invoice.paidPaise))}</span>
                   </div>
                   <div class="paid-row" style="font-weight:700;color:${statusColor}">
                     <span>Balance Due</span>
                     <span class="num">${escapeHtml(formatINR(invoice.balanceDuePaise))}</span>
                   </div>`
                : ''
            }
          </div>
        </div>
      </div>

      ${invoice.notes ? `<div class="notes-line"><strong>Notes:</strong> ${escapeHtml(invoice.notes)}</div>` : ''}

      <div class="bottom-row">
        <div class="sig-box">
          ${seller.signatureDataUrl ? `<img src="${seller.signatureDataUrl}" class="sig-img" />` : ''}
          <div class="sig-lbl">Authorized Signature</div>
        </div>
        <div class="sig-box">
          ${invoice.customerSignatureDataUrl ? `<img src="${invoice.customerSignatureDataUrl}" class="sig-img" />` : ''}
          <div class="sig-lbl">Customer Signature</div>
        </div>
        ${
          qrSvgA4
            ? `<div class="qr-side">
                 ${qrSvgA4}
                 <div class="qr-cap">Scan to Pay (UPI)</div>
               </div>`
            : ''
        }
      </div>

      <div class="footer-bar">
        <span>${showTermsOnPrint && footerNote ? escapeHtml(footerNote) : ''}</span>
        <span style="white-space:nowrap">Page 1 of 1</span>
      </div>
    </div>
  </body>
</html>`;

  return { html, width: 595, height: 842 };
}
