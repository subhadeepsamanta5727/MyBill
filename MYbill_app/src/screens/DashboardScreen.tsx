import React, { useState } from 'react';
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import {
  Calculator,
  FilePlus2,
  Package,
  ReceiptText,
  Search,
  TrendingUp,
  Users,
  Wallet,
} from 'lucide-react-native';
import { apiFetch } from '../api/client';
import { InvoiceDetailModal } from '../components/InvoiceDetailModal';
import { formatINR } from '../shared';
import { useAuthStore } from '../store/authStore';
import { theme } from '../theme';
import type { BusinessProfileDto, DashboardSummary, InvoiceRecord } from '../types/api';
import { formatShortDate } from '../utils/datePresets';

export function DashboardScreen() {
  const navigation = useNavigation<any>();
  const { user } = useAuthStore();
  const [selectedInvoice, setSelectedInvoice] = useState<InvoiceRecord | null>(null);

  const summary = useQuery({
    queryKey: ['dashboard'],
    queryFn: () => apiFetch<DashboardSummary>('/api/reports/dashboard'),
  });

  const profile = useQuery({
    queryKey: ['business-profile'],
    queryFn: () => apiFetch<BusinessProfileDto>('/api/business-profile'),
  });

  const data = summary.data;
  const stockEnabled = profile.data?.enableStockHandling ?? true;

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.topBar}>
        <View>
          <Text style={styles.brand}>{profile.data?.tradeName ?? 'MyBill'}</Text>
          <Text style={styles.userSub}>
            {user?.name} ({user?.role})
          </Text>
        </View>
        <TouchableOpacity
          onPress={() => navigation.navigate('More', { screen: 'Settings' })}
          style={styles.badge}
        >
          <Text style={styles.badgeText}>Settings</Text>
        </TouchableOpacity>
      </View>

      <ScrollView
        contentContainerStyle={styles.scroll}
        refreshControl={
          <RefreshControl
            refreshing={summary.isRefetching}
            onRefresh={() => {
              void summary.refetch();
            }}
            colors={[theme.colors.primary]}
          />
        }
      >
        {summary.isLoading ? (
          <ActivityIndicator style={{ marginTop: 40 }} color={theme.colors.primary} size="large" />
        ) : summary.isError ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>
              {summary.error instanceof Error ? summary.error.message : 'Failed to load dashboard'}
            </Text>
          </View>
        ) : (
          <>
            <View style={styles.kpiGrid}>
              <View style={styles.kpiCard}>
                <Text style={styles.kpiLabel}>Today's Sales</Text>
                <Text style={[styles.kpiValue, { color: theme.colors.primary }]}>
                  {formatINR(data?.todaySalesPaise ?? 0)}
                </Text>
                <Text style={styles.kpiHint}>{data?.todayInvoiceCount ?? 0} bill(s)</Text>
              </View>
              <View style={styles.kpiCard}>
                <Text style={styles.kpiLabel}>Today's Expenses</Text>
                <Text style={[styles.kpiValue, { color: theme.colors.danger }]}>
                  {formatINR(data?.todayExpensesPaise ?? 0)}
                </Text>
                <Text style={styles.kpiHint}>Logged today</Text>
              </View>
              <View style={styles.kpiCard}>
                <Text style={styles.kpiLabel}>To Receive</Text>
                <Text style={[styles.kpiValue, { color: theme.colors.success }]}>
                  {formatINR(data?.totalReceivablePaise ?? 0)}
                </Text>
                <Text style={styles.kpiHint}>Customer dues</Text>
              </View>
              <View style={styles.kpiCard}>
                <Text style={styles.kpiLabel}>To Pay</Text>
                <Text style={[styles.kpiValue, { color: theme.colors.warning }]}>
                  {formatINR(data?.totalPayablePaise ?? 0)}
                </Text>
                <Text style={styles.kpiHint}>Vendor dues</Text>
              </View>
              {stockEnabled && (
                <>
                  <View style={styles.kpiCard}>
                    <Text style={styles.kpiLabel}>Stock Value</Text>
                    <Text style={[styles.kpiValue, { color: theme.colors.text }]}>
                      {formatINR(data?.stockValuationPaise ?? 0)}
                    </Text>
                    <Text style={styles.kpiHint}>Purchase cost</Text>
                  </View>
                  <View style={styles.kpiCard}>
                    <Text style={styles.kpiLabel}>Low Stock Items</Text>
                    <Text
                      style={[
                        styles.kpiValue,
                        {
                          color:
                            (data?.lowStockCount ?? 0) > 0
                              ? theme.colors.danger
                              : theme.colors.success,
                        },
                      ]}
                    >
                      {data?.lowStockCount ?? 0}
                    </Text>
                    <Text style={styles.kpiHint}>At/below alert</Text>
                  </View>
                </>
              )}
            </View>

            <Text style={styles.sectionTitle}>Quick Actions</Text>
            <View style={styles.actionsGrid}>
              <TouchableOpacity
                style={styles.actionTile}
                onPress={() => navigation.navigate('QuickSale')}
              >
                <Calculator size={20} color={theme.colors.primary} />
                <Text style={styles.actionLabel}>Quick Sale</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.actionTile}
                onPress={() => navigation.navigate('More', { screen: 'NewBill' })}
              >
                <FilePlus2 size={20} color={theme.colors.primary} />
                <Text style={styles.actionLabel}>New Bill</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.actionTile}
                onPress={() => navigation.navigate('PriceCheck')}
              >
                <Search size={20} color={theme.colors.primary} />
                <Text style={styles.actionLabel}>Price Check</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.actionTile}
                onPress={() => navigation.navigate('More', { screen: 'Items' })}
              >
                <Package size={20} color={theme.colors.primary} />
                <Text style={styles.actionLabel}>Items</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.actionTile}
                onPress={() => navigation.navigate('Customers')}
              >
                <Users size={20} color={theme.colors.primary} />
                <Text style={styles.actionLabel}>Customers</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.actionTile}
                onPress={() => navigation.navigate('More', { screen: 'Payments' })}
              >
                <Wallet size={20} color={theme.colors.primary} />
                <Text style={styles.actionLabel}>Payments</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.actionTile}
                onPress={() => navigation.navigate('More', { screen: 'Expenses' })}
              >
                <ReceiptText size={20} color={theme.colors.primary} />
                <Text style={styles.actionLabel}>Expenses</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.actionTile}
                onPress={() => navigation.navigate('More', { screen: 'Reports' })}
              >
                <TrendingUp size={20} color={theme.colors.primary} />
                <Text style={styles.actionLabel}>Reports</Text>
              </TouchableOpacity>
            </View>

            <View style={styles.sectionHead}>
              <Text style={styles.sectionTitle}>Recent Bills</Text>
              <TouchableOpacity onPress={() => navigation.navigate('More', { screen: 'Invoices' })}>
                <Text style={styles.linkText}>View All</Text>
              </TouchableOpacity>
            </View>
            {(data?.recentInvoices ?? []).map((inv) => (
              <TouchableOpacity
                key={inv._id}
                style={styles.listCard}
                onPress={() => setSelectedInvoice(inv)}
              >
                <View style={{ flex: 1 }}>
                  <Text style={styles.invNo}>
                    {inv.invoiceNumber} • {inv.invoiceType}
                  </Text>
                  <Text style={styles.invSub}>
                    {inv.customerSnapshot?.name} • {formatShortDate(inv.invoiceDate)}
                  </Text>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={styles.invAmt}>{formatINR(inv.grandTotalPaise)}</Text>
                  <Text style={styles.invStatus}>{inv.paymentStatus}</Text>
                </View>
              </TouchableOpacity>
            ))}

            {stockEnabled && (data?.lowStockItems ?? []).length > 0 && (
              <>
                <Text style={[styles.sectionTitle, { marginTop: 14 }]}>
                  Low Stock Alert ({data?.lowStockCount ?? 0})
                </Text>
                {(data?.lowStockItems ?? []).map((item) => (
                  <View key={item._id} style={styles.listCard}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.invNo}>{item.name}</Text>
                      <Text style={styles.invSub}>SKU: {item.sku}</Text>
                    </View>
                    <Text style={[styles.invAmt, { color: theme.colors.danger }]}>
                      {item.currentStockBase} {item.baseUnit}
                    </Text>
                  </View>
                ))}
              </>
            )}
          </>
        )}
      </ScrollView>

      <InvoiceDetailModal
        visible={Boolean(selectedInvoice)}
        invoice={selectedInvoice}
        profile={profile.data}
        onClose={() => setSelectedInvoice(null)}
        onInvoiceUpdated={(updated) => setSelectedInvoice(updated)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: theme.colors.bg },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: theme.colors.primary,
  },
  brand: { fontSize: 18, fontWeight: '900', color: '#fff' },
  userSub: { fontSize: 11, color: '#fee2e2', marginTop: 1 },
  badge: {
    backgroundColor: 'rgba(255,255,255,0.18)',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
  },
  badgeText: { color: '#fff', fontSize: 11, fontWeight: '700' },
  scroll: { padding: 14, paddingBottom: 28 },
  kpiGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  kpiCard: {
    width: '48.4%',
    backgroundColor: '#fff',
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  kpiLabel: { fontSize: 11, color: theme.colors.textMuted, fontWeight: '600' },
  kpiValue: { fontSize: 17, fontWeight: '900', marginTop: 4 },
  kpiHint: { fontSize: 10, color: theme.colors.textMuted, marginTop: 2 },
  sectionHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 16,
    marginBottom: 8,
  },
  sectionTitle: { fontSize: 14, fontWeight: '800', color: theme.colors.text, marginTop: 14, marginBottom: 8 },
  linkText: { fontSize: 12, fontWeight: '700', color: theme.colors.primary },
  actionsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  actionTile: {
    width: '23.3%',
    backgroundColor: '#fff',
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  actionLabel: { fontSize: 11, fontWeight: '700', color: theme.colors.text, textAlign: 'center' },
  listCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 12,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: '#f3f4f6',
  },
  invNo: { fontSize: 13, fontWeight: '700', color: theme.colors.text },
  invSub: { fontSize: 11, color: theme.colors.textMuted, marginTop: 2 },
  invAmt: { fontSize: 14, fontWeight: '800', color: theme.colors.text },
  invStatus: { fontSize: 10, fontWeight: '700', color: theme.colors.primary, marginTop: 2 },
  errorBox: {
    backgroundColor: theme.colors.dangerSoft,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: 14,
    borderRadius: 12,
  },
  errorText: { color: theme.colors.danger, fontSize: 13, fontWeight: '600' },
});
