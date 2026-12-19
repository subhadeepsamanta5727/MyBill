import {
  amountInWordsINR,
  getStateName,
} from '@mybill/shared';
import type { InvoiceRecord } from '../components/pos/UpiQrModal';

export interface InvoicePdfOptions {
  showLineGst: boolean;
  showQrOnPrint: boolean;
  showTermsOnPrint: boolean;
  invoiceFooterNote: string;
  invoiceColor?: string;
  qrPngDataUrl?: string;
}

type RgbTuple = [number, number, number];

function hexToRgbTuple(hex?: string): RgbTuple {
  const clean = hex && /^#[0-9a-fA-F]{6}$/.test(hex.trim()) ? hex.trim().slice(1) : 'dc2626';
  return [
    Number.parseInt(clean.slice(0, 2), 16),
    Number.parseInt(clean.slice(2, 4), 16),
    Number.parseInt(clean.slice(4, 6), 16),
  ];
}

function mixWithWhite(rgb: RgbTuple, whiteWeight: number): RgbTuple {
  return [
    Math.round(rgb[0] * (1 - whiteWeight) + 255 * whiteWeight),
    Math.round(rgb[1] * (1 - whiteWeight) + 255 * whiteWeight),
    Math.round(rgb[2] * (1 - whiteWeight) + 255 * whiteWeight),
  ];
}

function formatPdfInr(paise: number, showSign = false): string {
  const safe = Math.round(paise);
  const formatted = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Math.abs(safe) / 100);
  if (safe < 0) return `-Rs. ${formatted}`;
  if (showSign && safe > 0) return `+Rs. ${formatted}`;
  return `Rs. ${formatted}`;
}

function detectImageFormat(dataUrl: string): 'PNG' | 'JPEG' | 'WEBP' {
  if (dataUrl.startsWith('data:image/jpeg') || dataUrl.startsWith('data:image/jpg')) return 'JPEG';
  if (dataUrl.startsWith('data:image/webp')) return 'WEBP';
  return 'PNG';
}

/** Rasterizes an inline SVG QR code element into a PNG data URL for PDF embedding. */
export async function captureSvgQrAsPng(containerId = 'print-section'): Promise<string | undefined> {
  if (typeof document === 'undefined') return undefined;
  const container = document.getElementById(containerId);
  const svg = container?.querySelector('svg');
  if (!svg) return undefined;

  try {
    const cloned = svg.cloneNode(true) as SVGSVGElement;
    if (!cloned.getAttribute('xmlns')) {
      cloned.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    }
    const width = Number(cloned.getAttribute('width')) || 184;
    const height = Number(cloned.getAttribute('height')) || 184;
    const xml = new XMLSerializer().serializeToString(cloned);
    const svgBlob = new Blob([xml], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(svgBlob);

    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const image = new Image();
        image.onload = () => resolve(image);
        image.onerror = reject;
        image.src = url;
      });

      const canvas = document.createElement('canvas');
      canvas.width = width * 2;
      canvas.height = height * 2;
      const ctx = canvas.getContext('2d');
      if (!ctx) return undefined;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      return canvas.toDataURL('image/png');
    } finally {
      URL.revokeObjectURL(url);
    }
  } catch {
    return undefined;
  }
}

/** Generates and downloads a clean A4 GST Invoice PDF. */
export async function downloadInvoicePdf(
  invoice: InvoiceRecord,
  options: InvoicePdfOptions
): Promise<string> {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ]);
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 12;
  const accentRgb = hexToRgbTuple(options.invoiceColor);
  const tintFill = mixWithWhite(accentRgb, 0.93);
  const altRowFill = mixWithWhite(accentRgb, 0.96);
  const tintBorder = mixWithWhite(accentRgb, 0.72);
  const tintLine = mixWithWhite(accentRgb, 0.84);

  const docTitle =
    invoice.invoiceType === 'SALE'
      ? 'TAX INVOICE'
      : invoice.invoiceType === 'PURCHASE'
        ? 'PURCHASE BILL'
        : invoice.invoiceType === 'ESTIMATE'
          ? 'ESTIMATE / QUOTATION'
          : 'CREDIT NOTE';

  const dateObj = new Date(invoice.invoiceDate);
  const formattedDate = `${dateObj.toLocaleDateString('en-IN')} ${dateObj.toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
  })}`;

  // Header band
  doc.setFillColor(...accentRgb);
  doc.rect(0, 0, pageWidth, 26, 'F');

  let textX = margin;
  if (invoice.sellerSnapshot.logoDataUrl?.startsWith('data:image/')) {
    try {
      doc.setFillColor(255, 255, 255);
      doc.roundedRect(margin, 4.5, 17, 17, 2, 2, 'F');
      doc.addImage(
        invoice.sellerSnapshot.logoDataUrl,
        detectImageFormat(invoice.sellerSnapshot.logoDataUrl),
        margin + 1,
        5.5,
        15,
        15
      );
      textX = margin + 21;
    } catch {
      // Skip unsupported image payload
    }
  }

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text(invoice.sellerSnapshot.tradeName || invoice.sellerSnapshot.legalName, textX, 10.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  const sellerMeta = [
    invoice.sellerSnapshot.gstin ? `GSTIN: ${invoice.sellerSnapshot.gstin}` : '',
    invoice.sellerSnapshot.phone ? `Ph: ${invoice.sellerSnapshot.phone}` : '',
  ]
    .filter(Boolean)
    .join('  |  ');
  if (sellerMeta) doc.text(sellerMeta, textX, 16);
  if (invoice.sellerSnapshot.address) {
    doc.text(invoice.sellerSnapshot.address, textX, 21, { maxWidth: 105 });
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text(docTitle, pageWidth - margin, 10.5, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(`No: ${invoice.invoiceNumber}`, pageWidth - margin, 15.5, { align: 'right' });
  doc.text(`Date: ${formattedDate}`, pageWidth - margin, 20, { align: 'right' });
  if (invoice.challanNumber) {
    doc.text(`Challan No: ${invoice.challanNumber}`, pageWidth - margin, 24.5, { align: 'right' });
  }

  // Customer & Billing Meta Card
  let y = 31;
  doc.setDrawColor(...tintBorder);
  doc.setFillColor(...tintFill);
  doc.roundedRect(margin, y, pageWidth - margin * 2, 24, 2, 2, 'FD');

  doc.setTextColor(...accentRgb);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.text('BILL TO / PARTY DETAILS', margin + 3, y + 5.5);

  doc.setTextColor(23, 23, 23);
  doc.setFontSize(10);
  doc.text(invoice.customerSnapshot.name, margin + 3, y + 11.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  const custMeta = [
    invoice.customerSnapshot.phone ? `Ph: ${invoice.customerSnapshot.phone}` : '',
    invoice.customerSnapshot.gstin ? `GSTIN: ${invoice.customerSnapshot.gstin}` : '',
  ]
    .filter(Boolean)
    .join('  |  ');
  if (custMeta) doc.text(custMeta, margin + 3, y + 16.5);
  if (invoice.customerSnapshot.address) {
    doc.text(invoice.customerSnapshot.address, margin + 3, y + 21.5, { maxWidth: 105 });
  }

  const rightX = pageWidth - margin - 3;
  doc.text(
    `Place of Supply: ${invoice.placeOfSupplyStateCode} - ${getStateName(invoice.placeOfSupplyStateCode)}`,
    rightX,
    y + 7,
    { align: 'right' }
  );
  doc.text(`Payment Mode: ${invoice.paymentMode.replace('_', ' ')}`, rightX, y + 13, {
    align: 'right',
  });
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(...accentRgb);
  doc.text(`Status: ${invoice.paymentStatus}`, rightX, y + 19, { align: 'right' });

  y += 29;

  const isNonGstBill = invoice.gstEnabled === false;
  const effectiveShowLineGst = !isNonGstBill && options.showLineGst;

  // Items Table
  const headRow = invoice.isQuickSale
    ? [['#', 'Item', 'Qty', 'Rate', 'Amount']]
    : effectiveShowLineGst
      ? [['#', 'Item & HSN', 'Qty', 'Rate', 'Disc', 'GST', 'Amount']]
      : [['#', 'Item & HSN', 'Qty', 'Rate', 'Disc', 'Amount']];

  const bodyRows = invoice.lines.map((line, idx) => {
    const amtText = formatPdfInr(line.lineTotalPaise);
    if (invoice.isQuickSale || isNonGstBill) {
      return [
        String(idx + 1),
        line.itemName,
        String(line.enteredQty),
        formatPdfInr(line.unitPricePaise),
        amtText,
      ];
    }

    const itemDesc = `${line.itemName}${line.serialNumber ? `\nS/N: ${line.serialNumber}` : ''}${line.hsnCode ? `\nHSN: ${line.hsnCode}` : ''}`;
    const qtyText = `${line.enteredQty} ${line.unitLabel}`;
    const rateText = formatPdfInr(line.unitPricePaise);
    const discText = line.discountAppliedPaise > 0 ? `-${formatPdfInr(line.discountAppliedPaise)}` : '-';

    if (effectiveShowLineGst) {
      return [
        String(idx + 1),
        itemDesc,
        qtyText,
        rateText,
        discText,
        `${line.gstRate}%\n${formatPdfInr(line.totalTaxPaise)}`,
        amtText,
      ];
    }
    return [String(idx + 1), itemDesc, qtyText, rateText, discText, amtText];
  });

  const colStyles: Record<number, Record<string, unknown>> = invoice.isQuickSale
    ? {
        0: { cellWidth: 12, halign: 'center' },
        1: { cellWidth: 'auto' },
        2: { cellWidth: 24, halign: 'right' },
        3: { cellWidth: 32, halign: 'right' },
        4: { cellWidth: 34, halign: 'right', fontStyle: 'bold' },
      }
    : effectiveShowLineGst
    ? {
        0: { cellWidth: 10, halign: 'center' },
        1: { cellWidth: 'auto' },
        2: { cellWidth: 22, halign: 'right' },
        3: { cellWidth: 25, halign: 'right' },
        4: { cellWidth: 22, halign: 'right' },
        5: { cellWidth: 25, halign: 'right' },
        6: { cellWidth: 28, halign: 'right', fontStyle: 'bold' },
      }
    : {
        0: { cellWidth: 10, halign: 'center' },
        1: { cellWidth: 'auto' },
        2: { cellWidth: 25, halign: 'right' },
        3: { cellWidth: 28, halign: 'right' },
        4: { cellWidth: 25, halign: 'right' },
        5: { cellWidth: 30, halign: 'right', fontStyle: 'bold' },
      };

  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin },
    head: headRow,
    body: bodyRows,
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 8.5,
      cellPadding: 2.3,
      textColor: [38, 38, 38],
      lineColor: [229, 229, 229],
      lineWidth: 0.2,
      valign: 'middle',
    },
    headStyles: {
      fillColor: accentRgb,
      textColor: [255, 255, 255],
      fontStyle: 'bold',
    },
    alternateRowStyles: {
      fillColor: altRowFill,
    },
    columnStyles: colStyles,
  });

  const afterTableY =
    ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y) + 6;
  const halfW = (pageWidth - margin * 2 - 6) / 2;

  // Measure left and right summary cards before drawing so extra charges or wrapped words never overflow
  doc.setFontSize(8.5);
  const wordsText = amountInWordsINR(invoice.grandTotalPaise);
  const wordLines = doc.splitTextToSize(wordsText, halfW - 6) as string[];
  const leftNeededHeight = 23 + 8 + Math.max(1, wordLines.length) * 4.2 + 3;

  const extraChargeRows =
    (invoice.extraCharges ?? []).length > 0
      ? invoice.extraCharges!.length
      : (invoice.otherChargesPaise ?? 0) > 0
        ? 1
        : 0;
  const chargeRowCount =
    ((invoice.billDiscountPaise ?? 0) > 0 ? 1 : 0) +
    ((invoice.shippingPaise ?? 0) > 0 ? 1 : 0) +
    extraChargeRows +
    1; // Round-Off
  const rightTopOffset = 6 + chargeRowCount * 5;
  const gtOffset = Math.max(21, rightTopOffset + 2);
  const rightNeededHeight = invoice.invoiceType !== 'ESTIMATE' ? gtOffset + 23 : gtOffset + 11;
  const summaryCardHeight = Math.max(44, leftNeededHeight, rightNeededHeight);

  let blockY = afterTableY;
  if (blockY + summaryCardHeight > pageHeight - 14) {
    doc.addPage();
    blockY = margin;
  }

  // Left Tax Breakdown & Amount in Words
  doc.setDrawColor(...tintBorder);
  doc.setFillColor(255, 255, 255);
  doc.roundedRect(margin, blockY, halfW, summaryCardHeight, 2, 2, 'FD');

  doc.setTextColor(64, 64, 64);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  let leftY = blockY + 6;
  if (invoice.isQuickSale || isNonGstBill) {
    doc.text('Total Items', margin + 3, leftY);
    doc.text(String(invoice.lines.length), margin + halfW - 3, leftY, {
      align: 'right',
    });
    leftY += 5.5;
    if ((invoice.billDiscountPaise ?? 0) > 0) {
      doc.text('Total Amount', margin + 3, leftY);
      doc.text(formatPdfInr(invoice.subTotalTaxablePaise), margin + halfW - 3, leftY, {
        align: 'right',
      });
      leftY += 11.5;
    } else {
      leftY += 11.5;
    }
  } else {
    doc.text('Taxable Subtotal', margin + 3, leftY);
    doc.text(formatPdfInr(invoice.subTotalTaxablePaise), margin + halfW - 3, leftY, {
      align: 'right',
    });
    leftY += 5.5;

    if (invoice.isIntraState) {
      doc.text('CGST', margin + 3, leftY);
      doc.text(formatPdfInr(invoice.totalCgstPaise), margin + halfW - 3, leftY, { align: 'right' });
      leftY += 5.5;
      doc.text('SGST', margin + 3, leftY);
      doc.text(formatPdfInr(invoice.totalSgstPaise), margin + halfW - 3, leftY, { align: 'right' });
      leftY += 6;
    } else {
      doc.text('IGST', margin + 3, leftY);
      doc.text(formatPdfInr(invoice.totalIgstPaise), margin + halfW - 3, leftY, { align: 'right' });
      leftY += 11.5;
    }
  }

  doc.setDrawColor(...tintLine);
  doc.line(margin + 3, leftY - 1.5, margin + halfW - 3, leftY - 1.5);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(...accentRgb);
  doc.text('GRAND TOTAL (IN WORDS)', margin + 3, leftY + 3);
  doc.setFontSize(8.5);
  doc.setTextColor(23, 23, 23);
  doc.text(wordLines, margin + 3, leftY + 8);

  // Right Totals & Balance Card
  const rightBoxX = margin + halfW + 6;
  doc.setDrawColor(...tintBorder);
  doc.roundedRect(rightBoxX, blockY, halfW, summaryCardHeight, 2, 2, 'FD');

  let rightY = blockY + 6;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(64, 64, 64);

  if ((invoice.billDiscountPaise ?? 0) > 0) {
    doc.text('Bill Discount', rightBoxX + 3, rightY);
    doc.text(`-${formatPdfInr(invoice.billDiscountPaise ?? 0)}`, rightBoxX + halfW - 3, rightY, {
      align: 'right',
    });
    rightY += 5;
  }
  if ((invoice.shippingPaise ?? 0) > 0) {
    doc.text(invoice.shippingLabel || 'Shipping Charges', rightBoxX + 3, rightY);
    doc.text(formatPdfInr(invoice.shippingPaise ?? 0), rightBoxX + halfW - 3, rightY, {
      align: 'right',
    });
    rightY += 5;
  }
  if ((invoice.extraCharges ?? []).length > 0) {
    for (const c of invoice.extraCharges ?? []) {
      doc.text(c.label, rightBoxX + 3, rightY);
      doc.text(formatPdfInr(c.amountPaise), rightBoxX + halfW - 3, rightY, {
        align: 'right',
      });
      rightY += 5;
    }
  } else if ((invoice.otherChargesPaise ?? 0) > 0) {
    doc.text('Other Charges', rightBoxX + 3, rightY);
    doc.text(formatPdfInr(invoice.otherChargesPaise ?? 0), rightBoxX + halfW - 3, rightY, {
      align: 'right',
    });
    rightY += 5;
  }
  doc.text('Round-Off', rightBoxX + 3, rightY);
  doc.text(formatPdfInr(invoice.roundOffPaise, true), rightBoxX + halfW - 3, rightY, {
    align: 'right',
  });

  // Grand total strip
  const gtY = Math.max(blockY + 21, rightY + 2);
  doc.setFillColor(...accentRgb);
  doc.rect(rightBoxX + 2, gtY, halfW - 4, 8, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text('GRAND TOTAL', rightBoxX + 4, gtY + 5.5);
  doc.text(formatPdfInr(invoice.grandTotalPaise), rightBoxX + halfW - 4, gtY + 5.5, {
    align: 'right',
  });

  if (invoice.invoiceType !== 'ESTIMATE') {
    doc.setFontSize(8.5);
    doc.setTextColor(23, 23, 23);
    doc.text(invoice.invoiceType === 'PURCHASE' ? 'Paid' : 'Received', rightBoxX + 3, gtY + 13.5);
    doc.text(formatPdfInr(invoice.paidPaise), rightBoxX + halfW - 3, gtY + 13.5, {
      align: 'right',
    });

    doc.setTextColor(invoice.balanceDuePaise > 0 ? 185 : 4, invoice.balanceDuePaise > 0 ? 28 : 120, 28);
    doc.text('Balance Due', rightBoxX + 3, gtY + 19);
    doc.text(formatPdfInr(invoice.balanceDuePaise), rightBoxX + halfW - 3, gtY + 19, {
      align: 'right',
    });
  }

  // Notes, UPI QR, & Signatures row
  let sigY = blockY + summaryCardHeight + 5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  const noteLines = invoice.notes
    ? (doc.splitTextToSize(`Notes: ${invoice.notes}`, pageWidth - margin * 2 - 36) as string[])
    : [];
  const notesBlockHeight = noteLines.length > 0 ? Math.max(7, noteLines.length * 4 + 3) : 0;
  if (sigY + notesBlockHeight + 28 > pageHeight - 12) {
    doc.addPage();
    sigY = margin;
  }

  if (noteLines.length > 0) {
    doc.setTextColor(64, 64, 64);
    doc.text(noteLines, margin, sigY);
    sigY += notesBlockHeight;
  }

  // Signatures boxes + optional QR code
  const sigBoxW = options.qrPngDataUrl ? 56 : halfW;
  doc.setDrawColor(229, 229, 229);
  doc.rect(margin, sigY, sigBoxW, 24);
  doc.rect(margin + sigBoxW + 4, sigY, sigBoxW, 24);

  if (invoice.sellerSnapshot.signatureDataUrl?.startsWith('data:image/')) {
    try {
      doc.addImage(
        invoice.sellerSnapshot.signatureDataUrl,
        detectImageFormat(invoice.sellerSnapshot.signatureDataUrl),
        margin + 6,
        sigY + 2,
        sigBoxW - 12,
        14
      );
    } catch {
      // Ignore signature draw errors
    }
  }
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(82, 82, 82);
  doc.text('Authorized Signature', margin + sigBoxW / 2, sigY + 21, { align: 'center' });

  if (invoice.customerSignatureDataUrl?.startsWith('data:image/')) {
    try {
      doc.addImage(
        invoice.customerSignatureDataUrl,
        detectImageFormat(invoice.customerSignatureDataUrl),
        margin + sigBoxW + 10,
        sigY + 2,
        sigBoxW - 12,
        14
      );
    } catch {
      // Ignore signature draw errors
    }
  }
  doc.text('Customer Signature', margin + sigBoxW + 4 + sigBoxW / 2, sigY + 21, {
    align: 'center',
  });

  if (options.qrPngDataUrl) {
    try {
      const qrSize = 22;
      const qrX = pageWidth - margin - qrSize;
      doc.addImage(options.qrPngDataUrl, 'PNG', qrX, sigY, qrSize, qrSize);
      doc.setFontSize(7);
      doc.text('Scan to Pay (UPI)', qrX + qrSize / 2, sigY + qrSize + 3, { align: 'center' });
    } catch {
      // Ignore QR embed failure
    }
  }

  // Footer
  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i += 1) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(115, 115, 115);
    if (options.showTermsOnPrint && options.invoiceFooterNote) {
      doc.text(options.invoiceFooterNote, margin, pageHeight - 7, { maxWidth: 145 });
    }
    doc.text(`Page ${i} of ${totalPages}`, pageWidth - margin, pageHeight - 7, { align: 'right' });
  }

  const safeNum = invoice.invoiceNumber.replace(/[^a-zA-Z0-9-_]+/g, '-');
  const filename = `${safeNum}.pdf`;
  doc.save(filename);
  return filename;
}
