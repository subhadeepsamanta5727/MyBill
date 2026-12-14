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
import { useMutation, useQuery } from '@tanstack/react-query';
import { ArrowRightLeft, Plus, X } from 'lucide-react-native';
import { apiFetch, queryClient } from '../api/client';
import { DateFilterBar } from '../components/DateFilterBar';
import { InvoiceDetailModal } from '../components/InvoiceDetailModal';
import { PaginatorBar } from '../components/PaginatorBar';
import { formatINR, rupeesToPaise } from '../shared';
import { theme } from '../theme';
import type { BusinessProfileDto, InvoiceRecord } from '../types/api';
import {
  buildDateQueryString,
  formatShortDate,
  type DateFilterPreset,
} from '../utils/datePresets';

const TYPE_TABS = ['ALL', 'SALE', 'PURCHASE', 'ESTIMATE', 'CREDIT_NOTE'] as const;
const STATUS_TABS = ['ALL', 'PAID', 'PARTIAL', 'UNPAID'] as const;
const PAY_MODES = ['CASH', 'UPI', 'CARD', 'BANK_TRANSFER', 'CHEQUE'] as const;

export function InvoicesScreen() {
  const [typeFilter, setTypeFilter] = useState<(typeof TYPE_TABS)[number]>('ALL');
  const [statusFilter, setStatusFilter] = useState<(typeof STATUS_TABS)[number]>('ALL');
  const [datePreset, setDatePreset] = useState<DateFilterPreset>('ALL');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<InvoiceRecord | null>(null);

  // Quick Purchase modal state
  const [qpOpen, setQpOpen] = useState(false);
  const [vendorName, setVendorName] = useState('');
  const [vendorBillNo, setVendorBillNo] = useState('');
  const [totalText, setTotalText] = useState('');
  const [paidText, setPaidText] = useState('');
  const [qpMode, setQpMode] = useState<(typeof PAY_MODES)[number]>('CASH');

  const queryString = buildDateQueryString(datePreset, {
    type: typeFilter === 'ALL' ? '' : typeFilter,
    status: statusFilter === 'ALL' ? '' : statusFilter,
    search: search.trim(),
  });

  const invoicesQuery = useQuery({
    queryKey: ['invoices', typeFilter, statusFilter, datePreset, search],
    queryFn: () => apiFetch<InvoiceRecord[]>(`/api/invoices${queryString}`),
  });

  const profileQuery = useQuery({
    queryKey: ['business-profile'],
    queryFn: () => apiFetch<BusinessProfileDto>('/api/business-profile'),
  });

  const convertMutation = useMutation({
    mutationFn: (id: string) =>
      apiFetch<InvoiceRecord>(`/api/invoices/${id}/convert-to-invoice`, {
        method: 'POST',
      }),
    onSuccess: (converted) => {
      Alert.alert('Converted', `Estimate converted to ${converted.invoiceNumber}`);
      setSelected(converted);
      void queryClient.invalidateQueries({ queryKey: ['invoices'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      void queryClient.invalidateQueries({ queryKey: ['items-all'] });
    },
    onError: (err) => {
      Alert.alert('Conversion Error', err instanceof Error ? err.message : 'Unable to convert');
    },
  });

  const qpTotalPaise = Math.max(0, rupeesToPaise(totalText || '0'));
  const qpPaidPaise = Math.min(qpTotalPaise, Math.max(0, rupeesToPaise(paidText || '0')));
  const qpBalancePaise = Math.max(0, qpTotalPaise - qpPaidPaise);

  const qpMutation = useMutation({
    mutationFn: () =>
      apiFetch<InvoiceRecord>('/api/invoices/quick-purchase', {
        method: 'POST',
        body: JSON.stringify({
          vendorName: vendorName.trim(),
          vendorBillNo: vendorBillNo.trim(),
          totalAmountPaise: qpTotalPaise,
          paidPaise: qpPaidPaise,
          paymentMode: qpMode,
          paymentRef: '',
          notes: 'Quick Purchase (Mobile)',
        }),
      }),
    onSuccess: (created) => {
      setQpOpen(false);
      setVendorName('');
      setVendorBillNo('');
      setTotalText('');
      setPaidText('');
      setSelected(created);
      void queryClient.invalidateQueries({ queryKey: ['invoices'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
    onError: (err) => {
      Alert.alert('Quick Purchase Error', err instanceof Error ? err.message : 'Failed to save');
    },
  });

  const rows = invoicesQuery.data ?? [];
  const pageSize = 20;
  const pagedRows = useMemo(
    () => rows.slice((page - 1) * pageSize, page * pageSize),
    [rows, page]
  );

  return (
    <View style={styles.container}>
      <View style={styles.topControls}>
        <View style={styles.searchRow}>
          <TextInput
            value={search}
            onChangeText={(v) => {
              setSearch(v);
              setPage(1);
            }}
            placeholder="Search bill #, challan, party..."
            style={[styles.searchInput, { flex: 1 }]}
          />
          <TouchableOpacity onPress={() => setQpOpen(true)} style={styles.qpBtn}>
            <Plus size={14} color="#fff" />
            <Text style={styles.qpBtnText}>Quick Purchase</Text>
          </TouchableOpacity>
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 8 }} contentContainerStyle={{ gap: 6 }}>
          {TYPE_TABS.map((t) => {
            const active = t === typeFilter;
            return (
              <TouchableOpacity
                key={t}
                onPress={() => {
                  setTypeFilter(t);
                  setPage(1);
                }}
                style={[styles.chip, active && styles.chipActive]}
              >
                <Text style={[styles.chipText, active && { color: '#fff' }]}>
                  {t === 'CREDIT_NOTE' ? 'CREDIT NOTE' : t}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 6 }} contentContainerStyle={{ gap: 6 }}>
          {STATUS_TABS.map((s) => {
            const active = s === statusFilter;
            return (
              <TouchableOpacity
                key={s}
                onPress={() => {
                  setStatusFilter(s);
                  setPage(1);
                }}
                style={[styles.chip, active && styles.statusChipActive]}
              >
                <Text style={[styles.chipText, active && { color: theme.colors.primaryDark }]}>
                  {s === 'ALL' ? 'All Status' : s}
                </Text>
              </TouchableOpacity>
            );
          })}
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
            refreshing={invoicesQuery.isRefetching}
            onRefresh={() => {
              void invoicesQuery.refetch();
            }}
          />
        }
      >
        {invoicesQuery.isLoading ? (
          <ActivityIndicator style={{ marginTop: 30 }} color={theme.colors.primary} />
        ) : pagedRows.length === 0 ? (
          <Text style={styles.empty}>No bills match the current filters.</Text>
        ) : (
          pagedRows.map((inv) => (
            <TouchableOpacity key={inv._id} style={styles.card} onPress={() => setSelected(inv)}>
              <View style={{ flex: 1 }}>
                <Text style={styles.title}>
                  {inv.invoiceNumber} • {inv.invoiceType}
                </Text>
                <Text style={styles.sub}>
                  {inv.customerSnapshot.name} • {formatShortDate(inv.invoiceDate)}
                  {inv.challanNumber ? ` • Chn: ${inv.challanNumber}` : ''}
                </Text>
                {inv.balanceDuePaise > 0 && (
                  <Text style={styles.due}>Due: {formatINR(inv.balanceDuePaise)}</Text>
                )}
                {inv.invoiceType === 'ESTIMATE' && inv.paymentStatus !== 'CONVERTED' && (
                  <TouchableOpacity
                    onPress={() => convertMutation.mutate(inv._id)}
                    style={styles.convertBtn}
                  >
                    <ArrowRightLeft size={11} color={theme.colors.primary} />
                    <Text style={styles.convertText}>Convert to Sale Bill</Text>
                  </TouchableOpacity>
                )}
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <Text style={styles.amt}>{formatINR(inv.grandTotalPaise)}</Text>
                <Text style={styles.status}>{inv.paymentStatus}</Text>
              </View>
            </TouchableOpacity>
          ))
        )}

        <PaginatorBar page={page} totalItems={rows.length} pageSize={pageSize} onPageChange={setPage} />
      </ScrollView>

      <Modal visible={qpOpen} transparent animationType="slide">
        <View style={styles.modalBg}>
          <View style={styles.modalCard}>
            <View style={styles.rowBetween}>
              <Text style={styles.modalTitle}>Quick Purchase</Text>
              <TouchableOpacity onPress={() => setQpOpen(false)}>
                <X size={20} color={theme.colors.text} />
              </TouchableOpacity>
            </View>
            <Text style={styles.label}>Vendor Name</Text>
            <TextInput
              value={vendorName}
              onChangeText={setVendorName}
              placeholder="e.g. Wholesale Traders"
              style={styles.input}
            />
            <Text style={styles.label}>Vendor Bill No (Optional)</Text>
            <TextInput
              value={vendorBillNo}
              onChangeText={setVendorBillNo}
              placeholder="e.g. SUP-412"
              style={styles.input}
            />
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <View style={{ flex: 1 }}>
                <Text style={styles.label}>Total Amount (₹)</Text>
                <TextInput
                  value={totalText}
                  onChangeText={setTotalText}
                  keyboardType="decimal-pad"
                  placeholder="0.00"
                  style={styles.input}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.label}>Paid Amount (₹)</Text>
                <TextInput
                  value={paidText}
                  onChangeText={setPaidText}
                  keyboardType="decimal-pad"
                  placeholder="0.00"
                  style={styles.input}
                />
              </View>
            </View>
            {qpTotalPaise > 0 && (
              <Text style={styles.qpBalance}>
                Balance Payable: {formatINR(qpBalancePaise)}
              </Text>
            )}
            <Text style={styles.label}>Payment Mode</Text>
            <View style={styles.typeRow}>
              {PAY_MODES.map((m) => (
                <TouchableOpacity
                  key={m}
                  onPress={() => setQpMode(m)}
                  style={[styles.chip, qpMode === m && styles.chipActive]}
                >
                  <Text style={[styles.chipText, qpMode === m && { color: '#fff' }]}>{m}</Text>
                </TouchableOpacity>
              ))}
            </View>
            <TouchableOpacity
              onPress={() => qpMutation.mutate()}
              disabled={qpMutation.isPending}
              style={styles.saveBtn}
            >
              <Text style={styles.saveBtnText}>
                {qpMutation.isPending ? 'Saving...' : 'Save Quick Purchase'}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      <InvoiceDetailModal
        visible={Boolean(selected)}
        invoice={selected}
        profile={profileQuery.data}
        onClose={() => setSelected(null)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.bg },
  topControls: { padding: 12, backgroundColor: '#fff', borderBottomWidth: 1, borderBottomColor: theme.colors.border },
  searchRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  searchInput: {
    borderWidth: 1,
    borderColor: theme.colors.borderMuted,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 13,
    color: theme.colors.text,
  },
  qpBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: theme.colors.primary,
    paddingHorizontal: 10,
    paddingVertical: 9,
    borderRadius: 10,
  },
  qpBtnText: { color: '#fff', fontSize: 11, fontWeight: '800' },
  typeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 4 },
  chip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  chipActive: { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary },
  statusChipActive: { backgroundColor: theme.colors.primarySoft, borderColor: theme.colors.primary },
  chipText: { fontSize: 11, fontWeight: '700', color: theme.colors.text },
  empty: { textAlign: 'center', color: theme.colors.textMuted, marginTop: 28, fontSize: 13 },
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
  due: { fontSize: 11, fontWeight: '700', color: theme.colors.danger, marginTop: 2 },
  convertBtn: {
    marginTop: 6,
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    backgroundColor: theme.colors.primarySoft,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  convertText: { fontSize: 11, fontWeight: '800', color: theme.colors.primary },
  amt: { fontSize: 15, fontWeight: '900', color: theme.colors.text },
  status: { fontSize: 10, fontWeight: '700', color: theme.colors.primary, marginTop: 2 },
  modalBg: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', padding: 14 },
  modalCard: { backgroundColor: '#fff', borderRadius: 16, padding: 16 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  modalTitle: { fontSize: 16, fontWeight: '800', color: theme.colors.text },
  label: { fontSize: 12, fontWeight: '700', color: theme.colors.text, marginTop: 10, marginBottom: 4 },
  qpBalance: { fontSize: 12, fontWeight: '700', color: theme.colors.warning, marginTop: 6 },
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
});
