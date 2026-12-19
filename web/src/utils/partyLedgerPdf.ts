import type { BusinessProfileDto } from '@mybill/shared';
import type { PartyRecord } from '../store/posStore';

export interface PartyLedgerEntryDto {
  _id: string;
  refType: string;
  refNumber: string;
  debitPaise: number;
  creditPaise: number;
  balanceAfterPaise: number;
  note: string;
  createdAt: string;
}

export interface PartyLedgerSummaryDto {
  openingBalancePaise: number;
  totalDebitPaise: number;
  totalCreditPaise: number;
  closingBalancePaise: number;
  from: string | null;
  to: string | null;
}

export interface PartyLedgerPdfParams {
  party: PartyRecord;
  entries: PartyLedgerEntryDto[];
  summary: PartyLedgerSummaryDto;
  profile?: BusinessProfileDto;
  from?: string;
  to?: string;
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

function formatDateLabel(isoDate: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!m) return isoDate;
  return `${m[3]}/${m[2]}/${m[1]}`;
}

function formatPeriodText(from?: string, to?: string): string {
  if (from && to) return `${formatDateLabel(from)} to ${formatDateLabel(to)}`;
  if (from) return `From ${formatDateLabel(from)}`;
  if (to) return `Up to ${formatDateLabel(to)}`;
  return 'All Dates';
}

function buildFilename(partyName: string, from?: string, to?: string): string {
  const slug =
    partyName
      .trim()
      .replace(/[^a-zA-Z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'Party';
  const rangeSlug =
    from && to ? `${from}-to-${to}` : from ? `from-${from}` : to ? `upto-${to}` : 'all-dates';
  return `${slug}-Ledger-${rangeSlug}.pdf`;
}

function detectImageFormat(dataUrl: string): 'PNG' | 'JPEG' | 'WEBP' {
  if (dataUrl.startsWith('data:image/jpeg') || dataUrl.startsWith('data:image/jpg')) return 'JPEG';
  if (dataUrl.startsWith('data:image/webp')) return 'WEBP';
  return 'PNG';
}

/** Generates and downloads a date-filtered Party Ledger PDF statement. */
export async function downloadPartyLedgerPdf({
  party,
  entries,
  summary,
  profile,
  from,
  to,
}: PartyLedgerPdfParams): Promise<string> {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ]);
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 12;

  // Crimson header bar
  doc.setFillColor(220, 38, 38);
  doc.rect(0, 0, pageWidth, 24, 'F');

  let leftTextX = margin;
  if (profile?.logoDataUrl?.startsWith('data:image/')) {
    try {
      doc.setFillColor(255, 255, 255);
      doc.roundedRect(margin, 4, 16, 16, 2, 2, 'F');
      doc.addImage(profile.logoDataUrl, detectImageFormat(profile.logoDataUrl), margin + 1, 5, 14, 14);
      leftTextX = margin + 20;
    } catch {
      // Ignore unsupported logo format and proceed with text header
    }
  }

  const businessTitle = profile?.tradeName || profile?.legalName || 'MyBill Cloud GST POS';
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text(businessTitle, leftTextX, 10.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  const subParts = [
    profile?.gstin ? `GSTIN: ${profile.gstin}` : '',
    profile?.phone ? `Ph: ${profile.phone}` : '',
  ].filter(Boolean);
  if (subParts.length > 0) {
    doc.text(subParts.join('  |  '), leftTextX, 16);
  }
  if (profile?.address) {
    doc.text(profile.address, leftTextX, 20.5, { maxWidth: 105 });
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text('PARTY LEDGER STATEMENT', pageWidth - margin, 10.5, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(`Period: ${formatPeriodText(from, to)}`, pageWidth - margin, 16, { align: 'right' });
  doc.text(`Generated: ${new Date().toLocaleDateString('en-IN')}`, pageWidth - margin, 20.5, {
    align: 'right',
  });

  // Party details & Summary box
  let y = 30;
  doc.setTextColor(23, 23, 23);
  doc.setDrawColor(254, 202, 202);
  doc.setFillColor(254, 242, 242);
  doc.roundedRect(margin, y, pageWidth - margin * 2, 24, 2, 2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text(`${party.name} (${party.type})`, margin + 3, y + 6);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  const partyContact = [
    party.phone ? `Phone: ${party.phone}` : '',
    party.gstin ? `GSTIN: ${party.gstin}` : '',
  ]
    .filter(Boolean)
    .join('  |  ');
  doc.text(partyContact || 'No phone / GSTIN recorded', margin + 3, y + 12);
  if (party.address) {
    doc.text(party.address, margin + 3, y + 17.5, { maxWidth: 96 });
  }

  const summaryX = pageWidth - margin - 3;
  doc.setFont('helvetica', 'normal');
  doc.text(`Opening Balance: ${formatPdfInr(summary.openingBalancePaise, true)}`, summaryX, y + 6, {
    align: 'right',
  });
  doc.text(`Total Debit (+): ${formatPdfInr(summary.totalDebitPaise)}`, summaryX, y + 11.5, {
    align: 'right',
  });
  doc.text(`Total Credit (-): ${formatPdfInr(summary.totalCreditPaise)}`, summaryX, y + 17, {
    align: 'right',
  });
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(185, 28, 28);
  doc.text(`Closing Balance: ${formatPdfInr(summary.closingBalancePaise, true)}`, summaryX, y + 22, {
    align: 'right',
  });

  y += 29;

  // Render rows chronologically (oldest to newest) so running balance reads top to bottom
  const chronological = [...entries].sort(
    (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
  );
  const bodyRows: string[][] = [
    [
      from ? formatDateLabel(from) : 'Start',
      'OPENING B/F',
      '-',
      from ? 'Balance brought forward before period start' : 'Opening balance',
      '-',
      '-',
      formatPdfInr(summary.openingBalancePaise, true),
    ],
  ];

  if (chronological.length === 0) {
    bodyRows.push(['-', '-', '-', 'No ledger transactions found in selected date range.', '-', '-', '-']);
  } else {
    for (const row of chronological) {
      const dt = new Date(row.createdAt);
      const dateText = `${dt.toLocaleDateString('en-IN')} ${dt.toLocaleTimeString('en-IN', {
        hour: '2-digit',
        minute: '2-digit',
      })}`;
      bodyRows.push([
        dateText,
        row.refType,
        row.refNumber || '-',
        row.note || '-',
        row.debitPaise > 0 ? formatPdfInr(row.debitPaise) : '-',
        row.creditPaise > 0 ? formatPdfInr(row.creditPaise) : '-',
        formatPdfInr(row.balanceAfterPaise, true),
      ]);
    }
  }

  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin, bottom: 16 },
    head: [['Date & Time', 'Type', 'Ref #', 'Note', 'Debit (+)', 'Credit (-)', 'Balance']],
    body: bodyRows,
    foot: [
      [
        'Period Totals / Closing C/F',
        '',
        `${chronological.length} entries`,
        '',
        formatPdfInr(summary.totalDebitPaise),
        formatPdfInr(summary.totalCreditPaise),
        formatPdfInr(summary.closingBalancePaise, true),
      ],
    ],
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 8,
      cellPadding: 2.2,
      textColor: [38, 38, 38],
      lineColor: [229, 229, 229],
      lineWidth: 0.2,
      overflow: 'linebreak',
    },
    headStyles: {
      fillColor: [220, 38, 38],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
    },
    footStyles: {
      fillColor: [254, 242, 242],
      textColor: [185, 28, 28],
      fontStyle: 'bold',
    },
    alternateRowStyles: {
      fillColor: [255, 250, 250],
    },
    columnStyles: {
      0: { cellWidth: 28 },
      1: { cellWidth: 26 },
      2: { cellWidth: 22 },
      3: { cellWidth: 'auto' },
      4: { halign: 'right', cellWidth: 25 },
      5: { halign: 'right', cellWidth: 25 },
      6: { halign: 'right', cellWidth: 27, fontStyle: 'bold' },
    },
  });

  // Footer page numbering across all pages
  const totalPages = doc.getNumberOfPages();
  const pageHeight = doc.internal.pageSize.getHeight();
  for (let i = 1; i <= totalPages; i += 1) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(115, 115, 115);
    doc.text(`${businessTitle} — Party Ledger Statement (+ve Receivable / -ve Payable)`, margin, pageHeight - 7);
    doc.text(`Page ${i} of ${totalPages}`, pageWidth - margin, pageHeight - 7, { align: 'right' });
  }

  const filename = buildFilename(party.name, from, to);
  doc.save(filename);
  return filename;
}
