import React, { useEffect } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { QueryClientProvider } from '@tanstack/react-query';
import { StatusBar } from 'expo-status-bar';
import {
  initialWindowMetrics,
  SafeAreaProvider,
  useSafeAreaInsets,
} from 'react-native-safe-area-context';
import { Calculator, Home, Menu, Search, Users } from 'lucide-react-native';
import { queryClient, wakeServerInBackground } from './src/api/client';
import { DashboardScreen } from './src/screens/DashboardScreen';
import { ExpensesScreen } from './src/screens/ExpensesScreen';
import { InvoicesScreen } from './src/screens/InvoicesScreen';
import { ItemsScreen } from './src/screens/ItemsScreen';
import { LoginScreen } from './src/screens/LoginScreen';
import { MoreHubScreen } from './src/screens/MoreHubScreen';
import { NewBillScreen } from './src/screens/NewBillScreen';
import { PartiesScreen } from './src/screens/PartiesScreen';
import { PartyLedgerScreen } from './src/screens/PartyLedgerScreen';
import { PaymentsScreen } from './src/screens/PaymentsScreen';
import { PriceCheckScreen } from './src/screens/PriceCheckScreen';
import { QuickSaleScreen } from './src/screens/QuickSaleScreen';
import { ReportsScreen } from './src/screens/ReportsScreen';
import { SettingsScreen } from './src/screens/SettingsScreen';
import { useAuthStore } from './src/store/authStore';
import { theme } from './src/theme';

const Tab = createBottomTabNavigator();
const MoreStack = createNativeStackNavigator();
const RootStack = createNativeStackNavigator();

function CustomersTabScreen() {
  return <PartiesScreen showTabHeader />;
}

function MoreNavigator() {
  return (
    <MoreStack.Navigator
      screenOptions={{
        headerStyle: { backgroundColor: theme.colors.primary },
        headerTintColor: '#fff',
        headerTitleStyle: { fontWeight: '800' },
      }}
    >
      <MoreStack.Screen name="MoreHub" component={MoreHubScreen} options={{ title: 'MyBill Menu' }} />
      <MoreStack.Screen name="NewBill" component={NewBillScreen} options={{ headerShown: false }} />
      <MoreStack.Screen name="Invoices" component={InvoicesScreen} options={{ title: 'Bills & Purchases' }} />
      <MoreStack.Screen name="Items" component={ItemsScreen} options={{ title: 'Items & Stock' }} />
      <MoreStack.Screen name="Parties" component={PartiesScreen} options={{ title: 'Parties' }} />
      <MoreStack.Screen name="Payments" component={PaymentsScreen} options={{ title: 'Payments' }} />
      <MoreStack.Screen name="Expenses" component={ExpensesScreen} options={{ title: 'Expenses' }} />
      <MoreStack.Screen name="Reports" component={ReportsScreen} options={{ title: 'Reports & Cash' }} />
      <MoreStack.Screen name="Settings" component={SettingsScreen} options={{ title: 'Settings' }} />
    </MoreStack.Navigator>
  );
}

function MainTabs() {
  const insets = useSafeAreaInsets();
  const bottomInset = Math.max(insets.bottom, 6);

  return (
    <Tab.Navigator
      initialRouteName="QuickSale"
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: theme.colors.primary,
        tabBarInactiveTintColor: theme.colors.textMuted,
        tabBarStyle: {
          borderTopColor: theme.colors.border,
          backgroundColor: '#fff',
          height: 56 + bottomInset,
          paddingBottom: bottomInset,
          paddingTop: 6,
        },
        tabBarLabelStyle: { fontSize: 11, fontWeight: '700' },
      }}
    >
      <Tab.Screen
        name="QuickSale"
        component={QuickSaleScreen}
        options={{
          title: 'Quick Sale',
          tabBarIcon: ({ color, size }) => <Calculator size={size} color={color} />,
        }}
      />
      <Tab.Screen
        name="Dashboard"
        component={DashboardScreen}
        options={{
          title: 'Home',
          tabBarIcon: ({ color, size }) => <Home size={size} color={color} />,
        }}
      />
      <Tab.Screen
        name="Customers"
        component={CustomersTabScreen}
        options={{
          title: 'Customers',
          tabBarIcon: ({ color, size }) => <Users size={size} color={color} />,
        }}
      />
      <Tab.Screen
        name="PriceCheck"
        component={PriceCheckScreen}
        options={{
          title: 'Price Check',
          tabBarIcon: ({ color, size }) => <Search size={size} color={color} />,
        }}
      />
      <Tab.Screen
        name="More"
        component={MoreNavigator}
        options={{
          title: 'More',
          tabBarIcon: ({ color, size }) => <Menu size={size} color={color} />,
        }}
      />
    </Tab.Navigator>
  );
}

function RootNavigator() {
  const { token, hydrated, hydrate, serverUrl } = useAuthStore();

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  useEffect(() => {
    if (hydrated && serverUrl) {
      wakeServerInBackground(serverUrl);
    }
  }, [hydrated, serverUrl]);

  if (!hydrated) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.colors.bg }}>
        <StatusBar style="dark" />
        <ActivityIndicator size="large" color={theme.colors.primary} />
      </View>
    );
  }

  if (!token) {
    return (
      <>
        <StatusBar style="dark" />
        <LoginScreen />
      </>
    );
  }

  return (
    <>
      <StatusBar style="light" />
      <NavigationContainer>
      <RootStack.Navigator>
        <RootStack.Screen name="MainTabs" component={MainTabs} options={{ headerShown: false }} />
        <RootStack.Screen
          name="PartyLedger"
          component={PartyLedgerScreen}
          options={{
            title: 'Party Ledger',
            headerStyle: { backgroundColor: theme.colors.primary },
            headerTintColor: '#fff',
            headerTitleStyle: { fontWeight: '800' },
          }}
        />
      </RootStack.Navigator>
    </NavigationContainer>
    </>
  );
}

export default function App() {
  return (
    <SafeAreaProvider initialMetrics={initialWindowMetrics}>
      <QueryClientProvider client={queryClient}>
        <RootNavigator />
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}
