import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Server, Wifi } from 'lucide-react-native';
import { apiFetch, testServerHealth } from '../api/client';
import { useAuthStore } from '../store/authStore';
import { theme } from '../theme';
import type { AuthUser } from '../types/api';

export function LoginScreen() {
  const { serverUrl, setServerUrl, setAuth } = useAuthStore();
  const [urlInput, setUrlInput] = useState(serverUrl);
  const [email, setEmail] = useState('admin@mybill.in');
  const [password, setPassword] = useState('admin123');
  const [loading, setLoading] = useState(false);
  const [testing, setTesting] = useState(false);
  const [healthStatus, setHealthStatus] = useState<{ ok: boolean; msg: string } | null>(null);

  useEffect(() => {
    setUrlInput(serverUrl);
  }, [serverUrl]);

  async function handleTestConnection() {
    setTesting(true);
    setHealthStatus(null);
    await setServerUrl(urlInput);
    const res = await testServerHealth(urlInput);
    setHealthStatus({ ok: res.ok, msg: res.message });
    setTesting(false);
  }

  async function handleLogin() {
    if (!email.trim() || !password) {
      Alert.alert('Missing Credentials', 'Please enter email and password.');
      return;
    }
    setLoading(true);
    try {
      await setServerUrl(urlInput);
      const res = await apiFetch<{ token: string; user: AuthUser }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: email.trim(), password }),
      });
      await setAuth(res.token, res.user);
    } catch (err) {
      Alert.alert('Sign In Failed', err instanceof Error ? err.message : 'Unable to sign in');
    } finally {
      setLoading(false);
    }
  }

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <View style={styles.brandBox}>
            <View style={styles.logoBadge}>
              <Text style={styles.logoText}>MB</Text>
            </View>
            <Text style={styles.title}>MyBill</Text>
            <Text style={styles.subtitle}>GST Billing, Quick POS & Inventory</Text>
          </View>

          <View style={styles.card}>
            <View style={styles.serverHead}>
              <Server size={16} color={theme.colors.primary} />
              <Text style={styles.cardSectionTitle}>API Server Connection</Text>
            </View>
            <TextInput
              value={urlInput}
              onChangeText={setUrlInput}
              placeholder="https://mybill-m54k.onrender.com"
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              style={styles.input}
            />
            <View style={styles.presetRow}>
              <TouchableOpacity
                onPress={() => setUrlInput('https://mybill-m54k.onrender.com')}
                style={styles.presetChip}
              >
                <Text style={styles.presetText}>Live Server</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => setUrlInput('http://192.168.29.163:4000')}
                style={styles.presetChip}
              >
                <Text style={styles.presetText}>LAN PC</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => setUrlInput('http://10.0.2.2:4000')}
                style={styles.presetChip}
              >
                <Text style={styles.presetText}>Android Emu</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={handleTestConnection}
                disabled={testing}
                style={[styles.presetChip, styles.testChip]}
              >
                <Wifi size={12} color={theme.colors.primary} />
                <Text style={[styles.presetText, { color: theme.colors.primary }]}>
                  {testing ? 'Testing...' : 'Test API'}
                </Text>
              </TouchableOpacity>
            </View>
            {healthStatus && (
              <Text
                style={[
                  styles.healthMsg,
                  { color: healthStatus.ok ? theme.colors.success : theme.colors.danger },
                ]}
              >
                {healthStatus.msg}
              </Text>
            )}

            <View style={styles.divider} />

            <Text style={styles.label}>Email</Text>
            <TextInput
              value={email}
              onChangeText={setEmail}
              placeholder="admin@mybill.in"
              autoCapitalize="none"
              keyboardType="email-address"
              style={styles.input}
            />

            <Text style={styles.label}>Password</Text>
            <TextInput
              value={password}
              onChangeText={setPassword}
              placeholder="••••••••"
              secureTextEntry
              style={styles.input}
            />

            <TouchableOpacity
              onPress={handleLogin}
              disabled={loading}
              style={[styles.loginBtn, loading && { opacity: 0.7 }]}
              activeOpacity={0.85}
            >
              {loading ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.loginBtnText}>Sign In to MyBill</Text>
              )}
            </TouchableOpacity>

            <View style={styles.demoRow}>
              <TouchableOpacity
                onPress={() => {
                  setEmail('admin@mybill.in');
                  setPassword('admin123');
                }}
                style={styles.demoBtn}
              >
                <Text style={styles.demoBtnText}>Fill Admin Demo</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => {
                  setEmail('cashier@mybill.in');
                  setPassword('admin123');
                }}
                style={styles.demoBtn}
              >
                <Text style={styles.demoBtnText}>Fill Cashier Demo</Text>
              </TouchableOpacity>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: theme.colors.bg },
  scroll: { padding: 20, justifyContent: 'center', flexGrow: 1 },
  brandBox: { alignItems: 'center', marginBottom: 22 },
  logoBadge: {
    width: 60,
    height: 60,
    borderRadius: 18,
    backgroundColor: theme.colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  logoText: { color: '#fff', fontSize: 24, fontWeight: '900' },
  title: { fontSize: 28, fontWeight: '900', color: theme.colors.primary },
  subtitle: { fontSize: 13, color: theme.colors.textMuted, marginTop: 2 },
  card: {
    backgroundColor: '#fff',
    borderRadius: 18,
    padding: 18,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  serverHead: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 8 },
  cardSectionTitle: { fontSize: 13, fontWeight: '700', color: theme.colors.text },
  label: { fontSize: 12, fontWeight: '700', color: theme.colors.text, marginBottom: 4, marginTop: 10 },
  input: {
    borderWidth: 1,
    borderColor: theme.colors.borderMuted,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    backgroundColor: '#fff',
    color: theme.colors.text,
  },
  presetRow: { flexDirection: 'row', gap: 8, marginTop: 8, flexWrap: 'wrap' },
  presetChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: '#f3f4f6',
  },
  testChip: {
    backgroundColor: theme.colors.primarySoft,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  presetText: { fontSize: 11, fontWeight: '700', color: theme.colors.text },
  healthMsg: { fontSize: 12, fontWeight: '600', marginTop: 6 },
  divider: { height: 1, backgroundColor: '#f3f4f6', marginVertical: 14 },
  loginBtn: {
    marginTop: 16,
    backgroundColor: theme.colors.primary,
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: 'center',
  },
  loginBtnText: { color: '#fff', fontSize: 15, fontWeight: '800' },
  demoRow: { flexDirection: 'row', gap: 10, marginTop: 12 },
  demoBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: theme.colors.primarySoft,
    alignItems: 'center',
  },
  demoBtnText: { fontSize: 11, fontWeight: '700', color: theme.colors.primaryDark },
});
