import React, { useEffect, useMemo, useState } from 'react';
import {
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
import { useMutation, useQuery } from '@tanstack/react-query';
import { QrCode, X } from 'lucide-react-native';
import { apiFetch, queryClient } from '../api/client';
import {
  ProofImagePicker,
  needsMobilePaymentProof,
  uploadMobileProofPhoto,
  type CompressedMobilePhoto,
} from './ProofImagePicker';
import { UpiQrPopup } from './UpiQrPopup';
import { formatINR, paiseToRupeesInput, rupeesToPaise } from '../shared';
import { theme } from '../theme';
import type {
  BusinessProfileDto,
  PartyLedgerResponse,
  PartyRecord,
  PaymentRecord,
} from '../types/api';

const PAY_MODES = ['UPI', 'CASH', 'BANK_TRANSFER', 'CHEQUE'] as const;

interface Props {
  visible: boolean;
  party: PartyRecord | null;
  profile?: BusinessProfileDto;
  defaultDirection?: 'IN' | 'OUT';
  onClose: () => void;
  onSaved?: (payment: PaymentRecord) => void;
}

export function PartyQuickPayModal({
  visible,
  party,
  profile,
  defaultDirection,
  onClose,
  onSaved,
}: Props) {
  const insets = useSafeAreaInsets();
  const [direction, setDirection] = useState<'IN' | 'OUT'>('IN');
  const [amountText, setAmountText] = useState('');
  const [discountText, setDiscountText] = useState('');
  const [payMode, setPayMode] = useState<(typeof PAY_MODES)[number]>('CASH');
  const [payRef, setPayRef] = useState('');
  const [payNotes, setPayNotes] = useState('');
  const [upiQrOpen, setUpiQrOpen] = useState(false);
  const [proofPhoto, setProofPhoto] = useState<CompressedMobilePhoto | null>(null);
  const [allocMap, setAllocMap] = useState<Record<string, number>>({});

  useEffect(() => {
    if (!visible || !party) return;
    const resolvedDir: 'IN' | 'OUT' =
      defaultDirection ??
      (party.type === 'SUPPLIER'
        ? 'OUT'
        : (party.currentBalancePaise ?? 0) < 0
          ? 'OUT'
          : 'IN');
    setDirection(resolvedDir);
    const absBal = Math.abs(party.currentBalancePaise ?? 0);
    setAmountText(absBal > 0 ? paiseToRupeesInput(absBal) : '');
    setDiscountText('');
    setPayMode('CASH');
    setPayRef('');
    setPayNotes('');
    setProofPhoto(null);
    setAllocMap({});
    setUpiQrOpen(false);
  }, [visible, party?._id, party?.currentBalancePaise, party?.type, defaultDirection]);

  const ledgerQuery = useQuery({
    queryKey: ['party-ledger', party?._id],
    enabled: visible && Boolean(party?._id),
    queryFn: () => apiFetch<PartyLedgerResponse>(`/api/parties/${party!._id}/ledger`),
  });

  const openInvoices = useMemo(
    () =>
      (ledgerQuery.data?.openInvoices ?? []).filter((inv) =>
        direction === 'IN'
          ? inv.invoiceType === 'SALE' && inv.balanceDuePaise > 0
          : inv.invoiceType === 'PURCHASE' && inv.balanceDuePaise > 0
      ),
    [ledgerQuery.data, direction]
  );

  function toggleInvoiceAlloc(invoiceId: string, balanceDuePaise: number) {
    setAllocMap((prev) => {
      const next = { ...prev };
      if (next[invoiceId]) {
        delete next[invoiceId];
      } else {
        next[invoiceId] = balanceDuePaise;
      }
      const totalSelected = Object.values(next).reduce((s, v) => s + v, 0);
      if (totalSelected > 0) {
        const discPaise = rupeesToPaise(discountText || '0');
        setAmountText(paiseToRupeesInput(Math.max(0, totalSelected - discPaise)));
      }
      return next;
    });
  }

  const recordPaymentMutation = useMutation({
    mutationFn: async () => {
      if (!party) throw new Error('No party selected');
      const amountPaise = Math.max(0, rupeesToPaise(amountText || '0'));
      const discountPaise = Math.max(0, rupeesToPaise(discountText || '0'));
      const totalSettledPaise = amountPaise + discountPaise;
      if (totalSettledPaise <= 0) {
        throw new Error('Enter a valid amount or discount');
      }

      const selectedAllocs = Object.entries(allocMap)
        .filter(([, v]) => v > 0)
        .map(([invoiceId, allocatedPaise]) => ({ invoiceId, allocatedPaise }));

      let allocations = selectedAllocs;
      if (allocations.length === 0) {
        // Auto-allocate FIFO against open invoices for this party/direction
        let remaining = totalSettledPaise;
        allocations = [];
        for (const inv of openInvoices) {
          if (remaining <= 0) break;
          const alloc = Math.min(remaining, inv.balanceDuePaise);
          if (alloc > 0) {
            allocations.push({ invoiceId: inv._id, allocatedPaise: alloc });
            remaining -= alloc;
          }
        }
      }

      const proof = needsMobilePaymentProof(payMode)
        ? await uploadMobileProofPhoto(proofPhoto)
        : { url: '', publicId: '' };

      return apiFetch<PaymentRecord>('/api/payments', {
        method: 'POST',
        body: JSON.stringify({
          direction,
          partyId: party._id,
          amountPaise,
          discountPaise,
          mode: payMode,
          referenceNo: payRef.trim(),
          proofImageUrl: proof.url,
          proofImagePublicId: proof.publicId,
          notes:
            payNotes.trim() ||
            `${direction === 'IN' ? 'Payment In' : 'Payment Out'} — ${party.name}`,
          allocations,
        }),
      });
    },
    onSuccess: (created) => {
      const partyId = party?._id;
      const partyName = party?.name ?? '';
      setUpiQrOpen(false);
      onClose();
      void queryClient.invalidateQueries({ queryKey: ['parties-all'] });
      void queryClient.invalidateQueries({ queryKey: ['payments-all'] });
      void queryClient.invalidateQueries({ queryKey: ['invoices'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      if (partyId) {
        void queryClient.invalidateQueries({ queryKey: ['party-ledger', partyId] });
        void queryClient.invalidateQueries({ queryKey: ['payment-open-invoices', partyId] });
      }
      if (onSaved) {
        onSaved(created);
      } else {
        Alert.alert(
          'Payment Recorded',
          `${created.paymentNumber} (${formatINR(created.amountPaise)}) saved for ${partyName}.`
        );
      }
    },
    onError: (err) => {
      Alert.alert('Payment Error', err instanceof Error ? err.message : 'Unable to save payment');
    },
  });

  if (!party) return null;

  const liveBalancePaise =
    ledgerQuery.data?.summary?.closingBalancePaise ?? party.currentBalancePaise ?? 0;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={() => {
        setUpiQrOpen(false);
        onClose();
      }}
    >
      <View
        style={[
          styles.modalBg,
          {
            paddingTop: Math.max(insets.top, 14),
            paddingBottom: Math.max(insets.bottom, 14),
          },
        ]}
      >
        <View style={[styles.modalCard, { maxHeight: '90%' }]}>
          <View style={styles.rowBetween}>
            <View style={{ flex: 1 }}>
              <Text style={styles.modalTitle}>
                {direction === 'IN' ? 'Payment In (Quick Pay)' : 'Payment Out (Payout)'}
              </Text>
              <Text style={styles.sub}>
                {party.name} • Balance: {formatINR(liveBalancePaise, true)}
              </Text>
            </View>
            <TouchableOpacity
              onPress={() => {
                setUpiQrOpen(false);
                onClose();
              }}
            >
              <X size={20} color={theme.colors.text} />
            </TouchableOpacity>
          </View>

          <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
            <View style={[styles.rowGap, { marginTop: 10 }]}>
              {(['IN', 'OUT'] as const).map((d) => (
                <TouchableOpacity
                  key={d}
                  onPress={() => {
                    setDirection(d);
                    if (d === 'OUT') setUpiQrOpen(false);
                    setAllocMap({});
                  }}
                  style={[styles.chip, direction === d && styles.chipActive]}
                >
                  <Text style={[styles.chipText, direction === d && { color: '#fff' }]}>
                    {d === 'IN' ? 'Payment In' : 'Payment Out'}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            {openInvoices.length > 0 && (
              <View style={styles.allocBox}>
                <Text style={[styles.label, { marginTop: 0 }]}>
                  Link Open Bills ({openInvoices.length}) — tap to select or leave auto-FIFO
                </Text>
                {openInvoices.map((inv) => {
                  const checked = Boolean(allocMap[inv._id]);
                  return (
                    <TouchableOpacity
                      key={inv._id}
                      onPress={() => toggleInvoiceAlloc(inv._id, inv.balanceDuePaise)}
                      style={[styles.allocRow, checked && styles.allocRowActive]}
                    >
                      <Text style={styles.allocNo}>
                        {inv.invoiceNumber}
                        {inv.isQuickSale ? ' • Quick Bill' : ''}
                      </Text>
                      <Text style={styles.allocDue}>Due {formatINR(inv.balanceDuePaise)}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            )}

            <View style={[styles.rowGap, { marginTop: 10 }]}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.label, { marginTop: 0 }]}>Amount (₹)</Text>
                <TextInput
                  value={amountText}
                  onChangeText={setAmountText}
                  keyboardType="decimal-pad"
                  placeholder="0.00"
                  style={styles.input}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.label, { marginTop: 0 }]}>Discount (₹)</Text>
                <TextInput
                  value={discountText}
                  onChangeText={setDiscountText}
                  keyboardType="decimal-pad"
                  placeholder="0.00"
                  style={styles.input}
                />
              </View>
            </View>

            <View style={[styles.rowBetween, { marginTop: 10, marginBottom: 4 }]}>
              <Text style={[styles.label, { marginTop: 0, marginBottom: 0 }]}>Mode</Text>
              {direction === 'IN' && payMode === 'UPI' && (
                <TouchableOpacity onPress={() => setUpiQrOpen(true)} style={styles.showQrPill}>
                  <QrCode size={13} color={theme.colors.primary} />
                  <Text style={styles.showQrText}>Show QR</Text>
                </TouchableOpacity>
              )}
            </View>
            <View style={[styles.rowGap, { flexWrap: 'wrap' }]}>
              {PAY_MODES.map((m) => (
                <TouchableOpacity
                  key={m}
                  onPress={() => {
                    setPayMode(m);
                    if (m === 'UPI' && direction === 'IN') {
                      setUpiQrOpen(true);
                    }
                  }}
                  style={[styles.chip, payMode === m && styles.chipActive]}
                >
                  <Text style={[styles.chipText, payMode === m && { color: '#fff' }]}>{m}</Text>
                </TouchableOpacity>
              ))}
            </View>

            <Text style={styles.label}>Reference No. (Optional)</Text>
            <TextInput
              value={payRef}
              onChangeText={setPayRef}
              placeholder="UTR / Bank Ref / Cheque No"
              style={styles.input}
            />

            {needsMobilePaymentProof(payMode) && (
              <ProofImagePicker
                value={proofPhoto}
                onChange={setProofPhoto}
                label={
                  payMode === 'CHEQUE'
                    ? 'Cheque Photo (Optional)'
                    : 'Bank Transfer Proof (Optional)'
                }
              />
            )}

            <Text style={styles.label}>Notes</Text>
            <TextInput
              value={payNotes}
              onChangeText={setPayNotes}
              placeholder="Optional note"
              style={styles.input}
            />

            <TouchableOpacity
              onPress={() => recordPaymentMutation.mutate()}
              disabled={recordPaymentMutation.isPending}
              style={[styles.saveBtn, recordPaymentMutation.isPending && { opacity: 0.6 }]}
            >
              <Text style={styles.saveBtnText}>
                {recordPaymentMutation.isPending
                  ? 'Saving...'
                  : direction === 'IN'
                    ? 'Save Payment In'
                    : 'Save Payment Out'}
              </Text>
            </TouchableOpacity>
          </ScrollView>
        </View>

        <UpiQrPopup
          asModal={false}
          visible={upiQrOpen && direction === 'IN'}
          onClose={() => setUpiQrOpen(false)}
          upiId={profile?.upiId}
          payeeName={profile?.upiPayeeName}
          tradeName={profile?.tradeName}
          amountPaise={rupeesToPaise(amountText || '0')}
          referenceLabel="PARTY-PAY"
          note={payNotes || `Payment from ${party.name}`}
          onConfirm={
            rupeesToPaise(amountText || '0') > 0
              ? () => {
                  setUpiQrOpen(false);
                  recordPaymentMutation.mutate();
                }
              : undefined
          }
          confirmLabel="Done • Save Payment"
          confirmBusy={recordPaymentMutation.isPending}
        />
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  modalBg: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', padding: 14 },
  modalCard: { backgroundColor: '#fff', borderRadius: 16, padding: 16 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  rowGap: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  modalTitle: { fontSize: 16, fontWeight: '800', color: theme.colors.text },
  sub: { fontSize: 11, color: theme.colors.textMuted, marginTop: 2 },
  label: { fontSize: 12, fontWeight: '700', color: theme.colors.text, marginTop: 10, marginBottom: 4 },
  input: {
    borderWidth: 1,
    borderColor: theme.colors.borderMuted,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 13,
    color: theme.colors.text,
  },
  chip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  chipActive: { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary },
  chipText: { fontSize: 11, fontWeight: '700', color: theme.colors.text },
  allocBox: {
    marginTop: 10,
    padding: 8,
    borderRadius: 10,
    backgroundColor: theme.colors.primarySoft,
    borderWidth: 1,
    borderColor: theme.colors.border,
    gap: 6,
  },
  allocRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    padding: 8,
    borderRadius: 8,
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#e5e7eb',
  },
  allocRowActive: {
    borderColor: theme.colors.primary,
    backgroundColor: '#fee2e2',
  },
  allocNo: { fontSize: 12, fontWeight: '800', color: theme.colors.text },
  allocDue: { fontSize: 12, fontWeight: '700', color: theme.colors.danger },
  saveBtn: {
    marginTop: 14,
    backgroundColor: theme.colors.primary,
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: 'center',
  },
  saveBtnText: { color: '#fff', fontWeight: '800', fontSize: 14 },
  showQrPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: theme.colors.primary,
    backgroundColor: theme.colors.primarySoft,
  },
  showQrText: { fontSize: 11, fontWeight: '800', color: theme.colors.primary },
});
