import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  Modal,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useRoute } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useQuery } from '@tanstack/react-query';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { IndianRupee, MessageCircle, Pencil, Printer, Receipt, Share2, X } from 'lucide-react-native';
import { apiFetch } from '../api/client';
import { DateFilterBar } from '../components/DateFilterBar';
import { InvoiceDetailModal } from '../components/InvoiceDetailModal';
import { PaginatorBar } from '../components/PaginatorBar';
import { PartyFormModal } from '../components/PartyFormModal';
import { PartyQuickPayModal } from '../components/PartyQuickPayModal';
import { PayLaterBillModal } from '../components/PayLaterBillModal';
import { formatINR, getStateName } from '../shared';
import { theme } from '../theme';
import type { BusinessProfileDto, InvoiceRecord, PartyLedgerResponse, PartyRecord } from '../types/api';
import {
  buildDateQueryString,
  formatShortDate,
  type DateFilterPreset,
} from '../utils/datePresets';

function escapeHtml(text?: string | null): string {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function normalizeHexColor(raw?: string): string {
  return raw && /^#[0-9a-fA-F]{6}$/.test(raw.trim()) ? raw.trim() : '#dc2626';
}

function buildLedgerPdfHtml(
  party: PartyRecord,
  data: PartyLedgerResponse,
  profile?: BusinessProfileDto
): string {
  const accent = normalizeHexColor(profile?.invoiceColor);
  const rows = Array.isArray(data.ledger) ? data.ledger : [];
  const summary = data.summary ?? {
    openingBalancePaise: 0,
    totalDebitPaise: 0,
    totalCreditPaise: 0,
    closingBalancePaise: party.currentBalancePaise ?? 0,
    from: null,
    to: null,
  };
  const stateLabel = party.stateCode ? getStateName(party.stateCode) : '';

  const openingRowHtml = `
    <tr style="background:#fffbeb;font-weight:bold;">
      <td>Start</td>
      <td>OPENING B/F</td>
      <td>—</td>
      <td style="text-align:right;color:#9ca3af;">—</td>
      <td style="text-align:right;color:#9ca3af;">—</td>
      <td style="text-align:right;font-weight:bold;">${formatINR(summary.openingBalancePaise, true)}</td>
    </tr>`;
  const rowsHtml =
    openingRowHtml +
    (rows.length === 0
      ? `<tr><td colspan="6" style="text-align:center;color:#6b7280;padding:14px;">No ledger entries in this period.</td></tr>`
      : rows
          .map(
            (row) => `
          <tr>
            <td>${escapeHtml(formatShortDate(row.createdAt))}</td>
            <td>${escapeHtml(row.refType)}</td>
            <td style="font-family:monospace;">${escapeHtml(row.refNumber)}</td>
            <td style="text-align:right;color:#b91c1c;">${row.debitPaise > 0 ? formatINR(row.debitPaise) : '—'}</td>
            <td style="text-align:right;color:#047857;">${row.creditPaise > 0 ? formatINR(row.creditPaise) : '—'}</td>
            <td style="text-align:right;font-weight:bold;">${formatINR(row.balanceAfterPaise, true)}</td>
          </tr>`
          )
          .join(''));
  const footerRowHtml = `
    <tr style="background:#fef2f2;font-weight:bold;color:#b91c1c;">
      <td colspan="3">Closing Balance / Totals (${rows.length} entries)</td>
      <td style="text-align:right;">${formatINR(summary.totalDebitPaise)}</td>
      <td style="text-align:right;color:#047857;">${formatINR(summary.totalCreditPaise)}</td>
      <td style="text-align:right;">${formatINR(summary.closingBalancePaise, true)}</td>
    </tr>`;

  return `<!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1.0" />
        <style>
          @page { size: A4; margin: 12mm; }
          * { box-sizing: border-box; }
          body { font-family: Arial, Helvetica, sans-serif; margin: 0; padding: 14px; color: #111827; font-size: 12px; }
          .head { border-bottom: 2px solid ${accent}; padding-bottom: 10px; margin-bottom: 12px; }
          .brand { font-size: 18px; font-weight: bold; color: ${accent}; }
          .party { background: #fef2f2; border: 1px solid #fecaca; padding: 10px; border-radius: 8px; margin-bottom: 12px; line-height: 1.45; }
          .kpi-table { width: 100%; border-collapse: separate; border-spacing: 6px 0; margin: 0 -6px 12px -6px; }
          .kpi-cell { width: 25%; border: 1px solid #e5e7eb; border-radius: 6px; padding: 8px; vertical-align: top; }
          .kpi-label { font-size: 10px; color: #6b7280; }
          .kpi-val { font-size: 13px; font-weight: bold; margin-top: 2px; }
          table.ledger { width: 100%; border-collapse: collapse; }
          table.ledger th { background: ${accent}; color: #fff; text-align: left; padding: 6px; font-size: 11px; }
          table.ledger td { border-bottom: 1px solid #e5e7eb; padding: 6px; font-size: 11px; }
        </style>
      </head>
      <body>
        <div class="head">
          <div class="brand">${escapeHtml(profile?.tradeName || 'MyBill')} — Party Statement</div>
          ${profile?.address ? `<div>${escapeHtml(profile.address)}</div>` : ''}
        </div>
        <div class="party">
          <strong>${escapeHtml(party.name)}</strong> (${escapeHtml(party.type)})<br/>
          ${party.phone ? `Phone: ${escapeHtml(party.phone)} | ` : ''}${party.gstin ? `GSTIN: ${escapeHtml(party.gstin)} | ` : ''}${escapeHtml(stateLabel)}
          ${party.address ? `<br/>${escapeHtml(party.address)}` : ''}
        </div>
        <table class="kpi-table">
          <tr>
            <td class="kpi-cell"><div class="kpi-label">Opening</div><div class="kpi-val">${formatINR(summary.openingBalancePaise, true)}</div></td>
            <td class="kpi-cell"><div class="kpi-label">Debit (+)</div><div class="kpi-val">${formatINR(summary.totalDebitPaise)}</div></td>
            <td class="kpi-cell"><div class="kpi-label">Credit (-)</div><div class="kpi-val">${formatINR(summary.totalCreditPaise)}</div></td>
            <td class="kpi-cell"><div class="kpi-label">Closing</div><div class="kpi-val" style="color:${accent}">${formatINR(summary.closingBalancePaise, true)}</div></td>
          </tr>
        </table>
        <table class="ledger">
          <thead>
            <tr>
              <th>Date</th>
              <th>Type</th>
              <th>Ref #</th>
              <th style="text-align:right">Debit</th>
              <th style="text-align:right">Credit</th>
              <th style="text-align:right">Balance</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
          <tfoot>${footerRowHtml}</tfoot>
        </table>
      </body>
    </html>`;
}

export function PartyLedgerScreen() {
  const insets = useSafeAreaInsets();
  const route = useRoute<any>();
  const initialParty = route.params?.party as PartyRecord;
  const [partyState, setPartyState] = useState<PartyRecord>(initialParty);
  const [editOpen, setEditOpen] = useState(false);
  const [quickPayOpen, setQuickPayOpen] = useState(false);
  const [payLaterOpen, setPayLaterOpen] = useState(false);
  const [previewInvoice, setPreviewInvoice] = useState<InvoiceRecord | null>(null);
  const [pdfMenuOpen, setPdfMenuOpen] = useState(false);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [datePreset, setDatePreset] = useState<DateFilterPreset>('ALL');
  const [page, setPage] = useState(1);

  const qs = buildDateQueryString(datePreset);

  const profileQuery = useQuery({
    queryKey: ['business-profile'],
    queryFn: () => apiFetch<BusinessProfileDto>('/api/business-profile'),
  });

  const ledgerQuery = useQuery({
    queryKey: ['party-ledger', initialParty._id, datePreset],
    queryFn: () => apiFetch<PartyLedgerResponse>(`/api/parties/${initialParty._id}/ledger${qs}`),
  });

  const party = ledgerQuery.data?.party ?? partyState;
  const summary = ledgerQuery.data?.summary;
  const rows = ledgerQuery.data?.ledger ?? [];
  const pageSize = 25;
  const paged = rows.slice((page - 1) * pageSize, page * pageSize);

  const isWalkInParty = Boolean(party.isWalkIn || /walk[\s-]*in/i.test(party.name));
  const isSupplierOnly = party.type === 'SUPPLIER';
  const liveClosingBalancePaise =
    summary?.closingBalancePaise ?? party.currentBalancePaise ?? 0;

  function handleOpenPayLater() {
    if (isWalkInParty) {
      Alert.alert(
        'Customer Required',
        'Walk-in Cash Customer cannot hold a credit balance. Open a named customer from the Customers list to create a PayLater Bill.'
      );
      return;
    }
    setPayLaterOpen(true);
  }

  async function handleSaveOrPrintPdf() {
    if (!ledgerQuery.data || pdfBusy) return;
    setPdfBusy(true);
    try {
      const html = buildLedgerPdfHtml(party, ledgerQuery.data, profileQuery.data);
      setPdfMenuOpen(false);
      await Print.printAsync({ html, width: 595, height: 842 });
    } catch (err) {
      Alert.alert('PDF Error', err instanceof Error ? err.message : 'Unable to print/save PDF');
    } finally {
      setPdfBusy(false);
    }
  }

  function buildWhatsAppStatementUrl(): string {
    const tradeName = profileQuery.data?.tradeName || 'MyBill';
    const opening = formatINR(summary?.openingBalancePaise ?? 0, true);
    const debit = formatINR(summary?.totalDebitPaise ?? 0);
    const credit = formatINR(summary?.totalCreditPaise ?? 0);
    const closing = formatINR(liveClosingBalancePaise, true);
    const msg =
      `*${tradeName} — Party Statement*\n` +
      `Party: *${party.name}*\n` +
      `Period: ${datePreset}\n` +
      `Opening: ${opening}\n` +
      `Debit (+): ${debit}\n` +
      `Credit (-): ${credit}\n` +
      `Closing Balance: *${closing}*`;
    const digits = (party.phone ?? '').replace(/\D/g, '');
    const waTarget = digits.length === 10 ? `91${digits}` : digits.length >= 11 ? digits : '';
    return waTarget
      ? `https://wa.me/${waTarget}?text=${encodeURIComponent(msg)}`
      : `https://wa.me/?text=${encodeURIComponent(msg)}`;
  }

  async function handleShareWhatsApp() {
    if (!ledgerQuery.data || pdfBusy) return;
    setPdfBusy(true);
    try {
      const html = buildLedgerPdfHtml(party, ledgerQuery.data, profileQuery.data);
      const { uri } = await Print.printToFileAsync({
        html,
        width: 595,
        height: 842,
      });
      if (await Sharing.isAvailableAsync()) {
        setPdfMenuOpen(false);
        await Sharing.shareAsync(uri, {
          mimeType: 'application/pdf',
          UTI: 'com.adobe.pdf',
          dialogTitle: `${party.name || 'Party'} Statement`,
        });
        return;
      }
      throw new Error('File sharing unavailable');
    } catch {
      setPdfMenuOpen(false);
      try {
        await Linking.openURL(buildWhatsAppStatementUrl());
      } catch {
        Alert.alert('WhatsApp Unavailable', 'Could not open WhatsApp on this device.');
      }
    } finally {
      setPdfBusy(false);
    }
  }

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={[styles.content, { paddingBottom: 28 + insets.bottom }]}
      refreshControl={
        <RefreshControl
          refreshing={ledgerQuery.isRefetching}
          onRefresh={() => {
            void ledgerQuery.refetch();
          }}
          colors={[theme.colors.primary]}
        />
      }
    >
      {/* Top Customer / Supplier Details Card */}
      <View style={styles.partyCard}>
        <View style={styles.rowBetween}>
          <View style={{ flex: 1 }}>
            <View style={styles.nameRow}>
              <Text style={styles.partyName}>{party.name}</Text>
              <TouchableOpacity onPress={() => setEditOpen(true)} style={styles.editBtn}>
                <Pencil size={13} color={theme.colors.primary} />
                <Text style={styles.editBtnText}>Edit</Text>
              </TouchableOpacity>
            </View>
            <View style={styles.badgeRow}>
              <View style={styles.typePill}>
                <Text style={styles.typePillText}>{party.type}</Text>
              </View>
              <Text style={styles.metaText}>{getStateName(party.stateCode)}</Text>
            </View>
          </View>
          <TouchableOpacity
            onPress={() => setPdfMenuOpen(true)}
            disabled={!ledgerQuery.data}
            style={[styles.pdfBtn, !ledgerQuery.data && { opacity: 0.55 }]}
          >
            <Share2 size={14} color="#fff" />
            <Text style={styles.pdfBtnText}>PDF</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.detailGrid}>
          {Boolean(party.phone) && <Text style={styles.detailLine}>Phone: {party.phone}</Text>}
          {Boolean(party.email) && <Text style={styles.detailLine}>Email: {party.email}</Text>}
          {Boolean(party.gstin) && <Text style={styles.detailLine}>GSTIN: {party.gstin}</Text>}
          {Boolean(party.address) && <Text style={styles.detailLine}>Address: {party.address}</Text>}
          {!party.phone && !party.email && !party.gstin && !party.address && (
            <Text style={styles.metaText}>No additional contact details added.</Text>
          )}
        </View>
      </View>

      {/* Date Filter Bar */}
      <View style={styles.filterBox}>
        <DateFilterBar
          value={datePreset}
          presets={['TODAY', 'MONTH', 'ALL']}
          onChange={(p) => {
            setDatePreset(p);
            setPage(1);
          }}
        />
      </View>

      {ledgerQuery.isLoading ? (
        <ActivityIndicator style={{ marginTop: 32 }} color={theme.colors.primary} size="large" />
      ) : (
        <>
          {/* 4 Summary Cards: Opening, Debit, Credit, Closing */}
          <View style={styles.kpiGrid}>
            <View style={styles.kpiCard}>
              <Text style={styles.kpiLabel}>Opening Balance</Text>
              <Text style={styles.kpiVal}>
                {formatINR(summary?.openingBalancePaise ?? 0, true)}
              </Text>
            </View>
            <View style={styles.kpiCard}>
              <Text style={styles.kpiLabel}>Debit (+)</Text>
              <Text style={[styles.kpiVal, { color: theme.colors.danger }]}>
                {formatINR(summary?.totalDebitPaise ?? 0)}
              </Text>
            </View>
            <View style={styles.kpiCard}>
              <Text style={styles.kpiLabel}>Credit (-)</Text>
              <Text style={[styles.kpiVal, { color: theme.colors.success }]}>
                {formatINR(summary?.totalCreditPaise ?? 0)}
              </Text>
            </View>
            <View
              style={[
                styles.kpiCard,
                liveClosingBalancePaise < 0 && !isSupplierOnly
                  ? styles.closingCreditCard
                  : styles.closingCard,
              ]}
            >
              <Text
                style={[
                  styles.kpiLabel,
                  {
                    color:
                      liveClosingBalancePaise < 0 && !isSupplierOnly
                        ? '#065f46'
                        : theme.colors.primaryDark,
                  },
                ]}
              >
                Closing Balance
              </Text>
              <Text
                style={[
                  styles.kpiVal,
                  {
                    color:
                      liveClosingBalancePaise < 0 && !isSupplierOnly
                        ? theme.colors.success
                        : theme.colors.primary,
                  },
                ]}
              >
                {formatINR(summary?.closingBalancePaise ?? 0, true)}
              </Text>
            </View>
          </View>

          {/* Proper Ledger Table */}
          <View style={styles.ledgerBox}>
            <View style={styles.tableHeader}>
              <Text style={[styles.thText, { flex: 1.5 }]}>Date / Particulars</Text>
              <Text style={[styles.thText, styles.thRight]}>Debit</Text>
              <Text style={[styles.thText, styles.thRight]}>Credit</Text>
              <Text style={[styles.thText, styles.thRight]}>Balance</Text>
            </View>

            {page === 1 && summary && (
              <View style={styles.openingRow}>
                <View style={{ flex: 1.5, paddingRight: 6 }}>
                  <Text style={styles.openingTitle}>OPENING B/F</Text>
                  <Text style={styles.dateText}>Opening Balance</Text>
                </View>
                <Text style={styles.cellDash}>—</Text>
                <Text style={styles.cellDash}>—</Text>
                <Text style={[styles.cellNum, styles.cellBal]}>
                  {formatINR(summary.openingBalancePaise, true)}
                </Text>
              </View>
            )}

            {paged.length === 0 ? (
              <Text style={styles.emptyText}>No ledger entries recorded for this period.</Text>
            ) : (
              paged.map((row, idx) => (
                <View
                  key={row._id}
                  style={[styles.tableRow, idx % 2 === 1 && styles.tableRowAlt]}
                >
                  <View style={{ flex: 1.5, paddingRight: 6 }}>
                    <Text style={styles.refText}>
                      {row.refType} • {row.refNumber}
                    </Text>
                    <Text style={styles.dateText}>{formatShortDate(row.createdAt)}</Text>
                    {Boolean(row.note) && <Text style={styles.noteText}>{row.note}</Text>}
                  </View>
                  <Text style={[styles.cellNum, { color: theme.colors.danger }]}>
                    {row.debitPaise > 0 ? formatINR(row.debitPaise) : '—'}
                  </Text>
                  <Text style={[styles.cellNum, { color: theme.colors.success }]}>
                    {row.creditPaise > 0 ? formatINR(row.creditPaise) : '—'}
                  </Text>
                  <Text style={[styles.cellNum, styles.cellBal]}>
                    {formatINR(row.balanceAfterPaise, true)}
                  </Text>
                </View>
              ))
            )}

            {summary && (
              <View style={styles.closingFooterRow}>
                <View style={{ flex: 1.5, paddingRight: 6 }}>
                  <Text style={styles.closingFooterTitle}>Closing / Totals</Text>
                  <Text style={styles.dateText}>{rows.length} entries</Text>
                </View>
                <Text style={[styles.cellNum, styles.closingFooterNum, { color: theme.colors.danger }]}>
                  {formatINR(summary.totalDebitPaise)}
                </Text>
                <Text style={[styles.cellNum, styles.closingFooterNum, { color: theme.colors.success }]}>
                  {formatINR(summary.totalCreditPaise)}
                </Text>
                <Text style={[styles.cellNum, styles.closingFooterBal]}>
                  {formatINR(summary.closingBalancePaise, true)}
                </Text>
              </View>
            )}
          </View>

          <PaginatorBar page={page} totalItems={rows.length} pageSize={pageSize} onPageChange={setPage} />

          {/* Quick Actions Under Ledger List */}
          <View style={styles.ledgerActionRow}>
            <TouchableOpacity
              onPress={() => setQuickPayOpen(true)}
              activeOpacity={0.85}
              style={[styles.actionBtn, styles.quickPayBtn]}
            >
              <View style={styles.actionBtnTop}>
                <IndianRupee size={16} color="#fff" />
                <Text style={styles.actionBtnTitle}>Quick Pay</Text>
              </View>
              <Text style={styles.actionBtnSub}>
                {isSupplierOnly ? 'Payment Out' : 'Payment In'}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={handleOpenPayLater}
              activeOpacity={0.85}
              style={[styles.actionBtn, styles.payLaterBtn]}
            >
              <View style={styles.actionBtnTop}>
                <Receipt size={16} color="#fff" />
                <Text style={styles.actionBtnTitle}>PayLater</Text>
              </View>
              <Text style={styles.actionBtnSub}>
                {isSupplierOnly ? 'Credit Purchase' : 'Credit Bill'}
              </Text>
            </TouchableOpacity>
          </View>
        </>
      )}

      <PartyFormModal
        visible={editOpen}
        party={party}
        onClose={() => setEditOpen(false)}
        onSaved={(updated) => setPartyState(updated)}
      />

      <PartyQuickPayModal
        visible={quickPayOpen}
        party={{ ...party, currentBalancePaise: liveClosingBalancePaise }}
        profile={profileQuery.data}
        defaultDirection={isSupplierOnly ? 'OUT' : 'IN'}
        onClose={() => setQuickPayOpen(false)}
      />

      <PayLaterBillModal
        visible={payLaterOpen}
        party={party}
        currentBalancePaise={liveClosingBalancePaise}
        onClose={() => setPayLaterOpen(false)}
        onSaved={(created) => {
          Alert.alert(
            'Bill Saved',
            `${created.invoiceNumber} created for ${party.name} (Total: ${formatINR(created.grandTotalPaise)}, Balance: ${formatINR(created.balanceDuePaise)}).`,
            [
              { text: 'OK', style: 'cancel' },
              {
                text: 'View / Print Bill',
                onPress: () => setPreviewInvoice(created),
              },
            ]
          );
        }}
      />

      <InvoiceDetailModal
        visible={Boolean(previewInvoice)}
        invoice={previewInvoice}
        profile={profileQuery.data}
        onClose={() => setPreviewInvoice(null)}
        onInvoiceUpdated={(updated) => setPreviewInvoice(updated)}
      />

      <Modal
        visible={pdfMenuOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setPdfMenuOpen(false)}
      >
        <View
          style={[
            styles.pdfMenuOverlay,
            {
              paddingTop: Math.max(insets.top, 16),
              paddingBottom: Math.max(insets.bottom, 16),
            },
          ]}
        >
          <View style={styles.pdfMenuCard}>
            <View style={styles.pdfMenuHead}>
              <View style={{ flex: 1 }}>
                <Text style={styles.pdfMenuTitle}>Statement PDF</Text>
                <Text style={styles.pdfMenuSub} numberOfLines={1}>
                  {party.name}
                </Text>
              </View>
              <TouchableOpacity onPress={() => setPdfMenuOpen(false)} hitSlop={8}>
                <X size={20} color={theme.colors.text} />
              </TouchableOpacity>
            </View>

            <View style={styles.pdfMenuActions}>
              <TouchableOpacity
                onPress={() => void handleSaveOrPrintPdf()}
                disabled={pdfBusy}
                style={[styles.pdfMenuBtn, styles.pdfSavePrintBtn, pdfBusy && { opacity: 0.6 }]}
                activeOpacity={0.85}
              >
                <Printer size={18} color="#fff" />
                <Text style={styles.pdfMenuBtnText}>Save / Print PDF</Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => void handleShareWhatsApp()}
                disabled={pdfBusy}
                style={[styles.pdfMenuBtn, styles.pdfWaBtn, pdfBusy && { opacity: 0.6 }]}
                activeOpacity={0.85}
              >
                <MessageCircle size={18} color="#fff" />
                <Text style={styles.pdfMenuBtnText}>Share in WhatsApp</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.bg },
  content: { padding: 12, gap: 10, paddingBottom: 28 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 },
  partyCard: {
    backgroundColor: '#fff',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  partyName: { fontSize: 18, fontWeight: '900', color: theme.colors.text, flexShrink: 1 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  editBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    backgroundColor: theme.colors.primarySoft,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  editBtnText: { fontSize: 11, fontWeight: '800', color: theme.colors.primary },
  badgeRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 },
  typePill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: theme.colors.primarySoft,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  typePillText: { fontSize: 10, fontWeight: '800', color: theme.colors.primary },
  metaText: { fontSize: 12, color: theme.colors.textMuted },
  detailGrid: { marginTop: 10, paddingTop: 10, borderTopWidth: 1, borderTopColor: '#f3f4f6', gap: 3 },
  detailLine: { fontSize: 12, color: theme.colors.text, fontWeight: '600' },
  pdfBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: theme.colors.primary,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
  },
  pdfBtnText: { color: '#fff', fontSize: 12, fontWeight: '800' },
  filterBox: {
    backgroundColor: '#fff',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingBottom: 8,
    paddingTop: 2,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  kpiGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  kpiCard: {
    width: '48.7%',
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  closingCard: {
    backgroundColor: '#fef2f2',
    borderColor: theme.colors.primary,
  },
  closingCreditCard: {
    backgroundColor: '#ecfdf5',
    borderColor: theme.colors.success,
  },
  kpiLabel: { fontSize: 11, fontWeight: '700', color: theme.colors.textMuted },
  kpiVal: { fontSize: 17, fontWeight: '900', color: theme.colors.text, marginTop: 3 },
  ledgerBox: {
    backgroundColor: '#fff',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: theme.colors.border,
    overflow: 'hidden',
  },
  tableHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.primary,
    paddingHorizontal: 10,
    paddingVertical: 9,
  },
  thText: { color: '#fff', fontSize: 11, fontWeight: '800' },
  thRight: { flex: 0.9, textAlign: 'right' },
  tableRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#f3f4f6',
  },
  tableRowAlt: { backgroundColor: '#fffbfb' },
  refText: { fontSize: 12, fontWeight: '800', color: theme.colors.text },
  dateText: { fontSize: 10, color: theme.colors.textMuted, marginTop: 1 },
  noteText: { fontSize: 10, color: theme.colors.textMuted, marginTop: 2 },
  cellNum: { flex: 0.9, textAlign: 'right', fontSize: 11, fontWeight: '700' },
  cellBal: { fontWeight: '900', color: theme.colors.text },
  cellDash: { flex: 0.9, textAlign: 'right', fontSize: 11, color: theme.colors.textMuted },
  openingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 9,
    backgroundColor: '#fffbeb',
    borderBottomWidth: 1,
    borderBottomColor: '#fde68a',
  },
  openingTitle: { fontSize: 11, fontWeight: '800', color: '#92400e' },
  closingFooterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 11,
    backgroundColor: '#fef2f2',
    borderTopWidth: 2,
    borderTopColor: theme.colors.border,
  },
  closingFooterTitle: { fontSize: 11, fontWeight: '900', color: theme.colors.primaryDark },
  closingFooterNum: { fontWeight: '900' },
  closingFooterBal: { fontWeight: '900', color: theme.colors.primary },
  emptyText: { padding: 24, textAlign: 'center', fontSize: 13, color: theme.colors.textMuted },
  ledgerActionRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 4,
  },
  actionBtn: {
    flex: 1,
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 12,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 2,
  },
  quickPayBtn: {
    backgroundColor: '#047857',
  },
  payLaterBtn: {
    backgroundColor: theme.colors.primary,
  },
  actionBtnTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  actionBtnTitle: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '900',
  },
  actionBtnSub: {
    color: 'rgba(255,255,255,0.88)',
    fontSize: 11,
    fontWeight: '700',
    marginTop: 2,
  },
  pdfMenuOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.48)',
    justifyContent: 'center',
    padding: 18,
  },
  pdfMenuCard: {
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 16,
  },
  pdfMenuHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 14,
  },
  pdfMenuTitle: { fontSize: 16, fontWeight: '900', color: theme.colors.text },
  pdfMenuSub: { fontSize: 12, color: theme.colors.textMuted, marginTop: 2 },
  pdfMenuActions: { gap: 10 },
  pdfMenuBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 13,
    borderRadius: 12,
  },
  pdfSavePrintBtn: { backgroundColor: theme.colors.primary },
  pdfWaBtn: { backgroundColor: '#16a34a' },
  pdfMenuBtnText: { color: '#fff', fontSize: 14, fontWeight: '800' },
});
