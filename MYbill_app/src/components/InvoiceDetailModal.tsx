import React, { useEffect, useState } from 'react';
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
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useMutation } from '@tanstack/react-query';
import { MessageCircle, Printer, QrCode, Share2, X } from 'lucide-react-native';
import { apiFetch, queryClient } from '../api/client';
import { buildUpiUri, formatINR, type PrintFormat } from '../shared';
import { theme } from '../theme';
import type { BusinessProfileDto, InvoiceRecord } from '../types/api';
import { formatShortDate } from '../utils/datePresets';
import { buildInvoicePrintDocument } from '../utils/invoicePrintHtml';
import { printPdfHtml, sharePdfFile } from '../utils/pdfShare';
import { InvoicePreviewCard } from './InvoicePreviewCard';
import { UpiQrPopup } from './UpiQrPopup';

interface Props {
  visible: boolean;
  invoice: InvoiceRecord | null;
  profile?: BusinessProfileDto;
  onClose: () => void;
  onInvoiceUpdated?: (invoice: InvoiceRecord) => void;
}

export function InvoiceDetailModal({
  visible,
  invoice,
  profile,
  onClose,
  onInvoiceUpdated,
}: Props) {
  const insets = useSafeAreaInsets();
  const [collectQrOpen, setCollectQrOpen] = useState(false);
  const [printFormat, setPrintFormat] = useState<PrintFormat>(profile?.defaultPrintFormat ?? 'A4');
  const [pdfBusy, setPdfBusy] = useState(false);

  useEffect(() => {
    if (profile?.defaultPrintFormat) {
      setPrintFormat(profile.defaultPrintFormat);
    }
  }, [profile?.defaultPrintFormat]);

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

  const accent = profile?.invoiceColor ?? theme.colors.primary;

  async function handlePrint() {
    if (!invoice || pdfBusy) return;
    setPdfBusy(true);
    try {
      const doc = buildInvoicePrintDocument(invoice, profile, printFormat);
      await printPdfHtml({ html: doc.html, width: doc.width, height: doc.height });
    } catch (err) {
      Alert.alert('Print Error', err instanceof Error ? err.message : 'Unable to open print dialog');
    } finally {
      setPdfBusy(false);
    }
  }

  function buildInvoiceWhatsAppUrl(): string {
    if (!invoice) return 'https://wa.me/';
    const tradeName = invoice.sellerSnapshot?.tradeName || profile?.tradeName || 'MyBill';
    const itemsText = invoice.isQuickSale
      ? invoice.lines
          .map((l) => `${l.itemName} (${l.enteredQty} x ${formatINR(l.unitPricePaise)} = ${formatINR(l.lineTotalPaise)})`)
          .join(', ')
      : invoice.lines.map((l) => `${l.itemName} x${l.enteredQty} ${l.unitLabel}`).join(', ');
    const shareUpi =
      invoice.invoiceType !== 'ESTIMATE' &&
      invoice.invoiceType !== 'PURCHASE' &&
      (invoice.sellerSnapshot?.upiId || profile?.upiId) &&
      (invoice.balanceDuePaise > 0 || invoice.grandTotalPaise > 0)
        ? buildUpiUri({
            upiId: (invoice.sellerSnapshot?.upiId || profile?.upiId)!,
            payeeName:
              invoice.sellerSnapshot?.upiPayeeName || profile?.upiPayeeName || tradeName,
            amountPaise:
              invoice.balanceDuePaise > 0 ? invoice.balanceDuePaise : invoice.grandTotalPaise,
            invoiceNumber: invoice.invoiceNumber,
          })
        : '';
    const msg =
      `*${tradeName}* (${invoice.invoiceNumber})\n` +
      `Date: ${formatShortDate(invoice.invoiceDate)}\n` +
      `Customer: ${invoice.customerSnapshot.name}\n` +
      `Items: ${itemsText}\n` +
      `Total: *${formatINR(invoice.grandTotalPaise)}*` +
      (shareUpi ? `\nPay via UPI: ${shareUpi}` : '');
    const digits = (invoice.customerSnapshot.phone ?? '').replace(/\D/g, '');
    const waTarget = digits.length === 10 ? `91${digits}` : digits.length >= 11 ? digits : '';
    return waTarget
      ? `https://wa.me/${waTarget}?text=${encodeURIComponent(msg)}`
      : `https://wa.me/?text=${encodeURIComponent(msg)}`;
  }

  async function handleSharePdf(dialogTitle?: string) {
    if (!invoice || pdfBusy) return;
    setPdfBusy(true);
    try {
      const doc = buildInvoicePrintDocument(invoice, profile, printFormat);
      await sharePdfFile({
        html: doc.html,
        width: doc.width,
        height: doc.height,
        dialogTitle: dialogTitle ?? invoice.invoiceNumber,
        fallbackWhatsAppUrl: buildInvoiceWhatsAppUrl(),
      });
    } finally {
      setPdfBusy(false);
    }
  }

  const thermalSizeLabel = profile?.thermalTheme === 'THERMAL_58MM_MINI' ? '58mm' : '80mm';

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
      <View style={[styles.backdrop, { paddingTop: Math.max(insets.top, 16) }]}>
        <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 16) }]}>
          <View style={[styles.header, { borderBottomColor: accent }]}>
            <View>
              <Text style={[styles.docTitle, { color: accent }]}>
                Print Preview — {invoice.invoiceNumber}
              </Text>
              <Text style={styles.docSub}>
                {invoice.invoiceType} • {formatShortDate(invoice.invoiceDate)} • {invoice.paymentStatus}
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

          <View style={styles.formatBar}>
            <View style={styles.formatToggle}>
              {(['A4', 'THERMAL'] as const).map((fmt) => {
                const active = printFormat === fmt;
                return (
                  <TouchableOpacity
                    key={fmt}
                    onPress={() => setPrintFormat(fmt)}
                    style={[
                      styles.formatPill,
                      active && { backgroundColor: accent, borderColor: accent },
                    ]}
                  >
                    <Text style={[styles.formatPillText, active && { color: '#fff' }]}>
                      {fmt === 'A4' ? 'Normal (A4)' : `Thermal (${thermalSizeLabel})`}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            <View
              style={[
                styles.statusBadge,
                {
                  backgroundColor:
                    invoice.paymentStatus === 'PAID'
                      ? '#d1fae5'
                      : invoice.paymentStatus === 'PARTIAL'
                        ? '#fef3c7'
                        : '#fee2e2',
                },
              ]}
            >
              <Text
                style={[
                  styles.statusBadgeText,
                  {
                    color:
                      invoice.paymentStatus === 'PAID'
                        ? '#065f46'
                        : invoice.paymentStatus === 'PARTIAL'
                          ? '#92400e'
                          : '#b91c1c',
                  },
                ]}
              >
                {invoice.paymentStatus}
              </Text>
            </View>
          </View>

          <ScrollView style={styles.body} showsVerticalScrollIndicator={false}>
            <InvoicePreviewCard
              invoice={invoice}
              profile={profile}
              format={printFormat}
              canCollectUpi={canCollectUpi}
              onPressCollectUpi={() => setCollectQrOpen(true)}
            />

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
          </ScrollView>

          <View style={styles.actions}>
            {canCollectUpi && (
              <TouchableOpacity
                onPress={() => setCollectQrOpen(true)}
                style={[styles.actionBtn, styles.outlineBtn]}
              >
                <QrCode size={15} color={theme.colors.primary} />
                <Text style={styles.outlineBtnText}>UPI QR</Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity
              onPress={() => void handleSharePdf(`Share ${invoice.invoiceNumber} PDF in WhatsApp`)}
              disabled={pdfBusy}
              style={[styles.actionBtn, styles.waBtn, pdfBusy && { opacity: 0.6 }]}
            >
              <MessageCircle size={15} color="#065f46" />
              <Text style={styles.waBtnText}>{pdfBusy ? 'PDF...' : 'WhatsApp'}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => void handlePrint()}
              disabled={pdfBusy}
              style={[styles.actionBtn, styles.outlineBtn, pdfBusy && { opacity: 0.6 }]}
            >
              <Printer size={15} color={theme.colors.primary} />
              <Text style={styles.outlineBtnText}>Print</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => void handleSharePdf(invoice.invoiceNumber)}
              disabled={pdfBusy}
              style={[styles.actionBtn, { backgroundColor: accent }, pdfBusy && { opacity: 0.6 }]}
            >
              <Share2 size={15} color="#fff" />
              <Text style={styles.primaryBtnText}>PDF</Text>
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
  body: { padding: 12, backgroundColor: '#f5f5f5' },
  sectionTitle: { fontSize: 13, fontWeight: '700', color: theme.colors.textMuted, marginBottom: 6 },
  photoBox: {
    marginTop: 12,
    marginBottom: 8,
    padding: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: '#fff',
  },
  billPhoto: {
    width: '100%',
    height: 220,
    borderRadius: 8,
    backgroundColor: '#fff',
  },
  formatBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: '#fef2f2',
    borderBottomWidth: 1,
    borderBottomColor: '#fee2e2',
  },
  formatToggle: { flexDirection: 'row', gap: 6 },
  formatPill: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: theme.colors.borderMuted,
    backgroundColor: '#fff',
  },
  formatPillText: { fontSize: 11, fontWeight: '800', color: theme.colors.text },
  statusBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999 },
  statusBadgeText: { fontSize: 10, fontWeight: '800' },
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    paddingHorizontal: 16,
    paddingTop: 10,
  },
  actionBtn: {
    flexGrow: 1,
    minWidth: 74,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 11,
    borderRadius: 12,
  },
  waBtn: {
    borderWidth: 1.5,
    borderColor: '#6ee7b7',
    backgroundColor: '#ecfdf5',
  },
  waBtnText: { fontSize: 12, fontWeight: '700', color: '#065f46' },
  outlineBtn: {
    borderWidth: 1.5,
    borderColor: theme.colors.primary,
    backgroundColor: '#fff',
  },
  outlineBtnText: { color: theme.colors.primary, fontWeight: '700', fontSize: 14 },
  primaryBtnText: { color: '#fff', fontWeight: '700', fontSize: 14 },
});
