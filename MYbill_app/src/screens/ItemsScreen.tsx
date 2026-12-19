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
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Check, History, Pencil, Percent, Plus, Tag, Trash2, X } from 'lucide-react-native';
import { apiFetch, queryClient } from '../api/client';
import { PaginatorBar } from '../components/PaginatorBar';
import {
  BASE_UNITS,
  GST_RATES,
  SECONDARY_UNITS,
  calcDiscountPercentFromMrpAndPrice,
  calcPriceFromMrpAndDiscount,
  clampDiscountPercent,
  formatINR,
  paiseToRupeesInput,
  rupeesToPaise,
  type GstRate,
} from '../shared';
import { theme } from '../theme';
import type { BusinessProfileDto, CategoryRecord, ItemRecord, StockLedgerEntry } from '../types/api';
import { formatShortDate } from '../utils/datePresets';
import { useDebouncedValue } from '../utils/useDebouncedValue';

export function ItemsScreen() {
  const insets = useSafeAreaInsets();
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search, 250);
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
  const [saleDiscountPct, setSaleDiscountPct] = useState('0');
  const [purchaseDiscountPct, setPurchaseDiscountPct] = useState('0');
  const [mrp, setMrp] = useState('');
  const [stock, setStock] = useState('0');
  const [lowThreshold, setLowThreshold] = useState('5');

  // Bulk Discount Selection & Update state (parity with Web Excel drag-fill / column bulk update)
  const [bulkMode, setBulkMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkField, setBulkField] = useState<'saleDiscountPercent' | 'purchaseDiscountPercent'>('saleDiscountPercent');
  const [bulkPctText, setBulkPctText] = useState('');

  // Category modal
  const [catModalOpen, setCatModalOpen] = useState(false);
  const [newCatName, setNewCatName] = useState('');

  // Stock Ledger & Adjust modal
  const [ledgerItem, setLedgerItem] = useState<ItemRecord | null>(null);
  const [adjDelta, setAdjDelta] = useState('');
  const [adjNote, setAdjNote] = useState('Manual stock adjustment');

  const profileQuery = useQuery({
    queryKey: ['business-profile'],
    queryFn: () => apiFetch<BusinessProfileDto>('/api/business-profile'),
  });
  const stockEnabled = profileQuery.data?.enableStockHandling ?? true;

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
    setSaleDiscountPct('0');
    setPurchaseDiscountPct('0');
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
    const initSaleDisc =
      it.saleDiscountPercent > 0
        ? it.saleDiscountPercent
        : it.mrpPaise > 0
          ? calcDiscountPercentFromMrpAndPrice(it.mrpPaise, it.salePricePaise)
          : 0;
    const initPurDisc =
      it.purchaseDiscountPercent > 0
        ? it.purchaseDiscountPercent
        : it.mrpPaise > 0
          ? calcDiscountPercentFromMrpAndPrice(it.mrpPaise, it.purchasePricePaise)
          : 0;
    setSaleDiscountPct(String(initSaleDisc));
    setPurchaseDiscountPct(String(initPurDisc));
    setMrp(it.mrpPaise ? paiseToRupeesInput(it.mrpPaise) : '');
    setStock(String(it.currentStockBase));
    setLowThreshold(String(it.lowStockThresholdBase));
    setItemModalOpen(true);
  }

  function handleMrpChange(rawMrp: string) {
    setMrp(rawMrp);
    const nextMrpPaise = rupeesToPaise(rawMrp || '0');
    if (nextMrpPaise <= 0) return;
    const sPct = clampDiscountPercent(Number(saleDiscountPct) || 0);
    if (sPct > 0) {
      setSalePrice(paiseToRupeesInput(calcPriceFromMrpAndDiscount(nextMrpPaise, sPct)));
    } else if (rupeesToPaise(salePrice || '0') > 0) {
      setSaleDiscountPct(
        String(calcDiscountPercentFromMrpAndPrice(nextMrpPaise, rupeesToPaise(salePrice || '0')))
      );
    }
    const pPct = clampDiscountPercent(Number(purchaseDiscountPct) || 0);
    if (pPct > 0) {
      setPurchasePrice(paiseToRupeesInput(calcPriceFromMrpAndDiscount(nextMrpPaise, pPct)));
    } else if (rupeesToPaise(purchasePrice || '0') > 0) {
      setPurchaseDiscountPct(
        String(
          calcDiscountPercentFromMrpAndPrice(nextMrpPaise, rupeesToPaise(purchasePrice || '0'))
        )
      );
    }
  }

  function handleSalePriceChange(rawSale: string) {
    setSalePrice(rawSale);
    const mrpPaise = rupeesToPaise(mrp || '0');
    if (mrpPaise > 0) {
      setSaleDiscountPct(
        String(calcDiscountPercentFromMrpAndPrice(mrpPaise, rupeesToPaise(rawSale || '0')))
      );
    }
  }

  function handlePurchasePriceChange(rawPur: string) {
    setPurchasePrice(rawPur);
    const mrpPaise = rupeesToPaise(mrp || '0');
    if (mrpPaise > 0) {
      setPurchaseDiscountPct(
        String(calcDiscountPercentFromMrpAndPrice(mrpPaise, rupeesToPaise(rawPur || '0')))
      );
    }
  }

  function handleSaleDiscountChange(rawPct: string) {
    setSaleDiscountPct(rawPct);
    const mrpPaise = rupeesToPaise(mrp || '0');
    if (mrpPaise > 0) {
      const pct = clampDiscountPercent(Number(rawPct) || 0);
      setSalePrice(paiseToRupeesInput(calcPriceFromMrpAndDiscount(mrpPaise, pct)));
    }
  }

  function handlePurchaseDiscountChange(rawPct: string) {
    setPurchaseDiscountPct(rawPct);
    const mrpPaise = rupeesToPaise(mrp || '0');
    if (mrpPaise > 0) {
      const pct = clampDiscountPercent(Number(rawPct) || 0);
      setPurchasePrice(paiseToRupeesInput(calcPriceFromMrpAndDiscount(mrpPaise, pct)));
    }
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
        saleDiscountPercent: clampDiscountPercent(Number(saleDiscountPct) || 0),
        purchaseDiscountPercent: clampDiscountPercent(Number(purchaseDiscountPct) || 0),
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

  const bulkPatchMutation = useMutation({
    mutationFn: async () => {
      const parsed = Number(bulkPctText);
      if (!Number.isFinite(parsed) || parsed < 0 || parsed > 100) {
        throw new Error('Enter a valid discount percentage between 0 and 100');
      }
      const pct = clampDiscountPercent(parsed);
      const selectedRows = (itemsQuery.data ?? []).filter((it) => selectedIds.includes(it._id));
      if (selectedRows.length === 0) {
        throw new Error('Select at least one item first');
      }
      const updates = selectedRows.map((row) => {
        if (bulkField === 'saleDiscountPercent') {
          return {
            id: row._id,
            patch:
              row.mrpPaise > 0
                ? {
                    saleDiscountPercent: pct,
                    salePricePaise: calcPriceFromMrpAndDiscount(row.mrpPaise, pct),
                  }
                : { saleDiscountPercent: pct },
          };
        }
        return {
          id: row._id,
          patch:
            row.mrpPaise > 0
              ? {
                  purchaseDiscountPercent: pct,
                  purchasePricePaise: calcPriceFromMrpAndDiscount(row.mrpPaise, pct),
                }
              : { purchaseDiscountPercent: pct },
        };
      });
      return apiFetch<{ updated: number }>('/api/items/bulk-fields', {
        method: 'PATCH',
        body: JSON.stringify({ updates }),
      });
    },
    onSuccess: (res) => {
      Alert.alert(
        'Bulk Discount Applied',
        `Updated ${res.updated} item(s). Prices recalculated automatically for items with MRP.`
      );
      setBulkMode(false);
      setSelectedIds([]);
      setBulkPctText('');
      void queryClient.invalidateQueries({ queryKey: ['items-all'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
    onError: (err) => {
      Alert.alert('Bulk Update Error', err instanceof Error ? err.message : 'Unable to update');
    },
  });

  const filtered = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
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
  }, [itemsQuery.data, debouncedSearch, catFilter]);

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
            <Text style={styles.outlineText}>Cat</Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => {
              setBulkMode((v) => !v);
              setSelectedIds([]);
            }}
            style={[styles.outlineBtn, bulkMode && styles.bulkBtnActive]}
          >
            <Percent size={14} color={bulkMode ? '#fff' : theme.colors.primary} />
            <Text style={[styles.outlineText, bulkMode && { color: '#fff' }]}>Bulk</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={openAddItem} style={styles.primaryBtn}>
            <Plus size={14} color="#fff" />
            <Text style={styles.primaryText}>Add</Text>
          </TouchableOpacity>
        </View>

        {bulkMode && (
          <View style={styles.bulkBar}>
            <View style={styles.rowBetween}>
              <Text style={styles.bulkTitle}>
                Bulk Discount ({selectedIds.length}/{filtered.length} selected)
              </Text>
              <View style={styles.rowGap}>
                <TouchableOpacity
                  onPress={() => {
                    const filteredIds = filtered.map((r) => r._id);
                    const allSelected =
                      filteredIds.length > 0 &&
                      filteredIds.every((id) => selectedIds.includes(id));
                    setSelectedIds(allSelected ? [] : filteredIds);
                  }}
                  style={styles.bulkMiniBtn}
                >
                  <Text style={styles.bulkMiniText}>
                    {filtered.length > 0 && filtered.every((r) => selectedIds.includes(r._id))
                      ? 'Clear All'
                      : `Select All (${filtered.length})`}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
            <View style={[styles.rowGap, { marginTop: 8, flexWrap: 'wrap' }]}>
              <TouchableOpacity
                onPress={() => setBulkField('saleDiscountPercent')}
                style={[
                  styles.chip,
                  bulkField === 'saleDiscountPercent' && styles.chipActive,
                ]}
              >
                <Text
                  style={[
                    styles.chipText,
                    bulkField === 'saleDiscountPercent' && { color: '#fff' },
                  ]}
                >
                  Sale Disc %
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => setBulkField('purchaseDiscountPercent')}
                style={[
                  styles.chip,
                  bulkField === 'purchaseDiscountPercent' && styles.chipActive,
                ]}
              >
                <Text
                  style={[
                    styles.chipText,
                    bulkField === 'purchaseDiscountPercent' && { color: '#fff' },
                  ]}
                >
                  Pur Disc %
                </Text>
              </TouchableOpacity>
              <TextInput
                value={bulkPctText}
                onChangeText={setBulkPctText}
                keyboardType="decimal-pad"
                placeholder="Disc %"
                style={[styles.input, { width: 76, paddingVertical: 5, backgroundColor: '#fff' }]}
              />
              <TouchableOpacity
                onPress={() => bulkPatchMutation.mutate()}
                disabled={bulkPatchMutation.isPending || selectedIds.length === 0}
                style={[
                  styles.primaryBtn,
                  (bulkPatchMutation.isPending || selectedIds.length === 0) && { opacity: 0.5 },
                ]}
              >
                <Text style={styles.primaryText}>
                  {bulkPatchMutation.isPending ? 'Applying...' : 'Apply'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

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
          paged.map((it) => {
            const isSelected = selectedIds.includes(it._id);
            const effSaleDisc =
              it.saleDiscountPercent > 0
                ? it.saleDiscountPercent
                : it.mrpPaise > 0
                  ? calcDiscountPercentFromMrpAndPrice(it.mrpPaise, it.salePricePaise)
                  : 0;
            const effPurDisc =
              it.purchaseDiscountPercent > 0
                ? it.purchaseDiscountPercent
                : it.mrpPaise > 0
                  ? calcDiscountPercentFromMrpAndPrice(it.mrpPaise, it.purchasePricePaise)
                  : 0;
            return (
              <TouchableOpacity
                key={it._id}
                activeOpacity={bulkMode ? 0.75 : 1}
                onPress={() => {
                  if (!bulkMode) return;
                  setSelectedIds((prev) =>
                    prev.includes(it._id) ? prev.filter((id) => id !== it._id) : [...prev, it._id]
                  );
                }}
                style={[styles.card, bulkMode && isSelected && styles.cardSelected]}
              >
                {bulkMode && (
                  <View style={[styles.bulkCheckBox, isSelected && styles.bulkCheckBoxActive]}>
                    {isSelected && <Check size={12} color="#fff" strokeWidth={3} />}
                  </View>
                )}
                <View style={{ flex: 1 }}>
                  <Text style={styles.itemName}>{it.name}</Text>
                  <Text style={styles.sub}>
                    SKU: {it.sku}
                    {it.category ? ` • ${it.category}` : ''} • GST {it.gstRate}%
                  </Text>
                  <Text style={styles.prices}>
                    <Text style={styles.salePriceHighlight}>
                      Sale {formatINR(it.salePricePaise)}
                    </Text>
                    <Text style={styles.metaPrice}>
                      {` | Pur ${formatINR(it.purchasePricePaise)}`}
                      {it.mrpPaise > 0 ? ` | MRP ${formatINR(it.mrpPaise)}` : ''}
                    </Text>
                  </Text>
                  {(effSaleDisc > 0 || effPurDisc > 0) && (
                    <Text style={styles.discMeta}>
                      {effSaleDisc > 0 ? `Sell Disc ${effSaleDisc}%` : ''}
                      {effSaleDisc > 0 && effPurDisc > 0 ? ' • ' : ''}
                      {effPurDisc > 0 ? `Pur Disc ${effPurDisc}%` : ''}
                    </Text>
                  )}
                </View>
                <View style={{ alignItems: 'flex-end', gap: 6 }}>
                  {stockEnabled && (
                    <Text
                      style={[
                        styles.stockBadge,
                        it.currentStockBase <= it.lowStockThresholdBase && styles.stockLow,
                      ]}
                    >
                      {it.currentStockBase} {it.baseUnit}
                    </Text>
                  )}
                  <View style={styles.rowGap}>
                    <TouchableOpacity onPress={() => openEditItem(it)} style={styles.iconActionBtn}>
                      <Pencil size={13} color={theme.colors.primary} />
                    </TouchableOpacity>
                    {stockEnabled && (
                      <TouchableOpacity onPress={() => setLedgerItem(it)} style={styles.iconActionBtn}>
                        <History size={13} color={theme.colors.text} />
                      </TouchableOpacity>
                    )}
                  </View>
                </View>
              </TouchableOpacity>
            );
          })
        )}
        <PaginatorBar page={page} totalItems={filtered.length} pageSize={pageSize} onPageChange={setPage} />
      </ScrollView>

      {/* Categories Manager Modal */}
      <Modal visible={catModalOpen} transparent animationType="fade">
        <View style={[styles.modalBg, { paddingTop: Math.max(insets.top, 14), paddingBottom: Math.max(insets.bottom, 14) }]}>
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
        <View style={[styles.modalBg, { paddingTop: Math.max(insets.top, 14), paddingBottom: Math.max(insets.bottom, 14) }]}>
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
                  <TextInput value={mrp} onChangeText={handleMrpChange} keyboardType="decimal-pad" placeholder="0.00" style={styles.input} />
                </View>
              </View>

              <View style={styles.rowGap}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.label}>Sale Disc (%)</Text>
                  <TextInput value={saleDiscountPct} onChangeText={handleSaleDiscountChange} keyboardType="decimal-pad" placeholder="0" style={styles.input} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.label}>Purchase Disc (%)</Text>
                  <TextInput value={purchaseDiscountPct} onChangeText={handlePurchaseDiscountChange} keyboardType="decimal-pad" placeholder="0" style={styles.input} />
                </View>
              </View>

              <View style={styles.rowGap}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.label}>Sale Price (₹) *</Text>
                  <TextInput value={salePrice} onChangeText={handleSalePriceChange} keyboardType="decimal-pad" placeholder="0.00" style={styles.input} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.label}>Purchase Price (₹)</Text>
                  <TextInput value={purchasePrice} onChangeText={handlePurchasePriceChange} keyboardType="decimal-pad" placeholder="0.00" style={styles.input} />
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

              {stockEnabled && (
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
              )}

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
        <View style={[styles.modalBg, { paddingTop: Math.max(insets.top, 14), paddingBottom: Math.max(insets.bottom, 14) }]}>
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
  prices: { fontSize: 12, fontWeight: '700', marginTop: 4 },
  salePriceHighlight: { color: theme.colors.success, fontWeight: '800' },
  metaPrice: { color: theme.colors.textMuted, fontWeight: '600' },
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
  bulkBtnActive: { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary },
  bulkBar: {
    marginTop: 8,
    padding: 10,
    borderRadius: 10,
    backgroundColor: theme.colors.primarySoft,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  bulkTitle: { fontSize: 12, fontWeight: '800', color: theme.colors.primaryDark },
  bulkMiniBtn: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  bulkMiniText: { fontSize: 11, fontWeight: '800', color: theme.colors.primary },
  cardSelected: {
    borderColor: theme.colors.primary,
    backgroundColor: '#fff5f5',
  },
  bulkCheckBox: {
    width: 20,
    height: 20,
    borderRadius: 5,
    borderWidth: 1.5,
    borderColor: theme.colors.primary,
    marginRight: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#fff',
  },
  bulkCheckBoxActive: {
    backgroundColor: theme.colors.primary,
  },
  discMeta: { fontSize: 11, fontWeight: '700', color: '#b45309', marginTop: 2 },
});
