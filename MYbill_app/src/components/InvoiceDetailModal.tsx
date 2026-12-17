import React, { useState } from 'react';
import {
  Alert,
  Image,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useMutation } from '@tanstack/react-query';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import QRCode from 'react-native-qrcode-svg';
import { Printer, QrCode, Share2, X } from 'lucide-react-native';
import { apiFetch, queryClient } from '../api/client';
import { buildUpiUri, formatINR } from '../shared';
import { theme } from '../theme';
import type { BusinessProfileDto, InvoiceRecord } from '../types/api';
import { formatShortDate } from '../utils/datePresets';
import { UpiQrPopup } from './UpiQrPopup';

interface Props {
  visible: boolean;
  invoice: InvoiceRecord | null;
  profile?: BusinessProfileDto;
  onClose: () => void;
  onInvoiceUpdated?: (invoice: InvoiceRecord) => void;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function buildPrintHtml(invoice: InvoiceRecord, profile?: BusinessProfileDto): string {
  const accent = profile?.invoiceColor ?? '#dc2626';
  const showBillGst = invoice.gstEnabled !== false && !invoice.isQuickSale;
  const rows = invoice.lines
    .map(
      (line, idx) => `
      <tr>
        <td>${idx + 1}</td>
        <td>${escapeHtml(line.itemName)}${line.serialNumber ? `<br/><strong>S/N: ${escapeHtml(line.serialNumber)}</strong>` : ''}${line.hsnCode ? `<br/><small>HSN: ${escapeHtml(line.hsnCode)}</small>` : ''}</td>
        <td style="text-align:right">${line.enteredQty} ${escapeHtml(line.unitLabel)}</td>
        <td style="text-align:right">${formatINR(line.unitPricePaise)}</td>
        <td style="text-align:right">${formatINR(line.lineTotalPaise)}</td>
      </tr>`
    )
    .join('');

  return `
    <html>
      <head>
        <meta name="viewport" content="width=device-width, initial-scale=1.0" />
        <style>
          body { font-family: Arial, sans-serif; padding: 18px; color: #111827; font-size: 12px; }
          .head { border-bottom: 2px solid ${accent}; padding-bottom: 10px; margin-bottom: 12px; }
          .brand { font-size: 18px; font-weight: bold; color: ${accent}; }
          .meta { display: flex; justify-content: space-between; margin-bottom: 12px; }
          table { width: 100%; border-collapse: collapse; margin-top: 8px; }
          th { background: ${accent}; color: #fff; text-align: left; padding: 6px; font-size: 11px; }
          td { border-bottom: 1px solid #e5e7eb; padding: 6px; }
          .totals { margin-top: 14px; text-align: right; }
          .grand { font-size: 16px; font-weight: bold; color: ${accent}; }
        </style>
      </head>
      <body>
        <div class="head">
          <div class="brand">${escapeHtml(profile?.tradeName ?? 'MyBill')}</div>
          <div>${escapeHtml(profile?.address ?? '')}</div>
          <div>${profile?.gstin ? `GSTIN: ${escapeHtml(profile.gstin)} | ` : ''}${escapeHtml(profile?.phone ?? '')}</div>
        </div>
        <div class="meta">
          <div>
            <strong>${escapeHtml(invoice.invoiceType)}</strong>: ${escapeHtml(invoice.invoiceNumber)}<br/>
            Date: ${escapeHtml(formatShortDate(invoice.invoiceDate))}
            ${invoice.challanNumber ? `<br/>Challan No: ${escapeHtml(invoice.challanNumber)}` : ''}
          </div>
          <div style="text-align:right">
            <strong>Party:</strong> ${escapeHtml(invoice.customerSnapshot.name)}<br/>
            Status: ${escapeHtml(invoice.paymentStatus)} (${escapeHtml(invoice.paymentMode)})
          </div>
        </div>
        <table>
          <thead>
            <tr>
              <th>#</th>
              <th>Item</th>
              <th style="text-align:right">Qty</th>
              <th style="text-align:right">Rate</th>
              <th style="text-align:right">Amount</th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
        <div class="totals">
          ${showBillGst ? `<div>Taxable: ${formatINR(invoice.subTotalTaxablePaise)}</div>` : ''}
          ${showBillGst ? `<div>Total Tax: ${formatINR(invoice.totalTaxPaise)}</div>` : ''}
          ${invoice.billDiscountPaise > 0 ? `<div>Discount: -${formatINR(invoice.billDiscountPaise)}</div>` : ''}
          ${invoice.shippingPaise > 0 ? `<div>${escapeHtml(invoice.shippingLabel || 'Shipping Charges')}: +${formatINR(invoice.shippingPaise)}</div>` : ''}
          ${
            (invoice.extraCharges ?? []).length > 0
              ? (invoice.extraCharges ?? [])
                  .map(
                    (c) =>
                      `<div>${escapeHtml(c.label)}: +${formatINR(c.amountPaise)}</div>`
                  )
                  .join('')
              : invoice.otherChargesPaise > 0
                ? `<div>Other Charges: +${formatINR(invoice.otherChargesPaise)}</div>`
                : ''
          }
          <div class="grand">Grand Total: ${formatINR(invoice.grandTotalPaise)}</div>
          <div>Paid: ${formatINR(invoice.paidPaise)} | Balance Due: ${formatINR(invoice.balanceDuePaise)}</div>
        </div>
        ${
          profile?.showTermsOnPrint && profile?.invoiceFooterNote
            ? `<p style="margin-top:16px;color:#4b5563;font-size:11px;"><strong>Terms:</strong> ${escapeHtml(profile.invoiceFooterNote)}</p>`
            : ''
        }
      </body>
    </html>`;
}

export function InvoiceDetailModal({
  visible,
  invoice,
  profile,
  onClose,
  onInvoiceUpdated,
}: Props) {
  const [collectQrOpen, setCollectQrOpen] = useState(false);

  const settleUpiMutation = useMutation({
    mutationFn: async () => {
      if (!invoice || invoice.balanceDuePaise <= 0) {
        throw new Error('No balance due to collect');
      }
      await apiFetch('/api/payments', {
        method: 'POST',
        body: JSON.stringify({
          direction: 'IN',
          partyId: invoice.partyId,
          amountPaise: invoice.balanceDuePaise,
          discountPaise: 0,
          mode: 'UPI',
          referenceNo: `UPI-${invoice.invoiceNumber}`,
          notes: `UPI payment collected for ${invoice.invoiceNumber}`,
          allocations: [
            {
              invoiceId: invoice._id,
              allocatedPaise: invoice.balanceDuePaise,
            },
          ],
        }),
      });
      return apiFetch<InvoiceRecord>(`/api/invoices/${invoice._id}`);
    },
    onSuccess: (updated) => {
      setCollectQrOpen(false);
      onInvoiceUpdated?.(updated);
      void queryClient.invalidateQueries({ queryKey: ['invoices'] });
      void queryClient.invalidateQueries({ queryKey: ['payments-all'] });
      void queryClient.invalidateQueries({ queryKey: ['parties-all'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      Alert.alert('Payment Recorded', `${updated.invoiceNumber} marked Paid via UPI.`);
    },
    onError: (err) => {
      Alert.alert(
        'UPI Settlement Error',
        err instanceof Error ? err.message : 'Unable to record UPI payment'
      );
    },
  });

  if (!invoice) return null;

  const canCollectUpi =
    !invoice.isQuickSale &&
    invoice.invoiceType === 'SALE' &&
    invoice.paymentStatus !== 'PAID' &&
    invoice.balanceDuePaise > 0;

  const showUpiQr =
    canCollectUpi &&
    Boolean(profile?.upiId) &&
    (profile?.showQrOnPrint ?? true) &&
    invoice.grandTotalPaise > 0;

  const upiUri = showUpiQr
    ? buildUpiUri({
        upiId: profile!.upiId,
        payeeName: profile?.upiPayeeName || profile?.tradeName || 'MyBill',
        amountPaise: invoice.balanceDuePaise > 0 ? invoice.balanceDuePaise : invoice.grandTotalPaise,
        invoiceNumber: invoice.invoiceNumber,
      })
    : '';

  const accent = profile?.invoiceColor ?? theme.colors.primary;

  async function handlePrint() {
    if (!invoice) return;
    try {
      await Print.printAsync({ html: buildPrintHtml(invoice, profile) });
    } catch (err) {
      Alert.alert('Print Error', err instanceof Error ? err.message : 'Unable to open print dialog');
    }
  }

  async function handleSharePdf() {
    if (!invoice) return;
    try {
      const { uri } = await Print.printToFileAsync({ html: buildPrintHtml(invoice, profile) });
      const canShare = await Sharing.isAvailableAsync();
      if (canShare) {
        await Sharing.shareAsync(uri, { mimeType: 'application/pdf', dialogTitle: invoice.invoiceNumber });
      } else {
        Alert.alert('PDF Saved', `Saved to ${uri}`);
      }
    } catch (err) {
      Alert.alert('Share Error', err instanceof Error ? err.message : 'Unable to generate PDF');
    }
  }

  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent
      onRequestClose={() => {
        setCollectQrOpen(false);
        onClose();
      }}
    >
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={[styles.header, { borderBottomColor: accent }]}>
            <View>
              <Text style={[styles.docTitle, { color: accent }]}>{invoice.invoiceNumber}</Text>
              <Text style={styles.docSub}>
                {invoice.invoiceType} • {formatShortDate(invoice.invoiceDate)}
              </Text>
            </View>
            <TouchableOpacity
              onPress={() => {
                setCollectQrOpen(false);
                onClose();
              }}
              style={styles.closeBtn}
            >
              <X size={20} color={theme.colors.text} />
            </TouchableOpacity>
          </View>

          <ScrollView style={styles.body} showsVerticalScrollIndicator={false}>
            <View style={styles.partyBox}>
              <Text style={styles.partyName}>{invoice.customerSnapshot.name}</Text>
              {Boolean(invoice.challanNumber) && (
                <Text style={styles.metaText}>Challan No: {invoice.challanNumber}</Text>
              )}
              <Text style={styles.metaText}>
                Status: {invoice.paymentStatus} • Mode: {invoice.paymentMode}
              </Text>
            </View>

            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Items ({invoice.lines.length})</Text>
              {invoice.lines.map((line, i) => (
                <View key={`${line.itemId}-${i}`} style={styles.lineRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.lineName}>{line.itemName}</Text>
                    {Boolean(line.serialNumber) && (
                      <Text style={styles.serialBold}>S/N: {line.serialNumber}</Text>
                    )}
                    <Text style={styles.lineSub}>
                      {invoice.isQuickSale
                        ? `${line.enteredQty} × ${formatINR(line.unitPricePaise)}`
                        : `${line.enteredQty} ${line.unitLabel} × ${formatINR(line.unitPricePaise)}`}
                      {invoice.gstEnabled !== false && line.gstRate > 0 ? ` • GST ${line.gstRate}%` : ''}
                    </Text>
                  </View>
                  <Text style={styles.lineAmt}>{formatINR(line.lineTotalPaise)}</Text>
                </View>
              ))}
            </View>

            <View style={styles.summaryBox}>
              {invoice.gstEnabled !== false && !invoice.isQuickSale && (
                <>
                  <View style={styles.sumRow}>
                    <Text style={styles.sumLabel}>Taxable</Text>
                    <Text style={styles.sumVal}>{formatINR(invoice.subTotalTaxablePaise)}</Text>
                  </View>
                  <View style={styles.sumRow}>
                    <Text style={styles.sumLabel}>GST Tax</Text>
                    <Text style={styles.sumVal}>{formatINR(invoice.totalTaxPaise)}</Text>
                  </View>
                </>
              )}
              {invoice.billDiscountPaise > 0 && (
                <View style={styles.sumRow}>
                  <Text style={styles.sumLabel}>Discount</Text>
                  <Text style={styles.sumVal}>-{formatINR(invoice.billDiscountPaise)}</Text>
                </View>
              )}
              {invoice.shippingPaise > 0 && (
                <View style={styles.sumRow}>
                  <Text style={styles.sumLabel}>
                    {invoice.shippingLabel || 'Shipping Charges'}
                  </Text>
                  <Text style={styles.sumVal}>+{formatINR(invoice.shippingPaise)}</Text>
                </View>
              )}
              {(invoice.extraCharges ?? []).length > 0
                ? (invoice.extraCharges ?? []).map((c, idx) => (
                    <View key={`${c.label}-${idx}`} style={styles.sumRow}>
                      <Text style={styles.sumLabel}>{c.label}</Text>
                      <Text style={styles.sumVal}>+{formatINR(c.amountPaise)}</Text>
                    </View>
                  ))
                : invoice.otherChargesPaise > 0 && (
                    <View style={styles.sumRow}>
                      <Text style={styles.sumLabel}>Other Charges</Text>
                      <Text style={styles.sumVal}>+{formatINR(invoice.otherChargesPaise)}</Text>
                    </View>
                  )}
              <View style={[styles.sumRow, styles.grandRow]}>
                <Text style={[styles.grandLabel, { color: accent }]}>Grand Total</Text>
                <Text style={[styles.grandVal, { color: accent }]}>
                  {formatINR(invoice.grandTotalPaise)}
                </Text>
              </View>
              <View style={styles.sumRow}>
                <Text style={styles.sumLabel}>Paid</Text>
                <Text style={[styles.sumVal, { color: theme.colors.success }]}>
                  {formatINR(invoice.paidPaise)}
                </Text>
              </View>
              <View style={styles.sumRow}>
                <Text style={styles.sumLabel}>Balance Due</Text>
                <Text
                  style={[
                    styles.sumVal,
                    { color: invoice.balanceDuePaise > 0 ? theme.colors.danger : theme.colors.text },
                  ]}
                >
                  {formatINR(invoice.balanceDuePaise)}
                </Text>
              </View>
            </View>

            {invoice.billImageUrl ? (
              <View style={styles.photoBox}>
                <Text style={styles.sectionTitle}>Supplier Bill Photo</Text>
                <Image
                  source={{ uri: invoice.billImageUrl }}
                  style={styles.billPhoto}
                  resizeMode="contain"
                />
              </View>
            ) : null}

            {showUpiQr && upiUri ? (
              <TouchableOpacity
                onPress={() => setCollectQrOpen(true)}
                activeOpacity={0.85}
                style={styles.qrBox}
              >
                <QRCode value={upiUri} size={132} />
                <Text style={styles.qrTitle}>Scan to Pay via UPI (Tap to Collect)</Text>
                <Text style={styles.qrSub}>{profile?.upiId}</Text>
              </TouchableOpacity>
            ) : canCollectUpi ? (
              <TouchableOpacity
                onPress={() => setCollectQrOpen(true)}
                style={[styles.qrBox, { borderStyle: 'dashed' }]}
              >
                <QrCode size={22} color={theme.colors.primary} />
                <Text style={styles.qrTitle}>Collect Balance via UPI QR</Text>
              </TouchableOpacity>
            ) : null}
          </ScrollView>

          <View style={styles.actions}>
            {canCollectUpi && (
              <TouchableOpacity
                onPress={() => setCollectQrOpen(true)}
                style={[styles.actionBtn, styles.outlineBtn]}
              >
                <QrCode size={16} color={theme.colors.primary} />
                <Text style={styles.outlineBtnText}>UPI QR</Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity onPress={handlePrint} style={[styles.actionBtn, styles.outlineBtn]}>
              <Printer size={16} color={theme.colors.primary} />
              <Text style={styles.outlineBtnText}>Print</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={handleSharePdf}
              style={[styles.actionBtn, { backgroundColor: accent }]}
            >
              <Share2 size={16} color="#fff" />
              <Text style={styles.primaryBtnText}>Share PDF</Text>
            </TouchableOpacity>
          </View>
        </View>
        <UpiQrPopup
          asModal={false}
          visible={collectQrOpen && canCollectUpi}
          onClose={() => setCollectQrOpen(false)}
          upiId={profile?.upiId}
          payeeName={profile?.upiPayeeName}
          tradeName={profile?.tradeName}
          amountPaise={invoice.balanceDuePaise}
          referenceLabel={invoice.invoiceNumber}
          note={`Bill ${invoice.invoiceNumber}`}
          onConfirm={() => settleUpiMutation.mutate()}
          confirmLabel="Done • Mark Paid"
          confirmBusy={settleUpiMutation.isPending}
        />
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: '#fff',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    maxHeight: '88%',
    paddingBottom: 16,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 16,
    borderBottomWidth: 2,
  },
  docTitle: { fontSize: 18, fontWeight: '800' },
  docSub: { fontSize: 12, color: theme.colors.textMuted, marginTop: 2 },
  closeBtn: { padding: 6, borderRadius: 999, backgroundColor: '#f3f4f6' },
  body: { paddingHorizontal: 16, paddingTop: 12 },
  partyBox: {
    backgroundColor: theme.colors.primarySoft,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  partyName: { fontSize: 15, fontWeight: '700', color: theme.colors.text },
  metaText: { fontSize: 12, color: theme.colors.textMuted, marginTop: 3 },
  section: { marginTop: 14 },
  sectionTitle: { fontSize: 13, fontWeight: '700', color: theme.colors.textMuted, marginBottom: 6 },
  lineRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#f3f4f6',
  },
  lineName: { fontSize: 14, fontWeight: '600', color: theme.colors.text },
  serialBold: { fontSize: 12, fontWeight: '800', color: theme.colors.text, marginTop: 2 },
  lineSub: { fontSize: 12, color: theme.colors.textMuted, marginTop: 2 },
  lineAmt: { fontSize: 14, fontWeight: '700', color: theme.colors.text },
  summaryBox: {
    marginTop: 14,
    padding: 12,
    borderRadius: 12,
    backgroundColor: '#f9fafb',
    gap: 6,
  },
  sumRow: { flexDirection: 'row', justifyContent: 'space-between' },
  sumLabel: { fontSize: 13, color: theme.colors.textMuted },
  sumVal: { fontSize: 13, fontWeight: '700', color: theme.colors.text },
  grandRow: { borderTopWidth: 1, borderTopColor: '#e5e7eb', paddingTop: 8, marginTop: 4 },
  grandLabel: { fontSize: 15, fontWeight: '800' },
  grandVal: { fontSize: 16, fontWeight: '800' },
  qrBox: {
    alignItems: 'center',
    marginTop: 14,
    marginBottom: 8,
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: '#fff',
  },
  qrTitle: { fontSize: 13, fontWeight: '700', color: theme.colors.text, marginTop: 8 },
  qrSub: { fontSize: 12, color: theme.colors.textMuted },
  photoBox: {
    marginTop: 14,
    padding: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: '#f9fafb',
  },
  billPhoto: {
    width: '100%',
    height: 220,
    borderRadius: 8,
    backgroundColor: '#fff',
  },
  actions: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 16,
    paddingTop: 12,
  },
  actionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 12,
    borderRadius: 12,
  },
  outlineBtn: {
    borderWidth: 1.5,
    borderColor: theme.colors.primary,
    backgroundColor: '#fff',
  },
  outlineBtnText: { color: theme.colors.primary, fontWeight: '700', fontSize: 14 },
  primaryBtnText: { color: '#fff', fontWeight: '700', fontSize: 14 },
});
