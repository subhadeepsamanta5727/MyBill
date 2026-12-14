import React from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { theme } from '../theme';
import type { DateFilterPreset } from '../utils/datePresets';

const OPTIONS: { id: DateFilterPreset; label: string }[] = [
  { id: 'TODAY', label: 'Today' },
  { id: 'WEEK', label: 'This Week' },
  { id: 'MONTH', label: 'This Month' },
  { id: 'YEAR', label: 'This Year' },
  { id: 'ALL', label: 'All' },
];

interface Props {
  value: DateFilterPreset;
  onChange: (next: DateFilterPreset) => void;
  presets?: DateFilterPreset[];
}

export function DateFilterBar({ value, onChange, presets }: Props) {
  const list = presets ? OPTIONS.filter((o) => presets.includes(o.id)) : OPTIONS;
  return (
    <View style={styles.wrap}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
        {list.map((opt) => {
          const active = opt.id === value;
          return (
            <TouchableOpacity
              key={opt.id}
              onPress={() => onChange(opt.id)}
              style={[styles.chip, active && styles.chipActive]}
              activeOpacity={0.75}
            >
              <Text style={[styles.label, active && styles.labelActive]}>{opt.label}</Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginVertical: 6 },
  row: { gap: 8, paddingHorizontal: 2 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: '#fff',
  },
  chipActive: {
    backgroundColor: theme.colors.primary,
    borderColor: theme.colors.primary,
  },
  label: {
    fontSize: 12,
    fontWeight: '600',
    color: theme.colors.text,
  },
  labelActive: {
    color: '#fff',
  },
});
