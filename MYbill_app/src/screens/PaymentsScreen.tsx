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
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Image as ImageIcon, Plus, QrCode, X } from 'lucide-react-native';
import { apiFetch, queryClient } from '../api/client';
import { DateFilterBar } from '../components/DateFilterBar';
import { PaginatorBar } from '../components/PaginatorBar';
import {
  ProofImagePicker,
  ProofPhotoModal,
  needsMobilePaymentProof,
  uploadMobileProofPhoto,
  type CompressedMobilePhoto,
} from '../components/ProofImagePicker';
import { UpiQrPopup } from '../components/UpiQrPopup';
import { formatINR, paiseToRupeesInput, rupeesToPaise } from '../shared';
import { theme } from '../theme';
import type {
  BusinessProfileDto,
  PartyLedgerResponse,
  PartyRecord,
  PaymentRecord,
} from '../types/api';
import {
  buildDateQueryString,
  formatShortDate,
  type DateFilterPreset,
} from '../utils/datePresets';
import { useDebouncedValue } from '../utils/useDebouncedValue';

const MODES = ['UPI', 'CASH', 'BANK_TRANSFER', 'CHEQUE'] as const;

export function PaymentsScreen() {
  const insets = useSafeAreaInsets();
  const [dirTab, setDirTab] = useState<'ALL' | 'IN' | 'OUT'>('ALL');
  const [datePreset, setDatePreset] = useState<DateFilterPreset>('ALL');
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search, 300);
  const [page, setPage] = useState(1);
  const [modalOpen, setModalOpen] = useState(false);
  const [upiQrOpen, setUpiQrOpen] = useState(false);
  const [proofPhoto, setProofPhoto] = useState<CompressedMobilePhoto | null>(null);
  const [photoViewer, setPhotoViewer] = useState<{ url: string; title: string } | null>(null);

  const [direction, setDirection] = useState<'IN' | 'OUT'>('IN');
  const [selectedParty, setSelectedParty] = useState<PartyRecord | null>(null);
  const [amountText, setAmountText] = useState('');
  const [discountText, setDiscountText] = useState('');
  const [mode, setMode] = useState<(typeof MODES)[number]>('UPI');
  const [referenceNo, setReferenceNo] = useState('');
  const [notes, setNotes] = useState('');
  const [allocMap, setAllocMap] = useState<Record<string, number>>({});

  const qs = buildDateQueryString(datePreset, {
    direction: dirTab === 'ALL' ? '' : dirTab,
    search: debouncedSearch.trim(),
  });

  const paymentsQuery = useQuery({
    queryKey: ['payments-all', dirTab, datePreset, debouncedSearch],
    queryFn: () => apiFetch<PaymentRecord[]>(`/api/payments${qs}`),
  });
  const profileQuery = useQuery({
    queryKey: ['business-profile'],
    queryFn: () => apiFetch<BusinessProfileDto>('/api/business-profile'),
  });
  const partiesQuery = useQuery({
    queryKey: ['parties-all'],
    queryFn: () => apiFetch<PartyRecord[]>('/api/parties'),
  });
  const partyLedgerQuery = useQuery({
    queryKey: ['payment-open-invoices', selectedParty?._id],
    enabled: modalOpen && Boolean(selectedParty),
    queryFn: () => apiFetch<PartyLedgerResponse>(`/api/parties/${selectedParty!._id}/ledger`),
  });

  const openInvoices = useMemo(
    () =>
      (partyLedgerQuery.data?.openInvoices ?? []).filter((inv) =>
        direction === 'IN' ? inv.invoiceType === 'SALE' : inv.invoiceType === 'PURCHASE'
      ),
    [partyLedgerQuery.data, direction]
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
      const discPaise = rupeesToPaise(discountText || '0');
      setAmountText(paiseToRupeesInput(Math.max(0, totalSelected - discPaise)));
      return next;
    });
  }

  const createMutation = useMutation({
    mutationFn: async () => {
      const allocations = Object.entries(allocMap)
        .filter(([, v]) => v > 0)
        .map(([invoiceId, allocatedPaise]) => ({ invoiceId, allocatedPaise }));
      const proof = needsMobilePaymentProof(mode)
        ? await uploadMobileProofPhoto(proofPhoto)
        : { url: '', publicId: '' };
      return apiFetch<PaymentRecord>('/api/payments', {
        method: 'POST',
        body: JSON.stringify({
          direction,
          partyId: selectedParty!._id,
          amountPaise: rupeesToPaise(amountText || '0'),
          discountPaise: rupeesToPaise(discountText || '0'),
          mode,
          referenceNo: referenceNo.trim(),
          proofImageUrl: proof.url,
          proofImagePublicId: proof.publicId,
          notes: notes.trim(),
          allocations,
        }),
      });
    },
    onSuccess: () => {
      setUpiQrOpen(false);
      setModalOpen(false);
      setAmountText('');
      setDiscountText('');
      setReferenceNo('');
      setProofPhoto(null);
      setNotes('');
      setAllocMap({});
      void queryClient.invalidateQueries({ queryKey: ['payments-all'] });
      void queryClient.invalidateQueries({ queryKey: ['parties-all'] });
      void queryClient.invalidateQueries({ queryKey: ['invoices'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
    onError: (err) => {
      Alert.alert('Payment Error', err instanceof Error ? err.message : 'Unable to save payment');
    },
  });

  const rows = paymentsQuery.data ?? [];
  const pageSize = 20;
  const paged = rows.slice((page - 1) * pageSize, page * pageSize);

  const partyChoices = (partiesQuery.data ?? []).filter(
    (p) =>
      !(p.isWalkIn || /walk[\s-]*in/i.test(p.name)) &&
      (direction === 'IN'
        ? p.type === 'CUSTOMER' || p.type === 'BOTH'
        : p.type === 'SUPPLIER' || p.type === 'BOTH')
  );

  return (
    <View style={styles.container}>
      <View style={styles.top}>
        <View style={styles.rowBetween}>
          <TextInput
            value={search}
            onChangeText={(v) => {
              setSearch(v);
              setPage(1);
            }}
            placeholder="Search receipt #, party, ref..."
            style={[styles.searchInput, { flex: 1 }]}
          />
          <TouchableOpacity onPress={() => setModalOpen(true)} style={styles.addBtn}>
            <Plus size={14} color="#fff" />
            <Text style={styles.addBtnText}>Record</Text>
          </TouchableOpacity>
        </View>
        <View style={[styles.rowGap, { marginTop: 8 }]}>
          {(['ALL', 'IN', 'OUT'] as const).map((t) => (
            <TouchableOpacity
              key={t}
              onPress={() => {
                setDirTab(t);
                setPage(1);
              }}
              style={[styles.chip, dirTab === t && styles.chipActive]}
            >
              <Text style={[styles.chipText, dirTab === t && { color: '#fff' }]}>
                {t === 'ALL' ? 'All' : t === 'IN' ? 'Payment In' : 'Payment Out'}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
        <DateFilterBar
          value={datePreset}
          presets={['TODAY', 'MONTH', 'ALL']}
          onChange={(p) => {
            setDatePreset(p);
            setPage(1);
          }}
        />
      </View>

      <ScrollView
        contentContainerStyle={{ padding: 12, paddingBottom: 28 }}
        refreshControl={
          <RefreshControl
            refreshing={paymentsQuery.isRefetching}
            onRefresh={() => {
              void paymentsQuery.refetch();
            }}
          />
        }
      >
        {paymentsQuery.isLoading ? (
          <ActivityIndicator style={{ marginTop: 30 }} color={theme.colors.primary} />
        ) : (
          paged.map((p) => (
            <View key={p._id} style={styles.card}>
              <View style={{ flex: 1 }}>
                <Text style={styles.title}>
                  {p.paymentNumber} • {p.direction === 'IN' ? 'Received' : 'Paid Out'}
                </Text>
                <Text style={styles.sub}>
                  {p.partyName} • {formatShortDate(p.paymentDate)} • {p.mode}
                  {p.discountPaise > 0 ? ` • Disc ${formatINR(p.discountPaise)}` : ''}
                </Text>
                {Boolean(p.proofImageUrl) && (
                  <TouchableOpacity
                    onPress={() =>
                      setPhotoViewer({
                        url: p.proofImageUrl!,
                        title: `${p.paymentNumber} — Proof Photo`,
                      })
                    }
                    style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4 }}
                  >
                    <ImageIcon size={12} color={theme.colors.primary} />
                    <Text style={{ fontSize: 11, fontWeight: '800', color: theme.colors.primary }}>
                      View Proof Photo
                    </Text>
                  </TouchableOpacity>
                )}
              </View>
              <Text
                style={[
                  styles.amt,
                  { color: p.direction === 'IN' ? theme.colors.success : theme.colors.danger },
                ]}
              >
                {p.direction === 'IN' ? '+' : '-'}
                {formatINR(p.amountPaise)}
              </Text>
            </View>
          ))
        )}
        <PaginatorBar page={page} totalItems={rows.length} pageSize={pageSize} onPageChange={setPage} />
      </ScrollView>

      <Modal visible={modalOpen} transparent animationType="slide">
        <View style={[styles.modalBg, { paddingTop: Math.max(insets.top, 14), paddingBottom: Math.max(insets.bottom, 14) }]}>
          <View style={[styles.modalCard, { maxHeight: '90%' }]}>
            <View style={styles.rowBetween}>
              <Text style={styles.modalTitle}>Record Payment</Text>
              <TouchableOpacity
                onPress={() => {
                  setUpiQrOpen(false);
                  setModalOpen(false);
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
                      setSelectedParty(null);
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

              <Text style={styles.label}>Select Party</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                {partyChoices.map((p) => {
                  const active = selectedParty?._id === p._id;
                  return (
                    <TouchableOpacity
                      key={p._id}
                      onPress={() => {
                        setSelectedParty(p);
                        setAllocMap({});
                      }}
                      style={[styles.chip, active && styles.chipActive]}
                    >
                      <Text style={[styles.chipText, active && { color: '#fff' }]}>{p.name}</Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>

              {openInvoices.length > 0 && (
                <View style={styles.allocBox}>
                  <Text style={styles.label}>Link Open Bills ({openInvoices.length})</Text>
                  {openInvoices.map((inv) => {
                    const checked = Boolean(allocMap[inv._id]);
                    return (
                      <TouchableOpacity
                        key={inv._id}
                        onPress={() => toggleInvoiceAlloc(inv._id, inv.balanceDuePaise)}
                        style={[styles.allocRow, checked && styles.allocRowActive]}
                      >
                        <Text style={styles.allocNo}>{inv.invoiceNumber}</Text>
                        <Text style={styles.allocDue}>Due {formatINR(inv.balanceDuePaise)}</Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              )}

              <View style={styles.rowGap}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.label}>Paid Amount (₹)</Text>
                  <TextInput
                    value={amountText}
                    onChangeText={setAmountText}
                    keyboardType="decimal-pad"
                    placeholder="0.00"
                    style={styles.input}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.label}>Settlement Disc (₹)</Text>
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
                {direction === 'IN' && mode === 'UPI' && (
                  <TouchableOpacity onPress={() => setUpiQrOpen(true)} style={styles.showQrPill}>
                    <QrCode size={13} color={theme.colors.primary} />
                    <Text style={styles.showQrText}>Show QR</Text>
                  </TouchableOpacity>
                )}
              </View>
              <View style={[styles.rowGap, { flexWrap: 'wrap' }]}>
                {MODES.map((m) => (
                  <TouchableOpacity
                    key={m}
                    onPress={() => {
                      setMode(m);
                      if (m === 'UPI' && direction === 'IN') {
                        setUpiQrOpen(true);
                      }
                    }}
                    style={[styles.chip, mode === m && styles.chipActive]}
                  >
                    <Text style={[styles.chipText, mode === m && { color: '#fff' }]}>{m}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              <Text style={styles.label}>Reference No (Optional)</Text>
              <TextInput value={referenceNo} onChangeText={setReferenceNo} placeholder="UTR / Ref #" style={styles.input} />
              {needsMobilePaymentProof(mode) && (
                <ProofImagePicker
                  value={proofPhoto}
                  onChange={setProofPhoto}
                  label={
                    mode === 'CHEQUE'
                      ? 'Cheque Photo (Optional)'
                      : 'Bank Transfer Proof (Optional)'
                  }
                />
              )}
              <Text style={styles.label}>Notes</Text>
              <TextInput value={notes} onChangeText={setNotes} placeholder="Optional note" style={styles.input} />
              <TouchableOpacity
                onPress={() => {
                  if (!selectedParty) {
                    Alert.alert('Select Party', 'Pick a party first.');
                    return;
                  }
                  createMutation.mutate();
                }}
                style={styles.saveBtn}
              >
                <Text style={styles.saveBtnText}>Save Payment</Text>
              </TouchableOpacity>
            </ScrollView>
          </View>
          <UpiQrPopup
            asModal={false}
            visible={upiQrOpen && direction === 'IN'}
            onClose={() => setUpiQrOpen(false)}
            upiId={profileQuery.data?.upiId}
            payeeName={profileQuery.data?.upiPayeeName}
            tradeName={profileQuery.data?.tradeName}
            amountPaise={rupeesToPaise(amountText || '0')}
            referenceLabel="PAYMENT-IN"
            note={notes || 'Payment Receipt'}
            onConfirm={
              rupeesToPaise(amountText || '0') > 0
                ? () => {
                    if (!selectedParty) {
                      Alert.alert('Select Party', 'Pick a party first.');
                      return;
                    }
                    setUpiQrOpen(false);
                    createMutation.mutate();
                  }
                : undefined
            }
            confirmLabel="Done • Save Payment"
            confirmBusy={createMutation.isPending}
          />
        </View>
      </Modal>
      <ProofPhotoModal photo={photoViewer} onClose={() => setPhotoViewer(null)} />
    </View>
  );
}

const styles = StyleSheet.create({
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
  chip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  chipActive: { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary },
  chipText: { fontSize: 11, fontWeight: '700', color: theme.colors.text },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: theme.colors.primary,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 10,
  },
  addBtnText: { color: '#fff', fontSize: 12, fontWeight: '800' },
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
  title: { fontSize: 13, fontWeight: '800', color: theme.colors.text },
  sub: { fontSize: 11, color: theme.colors.textMuted, marginTop: 2 },
  amt: { fontSize: 15, fontWeight: '900' },
  allocBox: {
    marginTop: 8,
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
});
