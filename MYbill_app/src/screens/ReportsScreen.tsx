import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '../api/client';
import { DateFilterBar } from '../components/DateFilterBar';
import { PaginatorBar } from '../components/PaginatorBar';
import { formatINR } from '../shared';
import { theme } from '../theme';
import type {
  BusinessProfileDto,
  DayBookReport,
  GstReport,
  ItemProfitReport,
  PartyLedgerResponse,
  PartyRecord,
  StockSummaryReport,
} from '../types/api';
import {
  buildDateQueryString,
  formatShortDate,
  type DateFilterPreset,
} from '../utils/datePresets';

type ReportTab = 'DAY_BOOK' | 'PARTY_STATEMENT' | 'STOCK_SUMMARY' | 'ITEM_PROFIT' | 'GST';

const TABS: { id: ReportTab; label: string }[] = [
  { id: 'DAY_BOOK', label: 'Day Book' },
  { id: 'PARTY_STATEMENT', label: 'Party Stmt' },
  { id: 'STOCK_SUMMARY', label: 'Stock Summary' },
  { id: 'ITEM_PROFIT', label: 'Item Profit' },
  { id: 'GST', label: 'GST Return' },
];

export function ReportsScreen() {
  const [activeTab, setActiveTab] = useState<ReportTab>('DAY_BOOK');
  const [datePreset, setDatePreset] = useState<DateFilterPreset>('ALL');
  const [page, setPage] = useState(1);
  const [selectedPartyId, setSelectedPartyId] = useState('');
  const [lowStockOnly, setLowStockOnly] = useState(false);

  const qs = buildDateQueryString(datePreset);

  const profileQuery = useQuery({
    queryKey: ['business-profile'],
    queryFn: () => apiFetch<BusinessProfileDto>('/api/business-profile'),
  });
  const stockEnabled = profileQuery.data?.enableStockHandling ?? true;

  useEffect(() => {
    if (!stockEnabled && activeTab === 'STOCK_SUMMARY') {
      setActiveTab('DAY_BOOK');
      setPage(1);
    }
  }, [stockEnabled, activeTab]);

  const partiesQuery = useQuery({
    queryKey: ['parties-all'],
    queryFn: () => apiFetch<PartyRecord[]>('/api/parties'),
  });

  const effectivePartyId = selectedPartyId || partiesQuery.data?.[0]?._id || '';

  const dayBook = useQuery({
    queryKey: ['day-book', datePreset],
    enabled: activeTab === 'DAY_BOOK',
    queryFn: () => apiFetch<DayBookReport>(`/api/reports/day-book${qs}`),
  });

  const partyStmt = useQuery({
    queryKey: ['party-stmt', effectivePartyId, datePreset],
    enabled: activeTab === 'PARTY_STATEMENT' && Boolean(effectivePartyId),
    queryFn: () =>
      apiFetch<PartyLedgerResponse>(`/api/parties/${effectivePartyId}/ledger${qs}`),
  });

  const stockSummary = useQuery({
    queryKey: ['stock-summary'],
    enabled: stockEnabled && activeTab === 'STOCK_SUMMARY',
    queryFn: () => apiFetch<StockSummaryReport>('/api/reports/stock-summary'),
  });

  const itemProfit = useQuery({
    queryKey: ['item-profit', datePreset],
    enabled: activeTab === 'ITEM_PROFIT',
    queryFn: () => apiFetch<ItemProfitReport>(`/api/reports/item-profit${qs}`),
  });

  const gstReport = useQuery({
    queryKey: ['gst-report', datePreset],
    enabled: activeTab === 'GST',
    queryFn: () => apiFetch<GstReport>(`/api/reports/gst${qs}`),
  });

  const pageSize = 20;
  const totals = dayBook.data?.totals;
  const entries = dayBook.data?.entries ?? [];
  const pagedDayBook = entries.slice((page - 1) * pageSize, page * pageSize);

  const stmtLedger = partyStmt.data?.ledger ?? [];
  const pagedStmt = stmtLedger.slice((page - 1) * pageSize, page * pageSize);

  const stockRows = (stockSummary.data?.rows ?? []).filter((r) =>
    lowStockOnly ? r.isLowStock : true
  );
  const pagedStock = stockRows.slice((page - 1) * pageSize, page * pageSize);

  const profitRows = itemProfit.data?.rows ?? [];
  const pagedProfit = profitRows.slice((page - 1) * pageSize, page * pageSize);

  const hsnRows = gstReport.data?.hsnSummary ?? [];
  const pagedHsn = hsnRows.slice((page - 1) * pageSize, page * pageSize);

  function refreshActive() {
    if (activeTab === 'DAY_BOOK') void dayBook.refetch();
    if (activeTab === 'PARTY_STATEMENT') void partyStmt.refetch();
    if (activeTab === 'STOCK_SUMMARY') void stockSummary.refetch();
    if (activeTab === 'ITEM_PROFIT') void itemProfit.refetch();
    if (activeTab === 'GST') void gstReport.refetch();
  }

  const isRefreshing =
    dayBook.isRefetching ||
    partyStmt.isRefetching ||
    stockSummary.isRefetching ||
    itemProfit.isRefetching ||
    gstReport.isRefetching;

  return (
    <View style={styles.container}>
      <View style={styles.top}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
          {TABS.filter((t) => stockEnabled || t.id !== 'STOCK_SUMMARY').map((t) => {
            const active = t.id === activeTab;
            return (
              <TouchableOpacity
                key={t.id}
                onPress={() => {
                  setActiveTab(t.id);
                  setPage(1);
                }}
                style={[styles.tabChip, active && styles.tabChipActive]}
              >
                <Text style={[styles.tabText, active && { color: '#fff' }]}>{t.label}</Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
        {activeTab !== 'STOCK_SUMMARY' && (
          <DateFilterBar
            value={datePreset}
            presets={['TODAY', 'WEEK', 'MONTH', 'YEAR', 'ALL']}
            onChange={(p) => {
              setDatePreset(p);
              setPage(1);
            }}
          />
        )}
      </View>

      <ScrollView
        contentContainerStyle={{ padding: 12, paddingBottom: 28 }}
        refreshControl={<RefreshControl refreshing={isRefreshing} onRefresh={refreshActive} />}
      >
        {activeTab === 'DAY_BOOK' && (
          dayBook.isLoading ? (
            <ActivityIndicator style={{ marginTop: 30 }} color={theme.colors.primary} />
          ) : (
            <>
              <View style={styles.grid}>
                <View style={styles.kpiCard}>
                  <Text style={styles.label}>Total Sales</Text>
                  <Text style={[styles.val, { color: theme.colors.success }]}>
                    {formatINR(totals?.salesPaise ?? 0)}
                  </Text>
                </View>
                <View style={styles.kpiCard}>
                  <Text style={styles.label}>Total Purchases</Text>
                  <Text style={styles.val}>{formatINR(totals?.purchasesPaise ?? 0)}</Text>
                </View>
                <View style={styles.kpiCard}>
                  <Text style={styles.label}>Expenses</Text>
                  <Text style={[styles.val, { color: theme.colors.danger }]}>
                    {formatINR(totals?.expensesPaise ?? 0)}
                  </Text>
                </View>
                <View style={styles.kpiCard}>
                  <Text style={styles.label}>Payment Left (Due)</Text>
                  <Text style={[styles.val, { color: theme.colors.danger }]}>
                    {formatINR(totals?.paymentLeftDuePaise ?? 0)}
                  </Text>
                  {(totals?.payableDuePaise ?? 0) > 0 && (
                    <Text style={styles.subHint}>
                      To Pay: {formatINR(totals?.payableDuePaise ?? 0)}
                    </Text>
                  )}
                </View>
              </View>

              <View style={styles.cashCard}>
                <Text style={styles.cashLabel}>Cash in Hand</Text>
                <Text
                  style={[
                    styles.cashVal,
                    {
                      color:
                        (totals?.cashInHandPaise ?? 0) >= 0
                          ? theme.colors.success
                          : theme.colors.danger,
                    },
                  ]}
                >
                  {formatINR(totals?.cashInHandPaise ?? 0, true)}
                </Text>
                <Text style={styles.cashSub}>Payments In - Payments Out - Expenses</Text>
              </View>

              <Text style={styles.sectionTitle}>Day Book Ledger ({entries.length})</Text>
              {pagedDayBook.map((entry) => (
                <View key={entry._id} style={styles.rowCard}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.rowTitle}>
                      {entry.docNumber} • {entry.type}
                    </Text>
                    <Text style={styles.rowSub}>
                      {entry.partyName} • {formatShortDate(entry.date)} • {entry.mode}
                    </Text>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={styles.rowAmt}>{formatINR(entry.amountPaise)}</Text>
                    <Text style={styles.rowStatus}>{entry.status}</Text>
                  </View>
                </View>
              ))}
              <PaginatorBar page={page} totalItems={entries.length} pageSize={pageSize} onPageChange={setPage} />
            </>
          )
        )}

        {activeTab === 'PARTY_STATEMENT' && (
          <>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, marginBottom: 10 }}>
              {(partiesQuery.data ?? []).map((p) => (
                <TouchableOpacity
                  key={p._id}
                  onPress={() => {
                    setSelectedPartyId(p._id);
                    setPage(1);
                  }}
                  style={[styles.tabChip, effectivePartyId === p._id && styles.tabChipActive]}
                >
                  <Text style={[styles.tabText, effectivePartyId === p._id && { color: '#fff' }]}>
                    {p.name}
                  </Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
            {partyStmt.isLoading ? (
              <ActivityIndicator style={{ marginTop: 20 }} color={theme.colors.primary} />
            ) : partyStmt.data ? (
              <>
                <View style={styles.grid}>
                  <View style={styles.kpiCard}>
                    <Text style={styles.label}>Opening Balance</Text>
                    <Text style={styles.val}>
                      {formatINR(partyStmt.data.summary.openingBalancePaise, true)}
                    </Text>
                  </View>
                  <View style={styles.kpiCard}>
                    <Text style={styles.label}>Total Debit</Text>
                    <Text style={[styles.val, { color: theme.colors.danger }]}>
                      {formatINR(partyStmt.data.summary.totalDebitPaise)}
                    </Text>
                  </View>
                  <View style={styles.kpiCard}>
                    <Text style={styles.label}>Total Credit</Text>
                    <Text style={[styles.val, { color: theme.colors.success }]}>
                      {formatINR(partyStmt.data.summary.totalCreditPaise)}
                    </Text>
                  </View>
                  <View style={styles.kpiCard}>
                    <Text style={styles.label}>Closing Balance</Text>
                    <Text style={[styles.val, { color: theme.colors.primary }]}>
                      {formatINR(partyStmt.data.summary.closingBalancePaise, true)}
                    </Text>
                  </View>
                </View>
                <Text style={styles.sectionTitle}>Entries ({stmtLedger.length})</Text>
                {page === 1 && (
                  <View style={[styles.rowCard, { backgroundColor: '#fffbeb', borderColor: '#fde68a' }]}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.rowTitle}>OPENING B/F</Text>
                      <Text style={styles.rowSub}>Opening Balance</Text>
                    </View>
                    <View style={{ alignItems: 'flex-end' }}>
                      <Text style={[styles.rowAmt, { color: theme.colors.text }]}>
                        {formatINR(partyStmt.data.summary.openingBalancePaise, true)}
                      </Text>
                    </View>
                  </View>
                )}
                {pagedStmt.map((row) => (
                  <View key={row._id} style={styles.rowCard}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.rowTitle}>
                        {row.refType} • {row.refNumber}
                      </Text>
                      <Text style={styles.rowSub}>
                        {formatShortDate(row.createdAt)} • {row.note}
                      </Text>
                    </View>
                    <View style={{ alignItems: 'flex-end' }}>
                      <Text
                        style={{
                          fontWeight: '800',
                          color: row.debitPaise > 0 ? theme.colors.danger : theme.colors.success,
                        }}
                      >
                        {row.debitPaise > 0
                          ? `Dr ${formatINR(row.debitPaise)}`
                          : `Cr ${formatINR(row.creditPaise)}`}
                      </Text>
                      <Text style={styles.rowSub}>
                        Bal: {formatINR(row.balanceAfterPaise, true)}
                      </Text>
                    </View>
                  </View>
                ))}
                <View style={[styles.rowCard, { backgroundColor: '#fef2f2', borderColor: theme.colors.primary }]}>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.rowTitle, { color: theme.colors.primaryDark }]}>
                      Closing Balance / Totals
                    </Text>
                    <Text style={styles.rowSub}>
                      Debit: {formatINR(partyStmt.data.summary.totalDebitPaise)} • Credit:{' '}
                      {formatINR(partyStmt.data.summary.totalCreditPaise)}
                    </Text>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={[styles.rowAmt, { color: theme.colors.primary }]}>
                      {formatINR(partyStmt.data.summary.closingBalancePaise, true)}
                    </Text>
                  </View>
                </View>
                <PaginatorBar page={page} totalItems={stmtLedger.length} pageSize={pageSize} onPageChange={setPage} />
              </>
            ) : null}
          </>
        )}

        {activeTab === 'STOCK_SUMMARY' && (
          stockSummary.isLoading ? (
            <ActivityIndicator style={{ marginTop: 30 }} color={theme.colors.primary} />
          ) : (
            <>
              <View style={styles.grid}>
                <View style={styles.kpiCard}>
                  <Text style={styles.label}>Stock Cost Value</Text>
                  <Text style={styles.val}>
                    {formatINR(stockSummary.data?.totals.totalStockValuePaise ?? 0)}
                  </Text>
                </View>
                <View style={styles.kpiCard}>
                  <Text style={styles.label}>Retail Value</Text>
                  <Text style={[styles.val, { color: theme.colors.success }]}>
                    {formatINR(stockSummary.data?.totals.totalRetailValuePaise ?? 0)}
                  </Text>
                </View>
              </View>
              <View style={[styles.cashCard, { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }]}>
                <Text style={styles.label}>
                  Low Stock Only ({stockSummary.data?.totals.lowStockCount ?? 0} alerts)
                </Text>
                <Switch
                  value={lowStockOnly}
                  onValueChange={(v) => {
                    setLowStockOnly(v);
                    setPage(1);
                  }}
                  trackColor={{ true: theme.colors.primary, false: '#d1d5db' }}
                />
              </View>
              <Text style={styles.sectionTitle}>Items ({stockRows.length})</Text>
              {pagedStock.map((r) => (
                <View key={r._id} style={styles.rowCard}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.rowTitle}>{r.name}</Text>
                    <Text style={styles.rowSub}>
                      SKU: {r.sku} • Stock: {r.currentStockBase} {r.baseUnit}
                    </Text>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={styles.rowAmt}>{formatINR(r.stockValuePaise)}</Text>
                    <Text
                      style={[
                        styles.rowStatus,
                        { color: r.isLowStock ? theme.colors.danger : theme.colors.success },
                      ]}
                    >
                      {r.isLowStock ? 'LOW STOCK' : 'IN STOCK'}
                    </Text>
                  </View>
                </View>
              ))}
              <PaginatorBar page={page} totalItems={stockRows.length} pageSize={pageSize} onPageChange={setPage} />
            </>
          )
        )}

        {activeTab === 'ITEM_PROFIT' && (
          itemProfit.isLoading ? (
            <ActivityIndicator style={{ marginTop: 30 }} color={theme.colors.primary} />
          ) : (
            <>
              <View style={styles.grid}>
                <View style={styles.kpiCard}>
                  <Text style={styles.label}>Taxable Revenue</Text>
                  <Text style={styles.val}>
                    {formatINR(itemProfit.data?.totals.revenueTaxablePaise ?? 0)}
                  </Text>
                </View>
                <View style={styles.kpiCard}>
                  <Text style={styles.label}>COGS</Text>
                  <Text style={[styles.val, { color: theme.colors.danger }]}>
                    {formatINR(itemProfit.data?.totals.cogsPaise ?? 0)}
                  </Text>
                </View>
              </View>
              <View style={styles.cashCard}>
                <Text style={styles.cashLabel}>Gross Profit</Text>
                <Text
                  style={[
                    styles.cashVal,
                    {
                      color:
                        (itemProfit.data?.totals.grossProfitPaise ?? 0) >= 0
                          ? theme.colors.success
                          : theme.colors.danger,
                    },
                  ]}
                >
                  {formatINR(itemProfit.data?.totals.grossProfitPaise ?? 0, true)}
                </Text>
              </View>
              <Text style={styles.sectionTitle}>Items ({profitRows.length})</Text>
              {pagedProfit.map((r) => (
                <View key={r.itemId} style={styles.rowCard}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.rowTitle}>{r.itemName}</Text>
                    <Text style={styles.rowSub}>
                      Sold: {r.netQtyBase} • Rev {formatINR(r.revenueTaxablePaise)} • COGS{' '}
                      {formatINR(r.cogsPaise)}
                    </Text>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text
                      style={[
                        styles.rowAmt,
                        { color: r.grossProfitPaise >= 0 ? theme.colors.success : theme.colors.danger },
                      ]}
                    >
                      {formatINR(r.grossProfitPaise, true)}
                    </Text>
                    <Text style={styles.rowSub}>{r.marginPercent}% margin</Text>
                  </View>
                </View>
              ))}
              <PaginatorBar page={page} totalItems={profitRows.length} pageSize={pageSize} onPageChange={setPage} />
            </>
          )
        )}

        {activeTab === 'GST' && (
          gstReport.isLoading ? (
            <ActivityIndicator style={{ marginTop: 30 }} color={theme.colors.primary} />
          ) : gstReport.data ? (
            <>
              <View style={styles.grid}>
                <View style={styles.kpiCard}>
                  <Text style={styles.label}>Outward GST</Text>
                  <Text style={[styles.val, { color: theme.colors.primary }]}>
                    {formatINR(gstReport.data.gstr3b.outwardSupplies.totalTaxPaise)}
                  </Text>
                  <Text style={styles.subHint}>
                    B2B: {gstReport.data.gstr1.b2bCount} | B2C: {gstReport.data.gstr1.b2cCount}
                  </Text>
                </View>
                <View style={styles.kpiCard}>
                  <Text style={styles.label}>Inward ITC</Text>
                  <Text style={[styles.val, { color: theme.colors.success }]}>
                    {formatINR(gstReport.data.gstr3b.inwardItc.totalTaxPaise)}
                  </Text>
                </View>
              </View>
              <View style={styles.cashCard}>
                <Text style={styles.cashLabel}>Net GST Payable (GSTR-3B)</Text>
                <Text style={[styles.cashVal, { color: theme.colors.primary }]}>
                  {formatINR(gstReport.data.gstr3b.netTaxPayable.totalPaise)}
                </Text>
                <Text style={styles.cashSub}>
                  CGST {formatINR(gstReport.data.gstr3b.netTaxPayable.cgstPaise)} • SGST{' '}
                  {formatINR(gstReport.data.gstr3b.netTaxPayable.sgstPaise)} • IGST{' '}
                  {formatINR(gstReport.data.gstr3b.netTaxPayable.igstPaise)}
                </Text>
              </View>
              <Text style={styles.sectionTitle}>HSN Summary ({hsnRows.length})</Text>
              {pagedHsn.map((h) => (
                <View key={`${h.hsnCode}-${h.gstRate}`} style={styles.rowCard}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.rowTitle}>
                      HSN {h.hsnCode} • {h.gstRate}% GST
                    </Text>
                    <Text style={styles.rowSub}>
                      Qty: {h.totalQty} {h.uqc} • Taxable: {formatINR(h.taxableValuePaise)}
                    </Text>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={styles.rowAmt}>{formatINR(h.totalTaxPaise)}</Text>
                    <Text style={styles.rowSub}>Val: {formatINR(h.totalValuePaise)}</Text>
                  </View>
                </View>
              ))}
              <PaginatorBar page={page} totalItems={hsnRows.length} pageSize={pageSize} onPageChange={setPage} />
            </>
          ) : null
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.bg },
  top: { paddingHorizontal: 12, paddingVertical: 8, backgroundColor: '#fff', borderBottomWidth: 1, borderBottomColor: theme.colors.border },
  tabChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: '#fff',
  },
  tabChipActive: { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary },
  tabText: { fontSize: 12, fontWeight: '800', color: theme.colors.text },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  kpiCard: {
    width: '48.4%',
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  label: { fontSize: 11, color: theme.colors.textMuted, fontWeight: '600' },
  val: { fontSize: 16, fontWeight: '900', color: theme.colors.text, marginTop: 4 },
  subHint: { fontSize: 10, color: theme.colors.textMuted, marginTop: 2 },
  cashCard: {
    marginTop: 10,
    backgroundColor: '#fff',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1.5,
    borderColor: theme.colors.border,
  },
  cashLabel: { fontSize: 12, fontWeight: '700', color: theme.colors.textMuted },
  cashVal: { fontSize: 22, fontWeight: '900', marginTop: 2 },
  cashSub: { fontSize: 11, color: theme.colors.textMuted, marginTop: 2 },
  sectionTitle: { fontSize: 14, fontWeight: '800', color: theme.colors.text, marginTop: 14, marginBottom: 8 },
  rowCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 12,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  rowTitle: { fontSize: 13, fontWeight: '800', color: theme.colors.text },
  rowSub: { fontSize: 11, color: theme.colors.textMuted, marginTop: 2 },
  rowAmt: { fontSize: 14, fontWeight: '800', color: theme.colors.text },
  rowStatus: { fontSize: 10, fontWeight: '700', color: theme.colors.primary, marginTop: 2 },
});
