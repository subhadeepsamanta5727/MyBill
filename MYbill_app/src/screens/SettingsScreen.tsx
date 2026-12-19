import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useMutation, useQuery } from '@tanstack/react-query';
import {
  Building2,
  ChevronDown,
  ChevronRight,
  FileText,
  Server,
  SlidersHorizontal,
} from 'lucide-react-native';
import { apiFetch, queryClient, testServerHealth } from '../api/client';
import {
  INDIAN_STATES,
  INVOICE_COLOR_PRESETS,
  NORMAL_PRINTER_THEMES,
  PRINT_FORMATS,
  THERMAL_PRINTER_THEMES,
} from '../shared';
import { DEFAULT_API_URL, useAuthStore } from '../store/authStore';
import { theme } from '../theme';
import type { BusinessProfileDto } from '../types/api';

type SettingsSectionKey = 'BUSINESS' | 'INVOICE' | 'API' | 'APPLICATION';

interface SectionHeaderProps {
  sectionKey: SettingsSectionKey;
  title: string;
  subtitle: string;
  Icon: React.ComponentType<{ size?: number; color?: string }>;
  expanded: boolean;
  onToggle: (key: SettingsSectionKey) => void;
}

function SectionCardHeader({
  sectionKey,
  title,
  subtitle,
  Icon,
  expanded,
  onToggle,
}: SectionHeaderProps) {
  return (
    <TouchableOpacity
      onPress={() => onToggle(sectionKey)}
      activeOpacity={0.8}
      style={styles.sectionHeader}
    >
      <View style={styles.sectionIconBox}>
        <Icon size={18} color={theme.colors.primary} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.sectionTitle}>{title}</Text>
        <Text style={styles.sectionSub} numberOfLines={1}>
          {subtitle}
        </Text>
      </View>
      {expanded ? (
        <ChevronDown size={18} color={theme.colors.primary} />
      ) : (
        <ChevronRight size={18} color={theme.colors.textMuted} />
      )}
    </TouchableOpacity>
  );
}

export function SettingsScreen() {
  const insets = useSafeAreaInsets();
  const { serverUrl, user, setServerUrl, logout } = useAuthStore();
  const [openSection, setOpenSection] = useState<SettingsSectionKey | null>(null);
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
    setUrlInput(serverUrl);
  }, [serverUrl]);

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
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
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
      Alert.alert('Saved', 'Business settings updated.');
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

  function toggleSection(key: SettingsSectionKey) {
    setOpenSection((prev) => (prev === key ? null : key));
  }

  const p = profileQuery.data;

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={{ padding: 14, gap: 12, paddingBottom: 32 + insets.bottom }}
      keyboardShouldPersistTaps="handled"
    >
      {/* 1. Business Settings */}
      <View style={styles.card}>
        <SectionCardHeader
          sectionKey="BUSINESS"
          title="Business Settings"
          subtitle={p?.tradeName ? `${p.tradeName} • GSTIN, UPI & contact` : 'Trade name, GSTIN, UPI ID & address'}
          Icon={Building2}
          expanded={openSection === 'BUSINESS'}
          onToggle={toggleSection}
        />
        {openSection === 'BUSINESS' && (
          <View style={styles.sectionBody}>
            {profileQuery.isLoading || !p ? (
              <ActivityIndicator style={{ marginVertical: 16 }} color={theme.colors.primary} />
            ) : (
              <>
                <Text style={[styles.label, { marginTop: 4 }]}>Trade Name</Text>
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
                      {saveProfileMutation.isPending ? 'Saving...' : 'Save Business Settings'}
                    </Text>
                  </TouchableOpacity>
                ) : (
                  <Text style={[styles.sub, { marginTop: 8 }]}>
                    Only ADMIN users can update core business profile details.
                  </Text>
                )}
              </>
            )}
          </View>
        )}
      </View>

      {/* 2. Invoice Settings */}
      <View style={styles.card}>
        <SectionCardHeader
          sectionKey="INVOICE"
          title="Invoice Settings"
          subtitle={
            p
              ? `${p.defaultPrintFormat} • GST ${p.enableGstOnSale ?? true ? 'ON' : 'OFF'} • Themes & terms`
              : 'Themes, GST toggle, print format & terms'
          }
          Icon={FileText}
          expanded={openSection === 'INVOICE'}
          onToggle={toggleSection}
        />
        {openSection === 'INVOICE' && (
          <View style={styles.sectionBody}>
            {profileQuery.isLoading || !p ? (
              <ActivityIndicator style={{ marginVertical: 16 }} color={theme.colors.primary} />
            ) : (
              <>
                <Text style={[styles.label, { marginTop: 4 }]}>Default Print Format</Text>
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
                  <Text style={styles.switchLabel}>Show Terms &amp; Conditions Note</Text>
                  <Switch
                    value={p.showTermsOnPrint}
                    onValueChange={(v) => prefMutation.mutate({ showTermsOnPrint: v })}
                    trackColor={{ true: theme.colors.primary, false: '#d1d5db' }}
                  />
                </View>

                <Text style={styles.label}>Terms &amp; Conditions Note</Text>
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
                  <Text style={styles.btnText}>Save Terms &amp; Note</Text>
                </TouchableOpacity>
              </>
            )}
          </View>
        )}
      </View>

      {/* 3. API Settings */}
      <View style={styles.card}>
        <SectionCardHeader
          sectionKey="API"
          title="API Settings"
          subtitle={serverUrl || 'API Server URL & connection check'}
          Icon={Server}
          expanded={openSection === 'API'}
          onToggle={toggleSection}
        />
        {openSection === 'API' && (
          <View style={styles.sectionBody}>
            <Text style={[styles.label, { marginTop: 4 }]}>API Server URL</Text>
            <Text style={styles.sub}>
              Live cloud URL ({DEFAULT_API_URL}), Wi-Fi LAN IP, or Android Emulator (http://10.0.2.2:4000).
            </Text>
            <TextInput
              value={urlInput}
              onChangeText={setUrlInput}
              autoCapitalize="none"
              keyboardType="url"
              placeholder={DEFAULT_API_URL}
              style={styles.input}
            />
            {urlInput.trim() !== DEFAULT_API_URL && (
              <TouchableOpacity
                onPress={() => setUrlInput(DEFAULT_API_URL)}
                style={[styles.chip, { alignSelf: 'flex-start', marginTop: 8 }]}
              >
                <Text style={styles.chipText}>Use Live Cloud URL</Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity onPress={handleSaveServer} disabled={testing} style={styles.btn}>
              <Text style={styles.btnText}>{testing ? 'Testing...' : 'Save & Test Connection'}</Text>
            </TouchableOpacity>
          </View>
        )}
      </View>

      {/* 4. Application Settings */}
      <View style={styles.card}>
        <SectionCardHeader
          sectionKey="APPLICATION"
          title="Application Settings"
          subtitle={
            user
              ? `${user.name} (${user.role}) • Stock ${p?.enableStockHandling ?? true ? 'ON' : 'OFF'}`
              : 'Account info & app preferences'
          }
          Icon={SlidersHorizontal}
          expanded={openSection === 'APPLICATION'}
          onToggle={toggleSection}
        />
        {openSection === 'APPLICATION' && (
          <View style={styles.sectionBody}>
            {p && (
              <View style={[styles.switchRow, { marginTop: 0, paddingTop: 0, borderTopWidth: 0, marginBottom: 10 }]}>
                <View style={{ flex: 1, paddingRight: 10 }}>
                  <Text style={styles.switchLabel}>Stock Handling (Inventory)</Text>
                  <Text style={[styles.sub, { marginBottom: 0, marginTop: 2 }]}>
                    OFF disables stock updates on bills and hides stock counts &amp; low-stock alerts across the app.
                  </Text>
                </View>
                <Switch
                  value={p.enableStockHandling ?? true}
                  onValueChange={(v) => prefMutation.mutate({ enableStockHandling: v })}
                  disabled={user?.role !== 'ADMIN'}
                  trackColor={{ true: theme.colors.primary, false: '#d1d5db' }}
                />
              </View>
            )}

            <View style={styles.infoBox}>
              <Text style={styles.infoLabel}>Signed In Account</Text>
              <Text style={styles.meta}>
                {user?.name} • {user?.email}
              </Text>
              <Text style={styles.infoRole}>Role: {user?.role ?? 'STAFF'}</Text>
            </View>

            <View style={styles.infoBox}>
              <Text style={styles.infoLabel}>Application Info</Text>
              <Text style={styles.meta}>MyBill POS Mobile • Version 1.0.0</Text>
            </View>

            <TouchableOpacity
              onPress={() => {
                void queryClient.invalidateQueries();
                Alert.alert('Refreshed', 'Synced latest catalog, parties, bills and settings from server.');
              }}
              style={styles.secondaryBtn}
            >
              <Text style={styles.secondaryBtnText}>Refresh All Data</Text>
            </TouchableOpacity>

            <TouchableOpacity onPress={() => logout()} style={styles.logoutBtn}>
              <Text style={styles.logoutText}>Sign Out</Text>
            </TouchableOpacity>
          </View>
        )}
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
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  sectionIconBox: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: theme.colors.primarySoft,
    borderWidth: 1,
    borderColor: theme.colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionTitle: { fontSize: 15, fontWeight: '800', color: theme.colors.text },
  sectionSub: { fontSize: 11, color: theme.colors.textMuted, marginTop: 1 },
  sectionBody: {
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#f3f4f6',
  },
  sub: { fontSize: 12, color: theme.colors.textMuted, marginBottom: 8 },
  label: { fontSize: 12, fontWeight: '700', color: theme.colors.text, marginTop: 10, marginBottom: 4 },
  meta: { fontSize: 13, fontWeight: '700', color: theme.colors.text, marginTop: 2 },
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
  infoBox: {
    backgroundColor: '#f9fafb',
    borderRadius: 10,
    padding: 10,
    borderWidth: 1,
    borderColor: '#f3f4f6',
    marginBottom: 8,
  },
  infoLabel: { fontSize: 11, fontWeight: '700', color: theme.colors.textMuted },
  infoRole: { fontSize: 11, fontWeight: '700', color: theme.colors.primary, marginTop: 2 },
  secondaryBtn: {
    marginTop: 4,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.primarySoft,
    paddingVertical: 11,
    borderRadius: 10,
    alignItems: 'center',
  },
  secondaryBtnText: { color: theme.colors.primary, fontWeight: '800', fontSize: 13 },
  logoutBtn: {
    marginTop: 10,
    borderWidth: 1.5,
    borderColor: theme.colors.danger,
    paddingVertical: 11,
    borderRadius: 10,
    alignItems: 'center',
  },
  logoutText: { color: theme.colors.danger, fontWeight: '800', fontSize: 14 },
});
