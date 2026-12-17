import React, { useEffect, useState } from 'react';
import {
  Alert,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useMutation, useQuery } from '@tanstack/react-query';
import { apiFetch, queryClient, testServerHealth } from '../api/client';
import {
  INDIAN_STATES,
  INVOICE_COLOR_PRESETS,
  NORMAL_PRINTER_THEMES,
  PRINT_FORMATS,
  THERMAL_PRINTER_THEMES,
} from '../shared';
import { useAuthStore } from '../store/authStore';
import { theme } from '../theme';
import type { BusinessProfileDto } from '../types/api';

export function SettingsScreen() {
  const { serverUrl, user, setServerUrl, logout } = useAuthStore();
  const [urlInput, setUrlInput] = useState(serverUrl);
  const [testing, setTesting] = useState(false);

  // Business profile & Terms
  const [tradeName, setTradeName] = useState('');
  const [legalName, setLegalName] = useState('');
  const [gstin, setGstin] = useState('');
  const [stateCode, setStateCode] = useState('27');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState('');
  const [upiId, setUpiId] = useState('');
  const [upiPayeeName, setUpiPayeeName] = useState('');
  const [footerNote, setFooterNote] = useState('');

  const profileQuery = useQuery({
    queryKey: ['business-profile'],
    queryFn: () => apiFetch<BusinessProfileDto>('/api/business-profile'),
  });

  useEffect(() => {
    const p = profileQuery.data;
    if (!p) return;
    setTradeName(p.tradeName ?? '');
    setLegalName(p.legalName ?? '');
    setGstin(p.gstin ?? '');
    setStateCode(p.stateCode ?? '27');
    setPhone(p.phone ?? '');
    setEmail(p.email ?? '');
    setAddress(p.address ?? '');
    setUpiId(p.upiId ?? '');
    setUpiPayeeName(p.upiPayeeName ?? '');
    setFooterNote(p.invoiceFooterNote ?? '');
  }, [profileQuery.data]);

  const prefMutation = useMutation({
    mutationFn: (patch: Partial<BusinessProfileDto>) =>
      apiFetch<BusinessProfileDto>('/api/business-profile/preferences', {
        method: 'PATCH',
        body: JSON.stringify(patch),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['business-profile'] });
    },
    onError: (err) => {
      Alert.alert('Settings Error', err instanceof Error ? err.message : 'Unable to update');
    },
  });

  const saveProfileMutation = useMutation({
    mutationFn: () =>
      apiFetch<BusinessProfileDto>('/api/business-profile', {
        method: 'PUT',
        body: JSON.stringify({
          ...(profileQuery.data ?? {}),
          tradeName: tradeName.trim(),
          legalName: legalName.trim(),
          gstin: gstin.trim().toUpperCase(),
          stateCode,
          phone: phone.trim(),
          email: email.trim(),
          address: address.trim(),
          upiId: upiId.trim(),
          upiPayeeName: upiPayeeName.trim(),
          invoiceFooterNote: footerNote.trim(),
        }),
      }),
    onSuccess: () => {
      Alert.alert('Saved', 'Business profile updated.');
      void queryClient.invalidateQueries({ queryKey: ['business-profile'] });
    },
    onError: (err) => {
      Alert.alert('Save Error', err instanceof Error ? err.message : 'Unable to update profile');
    },
  });

  async function handleSaveServer() {
    setTesting(true);
    await setServerUrl(urlInput);
    const res = await testServerHealth(urlInput);
    setTesting(false);
    Alert.alert(res.ok ? 'Connected' : 'Connection Check', res.message);
  }

  const p = profileQuery.data;

  return (
    <ScrollView style={styles.container} contentContainerStyle={{ padding: 14, gap: 12, paddingBottom: 32 }}>
      <View style={styles.card}>
        <Text style={styles.title}>API Server URL</Text>
        <Text style={styles.sub}>
          Live cloud URL (https://mybill-m54k.onrender.com), Wi-Fi LAN IP, or Android Emulator (http://10.0.2.2:4000).
        </Text>
        <TextInput
          value={urlInput}
          onChangeText={setUrlInput}
          autoCapitalize="none"
          keyboardType="url"
          style={styles.input}
        />
        <TouchableOpacity onPress={handleSaveServer} disabled={testing} style={styles.btn}>
          <Text style={styles.btnText}>{testing ? 'Testing...' : 'Save & Test Connection'}</Text>
        </TouchableOpacity>
      </View>

      {p && (
        <>
          {/* Invoice Themes & Color Picker */}
          <View style={styles.card}>
            <Text style={styles.title}>Invoice Themes & Color</Text>

            <Text style={styles.label}>Default Print Format</Text>
            <View style={styles.rowWrap}>
              {PRINT_FORMATS.map((f) => (
                <TouchableOpacity
                  key={f}
                  onPress={() => prefMutation.mutate({ defaultPrintFormat: f })}
                  style={[styles.chip, p.defaultPrintFormat === f && styles.chipActive]}
                >
                  <Text style={[styles.chipText, p.defaultPrintFormat === f && { color: '#fff' }]}>
                    {f}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <Text style={styles.label}>A4 Theme</Text>
            <View style={styles.rowWrap}>
              {NORMAL_PRINTER_THEMES.map((t) => (
                <TouchableOpacity
                  key={t}
                  onPress={() => prefMutation.mutate({ normalTheme: t })}
                  style={[styles.chip, p.normalTheme === t && styles.chipActive]}
                >
                  <Text style={[styles.chipText, p.normalTheme === t && { color: '#fff' }]}>
                    {t.replace(/_/g, ' ')}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <Text style={styles.label}>Thermal Theme</Text>
            <View style={styles.rowWrap}>
              {THERMAL_PRINTER_THEMES.map((t) => (
                <TouchableOpacity
                  key={t}
                  onPress={() => prefMutation.mutate({ thermalTheme: t })}
                  style={[styles.chip, p.thermalTheme === t && styles.chipActive]}
                >
                  <Text style={[styles.chipText, p.thermalTheme === t && { color: '#fff' }]}>
                    {t.replace('THERMAL_', '').replace(/_/g, ' ')}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <Text style={styles.label}>Invoice Color</Text>
            <View style={styles.colorGrid}>
              {INVOICE_COLOR_PRESETS.map((c) => {
                const active = (p.invoiceColor ?? '#dc2626').toLowerCase() === c.hex.toLowerCase();
                return (
                  <TouchableOpacity
                    key={c.id}
                    onPress={() => prefMutation.mutate({ invoiceColor: c.hex })}
                    style={[styles.colorPill, active && { borderColor: c.hex, borderWidth: 2 }]}
                  >
                    <View style={[styles.swatch, { backgroundColor: c.hex }]} />
                    <Text style={styles.colorLabel}>{c.label}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <View style={styles.switchRow}>
              <View style={{ flex: 1, paddingRight: 10 }}>
                <Text style={styles.switchLabel}>GST on New Sale Bill</Text>
                <Text style={[styles.sub, { marginBottom: 0, marginTop: 2 }]}>
                  OFF creates Non-GST bills and hides Taxable Subtotal, CGST &amp; SGST (shows Total only).
                </Text>
              </View>
              <Switch
                value={p.enableGstOnSale ?? true}
                onValueChange={(v) => prefMutation.mutate({ enableGstOnSale: v })}
                trackColor={{ true: theme.colors.primary, false: '#d1d5db' }}
              />
            </View>
            <View style={styles.switchRow}>
              <Text style={styles.switchLabel}>Show Challan No on Sales</Text>
              <Switch
                value={p.showChallanNumber}
                onValueChange={(v) => prefMutation.mutate({ showChallanNumber: v })}
                trackColor={{ true: theme.colors.primary, false: '#d1d5db' }}
              />
            </View>
            <View style={styles.switchRow}>
              <Text style={styles.switchLabel}>Show Line GST Columns</Text>
              <Switch
                value={p.showLineGst}
                onValueChange={(v) => prefMutation.mutate({ showLineGst: v })}
                trackColor={{ true: theme.colors.primary, false: '#d1d5db' }}
              />
            </View>
            <View style={styles.switchRow}>
              <Text style={styles.switchLabel}>Show UPI QR on Sale Bills</Text>
              <Switch
                value={p.showQrOnPrint}
                onValueChange={(v) => prefMutation.mutate({ showQrOnPrint: v })}
                trackColor={{ true: theme.colors.primary, false: '#d1d5db' }}
              />
            </View>
            <View style={styles.switchRow}>
              <Text style={styles.switchLabel}>Show Terms & Conditions Note</Text>
              <Switch
                value={p.showTermsOnPrint}
                onValueChange={(v) => prefMutation.mutate({ showTermsOnPrint: v })}
                trackColor={{ true: theme.colors.primary, false: '#d1d5db' }}
              />
            </View>

            <Text style={styles.label}>Terms & Conditions Note</Text>
            <TextInput
              value={footerNote}
              onChangeText={setFooterNote}
              multiline
              numberOfLines={3}
              placeholder="Goods once sold are subject to store terms..."
              style={[styles.input, { minHeight: 68, textAlignVertical: 'top' }]}
            />
            <TouchableOpacity
              onPress={() => {
                prefMutation.mutate(
                  { invoiceFooterNote: footerNote.trim() },
                  {
                    onSuccess: () => Alert.alert('Saved', 'Terms & Conditions note saved.'),
                  }
                );
              }}
              style={styles.btn}
            >
              <Text style={styles.btnText}>Save Terms & Note</Text>
            </TouchableOpacity>
          </View>

          {/* Business Profile Details */}
          <View style={styles.card}>
            <Text style={styles.title}>Business Profile</Text>
            <Text style={styles.label}>Trade Name</Text>
            <TextInput value={tradeName} onChangeText={setTradeName} style={styles.input} />
            <Text style={styles.label}>Legal Name</Text>
            <TextInput value={legalName} onChangeText={setLegalName} style={styles.input} />
            <Text style={styles.label}>GSTIN</Text>
            <TextInput value={gstin} onChangeText={setGstin} autoCapitalize="characters" style={styles.input} />
            <Text style={styles.label}>Home State</Text>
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
            <Text style={styles.label}>UPI ID (for QR Payments)</Text>
            <TextInput value={upiId} onChangeText={setUpiId} autoCapitalize="none" style={styles.input} />
            <Text style={styles.label}>UPI Payee Name</Text>
            <TextInput value={upiPayeeName} onChangeText={setUpiPayeeName} style={styles.input} />
            <Text style={styles.label}>Phone</Text>
            <TextInput value={phone} onChangeText={setPhone} style={styles.input} />
            <Text style={styles.label}>Email</Text>
            <TextInput value={email} onChangeText={setEmail} autoCapitalize="none" style={styles.input} />
            <Text style={styles.label}>Address</Text>
            <TextInput value={address} onChangeText={setAddress} style={styles.input} />

            {user?.role === 'ADMIN' ? (
              <TouchableOpacity
                onPress={() => saveProfileMutation.mutate()}
                disabled={saveProfileMutation.isPending}
                style={styles.btn}
              >
                <Text style={styles.btnText}>
                  {saveProfileMutation.isPending ? 'Saving...' : 'Save Business Profile'}
                </Text>
              </TouchableOpacity>
            ) : (
              <Text style={[styles.sub, { marginTop: 8 }]}>
                Only ADMIN users can update core business profile details.
              </Text>
            )}
          </View>
        </>
      )}

      <View style={styles.card}>
        <Text style={styles.title}>Account</Text>
        <Text style={styles.meta}>
          {user?.name} • {user?.email} ({user?.role})
        </Text>
        <TouchableOpacity onPress={() => logout()} style={styles.logoutBtn}>
          <Text style={styles.logoutText}>Sign Out</Text>
        </TouchableOpacity>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.bg },
  card: {
    backgroundColor: '#fff',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  title: { fontSize: 15, fontWeight: '800', color: theme.colors.text, marginBottom: 4 },
  sub: { fontSize: 12, color: theme.colors.textMuted, marginBottom: 10 },
  label: { fontSize: 12, fontWeight: '700', color: theme.colors.text, marginTop: 10, marginBottom: 4 },
  meta: { fontSize: 13, color: theme.colors.text, marginTop: 4 },
  rowWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  chipActive: { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary },
  chipText: { fontSize: 11, fontWeight: '700', color: theme.colors.text },
  colorGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
  colorPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: theme.colors.borderMuted,
    backgroundColor: '#fff',
  },
  swatch: { width: 16, height: 16, borderRadius: 999 },
  colorLabel: { fontSize: 11, fontWeight: '700', color: theme.colors.text },
  input: {
    borderWidth: 1,
    borderColor: theme.colors.borderMuted,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 13,
    color: theme.colors.text,
  },
  btn: {
    marginTop: 10,
    backgroundColor: theme.colors.primary,
    paddingVertical: 11,
    borderRadius: 10,
    alignItems: 'center',
  },
  btnText: { color: '#fff', fontWeight: '800', fontSize: 13 },
  switchRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#f3f4f6',
  },
  switchLabel: { fontSize: 13, fontWeight: '700', color: theme.colors.text },
  logoutBtn: {
    marginTop: 12,
    borderWidth: 1.5,
    borderColor: theme.colors.danger,
    paddingVertical: 11,
    borderRadius: 10,
    alignItems: 'center',
  },
  logoutText: { color: theme.colors.danger, fontWeight: '800', fontSize: 14 },
});
