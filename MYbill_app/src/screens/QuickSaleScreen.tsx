import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Check, Delete, QrCode, Trash2, UserPlus, X } from 'lucide-react-native';
import QRCode from 'react-native-qrcode-svg';
import { apiFetch, queryClient } from '../api/client';
import { InvoiceDetailModal } from '../components/InvoiceDetailModal';
import { PartyFormModal } from '../components/PartyFormModal';
import {
  ProofImagePicker,
  needsMobilePaymentProof,
  uploadMobileProofPhoto,
  type CompressedMobilePhoto,
} from '../components/ProofImagePicker';
import { buildUpiUri, formatINR, parseQuickSaleExpression, rupeesToPaise } from '../shared';
import { theme } from '../theme';
import type { BusinessProfileDto, InvoiceRecord, PartyRecord } from '../types/api';

interface QuickLine {
  id: string;
  qty: number;
  unitPricePaise: number;
  amountPaise: number;
}

const MODES = ['CASH', 'UPI', 'BANK_TRANSFER', 'CHEQUE'] as const;

export function QuickSaleScreen() {
  const insets = useSafeAreaInsets();
  const [expr, setExpr] = useState('');
  const [lines, setLines] = useState<QuickLine[]>([]);

  // Preview Bill modal state
  const [previewVisible, setPreviewVisible] = useState(false);
  const [discountInput, setDiscountInput] = useState('');
  const [receivedFull, setReceivedFull] = useState(true);
  const [paidInput, setPaidInput] = useState('');
  const [paymentMode, setPaymentMode] = useState<(typeof MODES)[number]>('CASH');
  const [upiQrVisible, setUpiQrVisible] = useState(false);
  const [proofPhoto, setProofPhoto] = useState<CompressedMobilePhoto | null>(null);
  const [selectedParty, setSelectedParty] = useState<PartyRecord | null>(null);
  const [partyModalVisible, setPartyModalVisible] = useState(false);
  const [addCustomerVisible, setAddCustomerVisible] = useState(false);
  const [partySearch, setPartySearch] = useState('');

  const [savedInvoice, setSavedInvoice] = useState<InvoiceRecord | null>(null);

  const partiesQuery = useQuery({
    queryKey: ['parties-customers'],
    queryFn: () => apiFetch<PartyRecord[]>('/api/parties'),
  });

  const profileQuery = useQuery({
    queryKey: ['business-profile'],
    queryFn: () => apiFetch<BusinessProfileDto>('/api/business-profile'),
  });

  const screenParsed = useMemo(() => parseQuickSaleExpression(expr), [expr]);
  const subTotalPaise = useMemo(
    () => lines.reduce((sum, l) => sum + l.amountPaise, 0),
    [lines]
  );
  const effectiveTotalPaise = subTotalPaise + screenParsed.totalPaise;
  const discountPaise = Math.min(subTotalPaise, Math.max(0, rupeesToPaise(discountInput || '0')));
  const grandTotalPaise = Math.max(0, subTotalPaise - discountPaise);
  const paidPaise = receivedFull
    ? grandTotalPaise
    : Math.min(grandTotalPaise, Math.max(0, rupeesToPaise(paidInput || '0')));
  const balanceDuePaise = Math.max(0, grandTotalPaise - paidPaise);

  function parseExpressionToLines(raw: string): QuickLine[] | null {
    const clean = raw.trim();
    if (!clean) return [];
    const { items } = parseQuickSaleExpression(clean);
    if (items.length === 0) return null;
    return items.map((it, idx) => ({
      id: `${Date.now()}-${idx}-${Math.random()}`,
      qty: it.qty,
      unitPricePaise: it.unitPricePaise,
      amountPaise: it.amountPaise,
    }));
  }

  function pressKey(k: string) {
    if (k === 'C') {
      setExpr('');
      return;
    }
    if (k === 'DEL') {
      setExpr((prev) => prev.slice(0, -1));
      return;
    }
    setExpr((prev) => {
      if (k === '+' || k === '*') {
        if (!prev.trim()) return prev;
        if (/[+*]\s*$/.test(prev)) {
          return prev.replace(/[+*]\s*$/, k);
        }
        return `${prev}${k}`;
      }
      if (k === '.') {
        const lastSegment = prev.split(/[+*]/).pop() ?? '';
        if (lastSegment.includes('.')) return prev;
        return lastSegment.length === 0 ? `${prev}0.` : `${prev}.`;
      }
      return `${prev}${k}`;
    });
  }

  function handleEquals() {
    if (!expr.trim()) return;
    const nextItems = parseExpressionToLines(expr);
    if (!nextItems || nextItems.length === 0) {
      Alert.alert('Invalid Amount', 'Enter e.g. 250 or 10*5 and press =');
      return;
    }
    setLines((prev) => [...prev, ...nextItems]);
    setExpr('');
  }

  function handleClearAll() {
    setLines([]);
    setExpr('');
    setDiscountInput('');
    setPaidInput('');
    setReceivedFull(true);
    setPaymentMode('CASH');
    setProofPhoto(null);
    setSelectedParty(null);
  }

  function handleSaveOpenPreview() {
    let workingLines = lines;
    if (expr.trim()) {
      const pending = parseExpressionToLines(expr);
      if (!pending || pending.length === 0) {
        Alert.alert('Invalid Amount', 'Clear or fix the calculator input before saving.');
        return;
      }
      workingLines = [...lines, ...pending];
      setLines(workingLines);
      setExpr('');
    }

    if (workingLines.length === 0) {
      Alert.alert('Empty Bill', 'Enter an amount using the calculator first.');
      return;
    }
    setPreviewVisible(true);
  }

  const saveMutation = useMutation({
    mutationFn: async (payload: { partyId?: string }) => {
      const proof = needsMobilePaymentProof(paymentMode)
        ? await uploadMobileProofPhoto(proofPhoto)
        : { url: '', publicId: '' };
      return apiFetch<InvoiceRecord>('/api/invoices/quick-sale', {
        method: 'POST',
        body: JSON.stringify({
          partyId: payload.partyId,
          lines: lines.map((l) => ({
            amountPaise: l.amountPaise,
            qty: l.qty,
            unitPricePaise: l.unitPricePaise,
          })),
          billDiscountPaise: discountPaise,
          paidPaise,
          paymentMode,
          paymentRef: '',
          billImageUrl: proof.url,
          billImagePublicId: proof.publicId,
          notes: 'Quick Sale (Mobile)',
        }),
      });
    },
    onSuccess: (created) => {
      setPreviewVisible(false);
      setUpiQrVisible(false);
      setPartyModalVisible(false);
      setSavedInvoice(created);
      setLines([]);
      setExpr('');
      setDiscountInput('');
      setPaidInput('');
      setReceivedFull(true);
      setPaymentMode('CASH');
      setProofPhoto(null);
      setSelectedParty(null);
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      void queryClient.invalidateQueries({ queryKey: ['invoices'] });
    },
    onError: (err) => {
      Alert.alert('Quick Sale Error', err instanceof Error ? err.message : 'Failed to save bill');
    },
  });

  function handleDoneSubmit() {
    if (lines.length === 0) {
      Alert.alert('Empty Bill', 'Add at least one item.');
      return;
    }
    if (
      balanceDuePaise > 0 &&
      (!selectedParty || selectedParty.isWalkIn || /walk[\s-]*in/i.test(selectedParty.name))
    ) {
      setPartyModalVisible(true);
      return;
    }
    saveMutation.mutate({ partyId: selectedParty?._id });
  }

  const customerList = (partiesQuery.data ?? []).filter(
    (p) =>
      !(p.isWalkIn || /walk[\s-]*in/i.test(p.name)) &&
      (p.type === 'CUSTOMER' || p.type === 'BOTH') &&
      (!partySearch.trim() ||
        p.name.toLowerCase().includes(partySearch.trim().toLowerCase()) ||
        (p.phone ?? '').includes(partySearch.trim()))
  );

  const keys = [
    ['7', '8', '9', 'DEL'],
    ['4', '5', '6', '*'],
    ['1', '2', '3', '+'],
    ['C', '0', '.', '='],
  ];

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      {/* Top Bar */}
      <View style={styles.header}>
        <View>
          <Text style={styles.headerTitle}>Quick Sale</Text>
          <Text style={styles.headerSub}>Walk-in POS Calculator</Text>
        </View>
        <TouchableOpacity
          onPress={handleClearAll}
          style={styles.clearBtn}
        >
          <Text style={styles.clearText}>Clear All</Text>
        </TouchableOpacity>
      </View>

      {/* Main Full-Height Calculator Body */}
      <View style={styles.calcContainer}>
        {/* Display Panel */}
        <View style={styles.displayCard}>
          <View style={styles.displayTopRow}>
            <View>
              <Text style={styles.displayLabel}>
                Calculated Total ({lines.length}
                {screenParsed.items.length > 0 ? `+${screenParsed.items.length}` : ''} items)
              </Text>
              <Text style={styles.displayTotal}>{formatINR(effectiveTotalPaise)}</Text>
            </View>
            {lines.length > 0 && (
              <TouchableOpacity
                onPress={() => setLines((prev) => prev.slice(0, -1))}
                style={styles.undoChip}
              >
                <Text style={styles.undoText}>Undo Last</Text>
              </TouchableOpacity>
            )}
          </View>

          {lines.length > 0 && (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={styles.chipsScroll}
              contentContainerStyle={{ gap: 6 }}
            >
              {lines.map((l, idx) => (
                <View key={l.id} style={styles.itemPill}>
                  <Text style={styles.itemPillText}>
                    #{idx + 1}: {l.qty !== 1 ? `${l.qty}×${formatINR(l.unitPricePaise)} = ` : ''}
                    {formatINR(l.amountPaise)}
                  </Text>
                  <TouchableOpacity
                    onPress={() => setLines((prev) => prev.filter((x) => x.id !== l.id))}
                  >
                    <X size={13} color={theme.colors.primaryDark} />
                  </TouchableOpacity>
                </View>
              ))}
            </ScrollView>
          )}

          <View style={styles.inputReadout}>
            <Text style={styles.inputHint}>
              {screenParsed.items.length === 1
                ? `${screenParsed.items[0].qty} × ${formatINR(screenParsed.items[0].unitPricePaise)} = ${formatINR(screenParsed.items[0].amountPaise)}`
                : screenParsed.items.length > 1
                ? `${screenParsed.items.length} items on screen = ${formatINR(screenParsed.totalPaise)}`
                : 'Qty × Rate (e.g. 1.235*120 or 3*4*12)'}
            </Text>
            <Text style={styles.inputExpr} numberOfLines={1} adjustsFontSizeToFit>
              {expr || '0'}
            </Text>
          </View>
        </View>

        {/* Full-Size Keypad Filling Screen */}
        <View style={styles.keypadWrap}>
          {keys.map((row, rIdx) => (
            <View key={rIdx} style={styles.keyRow}>
              {row.map((k) => {
                const isEq = k === '=';
                const isOp = k === '*' || k === '+' || k === 'C' || k === 'DEL';
                return (
                  <TouchableOpacity
                    key={k}
                    onPress={() => (isEq ? handleEquals() : pressKey(k))}
                    style={[
                      styles.keyBtn,
                      isOp && styles.keyOp,
                      isEq && styles.keyEq,
                    ]}
                    activeOpacity={0.75}
                  >
                    {k === 'DEL' ? (
                      <Delete size={24} color={theme.colors.primary} />
                    ) : (
                      <Text
                        style={[
                          styles.keyText,
                          isOp && { color: theme.colors.primary },
                          isEq && { color: '#fff', fontSize: 28 },
                        ]}
                      >
                        {k}
                      </Text>
                    )}
                  </TouchableOpacity>
                );
              })}
            </View>
          ))}

          {/* Bottom row: AC (All Clear) under C + Save & Preview Bill */}
          <View style={styles.bottomActionRow}>
            <TouchableOpacity
              onPress={handleClearAll}
              style={styles.acActionBtn}
              activeOpacity={0.8}
            >
              <Text style={styles.acActionText}>AC</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={handleSaveOpenPreview}
              style={styles.saveActionBtn}
              activeOpacity={0.85}
            >
              <Text style={styles.saveActionText} numberOfLines={1} adjustsFontSizeToFit>
                Save & Preview Bill{' '}
                {effectiveTotalPaise > 0 ? `(${formatINR(effectiveTotalPaise)})` : ''}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>

      {/* Preview Bill Modal: Total, Discount, Payment Mode, Done */}
      <Modal
        visible={previewVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setPreviewVisible(false)}
      >
        <View style={[styles.modalBg, { paddingTop: Math.max(insets.top, 16) }]}>
          <View style={[styles.previewSheet, { paddingBottom: Math.max(insets.bottom, 16) }]}>
            <View style={styles.modalHead}>
              <View>
                <Text style={styles.modalTitle}>Preview Bill</Text>
                <Text style={styles.modalSub}>{lines.length} item(s) ready to bill</Text>
              </View>
              <TouchableOpacity
                onPress={() => setPreviewVisible(false)}
                style={styles.closeCircle}
              >
                <X size={20} color={theme.colors.text} />
              </TouchableOpacity>
            </View>

            <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
              {/* Items List */}
              <View style={styles.previewCard}>
                {lines.map((l, idx) => (
                  <View key={l.id} style={styles.previewItemRow}>
                    <View>
                      <Text style={styles.previewItemName}>Item {idx + 1}</Text>
                      <Text style={styles.previewItemSub}>
                        {l.qty} × {formatINR(l.unitPricePaise)}
                      </Text>
                    </View>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                      <Text style={styles.previewItemAmt}>{formatINR(l.amountPaise)}</Text>
                      <TouchableOpacity
                        onPress={() => {
                          const next = lines.filter((x) => x.id !== l.id);
                          setLines(next);
                          if (next.length === 0) setPreviewVisible(false);
                        }}
                      >
                        <Trash2 size={16} color={theme.colors.danger} />
                      </TouchableOpacity>
                    </View>
                  </View>
                ))}
              </View>

              {/* Total & Discount */}
              <View style={styles.previewCard}>
                <View style={styles.rowBetween}>
                  <Text style={styles.sumLabel}>Total Amount</Text>
                  <Text style={styles.sumVal}>{formatINR(subTotalPaise)}</Text>
                </View>

                <View style={[styles.rowBetween, { marginTop: 10 }]}>
                  <Text style={styles.sumLabel}>Discount (₹)</Text>
                  <TextInput
                    value={discountInput}
                    onChangeText={setDiscountInput}
                    keyboardType="decimal-pad"
                    placeholder="0.00"
                    style={styles.discountInput}
                  />
                </View>

                <View style={[styles.rowBetween, styles.grandRow]}>
                  <Text style={styles.grandLabel}>Payable Total</Text>
                  <Text style={styles.grandVal}>{formatINR(grandTotalPaise)}</Text>
                </View>
              </View>

              {/* Payment Mode & Received */}
              <View style={styles.previewCard}>
                <View style={styles.rowBetween}>
                  <Text style={styles.fieldTitle}>Payment Mode</Text>
                  {paymentMode === 'UPI' && (
                    <TouchableOpacity
                      onPress={() => setUpiQrVisible(true)}
                      style={styles.showQrPill}
                    >
                      <QrCode size={13} color={theme.colors.primary} />
                      <Text style={styles.showQrText}>Show QR</Text>
                    </TouchableOpacity>
                  )}
                </View>
                <View style={styles.modeRow}>
                  {MODES.map((m) => {
                    const active = m === paymentMode;
                    return (
                      <TouchableOpacity
                        key={m}
                        onPress={() => {
                          setPaymentMode(m);
                          if (m === 'UPI') {
                            setUpiQrVisible(true);
                          }
                        }}
                        style={[styles.modeChip, active && styles.modeChipActive]}
                      >
                        <Text style={[styles.modeText, active && { color: '#fff' }]}>{m}</Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                {needsMobilePaymentProof(paymentMode) && (
                  <ProofImagePicker
                    value={proofPhoto}
                    onChange={setProofPhoto}
                    label={
                      paymentMode === 'CHEQUE'
                        ? 'Cheque Photo (Optional)'
                        : 'Bank Transfer Proof (Optional)'
                    }
                  />
                )}

                <View style={[styles.rowBetween, { marginTop: 12 }]}>
                  <Text style={styles.fieldTitle}>Received Full ({formatINR(grandTotalPaise)})</Text>
                  <Switch
                    value={receivedFull}
                    onValueChange={setReceivedFull}
                    trackColor={{ true: theme.colors.primary, false: '#d1d5db' }}
                  />
                </View>

                {!receivedFull && (
                  <View style={{ marginTop: 8 }}>
                    <Text style={styles.sumLabel}>Received Amount (₹)</Text>
                    <TextInput
                      value={paidInput}
                      onChangeText={setPaidInput}
                      keyboardType="decimal-pad"
                      placeholder="0.00"
                      style={[styles.input, { marginTop: 4 }]}
                    />
                  </View>
                )}

                {balanceDuePaise > 0 && (
                  <TouchableOpacity
                    onPress={() => setPartyModalVisible(true)}
                    style={styles.dueBox}
                  >
                    <Text style={styles.dueText}>
                      Balance Due: {formatINR(balanceDuePaise)} •{' '}
                      {selectedParty ? `Customer: ${selectedParty.name}` : 'Tap to select Customer'}
                    </Text>
                  </TouchableOpacity>
                )}
              </View>
            </ScrollView>

            <TouchableOpacity
              onPress={handleDoneSubmit}
              disabled={saveMutation.isPending}
              style={styles.doneBtn}
              activeOpacity={0.85}
            >
              {saveMutation.isPending ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <>
                  <Check size={18} color="#fff" />
                  <Text style={styles.doneBtnText}>
                    Done • Generate Bill ({formatINR(grandTotalPaise)})
                  </Text>
                </>
              )}
            </TouchableOpacity>
          </View>

          {upiQrVisible && (
            <View style={styles.qrOverlay}>
              <View style={styles.qrPopupCard}>
                <View style={styles.modalHead}>
                  <View>
                    <Text style={styles.modalTitle}>Scan & Pay via UPI</Text>
                    <Text style={styles.modalSub}>
                      {profileQuery.data?.tradeName ?? 'MyBill'}
                    </Text>
                  </View>
                  <TouchableOpacity
                    onPress={() => setUpiQrVisible(false)}
                    style={styles.closeCircle}
                  >
                    <X size={20} color={theme.colors.text} />
                  </TouchableOpacity>
                </View>

                <Text style={styles.qrPopupAmount}>
                  {formatINR(paidPaise > 0 ? paidPaise : grandTotalPaise)}
                </Text>

                {profileQuery.data?.upiId ? (
                  <View style={styles.qrBoxWrap}>
                    <QRCode
                      value={buildUpiUri({
                        upiId: profileQuery.data.upiId,
                        payeeName:
                          profileQuery.data.upiPayeeName ||
                          profileQuery.data.tradeName ||
                          'MyBill',
                        amountPaise: paidPaise > 0 ? paidPaise : grandTotalPaise,
                        invoiceNumber: 'QUICK-SALE',
                        note: 'Quick Sale Payment',
                      })}
                      size={200}
                    />
                    <Text style={styles.qrUpiId}>{profileQuery.data.upiId}</Text>
                  </View>
                ) : (
                  <View style={styles.qrMissingBox}>
                    <Text style={styles.qrMissingText}>
                      UPI ID is not configured in Business Settings.
                    </Text>
                  </View>
                )}

                <View style={styles.qrActionsRow}>
                  <TouchableOpacity
                    onPress={() => setUpiQrVisible(false)}
                    style={styles.qrBackBtn}
                  >
                    <Text style={styles.qrBackText}>Back</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => {
                      setUpiQrVisible(false);
                      handleDoneSubmit();
                    }}
                    disabled={saveMutation.isPending}
                    style={styles.qrDoneBtn}
                  >
                    <Check size={16} color="#fff" />
                    <Text style={styles.qrDoneText}>Done • Save Bill</Text>
                  </TouchableOpacity>
                </View>
              </View>
            </View>
          )}
        </View>
      </Modal>

      {/* Customer Picker for Balance Due */}
      <Modal visible={partyModalVisible} transparent animationType="fade">
        <View style={[styles.modalBgCenter, { paddingTop: Math.max(insets.top, 16), paddingBottom: Math.max(insets.bottom, 16) }]}>
          <View style={styles.partyModalCard}>
            <View style={styles.modalHead}>
              <Text style={styles.modalTitle}>Select Customer for Balance Due</Text>
              <TouchableOpacity onPress={() => setPartyModalVisible(false)}>
                <X size={20} color={theme.colors.text} />
              </TouchableOpacity>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <TextInput
                value={partySearch}
                onChangeText={setPartySearch}
                placeholder="Search customer name or phone..."
                style={[styles.input, { flex: 1 }]}
              />
              <TouchableOpacity
                onPress={() => {
                  setPartyModalVisible(false);
                  setAddCustomerVisible(true);
                }}
                style={styles.newCustBtn}
              >
                <UserPlus size={14} color="#fff" />
                <Text style={styles.newCustText}>New</Text>
              </TouchableOpacity>
            </View>
            <ScrollView style={{ maxHeight: 280, marginTop: 10 }}>
              {customerList.length === 0 ? (
                <TouchableOpacity
                  onPress={() => {
                    setPartyModalVisible(false);
                    setAddCustomerVisible(true);
                  }}
                  style={styles.emptyAddCustBtn}
                >
                  <UserPlus size={15} color={theme.colors.primary} />
                  <Text style={styles.emptyAddCustText}>
                    {partySearch.trim()
                      ? `Add "${partySearch.trim()}" as New Customer`
                      : 'Add New Customer'}
                  </Text>
                </TouchableOpacity>
              ) : (
                customerList.map((p) => (
                  <TouchableOpacity
                    key={p._id}
                    style={styles.partyOption}
                    onPress={() => {
                      setSelectedParty(p);
                      setPartyModalVisible(false);
                      saveMutation.mutate({ partyId: p._id });
                    }}
                  >
                    <Text style={styles.partyName}>{p.name}</Text>
                    <Text style={styles.partyPhone}>{p.phone || 'No phone'}</Text>
                  </TouchableOpacity>
                ))
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>

      <PartyFormModal
        visible={addCustomerVisible}
        party={null}
        initialName={partySearch.trim()}
        onClose={() => {
          setAddCustomerVisible(false);
          setPartyModalVisible(true);
        }}
        onSaved={(created) => {
          setSelectedParty(created);
          setPartySearch('');
          setAddCustomerVisible(false);
          setPartyModalVisible(false);
          saveMutation.mutate({ partyId: created._id });
        }}
      />

      {/* Final Generated Bill Receipt */}
      <InvoiceDetailModal
        visible={Boolean(savedInvoice)}
        invoice={savedInvoice}
        profile={profileQuery.data}
        onClose={() => setSavedInvoice(null)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: theme.colors.bg },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: theme.colors.primary,
  },
  headerTitle: { color: '#fff', fontSize: 18, fontWeight: '900' },
  headerSub: { color: '#fee2e2', fontSize: 11 },
  clearBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.18)',
  },
  clearText: { color: '#fff', fontSize: 11, fontWeight: '700' },
  calcContainer: {
    flex: 1,
    padding: 10,
    gap: 10,
  },
  displayCard: {
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 12,
    borderWidth: 1,
    borderColor: theme.colors.border,
    gap: 8,
  },
  displayTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  displayLabel: { fontSize: 12, color: theme.colors.textMuted, fontWeight: '700' },
  displayTotal: { fontSize: 28, fontWeight: '900', color: theme.colors.primary },
  undoChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: theme.colors.primarySoft,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  undoText: { fontSize: 11, fontWeight: '700', color: theme.colors.primaryDark },
  chipsScroll: { maxHeight: 34 },
  itemPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: theme.colors.primarySoft,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  itemPillText: { fontSize: 11, fontWeight: '700', color: theme.colors.primaryDark },
  inputReadout: {
    minHeight: 68,
    backgroundColor: '#fef2f2',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: theme.colors.border,
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
  inputHint: { fontSize: 11, color: theme.colors.textMuted, fontWeight: '600' },
  inputExpr: { fontSize: 38, fontWeight: '900', color: theme.colors.text, marginTop: 2 },
  keypadWrap: {
    flex: 1,
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 8,
    borderWidth: 1,
    borderColor: theme.colors.border,
    gap: 6,
  },
  keyRow: {
    flex: 1,
    flexDirection: 'row',
    gap: 6,
  },
  keyBtn: {
    flex: 1,
    borderRadius: 12,
    backgroundColor: '#f9fafb',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#e5e7eb',
  },
  keyOp: {
    backgroundColor: theme.colors.primarySoft,
    borderColor: theme.colors.border,
  },
  keyEq: {
    backgroundColor: theme.colors.primary,
    borderColor: theme.colors.primary,
  },
  keyText: { fontSize: 24, fontWeight: '800', color: theme.colors.text },
  bottomActionRow: {
    flexDirection: 'row',
    gap: 6,
  },
  acActionBtn: {
    flex: 1,
    height: 48,
    borderRadius: 12,
    backgroundColor: theme.colors.primarySoft,
    borderWidth: 1.5,
    borderColor: theme.colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  acActionText: {
    color: theme.colors.primary,
    fontSize: 18,
    fontWeight: '900',
  },
  saveActionBtn: {
    flex: 3,
    height: 48,
    paddingHorizontal: 10,
    borderRadius: 12,
    backgroundColor: '#059669',
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveActionText: { color: '#fff', fontSize: 15, fontWeight: '900' },

  // Preview modal styles
  modalBg: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end' },
  modalBgCenter: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', padding: 16 },
  previewSheet: {
    backgroundColor: theme.colors.bg,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    padding: 16,
    maxHeight: '88%',
  },
  modalHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  modalTitle: { fontSize: 18, fontWeight: '900', color: theme.colors.text },
  modalSub: { fontSize: 12, color: theme.colors.textMuted },
  closeCircle: { padding: 6, borderRadius: 999, backgroundColor: '#fff' },
  previewCard: {
    backgroundColor: '#fff',
    borderRadius: 14,
    padding: 12,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  previewItemRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 7,
    borderBottomWidth: 1,
    borderBottomColor: '#f3f4f6',
  },
  previewItemName: { fontSize: 14, fontWeight: '700', color: theme.colors.text },
  previewItemSub: { fontSize: 11, color: theme.colors.textMuted },
  previewItemAmt: { fontSize: 14, fontWeight: '800', color: theme.colors.text },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  sumLabel: { fontSize: 13, fontWeight: '600', color: theme.colors.textMuted },
  sumVal: { fontSize: 15, fontWeight: '800', color: theme.colors.text },
  discountInput: {
    minWidth: 110,
    textAlign: 'right',
    borderWidth: 1,
    borderColor: theme.colors.borderMuted,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
    fontSize: 14,
    fontWeight: '700',
    color: theme.colors.text,
  },
  grandRow: {
    borderTopWidth: 1,
    borderTopColor: '#e5e7eb',
    marginTop: 10,
    paddingTop: 10,
  },
  grandLabel: { fontSize: 16, fontWeight: '900', color: theme.colors.primary },
  grandVal: { fontSize: 20, fontWeight: '900', color: theme.colors.primary },
  fieldTitle: { fontSize: 13, fontWeight: '800', color: theme.colors.text },
  modeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 },
  modeChip: {
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: '#fff',
  },
  modeChipActive: { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary },
  modeText: { fontSize: 11, fontWeight: '800', color: theme.colors.text },
  input: {
    borderWidth: 1,
    borderColor: theme.colors.borderMuted,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 14,
    color: theme.colors.text,
  },
  dueBox: {
    marginTop: 10,
    backgroundColor: theme.colors.warningSoft,
    padding: 10,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#fde68a',
  },
  dueText: { fontSize: 12, fontWeight: '700', color: theme.colors.warning },
  doneBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: theme.colors.primary,
    paddingVertical: 15,
    borderRadius: 14,
    marginTop: 4,
  },
  doneBtnText: { color: '#fff', fontSize: 16, fontWeight: '900' },
  partyModalCard: { backgroundColor: '#fff', borderRadius: 16, padding: 16 },
  partyOption: { paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '#f3f4f6' },
  partyName: { fontSize: 14, fontWeight: '700', color: theme.colors.text },
  partyPhone: { fontSize: 12, color: theme.colors.textMuted },
  showQrPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: theme.colors.primarySoft,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  showQrText: { fontSize: 11, fontWeight: '800', color: theme.colors.primary },
  qrOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0,0,0,0.55)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 18,
  },
  qrPopupCard: {
    width: '100%',
    backgroundColor: '#fff',
    borderRadius: 20,
    padding: 18,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  qrPopupAmount: {
    fontSize: 28,
    fontWeight: '900',
    color: theme.colors.primary,
    textAlign: 'center',
    marginBottom: 12,
  },
  qrBoxWrap: {
    alignItems: 'center',
    padding: 16,
    borderRadius: 16,
    backgroundColor: '#fef2f2',
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  qrUpiId: {
    marginTop: 10,
    fontSize: 13,
    fontWeight: '700',
    color: theme.colors.text,
  },
  qrMissingBox: {
    padding: 16,
    borderRadius: 12,
    backgroundColor: theme.colors.warningSoft,
    alignItems: 'center',
  },
  qrMissingText: {
    fontSize: 13,
    fontWeight: '700',
    color: theme.colors.warning,
    textAlign: 'center',
  },
  qrActionsRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 16,
  },
  qrBackBtn: {
    flex: 1,
    paddingVertical: 13,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: theme.colors.border,
    alignItems: 'center',
    backgroundColor: '#fff',
  },
  qrBackText: { fontSize: 14, fontWeight: '800', color: theme.colors.text },
  qrDoneBtn: {
    flex: 1.6,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 13,
    borderRadius: 12,
    backgroundColor: '#059669',
  },
  qrDoneText: { fontSize: 14, fontWeight: '900', color: '#fff' },
  newCustBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: theme.colors.primary,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 10,
  },
  newCustText: { color: '#fff', fontSize: 12, fontWeight: '800' },
  emptyAddCustBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 12,
    borderRadius: 10,
    backgroundColor: theme.colors.primarySoft,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  emptyAddCustText: { fontSize: 13, fontWeight: '800', color: theme.colors.primary },
});
