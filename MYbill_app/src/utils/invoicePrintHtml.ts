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
// eslint-disable-next-line @typescript-eslint/no-require-imports
const transformMatrixIntoPath = require('react-native-qrcode-svg/src/transformMatrixIntoPath')
  .default as (matrix: number[][], size: number) => { cellSize: number; path: string };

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

function hexToRgba(hex: string, alpha: number): string {
  const clean = normalizeHexColor(hex).slice(1);
  const r = Number.parseInt(clean.slice(0, 2), 16);
  const g = Number.parseInt(clean.slice(2, 4), 16);
  const b = Number.parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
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
    const { cellSize, path } = transformMatrixIntoPath(matrix, sizePx);
    return `<svg width="${sizePx}" height="${sizePx}" viewBox="0 0 ${sizePx} ${sizePx}" xmlns="http://www.w3.org/2000/svg" shape-rendering="crispEdges">
      <rect x="0" y="0" width="${sizePx}" height="${sizePx}" fill="#ffffff"/>
      <path d="${path}" stroke="#000000" stroke-width="${cellSize}" stroke-linecap="butt"/>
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
  const normalTheme = profile?.normalTheme ?? 'CRIMSON_CLASSIC';
  const thermalTheme = profile?.thermalTheme ?? 'THERMAL_80MM_STD';
  const accent = normalizeHexColor(profile?.invoiceColor);
  const showLineGst = profile?.showLineGst ?? true;
  const showQrOnPrint = profile?.showQrOnPrint ?? true;
  const showTermsOnPrint = profile?.showTermsOnPrint ?? true;
  const footerNote =
    profile?.invoiceFooterNote ??
    'Thank you for your business! Goods once sold are subject to store terms.';

  const isNonGstBill = invoice.gstEnabled === false;
  const showTaxBreakdown = !invoice.isQuickSale && !isNonGstBill;
  const effectiveShowLineGst = showTaxBreakdown && showLineGst;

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

  const extraChargesHtmlA4 =
    (invoice.extraCharges ?? []).length > 0
      ? (invoice.extraCharges ?? [])
          .map(
            (c) =>
              `<div class="row"><span>${escapeHtml(c.label)}</span><span class="num">+${escapeHtml(formatINR(c.amountPaise))}</span></div>`
          )
          .join('')
      : (invoice.otherChargesPaise ?? 0) > 0
        ? `<div class="row"><span>Other Charges</span><span class="num">+${escapeHtml(formatINR(invoice.otherChargesPaise ?? 0))}</span></div>`
        : '';

  if (format === 'THERMAL') {
    const is58mm = thermalTheme === 'THERMAL_58MM_MINI';
    const isCompact = thermalTheme === 'THERMAL_80MM_COMPACT';
    const pageWidthPt = is58mm ? 164 : 227;
    const widthMm = is58mm ? '58mm' : '80mm';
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
                    ? `${escapeHtml(l.itemName)} (${l.enteredQty}x${escapeHtml(formatINR(l.unitPricePaise))})`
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
                <span>${l.enteredQty} x ${escapeHtml(formatINR(l.unitPricePaise))}</span>
                <span class="num bold">${escapeHtml(formatINR(l.lineTotalPaise))}</span>
              </div>
            </div>`;
        }
        return `
          <div class="item">
            <div class="bold">${escapeHtml(l.itemName)}</div>
            ${l.serialNumber ? `<div class="sn">S/N: ${escapeHtml(l.serialNumber)}</div>` : ''}
            <div class="row meta-line">
              <span>${l.enteredQty} ${escapeHtml(l.unitLabel)} x ${escapeHtml(formatINR(l.unitPricePaise))}${isNonGstBill ? '' : ` (${l.gstRate}%)`}</span>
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
          ${(invoice.totalDiscountPaise ?? 0) > 0 ? `<div class="row"><span>Item Disc:</span><span class="num">-${escapeHtml(formatINR(invoice.totalDiscountPaise ?? 0))}</span></div>` : ''}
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
      420,
      250 +
        invoice.lines.length * (is58mm ? 26 : 34) +
        (showQr ? qrSize + 48 : 0) +
        (showTermsOnPrint ? 36 : 0)
    );

    const html = `<!DOCTYPE html>
<html>
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <style>
      @page { size: ${widthMm} auto; margin: ${is58mm ? '2mm' : '3mm'}; }
      * { box-sizing: border-box; }
      body {
        margin: 0;
        padding: ${is58mm ? '6px' : '8px'};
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

  // A4 LAYOUT (CRIMSON_CLASSIC, EXECUTIVE_CLEAN, GST_GRID_PRO)
  const isCrimson = normalTheme === 'CRIMSON_CLASSIC';
  const isGrid = normalTheme === 'GST_GRID_PRO';
  const thBg = isCrimson ? accent : isGrid ? '#171717' : '#f3f4f6';
  const thColor = isCrimson || isGrid ? '#ffffff' : '#111827';
  const borderCol = isGrid ? '#262626' : isCrimson ? hexToRgba(accent, 0.3) : '#d4d4d4';
  const softBg = isCrimson ? hexToRgba(accent, 0.05) : '#fafafa';
  const qrSvgA4 = showQr ? buildQrSvgHtml(upiUri, 84) : '';

  const tableHeaders = invoice.isQuickSale
    ? `<th>#</th><th>Item</th><th class="num">Qty</th><th class="num">Rate</th><th class="num">Amount</th>`
    : `
      <th>#</th>
      <th>Item &amp; HSN</th>
      <th class="num">Qty</th>
      <th class="num">Rate</th>
      <th class="num">Disc</th>
      ${showTaxBreakdown ? '<th class="num">Taxable</th>' : ''}
      ${effectiveShowLineGst ? '<th class="num">GST</th>' : ''}
      <th class="num">Total</th>
    `;

  const tableRows = invoice.lines
    .map((l, idx) => {
      if (invoice.isQuickSale) {
        return `
          <tr>
            <td class="num">${idx + 1}</td>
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
          <td class="num">${idx + 1}</td>
          <td>
            <div class="bold">${escapeHtml(l.itemName)}</div>
            ${l.serialNumber ? `<div class="sn">S/N: ${escapeHtml(l.serialNumber)}</div>` : ''}
            <div class="sub">
              HSN: ${escapeHtml(l.hsnCode || '-')}${
                effectiveShowLineGst
                  ? ` • ${l.gstRate}% ${l.taxInclusive ? '(Incl.)' : '(Excl.)'}`
                  : ''
              }
            </div>
          </td>
          <td class="num">${l.enteredQty} ${escapeHtml(l.unitLabel)}</td>
          <td class="num">${escapeHtml(formatINR(l.unitPricePaise))}</td>
          <td class="num">${lineDisc > 0 ? `-${escapeHtml(formatINR(lineDisc))}` : '-'}</td>
          ${showTaxBreakdown ? `<td class="num">${escapeHtml(formatINR(l.taxableValuePaise))}</td>` : ''}
          ${
            effectiveShowLineGst
              ? `<td class="num">
                   <div>${escapeHtml(formatINR(lineTax))}</div>
                   <div class="sub">${
                     invoice.isIntraState
                       ? `C:${escapeHtml(formatINR(l.cgstPaise))} S:${escapeHtml(formatINR(l.sgstPaise))}`
                       : `I:${escapeHtml(formatINR(l.igstPaise))}`
                   }</div>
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
        <div class="row"><span>Total Items</span><span class="num bold">${invoice.lines.length}</span></div>
        ${
          (invoice.totalDiscountPaise ?? 0) > 0
            ? `<div class="row disc"><span>Item Discount</span><span class="num">-${escapeHtml(formatINR(invoice.totalDiscountPaise ?? 0))}</span></div>`
            : ''
        }
      `
      : `
        ${
          (invoice.totalDiscountPaise ?? 0) > 0
            ? `<div class="row disc"><span>Total Discount</span><span class="num">-${escapeHtml(formatINR(invoice.totalDiscountPaise ?? 0))}</span></div>`
            : ''
        }
        <div class="row"><span>Taxable Subtotal</span><span class="num bold">${escapeHtml(formatINR(invoice.subTotalTaxablePaise))}</span></div>
        ${
          invoice.isIntraState
            ? `<div class="row"><span>CGST</span><span class="num">${escapeHtml(formatINR(invoice.totalCgstPaise))}</span></div>
               <div class="row"><span>SGST</span><span class="num">${escapeHtml(formatINR(invoice.totalSgstPaise))}</span></div>`
            : `<div class="row"><span>IGST</span><span class="num">${escapeHtml(formatINR(invoice.totalIgstPaise))}</span></div>`
        }
      `;

  const html = `<!DOCTYPE html>
<html>
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <style>
      @page { size: A4; margin: 10mm; }
      * { box-sizing: border-box; }
      body {
        margin: 0;
        padding: 14px;
        font-family: Arial, Helvetica, sans-serif;
        font-size: 11px;
        color: #171717;
        background: #fff;
      }
      .sheet {
        border: ${isGrid ? '2px' : '1px'} solid ${borderCol};
        padding: 16px;
      }
      .head {
        display: flex;
        justify-content: space-between;
        align-items: flex-start;
        gap: 12px;
        padding-bottom: 12px;
        border-bottom: 2px solid ${isGrid ? '#171717' : isCrimson ? accent : '#d4d4d4'};
      }
      .seller-left { display: flex; align-items: flex-start; gap: 10px; flex: 1; }
      .logo { width: 52px; height: 52px; object-fit: contain; border: 1px solid #e5e5e5; border-radius: 6px; padding: 3px; }
      .brand { font-size: 18px; font-weight: 800; color: ${isCrimson ? accent : '#111827'}; margin: 0; }
      .legal { font-size: 10.5px; color: #525252; font-weight: 600; margin-top: 2px; }
      .meta-sm { font-size: 10px; color: #525252; margin-top: 3px; line-height: 1.35; }
      .doc-right { text-align: right; }
      .doc-badge {
        display: inline-block;
        padding: 4px 10px;
        border-radius: 4px;
        background: ${isGrid ? '#171717' : accent};
        color: #fff;
        font-size: 10.5px;
        font-weight: 800;
        letter-spacing: 0.5px;
      }
      .inv-no { font-family: monospace; font-size: 14px; font-weight: 700; margin-top: 6px; }
      .gst-mode { font-size: 10px; font-weight: 700; color: ${isCrimson ? accent : '#404040'}; margin-top: 3px; }
      .party-grid {
        display: flex;
        justify-content: space-between;
        gap: 14px;
        margin-top: 12px;
        padding: 10px 12px;
        background: ${softBg};
        border: 1px solid ${borderCol};
        border-radius: ${isGrid ? '0' : '6px'};
      }
      .cap { font-size: 9px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.5px; color: ${isCrimson ? accent : '#737373'}; }
      .party-name { font-size: 12.5px; font-weight: 700; margin-top: 2px; }
      table { width: 100%; border-collapse: collapse; margin-top: 12px; font-size: 10.5px; }
      th {
        background: ${thBg};
        color: ${thColor};
        padding: 6px;
        text-align: left;
        border: 1px solid ${isGrid ? '#262626' : isCrimson ? accent : '#d4d4d4'};
        font-size: 10px;
      }
      td {
        padding: 6px;
        border: ${isGrid ? '1px solid #262626' : isCrimson ? '1px solid #e5e5e5' : 'none'};
        border-bottom: 1px solid ${isGrid ? '#262626' : '#e5e5e5'};
        vertical-align: top;
      }
      .num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
      .bold { font-weight: 700; }
      .sn { font-size: 9.5px; font-weight: 800; color: #171717; margin-top: 1px; }
      .sub { font-size: 9px; color: #737373; margin-top: 1px; }
      .summary-grid { display: flex; gap: 12px; margin-top: 14px; align-items: stretch; }
      .box {
        flex: 1;
        padding: 10px 12px;
        border: 1px solid ${borderCol};
        border-radius: ${isGrid ? '0' : '6px'};
        background: ${softBg};
      }
      .row { display: flex; justify-content: space-between; gap: 8px; margin-bottom: 4px; font-size: 10.5px; }
      .disc { color: #047857; font-weight: 600; }
      .words { margin-top: 8px; padding-top: 6px; border-top: 1px solid ${borderCol}; }
      .words-val { font-size: 10.5px; font-weight: 700; margin-top: 2px; }
      .qr-inline { display: flex; align-items: center; gap: 10px; margin-top: 8px; padding: 6px 8px; background: #fff; border: 1px solid #e5e5e5; border-radius: 6px; }
      .grand-row {
        display: flex;
        justify-content: space-between;
        border-top: 1.5px solid ${isGrid ? '#262626' : hexToRgba(accent, 0.4)};
        padding-top: 6px;
        margin-top: 6px;
        font-size: 13px;
        font-weight: 800;
        color: ${isGrid ? '#111827' : accent};
      }
      .paid-row { display: flex; justify-content: space-between; font-size: 10px; margin-top: 5px; color: #525252; }
      .footer-sec { margin-top: 14px; border-top: 1px solid #e5e5e5; padding-top: 10px; font-size: 10px; color: #525252; }
      .sig-grid { display: flex; justify-content: space-between; gap: 20px; margin-top: 12px; align-items: flex-end; }
      .sig-box { width: 170px; }
      .sig-img-wrap { height: 42px; display: flex; align-items: flex-end; }
      .sig-img { max-height: 40px; max-width: 150px; object-fit: contain; }
      .sig-line { border-top: 1px solid #a3a3a3; padding-top: 3px; font-size: 9.5px; color: #404040; }
    </style>
  </head>
  <body>
    <div class="sheet">
      <div class="head">
        <div class="seller-left">
          ${seller.logoDataUrl ? `<img src="${seller.logoDataUrl}" class="logo" />` : ''}
          <div>
            <h1 class="brand">${escapeHtml(seller.tradeName)}</h1>
            ${seller.legalName ? `<div class="legal">${escapeHtml(seller.legalName)}</div>` : ''}
            ${seller.address ? `<div class="meta-sm">${escapeHtml(seller.address)}</div>` : ''}
            <div class="meta-sm">
              <strong>GSTIN:</strong> <span style="font-family:monospace">${escapeHtml(seller.gstin || 'UNREGISTERED')}</span>
              &nbsp;•&nbsp;
              <strong>State:</strong> ${escapeHtml(seller.stateCode)} (${escapeHtml(getStateName(seller.stateCode))})
            </div>
            ${seller.phone ? `<div class="meta-sm">Ph: ${escapeHtml(seller.phone)}</div>` : ''}
          </div>
        </div>
        <div class="doc-right">
          <div class="doc-badge">${escapeHtml(docTitle)}</div>
          <div class="inv-no">${escapeHtml(invoice.invoiceNumber)}</div>
          <div class="meta-sm">Date: ${escapeHtml(formattedDate)}</div>
          ${invoice.challanNumber ? `<div class="meta-sm">Challan No: <strong>${escapeHtml(invoice.challanNumber)}</strong></div>` : ''}
          ${
            !isNonGstBill
              ? `<div class="gst-mode">${invoice.isIntraState ? 'Intra-State (CGST + SGST)' : 'Inter-State (IGST)'}</div>`
              : ''
          }
        </div>
      </div>

      <div class="party-grid">
        <div style="flex:1">
          <div class="cap">Bill To</div>
          <div class="party-name">${escapeHtml(invoice.customerSnapshot.name)}</div>
          ${invoice.customerSnapshot.address ? `<div class="meta-sm">${escapeHtml(invoice.customerSnapshot.address)}</div>` : ''}
          <div class="meta-sm">
            ${invoice.customerSnapshot.phone ? `Ph: ${escapeHtml(invoice.customerSnapshot.phone)}` : ''}
            ${invoice.customerSnapshot.gstin ? `${invoice.customerSnapshot.phone ? ' &nbsp;|&nbsp; ' : ''}GSTIN: <span style="font-family:monospace">${escapeHtml(invoice.customerSnapshot.gstin)}</span>` : ''}
          </div>
        </div>
        <div style="text-align:right">
          <div class="cap">Place of Supply</div>
          <div style="font-weight:700;margin-top:2px">${escapeHtml(invoice.placeOfSupplyStateCode)} — ${escapeHtml(getStateName(invoice.placeOfSupplyStateCode))}</div>
          <div class="meta-sm">Status: <strong>${escapeHtml(invoice.paymentStatus)}</strong> (${escapeHtml(invoice.paymentMode.replace('_', ' '))})</div>
        </div>
      </div>

      <table>
        <thead><tr>${tableHeaders}</tr></thead>
        <tbody>${tableRows}</tbody>
      </table>

      <div class="summary-grid">
        <div class="box">
          ${leftBreakdownHtml}
          <div class="words">
            <div class="cap">Grand Total (In Words)</div>
            <div class="words-val">${escapeHtml(amountInWordsINR(invoice.grandTotalPaise))}</div>
          </div>
          ${
            qrSvgA4
              ? `<div class="qr-inline">
                   ${qrSvgA4}
                   <div>
                     <div class="bold" style="font-size:10px">Scan to Pay via UPI</div>
                     <div class="sub">${escapeHtml(seller.upiId)}</div>
                     <div class="bold" style="font-size:10.5px;margin-top:2px;color:${accent}">${escapeHtml(formatINR(qrAmountPaise))}</div>
                   </div>
                 </div>`
              : ''
          }
        </div>

        <div class="box">
          ${(invoice.billDiscountPaise ?? 0) > 0 ? `<div class="row disc"><span>Bill Discount</span><span class="num">-${escapeHtml(formatINR(invoice.billDiscountPaise ?? 0))}</span></div>` : ''}
          ${(invoice.shippingPaise ?? 0) > 0 ? `<div class="row"><span>${escapeHtml(invoice.shippingLabel || 'Shipping Charges')}</span><span class="num">+${escapeHtml(formatINR(invoice.shippingPaise ?? 0))}</span></div>` : ''}
          ${extraChargesHtmlA4}
          <div class="row"><span>Round Off</span><span class="num">${escapeHtml(formatINR(invoice.roundOffPaise ?? 0, true))}</span></div>
          <div class="grand-row">
            <span>Grand Total</span>
            <span class="num">${escapeHtml(formatINR(invoice.grandTotalPaise))}</span>
          </div>
          ${
            invoice.invoiceType !== 'ESTIMATE'
              ? `<div class="paid-row">
                   <span>Paid / Balance Due</span>
                   <span class="num bold">${escapeHtml(formatINR(invoice.paidPaise))} / ${escapeHtml(formatINR(invoice.balanceDuePaise))}</span>
                 </div>`
              : ''
          }
        </div>
      </div>

      ${
        showTermsOnPrint || invoice.notes || seller.signatureDataUrl || invoice.customerSignatureDataUrl
          ? `<div class="footer-sec">
               ${
                 showTermsOnPrint || invoice.notes
                   ? `<div><strong>Notes / Terms:</strong> ${escapeHtml(invoice.notes || footerNote)}</div>`
                   : ''
               }
               <div class="sig-grid">
                 <div class="sig-box">
                   <div class="sig-img-wrap">
                     ${invoice.customerSignatureDataUrl ? `<img src="${invoice.customerSignatureDataUrl}" class="sig-img" />` : ''}
                   </div>
                   <div class="sig-line">Customer Signature</div>
                 </div>
                 <div class="sig-box" style="text-align:right">
                   <div class="sig-img-wrap" style="justify-content:flex-end">
                     ${seller.signatureDataUrl ? `<img src="${seller.signatureDataUrl}" class="sig-img" />` : ''}
                   </div>
                   <div class="sig-line">
                     <div class="bold">For ${escapeHtml(seller.tradeName)}</div>
                     <div>Authorised Signatory</div>
                   </div>
                 </div>
               </div>
             </div>`
          : ''
      }
    </div>
  </body>
</html>`;

  return { html, width: 595, height: 842 };
}
