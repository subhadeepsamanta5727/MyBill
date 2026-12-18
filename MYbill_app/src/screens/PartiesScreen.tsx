import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Check, IndianRupee, Plus, QrCode, X } from 'lucide-react-native';
import { apiFetch, queryClient } from '../api/client';
import { PaginatorBar } from '../components/PaginatorBar';
import { PartyFormModal } from '../components/PartyFormModal';
import {
  ProofImagePicker,
  needsMobilePaymentProof,
  uploadMobileProofPhoto,
  type CompressedMobilePhoto,
} from '../components/ProofImagePicker';
import { UpiQrPopup } from '../components/UpiQrPopup';
import { formatINR, getStateName, paiseToRupeesInput, rupeesToPaise } from '../shared';
import { theme } from '../theme';
import type {
  BusinessProfileDto,
  PartyLedgerResponse,
  PartyRecord,
  PaymentRecord,
} from '../types/api';

const PARTY_TABS = ['CUSTOMER', 'SUPPLIER', 'ALL'] as const;
const PAY_MODES = ['UPI', 'CASH', 'BANK_TRANSFER', 'CHEQUE'] as const;

export function PartiesScreen({ showTabHeader = false }: { showTabHeader?: boolean }) {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<any>();
  const [search, setSearch] = useState('');
  const [tab, setTab] = useState<(typeof PARTY_TABS)[number]>('CUSTOMER');
  const [dueOnly, setDueOnly] = useState(false);
  const [page, setPage] = useState(1);
  const [addOpen, setAddOpen] = useState(false);

  // Quick Pay / Collect Balance modal state
  const [payParty, setPayParty] = useState<PartyRecord | null>(null);
  const [payAmountText, setPayAmountText] = useState('');
  const [payDiscountText, setPayDiscountText] = useState('');
  const [payMode, setPayMode] = useState<(typeof PAY_MODES)[number]>('CASH');
  const [payRef, setPayRef] = useState('');
  const [payNotes, setPayNotes] = useState('');
  const [upiQrOpen, setUpiQrOpen] = useState(false);
  const [proofPhoto, setProofPhoto] = useState<CompressedMobilePhoto | null>(null);

  const partiesQuery = useQuery({
    queryKey: ['parties-all'],
    queryFn: () => apiFetch<PartyRecord[]>('/api/parties'),
  });

  const profileQuery = useQuery({
    queryKey: ['business-profile'],
    queryFn: () => apiFetch<BusinessProfileDto>('/api/business-profile'),
  });

  const payLedgerQuery = useQuery({
    queryKey: ['party-ledger', payParty?._id],
    enabled: Boolean(payParty),
    queryFn: () => apiFetch<PartyLedgerResponse>(`/api/parties/${payParty!._id}/ledger`),
  });

  const payDirection: 'IN' | 'OUT' = (payParty?.currentBalancePaise ?? 0) >= 0 ? 'IN' : 'OUT';

  function openPayModal(party: PartyRecord) {
    setPayParty(party);
    setPayAmountText(paiseToRupeesInput(Math.abs(party.currentBalancePaise)));
    setPayDiscountText('');
    setPayMode('CASH');
    setPayRef('');
    setPayNotes('');
    setProofPhoto(null);
    setUpiQrOpen(false);
  }

  const recordPaymentMutation = useMutation({
    mutationFn: async () => {
      if (!payParty) throw new Error('No party selected');
      const amountPaise = Math.max(0, rupeesToPaise(payAmountText || '0'));
      const discountPaise = Math.max(0, rupeesToPaise(payDiscountText || '0'));
      const totalSettledPaise = amountPaise + discountPaise;
      if (totalSettledPaise <= 0) {
        throw new Error('Enter a valid amount or discount');
      }

      // Auto-allocate FIFO against open invoices for this party/direction
      const targetInvType = payDirection === 'IN' ? 'SALE' : 'PURCHASE';
      const openInvoices = (payLedgerQuery.data?.openInvoices ?? []).filter(
        (inv) => inv.invoiceType === targetInvType && inv.balanceDuePaise > 0
      );
      let remaining = totalSettledPaise;
      const allocations: { invoiceId: string; allocatedPaise: number }[] = [];
      for (const inv of openInvoices) {
        if (remaining <= 0) break;
        const alloc = Math.min(remaining, inv.balanceDuePaise);
        if (alloc > 0) {
          allocations.push({ invoiceId: inv._id, allocatedPaise: alloc });
          remaining -= alloc;
        }
      }

      const proof = needsMobilePaymentProof(payMode)
        ? await uploadMobileProofPhoto(proofPhoto)
        : { url: '', publicId: '' };

      return apiFetch<PaymentRecord>('/api/payments', {
        method: 'POST',
        body: JSON.stringify({
          direction: payDirection,
          partyId: payParty._id,
          amountPaise,
          discountPaise,
          mode: payMode,
          referenceNo: payRef.trim(),
          proofImageUrl: proof.url,
          proofImagePublicId: proof.publicId,
          notes: payNotes.trim() || `${payDirection === 'IN' ? 'Received' : 'Paid'} via ${payParty.name}`,
          allocations,
        }),
      });
    },
    onSuccess: (created) => {
      const closedName = payParty?.name ?? '';
      const closedId = payParty?._id;
      setUpiQrOpen(false);
      setPayParty(null);
      Alert.alert(
        'Payment Recorded',
        `${created.paymentNumber} (${formatINR(created.amountPaise)}) saved for ${closedName}.`
      );
      void queryClient.invalidateQueries({ queryKey: ['parties-all'] });
      void queryClient.invalidateQueries({ queryKey: ['payments-all'] });
      void queryClient.invalidateQueries({ queryKey: ['invoices'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      if (closedId) {
        void queryClient.invalidateQueries({ queryKey: ['party-ledger', closedId] });
      }
    },
    onError: (err) => {
      Alert.alert('Payment Error', err instanceof Error ? err.message : 'Unable to save payment');
    },
  });

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (partiesQuery.data ?? []).filter((p) => {
      if (tab === 'CUSTOMER' && p.type === 'SUPPLIER') return false;
      if (tab === 'SUPPLIER' && p.type === 'CUSTOMER') return false;
      if (dueOnly && p.currentBalancePaise === 0) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        (p.phone ?? '').toLowerCase().includes(q) ||
        (p.gstin ?? '').toLowerCase().includes(q)
      );
    });
  }, [partiesQuery.data, search, tab, dueOnly]);

  const pageSize = 20;
  const paged = filtered.slice((page - 1) * pageSize, page * pageSize);

  const content = (
    <View style={styles.container}>
      {showTabHeader && (
        <View style={styles.tabHeader}>
          <Text style={styles.tabHeaderTitle}>Customers</Text>
        </View>
      )}
      <View style={styles.top}>
        <View style={styles.rowGap}>
          <TextInput
            value={search}
            onChangeText={(v) => {
              setSearch(v);
              setPage(1);
            }}
            placeholder="Search party name, phone, GSTIN..."
            style={[styles.searchInput, { flex: 1 }]}
          />
          <TouchableOpacity onPress={() => setAddOpen(true)} style={styles.addBtn}>
            <Plus size={14} color="#fff" />
            <Text style={styles.addBtnText}>Add Party</Text>
          </TouchableOpacity>
        </View>
        <View style={[styles.rowBetween, { marginTop: 8 }]}>
          <View style={styles.rowGap}>
            {PARTY_TABS.map((t) => {
              const active = t === tab;
              return (
                <TouchableOpacity
                  key={t}
                  onPress={() => {
                    setTab(t);
                    setPage(1);
                  }}
                  style={[styles.chip, active && styles.chipActive]}
                >
                  <Text style={[styles.chipText, active && { color: '#fff' }]}>{t}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
          <TouchableOpacity
            onPress={() => {
              setDueOnly((v) => !v);
              setPage(1);
            }}
            style={[styles.dueFilterBtn, dueOnly && styles.dueFilterBtnActive]}
          >
            <View style={[styles.dueCheckbox, dueOnly && styles.dueCheckboxActive]}>
              {dueOnly && <Check size={11} color={theme.colors.primary} strokeWidth={3} />}
            </View>
            <Text style={[styles.dueFilterText, dueOnly && { color: '#fff' }]}>Due</Text>
          </TouchableOpacity>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={{ padding: 12, paddingBottom: 28 }}
        refreshControl={
          <RefreshControl
            refreshing={partiesQuery.isRefetching}
            onRefresh={() => {
              void partiesQuery.refetch();
            }}
          />
        }
      >
        {partiesQuery.isLoading ? (
          <ActivityIndicator style={{ marginTop: 30 }} color={theme.colors.primary} />
        ) : paged.length === 0 ? (
          <Text style={styles.emptyText}>
            {dueOnly
              ? 'No parties with pending due balance.'
              : 'No parties match your current filter.'}
          </Text>
        ) : (
          paged.map((p) => {
            const bal = p.currentBalancePaise;
            return (
              <TouchableOpacity
                key={p._id}
                onPress={() => navigation.navigate('PartyLedger', { party: p })}
                activeOpacity={0.8}
                style={styles.card}
              >
                <View style={{ flex: 1 }}>
                  <Text style={styles.name}>{p.name}</Text>
                  <Text style={styles.sub}>
                    {p.type} {p.phone ? `• ${p.phone}` : ''} • {getStateName(p.stateCode)}
                  </Text>
                  {Boolean(p.gstin) && <Text style={styles.sub}>GSTIN: {p.gstin}</Text>}
                </View>
                <View style={{ alignItems: 'flex-end', gap: 5 }}>
                  <Text
                    style={[
                      styles.bal,
                      {
                        color:
                          bal > 0
                            ? theme.colors.success
                            : bal < 0
                            ? theme.colors.danger
                            : theme.colors.textMuted,
                      },
                    ]}
                  >
                    {formatINR(Math.abs(bal))}
                  </Text>
                  <Text style={styles.sub}>
                    {bal > 0 ? 'To Receive' : bal < 0 ? 'To Pay' : 'Settled'}
                  </Text>
                  {bal !== 0 && (
                    <TouchableOpacity
                      onPress={(e) => {
                        e.stopPropagation();
                        openPayModal(p);
                      }}
                      style={styles.payBtn}
                    >
                      <IndianRupee size={12} color="#fff" />
                      <Text style={styles.payBtnText}>Pay</Text>
                    </TouchableOpacity>
                  )}
                </View>
              </TouchableOpacity>
            );
          })
        )}
        <PaginatorBar page={page} totalItems={filtered.length} pageSize={pageSize} onPageChange={setPage} />
      </ScrollView>

      <PartyFormModal
        visible={addOpen}
        party={null}
        onClose={() => setAddOpen(false)}
      />

      {/* Quick Pay / Collect Balance Modal */}
      <Modal
        visible={Boolean(payParty)}
        transparent
        animationType="slide"
        onRequestClose={() => {
          setUpiQrOpen(false);
          setPayParty(null);
        }}
      >
        <View style={[styles.modalBg, { paddingTop: Math.max(insets.top, 14), paddingBottom: Math.max(insets.bottom, 14) }]}>
          <View style={[styles.modalCard, { maxHeight: '90%' }]}>
            <View style={styles.rowBetween}>
              <View style={{ flex: 1 }}>
                <Text style={styles.modalTitle}>
                  {payDirection === 'IN' ? 'Collect Payment' : 'Record Vendor Payout'}
                </Text>
                <Text style={styles.sub}>
                  {payParty?.name} • Balance:{' '}
                  {payParty ? formatINR(Math.abs(payParty.currentBalancePaise)) : '₹0.00'}
                </Text>
              </View>
              <TouchableOpacity
                onPress={() => {
                  setUpiQrOpen(false);
                  setPayParty(null);
                }}
              >
                <X size={20} color={theme.colors.text} />
              </TouchableOpacity>
            </View>

            <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
              <View style={[styles.rowGap, { marginTop: 10 }]}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.label}>Amount (₹)</Text>
                  <TextInput
                    value={payAmountText}
                    onChangeText={setPayAmountText}
                    keyboardType="decimal-pad"
                    placeholder="0.00"
                    style={styles.input}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.label}>Discount (₹)</Text>
                  <TextInput
                    value={payDiscountText}
                    onChangeText={setPayDiscountText}
                    keyboardType="decimal-pad"
                    placeholder="0.00"
                    style={styles.input}
                  />
                </View>
              </View>

              <View style={[styles.rowBetween, { marginTop: 10, marginBottom: 4 }]}>
                <Text style={[styles.label, { marginTop: 0, marginBottom: 0 }]}>Mode</Text>
                {payDirection === 'IN' && payMode === 'UPI' && (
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
                      if (m === 'UPI' && payDirection === 'IN') {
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
                    : payDirection === 'IN'
                      ? 'Save Receipt'
                      : 'Save Payout'}
                </Text>
              </TouchableOpacity>
            </ScrollView>
          </View>

          <UpiQrPopup
            asModal={false}
            visible={upiQrOpen && payDirection === 'IN'}
            onClose={() => setUpiQrOpen(false)}
            upiId={profileQuery.data?.upiId}
            payeeName={profileQuery.data?.upiPayeeName}
            tradeName={profileQuery.data?.tradeName}
            amountPaise={rupeesToPaise(payAmountText || '0')}
            referenceLabel="PARTY-PAY"
            note={payNotes || `Payment from ${payParty?.name ?? ''}`}
            onConfirm={
              rupeesToPaise(payAmountText || '0') > 0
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
    </View>
  );

  if (showTabHeader) {
    return (
      <SafeAreaView style={styles.safe} edges={['top']}>
        {content}
      </SafeAreaView>
    );
  }

  return content;
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: theme.colors.bg },
  tabHeader: {
    backgroundColor: theme.colors.primary,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  tabHeaderTitle: { color: '#fff', fontSize: 18, fontWeight: '900' },
  container: { flex: 1, backgroundColor: theme.colors.bg },
  top: { padding: 12, backgroundColor: '#fff', borderBottomWidth: 1, borderBottomColor: theme.colors.border },
  rowGap: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  searchInput: {
    borderWidth: 1,
    borderColor: theme.colors.borderMuted,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 13,
    color: theme.colors.text,
  },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: theme.colors.primary,
    paddingHorizontal: 10,
    paddingVertical: 9,
    borderRadius: 10,
  },
  addBtnText: { color: '#fff', fontSize: 11, fontWeight: '800' },
  chip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  chipActive: { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary },
  chipText: { fontSize: 11, fontWeight: '700', color: theme.colors.text },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 12,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  name: { fontSize: 14, fontWeight: '800', color: theme.colors.text },
  sub: { fontSize: 11, color: theme.colors.textMuted, marginTop: 2 },
  bal: { fontSize: 15, fontWeight: '900' },
  payBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: theme.colors.primary,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    marginTop: 2,
  },
  payBtnText: { color: '#fff', fontSize: 11, fontWeight: '800' },
  modalBg: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', padding: 14 },
  modalCard: { backgroundColor: '#fff', borderRadius: 16, padding: 16 },
  modalTitle: { fontSize: 16, fontWeight: '800', color: theme.colors.text },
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
  dueFilterBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: theme.colors.primary,
    backgroundColor: '#fff',
  },
  dueFilterBtnActive: {
    backgroundColor: theme.colors.primary,
  },
  dueCheckbox: {
    width: 14,
    height: 14,
    borderRadius: 4,
    borderWidth: 1.5,
    borderColor: theme.colors.primary,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dueCheckboxActive: {
    borderColor: '#fff',
  },
  dueFilterText: {
    fontSize: 11,
    fontWeight: '800',
    color: theme.colors.primary,
  },
  emptyText: {
    textAlign: 'center',
    color: theme.colors.textMuted,
    marginTop: 28,
    fontSize: 13,
    fontWeight: '600',
  },
});
