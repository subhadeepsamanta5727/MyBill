import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import { Check, IndianRupee, Plus } from 'lucide-react-native';
import { apiFetch } from '../api/client';
import { PaginatorBar } from '../components/PaginatorBar';
import { PartyFormModal } from '../components/PartyFormModal';
import { PartyQuickPayModal } from '../components/PartyQuickPayModal';
import { formatINR, getStateName } from '../shared';
import { theme } from '../theme';
import type { BusinessProfileDto, PartyRecord } from '../types/api';
import { useDebouncedValue } from '../utils/useDebouncedValue';

const PARTY_TABS = ['CUSTOMER', 'SUPPLIER', 'ALL'] as const;

export function PartiesScreen({ showTabHeader = false }: { showTabHeader?: boolean }) {
  const navigation = useNavigation<any>();
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search, 250);
  const [tab, setTab] = useState<(typeof PARTY_TABS)[number]>('CUSTOMER');
  const [dueOnly, setDueOnly] = useState(false);
  const [page, setPage] = useState(1);
  const [addOpen, setAddOpen] = useState(false);
  const [payParty, setPayParty] = useState<PartyRecord | null>(null);

  const partiesQuery = useQuery({
    queryKey: ['parties-all'],
    queryFn: () => apiFetch<PartyRecord[]>('/api/parties'),
  });

  const profileQuery = useQuery({
    queryKey: ['business-profile'],
    queryFn: () => apiFetch<BusinessProfileDto>('/api/business-profile'),
  });

  const filtered = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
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
  }, [partiesQuery.data, debouncedSearch, tab, dueOnly]);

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
            const isCredit = p.type === 'SUPPLIER' ? bal > 0 : bal < 0;
            const isDue = p.type === 'SUPPLIER' ? bal < 0 : bal > 0;
            const balColor = isDue
              ? theme.colors.danger
              : isCredit
                ? theme.colors.success
                : theme.colors.textMuted;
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
                  <Text style={[styles.bal, { color: balColor }]}>
                    {formatINR(Math.abs(bal))}
                  </Text>
                  <Text style={styles.sub}>
                    {bal > 0
                      ? p.type === 'SUPPLIER'
                        ? 'Advance / To Receive'
                        : 'To Receive'
                      : bal < 0
                        ? p.type === 'SUPPLIER'
                          ? 'To Pay'
                          : 'Credit / To Pay'
                        : 'Settled'}
                  </Text>
                  {bal !== 0 && (
                    <TouchableOpacity
                      onPress={(e) => {
                        e.stopPropagation();
                        setPayParty(p);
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

      <PartyQuickPayModal
        visible={Boolean(payParty)}
        party={payParty}
        profile={profileQuery.data}
        defaultDirection={(payParty?.currentBalancePaise ?? 0) >= 0 ? 'IN' : 'OUT'}
        onClose={() => setPayParty(null)}
      />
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
