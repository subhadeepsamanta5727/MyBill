import { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  CheckCircle2,
  Plus,
  QrCode,
  RotateCcw,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import {
  amountInWordsINR,
  calculateInvoiceTaxSummary,
  formatINR,
  INDIAN_STATES,
  paiseToRupeesInput,
  PARTY_TYPES,
  rupeesToPaise,
  type BusinessProfileDto,
  type GstLineInput,
  type InvoiceType,
  type PartyType,
  type PaymentMode,
} from '@mybill/shared';
import { apiFetch } from '../../api/client';
import { Modal } from '../common/Modal';
import {
  ProofImageField,
  needsPaymentProof,
  uploadProofImageIfPresent,
} from '../common/ProofImageField';
import { SignaturePad } from '../common/SignaturePad';
import type { CompressedBillImage } from '../../utils/imageCompress';
import { useGlobalShortcuts } from '../../hooks/useGlobalShortcuts';
import {
  getCurrentLocalTime,
  getTodayLocalDate,
  usePosStore,
  type CategoryRecord,
  type ItemRecord,
  type PartyRecord,
} from '../../store/posStore';
import { CategoryAutocomplete } from './CategoryAutocomplete';
import { PartyAutocomplete } from './PartyAutocomplete';
import { PrintInvoiceModal } from './PrintInvoiceModal';
import { QuickUpiQrModal } from './QuickUpiQrModal';
import { RowItemAutocomplete } from './RowItemAutocomplete';
import type { InvoiceRecord } from './UpiQrModal';

const SALE_TABS: { type: InvoiceType; label: string }[] = [
  { type: 'SALE', label: 'Sales Invoice' },
  { type: 'ESTIMATE', label: 'Estimate / Quote' },
  { type: 'CREDIT_NOTE', label: 'Credit Note (Return)' },
];

const PAY_MODES: PaymentMode[] = ['CASH', 'UPI', 'BANK_TRANSFER', 'CHEQUE', 'CREDIT'];

interface BillingTerminalProps {
  section: 'SALE' | 'PURCHASE';
}

export function BillingTerminal({ section }: BillingTerminalProps) {
  const qc = useQueryClient();
  const searchInputRef = useRef<HTMLInputElement>(null);

  const [lastSavedInvoice, setLastSavedInvoice] = useState<InvoiceRecord | null>(null);
  const [printState, setPrintState] = useState<{
    invoice: InvoiceRecord;
    format: 'A4' | 'THERMAL';
  } | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [newRowCategory, setNewRowCategory] = useState('');
  const [showUpiQrModal, setShowUpiQrModal] = useState(false);
  const [proofPhoto, setProofPhoto] = useState<CompressedBillImage | null>(null);
  const [showNewPartyModal, setShowNewPartyModal] = useState(false);
  const [newPartyNotice, setNewPartyNotice] = useState('');
  const [newPartyError, setNewPartyError] = useState('');
  const [newPartyForm, setNewPartyForm] = useState({
    name: '',
    type: (section === 'PURCHASE' ? 'SUPPLIER' : 'CUSTOMER') as PartyType,
    phone: '',
    email: '',
    address: '',
    gstin: '',
    stateCode: '27',
  });

  const {
    invoiceType,
    invoiceDate,
    invoiceTime,
    partyId,
    placeOfSupplyStateCode,
    lines,
    billDiscountMode,
    billDiscountPaise,
    billDiscountPercent,
    shippingPaise,
    otherChargesPaise,
    enableRoundOff,
    paymentMode,
    fullReceivedChecked,
    paidPaiseOverride,
    challanNumber,
    notes,
    customerSignatureDataUrl,
    setInvoiceType,
    setInvoiceDate,
    setInvoiceTime,
    resetDateTimeToNow,
    setParty,
    setPlaceOfSupply,
    setBillDiscountPaise,
    setBillDiscountPercent,
    setShippingPaise,
    setOtherChargesPaise,
    setEnableRoundOff,
    setPaymentMode,
    setFullReceivedChecked,
    setPaidPaiseOverride,
    setChallanNumber,
    setNotes,
    setCustomerSignatureDataUrl,
    appendNewLine,
    replaceLineItem,
    updateLine,
    removeLine,
    resetCart,
  } = usePosStore();

  const { data: profile } = useQuery({
    queryKey: ['business-profile'],
    queryFn: () => apiFetch<BusinessProfileDto>('/api/business-profile'),
  });

  const { data: items = [] } = useQuery({
    queryKey: ['items'],
    queryFn: () => apiFetch<ItemRecord[]>('/api/items'),
  });

  const { data: allParties = [] } = useQuery({
    queryKey: ['parties'],
    queryFn: () => apiFetch<PartyRecord[]>('/api/parties'),
  });

  const { data: categoryDocs = [] } = useQuery({
    queryKey: ['categories'],
    queryFn: () => apiFetch<CategoryRecord[]>('/api/categories'),
  });

  const { availableCategories, categoryCounts } = useMemo(() => {
    const counts = new Map<string, number>();
    const byLower = new Map<string, string>();
    categoryDocs.forEach((c) => {
      const trimmed = c.name.trim();
      if (trimmed) byLower.set(trimmed.toLowerCase(), trimmed);
    });
    items.forEach((it) => {
      const cat = (it.category ?? '').trim();
      if (!cat) return;
      const canonical = byLower.get(cat.toLowerCase()) ?? cat;
      if (!byLower.has(cat.toLowerCase())) {
        byLower.set(cat.toLowerCase(), canonical);
      }
      counts.set(canonical, (counts.get(canonical) ?? 0) + 1);
    });
    const list = Array.from(byLower.values()).sort((a, b) => a.localeCompare(b));
    return { availableCategories: list, categoryCounts: counts };
  }, [categoryDocs, items]);

  const scopedParties = useMemo(() => {
    const preferred =
      section === 'PURCHASE'
        ? allParties.filter((p) => p.type === 'SUPPLIER' || p.type === 'BOTH')
        : allParties.filter((p) => p.type === 'CUSTOMER' || p.type === 'BOTH');
    return preferred.length > 0 ? preferred : allParties;
  }, [allParties, section]);

  // Synchronize invoiceType & default party when switching between Sales and Purchases sections
  useEffect(() => {
    if (section === 'PURCHASE' && invoiceType !== 'PURCHASE') {
      setInvoiceType('PURCHASE');
    } else if (section === 'SALE' && invoiceType === 'PURCHASE') {
      setInvoiceType('SALE');
    }
  }, [section, invoiceType, setInvoiceType]);

  const sellerStateCode = profile?.stateCode ?? '27';
  const saleGstEnabled = section === 'PURCHASE' ? true : (profile?.enableGstOnSale ?? true);
  const showLineGst = saleGstEnabled && (profile?.showLineGst ?? true);
  const showChallanNumberField =
    section === 'SALE' && invoiceType === 'SALE' && (profile?.showChallanNumber ?? true);
  const activePosStateCode = placeOfSupplyStateCode || sellerStateCode;

  const isWalkInParty = (p?: PartyRecord | null) =>
    Boolean(p && /walk[\s-]*in/i.test(p.name));

  const selectedParty = useMemo(
    () => scopedParties.find((p) => p._id === partyId) ?? null,
    [scopedParties, partyId]
  );

  const openNewPartyModal = (prefillName = '', notice = '') => {
    setNewPartyError('');
    setNewPartyNotice(notice);
    setNewPartyForm({
      name: prefillName,
      type: (section === 'PURCHASE' ? 'SUPPLIER' : 'CUSTOMER') as PartyType,
      phone: '',
      email: '',
      address: '',
      gstin: '',
      stateCode: sellerStateCode,
    });
    setShowNewPartyModal(true);
  };

  useEffect(() => {
    if (scopedParties.length === 0 || !profile?.stateCode) return;
    const isPartyInScope = scopedParties.some((p) => p._id === partyId);
    if (!partyId || !isPartyInScope) {
      const preferredDefault =
        section === 'SALE'
          ? scopedParties.find((p) => isWalkInParty(p)) ?? scopedParties[0]
          : scopedParties[0];
      const defaultState = isWalkInParty(preferredDefault)
        ? profile.stateCode
        : preferredDefault.stateCode || profile.stateCode;
      setParty(preferredDefault._id, defaultState);
      return;
    }

    const currentParty = scopedParties.find((p) => p._id === partyId);
    if (
      !placeOfSupplyStateCode ||
      (isWalkInParty(currentParty) &&
        placeOfSupplyStateCode !== profile.stateCode)
    ) {
      setPlaceOfSupply(profile.stateCode);
    }
  }, [
    partyId,
    scopedParties,
    section,
    profile?.stateCode,
    placeOfSupplyStateCode,
    setParty,
    setPlaceOfSupply,
  ]);

  const taxSummary = useMemo(() => {
    const inputs: GstLineInput[] = lines.map((l) => ({
      itemId: l.item._id,
      itemName: l.item.name,
      sku: l.item.sku,
      hsnCode: l.item.hsnCode,
      unitUsed: l.unitUsed,
      baseUnit: l.item.baseUnit,
      secondaryUnit: l.item.secondaryUnit || undefined,
      conversionFactor: l.item.conversionFactor || 1,
      enteredQty: l.enteredQty,
      unitPricePaise: l.unitPricePaise,
      discountMode: l.discountMode,
      discountPaise: l.discountPaise,
      discountPercent: l.discountPercent,
      gstRate: saleGstEnabled ? l.item.gstRate : 0,
      taxInclusive: saleGstEnabled ? l.item.taxInclusive : false,
    }));
    return calculateInvoiceTaxSummary(
      inputs,
      sellerStateCode,
      activePosStateCode,
      enableRoundOff,
      {
        billDiscountMode,
        billDiscountPaise,
        billDiscountPercent,
        shippingPaise,
        otherChargesPaise,
      }
    );
  }, [
    lines,
    saleGstEnabled,
    sellerStateCode,
    activePosStateCode,
    enableRoundOff,
    billDiscountMode,
    billDiscountPaise,
    billDiscountPercent,
    shippingPaise,
    otherChargesPaise,
  ]);

  const effectivePaidPaise = useMemo(() => {
    if (invoiceType === 'ESTIMATE') return 0;
    if (fullReceivedChecked) return taxSummary.grandTotalPaise;
    return Math.min(taxSummary.grandTotalPaise, Math.max(0, paidPaiseOverride ?? 0));
  }, [invoiceType, fullReceivedChecked, paidPaiseOverride, taxSummary.grandTotalPaise]);

  const balancePaise = Math.max(0, taxSummary.grandTotalPaise - effectivePaidPaise);

  const billProfitSummary = useMemo(() => {
    if (section !== 'SALE') return null;
    let rawCostPaise = 0;
    let exclGstCostPaise = 0;
    let hasTaxableExclLine = false;
    let hasInclLine = false;

    lines.forEach((line, idx) => {
      const calc = taxSummary.lines[idx];
      const baseQty =
        calc?.baseQty ??
        (line.unitUsed === 'SECONDARY' && line.item.secondaryUnit
          ? line.enteredQty * (line.item.conversionFactor || 1)
          : line.enteredQty);
      const lineCost = Math.round(baseQty * (line.item.purchasePricePaise ?? 0));
      rawCostPaise += lineCost;

      if (saleGstEnabled && line.item.gstRate > 0) {
        exclGstCostPaise += Math.round((lineCost * 100) / (100 + line.item.gstRate));
        if (line.item.taxInclusive) {
          hasInclLine = true;
        } else {
          hasTaxableExclLine = true;
        }
      } else {
        exclGstCostPaise += lineCost;
      }
    });

    const sign = invoiceType === 'CREDIT_NOTE' ? -1 : 1;
    const grossTaxablePaise = taxSummary.subTotalTaxablePaise;
    const billDiscPaise = taxSummary.billDiscountAppliedPaise;

    // 1. GST OFF or all products GST-inclusive (or 0%): Grand Total - Cost
    // 2. All products GST-exclusive: Taxable Subtotal - Cost (product cost - GST)
    // 3. Mixed inclusive + exclusive with GST ON: Taxable Net - Cost (excl. GST)
    const useGrandTotalMode = !saleGstEnabled || !hasTaxableExclLine;
    const revenueLabel = useGrandTotalMode
      ? 'Grand Total'
      : hasInclLine
        ? 'Taxable Net'
        : 'Taxable Subtotal';
    const costLabel = useGrandTotalMode ? 'Cost (COGS)' : 'Cost (Excl. GST)';
    const revenueBasePaise = useGrandTotalMode
      ? taxSummary.grandTotalPaise
      : Math.max(0, grossTaxablePaise - billDiscPaise);
    const totalCostPaise = useGrandTotalMode ? rawCostPaise : exclGstCostPaise;

    const profitPaise = (revenueBasePaise - totalCostPaise) * sign;
    const marginPercent =
      revenueBasePaise > 0 ? Math.round((profitPaise / revenueBasePaise) * 10000) / 100 : 0;

    return {
      revenueLabel,
      costLabel,
      revenueBasePaise,
      totalCostPaise,
      billDiscPaise,
      profitPaise,
      marginPercent,
    };
  }, [section, invoiceType, lines, taxSummary, saleGstEnabled]);

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!partyId) throw new Error(`Select a ${section === 'PURCHASE' ? 'supplier' : 'customer'}`);
      if (lines.length === 0) throw new Error('Add at least one item to the bill');

      const safeDate = invoiceDate || getTodayLocalDate();
      const safeTime = invoiceTime || getCurrentLocalTime();
      const combinedDate = new Date(`${safeDate}T${safeTime}:00`);

      const proof = needsPaymentProof(paymentMode)
        ? await uploadProofImageIfPresent(proofPhoto)
        : { url: '', publicId: '' };

      return apiFetch<InvoiceRecord>('/api/invoices', {
        method: 'POST',
        body: JSON.stringify({
          invoiceType,
          invoiceDate: Number.isNaN(combinedDate.getTime())
            ? new Date().toISOString()
            : combinedDate.toISOString(),
          partyId,
          placeOfSupplyStateCode: activePosStateCode,
          lines: lines.map((l) => ({
            itemId: l.item._id,
            unitUsed: l.unitUsed,
            enteredQty: l.enteredQty,
            unitPricePaise: l.unitPricePaise,
            discountMode: l.discountMode,
            discountPaise: l.discountPaise,
            discountPercent: l.discountPercent,
            serialNumber: l.showSerialInput ? (l.serialNumber ?? '').trim() : '',
          })),
          billDiscountMode,
          billDiscountPaise,
          billDiscountPercent,
          shippingPaise,
          otherChargesPaise,
          paidPaise: effectivePaidPaise,
          paymentMode,
          enableRoundOff,
          gstEnabled: saleGstEnabled,
          challanNumber: showChallanNumberField ? challanNumber.trim() : '',
          billImageUrl: proof.url,
          billImagePublicId: proof.publicId,
          notes,
          customerSignatureDataUrl,
        }),
      });
    },
    onSuccess: (created) => {
      setErrorMsg('');
      qc.invalidateQueries({ queryKey: ['invoices'] });
      qc.invalidateQueries({ queryKey: ['items'] });
      qc.invalidateQueries({ queryKey: ['parties'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      qc.invalidateQueries({ queryKey: ['report-day-book'] });
      qc.invalidateQueries({ queryKey: ['report-item-profit'] });
      qc.invalidateQueries({ queryKey: ['report-gst'] });
      qc.invalidateQueries({ queryKey: ['report-party-stmt'] });
      setLastSavedInvoice(created);
      setPrintState({
        invoice: created,
        format: profile?.defaultPrintFormat ?? 'A4',
      });
      const defaultParty =
        section === 'SALE'
          ? scopedParties.find((p) => p.name.toLowerCase().includes('walk-in')) ?? scopedParties[0]
          : scopedParties[0];
      const defaultState = defaultParty?.name.toLowerCase().includes('walk-in')
        ? sellerStateCode
        : defaultParty?.stateCode ?? sellerStateCode;
      resetCart(defaultParty?._id ?? '', defaultState);
      setNewRowCategory('');
      setProofPhoto(null);
      if (section === 'PURCHASE') setInvoiceType('PURCHASE');
    },
    onError: (err: Error) => {
      setErrorMsg(err.message);
    },
  });

  const createPartyMutation = useMutation({
    mutationFn: () =>
      apiFetch<PartyRecord>('/api/parties', {
        method: 'POST',
        body: JSON.stringify({
          name: newPartyForm.name,
          type: newPartyForm.type,
          phone: newPartyForm.phone,
          email: newPartyForm.email,
          address: newPartyForm.address,
          gstin: newPartyForm.gstin,
          stateCode: newPartyForm.stateCode || sellerStateCode,
          openingBalancePaise: 0,
        }),
      }),
    onSuccess: (created) => {
      qc.setQueryData<PartyRecord[]>(['parties'], (old = []) => [...old, created]);
      qc.invalidateQueries({ queryKey: ['parties'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      setParty(created._id, created.stateCode || sellerStateCode);
      setShowNewPartyModal(false);
      setNewPartyNotice('');
      setNewPartyError('');
      setErrorMsg('');
    },
    onError: (err: Error) => {
      setNewPartyError(err.message);
    },
  });

  const handleSubmitBill = () => {
    if (lines.length === 0 || saveMutation.isPending) return;
    if (
      section === 'SALE' &&
      invoiceType !== 'ESTIMATE' &&
      isWalkInParty(selectedParty) &&
      balancePaise > 0
    ) {
      const msg = `Add customer details: Balance amount ${formatINR(balancePaise)} cannot be submitted with Walk-in Customer.`;
      setErrorMsg(msg);
      openNewPartyModal('', msg);
      return;
    }
    saveMutation.mutate();
  };

  useGlobalShortcuts({
    onFocusSearch: () => searchInputRef.current?.focus(),
    onPrintBill: () => {
      if (printState) {
        window.print();
      } else if (lastSavedInvoice && !showNewPartyModal) {
        setPrintState({
          invoice: lastSavedInvoice,
          format: profile?.defaultPrintFormat ?? 'A4',
        });
      }
    },
    onSaveAndQr: () => {
      if (lines.length > 0 && !saveMutation.isPending && !printState && !showNewPartyModal) {
        handleSubmitBill();
      }
    },
    onEscape: () => {
      if (showNewPartyModal) setShowNewPartyModal(false);
      else if (printState) setPrintState(null);
    },
  });

  return (
    <div className="space-y-4">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-100 bg-white p-3 shadow-sm">
        <div className="flex flex-wrap items-center gap-1.5">
          {section === 'SALE' ? (
            SALE_TABS.map((tab) => (
              <button
                key={tab.type}
                type="button"
                onClick={() => setInvoiceType(tab.type)}
                className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                  invoiceType === tab.type
                    ? 'bg-red-600 text-white shadow-sm'
                    : 'bg-red-50/70 text-red-800 hover:bg-red-100'
                }`}
              >
                {tab.label}
              </button>
            ))
          ) : (
            <span className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-bold text-white shadow-sm">
              Purchase Bill (Inward Stock &amp; ITC)
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50/30 px-2 py-1 text-xs">
            <span className="text-[10px] font-bold uppercase text-red-700">Date</span>
            <input
              type="date"
              value={invoiceDate}
              onChange={(e) => setInvoiceDate(e.target.value)}
              aria-label="Invoice Date"
              className="bg-transparent font-semibold text-neutral-900 outline-none"
            />
            <span className="text-red-200">|</span>
            <input
              type="time"
              value={invoiceTime}
              onChange={(e) => setInvoiceTime(e.target.value)}
              aria-label="Invoice Time"
              className="bg-transparent font-semibold text-neutral-900 outline-none"
            />
            <button
              type="button"
              onClick={resetDateTimeToNow}
              className="ml-1 rounded bg-red-100 px-1.5 py-0.5 text-[10px] font-bold text-red-700 hover:bg-red-600 hover:text-white"
              title="Reset to today & current time"
            >
              Now
            </button>
          </div>

          <PartyAutocomplete
            parties={scopedParties}
            selectedParty={selectedParty}
            partyLabel={section === 'PURCHASE' ? 'Supplier' : 'Customer'}
            onSelect={(picked) => {
              const nextState = isWalkInParty(picked)
                ? sellerStateCode
                : picked.stateCode || sellerStateCode;
              setParty(picked._id, nextState);
              setErrorMsg('');
            }}
            onCreateNew={(typedName) => openNewPartyModal(typedName)}
          />

          <select
            value={activePosStateCode}
            onChange={(e) => setPlaceOfSupply(e.target.value)}
            className="rounded-lg border border-red-200 bg-white px-2.5 py-1.5 text-xs font-medium text-neutral-800 outline-none focus:border-red-600"
            title="Place of Supply State"
          >
            {INDIAN_STATES.map((s) => (
              <option key={s.code} value={s.code}>
                POS: {s.code} - {s.name}
              </option>
            ))}
          </select>

          {showChallanNumberField && (
            <div className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50/30 px-2.5 py-1 text-xs">
              <span className="text-[10px] font-bold uppercase text-red-700">Challan No.</span>
              <input
                type="text"
                value={challanNumber}
                onChange={(e) => setChallanNumber(e.target.value)}
                placeholder="Optional"
                maxLength={40}
                aria-label="Challan Number"
                className="w-24 bg-transparent font-mono font-semibold text-neutral-900 placeholder:font-sans placeholder:font-normal placeholder:text-neutral-400 outline-none"
              />
            </div>
          )}

          {invoiceType !== 'ESTIMATE' && (
            <div className="flex items-center gap-1.5">
              <select
                value={paymentMode}
                onChange={(e) => {
                  const mode = e.target.value as PaymentMode;
                  setPaymentMode(mode);
                  setFullReceivedChecked(mode !== 'CREDIT');
                  if (mode === 'UPI' && section !== 'PURCHASE') {
                    setShowUpiQrModal(true);
                  }
                }}
                aria-label="Payment Mode"
                title="Payment Mode"
                className="rounded-lg border border-red-300 bg-red-50/70 px-2.5 py-1.5 text-xs font-bold text-red-800 outline-none focus:border-red-600"
              >
                {PAY_MODES.map((m) => (
                  <option key={m} value={m}>
                    Pay: {m.replace('_', ' ')}
                  </option>
                ))}
              </select>
              {paymentMode === 'UPI' && section !== 'PURCHASE' && (
                <button
                  type="button"
                  onClick={() => setShowUpiQrModal(true)}
                  className="inline-flex items-center gap-1 rounded-lg border border-red-300 bg-red-600 px-2.5 py-1.5 text-xs font-bold text-white shadow-sm hover:bg-red-700"
                  title="Show UPI Payment QR"
                >
                  <QrCode className="h-3.5 w-3.5" />
                  QR
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Main Stacked Workspace: Row-wise Product Table followed by Tax & Bill Summary underneath */}
      <div className="space-y-4">
        <div className="overflow-x-auto rounded-xl border border-red-200 bg-white shadow-sm">
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr className="bg-red-600 text-white">
                <th className="w-10 px-3 py-2.5 text-left font-semibold">#</th>
                <th className="min-w-[140px] px-3 py-2.5 text-left font-semibold">
                  Select Category
                </th>
                <th className="min-w-[260px] px-3 py-2.5 text-left font-semibold">
                  Item &amp; HSN (Search inside any row)
                </th>
                <th className="px-3 py-2.5 text-left font-semibold">Unit</th>
                <th className="px-3 py-2.5 text-right font-semibold">Qty</th>
                <th className="px-3 py-2.5 text-right font-semibold">
                  {section === 'PURCHASE' ? 'Cost Rate (₹)' : 'Sale Rate (₹)'}
                </th>
                <th className="px-3 py-2.5 text-center font-semibold">Disc (₹ Amt || %)</th>
                {showLineGst && <th className="px-3 py-2.5 text-right font-semibold">GST</th>}
                <th className="px-3 py-2.5 text-right font-semibold">Amount</th>
                <th className="w-10 px-2 py-2.5"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-200">
              {lines.map((line, idx) => {
                const calc = taxSummary.lines[idx];
                const rowCategory = line.selectedCategory ?? '';
                const rowScopedItems = rowCategory
                  ? items.filter((i) => (i.category ?? '').trim() === rowCategory)
                  : items;
                return (
                  <tr key={line.uid} className="hover:bg-red-50/30">
                    <td className="px-3 py-2 font-mono text-neutral-500 tabular-nums">
                      {idx + 1}
                    </td>
                    <td className="px-3 py-2">
                      <CategoryAutocomplete
                        categories={availableCategories}
                        value={rowCategory}
                        categoryCounts={categoryCounts}
                        ariaLabel={`Select Category for row ${idx + 1}`}
                        onSelect={(nextCat) =>
                          updateLine(line.uid, { selectedCategory: nextCat })
                        }
                      />
                    </td>
                    <td className="px-3 py-2">
                      <RowItemAutocomplete
                        items={rowScopedItems}
                        selectedItem={line.item}
                        showGstBadge={showLineGst}
                        showStock={profile?.enableStockHandling ?? true}
                        priceField={
                          section === 'PURCHASE' ? 'purchasePricePaise' : 'salePricePaise'
                        }
                        onSelect={(picked) => replaceLineItem(line.uid, picked)}
                      />
                      {line.showSerialInput && (
                        <input
                          type="text"
                          value={line.serialNumber ?? ''}
                          onChange={(e) =>
                            updateLine(line.uid, { serialNumber: e.target.value })
                          }
                          placeholder="Enter Serial No. (e.g. SN-101, SN-102)"
                          aria-label={`Serial number for ${line.item.name}`}
                          className="mt-1.5 w-full rounded border border-red-300 bg-red-50/40 px-2 py-1 text-xs font-bold text-neutral-900 placeholder:font-normal placeholder:text-neutral-400 outline-none focus:border-red-600 focus:bg-white"
                        />
                      )}
                    </td>
                    <td className="px-3 py-2">
                      {line.item.secondaryUnit ? (
                        <select
                          value={line.unitUsed}
                          onChange={(e) =>
                            updateLine(line.uid, {
                              unitUsed: e.target.value as 'BASE' | 'SECONDARY',
                            })
                          }
                          className="rounded border border-red-200 bg-white px-2 py-1 text-xs font-semibold text-red-700 outline-none focus:border-red-600"
                        >
                          <option value="BASE">{line.item.baseUnit}</option>
                          <option value="SECONDARY">
                            {line.item.secondaryUnit} ({line.item.conversionFactor}{' '}
                            {line.item.baseUnit})
                          </option>
                        </select>
                      ) : (
                        <span className="rounded bg-neutral-100 px-2 py-0.5 font-semibold text-neutral-700">
                          {line.item.baseUnit}
                        </span>
                      )}
                      {calc && line.unitUsed === 'SECONDARY' && (
                        <div className="mt-0.5 text-[10px] text-neutral-500 tabular-nums">
                          = {calc.baseQty} {line.item.baseUnit}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2 text-right">
                      <input
                        type="number"
                        min={0.01}
                        step="any"
                        value={line.enteredQty}
                        onChange={(e) =>
                          updateLine(line.uid, {
                            enteredQty: Math.max(0.01, Number(e.target.value) || 0),
                          })
                        }
                        className="w-16 rounded border border-red-200 px-2 py-1 text-right font-semibold tabular-nums outline-none focus:border-red-600"
                      />
                    </td>
                    <td className="px-3 py-2 text-right">
                      <input
                        type="number"
                        min={0}
                        step="0.01"
                        value={paiseToRupeesInput(line.unitPricePaise)}
                        onChange={(e) =>
                          updateLine(line.uid, {
                            unitPricePaise: rupeesToPaise(e.target.value),
                          })
                        }
                        className="w-24 rounded border border-red-200 px-2 py-1 text-right font-semibold tabular-nums outline-none focus:border-red-600"
                      />
                    </td>
                    <td className="px-3 py-2 text-center">
                      {(() => {
                        const gross = Math.round(line.enteredQty * line.unitPricePaise);
                        const appliedPaise = calc?.discountAppliedPaise ?? 0;
                        const computedPct =
                          gross > 0
                            ? Math.round((appliedPaise / gross) * 10000) / 100
                            : 0;
                        const flatVal =
                          line.discountMode === 'FLAT'
                            ? line.discountPaise
                              ? line.discountPaise / 100
                              : ''
                            : appliedPaise
                              ? appliedPaise / 100
                              : '';
                        const pctVal =
                          line.discountMode === 'PERCENT'
                            ? line.discountPercent || ''
                            : computedPct || '';

                        return (
                          <div className="inline-flex items-center overflow-hidden rounded border border-red-200 bg-white focus-within:border-red-600">
                            <div
                              className={`flex items-center px-1.5 ${
                                line.discountMode === 'FLAT' && appliedPaise > 0
                                  ? 'bg-red-50/70'
                                  : ''
                              }`}
                            >
                              <span className="text-[10px] font-bold text-red-600">₹</span>
                              <input
                                type="number"
                                min={0}
                                step="0.01"
                                placeholder="0"
                                aria-label="Discount amount in rupees"
                                value={flatVal}
                                onChange={(e) =>
                                  updateLine(line.uid, {
                                    discountMode: 'FLAT',
                                    discountPaise: rupeesToPaise(e.target.value),
                                  })
                                }
                                className="w-14 bg-transparent px-1 py-1 text-right font-semibold tabular-nums outline-none"
                              />
                            </div>
                            <span className="select-none border-x border-red-200 bg-red-50/40 px-1 py-1 text-[10px] font-bold text-red-400">
                              ||
                            </span>
                            <div
                              className={`flex items-center px-1.5 ${
                                line.discountMode === 'PERCENT' && appliedPaise > 0
                                  ? 'bg-red-50/70'
                                  : ''
                              }`}
                            >
                              <input
                                type="number"
                                min={0}
                                max={100}
                                step="0.01"
                                placeholder="0"
                                aria-label="Discount percentage"
                                value={pctVal}
                                onChange={(e) =>
                                  updateLine(line.uid, {
                                    discountMode: 'PERCENT',
                                    discountPercent: Math.max(
                                      0,
                                      Math.min(100, Number(e.target.value) || 0)
                                    ),
                                  })
                                }
                                className="w-11 bg-transparent px-1 py-1 text-right font-semibold tabular-nums outline-none"
                              />
                              <span className="text-[10px] font-bold text-red-600">%</span>
                            </div>
                          </div>
                        );
                      })()}
                    </td>
                    {showLineGst && (
                      <td className="px-3 py-2 text-right tabular-nums">
                        {calc ? (
                          <>
                            <div className="font-semibold text-neutral-800">
                              {formatINR(calc.totalTaxPaise)}
                            </div>
                            <div className="text-[10px] text-neutral-500">
                              {taxSummary.isIntraState
                                ? `C:${formatINR(calc.cgstPaise)} S:${formatINR(calc.sgstPaise)}`
                                : `I:${formatINR(calc.igstPaise)}`}
                            </div>
                          </>
                        ) : null}
                      </td>
                    )}
                    <td className="px-3 py-2 text-right font-bold text-red-700 tabular-nums">
                      {calc ? formatINR(calc.lineTotalPaise) : '₹0.00'}
                    </td>
                    <td className="px-2 py-2 text-center whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <label
                          className="inline-flex cursor-pointer items-center gap-1 rounded border border-red-200 bg-red-50/50 px-1.5 py-0.5 text-[10px] font-bold text-red-700 hover:bg-red-100"
                          title="Add Serial Number"
                        >
                          <input
                            type="checkbox"
                            checked={Boolean(line.showSerialInput)}
                            onChange={(e) =>
                              updateLine(line.uid, {
                                showSerialInput: e.target.checked,
                                ...(e.target.checked ? {} : { serialNumber: '' }),
                              })
                            }
                            className="h-3 w-3 accent-red-600"
                          />
                          Sr
                        </label>
                        <button
                          type="button"
                          onClick={() => removeLine(line.uid)}
                          className="rounded p-1 text-neutral-400 hover:bg-red-50 hover:text-red-600"
                          title="Remove line"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}

              {/* Always-Ready Row-Wise Product Search Row */}
              <tr className="bg-red-50/25">
                <td className="px-3 py-2.5 font-mono font-bold text-red-600 tabular-nums">
                  {lines.length + 1}
                </td>
                <td className="px-3 py-2.5">
                  <CategoryAutocomplete
                    categories={availableCategories}
                    value={newRowCategory}
                    categoryCounts={categoryCounts}
                    ariaLabel="Select Category"
                    onSelect={(nextCat) => {
                      setNewRowCategory(nextCat);
                      setTimeout(() => searchInputRef.current?.focus(), 0);
                    }}
                  />
                </td>
                <td className="px-3 py-2.5">
                  <RowItemAutocomplete
                    items={
                      newRowCategory
                        ? items.filter((i) => (i.category ?? '').trim() === newRowCategory)
                        : items
                    }
                    selectedItem={null}
                    showStock={profile?.enableStockHandling ?? true}
                    priceField={section === 'PURCHASE' ? 'purchasePricePaise' : 'salePricePaise'}
                    inputRef={searchInputRef}
                    placeholder={
                      newRowCategory
                        ? `Search in ${newRowCategory}... (/)`
                        : `Search product, SKU, or barcode to ${section === 'PURCHASE' ? 'purchase' : 'sell'}... (/)`
                    }
                    onSelect={(picked) => {
                      appendNewLine(picked);
                      setNewRowCategory('');
                      setTimeout(() => searchInputRef.current?.focus(), 0);
                    }}
                  />
                </td>
                <td className="px-3 py-2.5 text-neutral-400">—</td>
                <td className="px-3 py-2.5 text-right text-neutral-400 tabular-nums">1</td>
                <td className="px-3 py-2.5 text-right text-neutral-400 tabular-nums">₹0.00</td>
                <td className="px-3 py-2.5 text-center text-neutral-400 tabular-nums">₹0 || 0%</td>
                {showLineGst && (
                  <td className="px-3 py-2.5 text-right text-neutral-400 tabular-nums">₹0.00</td>
                )}
                <td className="px-3 py-2.5 text-right font-semibold text-neutral-400 tabular-nums">
                  ₹0.00
                </td>
                <td className="px-2 py-2.5"></td>
              </tr>
            </tbody>
          </table>

          <div className="flex items-center justify-between border-t border-red-100 bg-red-50/30 px-3 py-2 text-[11px] text-neutral-600">
            <button
              type="button"
              onClick={() => searchInputRef.current?.focus()}
              className="inline-flex items-center gap-1 font-semibold text-red-700 hover:underline"
            >
              <Plus className="h-3.5 w-3.5" />
              Add / Search Next Row (<kbd className="font-mono">/</kbd>)
            </button>
            <span className="tabular-nums font-medium">
              {lines.length} item line(s) added
            </span>
          </div>
        </div>

        {/* Summary Panel Underneath Choose Product & Cart */}
        <div className="rounded-xl border border-red-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between border-b border-red-100 pb-2.5">
            <h2 className="text-sm font-extrabold text-neutral-900">
              {section === 'PURCHASE' ? 'Purchase & ITC Summary' : 'Tax & Bill Summary'}
            </h2>
            <button
              type="button"
              onClick={() => {
                resetCart();
                setNewRowCategory('');
                if (section === 'PURCHASE') setInvoiceType('PURCHASE');
              }}
              className="inline-flex items-center gap-1 text-xs font-semibold text-red-600 hover:underline"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Clear
            </button>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Left Side: Taxable Subtotal, CGST/SGST (or IGST) & Notes */}
            <div className="space-y-3 lg:col-span-6">
              <div className="space-y-2 rounded-xl border border-red-100 bg-red-50/20 p-3.5 text-xs">
                {taxSummary.totalDiscountPaise > 0 && (
                  <div className="flex justify-between text-emerald-700">
                    <span>Total Discount</span>
                    <span className="font-semibold tabular-nums">
                      -{formatINR(taxSummary.totalDiscountPaise)}
                    </span>
                  </div>
                )}
                {saleGstEnabled && (
                  <>
                    <div className="flex justify-between">
                      <span className="text-neutral-600">Taxable Subtotal</span>
                      <span className="font-semibold tabular-nums">
                        {formatINR(taxSummary.subTotalTaxablePaise)}
                      </span>
                    </div>
                    {taxSummary.isIntraState ? (
                      <>
                        <div className="flex justify-between">
                          <span className="text-neutral-600">CGST</span>
                          <span className="tabular-nums">{formatINR(taxSummary.totalCgstPaise)}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-neutral-600">SGST</span>
                          <span className="tabular-nums">{formatINR(taxSummary.totalSgstPaise)}</span>
                        </div>
                      </>
                    ) : (
                      <div className="flex justify-between">
                        <span className="text-neutral-600">IGST</span>
                        <span className="tabular-nums">{formatINR(taxSummary.totalIgstPaise)}</span>
                      </div>
                    )}
                  </>
                )}
                <div className="border-t border-red-100 pt-2">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-red-700">
                    Grand Total (In Words)
                  </div>
                  <div className="mt-0.5 text-xs font-semibold text-neutral-900">
                    {amountInWordsINR(taxSummary.grandTotalPaise)}
                  </div>
                </div>
              </div>

              {section === 'SALE' && billProfitSummary && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-3 text-xs no-print">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-bold text-neutral-800">
                      <TrendingUp className="h-3.5 w-3.5 text-emerald-700" />
                      Bill-Wise Profit
                    </span>
                    <span className="rounded bg-white px-2 py-0.5 text-[10px] font-semibold text-neutral-500 border border-neutral-200">
                      Counter Only • Not in PDF
                    </span>
                  </div>
                  <div className="mt-2 grid grid-cols-3 gap-2 tabular-nums">
                    <div>
                      <div className="text-[10px] text-neutral-500">{billProfitSummary.revenueLabel}</div>
                      <div className="font-semibold text-neutral-800">
                        {formatINR(billProfitSummary.revenueBasePaise)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-neutral-500">{billProfitSummary.costLabel}</div>
                      <div className="font-semibold text-neutral-800">
                        {formatINR(billProfitSummary.totalCostPaise)}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-[10px] text-neutral-500">Est. Profit</div>
                      <div
                        className={`font-extrabold ${
                          billProfitSummary.profitPaise >= 0 ? 'text-emerald-700' : 'text-red-600'
                        }`}
                      >
                        {formatINR(billProfitSummary.profitPaise, true)}{' '}
                        <span className="text-[10px] font-bold">
                          ({billProfitSummary.marginPercent}%)
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              <div>
                <label className="mb-1 block text-[11px] font-semibold text-neutral-600">
                  Notes / Reference
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder={
                    section === 'PURCHASE'
                      ? 'Supplier bill ref / transport LR #...'
                      : 'Optional invoice notes / delivery ref...'
                  }
                  className="w-full rounded-lg border border-red-100 px-3 py-2 text-xs outline-none focus:border-red-600"
                />
              </div>

              {/* Signatures directly under Notes / Reference */}
              <div className="grid grid-cols-1 gap-3 rounded-xl border border-red-100 bg-red-50/20 p-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-semibold text-neutral-700">
                      Authorized Signature
                    </span>
                    <span className="text-[10px] text-neutral-400">From Business</span>
                  </div>
                  <div className="flex h-20 items-center justify-center rounded-lg border border-red-100 bg-white p-2">
                    {profile?.signatureDataUrl ? (
                      <img
                        src={profile.signatureDataUrl}
                        alt="Business Authorized Signature"
                        className="max-h-16 max-w-full object-contain"
                      />
                    ) : (
                      <span className="text-[11px] text-neutral-400">
                        Set in Business Settings
                      </span>
                    )}
                  </div>
                </div>

                <SignaturePad
                  label="Customer Signature"
                  value={customerSignatureDataUrl}
                  allowDraw={true}
                  placeholder="Draw or upload customer signature"
                  onChange={setCustomerSignatureDataUrl}
                />
              </div>

              {errorMsg && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
                  {errorMsg}
                </div>
              )}
            </div>

            {/* Right Side: Bill Discount, Shipping, Other Charges, Grand Total, Received & Balance */}
            <div className="space-y-2 rounded-xl border border-red-100 bg-red-50/30 p-3.5 text-xs lg:col-span-6">
              <div className="flex items-center justify-between gap-2">
                <span className="text-neutral-700 font-medium">Bill Discount</span>
                <div className="inline-flex items-center overflow-hidden rounded border border-red-200 bg-white focus-within:border-red-600">
                  <div
                    className={`flex items-center px-1.5 ${
                      billDiscountMode === 'FLAT' && taxSummary.billDiscountAppliedPaise > 0
                        ? 'bg-red-50/70'
                        : ''
                    }`}
                  >
                    <span className="text-[10px] font-bold text-red-600">₹</span>
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      placeholder="0"
                      aria-label="Bill discount amount in rupees"
                      value={
                        billDiscountMode === 'FLAT'
                          ? billDiscountPaise
                            ? billDiscountPaise / 100
                            : ''
                          : taxSummary.billDiscountAppliedPaise
                            ? taxSummary.billDiscountAppliedPaise / 100
                            : ''
                      }
                      onChange={(e) => setBillDiscountPaise(rupeesToPaise(e.target.value))}
                      className="w-16 bg-transparent px-1 py-1 text-right font-semibold tabular-nums outline-none"
                    />
                  </div>
                  <span className="select-none border-x border-red-200 bg-red-50/40 px-1 py-1 text-[10px] font-bold text-red-400">
                    ||
                  </span>
                  <div
                    className={`flex items-center px-1.5 ${
                      billDiscountMode === 'PERCENT' && taxSummary.billDiscountAppliedPaise > 0
                        ? 'bg-red-50/70'
                        : ''
                    }`}
                  >
                    <input
                      type="number"
                      min={0}
                      max={100}
                      step="0.01"
                      placeholder="0"
                      aria-label="Bill discount percentage"
                      value={
                        billDiscountMode === 'PERCENT'
                          ? billDiscountPercent || ''
                          : taxSummary.linesTotalPaise > 0 && taxSummary.billDiscountAppliedPaise > 0
                            ? Math.round(
                                (taxSummary.billDiscountAppliedPaise / taxSummary.linesTotalPaise) *
                                  10000
                              ) / 100
                            : ''
                      }
                      onChange={(e) => setBillDiscountPercent(Number(e.target.value) || 0)}
                      className="w-11 bg-transparent px-1 py-1 text-right font-semibold tabular-nums outline-none"
                    />
                    <span className="text-[10px] font-bold text-red-600">%</span>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2">
                <span className="text-neutral-700 font-medium">Shipping Charges</span>
                <div className="inline-flex items-center rounded border border-red-200 bg-white px-2 focus-within:border-red-600">
                  <span className="text-[10px] font-bold text-neutral-500">+₹</span>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    placeholder="0"
                    aria-label="Shipping charges in rupees"
                    value={shippingPaise ? shippingPaise / 100 : ''}
                    onChange={(e) => setShippingPaise(rupeesToPaise(e.target.value))}
                    className="w-24 bg-transparent px-1 py-1 text-right font-semibold tabular-nums outline-none"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between gap-2">
                <span className="text-neutral-700 font-medium">Other Charges</span>
                <div className="inline-flex items-center rounded border border-red-200 bg-white px-2 focus-within:border-red-600">
                  <span className="text-[10px] font-bold text-neutral-500">+₹</span>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    placeholder="0"
                    aria-label="Other charges in rupees"
                    value={otherChargesPaise ? otherChargesPaise / 100 : ''}
                    onChange={(e) => setOtherChargesPaise(rupeesToPaise(e.target.value))}
                    className="w-24 bg-transparent px-1 py-1 text-right font-semibold tabular-nums outline-none"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between pt-1">
                <label className="flex items-center gap-1.5 text-neutral-600 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={enableRoundOff}
                    onChange={(e) => setEnableRoundOff(e.target.checked)}
                    className="accent-red-600"
                  />
                  Rupee Round-Off
                </label>
                <span className="tabular-nums font-medium">
                  {formatINR(taxSummary.roundOffPaise, true)}
                </span>
              </div>

              <div className="mt-2 flex items-center justify-between rounded-xl bg-red-600 px-3.5 py-3 text-white">
                <span className="text-xs font-bold uppercase tracking-wider">Grand Total</span>
                <span className="text-xl font-extrabold tabular-nums">
                  {formatINR(taxSummary.grandTotalPaise)}
                </span>
              </div>

              {invoiceType !== 'ESTIMATE' && (
                <div className="space-y-2 border-t border-red-100 pt-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="inline-flex items-center gap-1.5 font-semibold text-neutral-800 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={
                          fullReceivedChecked ||
                          (taxSummary.grandTotalPaise > 0 &&
                            effectivePaidPaise === taxSummary.grandTotalPaise)
                        }
                        onChange={(e) => setFullReceivedChecked(e.target.checked)}
                        className="h-3.5 w-3.5 accent-red-600"
                      />
                      <span>{section === 'PURCHASE' ? 'Paid' : 'Received'}</span>
                    </label>
                    <div className="inline-flex items-center rounded border border-red-200 bg-white px-2 focus-within:border-red-600">
                      <span className="text-[10px] font-bold text-neutral-500">₹</span>
                      <input
                        type="number"
                        min={0}
                        step="0.01"
                        placeholder="0.00"
                        aria-label={section === 'PURCHASE' ? 'Paid amount' : 'Received amount'}
                        value={
                          fullReceivedChecked
                            ? paiseToRupeesInput(taxSummary.grandTotalPaise)
                            : effectivePaidPaise
                              ? effectivePaidPaise / 100
                              : ''
                        }
                        onChange={(e) => setPaidPaiseOverride(rupeesToPaise(e.target.value))}
                        className="w-24 bg-transparent px-1 py-1 text-right font-bold tabular-nums outline-none"
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-between rounded-lg border border-red-200 bg-white px-3 py-2">
                    <span className="font-bold text-neutral-800">Balance</span>
                    <span
                      className={`text-sm font-extrabold tabular-nums ${
                        balancePaise > 0 ? 'text-red-600' : 'text-emerald-700'
                      }`}
                    >
                      {formatINR(balancePaise)}
                    </span>
                  </div>

                  {needsPaymentProof(paymentMode) && (
                    <ProofImageField
                      value={proofPhoto}
                      onChange={setProofPhoto}
                      label={
                        paymentMode === 'CHEQUE'
                          ? 'Cheque Photo (Optional)'
                          : 'Bank Transfer Proof (Optional)'
                      }
                      onError={setErrorMsg}
                    />
                  )}
                </div>
              )}

              <button
                type="button"
                disabled={saveMutation.isPending || lines.length === 0}
                onClick={handleSubmitBill}
                className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-red-600 px-4 py-3 text-sm font-extrabold text-white shadow-md shadow-red-600/20 transition hover:bg-red-700 disabled:opacity-50"
              >
                <CheckCircle2 className="h-4 w-4" />
                {saveMutation.isPending
                  ? 'Saving Transaction...'
                  : section === 'PURCHASE'
                    ? 'Save Purchase Bill'
                    : invoiceType === 'ESTIMATE'
                      ? 'Save Estimate'
                      : invoiceType === 'CREDIT_NOTE'
                        ? 'Save Credit Note'
                        : 'Save Sale'}
                <kbd className="rounded bg-red-700 px-1.5 py-0.5 font-mono text-[10px]">Alt+S</kbd>
              </button>
            </div>
          </div>
        </div>
      </div>

      <PrintInvoiceModal
        invoice={printState?.invoice ?? null}
        format={printState?.format ?? 'A4'}
        onChangeFormat={(format) =>
          setPrintState((prev) => (prev ? { ...prev, format } : null))
        }
        onClose={() => setPrintState(null)}
      />

      <QuickUpiQrModal
        open={showUpiQrModal && section !== 'PURCHASE' && invoiceType !== 'ESTIMATE'}
        onClose={() => setShowUpiQrModal(false)}
        upiId={profile?.upiId}
        payeeName={profile?.upiPayeeName}
        tradeName={profile?.tradeName}
        amountPaise={
          effectivePaidPaise > 0 ? effectivePaidPaise : taxSummary.grandTotalPaise
        }
        referenceLabel={invoiceType === 'CREDIT_NOTE' ? 'CREDIT-NOTE' : 'SALE-BILL'}
        note={notes || 'Sale Bill Payment'}
        onConfirmAction={
          lines.length > 0
            ? () => {
                setShowUpiQrModal(false);
                handleSubmitBill();
              }
            : undefined
        }
        confirmLabel={
          taxSummary.grandTotalPaise > 0
            ? `Done • Save ${invoiceType === 'CREDIT_NOTE' ? 'Credit Note' : 'Sale'}`
            : undefined
        }
        confirmDisabled={saveMutation.isPending || lines.length === 0}
      />

      {/* Quick Add New Customer / Supplier Modal */}
      <Modal
        open={showNewPartyModal}
        onClose={() => {
          setShowNewPartyModal(false);
          setNewPartyNotice('');
          setNewPartyError('');
        }}
        title={section === 'PURCHASE' ? 'New Supplier' : 'New Customer'}
        subtitle={
          section === 'PURCHASE'
            ? 'Add supplier details and attach directly to this purchase bill'
            : 'Add customer details and attach directly to this sale bill'
        }
        maxWidthClass="max-w-lg"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createPartyMutation.mutate();
          }}
          className="grid gap-3 text-xs sm:grid-cols-2"
        >
          {newPartyNotice && (
            <div className="sm:col-span-2 flex items-start gap-2 rounded-lg border border-red-300 bg-red-50 px-3 py-2.5 text-xs font-semibold text-red-800">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
              <span>{newPartyNotice}</span>
            </div>
          )}

          {newPartyError && (
            <div className="sm:col-span-2 rounded-lg border border-red-200 bg-red-100 px-3 py-2 text-xs font-semibold text-red-800">
              {newPartyError}
            </div>
          )}

          <div>
            <label className="mb-1 block font-semibold">
              {section === 'PURCHASE' ? 'Supplier Name *' : 'Customer Name *'}
            </label>
            <input
              required
              autoFocus
              value={newPartyForm.name}
              onChange={(e) => setNewPartyForm({ ...newPartyForm, name: e.target.value })}
              placeholder="e.g. Rahul Verma / Apex Traders"
              className="w-full rounded-lg border border-red-200 px-3 py-2 outline-none focus:border-red-600"
            />
          </div>

          <div>
            <label className="mb-1 block font-semibold">Phone</label>
            <input
              value={newPartyForm.phone}
              onChange={(e) => setNewPartyForm({ ...newPartyForm, phone: e.target.value })}
              placeholder="e.g. 9876543210"
              className="w-full rounded-lg border border-red-200 px-3 py-2 outline-none focus:border-red-600"
            />
          </div>

          <div>
            <label className="mb-1 block font-semibold">GSTIN (Optional)</label>
            <input
              value={newPartyForm.gstin}
              onChange={(e) =>
                setNewPartyForm({ ...newPartyForm, gstin: e.target.value.toUpperCase() })
              }
              maxLength={15}
              placeholder="15-char GSTIN"
              className="w-full rounded-lg border border-red-200 px-3 py-2 font-mono uppercase outline-none focus:border-red-600"
            />
          </div>

          <div>
            <label className="mb-1 block font-semibold">State</label>
            <select
              value={newPartyForm.stateCode}
              onChange={(e) => setNewPartyForm({ ...newPartyForm, stateCode: e.target.value })}
              className="w-full rounded-lg border border-red-200 px-3 py-2 outline-none focus:border-red-600"
            >
              {INDIAN_STATES.map((s) => (
                <option key={s.code} value={s.code}>
                  {s.code} - {s.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block font-semibold">Party Type</label>
            <select
              value={newPartyForm.type}
              onChange={(e) =>
                setNewPartyForm({ ...newPartyForm, type: e.target.value as PartyType })
              }
              className="w-full rounded-lg border border-red-200 px-3 py-2 outline-none focus:border-red-600"
            >
              {PARTY_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block font-semibold">Email (Optional)</label>
            <input
              type="email"
              value={newPartyForm.email}
              onChange={(e) => setNewPartyForm({ ...newPartyForm, email: e.target.value })}
              placeholder="customer@email.com"
              className="w-full rounded-lg border border-red-200 px-3 py-2 outline-none focus:border-red-600"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="mb-1 block font-semibold">Address (Optional)</label>
            <input
              value={newPartyForm.address}
              onChange={(e) => setNewPartyForm({ ...newPartyForm, address: e.target.value })}
              placeholder="Street, City, Pin"
              className="w-full rounded-lg border border-red-200 px-3 py-2 outline-none focus:border-red-600"
            />
          </div>

          <div className="sm:col-span-2 flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => {
                setShowNewPartyModal(false);
                setNewPartyNotice('');
                setNewPartyError('');
              }}
              className="rounded-lg border border-neutral-300 px-4 py-2 font-semibold text-neutral-700 hover:bg-neutral-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={createPartyMutation.isPending}
              className="rounded-lg bg-red-600 px-4 py-2 font-bold text-white hover:bg-red-700 disabled:opacity-50"
            >
              {createPartyMutation.isPending
                ? 'Saving...'
                : section === 'PURCHASE'
                  ? 'Save Supplier'
                  : 'Save Customer'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
