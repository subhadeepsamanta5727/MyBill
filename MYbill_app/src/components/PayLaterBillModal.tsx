import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useMutation } from '@tanstack/react-query';
import { Receipt, X } from 'lucide-react-native';
import { apiFetch, queryClient } from '../api/client';
import { formatINR, paiseToRupeesInput, rupeesToPaise } from '../shared';
import { theme } from '../theme';
import type { InvoiceRecord, PartyRecord } from '../types/api';

const QUICK_ADD_RUPEES = [100, 500, 1000] as const;
const PAY_MODES = ['CASH', 'UPI', 'BANK_TRANSFER', 'CHEQUE'] as const;

interface Props {
  visible: boolean;
  party: PartyRecord | null;
  currentBalancePaise?: number;
  onClose: () => void;
  onSaved?: (invoice: InvoiceRecord) => void;
}

export function PayLaterBillModal({
  visible,
  party,
  currentBalancePaise,
  onClose,
  onSaved,
}: Props) {
  const insets = useSafeAreaInsets();
  const [amountText, setAmountText] = useState('');
  const [paidText, setPaidText] = useState('');
  const [paymentMode, setPaymentMode] = useState<(typeof PAY_MODES)[number]>('CASH');
  const [note, setNote] = useState('');

  useEffect(() => {
    if (!visible) return;
    setAmountText('');
    setPaidText('');
    setPaymentMode('CASH');
    setNote('');
  }, [visible, party?._id]);

  const amountPaise = Math.max(0, rupeesToPaise(amountText || '0'));
  const rawPaidPaise = Math.max(0, rupeesToPaise(paidText || '0'));
  const paidPaise = Math.min(amountPaise, rawPaidPaise);
  const balancePaise = Math.max(0, amountPaise - paidPaise);
  const baseBalancePaise = currentBalancePaise ?? party?.currentBalancePaise ?? 0;
  const isSupplierOnly = party?.type === 'SUPPLIER';

  const createPayLaterMutation = useMutation({
    mutationFn: async () => {
      if (!party) throw new Error('Customer is required');
      if (amountPaise <= 0) {
        throw new Error('Enter a valid amount greater than ₹0');
      }
      if (isSupplierOnly) {
        return apiFetch<InvoiceRecord>('/api/invoices/quick-purchase', {
          method: 'POST',
          body: JSON.stringify({
            partyId: party._id,
            totalAmountPaise: amountPaise,
            paidPaise,
            paymentMode,
            paymentRef: '',
            notes: note.trim() || `PayLater Purchase (${party.name})`,
          }),
        });
      }
      return apiFetch<InvoiceRecord>('/api/invoices/quick-sale', {
        method: 'POST',
        body: JSON.stringify({
          partyId: party._id,
          lines: [
            {
              amountPaise,
              qty: 1,
              unitPricePaise: amountPaise,
            },
          ],
          billDiscountPaise: 0,
          paidPaise,
          paymentMode,
          paymentRef: '',
          notes: note.trim() || `PayLater Quick Bill (${party.name})`,
        }),
      });
    },
    onSuccess: (created) => {
      const partyId = party?._id;
      onClose();
      void queryClient.invalidateQueries({ queryKey: ['parties-all'] });
      void queryClient.invalidateQueries({ queryKey: ['invoices'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      if (partyId) {
        void queryClient.invalidateQueries({ queryKey: ['party-ledger', partyId] });
        void queryClient.invalidateQueries({ queryKey: ['payment-open-invoices', partyId] });
      }
      onSaved?.(created);
    },
    onError: (err) => {
      Alert.alert('PayLater Error', err instanceof Error ? err.message : 'Unable to save bill');
    },
  });

  if (!party) return null;

  function addPresetAmount(addRs: number) {
    const nextPaise = amountPaise + addRs * 100;
    setAmountText(paiseToRupeesInput(nextPaise));
  }

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View
        style={[
          styles.overlay,
          {
            paddingTop: Math.max(insets.top, 16),
            paddingBottom: Math.max(insets.bottom, 16),
          },
        ]}
      >
        <View style={[styles.card, { maxHeight: '90%' }]}>
          <View style={styles.headerRow}>
            <View style={styles.titleWrap}>
              <View style={styles.iconBadge}>
                <Receipt size={16} color={theme.colors.primary} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.title}>
                  {isSupplierOnly ? 'PayLater Purchase' : 'PayLater'}
                </Text>
                <Text style={styles.sub}>
                  {party.name} • Current Bal: {formatINR(baseBalancePaise, true)}
                </Text>
              </View>
            </View>
            <TouchableOpacity onPress={onClose} hitSlop={8}>
              <X size={20} color={theme.colors.text} />
            </TouchableOpacity>
          </View>

          <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
            <Text style={styles.label}>Quick Bill Amount (₹)</Text>
            <View style={styles.amountInputWrap}>
              <Text style={styles.rupeePrefix}>₹</Text>
              <TextInput
                value={amountText}
                onChangeText={setAmountText}
                keyboardType="decimal-pad"
                placeholder="0.00"
                placeholderTextColor="#9ca3af"
                autoFocus
                style={styles.amountInput}
              />
            </View>

            <View style={styles.presetRow}>
              {QUICK_ADD_RUPEES.map((amt) => (
                <TouchableOpacity
                  key={amt}
                  onPress={() => addPresetAmount(amt)}
                  style={styles.presetChip}
                >
                  <Text style={styles.presetChipText}>+₹{amt}</Text>
                </TouchableOpacity>
              ))}
              {amountPaise > 0 && (
                <TouchableOpacity onPress={() => setAmountText('')} style={styles.clearChip}>
                  <Text style={styles.clearChipText}>Clear</Text>
                </TouchableOpacity>
              )}
            </View>

            <Text style={styles.label}>Paid Now (₹) (Optional)</Text>
            <View style={styles.paidInputWrap}>
              <Text style={styles.paidPrefix}>₹</Text>
              <TextInput
                value={paidText}
                onChangeText={setPaidText}
                keyboardType="decimal-pad"
                placeholder="0.00"
                placeholderTextColor="#9ca3af"
                style={styles.paidInput}
              />
            </View>

            {paidPaise > 0 && (
              <View style={[styles.presetRow, { marginTop: 8 }]}>
                {PAY_MODES.map((m) => (
                  <TouchableOpacity
                    key={m}
                    onPress={() => setPaymentMode(m)}
                    style={[styles.modeChip, paymentMode === m && styles.modeChipActive]}
                  >
                    <Text
                      style={[
                        styles.modeChipText,
                        paymentMode === m && { color: '#fff' },
                      ]}
                    >
                      {m}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            )}

            <Text style={styles.label}>Note / Particulars (Optional)</Text>
            <TextInput
              value={note}
              onChangeText={setNote}
              placeholder="e.g. Credit purchase items"
              style={styles.noteInput}
            />

            <View style={styles.summaryCard}>
              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>Quick Bill</Text>
                <Text style={styles.summaryVal}>{formatINR(amountPaise)}</Text>
              </View>
              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>Paid Now</Text>
                <Text style={[styles.summaryVal, { color: theme.colors.success }]}>
                  {formatINR(paidPaise)}
                </Text>
              </View>
              <View style={[styles.summaryRow, styles.summaryRowDue]}>
                <Text style={styles.dueLabel}>Balance</Text>
                <Text style={styles.dueVal}>{formatINR(balancePaise)}</Text>
              </View>
            </View>

            <View style={styles.footerRow}>
              <TouchableOpacity onPress={onClose} style={styles.cancelBtn}>
                <Text style={styles.cancelBtnText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => createPayLaterMutation.mutate()}
                disabled={amountPaise <= 0 || createPayLaterMutation.isPending}
                style={[
                  styles.saveBtn,
                  (amountPaise <= 0 || createPayLaterMutation.isPending) && { opacity: 0.55 },
                ]}
              >
                {createPayLaterMutation.isPending ? (
                  <ActivityIndicator size="small" color="#fff" />
                ) : (
                  <Text style={styles.saveBtnText}>Save</Text>
                )}
              </TouchableOpacity>
            </View>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.48)',
    justifyContent: 'center',
    padding: 16,
  },
  card: {
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 16,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 4,
  },
  titleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  iconBadge: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: theme.colors.primarySoft,
    borderWidth: 1,
    borderColor: theme.colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { fontSize: 16, fontWeight: '900', color: theme.colors.text },
  sub: { fontSize: 11, color: theme.colors.textMuted, marginTop: 1 },
  label: {
    fontSize: 12,
    fontWeight: '700',
    color: theme.colors.text,
    marginTop: 12,
    marginBottom: 5,
  },
  amountInputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: theme.colors.primary,
    borderRadius: 12,
    paddingHorizontal: 12,
    backgroundColor: '#fff',
  },
  rupeePrefix: {
    fontSize: 22,
    fontWeight: '900',
    color: theme.colors.primary,
    marginRight: 6,
  },
  amountInput: {
    flex: 1,
    fontSize: 24,
    fontWeight: '900',
    color: theme.colors.text,
    paddingVertical: 10,
  },
  paidInputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: theme.colors.borderMuted,
    borderRadius: 10,
    paddingHorizontal: 11,
    backgroundColor: '#fff',
  },
  paidPrefix: {
    fontSize: 15,
    fontWeight: '800',
    color: theme.colors.textMuted,
    marginRight: 5,
  },
  paidInput: {
    flex: 1,
    fontSize: 16,
    fontWeight: '800',
    color: theme.colors.text,
    paddingVertical: 9,
  },
  presetRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 8,
  },
  presetChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: theme.colors.primarySoft,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  presetChipText: { fontSize: 11, fontWeight: '800', color: theme.colors.primary },
  clearChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: '#f3f4f6',
  },
  clearChipText: { fontSize: 11, fontWeight: '700', color: theme.colors.textMuted },
  modeChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: '#fff',
  },
  modeChipActive: {
    backgroundColor: theme.colors.primary,
    borderColor: theme.colors.primary,
  },
  modeChipText: { fontSize: 11, fontWeight: '700', color: theme.colors.text },
  noteInput: {
    borderWidth: 1,
    borderColor: theme.colors.borderMuted,
    borderRadius: 10,
    paddingHorizontal: 11,
    paddingVertical: 9,
    fontSize: 13,
    color: theme.colors.text,
  },
  summaryCard: {
    marginTop: 12,
    padding: 10,
    borderRadius: 10,
    backgroundColor: '#fef2f2',
    borderWidth: 1,
    borderColor: theme.colors.border,
    gap: 5,
  },
  summaryRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  summaryRowDue: {
    borderTopWidth: 1,
    borderTopColor: '#fecaca',
    paddingTop: 6,
    marginTop: 2,
  },
  summaryLabel: { fontSize: 12, fontWeight: '600', color: theme.colors.textMuted },
  summaryVal: { fontSize: 13, fontWeight: '800', color: theme.colors.text },
  dueLabel: { fontSize: 13, fontWeight: '900', color: theme.colors.danger },
  dueVal: { fontSize: 14, fontWeight: '900', color: theme.colors.danger },
  footerRow: { flexDirection: 'row', gap: 10, marginTop: 14 },
  cancelBtn: {
    flex: 0.4,
    paddingVertical: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: theme.colors.borderMuted,
    alignItems: 'center',
  },
  cancelBtnText: { fontSize: 13, fontWeight: '700', color: theme.colors.textMuted },
  saveBtn: {
    flex: 0.6,
    paddingVertical: 12,
    borderRadius: 10,
    backgroundColor: theme.colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveBtnText: { fontSize: 13, fontWeight: '800', color: '#fff' },
});
