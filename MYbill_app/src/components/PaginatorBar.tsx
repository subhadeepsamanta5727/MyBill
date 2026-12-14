import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { theme } from '../theme';

interface Props {
  page: number;
  totalItems: number;
  pageSize?: number;
  onPageChange: (nextPage: number) => void;
}

export function PaginatorBar({ page, totalItems, pageSize = 20, onPageChange }: Props) {
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  if (totalItems <= pageSize) {
    return (
      <View style={styles.container}>
        <Text style={styles.meta}>Showing {totalItems} item(s)</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <Text style={styles.meta}>
        Page {page} of {totalPages} ({totalItems} total)
      </Text>
      <View style={styles.btns}>
        <TouchableOpacity
          disabled={page <= 1}
          onPress={() => onPageChange(Math.max(1, page - 1))}
          style={[styles.btn, page <= 1 && styles.btnDisabled]}
        >
          <Text style={[styles.btnText, page <= 1 && styles.btnTextDisabled]}>Prev</Text>
        </TouchableOpacity>
        <TouchableOpacity
          disabled={page >= totalPages}
          onPress={() => onPageChange(Math.min(totalPages, page + 1))}
          style={[styles.btn, page >= totalPages && styles.btnDisabled]}
        >
          <Text style={[styles.btnText, page >= totalPages && styles.btnTextDisabled]}>Next</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    paddingHorizontal: 4,
  },
  meta: {
    fontSize: 12,
    color: theme.colors.textMuted,
    fontWeight: '500',
  },
  btns: {
    flexDirection: 'row',
    gap: 8,
  },
  btn: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: '#fff',
  },
  btnDisabled: {
    opacity: 0.45,
  },
  btnText: {
    fontSize: 12,
    fontWeight: '700',
    color: theme.colors.primary,
  },
  btnTextDisabled: {
    color: theme.colors.textMuted,
  },
});
