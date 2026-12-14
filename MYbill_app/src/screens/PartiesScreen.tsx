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
import { BookOpen, Pencil, Plus, X } from 'lucide-react-native';
import { apiFetch, queryClient } from '../api/client';
import { PaginatorBar } from '../components/PaginatorBar';
import { INDIAN_STATES, formatINR, getStateName, paiseToRupeesInput, rupeesToPaise } from '../shared';
import { theme } from '../theme';
import type { PartyLedgerResponse, PartyRecord } from '../types/api';
import { formatShortDate } from '../utils/datePresets';

const PARTY_TABS = ['ALL', 'CUSTOMER', 'SUPPLIER'] as const;

export function PartiesScreen() {
  const [search, setSearch] = useState('');
  const [tab, setTab] = useState<(typeof PARTY_TABS)[number]>('ALL');
  const [page, setPage] = useState(1);

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState('');
  const [type, setType] = useState<'CUSTOMER' | 'SUPPLIER' | 'BOTH'>('CUSTOMER');
  const [gstin, setGstin] = useState('');
  const [stateCode, setStateCode] = useState('27');
  const [openingBalance, setOpeningBalance] = useState('');

  const [ledgerParty, setLedgerParty] = useState<PartyRecord | null>(null);

  const partiesQuery = useQuery({
    queryKey: ['parties-all'],
    queryFn: () => apiFetch<PartyRecord[]>('/api/parties'),
  });

  const ledgerQuery = useQuery({
    queryKey: ['party-ledger', ledgerParty?._id],
    enabled: Boolean(ledgerParty),
    queryFn: () => apiFetch<PartyLedgerResponse>(`/api/parties/${ledgerParty!._id}/ledger`),
  });

  function openAdd() {
    setEditingId(null);
    setName('');
    setPhone('');
    setEmail('');
    setAddress('');
    setType('CUSTOMER');
    setGstin('');
    setStateCode('27');
    setOpeningBalance('');
    setFormOpen(true);
  }

  function openEdit(p: PartyRecord) {
    setEditingId(p._id);
    setName(p.name);
    setPhone(p.phone ?? '');
    setEmail(p.email ?? '');
    setAddress(p.address ?? '');
    setType(p.type);
    setGstin(p.gstin ?? '');
    setStateCode(p.stateCode || '27');
    setOpeningBalance(p.openingBalancePaise ? paiseToRupeesInput(p.openingBalancePaise) : '');
    setFormOpen(true);
  }

  const saveMutation = useMutation({
    mutationFn: () => {
      const payload = {
        name: name.trim(),
        phone: phone.trim(),
        email: email.trim(),
        address: address.trim(),
        type,
        gstin: gstin.trim().toUpperCase(),
        stateCode,
        ...(editingId
          ? {}
          : { openingBalancePaise: rupeesToPaise(openingBalance || '0') }),
      };
      if (editingId) {
        return apiFetch<PartyRecord>(`/api/parties/${editingId}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
      }
      return apiFetch<PartyRecord>('/api/parties', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    },
    onSuccess: () => {
      setFormOpen(false);
      void queryClient.invalidateQueries({ queryKey: ['parties-all'] });
      void queryClient.invalidateQueries({ queryKey: ['parties-customers'] });
    },
    onError: (err) => {
      Alert.alert('Party Error', err instanceof Error ? err.message : 'Unable to save party');
    },
  });

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (partiesQuery.data ?? []).filter((p) => {
      if (tab === 'CUSTOMER' && p.type === 'SUPPLIER') return false;
      if (tab === 'SUPPLIER' && p.type === 'CUSTOMER') return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        (p.phone ?? '').toLowerCase().includes(q) ||
        (p.gstin ?? '').toLowerCase().includes(q)
      );
    });
  }, [partiesQuery.data, search, tab]);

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
            placeholder="Search party name, phone, GSTIN..."
            style={[styles.searchInput, { flex: 1 }]}
          />
          <TouchableOpacity onPress={openAdd} style={styles.addBtn}>
            <Plus size={14} color="#fff" />
            <Text style={styles.addBtnText}>Add Party</Text>
          </TouchableOpacity>
        </View>
        <View style={[styles.rowGap, { marginTop: 8 }]}>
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
        ) : (
          paged.map((p) => {
            const bal = p.currentBalancePaise;
            return (
              <View key={p._id} style={styles.card}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.name}>{p.name}</Text>
                  <Text style={styles.sub}>
                    {p.type} {p.phone ? `• ${p.phone}` : ''} • {getStateName(p.stateCode)}
                  </Text>
                  {Boolean(p.gstin) && <Text style={styles.sub}>GSTIN: {p.gstin}</Text>}
                </View>
                <View style={{ alignItems: 'flex-end', gap: 6 }}>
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
                  <View style={styles.rowGap}>
                    <TouchableOpacity onPress={() => openEdit(p)} style={styles.iconBtn}>
                      <Pencil size={13} color={theme.colors.primary} />
                    </TouchableOpacity>
                    <TouchableOpacity onPress={() => setLedgerParty(p)} style={styles.iconBtn}>
                      <BookOpen size={13} color={theme.colors.text} />
                    </TouchableOpacity>
                  </View>
                </View>
              </View>
            );
          })
        )}
        <PaginatorBar page={page} totalItems={filtered.length} pageSize={pageSize} onPageChange={setPage} />
      </ScrollView>

      {/* Add / Edit Party Modal */}
      <Modal visible={formOpen} transparent animationType="slide">
        <View style={styles.modalBg}>
          <View style={[styles.modalCard, { maxHeight: '90%' }]}>
            <View style={styles.rowBetween}>
              <Text style={styles.modalTitle}>{editingId ? 'Edit Party' : 'Add Party'}</Text>
              <TouchableOpacity onPress={() => setFormOpen(false)}>
                <X size={20} color={theme.colors.text} />
              </TouchableOpacity>
            </View>
            <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
              <Text style={styles.label}>Party Name *</Text>
              <TextInput value={name} onChangeText={setName} placeholder="Customer or Vendor name" style={styles.input} />
              <Text style={styles.label}>Type</Text>
              <View style={styles.rowGap}>
                {(['CUSTOMER', 'SUPPLIER', 'BOTH'] as const).map((t) => (
                  <TouchableOpacity
                    key={t}
                    onPress={() => setType(t)}
                    style={[styles.chip, type === t && styles.chipActive]}
                  >
                    <Text style={[styles.chipText, type === t && { color: '#fff' }]}>{t}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              <View style={styles.rowGap}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.label}>Phone</Text>
                  <TextInput value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder="98XXXXXXXX" style={styles.input} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.label}>Email</Text>
                  <TextInput value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" placeholder="Optional" style={styles.input} />
                </View>
              </View>
              <Text style={styles.label}>GSTIN (Optional)</Text>
              <TextInput value={gstin} onChangeText={setGstin} autoCapitalize="characters" placeholder="27..." style={styles.input} />
              <Text style={styles.label}>State</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                {INDIAN_STATES.map((s) => (
                  <TouchableOpacity
                    key={s.code}
                    onPress={() => setStateCode(s.code)}
                    style={[styles.chip, stateCode === s.code && styles.chipActive]}
                  >
                    <Text style={[styles.chipText, stateCode === s.code && { color: '#fff' }]}>
                      {s.code} - {s.name}
                    </Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
              <Text style={styles.label}>Address</Text>
              <TextInput value={address} onChangeText={setAddress} placeholder="City, Street" style={styles.input} />
              {!editingId && (
                <>
                  <Text style={styles.label}>Opening Balance (₹, + Receivable / - Payable)</Text>
                  <TextInput
                    value={openingBalance}
                    onChangeText={setOpeningBalance}
                    keyboardType="numbers-and-punctuation"
                    placeholder="0.00"
                    style={styles.input}
                  />
                </>
              )}
              <TouchableOpacity onPress={() => saveMutation.mutate()} style={styles.saveBtn}>
                <Text style={styles.saveBtnText}>{editingId ? 'Update Party' : 'Save Party'}</Text>
              </TouchableOpacity>
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Party Ledger Statement Modal */}
      <Modal visible={Boolean(ledgerParty)} transparent animationType="slide">
        <View style={styles.modalBg}>
          <View style={[styles.modalCard, { maxHeight: '88%' }]}>
            <View style={styles.rowBetween}>
              <View style={{ flex: 1 }}>
                <Text style={styles.modalTitle}>{ledgerParty?.name}</Text>
                <Text style={styles.sub}>Party Statement / Ledger</Text>
              </View>
              <TouchableOpacity onPress={() => setLedgerParty(null)}>
                <X size={20} color={theme.colors.text} />
              </TouchableOpacity>
            </View>

            {ledgerQuery.isLoading ? (
              <ActivityIndicator style={{ marginVertical: 20 }} color={theme.colors.primary} />
            ) : ledgerQuery.data ? (
              <>
                <View style={styles.ledgerSummary}>
                  <View style={styles.sumCell}>
                    <Text style={styles.sub}>Debit</Text>
                    <Text style={styles.sumVal}>{formatINR(ledgerQuery.data.summary.totalDebitPaise)}</Text>
                  </View>
                  <View style={styles.sumCell}>
                    <Text style={styles.sub}>Credit</Text>
                    <Text style={styles.sumVal}>{formatINR(ledgerQuery.data.summary.totalCreditPaise)}</Text>
                  </View>
                  <View style={styles.sumCell}>
                    <Text style={styles.sub}>Closing</Text>
                    <Text style={[styles.sumVal, { color: theme.colors.primary }]}>
                      {formatINR(ledgerQuery.data.summary.closingBalancePaise)}
                    </Text>
                  </View>
                </View>

                <ScrollView style={{ maxHeight: 340, marginTop: 10 }}>
                  {ledgerQuery.data.ledger.length === 0 ? (
                    <Text style={styles.sub}>No ledger entries yet.</Text>
                  ) : (
                    ledgerQuery.data.ledger.map((row) => (
                      <View key={row._id} style={styles.ledgerRow}>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.name}>
                            {row.refType} • {row.refNumber}
                          </Text>
                          <Text style={styles.sub}>
                            {formatShortDate(row.createdAt)} • {row.note}
                          </Text>
                        </View>
                        <View style={{ alignItems: 'flex-end' }}>
                          {row.debitPaise > 0 && (
                            <Text style={{ fontWeight: '800', color: theme.colors.danger }}>
                              Dr {formatINR(row.debitPaise)}
                            </Text>
                          )}
                          {row.creditPaise > 0 && (
                            <Text style={{ fontWeight: '800', color: theme.colors.success }}>
                              Cr {formatINR(row.creditPaise)}
                            </Text>
                          )}
                          <Text style={styles.sub}>Bal: {formatINR(row.balanceAfterPaise)}</Text>
                        </View>
                      </View>
                    ))
                  )}
                </ScrollView>
              </>
            ) : null}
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
  iconBtn: {
    padding: 7,
    borderRadius: 8,
    backgroundColor: theme.colors.primarySoft,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  ledgerSummary: {
    flexDirection: 'row',
    backgroundColor: theme.colors.primarySoft,
    borderRadius: 10,
    padding: 10,
    marginTop: 10,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  sumCell: { flex: 1, alignItems: 'center' },
  sumVal: { fontSize: 13, fontWeight: '800', color: theme.colors.text, marginTop: 2 },
  ledgerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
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
