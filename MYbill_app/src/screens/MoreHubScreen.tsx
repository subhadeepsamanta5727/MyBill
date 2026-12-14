import React from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import {
  FileText,
  Package,
  ReceiptText,
  Settings,
  TrendingUp,
  Users,
  Wallet,
} from 'lucide-react-native';
import { theme } from '../theme';

const MENU = [
  { route: 'Invoices', title: 'Invoices & Purchases', sub: 'Sales, Quick Purchases & Estimates', Icon: FileText },
  { route: 'Items', title: 'Items & Stock', sub: 'Categories, Stock +/- & Rates', Icon: Package },
  { route: 'Parties', title: 'Customers & Suppliers', sub: 'Balances & Contact Directory', Icon: Users },
  { route: 'Payments', title: 'Payment In / Out', sub: 'Record receipts & vendor payouts', Icon: Wallet },
  { route: 'Expenses', title: 'Expenses', sub: 'Track shop expenses by category', Icon: ReceiptText },
  { route: 'Reports', title: 'Reports & Cash in Hand', sub: 'Day Book, Sales, Purchases & Cash', Icon: TrendingUp },
  { route: 'Settings', title: 'Settings & Server URL', sub: 'API connection, UPI & preferences', Icon: Settings },
] as const;

export function MoreHubScreen() {
  const navigation = useNavigation<any>();

  return (
    <ScrollView style={styles.container} contentContainerStyle={{ padding: 14, gap: 10 }}>
      {MENU.map(({ route, title, sub, Icon }) => (
        <TouchableOpacity
          key={route}
          onPress={() => navigation.navigate(route)}
          style={styles.card}
          activeOpacity={0.8}
        >
          <View style={styles.iconBox}>
            <Icon size={20} color={theme.colors.primary} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.title}>{title}</Text>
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
  },
  iconBox: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: theme.colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { fontSize: 15, fontWeight: '800', color: theme.colors.text },
  sub: { fontSize: 12, color: theme.colors.textMuted, marginTop: 2 },
});
