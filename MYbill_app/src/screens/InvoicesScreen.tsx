import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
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
import * as ImagePicker from 'expo-image-picker';
import { SaveFormat, manipulateAsync } from 'expo-image-manipulator';
import { ArrowRightLeft, Camera, Image as ImageIcon, Plus, Trash2, X } from 'lucide-react-native';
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
import { useDebouncedValue } from '../utils/useDebouncedValue';

const TYPE_TABS = ['ALL', 'SALE', 'PURCHASE', 'ESTIMATE', 'CREDIT_NOTE'] as const;
const STATUS_TABS = ['ALL', 'PAID', 'PARTIAL', 'UNPAID'] as const;
const PAY_MODES = ['CASH', 'UPI', 'BANK_TRANSFER', 'CHEQUE'] as const;

export function InvoicesScreen() {
  const insets = useSafeAreaInsets();
  const [typeFilter, setTypeFilter] = useState<(typeof TYPE_TABS)[number]>('ALL');
  const [statusFilter, setStatusFilter] = useState<(typeof STATUS_TABS)[number]>('ALL');
  const [datePreset, setDatePreset] = useState<DateFilterPreset>('ALL');
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search, 300);
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<InvoiceRecord | null>(null);

  // Quick Purchase modal state
  const [qpOpen, setQpOpen] = useState(false);
  const [vendorName, setVendorName] = useState('');
  const [vendorBillNo, setVendorBillNo] = useState('');
  const [totalText, setTotalText] = useState('');
  const [paidText, setPaidText] = useState('');
  const [qpMode, setQpMode] = useState<(typeof PAY_MODES)[number]>('CASH');
  const [qpPhoto, setQpPhoto] = useState<{
    uri: string;
    dataUrl: string;
    sizeKb: number;
  } | null>(null);
  const [compressingPhoto, setCompressingPhoto] = useState(false);

  const queryString = buildDateQueryString(datePreset, {
    type: typeFilter === 'ALL' ? '' : typeFilter,
    status: statusFilter === 'ALL' ? '' : statusFilter,
    search: debouncedSearch.trim(),
  });

  const invoicesQuery = useQuery({
    queryKey: ['invoices', typeFilter, statusFilter, datePreset, debouncedSearch],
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

  async function handlePickQuickPurchasePhoto(useCamera: boolean) {
    try {
      if (useCamera) {
        const perm = await ImagePicker.requestCameraPermissionsAsync();
        if (!perm.granted) {
          Alert.alert('Camera Permission', 'Allow camera access to capture bill photos.');
          return;
        }
      } else {
        const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!perm.granted) {
          Alert.alert('Gallery Permission', 'Allow photo library access to pick bill photos.');
          return;
        }
      }

      const picked = useCamera
        ? await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 1 })
        : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });

      if (picked.canceled || !picked.assets?.[0]) return;
      const asset = picked.assets[0];
      setCompressingPhoto(true);
      const actions =
        asset.width && asset.width > 1400 ? [{ resize: { width: 1400 } }] : [];
      const manipulated = await manipulateAsync(asset.uri, actions, {
        compress: 0.7,
        format: SaveFormat.JPEG,
        base64: true,
      });

      if (!manipulated.base64) {
        throw new Error('Unable to compress selected image.');
      }

      const sizeKb = Math.max(1, Math.round((manipulated.base64.length * 3) / 4 / 1024));
      setQpPhoto({
        uri: manipulated.uri,
        dataUrl: `data:image/jpeg;base64,${manipulated.base64}`,
        sizeKb,
      });
    } catch (err) {
      Alert.alert(
        'Photo Error',
        err instanceof Error ? err.message : 'Could not load/compress photo'
      );
    } finally {
      setCompressingPhoto(false);
    }
  }

  const qpMutation = useMutation({
    mutationFn: async () => {
      let billImageUrl = '';
      let billImagePublicId = '';
      if (qpPhoto) {
        const uploaded = await apiFetch<{ url: string; publicId: string }>(
          '/api/uploads/bill-image',
          {
            method: 'POST',
            body: JSON.stringify({ imageDataUrl: qpPhoto.dataUrl }),
          }
        );
        billImageUrl = uploaded.url;
        billImagePublicId = uploaded.publicId;
      }

      return apiFetch<InvoiceRecord>('/api/invoices/quick-purchase', {
        method: 'POST',
        body: JSON.stringify({
          vendorName: vendorName.trim(),
          vendorBillNo: vendorBillNo.trim(),
          totalAmountPaise: qpTotalPaise,
          paidPaise: qpPaidPaise,
          paymentMode: qpMode,
          paymentRef: '',
          notes: 'Quick Purchase (Mobile)',
          billImageUrl,
          billImagePublicId,
        }),
      });
    },
    onSuccess: (created) => {
      setQpOpen(false);
      setVendorName('');
      setVendorBillNo('');
      setTotalText('');
      setPaidText('');
      setQpPhoto(null);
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
                  {inv.billImageUrl ? ' • Photo' : ''}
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
        <View style={[styles.modalBg, { paddingTop: Math.max(insets.top, 14), paddingBottom: Math.max(insets.bottom, 14) }]}>
          <View style={[styles.modalCard, { maxHeight: '90%' }]}>
            <View style={styles.rowBetween}>
              <Text style={styles.modalTitle}>Quick Purchase</Text>
              <TouchableOpacity onPress={() => setQpOpen(false)}>
                <X size={20} color={theme.colors.text} />
              </TouchableOpacity>
            </View>
            <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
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

              <Text style={styles.label}>Bill Photo (Optional • Compressed to Cloudinary)</Text>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <TouchableOpacity
                  onPress={() => void handlePickQuickPurchasePhoto(true)}
                  disabled={compressingPhoto}
                  style={styles.photoBtn}
                >
                  <Camera size={14} color={theme.colors.primary} />
                  <Text style={styles.photoBtnText}>Camera</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => void handlePickQuickPurchasePhoto(false)}
                  disabled={compressingPhoto}
                  style={styles.photoBtn}
                >
                  <ImageIcon size={14} color={theme.colors.primary} />
                  <Text style={styles.photoBtnText}>Gallery</Text>
                </TouchableOpacity>
                {compressingPhoto && (
                  <ActivityIndicator size="small" color={theme.colors.primary} />
                )}
              </View>

              {qpPhoto && (
                <View style={styles.photoPreviewRow}>
                  <Image source={{ uri: qpPhoto.uri }} style={styles.photoThumb} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.photoInfoTitle}>Bill Image Ready</Text>
                    <Text style={styles.photoInfoSub}>Compressed: ~{qpPhoto.sizeKb} KB</Text>
                  </View>
                  <TouchableOpacity onPress={() => setQpPhoto(null)} style={{ padding: 6 }}>
                    <Trash2 size={16} color={theme.colors.danger} />
                  </TouchableOpacity>
                </View>
              )}

              <TouchableOpacity
                onPress={() => qpMutation.mutate()}
                disabled={qpMutation.isPending || compressingPhoto}
                style={styles.saveBtn}
              >
                <Text style={styles.saveBtnText}>
                  {qpMutation.isPending ? 'Saving...' : 'Save Quick Purchase'}
                </Text>
              </TouchableOpacity>
            </ScrollView>
          </View>
        </View>
      </Modal>

      <InvoiceDetailModal
        visible={Boolean(selected)}
        invoice={selected}
        profile={profileQuery.data}
        onClose={() => setSelected(null)}
        onInvoiceUpdated={(updated) => setSelected(updated)}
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
  photoBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.primarySoft,
  },
  photoBtnText: { fontSize: 12, fontWeight: '800', color: theme.colors.primary },
  photoPreviewRow: {
    marginTop: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 8,
    borderRadius: 10,
    backgroundColor: '#f9fafb',
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  photoThumb: { width: 48, height: 48, borderRadius: 6, backgroundColor: '#e5e7eb' },
  photoInfoTitle: { fontSize: 12, fontWeight: '800', color: theme.colors.text },
  photoInfoSub: { fontSize: 11, fontWeight: '700', color: theme.colors.success },
});
