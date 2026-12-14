import { create } from 'zustand';
import type { DiscountMode, GstRate, InvoiceType, PaymentMode, UnitUsed } from '@mybill/shared';

export interface CategoryRecord {
  _id: string;
  name: string;
}

export interface ItemRecord {
  _id: string;
  name: string;
  category?: string;
  sku: string;
  barcode: string;
  hsnCode: string;
  gstRate: GstRate;
  taxInclusive: boolean;
  baseUnit: string;
  secondaryUnit: string;
  conversionFactor: number;
  salePricePaise: number;
  purchasePricePaise: number;
  mrpPaise: number;
  saleDiscountPercent?: number;
  purchaseDiscountPercent?: number;
  currentStockBase: number;
  lowStockThresholdBase: number;
  isActive: boolean;
}

export interface PartyRecord {
  _id: string;
  name: string;
  type: 'CUSTOMER' | 'SUPPLIER' | 'BOTH';
  phone: string;
  email: string;
  address: string;
  gstin: string;
  stateCode: string;
  openingBalancePaise: number;
  currentBalancePaise: number;
}

export interface PosCartLine {
  uid: string;
  item: ItemRecord;
  selectedCategory?: string;
  unitUsed: UnitUsed;
  enteredQty: number;
  unitPricePaise: number;
  discountMode: DiscountMode;
  discountPaise: number;
  discountPercent: number;
  showSerialInput?: boolean;
  serialNumber?: string;
}

interface PosState {
  invoiceType: InvoiceType;
  invoiceDate: string;
  invoiceTime: string;
  partyId: string;
  placeOfSupplyStateCode: string;
  lines: PosCartLine[];
  billDiscountMode: DiscountMode;
  billDiscountPaise: number;
  billDiscountPercent: number;
  shippingPaise: number;
  otherChargesPaise: number;
  enableRoundOff: boolean;
  paymentMode: PaymentMode;
  fullReceivedChecked: boolean;
  paidPaiseOverride: number | null;
  challanNumber: string;
  notes: string;
  customerSignatureDataUrl: string;
  setInvoiceType: (type: InvoiceType) => void;
  setInvoiceDate: (date: string) => void;
  setInvoiceTime: (time: string) => void;
  resetDateTimeToNow: () => void;
  setParty: (partyId: string, stateCode?: string) => void;
  setPlaceOfSupply: (stateCode: string) => void;
  setBillDiscountMode: (mode: DiscountMode) => void;
  setBillDiscountPaise: (paise: number) => void;
  setBillDiscountPercent: (pct: number) => void;
  setShippingPaise: (paise: number) => void;
  setOtherChargesPaise: (paise: number) => void;
  setEnableRoundOff: (enabled: boolean) => void;
  setPaymentMode: (mode: PaymentMode) => void;
  setFullReceivedChecked: (checked: boolean) => void;
  setPaidPaiseOverride: (amount: number | null) => void;
  setChallanNumber: (challanNumber: string) => void;
  setNotes: (notes: string) => void;
  setCustomerSignatureDataUrl: (dataUrl: string) => void;
  addItem: (item: ItemRecord) => void;
  appendNewLine: (item: ItemRecord) => void;
  replaceLineItem: (uid: string, item: ItemRecord) => void;
  updateLine: (
    uid: string,
    patch: Partial<
      Pick<
        PosCartLine,
        | 'selectedCategory'
        | 'unitUsed'
        | 'enteredQty'
        | 'unitPricePaise'
        | 'discountMode'
        | 'discountPaise'
        | 'discountPercent'
        | 'showSerialInput'
        | 'serialNumber'
      >
    >
  ) => void;
  removeLine: (uid: string) => void;
  resetCart: (defaultPartyId?: string, defaultStateCode?: string) => void;
}

export function getTodayLocalDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getCurrentLocalTime(): string {
  const now = new Date();
  const h = String(now.getHours()).padStart(2, '0');
  const m = String(now.getMinutes()).padStart(2, '0');
  return `${h}:${m}`;
}

function defaultPriceForInvoiceType(item: ItemRecord, invoiceType: InvoiceType, unitUsed: UnitUsed): number {
  const basePrice = invoiceType === 'PURCHASE' ? item.purchasePricePaise : item.salePricePaise;
  return unitUsed === 'SECONDARY' && item.secondaryUnit
    ? Math.round(basePrice * (item.conversionFactor || 1))
    : basePrice;
}

export const usePosStore = create<PosState>((set) => ({
  invoiceType: 'SALE',
  invoiceDate: getTodayLocalDate(),
  invoiceTime: getCurrentLocalTime(),
  partyId: '',
  placeOfSupplyStateCode: '',
  lines: [],
  billDiscountMode: 'FLAT',
  billDiscountPaise: 0,
  billDiscountPercent: 0,
  shippingPaise: 0,
  otherChargesPaise: 0,
  enableRoundOff: true,
  paymentMode: 'CASH',
  fullReceivedChecked: false,
  paidPaiseOverride: null,
  challanNumber: '',
  notes: '',
  customerSignatureDataUrl: '',

  setInvoiceType: (invoiceType) =>
    set((state) => ({
      invoiceType,
      lines: state.lines.map((l) => ({
        ...l,
        unitPricePaise: defaultPriceForInvoiceType(l.item, invoiceType, l.unitUsed),
      })),
    })),

  setInvoiceDate: (invoiceDate) => set({ invoiceDate }),
  setInvoiceTime: (invoiceTime) => set({ invoiceTime }),
  resetDateTimeToNow: () =>
    set({ invoiceDate: getTodayLocalDate(), invoiceTime: getCurrentLocalTime() }),

  setParty: (partyId, stateCode) =>
    set((state) => ({
      partyId,
      placeOfSupplyStateCode: stateCode ?? state.placeOfSupplyStateCode,
    })),

  setPlaceOfSupply: (placeOfSupplyStateCode) => set({ placeOfSupplyStateCode }),
  setBillDiscountMode: (billDiscountMode) => set({ billDiscountMode }),
  setBillDiscountPaise: (billDiscountPaise) =>
    set({ billDiscountMode: 'FLAT', billDiscountPaise: Math.max(0, billDiscountPaise) }),
  setBillDiscountPercent: (billDiscountPercent) =>
    set({
      billDiscountMode: 'PERCENT',
      billDiscountPercent: Math.max(0, Math.min(100, billDiscountPercent)),
    }),
  setShippingPaise: (shippingPaise) => set({ shippingPaise: Math.max(0, shippingPaise) }),
  setOtherChargesPaise: (otherChargesPaise) =>
    set({ otherChargesPaise: Math.max(0, otherChargesPaise) }),
  setEnableRoundOff: (enableRoundOff) => set({ enableRoundOff }),
  setPaymentMode: (paymentMode) => set({ paymentMode }),
  setFullReceivedChecked: (fullReceivedChecked) =>
    set({
      fullReceivedChecked,
      paidPaiseOverride: fullReceivedChecked ? null : 0,
    }),
  setPaidPaiseOverride: (paidPaiseOverride) =>
    set({
      paidPaiseOverride,
      fullReceivedChecked: false,
    }),
  setChallanNumber: (challanNumber) => set({ challanNumber }),
  setNotes: (notes) => set({ notes }),
  setCustomerSignatureDataUrl: (customerSignatureDataUrl) =>
    set({ customerSignatureDataUrl }),

  addItem: (item) =>
    set((state) => {
      const existing = state.lines.find((l) => l.item._id === item._id && l.unitUsed === 'BASE');
      if (existing) {
        return {
          lines: state.lines.map((l) =>
            l.uid === existing.uid ? { ...l, enteredQty: l.enteredQty + 1 } : l
          ),
        };
      }
      const unitPricePaise = defaultPriceForInvoiceType(item, state.invoiceType, 'BASE');
      return {
        lines: [
          ...state.lines,
          {
            uid: `${item._id}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            item,
            selectedCategory: item.category ?? '',
            unitUsed: 'BASE',
            enteredQty: 1,
            unitPricePaise,
            discountMode: 'FLAT',
            discountPaise: 0,
            discountPercent: 0,
            showSerialInput: false,
            serialNumber: '',
          },
        ],
      };
    }),

  appendNewLine: (item) =>
    set((state) => ({
      lines: [
        ...state.lines,
        {
          uid: `${item._id}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          item,
          selectedCategory: item.category ?? '',
          unitUsed: 'BASE',
          enteredQty: 1,
          unitPricePaise: defaultPriceForInvoiceType(item, state.invoiceType, 'BASE'),
          discountMode: 'FLAT',
          discountPaise: 0,
          discountPercent: 0,
          showSerialInput: false,
          serialNumber: '',
        },
      ],
    })),

  replaceLineItem: (uid, item) =>
    set((state) => ({
      lines: state.lines.map((l) =>
        l.uid === uid
          ? {
              ...l,
              item,
              selectedCategory: item.category ?? '',
              unitUsed: 'BASE',
              unitPricePaise: defaultPriceForInvoiceType(item, state.invoiceType, 'BASE'),
              discountMode: 'FLAT',
              discountPaise: 0,
              discountPercent: 0,
              showSerialInput: false,
              serialNumber: '',
            }
          : l
      ),
    })),

  updateLine: (uid, patch) =>
    set((state) => ({
      lines: state.lines.map((l) => {
        if (l.uid !== uid) return l;
        const nextUnit = patch.unitUsed ?? l.unitUsed;
        const nextPrice =
          patch.unitUsed && patch.unitUsed !== l.unitUsed && patch.unitPricePaise === undefined
            ? defaultPriceForInvoiceType(l.item, state.invoiceType, nextUnit)
            : patch.unitPricePaise ?? l.unitPricePaise;
        return {
          ...l,
          ...patch,
          unitUsed: nextUnit,
          unitPricePaise: nextPrice,
        };
      }),
    })),

  removeLine: (uid) =>
    set((state) => ({
      lines: state.lines.filter((l) => l.uid !== uid),
    })),

  resetCart: (defaultPartyId, defaultStateCode) =>
    set((state) => ({
      invoiceType: 'SALE',
      invoiceDate: getTodayLocalDate(),
      invoiceTime: getCurrentLocalTime(),
      partyId: defaultPartyId ?? state.partyId,
      placeOfSupplyStateCode: defaultStateCode ?? state.placeOfSupplyStateCode,
      lines: [],
      billDiscountMode: 'FLAT',
      billDiscountPaise: 0,
      billDiscountPercent: 0,
      shippingPaise: 0,
      otherChargesPaise: 0,
      paymentMode: 'CASH',
      fullReceivedChecked: false,
      paidPaiseOverride: null,
      challanNumber: '',
      notes: '',
      customerSignatureDataUrl: '',
    })),
}));
