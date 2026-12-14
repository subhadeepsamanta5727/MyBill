import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useMutation, useQuery } from '@tanstack/react-query';
import { History, Pencil, Plus, Tag, Trash2, X } from 'lucide-react-native';
import { apiFetch, queryClient } from '../api/client';
import { PaginatorBar } from '../components/PaginatorBar';
import {
  BASE_UNITS,
  GST_RATES,
  SECONDARY_UNITS,
  formatINR,
  paiseToRupeesInput,
  rupeesToPaise,
  type GstRate,
} from '../shared';
import { theme } from '../theme';
import type { CategoryRecord, ItemRecord, StockLedgerEntry } from '../types/api';
import { formatShortDate } from '../utils/datePresets';

export function ItemsScreen() {
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('');
  const [page, setPage] = useState(1);

  // Add/Edit Item modal
  const [itemModalOpen, setItemModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [sku, setSku] = useState('');
  const [barcode, setBarcode] = useState('');
  const [hsnCode, setHsnCode] = useState('');
  const [category, setCategory] = useState('');
  const [gstRate, setGstRate] = useState<GstRate>(18);
  const [taxInclusive, setTaxInclusive] = useState(false);
  const [baseUnit, setBaseUnit] = useState('PCS');
  const [secondaryUnit, setSecondaryUnit] = useState('');
  const [conversionFactor, setConversionFactor] = useState('1');
  const [salePrice, setSalePrice] = useState('');
  const [purchasePrice, setPurchasePrice] = useState('');
  const [mrp, setMrp] = useState('');
  const [stock, setStock] = useState('0');
  const [lowThreshold, setLowThreshold] = useState('5');

  // Category modal
  const [catModalOpen, setCatModalOpen] = useState(false);
  const [newCatName, setNewCatName] = useState('');

  // Stock Ledger & Adjust modal
  const [ledgerItem, setLedgerItem] = useState<ItemRecord | null>(null);
  const [adjDelta, setAdjDelta] = useState('');
  const [adjNote, setAdjNote] = useState('Manual stock adjustment');

  const itemsQuery = useQuery({
    queryKey: ['items-all'],
    queryFn: () => apiFetch<ItemRecord[]>('/api/items'),
  });
  const categoriesQuery = useQuery({
    queryKey: ['categories-all'],
    queryFn: () => apiFetch<CategoryRecord[]>('/api/categories'),
  });
  const stockLedgerQuery = useQuery({
    queryKey: ['item-ledger', ledgerItem?._id],
    enabled: Boolean(ledgerItem),
    queryFn: () => apiFetch<StockLedgerEntry[]>(`/api/items/${ledgerItem!._id}/ledger`),
  });

  function openAddItem() {
    setEditingId(null);
    setName('');
    setSku('');
    setBarcode('');
    setHsnCode('');
    setCategory('');
    setGstRate(18);
    setTaxInclusive(false);
    setBaseUnit('PCS');
    setSecondaryUnit('');
    setConversionFactor('1');
    setSalePrice('');
    setPurchasePrice('');
    setMrp('');
    setStock('0');
    setLowThreshold('5');
    setItemModalOpen(true);
  }

  function openEditItem(it: ItemRecord) {
    setEditingId(it._id);
    setName(it.name);
    setSku(it.sku);
    setBarcode(it.barcode ?? '');
    setHsnCode(it.hsnCode ?? '');
    setCategory(it.category ?? '');
    setGstRate(it.gstRate);
    setTaxInclusive(it.taxInclusive);
    setBaseUnit(it.baseUnit);
    setSecondaryUnit(it.secondaryUnit ?? '');
    setConversionFactor(String(it.conversionFactor || 1));
    setSalePrice(paiseToRupeesInput(it.salePricePaise));
    setPurchasePrice(paiseToRupeesInput(it.purchasePricePaise));
    setMrp(it.mrpPaise ? paiseToRupeesInput(it.mrpPaise) : '');
    setStock(String(it.currentStockBase));
    setLowThreshold(String(it.lowStockThresholdBase));
    setItemModalOpen(true);
  }

  const createCatMutation = useMutation({
    mutationFn: () =>
      apiFetch<CategoryRecord>('/api/categories', {
        method: 'POST',
        body: JSON.stringify({ name: newCatName.trim() }),
      }),
    onSuccess: () => {
      setNewCatName('');
      void queryClient.invalidateQueries({ queryKey: ['categories-all'] });
    },
    onError: (err) => {
      Alert.alert('Category Error', err instanceof Error ? err.message : 'Failed to create');
    },
  });

  const deleteCatMutation = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/categories/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['categories-all'] });
    },
    onError: (err) => {
      Alert.alert('Category Error', err instanceof Error ? err.message : 'Failed to delete');
    },
  });

  const saveItemMutation = useMutation({
    mutationFn: () => {
      const payload = {
        name: name.trim(),
        sku: sku.trim(),
        barcode: barcode.trim(),
        hsnCode: hsnCode.trim(),
        category: category.trim(),
        gstRate,
        taxInclusive,
        baseUnit: baseUnit.trim().toUpperCase() || 'PCS',
        secondaryUnit: secondaryUnit.trim().toUpperCase(),
        conversionFactor: Math.max(1, Number(conversionFactor) || 1),
        salePricePaise: rupeesToPaise(salePrice || '0'),
        purchasePricePaise: rupeesToPaise(purchasePrice || '0'),
        mrpPaise: rupeesToPaise(mrp || '0'),
        currentStockBase: Number(stock) || 0,
        lowStockThresholdBase: Math.max(0, Number(lowThreshold) || 0),
      };
      if (editingId) {
        return apiFetch<ItemRecord>(`/api/items/${editingId}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
      }
      return apiFetch<ItemRecord>('/api/items', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    },
    onSuccess: () => {
      setItemModalOpen(false);
      void queryClient.invalidateQueries({ queryKey: ['items-all'] });
      void queryClient.invalidateQueries({ queryKey: ['categories-all'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
    onError: (err) => {
      Alert.alert('Item Error', err instanceof Error ? err.message : 'Failed to save item');
    },
  });

  const adjustStockMutation = useMutation({
    mutationFn: (payload: { itemId: string; baseQtyDelta: number; note: string }) =>
      apiFetch<ItemRecord>('/api/items/adjust-stock', {
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    onSuccess: (updated) => {
      setAdjDelta('');
      setLedgerItem(updated);
      void queryClient.invalidateQueries({ queryKey: ['items-all'] });
      void queryClient.invalidateQueries({ queryKey: ['item-ledger', updated._id] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
    onError: (err) => {
      Alert.alert('Stock Error', err instanceof Error ? err.message : 'Unable to adjust stock');
    },
  });

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (itemsQuery.data ?? []).filter((it) => {
      if (catFilter && (it.category ?? '') !== catFilter) return false;
      if (!q) return true;
      return (
        it.name.toLowerCase().includes(q) ||
        it.sku.toLowerCase().includes(q) ||
        (it.barcode ?? '').toLowerCase().includes(q) ||
        (it.hsnCode ?? '').toLowerCase().includes(q)
      );
    });
  }, [itemsQuery.data, search, catFilter]);

  const pageSize = 20;
  const paged = filtered.slice((page - 1) * pageSize, page * pageSize);

  return (
    <View style={styles.container}>
      <View style={styles.top}>
        <View style={styles.rowGap}>
          <TextInput
            value={search}
            onChangeText={(v) => {
              setSearch(v);
              setPage(1);
            }}
            placeholder="Search name, SKU, barcode, HSN..."
            style={[styles.searchInput, { flex: 1 }]}
          />
          <TouchableOpacity onPress={() => setCatModalOpen(true)} style={styles.outlineBtn}>
            <Tag size={14} color={theme.colors.primary} />
            <Text style={styles.outlineText}>Category</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={openAddItem} style={styles.primaryBtn}>
            <Plus size={14} color="#fff" />
            <Text style={styles.primaryText}>Add Item</Text>
          </TouchableOpacity>
        </View>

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
          {(categoriesQuery.data ?? []).map((c) => {
            const active = catFilter === c.name;
            return (
              <TouchableOpacity
                key={c._id}
                onPress={() => {
                  setCatFilter(c.name);
                  setPage(1);
                }}
                style={[styles.chip, active && styles.chipActive]}
              >
                <Text style={[styles.chipText, active && { color: '#fff' }]}>{c.name}</Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      <ScrollView
        contentContainerStyle={{ padding: 12, paddingBottom: 28 }}
        refreshControl={
          <RefreshControl
            refreshing={itemsQuery.isRefetching}
            onRefresh={() => {
              void itemsQuery.refetch();
            }}
          />
        }
      >
        {itemsQuery.isLoading ? (
          <ActivityIndicator style={{ marginTop: 30 }} color={theme.colors.primary} />
        ) : (
          paged.map((it) => (
            <View key={it._id} style={styles.card}>
              <View style={{ flex: 1 }}>
                <Text style={styles.itemName}>{it.name}</Text>
                <Text style={styles.sub}>
                  SKU: {it.sku}
                  {it.category ? ` • ${it.category}` : ''} • GST {it.gstRate}%
                </Text>
                <Text style={styles.prices}>
                  Sale {formatINR(it.salePricePaise)} | Pur {formatINR(it.purchasePricePaise)}
                  {it.mrpPaise > 0 ? ` | MRP ${formatINR(it.mrpPaise)}` : ''}
                </Text>
              </View>
              <View style={{ alignItems: 'flex-end', gap: 6 }}>
                <Text
                  style={[
                    styles.stockBadge,
                    it.currentStockBase <= it.lowStockThresholdBase && styles.stockLow,
                  ]}
                >
                  {it.currentStockBase} {it.baseUnit}
                </Text>
                <View style={styles.rowGap}>
                  <TouchableOpacity onPress={() => openEditItem(it)} style={styles.iconActionBtn}>
                    <Pencil size={13} color={theme.colors.primary} />
                  </TouchableOpacity>
                  <TouchableOpacity onPress={() => setLedgerItem(it)} style={styles.iconActionBtn}>
                    <History size={13} color={theme.colors.text} />
                  </TouchableOpacity>
                </View>
              </View>
            </View>
          ))
        )}
        <PaginatorBar page={page} totalItems={filtered.length} pageSize={pageSize} onPageChange={setPage} />
      </ScrollView>

      {/* Categories Manager Modal */}
      <Modal visible={catModalOpen} transparent animationType="fade">
        <View style={styles.modalBg}>
          <View style={styles.modalCard}>
            <View style={styles.rowBetween}>
              <Text style={styles.modalTitle}>Categories</Text>
              <TouchableOpacity onPress={() => setCatModalOpen(false)}>
                <X size={20} color={theme.colors.text} />
              </TouchableOpacity>
            </View>
            <View style={[styles.rowGap, { marginTop: 10 }]}>
              <TextInput
                value={newCatName}
                onChangeText={setNewCatName}
                placeholder="New category name"
                style={[styles.input, { flex: 1 }]}
              />
              <TouchableOpacity
                onPress={() => {
                  if (newCatName.trim()) createCatMutation.mutate();
                }}
                style={styles.primaryBtn}
              >
                <Text style={styles.primaryText}>Add</Text>
              </TouchableOpacity>
            </View>
            <ScrollView style={{ maxHeight: 260, marginTop: 12 }}>
              {(categoriesQuery.data ?? []).map((c) => (
                <View key={c._id} style={styles.catRow}>
                  <Text style={styles.itemName}>{c.name}</Text>
                  <TouchableOpacity onPress={() => deleteCatMutation.mutate(c._id)}>
                    <Trash2 size={16} color={theme.colors.danger} />
                  </TouchableOpacity>
                </View>
              ))}
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Add / Edit Item Modal */}
      <Modal visible={itemModalOpen} transparent animationType="slide">
        <View style={styles.modalBg}>
          <View style={[styles.modalCard, { maxHeight: '90%' }]}>
            <View style={styles.rowBetween}>
              <Text style={styles.modalTitle}>{editingId ? 'Edit Item' : 'Add New Item'}</Text>
              <TouchableOpacity onPress={() => setItemModalOpen(false)}>
                <X size={20} color={theme.colors.text} />
              </TouchableOpacity>
            </View>
            <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
              <Text style={styles.label}>Item Name *</Text>
              <TextInput value={name} onChangeText={setName} placeholder="Item name" style={styles.input} />

              <Text style={styles.label}>Category</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                <TouchableOpacity
                  onPress={() => setCategory('')}
                  style={[styles.chip, category === '' && styles.chipActive]}
                >
                  <Text style={[styles.chipText, category === '' && { color: '#fff' }]}>None</Text>
                </TouchableOpacity>
                {(categoriesQuery.data ?? []).map((c) => (
                  <TouchableOpacity
                    key={c._id}
                    onPress={() => setCategory(c.name)}
                    style={[styles.chip, category === c.name && styles.chipActive]}
                  >
                    <Text style={[styles.chipText, category === c.name && { color: '#fff' }]}>{c.name}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>

              <View style={styles.rowGap}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.label}>SKU *</Text>
                  <TextInput value={sku} onChangeText={setSku} placeholder="SKU-001" style={styles.input} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.label}>Barcode</Text>
                  <TextInput value={barcode} onChangeText={setBarcode} placeholder="Optional" style={styles.input} />
                </View>
              </View>

              <View style={styles.rowGap}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.label}>HSN Code</Text>
                  <TextInput value={hsnCode} onChangeText={setHsnCode} placeholder="e.g. 1006" style={styles.input} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.label}>MRP (₹)</Text>
                  <TextInput value={mrp} onChangeText={setMrp} keyboardType="decimal-pad" placeholder="0.00" style={styles.input} />
                </View>
              </View>

              <View style={styles.rowGap}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.label}>Sale Price (₹) *</Text>
                  <TextInput value={salePrice} onChangeText={setSalePrice} keyboardType="decimal-pad" placeholder="0.00" style={styles.input} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.label}>Purchase Price (₹)</Text>
                  <TextInput value={purchasePrice} onChangeText={setPurchasePrice} keyboardType="decimal-pad" placeholder="0.00" style={styles.input} />
                </View>
              </View>

              <Text style={styles.label}>GST Rate (%)</Text>
              <View style={styles.rowGap}>
                {GST_RATES.map((r) => (
                  <TouchableOpacity
                    key={r}
                    onPress={() => setGstRate(r)}
                    style={[styles.chip, gstRate === r && styles.chipActive]}
                  >
                    <Text style={[styles.chipText, gstRate === r && { color: '#fff' }]}>{r}%</Text>
                  </TouchableOpacity>
                ))}
              </View>

              <View style={[styles.rowBetween, { marginTop: 10 }]}>
                <Text style={styles.label}>Price Includes GST</Text>
                <Switch
                  value={taxInclusive}
                  onValueChange={setTaxInclusive}
                  trackColor={{ true: theme.colors.primary, false: '#d1d5db' }}
                />
              </View>

              <Text style={styles.label}>Base Unit</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                {BASE_UNITS.map((u) => (
                  <TouchableOpacity
                    key={u}
                    onPress={() => setBaseUnit(u)}
                    style={[styles.chip, baseUnit === u && styles.chipActive]}
                  >
                    <Text style={[styles.chipText, baseUnit === u && { color: '#fff' }]}>{u}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>

              <View style={styles.rowGap}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.label}>Secondary Unit</Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 5 }}>
                    {SECONDARY_UNITS.map((u) => (
                      <TouchableOpacity
                        key={u || 'NONE'}
                        onPress={() => setSecondaryUnit(u)}
                        style={[styles.chip, secondaryUnit === u && styles.chipActive]}
                      >
                        <Text style={[styles.chipText, secondaryUnit === u && { color: '#fff' }]}>
                          {u || 'None'}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </ScrollView>
                </View>
                <View style={{ width: 90 }}>
                  <Text style={styles.label}>Conv. Factor</Text>
                  <TextInput
                    value={conversionFactor}
                    onChangeText={setConversionFactor}
                    keyboardType="numeric"
                    style={styles.input}
                  />
                </View>
              </View>

              <View style={styles.rowGap}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.label}>Stock ({baseUnit})</Text>
                  <TextInput value={stock} onChangeText={setStock} keyboardType="decimal-pad" style={styles.input} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.label}>Low Stock Alert</Text>
                  <TextInput value={lowThreshold} onChangeText={setLowThreshold} keyboardType="decimal-pad" style={styles.input} />
                </View>
              </View>

              <TouchableOpacity
                onPress={() => saveItemMutation.mutate()}
                disabled={saveItemMutation.isPending}
                style={styles.saveBtn}
              >
                <Text style={styles.saveBtnText}>
                  {saveItemMutation.isPending ? 'Saving...' : editingId ? 'Update Item' : 'Save Item'}
                </Text>
              </TouchableOpacity>
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Stock Adjustment & Ledger Modal */}
      <Modal visible={Boolean(ledgerItem)} transparent animationType="slide">
        <View style={styles.modalBg}>
          <View style={[styles.modalCard, { maxHeight: '85%' }]}>
            <View style={styles.rowBetween}>
              <View style={{ flex: 1 }}>
                <Text style={styles.modalTitle}>{ledgerItem?.name}</Text>
                <Text style={styles.sub}>
                  Current Stock: {ledgerItem?.currentStockBase} {ledgerItem?.baseUnit}
                </Text>
              </View>
              <TouchableOpacity onPress={() => setLedgerItem(null)}>
                <X size={20} color={theme.colors.text} />
              </TouchableOpacity>
            </View>

            <View style={[styles.rowGap, { marginTop: 10 }]}>
              <TextInput
                value={adjDelta}
                onChangeText={setAdjDelta}
                keyboardType="numbers-and-punctuation"
                placeholder="Qty +/- (e.g. 5 or -2)"
                style={[styles.input, { flex: 1 }]}
              />
              <TouchableOpacity
                onPress={() => {
                  const delta = Number(adjDelta);
                  if (!ledgerItem || !Number.isFinite(delta) || delta === 0) {
                    Alert.alert('Invalid Qty', 'Enter a non-zero +/- quantity.');
                    return;
                  }
                  adjustStockMutation.mutate({
                    itemId: ledgerItem._id,
                    baseQtyDelta: delta,
                    note: adjNote.trim() || 'Mobile stock adjust',
                  });
                }}
                style={styles.primaryBtn}
              >
                <Text style={styles.primaryText}>Adjust</Text>
              </TouchableOpacity>
            </View>
            <TextInput
              value={adjNote}
              onChangeText={setAdjNote}
              placeholder="Reason / Note"
              style={[styles.input, { marginTop: 6 }]}
            />

            <Text style={[styles.label, { marginTop: 12 }]}>Stock Ledger</Text>
            <ScrollView style={{ maxHeight: 280 }}>
              {stockLedgerQuery.isLoading ? (
                <ActivityIndicator color={theme.colors.primary} />
              ) : (stockLedgerQuery.data ?? []).length === 0 ? (
                <Text style={styles.sub}>No stock movements recorded yet.</Text>
              ) : (
                (stockLedgerQuery.data ?? []).map((entry) => (
                  <View key={entry._id} style={styles.catRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.itemName}>
                        {entry.refType} • {entry.refNumber}
                      </Text>
                      <Text style={styles.sub}>
                        {formatShortDate(entry.createdAt)} • {entry.note}
                      </Text>
                    </View>
                    <View style={{ alignItems: 'flex-end' }}>
                      <Text
                        style={{
                          fontWeight: '800',
                          color: entry.baseQtyDelta >= 0 ? theme.colors.success : theme.colors.danger,
                        }}
                      >
                        {entry.baseQtyDelta >= 0 ? `+${entry.baseQtyDelta}` : entry.baseQtyDelta}
                      </Text>
                      <Text style={styles.sub}>Bal: {entry.balanceAfterBase}</Text>
                    </View>
                  </View>
                ))
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.bg },
  top: { padding: 12, backgroundColor: '#fff', borderBottomWidth: 1, borderBottomColor: theme.colors.border },
  rowGap: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  searchInput: {
    borderWidth: 1,
    borderColor: theme.colors.borderMuted,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 13,
    color: theme.colors.text,
  },
  outlineBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderWidth: 1,
    borderColor: theme.colors.primary,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 10,
  },
  outlineText: { color: theme.colors.primary, fontSize: 11, fontWeight: '800' },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: theme.colors.primary,
    paddingHorizontal: 10,
    paddingVertical: 9,
    borderRadius: 10,
  },
  primaryText: { color: '#fff', fontSize: 11, fontWeight: '800' },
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
  itemName: { fontSize: 14, fontWeight: '800', color: theme.colors.text },
  sub: { fontSize: 11, color: theme.colors.textMuted, marginTop: 2 },
  prices: { fontSize: 12, fontWeight: '700', color: theme.colors.primary, marginTop: 4 },
  stockBadge: { fontSize: 12, fontWeight: '800', color: theme.colors.success },
  stockLow: { color: theme.colors.danger },
  iconActionBtn: {
    padding: 7,
    borderRadius: 8,
    backgroundColor: theme.colors.primarySoft,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  catRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 9,
    borderBottomWidth: 1,
    borderBottomColor: '#f3f4f6',
  },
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
});
