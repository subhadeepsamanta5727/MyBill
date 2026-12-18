import React from 'react';
import {
  ActivityIndicator,
  Modal,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import QRCode from 'react-native-qrcode-svg';
import { Check, X } from 'lucide-react-native';
import { buildUpiUri, formatINR } from '../shared';
import { theme } from '../theme';

export interface UpiQrPopupProps {
  visible: boolean;
  onClose: () => void;
  onConfirm?: () => void;
  confirmLabel?: string;
  confirmBusy?: boolean;
  upiId?: string;
  payeeName?: string;
  tradeName?: string;
  amountPaise: number;
  referenceLabel: string;
  note?: string;
  /**
   * Set false when rendering inside an already-open React Native <Modal>
   * (such as PaymentsScreen) so an absolute overlay sits cleanly on top
   * without nesting native <Modal> instances.
   */
  asModal?: boolean;
}

export function UpiQrPopup({
  visible,
  onClose,
  onConfirm,
  confirmLabel = 'Done • Save',
  confirmBusy = false,
  upiId,
  payeeName,
  tradeName,
  amountPaise,
  referenceLabel,
  note,
  asModal = true,
}: UpiQrPopupProps) {
  const insets = useSafeAreaInsets();
  if (!visible) return null;

  const cleanUpiId = upiId?.trim() ?? '';
  const hasAmount = amountPaise > 0;

  const card = (
    <View style={[styles.overlay, { paddingTop: Math.max(insets.top, 18), paddingBottom: Math.max(insets.bottom, 18) }]}>
      <View style={styles.card}>
        <View style={styles.head}>
          <View style={{ flex: 1 }}>
            <Text style={styles.title}>Scan & Pay via UPI</Text>
            <Text style={styles.sub}>
              {tradeName?.trim() || 'MyBill'} • {referenceLabel}
            </Text>
          </View>
          <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
            <X size={20} color={theme.colors.text} />
          </TouchableOpacity>
        </View>

        <Text style={styles.amount}>{formatINR(Math.max(0, amountPaise))}</Text>

        {cleanUpiId && hasAmount ? (
          <View style={styles.qrWrap}>
            <QRCode
              value={buildUpiUri({
                upiId: cleanUpiId,
                payeeName: payeeName?.trim() || tradeName?.trim() || 'MyBill',
                amountPaise,
                invoiceNumber: referenceLabel,
                note: note?.trim() || undefined,
              })}
              size={200}
            />
            <Text style={styles.upiText}>{cleanUpiId}</Text>
          </View>
        ) : !cleanUpiId ? (
          <View style={styles.noticeBox}>
            <Text style={styles.noticeText}>
              UPI ID is not configured in Business Settings.
            </Text>
          </View>
        ) : (
          <View style={styles.noticeBox}>
            <Text style={styles.noticeText}>
              Enter an amount above ₹0.00 to generate the exact UPI QR code.
            </Text>
          </View>
        )}

        <View style={styles.actionsRow}>
          <TouchableOpacity onPress={onClose} style={styles.backBtn}>
            <Text style={styles.backText}>Back</Text>
          </TouchableOpacity>
          {onConfirm && (
            <TouchableOpacity
              onPress={onConfirm}
              disabled={confirmBusy}
              style={[styles.confirmBtn, confirmBusy && { opacity: 0.6 }]}
            >
              {confirmBusy ? (
                <ActivityIndicator color="#fff" size="small" />
              ) : (
                <>
                  <Check size={16} color="#fff" />
                  <Text style={styles.confirmText}>{confirmLabel}</Text>
                </>
              )}
            </TouchableOpacity>
          )}
        </View>
      </View>
    </View>
  );

  if (!asModal) {
    return card;
  }

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      {card}
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0,0,0,0.65)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 18,
    zIndex: 50,
  },
  card: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: '#fff',
    borderRadius: 20,
    padding: 18,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  head: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  title: { fontSize: 18, fontWeight: '900', color: theme.colors.text },
  sub: { fontSize: 12, color: theme.colors.textMuted },
  closeBtn: {
    padding: 6,
    borderRadius: 999,
    backgroundColor: theme.colors.primarySoft,
  },
  amount: {
    fontSize: 28,
    fontWeight: '900',
    color: theme.colors.primary,
    textAlign: 'center',
    marginVertical: 8,
  },
  qrWrap: {
    alignItems: 'center',
    paddingVertical: 14,
    paddingHorizontal: 12,
    borderRadius: 14,
    backgroundColor: '#fef2f2',
    borderWidth: 1,
    borderColor: theme.colors.border,
    gap: 10,
  },
  upiText: { fontSize: 13, fontWeight: '800', color: theme.colors.text },
  noticeBox: {
    padding: 14,
    borderRadius: 12,
    backgroundColor: '#fef2f2',
    borderWidth: 1,
    borderColor: theme.colors.border,
    marginVertical: 6,
  },
  noticeText: {
    fontSize: 13,
    fontWeight: '700',
    color: theme.colors.danger,
    textAlign: 'center',
  },
  actionsRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 14,
  },
  backBtn: {
    flex: 1,
    height: 46,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: theme.colors.borderMuted,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#fff',
  },
  backText: { fontSize: 14, fontWeight: '800', color: theme.colors.text },
  confirmBtn: {
    flex: 1.5,
    height: 46,
    borderRadius: 12,
    backgroundColor: '#059669',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  confirmText: { fontSize: 14, fontWeight: '900', color: '#fff' },
});
