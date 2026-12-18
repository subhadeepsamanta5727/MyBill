import React, { useEffect, useState } from 'react';
import {
  Alert,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useMutation } from '@tanstack/react-query';
import { X } from 'lucide-react-native';
import { apiFetch, queryClient } from '../api/client';
import { INDIAN_STATES, paiseToRupeesInput, rupeesToPaise } from '../shared';
import { theme } from '../theme';
import type { PartyRecord } from '../types/api';

interface Props {
  visible: boolean;
  party: PartyRecord | null;
  initialName?: string;
  onClose: () => void;
  onSaved?: (saved: PartyRecord) => void;
}

export function PartyFormModal({ visible, party, initialName = '', onClose, onSaved }: Props) {
  const insets = useSafeAreaInsets();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [address, setAddress] = useState('');
  const [type, setType] = useState<'CUSTOMER' | 'SUPPLIER' | 'BOTH'>('CUSTOMER');
  const [gstin, setGstin] = useState('');
  const [stateCode, setStateCode] = useState('27');
  const [openingBalance, setOpeningBalance] = useState('');

  useEffect(() => {
    if (!visible) return;
    if (party) {
      setName(party.name);
      setPhone(party.phone ?? '');
      setEmail(party.email ?? '');
      setAddress(party.address ?? '');
      setType(party.type);
      setGstin(party.gstin ?? '');
      setStateCode(party.stateCode || '27');
      setOpeningBalance(party.openingBalancePaise ? paiseToRupeesInput(party.openingBalancePaise) : '');
    } else {
      setName(initialName);
      setPhone('');
      setEmail('');
      setAddress('');
      setType('CUSTOMER');
      setGstin('');
      setStateCode('27');
      setOpeningBalance('');
    }
  }, [visible, party, initialName]);

  const saveMutation = useMutation({
    mutationFn: () => {
      if (!name.trim()) {
        throw new Error('Party name is required');
      }
      const payload = {
        name: name.trim(),
        phone: phone.trim(),
        email: email.trim(),
        address: address.trim(),
        type,
        gstin: gstin.trim().toUpperCase(),
        stateCode,
        ...(party ? {} : { openingBalancePaise: rupeesToPaise(openingBalance || '0') }),
      };
      if (party) {
        return apiFetch<PartyRecord>(`/api/parties/${party._id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
      }
      return apiFetch<PartyRecord>('/api/parties', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    },
    onSuccess: (saved) => {
      onClose();
      onSaved?.(saved);
      void queryClient.invalidateQueries({ queryKey: ['parties-all'] });
      void queryClient.invalidateQueries({ queryKey: ['parties-customers'] });
      void queryClient.invalidateQueries({ queryKey: ['party-ledger', saved._id] });
    },
    onError: (err) => {
      Alert.alert('Party Error', err instanceof Error ? err.message : 'Unable to save party');
    },
  });

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={[styles.modalBg, { paddingTop: Math.max(insets.top, 14), paddingBottom: Math.max(insets.bottom, 14) }]}>
        <View style={[styles.modalCard, { maxHeight: '90%' }]}>
          <View style={styles.rowBetween}>
            <Text style={styles.modalTitle}>{party ? 'Edit Party' : 'Add Party'}</Text>
            <TouchableOpacity onPress={onClose}>
              <X size={20} color={theme.colors.text} />
            </TouchableOpacity>
          </View>
          <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
            <Text style={styles.label}>Name *</Text>
            <TextInput value={name} onChangeText={setName} placeholder="Party name" style={styles.input} />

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

            <Text style={styles.label}>Phone</Text>
            <TextInput
              value={phone}
              onChangeText={setPhone}
              keyboardType="phone-pad"
              placeholder="9876543210"
              style={styles.input}
            />

            <Text style={styles.label}>Email</Text>
            <TextInput
              value={email}
              onChangeText={setEmail}
              keyboardType="email-address"
              autoCapitalize="none"
              placeholder="party@email.com"
              style={styles.input}
            />

            <Text style={styles.label}>GSTIN</Text>
            <TextInput
              value={gstin}
              onChangeText={setGstin}
              autoCapitalize="characters"
              placeholder="27AAAAA0000A1Z5"
              style={styles.input}
            />

            <Text style={styles.label}>State</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
              {INDIAN_STATES.slice(0, 15).map((s) => (
                <TouchableOpacity
                  key={s.code}
                  onPress={() => setStateCode(s.code)}
                  style={[styles.chip, stateCode === s.code && styles.chipActive]}
                >
                  <Text style={[styles.chipText, stateCode === s.code && { color: '#fff' }]}>
                    {s.code} {s.name}
                  </Text>
                </TouchableOpacity>
              ))}
            </ScrollView>

            <Text style={styles.label}>Address</Text>
            <TextInput value={address} onChangeText={setAddress} placeholder="City, Street" style={styles.input} />

            {!party && (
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

            <TouchableOpacity
              onPress={() => saveMutation.mutate()}
              disabled={saveMutation.isPending}
              style={[styles.saveBtn, saveMutation.isPending && { opacity: 0.6 }]}
            >
              <Text style={styles.saveBtnText}>
                {saveMutation.isPending ? 'Saving...' : party ? 'Update Party' : 'Save Party'}
              </Text>
            </TouchableOpacity>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  modalBg: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', padding: 14 },
  modalCard: { backgroundColor: '#fff', borderRadius: 16, padding: 16 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  rowGap: { flexDirection: 'row', gap: 8, alignItems: 'center' },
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
  chip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  chipActive: { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary },
  chipText: { fontSize: 11, fontWeight: '700', color: theme.colors.text },
  saveBtn: {
    marginTop: 14,
    backgroundColor: theme.colors.primary,
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: 'center',
  },
  saveBtnText: { color: '#fff', fontWeight: '800', fontSize: 14 },
});
