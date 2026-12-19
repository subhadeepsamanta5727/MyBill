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
import { useNavigation } from '@react-navigation/native';
import { useMutation, useQuery } from '@tanstack/react-query';
import { ArrowLeft, ChevronDown, Plus, QrCode, Trash2, UserPlus, X } from 'lucide-react-native';
import { apiFetch, queryClient } from '../api/client';
import { InvoiceDetailModal } from '../components/InvoiceDetailModal';
import {
  ProofImagePicker,
  needsMobilePaymentProof,
  uploadMobileProofPhoto,
  type CompressedMobilePhoto,
} from '../components/ProofImagePicker';
import { UpiQrPopup } from '../components/UpiQrPopup';
import {
  INDIAN_STATES,
  calculateGstLine,
  calculateInvoiceTaxSummary,
  formatINR,
  getStateName,
  paiseToRupeesInput,
  rupeesToPaise,
  type DiscountMode,
  type UnitUsed,
} from '../shared';
import { theme } from '../theme';
import type {
  BusinessProfileDto,
  CategoryRecord,
  InvoiceRecord,
  ItemRecord,
  PartyRecord,
} from '../types/api';

interface DraftLine {
  key: string;
  item: ItemRecord;
  unitUsed: UnitUsed;
  qtyText: string;
  rateText: string;
  discountMode: DiscountMode;
  discountText: string;
  showSerial?: boolean;
  serialNumber?: string;
}

interface ExtraChargeDraft {
  key: string;
  label: string;
  amountText: string;
}

const BILL_TYPES = ['SALE', 'PURCHASE', 'ESTIMATE', 'CREDIT_NOTE'] as const;
const PAY_MODES = ['CASH', 'UPI', 'BANK_TRANSFER', 'CHEQUE', 'CREDIT'] as const;

export function NewBillScreen() {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<any>();
  const [invoiceType, setInvoiceType] = useState<(typeof BILL_TYPES)[number]>('SALE');
  const [party, setParty] = useState<PartyRecord | null>(null);
  const [challanNumber, setChallanNumber] = useState('');
  const [lines, setLines] = useState<DraftLine[]>([]);
  const [paymentMode, setPaymentMode] = useState<(typeof PAY_MODES)[number]>('CASH');
  const [billDiscountMode, setBillDiscountMode] = useState<DiscountMode>('FLAT');
  const [billDiscountText, setBillDiscountText] = useState('');
  const [extraCharges, setExtraCharges] = useState<ExtraChargeDraft[]>([]);
  const [enableRoundOff, setEnableRoundOff] = useState(true);
  const [paidText, setPaidText] = useState('');
  const [notes, setNotes] = useState('');
  const [partyModal, setPartyModal] = useState(false);
  const [partySearch, setPartySearch] = useState('');
  const [addingParty, setAddingParty] = useState(false);
  const [newPartyName, setNewPartyName] = useState('');
  const [newPartyPhone, setNewPartyPhone] = useState('');
  const [newPartyGstin, setNewPartyGstin] = useState('');
  const [newPartyAddress, setNewPartyAddress] = useState('');
  const [newPartyStateCode, setNewPartyStateCode] = useState('27');
  const [itemModal, setItemModal] = useState(false);
  const [itemSearch, setItemSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('');
  const [categoryDropdownOpen, setCategoryDropdownOpen] = useState(false);
  const [upiQrOpen, setUpiQrOpen] = useState(false);
  const [proofPhoto, setProofPhoto] = useState<CompressedMobilePhoto | null>(null);
  const [savedInvoice, setSavedInvoice] = useState<InvoiceRecord | null>(null);

  const profileQuery = useQuery({
    queryKey: ['business-profile'],
    queryFn: () => apiFetch<BusinessProfileDto>('/api/business-profile'),
  });
  const partiesQuery = useQuery({
    queryKey: ['parties-all'],
    queryFn: () => apiFetch<PartyRecord[]>('/api/parties'),
  });
  const itemsQuery = useQuery({
    queryKey: ['items-all'],
    queryFn: () => apiFetch<ItemRecord[]>('/api/items'),
  });
  const categoriesQuery = useQuery({
    queryKey: ['categories-all'],
    queryFn: () => apiFetch<CategoryRecord[]>('/api/categories'),
  });

  const isWalkInParty = (p?: PartyRecord | null) =>
    Boolean(p && (p.isWalkIn || /walk[\s-]*in/i.test(p.name)));

  const scopedParties = useMemo(() => {
    const all = partiesQuery.data ?? [];
    if (invoiceType === 'PURCHASE') {
      return all.filter((p) => p.type === 'SUPPLIER' || p.type === 'BOTH');
    }
    return all.filter((p) => p.type === 'CUSTOMER' || p.type === 'BOTH');
  }, [partiesQuery.data, invoiceType]);

  const activeParty =
    party ??
    scopedParties.find((p) => (invoiceType === 'PURCHASE' ? true : isWalkInParty(p))) ??
    scopedParties[0] ??
    null;

  const businessStateCode = profileQuery.data?.stateCode ?? '27';
  const posStateCode = activeParty?.stateCode ?? businessStateCode;
  const isIntraState = businessStateCode === posStateCode;
  const saleGstEnabled =
    invoiceType === 'PURCHASE' ? true : (profileQuery.data?.enableGstOnSale ?? true);

  const computedLines = useMemo(
    () =>
      lines.map((l) => {
        const enteredQty = Math.max(0.001, Number(l.qtyText) || 0);
        const unitPricePaise = Math.max(0, rupeesToPaise(l.rateText || '0'));
        const discNum = Math.max(0, Number.parseFloat(l.discountText) || 0);
        return calculateGstLine(
          {
            itemId: l.item._id,
            itemName: l.item.name,
            sku: l.item.sku,
            hsnCode: l.item.hsnCode,
            unitUsed: l.unitUsed,
            baseUnit: l.item.baseUnit,
            secondaryUnit: l.item.secondaryUnit,
            conversionFactor: l.item.conversionFactor,
            enteredQty,
            unitPricePaise,
            discountMode: l.discountMode,
            discountPaise:
              l.discountMode === 'FLAT' ? Math.max(0, rupeesToPaise(l.discountText || '0')) : 0,
            discountPercent: l.discountMode === 'PERCENT' ? Math.min(100, discNum) : 0,
            gstRate: saleGstEnabled ? l.item.gstRate : 0,
            taxInclusive: saleGstEnabled ? l.item.taxInclusive : false,
          },
          businessStateCode,
          posStateCode
        );
      }),
    [lines, saleGstEnabled, businessStateCode, posStateCode]
  );

  const rawDiscountNum = Math.max(0, Number.parseFloat(billDiscountText) || 0);
  const billDiscountPaise =
    billDiscountMode === 'FLAT' ? Math.max(0, rupeesToPaise(billDiscountText || '0')) : 0;
  const billDiscountPercent =
    billDiscountMode === 'PERCENT' ? Math.min(100, rawDiscountNum) : 0;
  const parsedExtraCharges = useMemo(
    () =>
      extraCharges
        .map((c) => ({
          label: c.label.trim() || 'Additional Charge',
          amountPaise: Math.max(0, rupeesToPaise(c.amountText || '0')),
        }))
        .filter((c) => c.amountPaise > 0),
    [extraCharges]
  );
  const extraChargesTotalPaise = useMemo(
    () => parsedExtraCharges.reduce((s, c) => s + c.amountPaise, 0),
    [parsedExtraCharges]
  );

  const summary = useMemo(
    () =>
      calculateInvoiceTaxSummary(computedLines, businessStateCode, posStateCode, enableRoundOff, {
        billDiscountMode,
        billDiscountPaise,
        billDiscountPercent,
        shippingPaise: 0,
        otherChargesPaise: extraChargesTotalPaise,
      }),
    [
      computedLines,
      businessStateCode,
      posStateCode,
      enableRoundOff,
      billDiscountMode,
      billDiscountPaise,
      billDiscountPercent,
      extraChargesTotalPaise,
    ]
  );

  const rawPaidEnteredPaise =
    invoiceType === 'ESTIMATE' || paymentMode === 'CREDIT'
      ? 0
      : paidText.trim()
      ? Math.max(0, rupeesToPaise(paidText))
      : summary.grandTotalPaise;
  const effectivePaidPaise = Math.min(summary.grandTotalPaise, rawPaidEnteredPaise);
  const balanceDuePaise = Math.max(0, summary.grandTotalPaise - effectivePaidPaise);
  const changeReturnPaise = Math.max(0, rawPaidEnteredPaise - summary.grandTotalPaise);

  function addItem(item: ItemRecord) {
    const unitPrice = invoiceType === 'PURCHASE' ? item.purchasePricePaise : item.salePricePaise;
    setLines((prev) => [
      ...prev,
      {
        key: `${item._id}-${Date.now()}-${Math.random()}`,
        item,
        unitUsed: 'BASE',
        qtyText: '1',
        rateText: paiseToRupeesInput(unitPrice),
        discountMode: 'FLAT',
        discountText: '',
      },
    ]);
    setItemModal(false);
    setItemSearch('');
  }

  function toggleLineUnit(lineKey: string) {
    setLines((prev) =>
      prev.map((l) => {
        if (l.key !== lineKey || !l.item.secondaryUnit || l.item.conversionFactor <= 1) return l;
        const nextUnit: UnitUsed = l.unitUsed === 'BASE' ? 'SECONDARY' : 'BASE';
        const baseRate =
          invoiceType === 'PURCHASE' ? l.item.purchasePricePaise : l.item.salePricePaise;
        const nextRate =
          nextUnit === 'SECONDARY' ? baseRate * l.item.conversionFactor : baseRate;
        return { ...l, unitUsed: nextUnit, rateText: paiseToRupeesInput(nextRate) };
      })
    );
  }

  const createMutation = useMutation({
    mutationFn: async () => {
      const proof = needsMobilePaymentProof(paymentMode)
        ? await uploadMobileProofPhoto(proofPhoto)
        : { url: '', publicId: '' };
      return apiFetch<InvoiceRecord>('/api/invoices', {
        method: 'POST',
        body: JSON.stringify({
          invoiceType,
          partyId: activeParty!._id,
          placeOfSupplyStateCode: posStateCode,
          lines: lines.map((l) => {
            const discNum = Math.max(0, Number.parseFloat(l.discountText) || 0);
            return {
              itemId: l.item._id,
              unitUsed: l.unitUsed,
              enteredQty: Math.max(0.001, Number(l.qtyText) || 1),
              unitPricePaise: Math.max(0, rupeesToPaise(l.rateText || '0')),
              discountMode: l.discountMode,
              discountPaise:
                l.discountMode === 'FLAT'
                  ? Math.max(0, rupeesToPaise(l.discountText || '0'))
                  : 0,
              discountPercent: l.discountMode === 'PERCENT' ? Math.min(100, discNum) : 0,
              serialNumber: l.showSerial ? (l.serialNumber ?? '').trim() : '',
            };
          }),
          billDiscountMode,
          billDiscountPaise,
          billDiscountPercent,
          shippingPaise: 0,
          otherChargesPaise: extraChargesTotalPaise,
          extraCharges: parsedExtraCharges,
          paidPaise: effectivePaidPaise,
          paymentMode: invoiceType === 'ESTIMATE' ? 'CREDIT' : paymentMode,
          paymentRef: '',
          enableRoundOff,
          gstEnabled: saleGstEnabled,
          challanNumber:
            invoiceType === 'SALE' && (profileQuery.data?.showChallanNumber ?? true)
              ? challanNumber.trim()
              : '',
          billImageUrl: proof.url,
          billImagePublicId: proof.publicId,
          notes: notes.trim(),
        }),
      });
    },
    onSuccess: (created) => {
      setSavedInvoice(created);
      setLines([]);
      setChallanNumber('');
      setBillDiscountText('');
      setExtraCharges([]);
      setPaidText('');
      setProofPhoto(null);
      setNotes('');
      setParty(null);
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      void queryClient.invalidateQueries({ queryKey: ['invoices'] });
      void queryClient.invalidateQueries({ queryKey: ['items-all'] });
      void queryClient.invalidateQueries({ queryKey: ['parties-all'] });
    },
    onError: (err) => {
      Alert.alert('Save Bill Failed', err instanceof Error ? err.message : 'Unable to save bill');
    },
  });

  function handleSave() {
    if (!activeParty) {
      Alert.alert('Select Party', 'Please select a party first.');
      return;
    }
    if (lines.length === 0) {
      Alert.alert('No Items', 'Add at least one item to the bill.');
      return;
    }
    if (invoiceType === 'SALE' && balanceDuePaise > 0 && isWalkInParty(activeParty)) {
      Alert.alert(
        'Customer Required',
        `Balance due ${formatINR(balanceDuePaise)} cannot be submitted with Walk-in Customer. Please select a customer.`,
        [{ text: 'Select Customer', onPress: () => setPartyModal(true) }, { text: 'Cancel' }]
      );
      return;
    }
    createMutation.mutate();
  }

  const createPartyMutation = useMutation({
    mutationFn: () =>
      apiFetch<PartyRecord>('/api/parties', {
        method: 'POST',
        body: JSON.stringify({
          name: newPartyName.trim(),
          type: invoiceType === 'PURCHASE' ? 'SUPPLIER' : 'CUSTOMER',
          phone: newPartyPhone.trim(),
          gstin: newPartyGstin.trim().toUpperCase(),
          address: newPartyAddress.trim(),
          stateCode: newPartyStateCode || businessStateCode,
        }),
      }),
    onSuccess: (created) => {
      setParty(created);
      setAddingParty(false);
      setPartyModal(false);
      setNewPartyName('');
      setNewPartyPhone('');
      setNewPartyGstin('');
      setNewPartyAddress('');
      void queryClient.invalidateQueries({ queryKey: ['parties-all'] });
      void queryClient.invalidateQueries({ queryKey: ['parties-customers'] });
    },
    onError: (err) => {
      Alert.alert('Create Party Error', err instanceof Error ? err.message : 'Unable to save party');
    },
  });

  const availableCategories = useMemo(() => {
    const map = new Map<string, string>();
    (categoriesQuery.data ?? []).forEach((c) => {
      const t = c.name.trim();
      if (t) map.set(t.toLowerCase(), t);
    });
    (itemsQuery.data ?? []).forEach((it) => {
      const c = (it.category ?? '').trim();
      if (c && !map.has(c.toLowerCase())) map.set(c.toLowerCase(), c);
    });
    return Array.from(map.values()).sort((a, b) => a.localeCompare(b));
  }, [categoriesQuery.data, itemsQuery.data]);

  const filteredParties = scopedParties.filter(
    (p) =>
      !partySearch.trim() ||
      p.name.toLowerCase().includes(partySearch.trim().toLowerCase()) ||
      (p.phone ?? '').includes(partySearch.trim())
  );

  const filteredItems = (itemsQuery.data ?? []).filter((it) => {
    if (selectedCategory && (it.category ?? '') !== selectedCategory) return false;
    if (!itemSearch.trim()) return true;
    const q = itemSearch.trim().toLowerCase();
    return (
      it.name.toLowerCase().includes(q) ||
      it.sku.toLowerCase().includes(q) ||
      (it.barcode ?? '').toLowerCase().includes(q) ||
      (it.hsnCode ?? '').toLowerCase().includes(q)
    );
  });

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.header}>
        <View style={styles.rowBetween}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            {navigation.canGoBack() && (
              <TouchableOpacity
                onPress={() => navigation.goBack()}
                style={{ padding: 4, borderRadius: 8, backgroundColor: 'rgba(255,255,255,0.16)' }}
              >
                <ArrowLeft size={18} color="#fff" />
              </TouchableOpacity>
            )}
            <Text style={styles.headerTitle}>New Bill</Text>
          </View>
          <View style={styles.taxBadge}>
            <Text style={styles.taxBadgeText}>
              {!saleGstEnabled
                ? 'Non-GST Bill'
                : `${isIntraState ? 'Intra-State GST' : 'Inter-State IGST'} (${getStateName(posStateCode)})`}
            </Text>
          </View>
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.typeRow}>
          {BILL_TYPES.map((t) => {
            const active = t === invoiceType;
            return (
              <TouchableOpacity
                key={t}
                onPress={() => {
                  setInvoiceType(t);
                  setParty(null);
                }}
                style={[styles.typeChip, active && styles.typeChipActive]}
              >
                <Text style={[styles.typeText, active && { color: theme.colors.primary }]}>
                  {t === 'CREDIT_NOTE' ? 'CREDIT NOTE' : t}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <View style={styles.card}>
          <View style={styles.rowBetween}>
            <View style={{ flex: 1 }}>
              <Text style={styles.label}>
                {invoiceType === 'PURCHASE' ? 'Vendor / Supplier' : 'Customer'}
              </Text>
              <Text style={styles.partyVal}>{activeParty?.name ?? 'Tap to select party'}</Text>
              {activeParty?.phone ? (
                <Text style={styles.subText}>
                  {activeParty.phone}
                  {activeParty.gstin ? ` • GSTIN: ${activeParty.gstin}` : ''}
                </Text>
              ) : null}
            </View>
            <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
              <TouchableOpacity
                onPress={() => {
                  setAddingParty(true);
                  setNewPartyName('');
                  setNewPartyStateCode(businessStateCode);
                  setPartyModal(true);
                }}
                style={styles.newPartyQuickBtn}
              >
                <UserPlus size={13} color={theme.colors.primary} />
                <Text style={styles.newPartyQuickText}>+ New</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => {
                  setAddingParty(false);
                  setPartyModal(true);
                }}
                style={styles.changePill}
              >
                <Text style={styles.changeLink}>Change</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>

        {invoiceType === 'SALE' && (profileQuery.data?.showChallanNumber ?? true) && (
          <View style={styles.card}>
            <Text style={styles.label}>Challan Number (Optional)</Text>
            <TextInput
              value={challanNumber}
              onChangeText={setChallanNumber}
              placeholder="e.g. CHN-102"
              style={styles.input}
            />
          </View>
        )}

        <View style={styles.card}>
          <View style={styles.rowBetween}>
            <Text style={styles.sectionTitle}>Bill Items ({lines.length})</Text>
            <TouchableOpacity onPress={() => setItemModal(true)} style={styles.addBtn}>
              <Plus size={14} color="#fff" />
              <Text style={styles.addBtnText}>Add Item</Text>
            </TouchableOpacity>
          </View>

          <View style={{ marginTop: 8 }}>
            <Text style={styles.smallLabel}>Category Filter</Text>
            <TouchableOpacity
              onPress={() => setCategoryDropdownOpen((v) => !v)}
              style={styles.dropdownTrigger}
              activeOpacity={0.8}
            >
              <Text style={styles.dropdownText}>
                {selectedCategory || 'All Categories'}
              </Text>
              <ChevronDown size={16} color={theme.colors.textMuted} />
            </TouchableOpacity>
            {categoryDropdownOpen && (
              <View style={styles.dropdownMenu}>
                <ScrollView style={{ maxHeight: 160 }} nestedScrollEnabled>
                  <TouchableOpacity
                    onPress={() => {
                      setSelectedCategory('');
                      setCategoryDropdownOpen(false);
                    }}
                    style={[
                      styles.dropdownOption,
                      selectedCategory === '' && styles.dropdownOptionActive,
                    ]}
                  >
                    <Text
                      style={[
                        styles.dropdownOptText,
                        selectedCategory === '' && { color: theme.colors.primary, fontWeight: '800' },
                      ]}
                    >
                      All Categories
                    </Text>
                  </TouchableOpacity>
                  {availableCategories.map((cat) => (
                    <TouchableOpacity
                      key={cat}
                      onPress={() => {
                        setSelectedCategory(cat);
                        setCategoryDropdownOpen(false);
                      }}
                      style={[
                        styles.dropdownOption,
                        selectedCategory === cat && styles.dropdownOptionActive,
                      ]}
                    >
                      <Text
                        style={[
                          styles.dropdownOptText,
                          selectedCategory === cat && { color: theme.colors.primary, fontWeight: '800' },
                        ]}
                      >
                        {cat}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
              </View>
            )}
          </View>

          {lines.length === 0 ? (
            <Text style={styles.emptyText}>Tap "Add Item" to search catalog & add items.</Text>
          ) : (
            lines.map((l, idx) => {
              const calc = computedLines[idx];
              const hasSec = Boolean(l.item.secondaryUnit && l.item.conversionFactor > 1);
              return (
                <View key={l.key} style={styles.lineBox}>
                  <View style={styles.rowBetween}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.lineName}>{l.item.name}</Text>
                      {l.showSerial && (
                        <TextInput
                          value={l.serialNumber ?? ''}
                          onChangeText={(val) =>
                            setLines((prev) =>
                              prev.map((x) => (x.key === l.key ? { ...x, serialNumber: val } : x))
                            )
                          }
                          placeholder="Enter Serial No. (S/N)"
                          style={styles.serialInput}
                        />
                      )}
                      {saleGstEnabled && (
                        <Text style={styles.smallMeta}>
                          GST {l.item.gstRate}% ({l.item.taxInclusive ? 'Incl.' : 'Excl.'})
                          {calc ? ` • Tax ${formatINR(calc.totalTaxPaise)}` : ''}
                        </Text>
                      )}
                    </View>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                      <TouchableOpacity
                        onPress={() =>
                          setLines((prev) =>
                            prev.map((x) =>
                              x.key === l.key
                                ? {
                                    ...x,
                                    showSerial: !x.showSerial,
                                    serialNumber: !x.showSerial ? x.serialNumber : '',
                                  }
                                : x
                            )
                          )
                        }
                        style={[styles.srCheckPill, l.showSerial && styles.srCheckPillActive]}
                      >
                        <View style={[styles.srBox, l.showSerial && styles.srBoxChecked]}>
                          {l.showSerial && <Text style={styles.srCheckMark}>✓</Text>}
                        </View>
                        <Text style={[styles.srText, l.showSerial && { color: theme.colors.primaryDark }]}>
                          Sr
                        </Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        onPress={() => setLines((prev) => prev.filter((x) => x.key !== l.key))}
                      >
                        <Trash2 size={16} color={theme.colors.danger} />
                      </TouchableOpacity>
                    </View>
                  </View>

                  <View style={styles.lineInputs}>
                    <View style={{ flex: 0.9 }}>
                      <Text style={styles.smallLabel}>Qty</Text>
                      <TextInput
                        value={l.qtyText}
                        onChangeText={(val) =>
                          setLines((prev) =>
                            prev.map((x) => (x.key === l.key ? { ...x, qtyText: val } : x))
                          )
                        }
                        keyboardType="decimal-pad"
                        style={styles.smallInput}
                      />
                    </View>
                    <TouchableOpacity
                      disabled={!hasSec}
                      onPress={() => toggleLineUnit(l.key)}
                      style={[styles.unitBtn, !hasSec && { opacity: 0.65 }]}
                    >
                      <Text style={styles.unitBtnText}>
                        {l.unitUsed === 'SECONDARY' && l.item.secondaryUnit
                          ? l.item.secondaryUnit
                          : l.item.baseUnit}
                      </Text>
                    </TouchableOpacity>
                    <View style={{ flex: 1.2 }}>
                      <Text style={styles.smallLabel}>Rate (₹)</Text>
                      <TextInput
                        value={l.rateText}
                        onChangeText={(val) =>
                          setLines((prev) =>
                            prev.map((x) => (x.key === l.key ? { ...x, rateText: val } : x))
                          )
                        }
                        keyboardType="decimal-pad"
                        style={styles.smallInput}
                      />
                    </View>
                    <View style={{ flex: 1.1 }}>
                      <Text style={styles.smallLabel}>Disc</Text>
                      <View style={styles.lineDiscRow}>
                        <TouchableOpacity
                          onPress={() =>
                            setLines((prev) =>
                              prev.map((x) =>
                                x.key === l.key
                                  ? {
                                      ...x,
                                      discountMode: x.discountMode === 'FLAT' ? 'PERCENT' : 'FLAT',
                                    }
                                  : x
                              )
                            )
                          }
                          style={styles.lineDiscBtn}
                        >
                          <Text style={styles.lineDiscMode}>
                            {l.discountMode === 'FLAT' ? '₹' : '%'}
                          </Text>
                        </TouchableOpacity>
                        <TextInput
                          value={l.discountText}
                          onChangeText={(val) =>
                            setLines((prev) =>
                              prev.map((x) => (x.key === l.key ? { ...x, discountText: val } : x))
                            )
                          }
                          keyboardType="decimal-pad"
                          placeholder="0"
                          style={[styles.smallInput, { flex: 1 }]}
                        />
                      </View>
                    </View>
                    <View style={{ alignItems: 'flex-end', minWidth: 68 }}>
                      <Text style={styles.smallLabel}>Total</Text>
                      <Text style={styles.lineTotal}>
                        {formatINR(calc?.lineTotalPaise ?? 0)}
                      </Text>
                    </View>
                  </View>
                </View>
              );
            })
          )}
        </View>

        <View style={styles.card}>
          {saleGstEnabled && (
            <>
              <View style={styles.rowBetween}>
                <Text style={styles.subText}>Taxable Value</Text>
                <Text style={styles.valText}>{formatINR(summary.subTotalTaxablePaise)}</Text>
              </View>
              {isIntraState ? (
                <>
                  <View style={[styles.rowBetween, { marginTop: 4 }]}>
                    <Text style={styles.subText}>CGST</Text>
                    <Text style={styles.valText}>{formatINR(summary.totalCgstPaise)}</Text>
                  </View>
                  <View style={[styles.rowBetween, { marginTop: 4 }]}>
                    <Text style={styles.subText}>SGST</Text>
                    <Text style={styles.valText}>{formatINR(summary.totalSgstPaise)}</Text>
                  </View>
                </>
              ) : (
                <View style={[styles.rowBetween, { marginTop: 4 }]}>
                  <Text style={styles.subText}>IGST</Text>
                  <Text style={styles.valText}>{formatINR(summary.totalIgstPaise)}</Text>
                </View>
              )}
            </>
          )}

          <View style={[styles.rowBetween, { marginTop: 10 }]}>
            <Text style={styles.adjLabel}>Bill Discount</Text>
            <View style={styles.adjInputGroup}>
              <TouchableOpacity
                onPress={() =>
                  setBillDiscountMode((m) => (m === 'FLAT' ? 'PERCENT' : 'FLAT'))
                }
                style={styles.adjModeBtn}
              >
                <Text style={styles.adjModeText}>
                  {billDiscountMode === 'FLAT' ? '₹' : '%'}
                </Text>
              </TouchableOpacity>
              <TextInput
                value={billDiscountText}
                onChangeText={setBillDiscountText}
                keyboardType="decimal-pad"
                placeholder="0"
                style={styles.adjInput}
              />
            </View>
          </View>

          {extraCharges.map((row) => (
            <View key={row.key} style={[styles.rowBetween, { marginTop: 8, gap: 6 }]}>
              <TextInput
                value={row.label}
                onChangeText={(val) =>
                  setExtraCharges((prev) =>
                    prev.map((c) => (c.key === row.key ? { ...c, label: val } : c))
                  )
                }
                placeholder="Field name (e.g. Packing)"
                style={styles.adjNameInput}
              />
              <TextInput
                value={row.amountText}
                onChangeText={(val) =>
                  setExtraCharges((prev) =>
                    prev.map((c) => (c.key === row.key ? { ...c, amountText: val } : c))
                  )
                }
                keyboardType="decimal-pad"
                placeholder="+₹ 0"
                style={styles.adjAmountSmall}
              />
              <TouchableOpacity
                onPress={() =>
                  setExtraCharges((prev) => prev.filter((c) => c.key !== row.key))
                }
                style={styles.removeChargeBtn}
              >
                <X size={14} color={theme.colors.danger} />
              </TouchableOpacity>
            </View>
          ))}

          <TouchableOpacity
            onPress={() =>
              setExtraCharges((prev) => [
                ...prev,
                {
                  key: `${Date.now()}-${prev.length}-${Math.random()}`,
                  label: '',
                  amountText: '',
                },
              ])
            }
            style={styles.addChargeRowBtn}
          >
            <Plus size={13} color={theme.colors.primary} />
            <Text style={styles.addChargeRowText}>Add Charge Field</Text>
          </TouchableOpacity>

          <View style={[styles.rowBetween, { marginTop: 8 }]}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Switch
                value={enableRoundOff}
                onValueChange={setEnableRoundOff}
                trackColor={{ true: theme.colors.primary, false: '#d1d5db' }}
              />
              <Text style={styles.subText}>Rupee Round-Off</Text>
            </View>
            <Text style={styles.valText}>{formatINR(summary.roundOffPaise, true)}</Text>
          </View>

          <View style={[styles.rowBetween, styles.grandRow]}>
            <Text style={styles.grandLabel}>Grand Total</Text>
            <Text style={styles.grandVal}>{formatINR(summary.grandTotalPaise)}</Text>
          </View>

          {invoiceType !== 'ESTIMATE' && (
            <>
              <View style={[styles.rowBetween, { marginTop: 12, marginBottom: 4 }]}>
                <Text style={[styles.label, { marginBottom: 0 }]}>Payment Mode</Text>
                {paymentMode === 'UPI' && invoiceType !== 'PURCHASE' && (
                  <TouchableOpacity
                    onPress={() => setUpiQrOpen(true)}
                    style={styles.showQrPill}
                  >
                    <QrCode size={13} color={theme.colors.primary} />
                    <Text style={styles.showQrText}>Show QR</Text>
                  </TouchableOpacity>
                )}
              </View>
              <View style={styles.modeRow}>
                {PAY_MODES.map((m) => {
                  const active = m === paymentMode;
                  return (
                    <TouchableOpacity
                      key={m}
                      onPress={() => {
                        setPaymentMode(m);
                        if (m === 'UPI' && invoiceType !== 'PURCHASE') {
                          setUpiQrOpen(true);
                        }
                      }}
                      style={[styles.modeChip, active && styles.modeChipActive]}
                    >
                      <Text style={[styles.modeText, active && { color: '#fff' }]}>{m}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              {paymentMode !== 'CREDIT' && (
                <View style={{ marginTop: 10 }}>
                  <Text style={styles.label}>
                    Paid Amount (₹) — blank means full {formatINR(summary.grandTotalPaise)}
                  </Text>
                  <TextInput
                    value={paidText}
                    onChangeText={setPaidText}
                    keyboardType="decimal-pad"
                    placeholder={paiseToRupeesInput(summary.grandTotalPaise)}
                    style={styles.input}
                  />
                  {balanceDuePaise > 0 && (
                    <Text style={styles.dueNote}>
                      Balance Due: {formatINR(balanceDuePaise)}
                    </Text>
                  )}
                  {changeReturnPaise > 0 && (
                    <Text style={styles.changeNote}>
                      Change to Return: {formatINR(changeReturnPaise)}
                    </Text>
                  )}
                </View>
              )}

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
            </>
          )}

          <Text style={[styles.label, { marginTop: 10 }]}>Notes</Text>
          <TextInput
            value={notes}
            onChangeText={setNotes}
            placeholder="Optional remarks"
            style={styles.input}
          />

          <TouchableOpacity
            onPress={handleSave}
            disabled={createMutation.isPending}
            style={styles.saveBtn}
            activeOpacity={0.85}
          >
            {createMutation.isPending ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text style={styles.saveBtnText}>
                Save {invoiceType === 'CREDIT_NOTE' ? 'Credit Note' : invoiceType} (
                {formatINR(summary.grandTotalPaise)})
              </Text>
            )}
          </TouchableOpacity>
        </View>
      </ScrollView>

      <Modal visible={partyModal} transparent animationType="slide">
        <View style={[styles.modalBg, { paddingTop: Math.max(insets.top, 14), paddingBottom: Math.max(insets.bottom, 14) }]}>
          <View style={[styles.modalCard, { maxHeight: '88%' }]}>
            <View style={styles.rowBetween}>
              <Text style={styles.modalTitle}>
                {addingParty
                  ? `Add New ${invoiceType === 'PURCHASE' ? 'Supplier' : 'Customer'}`
                  : `Select ${invoiceType === 'PURCHASE' ? 'Supplier' : 'Customer'}`}
              </Text>
              <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
                {!addingParty ? (
                  <TouchableOpacity
                    onPress={() => {
                      setNewPartyName(partySearch.trim());
                      setNewPartyStateCode(businessStateCode);
                      setAddingParty(true);
                    }}
                    style={styles.addBtn}
                  >
                    <UserPlus size={13} color="#fff" />
                    <Text style={styles.addBtnText}>New Party</Text>
                  </TouchableOpacity>
                ) : (
                  <TouchableOpacity
                    onPress={() => setAddingParty(false)}
                    style={styles.changePill}
                  >
                    <Text style={styles.changeLink}>Back to List</Text>
                  </TouchableOpacity>
                )}
                <TouchableOpacity onPress={() => setPartyModal(false)}>
                  <X size={20} color={theme.colors.text} />
                </TouchableOpacity>
              </View>
            </View>

            {addingParty ? (
              <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
                <Text style={styles.label}>Party Name *</Text>
                <TextInput
                  value={newPartyName}
                  onChangeText={setNewPartyName}
                  placeholder="Customer or business name"
                  style={styles.input}
                />
                <Text style={styles.label}>Phone</Text>
                <TextInput
                  value={newPartyPhone}
                  onChangeText={setNewPartyPhone}
                  keyboardType="phone-pad"
                  placeholder="98XXXXXXXX"
                  style={styles.input}
                />
                <Text style={styles.label}>GSTIN (Optional)</Text>
                <TextInput
                  value={newPartyGstin}
                  onChangeText={setNewPartyGstin}
                  autoCapitalize="characters"
                  placeholder="27..."
                  style={styles.input}
                />
                <Text style={styles.label}>State</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                  {INDIAN_STATES.map((s) => (
                    <TouchableOpacity
                      key={s.code}
                      onPress={() => setNewPartyStateCode(s.code)}
                      style={[styles.catChip, newPartyStateCode === s.code && styles.catChipActive]}
                    >
                      <Text
                        style={[
                          styles.catText,
                          newPartyStateCode === s.code && { color: '#fff' },
                        ]}
                      >
                        {s.code} - {s.name}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
                <Text style={styles.label}>Address (Optional)</Text>
                <TextInput
                  value={newPartyAddress}
                  onChangeText={setNewPartyAddress}
                  placeholder="City, Street"
                  style={styles.input}
                />
                <TouchableOpacity
                  onPress={() => {
                    if (!newPartyName.trim()) {
                      Alert.alert('Missing Name', 'Please enter a party name.');
                      return;
                    }
                    createPartyMutation.mutate();
                  }}
                  disabled={createPartyMutation.isPending}
                  style={styles.saveBtn}
                >
                  <Text style={styles.saveBtnText}>
                    {createPartyMutation.isPending ? 'Saving...' : 'Save & Select Party'}
                  </Text>
                </TouchableOpacity>
              </ScrollView>
            ) : (
              <>
                <TextInput
                  value={partySearch}
                  onChangeText={setPartySearch}
                  placeholder="Search party name or phone..."
                  style={[styles.input, { marginTop: 10 }]}
                />
                <ScrollView style={{ maxHeight: 320, marginTop: 8 }}>
                  {filteredParties.map((p) => (
                    <TouchableOpacity
                      key={p._id}
                      style={styles.modalOption}
                      onPress={() => {
                        setParty(p);
                        setPartyModal(false);
                      }}
                    >
                      <Text style={styles.lineName}>{p.name}</Text>
                      <Text style={styles.subText}>
                        {p.type} • {p.phone || 'No phone'} • {getStateName(p.stateCode)}
                      </Text>
                    </TouchableOpacity>
                  ))}
                  {filteredParties.length === 0 && partySearch.trim().length > 0 && (
                    <TouchableOpacity
                      onPress={() => {
                        setNewPartyName(partySearch.trim());
                        setNewPartyStateCode(businessStateCode);
                        setAddingParty(true);
                      }}
                      style={styles.emptyAddParty}
                    >
                      <UserPlus size={15} color={theme.colors.primary} />
                      <Text style={styles.emptyAddPartyText}>
                        Add "{partySearch.trim()}" as New Party
                      </Text>
                    </TouchableOpacity>
                  )}
                </ScrollView>
              </>
            )}
          </View>
        </View>
      </Modal>

      <Modal visible={itemModal} transparent animationType="slide">
        <View style={[styles.modalBg, { paddingTop: Math.max(insets.top, 14), paddingBottom: Math.max(insets.bottom, 14) }]}>
          <View style={styles.modalCard}>
            <View style={styles.rowBetween}>
              <Text style={styles.modalTitle}>Add Item</Text>
              <TouchableOpacity onPress={() => setItemModal(false)}>
                <X size={20} color={theme.colors.text} />
              </TouchableOpacity>
            </View>
            <TextInput
              value={itemSearch}
              onChangeText={setItemSearch}
              placeholder="Search item name, SKU, barcode, HSN..."
              style={[styles.input, { marginTop: 10 }]}
            />
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={{ marginTop: 8 }}
              contentContainerStyle={{ gap: 6 }}
            >
              <TouchableOpacity
                onPress={() => setSelectedCategory('')}
                style={[styles.catChip, selectedCategory === '' && styles.catChipActive]}
              >
                <Text
                  style={[styles.catText, selectedCategory === '' && { color: '#fff' }]}
                >
                  All
                </Text>
              </TouchableOpacity>
              {(categoriesQuery.data ?? []).map((c) => {
                const active = selectedCategory === c.name;
                return (
                  <TouchableOpacity
                    key={c._id}
                    onPress={() => setSelectedCategory(c.name)}
                    style={[styles.catChip, active && styles.catChipActive]}
                  >
                    <Text style={[styles.catText, active && { color: '#fff' }]}>{c.name}</Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
            <ScrollView style={{ maxHeight: 320, marginTop: 8 }}>
              {filteredItems.map((it) => (
                <TouchableOpacity
                  key={it._id}
                  style={styles.modalOption}
                  onPress={() => addItem(it)}
                >
                  <View style={styles.rowBetween}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.lineName}>{it.name}</Text>
                      <Text style={styles.subText}>
                        SKU: {it.sku}
                        {(profileQuery.data?.enableStockHandling ?? true)
                          ? ` • Stock: ${it.currentStockBase} ${it.baseUnit}`
                          : ''}{' '}
                        • GST {it.gstRate}%
                      </Text>
                    </View>
                    <Text style={[styles.lineTotal, { color: theme.colors.primary }]}>
                      {formatINR(
                        invoiceType === 'PURCHASE' ? it.purchasePricePaise : it.salePricePaise
                      )}
                    </Text>
                  </View>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>
        </View>
      </Modal>

      <UpiQrPopup
        visible={upiQrOpen && invoiceType !== 'PURCHASE' && invoiceType !== 'ESTIMATE'}
        onClose={() => setUpiQrOpen(false)}
        upiId={profileQuery.data?.upiId}
        payeeName={profileQuery.data?.upiPayeeName}
        tradeName={profileQuery.data?.tradeName}
        amountPaise={
          effectivePaidPaise > 0 ? effectivePaidPaise : summary.grandTotalPaise
        }
        referenceLabel={invoiceType === 'CREDIT_NOTE' ? 'CREDIT-NOTE' : 'SALE-BILL'}
        note={notes || 'Sale Bill Payment'}
        onConfirm={
          lines.length > 0
            ? () => {
                setUpiQrOpen(false);
                handleSave();
              }
            : undefined
        }
        confirmLabel={lines.length > 0 ? 'Done • Save Bill' : undefined}
        confirmBusy={createMutation.isPending}
      />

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
    backgroundColor: theme.colors.primary,
    paddingHorizontal: 14,
    paddingVertical: 10,
    gap: 8,
  },
  headerTitle: { color: '#fff', fontSize: 18, fontWeight: '900' },
  taxBadge: {
    backgroundColor: 'rgba(255,255,255,0.18)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
  },
  taxBadgeText: { color: '#fff', fontSize: 10, fontWeight: '700' },
  typeRow: { gap: 8 },
  typeChip: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.2)',
  },
  typeChipActive: { backgroundColor: '#fff' },
  typeText: { color: '#fff', fontSize: 11, fontWeight: '800' },
  scroll: { padding: 12, gap: 10, paddingBottom: 28 },
  card: {
    backgroundColor: '#fff',
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  label: { fontSize: 11, fontWeight: '700', color: theme.colors.textMuted, marginBottom: 4 },
  partyVal: { fontSize: 15, fontWeight: '800', color: theme.colors.text },
  changeLink: { fontSize: 12, fontWeight: '800', color: theme.colors.primary },
  subText: { fontSize: 12, color: theme.colors.textMuted },
  sectionTitle: { fontSize: 14, fontWeight: '800', color: theme.colors.text },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: theme.colors.primary,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
  },
  addBtnText: { color: '#fff', fontSize: 12, fontWeight: '800' },
  emptyText: { fontSize: 12, color: theme.colors.textMuted, paddingVertical: 10 },
  lineBox: {
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#f3f4f6',
  },
  lineName: { fontSize: 14, fontWeight: '700', color: theme.colors.text },
  serialInput: {
    marginTop: 5,
    marginBottom: 4,
    marginRight: 8,
    borderWidth: 1,
    borderColor: theme.colors.primary,
    borderRadius: 8,
    paddingHorizontal: 9,
    paddingVertical: 6,
    fontSize: 13,
    fontWeight: '800',
    color: theme.colors.text,
    backgroundColor: theme.colors.primarySoft,
  },
  srCheckPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 7,
    paddingVertical: 4,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: theme.colors.borderMuted,
    backgroundColor: '#fff',
  },
  srCheckPillActive: {
    borderColor: theme.colors.primary,
    backgroundColor: theme.colors.primarySoft,
  },
  srBox: {
    width: 13,
    height: 13,
    borderRadius: 3,
    borderWidth: 1.5,
    borderColor: theme.colors.textMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  srBoxChecked: {
    borderColor: theme.colors.primary,
    backgroundColor: theme.colors.primary,
  },
  srCheckMark: { color: '#fff', fontSize: 9, fontWeight: '900', lineHeight: 11 },
  srText: { fontSize: 11, fontWeight: '700', color: theme.colors.textMuted },
  smallMeta: { fontSize: 10, color: theme.colors.textMuted, marginTop: 1 },
  lineInputs: { flexDirection: 'row', alignItems: 'flex-end', gap: 6, marginTop: 8 },
  smallLabel: { fontSize: 10, color: theme.colors.textMuted, marginBottom: 2 },
  smallInput: {
    borderWidth: 1,
    borderColor: theme.colors.borderMuted,
    borderRadius: 8,
    paddingHorizontal: 6,
    paddingVertical: 6,
    fontSize: 12,
    color: theme.colors.text,
  },
  lineDiscRow: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  lineDiscBtn: {
    paddingHorizontal: 6,
    paddingVertical: 6,
    borderRadius: 6,
    backgroundColor: theme.colors.primarySoft,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  lineDiscMode: { fontSize: 10, fontWeight: '800', color: theme.colors.primary },
  unitBtn: {
    paddingHorizontal: 8,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: theme.colors.primarySoft,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  unitBtnText: { fontSize: 10, fontWeight: '800', color: theme.colors.primary },
  lineTotal: { fontSize: 13, fontWeight: '800', color: theme.colors.text },
  valText: { fontSize: 13, fontWeight: '700', color: theme.colors.text },
  adjLabel: { fontSize: 13, fontWeight: '700', color: theme.colors.text },
  adjInputGroup: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  adjModeBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: theme.colors.primarySoft,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  adjModeText: { fontSize: 12, fontWeight: '800', color: theme.colors.primary },
  adjInput: {
    width: 90,
    borderWidth: 1,
    borderColor: theme.colors.borderMuted,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
    fontSize: 13,
    textAlign: 'right',
    color: theme.colors.text,
  },
  adjStandaloneInput: {
    width: 110,
    borderWidth: 1,
    borderColor: theme.colors.borderMuted,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
    fontSize: 13,
    textAlign: 'right',
    color: theme.colors.text,
  },
  adjNameInput: {
    flex: 1,
    borderWidth: 1,
    borderColor: theme.colors.borderMuted,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
    fontSize: 13,
    fontWeight: '600',
    color: theme.colors.text,
  },
  adjAmountSmall: {
    width: 82,
    borderWidth: 1,
    borderColor: theme.colors.borderMuted,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 6,
    fontSize: 13,
    textAlign: 'right',
    color: theme.colors.text,
  },
  removeChargeBtn: {
    padding: 6,
    borderRadius: 8,
    backgroundColor: theme.colors.dangerSoft,
  },
  addChargeRowBtn: {
    marginTop: 8,
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: theme.colors.primarySoft,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  addChargeRowText: { fontSize: 11, fontWeight: '800', color: theme.colors.primary },
  grandRow: { borderTopWidth: 1, borderTopColor: '#e5e7eb', marginTop: 8, paddingTop: 8 },
  grandLabel: { fontSize: 15, fontWeight: '800', color: theme.colors.primary },
  grandVal: { fontSize: 18, fontWeight: '900', color: theme.colors.primary },
  modeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  modeChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  modeChipActive: { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary },
  modeText: { fontSize: 11, fontWeight: '700', color: theme.colors.text },
  dueNote: { fontSize: 11, fontWeight: '700', color: theme.colors.danger, marginTop: 4 },
  changeNote: { fontSize: 11, fontWeight: '700', color: theme.colors.success, marginTop: 4 },
  input: {
    borderWidth: 1,
    borderColor: theme.colors.borderMuted,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 13,
    color: theme.colors.text,
  },
  saveBtn: {
    marginTop: 14,
    backgroundColor: theme.colors.primary,
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: 'center',
  },
  saveBtnText: { color: '#fff', fontSize: 15, fontWeight: '800' },
  modalBg: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', padding: 14 },
  modalCard: { backgroundColor: '#fff', borderRadius: 16, padding: 16 },
  modalTitle: { fontSize: 16, fontWeight: '800', color: theme.colors.text },
  modalOption: { paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '#f3f4f6' },
  catChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  catChipActive: { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary },
  catText: { fontSize: 11, fontWeight: '700', color: theme.colors.text },
  newPartyQuickBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: theme.colors.primarySoft,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  newPartyQuickText: { fontSize: 11, fontWeight: '800', color: theme.colors.primary },
  changePill: {
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: theme.colors.borderMuted,
    backgroundColor: '#fff',
  },
  dropdownTrigger: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    backgroundColor: theme.colors.primarySoft,
  },
  dropdownText: { fontSize: 13, fontWeight: '700', color: theme.colors.text },
  dropdownMenu: {
    marginTop: 4,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: 8,
    backgroundColor: '#fff',
    overflow: 'hidden',
  },
  dropdownOption: {
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderBottomWidth: 1,
    borderBottomColor: '#f3f4f6',
  },
  dropdownOptionActive: { backgroundColor: theme.colors.primarySoft },
  dropdownOptText: { fontSize: 13, color: theme.colors.text },
  emptyAddParty: {
    marginTop: 10,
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
  emptyAddPartyText: { fontSize: 13, fontWeight: '800', color: theme.colors.primary },
  showQrPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: theme.colors.primary,
    backgroundColor: theme.colors.primarySoft,
  },
  showQrText: { fontSize: 11, fontWeight: '800', color: theme.colors.primary },
});
