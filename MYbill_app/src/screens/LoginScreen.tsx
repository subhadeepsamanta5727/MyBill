import React, { useState } from 'react';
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
import { apiFetch } from '../api/client';
import { useAuthStore } from '../store/authStore';
import { theme } from '../theme';
import type { AuthUser } from '../types/api';

export function LoginScreen() {
  const { setAuth } = useAuthStore();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);

  async function signInWith(loginEmail: string, loginPassword: string) {
    if (!loginEmail.trim() || !loginPassword) {
      Alert.alert('Missing Credentials', 'Please enter email and password.');
      return;
    }
    setLoading(true);
    try {
      const res = await apiFetch<{ token: string; user: AuthUser }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: loginEmail.trim(), password: loginPassword }),
      });
      await setAuth(res.token, res.user);
    } catch (err) {
      Alert.alert('Sign In Failed', err instanceof Error ? err.message : 'Unable to sign in');
    } finally {
      setLoading(false);
    }
  }

  function handleQuickAdminLogin() {
    setEmail('admin@mybill.in');
    setPassword('admin123');
    void signInWith('admin@mybill.in', 'admin123');
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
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
              onPress={() => void signInWith(email, password)}
              disabled={loading}
              style={[styles.loginBtn, loading && { opacity: 0.7 }]}
              activeOpacity={0.85}
            >
              {loading ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.loginBtnText}>Sign In</Text>
              )}
            </TouchableOpacity>

            <TouchableOpacity
              onPress={handleQuickAdminLogin}
              disabled={loading}
              style={[styles.adminQuickBtn, loading && { opacity: 0.7 }]}
              activeOpacity={0.85}
            >
              <Text style={styles.adminQuickBtnText}>Quick Login as Admin</Text>
            </TouchableOpacity>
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
  loginBtn: {
    marginTop: 18,
    backgroundColor: theme.colors.primary,
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: 'center',
  },
  loginBtnText: { color: '#fff', fontSize: 15, fontWeight: '800' },
  adminQuickBtn: {
    marginTop: 10,
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: theme.colors.primarySoft,
    borderWidth: 1,
    borderColor: theme.colors.border,
    alignItems: 'center',
  },
  adminQuickBtnText: { fontSize: 14, fontWeight: '800', color: theme.colors.primaryDark },
});
