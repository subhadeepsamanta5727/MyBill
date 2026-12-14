import { useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { QRCodeSVG } from 'qrcode.react';
import {
  AlertCircle,
  Calculator,
  CheckCircle2,
  Delete,
  Equal,
  QrCode,
  RotateCcw,
  Search,
  Trash2,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react';
import {
  INDIAN_STATES,
  buildUpiUri,
  formatINR,
  parseQuickSaleExpression,
  rupeesToPaise,
  type BusinessProfileDto,
} from '@mybill/shared';
import { apiFetch } from '../api/client';
import { Modal } from '../components/common/Modal';
import {
  ProofImageField,
  needsPaymentProof,
  uploadProofImageIfPresent,
} from '../components/common/ProofImageField';
import { PrintInvoiceModal } from '../components/pos/PrintInvoiceModal';
import { QuickUpiQrModal } from '../components/pos/QuickUpiQrModal';
import type { InvoiceRecord } from '../components/pos/UpiQrModal';
import type { CompressedBillImage } from '../utils/imageCompress';
import { useGlobalShortcuts } from '../hooks/useGlobalShortcuts';
import {
  getCurrentLocalTime,
  getTodayLocalDate,
  type PartyRecord,
} from '../store/posStore';

type QuickPayMode = 'CASH' | 'UPI' | 'BANK_TRANSFER' | 'CHEQUE';

const QUICK_MODES: { id: QuickPayMode; label: string }[] = [
  { id: 'CASH', label: 'Cash' },
  { id: 'UPI', label: 'UPI' },
  { id: 'BANK_TRANSFER', label: 'Bank Transfer' },
  { id: 'CHEQUE', label: 'Cheque' },
];

const QUICK_AMOUNTS = [10, 20, 50, 100, 500];

interface CommittedQuickItem {
  id: number;
  qty: number;
  unitPricePaise: number;
  amountPaise: number;
}

export function QuickSalePage() {
  const qc = useQueryClient();
  const exprInputRef = useRef<HTMLInputElement>(null);
  const nextItemIdRef = useRef(1);

  const [expression, setExpression] = useState('');
  const [committedItems, setCommittedItems] = useState<CommittedQuickItem[]>([]);
  const [discountRupees, setDiscountRupees] = useState('');
  const [isReceivedCustom, setIsReceivedCustom] = useState(false);
  const [receivedRupees, setReceivedRupees] = useState('');
  const [selectedCustomer, setSelectedCustomer] = useState<PartyRecord | null>(null);
  const [paymentMode, setPaymentMode] = useState<QuickPayMode>('CASH');
  const [invoiceDate, setInvoiceDate] = useState(getTodayLocalDate);
  const [invoiceTime, setInvoiceTime] = useState(getCurrentLocalTime);
  const [notes, setNotes] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [lastSavedInvoice, setLastSavedInvoice] = useState<InvoiceRecord | null>(null);
  const [printState, setPrintState] = useState<{
    invoice: InvoiceRecord;
    format: 'A4' | 'THERMAL';
  } | null>(null);

  const [showCustomerModal, setShowCustomerModal] = useState(false);
  const [showUpiQrModal, setShowUpiQrModal] = useState(false);
  const [proofPhoto, setProofPhoto] = useState<CompressedBillImage | null>(null);
  const [saveAfterCustomer, setSaveAfterCustomer] = useState(false);
  const [customerSearch, setCustomerSearch] = useState('');
  const [customerError, setCustomerError] = useState('');
  const [newCustomerForm, setNewCustomerForm] = useState({
    name: '',
    phone: '',
    address: '',
    gstin: '',
    stateCode: '27',
  });

  const { data: profile } = useQuery({
    queryKey: ['business-profile'],
    queryFn: () => apiFetch<BusinessProfileDto>('/api/business-profile'),
  });

  const { data: allParties = [] } = useQuery({
    queryKey: ['parties'],
    queryFn: () => apiFetch<PartyRecord[]>('/api/parties'),
  });

  const selectableCustomers = useMemo(() => {
    const list = allParties.filter(
      (p) => (p.type === 'CUSTOMER' || p.type === 'BOTH') && !/walk[\s-]*in/i.test(p.name)
    );
    const q = customerSearch.trim().toLowerCase();
    if (!q) return list.slice(0, 8);
    return list
      .filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.phone.toLowerCase().includes(q) ||
          p.gstin.toLowerCase().includes(q)
      )
      .slice(0, 8);
  }, [allParties, customerSearch]);

  const screenParsed = useMemo(() => parseQuickSaleExpression(expression), [expression]);
  const committedTotalPaise = useMemo(
    () => committedItems.reduce((sum, it) => sum + it.amountPaise, 0),
    [committedItems]
  );
  const effectiveTotalPaise = committedTotalPaise + screenParsed.totalPaise;
  const rawDiscountPaise = useMemo(() => {
    const num = Number.parseFloat(discountRupees);
    if (!Number.isFinite(num) || num <= 0) return 0;
    return rupeesToPaise(num);
  }, [discountRupees]);
  const appliedDiscountPaise = Math.min(effectiveTotalPaise, rawDiscountPaise);
  const netTotalPaise = Math.max(0, effectiveTotalPaise - appliedDiscountPaise);

  const rawReceivedPaise = useMemo(() => {
    if (!isReceivedCustom) return netTotalPaise;
    const num = Number.parseFloat(receivedRupees);
    if (!Number.isFinite(num) || num <= 0) return 0;
    return rupeesToPaise(num);
  }, [isReceivedCustom, receivedRupees, netTotalPaise]);

  const effectivePaidPaise = Math.min(netTotalPaise, rawReceivedPaise);
  const balanceDuePaise = Math.max(0, netTotalPaise - effectivePaidPaise);
  const changeReturnPaise = Math.max(0, rawReceivedPaise - netTotalPaise);
  const isWalkInSelected = !selectedCustomer || /walk[\s-]*in/i.test(selectedCustomer.name);
  const needsCustomerForBalance = balanceDuePaise > 0 && isWalkInSelected;
  const hasBillableItems = committedItems.length > 0 || screenParsed.items.length > 0;

  const appendToken = (token: string) => {
    setErrorMsg('');
    setExpression((prev) => {
      if (token === '+' || token === '*') {
        if (!prev.trim()) return prev;
        if (/[+*]\s*$/.test(prev)) {
          return prev.replace(/[+*]\s*$/, token);
        }
        return `${prev}${token}`;
      }
      if (token === '.') {
        const lastSegment = prev.split(/[+*]/).pop() ?? '';
        if (lastSegment.includes('.')) return prev;
        return lastSegment.length === 0 ? `${prev}0.` : `${prev}.`;
      }
      return `${prev}${token}`;
    });
    exprInputRef.current?.focus();
  };

  const addQuickChip = (rupees: number) => {
    setErrorMsg('');
    setExpression((prev) => {
      const cleaned = prev.trim();
      if (!cleaned) return String(rupees);
      if (/[+]\s*$/.test(cleaned)) return `${cleaned}${rupees}`;
      return `${cleaned}+${rupees}`;
    });
    exprInputRef.current?.focus();
  };

  const commitScreenExpression = () => {
    const trimmed = expression.trim();
    if (!trimmed) {
      exprInputRef.current?.focus();
      return;
    }
    if (screenParsed.items.length === 0 || screenParsed.totalPaise <= 0) {
      setErrorMsg('Enter a valid qty*rate or amount (e.g. 10*5 or 100)');
      exprInputRef.current?.focus();
      return;
    }

    const added: CommittedQuickItem[] = screenParsed.items.map((it) => ({
      id: nextItemIdRef.current++,
      qty: it.qty,
      unitPricePaise: it.unitPricePaise,
      amountPaise: it.amountPaise,
    }));

    setCommittedItems((prev) => [...prev, ...added]);
    setExpression('');
    setErrorMsg('');
    exprInputRef.current?.focus();
  };

  const removeCommittedItem = (id: number) => {
    setCommittedItems((prev) => prev.filter((item) => item.id !== id));
  };

  const saveQuickMutation = useMutation({
    mutationFn: async (overridePartyId?: string) => {
      const allLines = [
        ...committedItems.map((it) => ({
          amountPaise: it.amountPaise,
          qty: it.qty,
          unitPricePaise: it.unitPricePaise,
        })),
        ...screenParsed.items.map((it) => ({
          amountPaise: it.amountPaise,
          qty: it.qty,
          unitPricePaise: it.unitPricePaise,
        })),
      ];
      if (allLines.length === 0) {
        throw new Error('Enter qty*rate or amount and press = (e.g. 10*5 =)');
      }
      const safeDate = invoiceDate || getTodayLocalDate();
      const safeTime = invoiceTime || getCurrentLocalTime();
      const combined = new Date(`${safeDate}T${safeTime}:00`);
      const targetPartyId = overridePartyId ?? selectedCustomer?._id;
      const proof = needsPaymentProof(paymentMode)
        ? await uploadProofImageIfPresent(proofPhoto)
        : { url: '', publicId: '' };

      return apiFetch<InvoiceRecord>('/api/invoices/quick-sale', {
        method: 'POST',
        body: JSON.stringify({
          invoiceDate: Number.isNaN(combined.getTime())
            ? new Date().toISOString()
            : combined.toISOString(),
          partyId: targetPartyId || undefined,
          lines: allLines,
          billDiscountPaise: appliedDiscountPaise,
          paidPaise: effectivePaidPaise,
          paymentMode,
          billImageUrl: proof.url,
          billImagePublicId: proof.publicId,
          notes,
        }),
      });
    },
    onSuccess: (created) => {
      setErrorMsg('');
      setExpression('');
      setCommittedItems([]);
      setDiscountRupees('');
      setIsReceivedCustom(false);
      setReceivedRupees('');
      setSelectedCustomer(null);
      setProofPhoto(null);
      setNotes('');
      qc.invalidateQueries({ queryKey: ['invoices'] });
      qc.invalidateQueries({ queryKey: ['payments'] });
      qc.invalidateQueries({ queryKey: ['parties'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      qc.invalidateQueries({ queryKey: ['report-day-book'] });
      qc.invalidateQueries({ queryKey: ['report-gst'] });
      qc.invalidateQueries({ queryKey: ['report-party-stmt'] });

      setLastSavedInvoice(created);
      setPrintState({
        invoice: created,
        format: profile?.defaultPrintFormat ?? 'THERMAL',
      });
    },
    onError: (err: Error) => setErrorMsg(err.message),
  });

  const openCustomerModal = (autoSave = false) => {
    setSaveAfterCustomer(autoSave);
    setCustomerSearch('');
    setCustomerError('');
    setNewCustomerForm({
      name: '',
      phone: '',
      address: '',
      gstin: '',
      stateCode: profile?.stateCode || '27',
    });
    setShowCustomerModal(true);
  };

  const createCustomerMutation = useMutation({
    mutationFn: () =>
      apiFetch<PartyRecord>('/api/parties', {
        method: 'POST',
        body: JSON.stringify({
          name: newCustomerForm.name,
          type: 'CUSTOMER',
          phone: newCustomerForm.phone,
          email: '',
          address: newCustomerForm.address,
          gstin: newCustomerForm.gstin,
          stateCode: newCustomerForm.stateCode || profile?.stateCode || '27',
          openingBalancePaise: 0,
        }),
      }),
    onSuccess: (created) => {
      qc.setQueryData<PartyRecord[]>(['parties'], (old = []) => [...old, created]);
      qc.invalidateQueries({ queryKey: ['parties'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      setSelectedCustomer(created);
      setShowCustomerModal(false);
      setCustomerError('');
      setErrorMsg('');
      if (saveAfterCustomer) {
        saveQuickMutation.mutate(created._id);
      }
    },
    onError: (err: Error) => setCustomerError(err.message),
  });

  const handlePayAndSave = () => {
    if (!hasBillableItems || saveQuickMutation.isPending) return;
    if (needsCustomerForBalance) {
      openCustomerModal(true);
      return;
    }
    saveQuickMutation.mutate(selectedCustomer?._id);
  };

  useGlobalShortcuts({
    onFocusSearch: () => exprInputRef.current?.focus(),
    onSaveAndQr: () => {
      if (hasBillableItems && !saveQuickMutation.isPending && !printState && !showCustomerModal) {
        handlePayAndSave();
      }
    },
    onPrintBill: () => {
      if (printState) window.print();
      else if (lastSavedInvoice && !showCustomerModal) {
        setPrintState({
          invoice: lastSavedInvoice,
          format: profile?.defaultPrintFormat ?? 'THERMAL',
        });
      }
    },
    onEscape: () => {
      if (showUpiQrModal) setShowUpiQrModal(false);
      else if (showCustomerModal) setShowCustomerModal(false);
      else if (printState) setPrintState(null);
    },
  });

  const upiUri =
    paymentMode === 'UPI' && effectivePaidPaise > 0 && profile?.upiId
      ? buildUpiUri({
          upiId: profile.upiId,
          payeeName: profile.upiPayeeName || profile.tradeName,
          amountPaise: effectivePaidPaise,
          invoiceNumber: 'QUICK-SALE',
          note: 'Quick Sale Payment',
        })
      : '';

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-100 bg-white p-3.5 shadow-sm">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-red-600 text-white shadow-sm">
            <Calculator className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-lg font-extrabold tracking-tight text-neutral-900">
              Quick Sale Calculator
            </h1>
            <p className="text-xs text-neutral-500">
              Enter <span className="font-mono font-semibold text-neutral-700">10*5</span> and press <span className="font-mono font-semibold text-neutral-700">=</span> to add Item 1, Item 2 (Qty × Rate) without product names
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {selectedCustomer && !isWalkInSelected ? (
            <div className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-800">
              <UserCheck className="h-3.5 w-3.5" />
              <span>{selectedCustomer.name}</span>
              {selectedCustomer.phone && (
                <span className="font-mono text-[11px] text-emerald-700">
                  ({selectedCustomer.phone})
                </span>
              )}
              <button
                type="button"
                onClick={() => openCustomerModal(false)}
                className="ml-1 rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] hover:bg-emerald-200"
              >
                Change
              </button>
              <button
                type="button"
                onClick={() => setSelectedCustomer(null)}
                className="rounded p-0.5 text-emerald-700 hover:bg-emerald-200"
                title="Reset to Walk-in Cash Customer"
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => openCustomerModal(false)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-bold text-red-700 transition hover:bg-red-100"
              title="Default Walk-in Customer (Click to select or add customer)"
            >
              <UserCheck className="h-3.5 w-3.5" />
              Walk-in Cash Customer
            </button>
          )}

          <div className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50/30 px-2 py-1 text-xs">
            <span className="text-[10px] font-bold uppercase text-red-700">Date</span>
            <input
              type="date"
              value={invoiceDate}
              onChange={(e) => setInvoiceDate(e.target.value)}
              aria-label="Quick Sale Date"
              className="bg-transparent font-semibold text-neutral-900 outline-none"
            />
            <span className="text-red-200">|</span>
            <input
              type="time"
              value={invoiceTime}
              onChange={(e) => setInvoiceTime(e.target.value)}
              aria-label="Quick Sale Time"
              className="bg-transparent font-semibold text-neutral-900 outline-none"
            />
            <button
              type="button"
              onClick={() => {
                setInvoiceDate(getTodayLocalDate());
                setInvoiceTime(getCurrentLocalTime());
              }}
              className="ml-1 rounded bg-red-100 px-1.5 py-0.5 text-[10px] font-bold text-red-700 hover:bg-red-600 hover:text-white"
            >
              Now
            </button>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left: Calculator Screen & Keypad */}
        <div className="space-y-3 rounded-xl border border-red-200 bg-white p-4 shadow-sm lg:col-span-6">
          <div className="rounded-xl border border-red-200 bg-red-50/30 p-3.5">
            <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-red-700">
              <span>Calculator Screen (Qty × Rate or Amount)</span>
              <span>{committedItems.length} Added</span>
            </div>
            <input
              ref={exprInputRef}
              autoFocus
              type="text"
              value={expression}
              onChange={(e) => {
                const cleaned = e.target.value.replace(/[^0-9.+*\s]/g, '');
                setExpression(cleaned);
                setErrorMsg('');
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && e.ctrlKey && hasBillableItems) {
                  e.preventDefault();
                  handlePayAndSave();
                } else if (e.key === '=' || e.key === 'Enter') {
                  e.preventDefault();
                  commitScreenExpression();
                }
              }}
              placeholder="Type e.g. 1.235*120 or 3*4*12 then press ="
              className="mt-1.5 w-full rounded-lg border border-red-200 bg-white px-3 py-2.5 text-right font-mono text-lg font-bold text-neutral-900 outline-none focus:border-red-600 focus:ring-2 focus:ring-red-100"
            />
            {expression.trim() && (
              <div className="mt-1.5 flex items-center justify-between rounded-md bg-white/80 px-2.5 py-1 text-[11px] text-neutral-600">
                <span>
                  {screenParsed.items.length === 1
                    ? `On Screen: ${screenParsed.items[0].qty} × ${formatINR(screenParsed.items[0].unitPricePaise)}`
                    : screenParsed.items.length > 1
                      ? `On Screen (${screenParsed.items.length} items)`
                      : 'Keep typing qty*rate or amount...'}
                </span>
                {screenParsed.totalPaise > 0 && (
                  <span className="font-bold text-red-700 tabular-nums">
                    +{formatINR(screenParsed.totalPaise)} (press =)
                  </span>
                )}
              </div>
            )}
            <div className="mt-2.5 flex items-baseline justify-between">
              <span className="text-xs font-semibold text-neutral-500">Calculated Total</span>
              <span className="text-3xl font-extrabold tracking-tight text-red-600 tabular-nums">
                {formatINR(committedTotalPaise)}
              </span>
            </div>
          </div>

          {/* Quick Add Chips */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-bold text-neutral-500 mr-1">Quick Add:</span>
            {QUICK_AMOUNTS.map((amt) => (
              <button
                key={amt}
                type="button"
                onClick={() => addQuickChip(amt)}
                className="rounded-lg border border-red-200 bg-red-50/70 px-2.5 py-1 text-xs font-bold text-red-700 transition hover:bg-red-600 hover:text-white tabular-nums"
              >
                +₹{amt}
              </button>
            ))}
          </div>

          {/* Keypad Grid */}
          <div className="grid grid-cols-4 gap-2 text-base font-extrabold">
            {['7', '8', '9'].map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => appendToken(d)}
                className="rounded-xl border border-neutral-200 bg-white py-3.5 text-neutral-900 shadow-sm transition hover:border-red-300 hover:bg-red-50/40 active:scale-[0.98]"
              >
                {d}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setExpression((p) => p.slice(0, -1))}
              className="flex items-center justify-center rounded-xl border border-red-200 bg-red-50/60 py-3.5 text-red-700 transition hover:bg-red-100 active:scale-[0.98]"
              title="Backspace"
            >
              <Delete className="h-5 w-5" />
            </button>

            {['4', '5', '6'].map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => appendToken(d)}
                className="rounded-xl border border-neutral-200 bg-white py-3.5 text-neutral-900 shadow-sm transition hover:border-red-300 hover:bg-red-50/40 active:scale-[0.98]"
              >
                {d}
              </button>
            ))}
            <button
              type="button"
              onClick={() => appendToken('+')}
              className="rounded-xl border border-red-300 bg-red-600 py-3.5 text-xl text-white shadow-sm transition hover:bg-red-700 active:scale-[0.98]"
              title="Add Next Item (+)"
            >
              +
            </button>

            {['1', '2', '3'].map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => appendToken(d)}
                className="rounded-xl border border-neutral-200 bg-white py-3.5 text-neutral-900 shadow-sm transition hover:border-red-300 hover:bg-red-50/40 active:scale-[0.98]"
              >
                {d}
              </button>
            ))}
            <button
              type="button"
              onClick={() => appendToken('*')}
              className="rounded-xl border border-red-200 bg-red-50/70 py-3.5 text-lg text-red-700 transition hover:bg-red-100 active:scale-[0.98]"
              title="Multiply Qty × Rate (e.g. 2*150)"
            >
              ×
            </button>

            <button
              type="button"
              onClick={() => appendToken('0')}
              className="rounded-xl border border-neutral-200 bg-white py-3.5 text-neutral-900 shadow-sm transition hover:border-red-300 hover:bg-red-50/40 active:scale-[0.98]"
            >
              0
            </button>
            <button
              type="button"
              onClick={() => appendToken('00')}
              className="rounded-xl border border-neutral-200 bg-white py-3.5 text-neutral-900 shadow-sm transition hover:border-red-300 hover:bg-red-50/40 active:scale-[0.98]"
            >
              00
            </button>
            <button
              type="button"
              onClick={() => appendToken('.')}
              className="rounded-xl border border-neutral-200 bg-white py-3.5 text-neutral-900 shadow-sm transition hover:border-red-300 hover:bg-red-50/40 active:scale-[0.98]"
            >
              .
            </button>
            <button
              type="button"
              onClick={() => {
                setExpression('');
                setErrorMsg('');
                exprInputRef.current?.focus();
              }}
              className="rounded-xl border border-neutral-300 bg-neutral-100 py-3.5 text-xs font-extrabold text-neutral-700 transition hover:bg-neutral-200 active:scale-[0.98]"
              title="Clear Calculator Screen Only"
            >
              C
            </button>

            <button
              type="button"
              onClick={() => {
                setExpression('');
                setCommittedItems([]);
                setDiscountRupees('');
                setIsReceivedCustom(false);
                setReceivedRupees('');
                setSelectedCustomer(null);
                setErrorMsg('');
                exprInputRef.current?.focus();
              }}
              className="flex items-center justify-center gap-1 rounded-xl border border-neutral-300 bg-neutral-100 py-3.5 text-xs font-extrabold text-neutral-700 transition hover:bg-neutral-200 active:scale-[0.98]"
              title="Clear All (Screen & Bill Items)"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              AC
            </button>
            <button
              type="button"
              onClick={commitScreenExpression}
              className="col-span-2 flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 py-3.5 text-lg font-extrabold text-white shadow-sm transition hover:bg-emerald-700 active:scale-[0.98]"
              title="Add to Bill & Clear Screen (=)"
            >
              <Equal className="h-5 w-5" />
              <span>Add</span>
            </button>
            <button
              type="button"
              disabled={saveQuickMutation.isPending || !hasBillableItems}
              onClick={handlePayAndSave}
              className="flex items-center justify-center gap-1 rounded-xl bg-red-600 py-3.5 text-sm font-extrabold text-white shadow-sm transition hover:bg-red-700 active:scale-[0.98] disabled:opacity-50"
              title="Save Quick Sale Bill (Alt+S)"
            >
              <CheckCircle2 className="h-4 w-4" />
              <span>{saveQuickMutation.isPending ? 'Saving...' : 'Save'}</span>
            </button>
          </div>
        </div>

        {/* Right: Walk-in Item Preview, Payment Mode & Pay & Save */}
        <div className="flex flex-col justify-between space-y-4 rounded-xl border border-red-200 bg-white p-4 shadow-sm lg:col-span-6">
          <div className="space-y-3">
            <div className="flex items-center justify-between border-b border-red-100 pb-2">
              <h2 className="text-sm font-extrabold text-neutral-900">
                Bill Preview (Qty × Rate)
              </h2>
              <div className="flex items-center gap-2">
                {committedItems.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setCommittedItems([]);
                      setDiscountRupees('');
                      setIsReceivedCustom(false);
                      setReceivedRupees('');
                    }}
                    className="rounded border border-red-200 px-2 py-0.5 text-[10px] font-bold text-red-700 hover:bg-red-50"
                  >
                    Clear Items
                  </button>
                )}
                <span className="rounded bg-red-50 px-2 py-0.5 text-[11px] font-bold text-red-700">
                  {committedItems.length} Item(s)
                </span>
              </div>
            </div>

            <div className="max-h-56 overflow-y-auto rounded-lg border border-red-100">
              <table className="w-full border-collapse text-xs">
                <thead className="sticky top-0 bg-red-600 text-white">
                  <tr>
                    <th className="px-3 py-2 text-left">Item</th>
                    <th className="px-3 py-2 text-right">Qty × Rate</th>
                    <th className="px-3 py-2 text-right">Amount</th>
                    <th className="w-9 px-2 py-2"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100">
                  {committedItems.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="py-8 text-center text-neutral-400">
                        Enter <span className="font-mono font-bold text-neutral-600">10*5</span> and press <span className="font-mono font-bold text-emerald-700">=</span> to add Item 1, then <span className="font-mono font-bold text-neutral-600">40*2</span> + <span className="font-mono font-bold text-emerald-700">=</span> for Item 2
                      </td>
                    </tr>
                  ) : (
                    committedItems.map((item, idx) => (
                      <tr key={item.id} className="hover:bg-red-50/40">
                        <td className="px-3 py-2 font-bold text-neutral-900">Item {idx + 1}</td>
                        <td className="px-3 py-2 text-right font-mono text-[11px] text-neutral-600 tabular-nums">
                          {item.qty} × {formatINR(item.unitPricePaise)}
                        </td>
                        <td className="px-3 py-2 text-right font-bold text-red-700 tabular-nums">
                          {formatINR(item.amountPaise)}
                        </td>
                        <td className="px-2 py-2 text-center">
                          <button
                            type="button"
                            onClick={() => removeCommittedItem(item.id)}
                            className="rounded p-1 text-neutral-400 hover:bg-red-50 hover:text-red-600"
                            title={`Remove Item ${idx + 1}`}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {/* Total Amount -> Discount -> Total -> Received -> Balance (before Payment Mode) */}
            <div className="space-y-2 rounded-xl border border-red-200 bg-red-50/40 p-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-neutral-700">Total Amount</span>
                <span className="font-bold text-neutral-900 tabular-nums">
                  {formatINR(effectiveTotalPaise)}
                </span>
              </div>

              <div className="flex items-center justify-between gap-3 text-xs">
                <label
                  htmlFor="quick-sale-discount"
                  className="font-semibold text-neutral-700"
                >
                  Discount (₹)
                </label>
                <div className="relative w-32">
                  <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-bold text-neutral-500">
                    ₹
                  </span>
                  <input
                    id="quick-sale-discount"
                    type="number"
                    min={0}
                    step="0.01"
                    value={discountRupees}
                    onChange={(e) => {
                      setDiscountRupees(e.target.value);
                      setErrorMsg('');
                    }}
                    placeholder="0.00"
                    className="w-full rounded-lg border border-red-200 bg-white py-1.5 pl-6 pr-2.5 text-right font-mono text-xs font-bold text-neutral-900 outline-none focus:border-red-600 focus:ring-2 focus:ring-red-100"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between border-t border-red-200 pt-2">
                <span className="text-xs font-extrabold uppercase tracking-wider text-neutral-900">
                  Total
                </span>
                <span className="text-xl font-extrabold text-red-600 tabular-nums">
                  {formatINR(netTotalPaise)}
                </span>
              </div>

              <div className="flex items-center justify-between gap-2 border-t border-red-200 pt-2 text-xs">
                <label className="inline-flex cursor-pointer items-center gap-1.5 font-semibold text-neutral-700">
                  <input
                    type="checkbox"
                    checked={
                      !isReceivedCustom ||
                      (netTotalPaise > 0 && effectivePaidPaise === netTotalPaise)
                    }
                    onChange={(e) => {
                      setErrorMsg('');
                      if (e.target.checked) {
                        setIsReceivedCustom(false);
                        setReceivedRupees('');
                      } else {
                        setIsReceivedCustom(true);
                        setReceivedRupees('0');
                      }
                    }}
                    className="h-3.5 w-3.5 accent-red-600"
                  />
                  <span>Received (₹)</span>
                </label>
                <div className="relative w-32">
                  <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-bold text-neutral-500">
                    ₹
                  </span>
                  <input
                    id="quick-sale-received"
                    type="number"
                    min={0}
                    step="0.01"
                    value={
                      isReceivedCustom
                        ? receivedRupees
                        : netTotalPaise > 0
                          ? (netTotalPaise / 100).toFixed(2)
                          : ''
                    }
                    onFocus={(e) => e.target.select()}
                    onChange={(e) => {
                      setIsReceivedCustom(true);
                      setReceivedRupees(e.target.value);
                      setErrorMsg('');
                    }}
                    placeholder="0.00"
                    className="w-full rounded-lg border border-red-200 bg-white py-1.5 pl-6 pr-2.5 text-right font-mono text-xs font-bold text-neutral-900 outline-none focus:border-red-600 focus:ring-2 focus:ring-red-100"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-neutral-700">
                  {changeReturnPaise > 0 ? 'Balance / Change Return' : 'Balance Due'}
                </span>
                <div className="flex items-center gap-2">
                  {needsCustomerForBalance && (
                    <button
                      type="button"
                      onClick={() => openCustomerModal(false)}
                      className="inline-flex items-center gap-1 rounded bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800 hover:bg-amber-200"
                    >
                      <UserPlus className="h-3 w-3" />
                      Add Customer
                    </button>
                  )}
                  <span
                    className={`font-extrabold tabular-nums ${
                      balanceDuePaise > 0
                        ? 'text-red-700'
                        : changeReturnPaise > 0
                          ? 'text-emerald-700'
                          : 'text-neutral-700'
                    }`}
                  >
                    {changeReturnPaise > 0
                      ? `₹0.00 (Return ${formatINR(changeReturnPaise)})`
                      : formatINR(balanceDuePaise)}
                  </span>
                </div>
              </div>
            </div>

            {/* Payment Mode Selector */}
            <div>
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <label className="text-xs font-bold text-neutral-700">Payment Mode</label>
                {paymentMode === 'UPI' && (
                  <button
                    type="button"
                    onClick={() => setShowUpiQrModal(true)}
                    className="inline-flex items-center gap-1 rounded-full border border-red-200 bg-red-50 px-2.5 py-0.5 text-[11px] font-bold text-red-700 hover:bg-red-100"
                  >
                    <QrCode className="h-3 w-3" />
                    Show QR
                  </button>
                )}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {QUICK_MODES.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      setPaymentMode(m.id);
                      if (m.id === 'UPI') setShowUpiQrModal(true);
                    }}
                    className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                      paymentMode === m.id
                        ? 'bg-red-600 text-white shadow-sm'
                        : 'border border-red-200 bg-red-50/40 text-red-800 hover:bg-red-100'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            {upiUri && (
              <button
                type="button"
                onClick={() => setShowUpiQrModal(true)}
                className="flex w-full items-center gap-3 rounded-xl border border-red-200 bg-red-50/30 p-3 text-left transition hover:bg-red-50/70"
              >
                <div className="rounded-lg border border-red-100 bg-white p-1.5">
                  <QRCodeSVG value={upiUri} size={76} level="M" />
                </div>
                <div className="text-xs">
                  <div className="font-bold text-red-800">Scan to Pay via UPI (Tap to Enlarge)</div>
                  <div className="font-mono text-[11px] text-neutral-600">{profile?.upiId}</div>
                  <div className="mt-0.5 text-sm font-extrabold text-red-600 tabular-nums">
                    {formatINR(effectivePaidPaise)}
                  </div>
                </div>
              </button>
            )}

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

            <div>
              <label className="mb-1 block text-[11px] font-semibold text-neutral-600">
                Optional Note
              </label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Optional counter note..."
                className="w-full rounded-lg border border-red-100 px-3 py-2 text-xs outline-none focus:border-red-600"
              />
            </div>

            {errorMsg && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
                {errorMsg}
              </div>
            )}
          </div>

          <div className="border-t border-red-100 pt-3">
            <button
              type="button"
              disabled={saveQuickMutation.isPending || !hasBillableItems}
              onClick={handlePayAndSave}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-red-600 px-4 py-3 text-sm font-extrabold text-white shadow-md shadow-red-600/20 transition hover:bg-red-700 disabled:opacity-50"
            >
              <CheckCircle2 className="h-4 w-4" />
              {saveQuickMutation.isPending
                ? 'Generating Bill...'
                : balanceDuePaise > 0
                  ? `Pay & Save (${formatINR(effectivePaidPaise)} Paid • ${formatINR(balanceDuePaise)} Due)`
                  : `Pay & Save (${formatINR(effectivePaidPaise)})`}
              <kbd className="rounded bg-red-700 px-1.5 py-0.5 font-mono text-[10px]">Alt+S</kbd>
            </button>
          </div>
        </div>
      </div>

      <PrintInvoiceModal
        invoice={printState?.invoice ?? null}
        format={printState?.format ?? 'THERMAL'}
        onChangeFormat={(format) =>
          setPrintState((prev) => (prev ? { ...prev, format } : null))
        }
        onClose={() => setPrintState(null)}
      />

      {/* Select or Add Customer Popup when Balance Due > 0 */}
      <Modal
        open={showCustomerModal}
        onClose={() => {
          setShowCustomerModal(false);
          setCustomerError('');
        }}
        title="Add or Select Customer"
        subtitle={
          balanceDuePaise > 0
            ? `Balance due is ${formatINR(balanceDuePaise)} — customer details are required to record credit/due`
            : 'Attach a customer to this Quick Sale bill'
        }
        maxWidthClass="max-w-lg"
      >
        <div className="space-y-4 text-xs">
          {balanceDuePaise > 0 && (
            <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 font-semibold text-red-800">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
              <span>
                Received <span className="font-bold">{formatINR(effectivePaidPaise)}</span> out of{' '}
                <span className="font-bold">{formatINR(netTotalPaise)}</span>. Remaining balance{' '}
                <span className="font-extrabold text-red-700">{formatINR(balanceDuePaise)}</span>{' '}
                will be saved to the customer ledger.
              </span>
            </div>
          )}

          {/* Existing Customers Quick Search */}
          {allParties.some((p) => !/walk[\s-]*in/i.test(p.name)) && (
            <div className="space-y-2 rounded-xl border border-neutral-200 bg-neutral-50/70 p-3">
              <div className="flex items-center justify-between">
                <span className="font-bold text-neutral-800">Select Existing Customer</span>
                <span className="text-[10px] text-neutral-500">
                  {saveAfterCustomer ? 'Click to save bill' : 'Click to attach'}
                </span>
              </div>
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-neutral-400" />
                <input
                  type="text"
                  value={customerSearch}
                  onChange={(e) => setCustomerSearch(e.target.value)}
                  placeholder="Search customer by name or phone..."
                  className="w-full rounded-lg border border-neutral-200 bg-white py-1.5 pl-8 pr-3 text-xs outline-none focus:border-red-600"
                />
              </div>
              {selectableCustomers.length === 0 ? (
                <p className="py-1 text-[11px] text-neutral-500">
                  No matching customer found — add new customer below.
                </p>
              ) : (
                <div className="max-h-32 space-y-1 overflow-y-auto">
                  {selectableCustomers.map((c) => (
                    <button
                      key={c._id}
                      type="button"
                      onClick={() => {
                        setSelectedCustomer(c);
                        setShowCustomerModal(false);
                        setCustomerError('');
                        if (saveAfterCustomer) {
                          saveQuickMutation.mutate(c._id);
                        }
                      }}
                      className="flex w-full items-center justify-between rounded-lg border border-neutral-200 bg-white px-2.5 py-1.5 text-left transition hover:border-red-300 hover:bg-red-50/40"
                    >
                      <div>
                        <div className="font-bold text-neutral-900">{c.name}</div>
                        {c.phone && (
                          <div className="font-mono text-[10px] text-neutral-500">{c.phone}</div>
                        )}
                      </div>
                      <span className="rounded bg-red-50 px-2 py-0.5 text-[10px] font-bold text-red-700">
                        {saveAfterCustomer ? 'Select & Save' : 'Select'}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Add New Customer Form */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              createCustomerMutation.mutate();
            }}
            className="grid gap-3 rounded-xl border border-red-100 bg-white p-3 sm:grid-cols-2"
          >
            <div className="sm:col-span-2 flex items-center gap-1.5 font-extrabold text-neutral-900">
              <UserPlus className="h-4 w-4 text-red-600" />
              <span>Add New Customer</span>
            </div>

            {customerError && (
              <div className="sm:col-span-2 rounded-lg border border-red-200 bg-red-100 px-3 py-2 font-semibold text-red-800">
                {customerError}
              </div>
            )}

            <div>
              <label className="mb-1 block font-semibold">Customer Name *</label>
              <input
                required
                autoFocus
                value={newCustomerForm.name}
                onChange={(e) => setNewCustomerForm({ ...newCustomerForm, name: e.target.value })}
                placeholder="e.g. Rahul Verma"
                className="w-full rounded-lg border border-red-200 px-3 py-2 outline-none focus:border-red-600"
              />
            </div>

            <div>
              <label className="mb-1 block font-semibold">Phone</label>
              <input
                value={newCustomerForm.phone}
                onChange={(e) => setNewCustomerForm({ ...newCustomerForm, phone: e.target.value })}
                placeholder="e.g. 9876543210"
                className="w-full rounded-lg border border-red-200 px-3 py-2 outline-none focus:border-red-600"
              />
            </div>

            <div>
              <label className="mb-1 block font-semibold">Address (Optional)</label>
              <input
                value={newCustomerForm.address}
                onChange={(e) =>
                  setNewCustomerForm({ ...newCustomerForm, address: e.target.value })
                }
                placeholder="Street, City"
                className="w-full rounded-lg border border-red-200 px-3 py-2 outline-none focus:border-red-600"
              />
            </div>

            <div>
              <label className="mb-1 block font-semibold">State</label>
              <select
                value={newCustomerForm.stateCode}
                onChange={(e) =>
                  setNewCustomerForm({ ...newCustomerForm, stateCode: e.target.value })
                }
                className="w-full rounded-lg border border-red-200 px-3 py-2 outline-none focus:border-red-600"
              >
                {INDIAN_STATES.map((s) => (
                  <option key={s.code} value={s.code}>
                    {s.code} - {s.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2 flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  setShowCustomerModal(false);
                  setCustomerError('');
                }}
                className="rounded-lg border border-neutral-300 px-4 py-2 font-semibold text-neutral-700 hover:bg-neutral-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={createCustomerMutation.isPending || saveQuickMutation.isPending}
                className="rounded-lg bg-red-600 px-4 py-2 font-bold text-white hover:bg-red-700 disabled:opacity-50"
              >
                {createCustomerMutation.isPending || saveQuickMutation.isPending
                  ? 'Saving...'
                  : saveAfterCustomer
                    ? 'Save Customer & Generate Bill'
                    : 'Save & Attach Customer'}
              </button>
            </div>
          </form>
        </div>
      </Modal>

      <QuickUpiQrModal
        open={showUpiQrModal}
        onClose={() => setShowUpiQrModal(false)}
        upiId={profile?.upiId}
        payeeName={profile?.upiPayeeName}
        tradeName={profile?.tradeName}
        amountPaise={effectivePaidPaise}
        referenceLabel="QUICK-SALE"
        note={notes || 'Quick Sale Payment'}
        onConfirmAction={
          hasBillableItems
            ? () => {
                setShowUpiQrModal(false);
                handlePayAndSave();
              }
            : undefined
        }
        confirmLabel={`Pay & Save (${formatINR(effectivePaidPaise)})`}
        confirmDisabled={saveQuickMutation.isPending || !hasBillableItems}
      />
    </div>
  );
}
