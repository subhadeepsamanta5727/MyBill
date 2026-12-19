import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useQuery } from '@tanstack/react-query';
import { ChevronDown, Search, Tag, X } from 'lucide-react-native';
import { apiFetch } from '../api/client';
import { formatINR } from '../shared';
import { theme } from '../theme';
import type { BusinessProfileDto, CategoryRecord, ItemRecord } from '../types/api';

export function PriceCheckScreen() {
  const insets = useSafeAreaInsets();
  const [query, setQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('');
  const [categoryDropdownOpen, setCategoryDropdownOpen] = useState(false);
  const [selected, setSelected] = useState<ItemRecord | null>(null);

  const itemsQuery = useQuery({
    queryKey: ['items-all'],
    queryFn: () => apiFetch<ItemRecord[]>('/api/items'),
  });

  const categoriesQuery = useQuery({
    queryKey: ['categories-all'],
    queryFn: () => apiFetch<CategoryRecord[]>('/api/categories'),
  });

  const profileQuery = useQuery({
    queryKey: ['business-profile'],
    queryFn: () => apiFetch<BusinessProfileDto>('/api/business-profile'),
  });
  const stockEnabled = profileQuery.data?.enableStockHandling ?? true;

  const availableCategories = useMemo(() => {
    const map = new Map<string, string>();
    (categoriesQuery.data ?? []).forEach((c) => {
      const t = c.name.trim();
      if (t) map.set(t.toLowerCase(), t);
    });
    (itemsQuery.data ?? []).forEach((it) => {
      const c = (it.category ?? '').trim();
      if (c && !map.has(c.toLowerCase())) map.set(c.toLowerCase(), c);
    });
    return Array.from(map.values()).sort((a, b) => a.localeCompare(b));
  }, [categoriesQuery.data, itemsQuery.data]);

  const categoryScopedItems = useMemo(() => {
    const items = itemsQuery.data ?? [];
    if (!selectedCategory) return items;
    const catLower = selectedCategory.trim().toLowerCase();
    return items.filter((it) => (it.category ?? '').trim().toLowerCase() === catLower);
  }, [itemsQuery.data, selectedCategory]);

  const activeItem = useMemo(() => {
    if (selected) {
      if (
        !selectedCategory ||
        (selected.category ?? '').trim().toLowerCase() === selectedCategory.trim().toLowerCase()
      ) {
        return selected;
      }
    }
    return categoryScopedItems[0] ?? null;
  }, [selected, selectedCategory, categoryScopedItems]);

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q && !selectedCategory) return [];
    const list = q
      ? categoryScopedItems.filter(
          (it) =>
            it.name.toLowerCase().includes(q) ||
            (it.category ?? '').toLowerCase().includes(q) ||
            it.sku.toLowerCase().includes(q) ||
            (it.barcode ?? '').toLowerCase().includes(q) ||
            (it.hsnCode ?? '').toLowerCase().includes(q)
        )
      : categoryScopedItems;
    return list.slice(0, 25);
  }, [categoryScopedItems, query, selectedCategory]);

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Price Check</Text>
      </View>

      <ScrollView
        contentContainerStyle={[styles.scroll, { paddingBottom: 24 + insets.bottom }]}
        keyboardShouldPersistTaps="handled"
      >
        {itemsQuery.isLoading ? (
          <ActivityIndicator style={{ marginTop: 30 }} color={theme.colors.primary} />
        ) : activeItem ? (
          <View style={styles.spotlightCard}>
            <View style={styles.metaRow}>
              {Boolean(activeItem.category) && (
                <View style={styles.catBadge}>
                  <Tag size={11} color={theme.colors.primary} />
                  <Text style={styles.catBadgeText}>{activeItem.category}</Text>
                </View>
              )}
              <Text style={styles.tag}>SKU: {activeItem.sku}</Text>
              {Boolean(activeItem.barcode) && (
                <Text style={styles.tag}>Barcode: {activeItem.barcode}</Text>
              )}
              {Boolean(activeItem.hsnCode) && (
                <Text style={styles.tag}>HSN: {activeItem.hsnCode}</Text>
              )}
            </View>

            <Text style={styles.itemName}>{activeItem.name}</Text>
            <Text style={styles.itemSub}>
              GST: {activeItem.gstRate}% ({activeItem.taxInclusive ? 'Inclusive' : 'Exclusive'})
              {stockEnabled ? ` • Stock: ${activeItem.currentStockBase} ${activeItem.baseUnit}` : ''}
            </Text>

            <View style={styles.purchaseBox}>
              <Text style={styles.purchaseLabel}>Purchase Price</Text>
              <Text style={styles.purchaseValue}>
                {formatINR(activeItem.purchasePricePaise)} / {activeItem.baseUnit}
                {activeItem.secondaryUnit && activeItem.conversionFactor > 1
                  ? ` (${formatINR(activeItem.purchasePricePaise * activeItem.conversionFactor)} / ${activeItem.secondaryUnit})`
                  : ''}
              </Text>
            </View>

            <View style={styles.saleBox}>
              <View>
                <Text style={styles.saleLabel}>Sale Price ({activeItem.baseUnit})</Text>
                <Text style={styles.saleValue}>{formatINR(activeItem.salePricePaise)}</Text>
              </View>
              {activeItem.secondaryUnit && activeItem.conversionFactor > 1 ? (
                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={styles.saleLabel}>
                    1 {activeItem.secondaryUnit} ({activeItem.conversionFactor}{' '}
                    {activeItem.baseUnit})
                  </Text>
                  <Text style={styles.secValue}>
                    {formatINR(activeItem.salePricePaise * activeItem.conversionFactor)}
                  </Text>
                </View>
              ) : null}
            </View>
          </View>
        ) : null}

        <View style={styles.filterGroup}>
          <View>
            <View style={styles.categorySelectBtn}>
              <TouchableOpacity
                onPress={() => setCategoryDropdownOpen((v) => !v)}
                style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 11 }}
                activeOpacity={0.8}
              >
                <Tag size={15} color={theme.colors.primary} />
                <Text style={[styles.categorySelectText, { flex: 1 }]}>
                  {selectedCategory || 'All Categories (Optional)'}
                </Text>
                <ChevronDown size={16} color={theme.colors.textMuted} />
              </TouchableOpacity>
              {selectedCategory ? (
                <TouchableOpacity
                  onPress={() => {
                    setSelectedCategory('');
                    setCategoryDropdownOpen(false);
                  }}
                  hitSlop={8}
                  style={{ paddingLeft: 8, paddingVertical: 11 }}
                >
                  <X size={15} color={theme.colors.textMuted} />
                </TouchableOpacity>
              ) : null}
            </View>

            {categoryDropdownOpen && (
              <View style={styles.categoryDropdownMenu}>
                <ScrollView style={{ maxHeight: 190 }} nestedScrollEnabled>
                  <TouchableOpacity
                    onPress={() => {
                      setSelectedCategory('');
                      setCategoryDropdownOpen(false);
                    }}
                    style={[
                      styles.categoryOpt,
                      selectedCategory === '' && styles.categoryOptActive,
                    ]}
                  >
                    <Text
                      style={[
                        styles.categoryOptText,
                        selectedCategory === '' && { color: theme.colors.primary, fontWeight: '800' },
                      ]}
                    >
                      All Categories
                    </Text>
                  </TouchableOpacity>
                  {availableCategories.map((cat) => {
                    const active = selectedCategory === cat;
                    return (
                      <TouchableOpacity
                        key={cat}
                        onPress={() => {
                          setSelectedCategory(cat);
                          setSelected(null);
                          setCategoryDropdownOpen(false);
                        }}
                        style={[styles.categoryOpt, active && styles.categoryOptActive]}
                      >
                        <Text
                          style={[
                            styles.categoryOptText,
                            active && { color: theme.colors.primary, fontWeight: '800' },
                          ]}
                        >
                          {cat}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>
              </View>
            )}
          </View>

          <View style={styles.searchWrap}>
            <Search size={18} color={theme.colors.primary} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="Search item name, SKU, barcode, HSN..."
              style={styles.searchInput}
              autoCapitalize="none"
            />
            {query.length > 0 && (
              <TouchableOpacity onPress={() => setQuery('')}>
                <X size={18} color={theme.colors.textMuted} />
              </TouchableOpacity>
            )}
          </View>
        </View>

        {(query.trim().length > 0 || selectedCategory !== '') && (
          <View style={styles.dropdown}>
            {matches.length === 0 ? (
              <Text style={styles.noMatch}>No matching items found.</Text>
            ) : (
              matches.map((it) => (
                <TouchableOpacity
                  key={it._id}
                  style={styles.matchRow}
                  onPress={() => {
                    setSelected(it);
                    setQuery('');
                  }}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={styles.matchName}>{it.name}</Text>
                    <Text style={styles.matchSub}>
                      {it.category ? `${it.category} • ` : ''}SKU: {it.sku}
                      {stockEnabled ? ` • Stock: ${it.currentStockBase} ${it.baseUnit}` : ''}
                    </Text>
                  </View>
                  <Text style={styles.matchPrice}>{formatINR(it.salePricePaise)}</Text>
                </TouchableOpacity>
              ))
            )}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: theme.colors.bg },
  header: {
    backgroundColor: theme.colors.primary,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  headerTitle: { color: '#fff', fontSize: 18, fontWeight: '900' },
  scroll: { padding: 14, gap: 12 },
  spotlightCard: {
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  metaRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 8 },
  tag: {
    fontSize: 11,
    fontWeight: '700',
    color: theme.colors.primaryDark,
    backgroundColor: theme.colors.primarySoft,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  catBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#fef2f2',
    borderWidth: 1,
    borderColor: theme.colors.border,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  catBadgeText: {
    fontSize: 11,
    fontWeight: '800',
    color: theme.colors.primary,
  },
  filterGroup: { gap: 8 },
  categorySelectBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fff',
    borderRadius: 12,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  categorySelectText: {
    fontSize: 13,
    fontWeight: '700',
    color: theme.colors.text,
  },
  categoryDropdownMenu: {
    marginTop: 6,
    backgroundColor: '#fff',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: theme.colors.border,
    overflow: 'hidden',
  },
  categoryOpt: {
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderBottomWidth: 1,
    borderBottomColor: '#f3f4f6',
  },
  categoryOptActive: {
    backgroundColor: '#fef2f2',
  },
  categoryOptText: {
    fontSize: 13,
    fontWeight: '600',
    color: theme.colors.text,
  },
  itemName: { fontSize: 19, fontWeight: '900', color: theme.colors.text },
  itemSub: { fontSize: 12, color: theme.colors.textMuted, marginTop: 4 },
  purchaseBox: {
    marginTop: 12,
    padding: 10,
    borderRadius: 10,
    backgroundColor: '#f9fafb',
  },
  purchaseLabel: { fontSize: 11, color: theme.colors.textMuted, fontWeight: '600' },
  purchaseValue: { fontSize: 14, fontWeight: '800', color: theme.colors.text, marginTop: 2 },
  saleBox: {
    marginTop: 12,
    padding: 12,
    borderRadius: 12,
    backgroundColor: theme.colors.primarySoft,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  saleLabel: { fontSize: 11, color: theme.colors.primaryDark, fontWeight: '700' },
  saleValue: { fontSize: 22, fontWeight: '900', color: theme.colors.primary },
  secValue: { fontSize: 16, fontWeight: '800', color: theme.colors.primaryDark },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#fff',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: 1.5,
    borderColor: theme.colors.primary,
  },
  searchInput: { flex: 1, fontSize: 14, color: theme.colors.text },
  dropdown: {
    backgroundColor: '#fff',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: theme.colors.border,
    overflow: 'hidden',
  },
  noMatch: { padding: 14, fontSize: 13, color: theme.colors.textMuted },
  matchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#f3f4f6',
  },
  matchName: { fontSize: 14, fontWeight: '700', color: theme.colors.text },
  matchSub: { fontSize: 11, color: theme.colors.textMuted, marginTop: 2 },
  matchPrice: { fontSize: 14, fontWeight: '800', color: theme.colors.primary },
});
