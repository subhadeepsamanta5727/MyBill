import React from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import {
  FilePlus2,
  FileText,
  Package,
  ReceiptText,
  Settings,
  Sparkles,
  TrendingUp,
  Users,
  Wallet,
} from 'lucide-react-native';
import { theme } from '../theme';

const MENU = [
  {
    route: 'NewBill',
    title: 'New Bill (Sale / Purchase)',
    sub: 'Create GST Sale Invoice, Purchase, Estimate or Credit Note',
    Icon: FilePlus2,
    highlight: true,
  },
  { route: 'Invoices', title: 'Invoices & Purchases', sub: 'Sales, Quick Purchases & Estimates', Icon: FileText, highlight: false },
  { route: 'Items', title: 'Items & Stock', sub: 'Categories, Stock +/- & Rates', Icon: Package, highlight: false },
  { route: 'Parties', title: 'Customers & Suppliers', sub: 'Balances & Contact Directory', Icon: Users, highlight: false },
  { route: 'Payments', title: 'Payment In / Out', sub: 'Record receipts & vendor payouts', Icon: Wallet, highlight: false },
  { route: 'Expenses', title: 'Expenses', sub: 'Track shop expenses by category', Icon: ReceiptText, highlight: false },
  { route: 'Reports', title: 'Reports & Cash in Hand', sub: 'Day Book, Sales, Purchases & Cash', Icon: TrendingUp, highlight: false },
  { route: 'Settings', title: 'Settings & Server URL', sub: 'API connection, UPI & preferences', Icon: Settings, highlight: false },
] as const;

export function MoreHubScreen() {
  const navigation = useNavigation<any>();

  return (
    <ScrollView style={styles.container} contentContainerStyle={{ padding: 14, gap: 10 }}>
      {MENU.map(({ route, title, sub, Icon, highlight }) => (
        <TouchableOpacity
          key={route}
          onPress={() => navigation.navigate(route)}
          style={[styles.card, highlight && styles.cardHighlight]}
          activeOpacity={0.8}
        >
          {highlight && <View style={styles.highlightBar} />}
          <View style={[styles.iconBox, highlight && styles.iconBoxHighlight]}>
            <Icon size={20} color={highlight ? '#fff' : theme.colors.primary} />
          </View>
          <View style={{ flex: 1 }}>
            <View style={styles.titleRow}>
              <Text style={[styles.title, highlight && styles.titleHighlight]}>{title}</Text>
              {highlight && (
                <View style={styles.highlightBadge}>
                  <Sparkles size={10} color="#fff" />
                  <Text style={styles.highlightBadgeText}>BILLING</Text>
                </View>
              )}
            </View>
            <Text style={styles.sub}>{sub}</Text>
          </View>
        </TouchableOpacity>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.bg },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#fff',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: theme.colors.border,
    overflow: 'hidden',
  },
  cardHighlight: {
    borderWidth: 2,
    borderColor: theme.colors.primary,
    backgroundColor: '#fef2f2',
    shadowColor: theme.colors.primary,
    shadowOpacity: 0.14,
    shadowRadius: 8,
    elevation: 3,
  },
  highlightBar: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    width: 5,
    backgroundColor: theme.colors.primary,
  },
  iconBox: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: theme.colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconBoxHighlight: {
    backgroundColor: theme.colors.primary,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  title: { fontSize: 15, fontWeight: '800', color: theme.colors.text, flexShrink: 1 },
  titleHighlight: { color: theme.colors.primaryDark },
  highlightBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: theme.colors.primary,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  highlightBadgeText: { color: '#fff', fontSize: 10, fontWeight: '900', letterSpacing: 0.4 },
  sub: { fontSize: 12, color: theme.colors.textMuted, marginTop: 2 },
});
