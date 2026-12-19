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
import { Image as ImageIcon, Plus, Trash2, X } from 'lucide-react-native';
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
import { EXPENSE_CATEGORIES, formatINR, rupeesToPaise, type ExpenseCategory } from '../shared';
import { theme } from '../theme';
import type { ExpenseRecord } from '../types/api';
import {
  buildDateQueryString,
  formatShortDate,
  type DateFilterPreset,
} from '../utils/datePresets';
import { useDebouncedValue } from '../utils/useDebouncedValue';

const PAY_MODES = ['CASH', 'UPI', 'BANK_TRANSFER', 'CHEQUE'] as const;

export function ExpensesScreen() {
  const insets = useSafeAreaInsets();
  const [datePreset, setDatePreset] = useState<DateFilterPreset>('ALL');
  const [catFilter, setCatFilter] = useState('');
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search, 300);
  const [page, setPage] = useState(1);
  const [modalOpen, setModalOpen] = useState(false);

  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<ExpenseCategory>('OTHER');
  const [amountText, setAmountText] = useState('');
  const [gstText, setGstText] = useState('');
  const [vendorName, setVendorName] = useState('');
  const [paymentMode, setPaymentMode] = useState<(typeof PAY_MODES)[number]>('CASH');
  const [referenceNo, setReferenceNo] = useState('');
  const [notes, setNotes] = useState('');
  const [proofPhoto, setProofPhoto] = useState<CompressedMobilePhoto | null>(null);
  const [photoViewer, setPhotoViewer] = useState<{ url: string; title: string } | null>(null);

  const qs = buildDateQueryString(datePreset, {
    category: catFilter,
    search: debouncedSearch.trim(),
  });
  const expensesQuery = useQuery({
    queryKey: ['expenses', datePreset, catFilter, debouncedSearch],
    queryFn: () => apiFetch<ExpenseRecord[]>(`/api/expenses${qs}`),
  });

  const createMutation = useMutation({
    mutationFn: async () => {
      const proof = needsMobilePaymentProof(paymentMode)
        ? await uploadMobileProofPhoto(proofPhoto)
        : { url: '', publicId: '' };
      return apiFetch<ExpenseRecord>('/api/expenses', {
        method: 'POST',
        body: JSON.stringify({
          title: title.trim(),
          category,
          amountPaise: rupeesToPaise(amountText || '0'),
          gstPaise: rupeesToPaise(gstText || '0'),
          vendorName: vendorName.trim(),
          paymentMode,
          referenceNo: referenceNo.trim(),
          proofImageUrl: proof.url,
          proofImagePublicId: proof.publicId,
          notes: notes.trim(),
        }),
      });
    },
    onSuccess: () => {
      setModalOpen(false);
      setTitle('');
      setAmountText('');
      setGstText('');
      setVendorName('');
      setReferenceNo('');
      setProofPhoto(null);
      setNotes('');
      void queryClient.invalidateQueries({ queryKey: ['expenses'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      void queryClient.invalidateQueries({ queryKey: ['day-book'] });
    },
    onError: (err) => {
      Alert.alert('Expense Error', err instanceof Error ? err.message : 'Unable to save expense');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/expenses/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['expenses'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      void queryClient.invalidateQueries({ queryKey: ['day-book'] });
    },
    onError: (err) => {
      Alert.alert('Delete Failed', err instanceof Error ? err.message : 'Unable to delete expense');
    },
  });

  const rows = expensesQuery.data ?? [];
  const totalPaise = useMemo(() => rows.reduce((s, r) => s + r.amountPaise, 0), [rows]);
  const pageSize = 20;
  const paged = rows.slice((page - 1) * pageSize, page * pageSize);

  return (
    <View style={styles.container}>
      <View style={styles.top}>
        <View style={styles.rowBetween}>
          <View>
            <Text style={styles.summaryLabel}>Filtered Expenses ({rows.length})</Text>
            <Text style={styles.summaryVal}>{formatINR(totalPaise)}</Text>
          </View>
          <TouchableOpacity onPress={() => setModalOpen(true)} style={styles.addBtn}>
            <Plus size={14} color="#fff" />
            <Text style={styles.addBtnText}>Add Expense</Text>
          </TouchableOpacity>
        </View>
        <TextInput
          value={search}
          onChangeText={(v) => {
            setSearch(v);
            setPage(1);
          }}
          placeholder="Search title, vendor, EXP #..."
          style={[styles.input, { marginTop: 8 }]}
        />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 8 }} contentContainerStyle={{ gap: 6 }}>
          <TouchableOpacity
            onPress={() => {
              setCatFilter('');
              setPage(1);
            }}
            style={[styles.chip, catFilter === '' && styles.chipActive]}
          >
            <Text style={[styles.chipText, catFilter === '' && { color: '#fff' }]}>All</Text>
          </TouchableOpacity>
          {EXPENSE_CATEGORIES.map((c) => (
            <TouchableOpacity
              key={c}
              onPress={() => {
                setCatFilter(c);
                setPage(1);
              }}
              style={[styles.chip, catFilter === c && styles.chipActive]}
            >
              <Text style={[styles.chipText, catFilter === c && { color: '#fff' }]}>{c}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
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
            refreshing={expensesQuery.isRefetching}
            onRefresh={() => {
              void expensesQuery.refetch();
            }}
          />
        }
      >
        {expensesQuery.isLoading ? (
          <ActivityIndicator style={{ marginTop: 30 }} color={theme.colors.primary} />
        ) : (
          paged.map((exp) => (
            <View key={exp._id} style={styles.card}>
              <View style={{ flex: 1 }}>
                <Text style={styles.title}>{exp.title}</Text>
                <Text style={styles.sub}>
                  {exp.expenseNumber} • {exp.category} • {exp.paymentMode} •{' '}
                  {formatShortDate(exp.expenseDate)}
                  {exp.vendorName ? ` • ${exp.vendorName}` : ''}
                </Text>
                {Boolean(exp.proofImageUrl) && (
                  <TouchableOpacity
                    onPress={() =>
                      setPhotoViewer({
                        url: exp.proofImageUrl!,
                        title: `${exp.expenseNumber} — Proof Photo`,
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
              <View style={{ alignItems: 'flex-end', gap: 6 }}>
                <Text style={styles.amt}>{formatINR(exp.amountPaise)}</Text>
                <TouchableOpacity
                  onPress={() =>
                    Alert.alert('Delete Expense', `Delete ${exp.title}?`, [
                      { text: 'Cancel', style: 'cancel' },
                      {
                        text: 'Delete',
                        style: 'destructive',
                        onPress: () => deleteMutation.mutate(exp._id),
                      },
                    ])
                  }
                >
                  <Trash2 size={15} color={theme.colors.danger} />
                </TouchableOpacity>
              </View>
            </View>
          ))
        )}
        <PaginatorBar page={page} totalItems={rows.length} pageSize={pageSize} onPageChange={setPage} />
      </ScrollView>

      <Modal visible={modalOpen} transparent animationType="slide">
        <View style={[styles.modalBg, { paddingTop: Math.max(insets.top, 14), paddingBottom: Math.max(insets.bottom, 14) }]}>
          <View style={[styles.modalCard, { maxHeight: '90%' }]}>
            <View style={styles.rowBetween}>
              <Text style={styles.modalTitle}>Add Expense</Text>
              <TouchableOpacity onPress={() => setModalOpen(false)}>
                <X size={20} color={theme.colors.text} />
              </TouchableOpacity>
            </View>
            <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
              <Text style={styles.label}>Description *</Text>
              <TextInput value={title} onChangeText={setTitle} placeholder="e.g. Shop Electricity" style={styles.input} />
              <Text style={styles.label}>Category</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                {EXPENSE_CATEGORIES.map((c) => (
                  <TouchableOpacity
                    key={c}
                    onPress={() => setCategory(c)}
                    style={[styles.chip, category === c && styles.chipActive]}
                  >
                    <Text style={[styles.chipText, category === c && { color: '#fff' }]}>{c}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.label}>Amount (₹) *</Text>
                  <TextInput value={amountText} onChangeText={setAmountText} keyboardType="decimal-pad" placeholder="0.00" style={styles.input} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.label}>GST Included (₹)</Text>
                  <TextInput value={gstText} onChangeText={setGstText} keyboardType="decimal-pad" placeholder="0.00" style={styles.input} />
                </View>
              </View>
              <Text style={styles.label}>Payment Mode</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                {PAY_MODES.map((m) => (
                  <TouchableOpacity
                    key={m}
                    onPress={() => setPaymentMode(m)}
                    style={[styles.chip, paymentMode === m && styles.chipActive]}
                  >
                    <Text style={[styles.chipText, paymentMode === m && { color: '#fff' }]}>{m}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              <Text style={styles.label}>Vendor (Optional)</Text>
              <TextInput value={vendorName} onChangeText={setVendorName} placeholder="Optional" style={styles.input} />
              <Text style={styles.label}>Reference No (Optional)</Text>
              <TextInput value={referenceNo} onChangeText={setReferenceNo} placeholder="Receipt / UTR #" style={styles.input} />
              {needsMobilePaymentProof(paymentMode) && (
                <ProofImagePicker
                  value={proofPhoto}
                  onChange={setProofPhoto}
                  label={
                    paymentMode === 'CHEQUE'
                      ? 'Cheque Photo (Optional)'
                      : 'Bank Transfer Proof (Optional)'
                  }
                />
              )}
              <Text style={styles.label}>Notes (Optional)</Text>
              <TextInput value={notes} onChangeText={setNotes} placeholder="Optional remarks" style={styles.input} />
              <TouchableOpacity onPress={() => createMutation.mutate()} style={styles.saveBtn}>
                <Text style={styles.saveBtnText}>Save Expense</Text>
              </TouchableOpacity>
            </ScrollView>
          </View>
        </View>
      </Modal>
      <ProofPhotoModal photo={photoViewer} onClose={() => setPhotoViewer(null)} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.bg },
  top: { padding: 12, backgroundColor: '#fff', borderBottomWidth: 1, borderBottomColor: theme.colors.border },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  summaryLabel: { fontSize: 11, color: theme.colors.textMuted },
  summaryVal: { fontSize: 18, fontWeight: '900', color: theme.colors.danger },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: theme.colors.primary,
    paddingHorizontal: 12,
    paddingVertical: 8,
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
  title: { fontSize: 14, fontWeight: '800', color: theme.colors.text },
  sub: { fontSize: 11, color: theme.colors.textMuted, marginTop: 2 },
  amt: { fontSize: 15, fontWeight: '900', color: theme.colors.danger },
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
  chip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  chipActive: { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary },
  chipText: { fontSize: 11, fontWeight: '700', color: theme.colors.text },
  saveBtn: {
    marginTop: 14,
    backgroundColor: theme.colors.primary,
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: 'center',
  },
  saveBtnText: { color: '#fff', fontWeight: '800', fontSize: 14 },
});
