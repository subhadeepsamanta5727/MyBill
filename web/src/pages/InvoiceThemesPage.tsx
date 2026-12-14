import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Palette, Printer, Receipt, Save } from 'lucide-react';
import {
  INVOICE_COLOR_PRESETS,
  type BusinessProfileDto,
  type NormalPrinterTheme,
  type PrintFormat,
  type ThermalPrinterTheme,
} from '@mybill/shared';
import { apiFetch } from '../api/client';
import { InvoicePrintDocument } from '../components/pos/InvoicePrintDocument';
import type { InvoiceRecord } from '../components/pos/UpiQrModal';
import { useAuthStore } from '../store/authStore';

const NORMAL_THEME_CARDS: {
  id: NormalPrinterTheme;
  name: string;
  desc: string;
}[] = [
  {
    id: 'CRIMSON_CLASSIC',
    name: 'Crimson Classic',
    desc: 'Signature Red & White GST tax invoice with highlighted totals and UPI QR.',
  },
  {
    id: 'EXECUTIVE_CLEAN',
    name: 'Executive Minimal',
    desc: 'Ultra-clean white & slate layout with minimal ink usage and crisp crimson total.',
  },
  {
    id: 'GST_GRID_PRO',
    name: 'GST Tally Grid',
    desc: 'Full-bordered traditional Indian tax invoice grid ideal for B2B laser printing.',
  },
];

const THERMAL_THEME_CARDS: {
  id: ThermalPrinterTheme;
  name: string;
  desc: string;
}[] = [
  {
    id: 'THERMAL_80MM_STD',
    name: '80mm Standard POS',
    desc: 'Classic 3-inch (80mm) thermal receipt with 2-line item detail, GST split, & UPI QR.',
  },
  {
    id: 'THERMAL_80MM_COMPACT',
    name: '80mm Compact Fast',
    desc: 'Single-line compact item list for fast retail checkouts and lower paper roll usage.',
  },
  {
    id: 'THERMAL_58MM_MINI',
    name: '58mm Handheld Mini',
    desc: 'Narrow 2-inch (58mm) Bluetooth / portable thermal printer roll layout.',
  },
];

export function InvoiceThemesPage() {
  const qc = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const isAdmin = user?.role === 'ADMIN';

  const [tab, setTab] = useState<PrintFormat>('A4');
  const [footerDraft, setFooterDraft] = useState('');
  const [statusMsg, setStatusMsg] = useState('');

  const { data: profile } = useQuery({
    queryKey: ['business-profile'],
    queryFn: () => apiFetch<BusinessProfileDto>('/api/business-profile'),
  });

  const { data: recentInvoices = [] } = useQuery({
    queryKey: ['invoices', 'theme-preview'],
    queryFn: () => apiFetch<InvoiceRecord[]>('/api/invoices?type=SALE'),
  });

  useEffect(() => {
    if (profile?.defaultPrintFormat) {
      setTab(profile.defaultPrintFormat);
    }
    if (profile?.invoiceFooterNote !== undefined) {
      setFooterDraft(profile.invoiceFooterNote);
    }
  }, [profile?.defaultPrintFormat, profile?.invoiceFooterNote]);

  const updatePrefMutation = useMutation({
    mutationFn: (patch: Partial<BusinessProfileDto>) =>
      apiFetch<BusinessProfileDto>('/api/business-profile/preferences', {
        method: 'PATCH',
        body: JSON.stringify(patch),
      }),
    onSuccess: (updated) => {
      qc.setQueryData(['business-profile'], updated);
      setStatusMsg('Invoice theme saved!');
      setTimeout(() => setStatusMsg(''), 2500);
    },
    onError: (err: Error) => setStatusMsg(`Error: ${err.message}`),
  });

  const sampleInvoice = useMemo<InvoiceRecord>(() => {
    if (recentInvoices.length > 0) {
      const latest = recentInvoices[0];
      return {
        ...latest,
        sellerSnapshot: {
          ...latest.sellerSnapshot,
          logoDataUrl: latest.sellerSnapshot.logoDataUrl || profile?.logoDataUrl || '',
          signatureDataUrl:
            latest.sellerSnapshot.signatureDataUrl || profile?.signatureDataUrl || '',
        },
      };
    }
    return {
      _id: 'preview',
      invoiceType: 'SALE',
      invoiceNumber: 'INV-00042',
      invoiceDate: new Date().toISOString(),
      partyId: 'preview-party',
      placeOfSupplyStateCode: profile?.stateCode ?? '27',
      isIntraState: true,
      sellerSnapshot: {
        legalName: profile?.legalName ?? 'Crimson Retail & Distributors Pvt Ltd',
        tradeName: profile?.tradeName ?? 'RedLine Mart',
        gstin: profile?.gstin ?? '27AABCC1234D1Z5',
        stateCode: profile?.stateCode ?? '27',
        address: profile?.address ?? '42 MG Road, Pune - 411001',
        phone: profile?.phone ?? '+91 98220 11223',
        upiId: profile?.upiId ?? 'redlinemart@okicici',
        upiPayeeName: profile?.upiPayeeName || profile?.tradeName || 'RedLine Mart',
        logoDataUrl: profile?.logoDataUrl ?? '',
        signatureDataUrl: profile?.signatureDataUrl ?? '',
      },
      customerSnapshot: {
        name: 'Deccan Office Supplies LLP',
        type: 'CUSTOMER',
        phone: '9823012345',
        address: '18 FC Road, Pune',
        gstin: '27AABCD4455E1Z1',
        stateCode: profile?.stateCode ?? '27',
      },
      lines: [
        {
          itemId: '1',
          itemName: 'A4 Copier Paper 75GSM Ream',
          sku: 'PAP-A4-75',
          hsnCode: '4802',
          unitUsed: 'SECONDARY',
          unitLabel: 'BOX',
          enteredQty: 2,
          conversionFactor: 5,
          baseQty: 10,
          unitPricePaise: 132500,
          baseUnitPricePaise: 26500,
          discountAppliedPaise: 0,
          taxInclusive: false,
          gstRate: 18,
          taxableValuePaise: 265000,
          cgstRate: 9,
          sgstRate: 9,
          igstRate: 0,
          cgstPaise: 23850,
          sgstPaise: 23850,
          igstPaise: 0,
          totalTaxPaise: 47700,
          lineTotalPaise: 312700,
        },
        {
          itemId: '2',
          itemName: 'Thermal Billing Roll 80mm',
          sku: 'POS-ROLL80',
          hsnCode: '4811',
          unitUsed: 'BASE',
          unitLabel: 'PCS',
          enteredQty: 5,
          conversionFactor: 1,
          baseQty: 5,
          unitPricePaise: 5500,
          baseUnitPricePaise: 5500,
          discountAppliedPaise: 0,
          taxInclusive: false,
          gstRate: 18,
          taxableValuePaise: 27500,
          cgstRate: 9,
          sgstRate: 9,
          igstRate: 0,
          cgstPaise: 2475,
          sgstPaise: 2475,
          igstPaise: 0,
          totalTaxPaise: 4950,
          lineTotalPaise: 32450,
        },
      ],
      subTotalTaxablePaise: 292500,
      totalDiscountPaise: 0,
      totalCgstPaise: 26325,
      totalSgstPaise: 26325,
      totalIgstPaise: 0,
      totalTaxPaise: 52650,
      billDiscountPaise: 5000,
      shippingPaise: 4000,
      otherChargesPaise: 0,
      beforeRoundOffPaise: 344150,
      roundOffPaise: -50,
      grandTotalPaise: 344100,
      paidPaise: 200000,
      balanceDuePaise: 144100,
      paymentStatus: 'PARTIAL',
      paymentMode: 'CASH',
      notes: '',
    };
  }, [recentInvoices, profile]);

  const activeNormalTheme = profile?.normalTheme ?? 'CRIMSON_CLASSIC';
  const activeThermalTheme = profile?.thermalTheme ?? 'THERMAL_80MM_STD';
  const activeInvoiceColor = profile?.invoiceColor ?? '#dc2626';
  const defaultPrintFormat = profile?.defaultPrintFormat ?? 'A4';
  const showQrOnPrint = profile?.showQrOnPrint ?? true;
  const showTermsOnPrint = profile?.showTermsOnPrint ?? true;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold tracking-tight text-neutral-900">
            Invoice Themes — Normal Printer &amp; Thermal Printer
          </h1>
          <p className="text-xs text-neutral-500">
            Customize A4 laser/inkjet templates and 80mm / 58mm thermal POS receipt themes with live preview
          </p>
        </div>

        <div className="flex items-center gap-2">
          {statusMsg && (
            <span className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white">
              {statusMsg}
            </span>
          )}
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3.5 py-2 text-xs font-bold text-white shadow-sm hover:bg-red-700"
          >
            <Printer className="h-4 w-4" />
            Test Print ({tab === 'A4' ? 'Normal A4' : 'Thermal'})
          </button>
        </div>
      </div>

      {/* Printer Type Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-100 bg-white p-3 shadow-sm">
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setTab('A4')}
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-bold transition ${
              tab === 'A4'
                ? 'bg-red-600 text-white shadow-sm'
                : 'bg-red-50 text-red-800 hover:bg-red-100'
            }`}
          >
            <Printer className="h-4 w-4" />
            Normal Printer (A4)
            {defaultPrintFormat === 'A4' && (
              <span className="rounded bg-white/20 px-1.5 py-0.5 text-[10px]">Default</span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setTab('THERMAL')}
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-bold transition ${
              tab === 'THERMAL'
                ? 'bg-red-600 text-white shadow-sm'
                : 'bg-red-50 text-red-800 hover:bg-red-100'
            }`}
          >
            <Receipt className="h-4 w-4" />
            Thermal Printer (80mm / 58mm)
            {defaultPrintFormat === 'THERMAL' && (
              <span className="rounded bg-white/20 px-1.5 py-0.5 text-[10px]">Default</span>
            )}
          </button>
        </div>

        {isAdmin && defaultPrintFormat !== tab && (
          <button
            type="button"
            onClick={() => updatePrefMutation.mutate({ defaultPrintFormat: tab })}
            className="rounded-lg border border-red-300 bg-red-50 px-3 py-1.5 text-xs font-bold text-red-700 hover:bg-red-600 hover:text-white transition"
          >
            Set {tab === 'A4' ? 'Normal Printer (A4)' : 'Thermal Printer'} as Default
          </button>
        )}
      </div>

      {/* Main Split: Theme Picker + Options (Left) & Live Preview (Right) */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <div className="space-y-4 xl:col-span-5">
          <div className="rounded-xl border border-red-200 bg-white p-4 shadow-sm space-y-3">
            <h2 className="text-sm font-extrabold text-neutral-900">
              {tab === 'A4' ? 'Select Normal Printer (A4) Theme' : 'Select Thermal Printer Theme'}
            </h2>

            <div className="space-y-2.5">
              {tab === 'A4'
                ? NORMAL_THEME_CARDS.map((card) => {
                    const selected = activeNormalTheme === card.id;
                    return (
                      <button
                        key={card.id}
                        type="button"
                        disabled={!isAdmin}
                        onClick={() =>
                          updatePrefMutation.mutate({ normalTheme: card.id })
                        }
                        className={`w-full rounded-xl border p-3 text-left transition ${
                          selected
                            ? 'border-red-600 bg-red-50/70 ring-1 ring-red-600'
                            : 'border-neutral-200 bg-white hover:border-red-300 hover:bg-red-50/30'
                        } disabled:opacity-70`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-extrabold text-neutral-900">
                            {card.name}
                          </span>
                          {selected && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-red-600 px-2 py-0.5 text-[10px] font-bold text-white">
                              <Check className="h-3 w-3" /> Active
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-[11px] text-neutral-600">{card.desc}</p>
                      </button>
                    );
                  })
                : THERMAL_THEME_CARDS.map((card) => {
                    const selected = activeThermalTheme === card.id;
                    return (
                      <button
                        key={card.id}
                        type="button"
                        disabled={!isAdmin}
                        onClick={() =>
                          updatePrefMutation.mutate({ thermalTheme: card.id })
                        }
                        className={`w-full rounded-xl border p-3 text-left transition ${
                          selected
                            ? 'border-red-600 bg-red-50/70 ring-1 ring-red-600'
                            : 'border-neutral-200 bg-white hover:border-red-300 hover:bg-red-50/30'
                        } disabled:opacity-70`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-extrabold text-neutral-900">
                            {card.name}
                          </span>
                          {selected && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-red-600 px-2 py-0.5 text-[10px] font-bold text-white">
                              <Check className="h-3 w-3" /> Active
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-[11px] text-neutral-600">{card.desc}</p>
                      </button>
                    );
                  })}
            </div>
          </div>

          {/* Invoice Accent Color Picker */}
          <div className="rounded-xl border border-red-200 bg-white p-4 shadow-sm space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Palette className="h-4 w-4 text-red-600" />
                <h2 className="text-sm font-extrabold text-neutral-900">Invoice Color</h2>
              </div>
              <span className="font-mono text-[11px] font-bold uppercase text-neutral-500">
                {activeInvoiceColor}
              </span>
            </div>

            <div className="grid grid-cols-4 gap-2">
              {INVOICE_COLOR_PRESETS.map((preset) => {
                const selected =
                  activeInvoiceColor.toLowerCase() === preset.hex.toLowerCase();
                return (
                  <button
                    key={preset.id}
                    type="button"
                    disabled={!isAdmin}
                    onClick={() => updatePrefMutation.mutate({ invoiceColor: preset.hex })}
                    className={`flex items-center gap-1.5 rounded-lg border px-2 py-1.5 text-left transition ${
                      selected
                        ? 'border-neutral-900 bg-neutral-50 ring-1 ring-neutral-900'
                        : 'border-neutral-200 bg-white hover:border-neutral-400'
                    } disabled:opacity-60`}
                    title={`${preset.label} (${preset.hex})`}
                  >
                    <span
                      style={{ backgroundColor: preset.hex }}
                      className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full border border-black/10 text-white"
                    >
                      {selected && <Check className="h-2.5 w-2.5" />}
                    </span>
                    <span className="truncate text-[11px] font-semibold text-neutral-800">
                      {preset.label.split(' ')[0]}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center justify-between rounded-lg border border-red-100 bg-red-50/30 px-3 py-2">
              <span className="font-semibold text-neutral-800">Custom Color</span>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  disabled={!isAdmin}
                  value={activeInvoiceColor}
                  onChange={(e) =>
                    updatePrefMutation.mutate({ invoiceColor: e.target.value })
                  }
                  aria-label="Custom invoice color"
                  className="h-7 w-10 cursor-pointer rounded border border-neutral-300 bg-white p-0.5 disabled:opacity-50"
                />
                {activeInvoiceColor.toLowerCase() !== '#dc2626' && isAdmin && (
                  <button
                    type="button"
                    onClick={() => updatePrefMutation.mutate({ invoiceColor: '#dc2626' })}
                    className="rounded border border-red-200 bg-white px-2 py-1 text-[10px] font-bold text-red-700 hover:bg-red-50"
                  >
                    Reset
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Print Display Toggles & Custom Footer */}
          <div className="rounded-xl border border-red-200 bg-white p-4 shadow-sm space-y-3 text-xs">
            <h2 className="text-sm font-extrabold text-neutral-900">Print Options</h2>

            <label className="flex items-center justify-between rounded-lg border border-red-100 bg-red-50/30 px-3 py-2 cursor-pointer">
              <span className="font-semibold text-neutral-800">Show Dynamic UPI QR on Print</span>
              <input
                type="checkbox"
                disabled={!isAdmin}
                checked={showQrOnPrint}
                onChange={(e) =>
                  updatePrefMutation.mutate({ showQrOnPrint: e.target.checked })
                }
                className="h-4 w-4 accent-red-600"
              />
            </label>

            <label className="flex items-center justify-between rounded-lg border border-red-100 bg-red-50/30 px-3 py-2 cursor-pointer">
              <span className="font-semibold text-neutral-800">
                Show Terms / Footer &amp; Signatory
              </span>
              <input
                type="checkbox"
                disabled={!isAdmin}
                checked={showTermsOnPrint}
                onChange={(e) =>
                  updatePrefMutation.mutate({ showTermsOnPrint: e.target.checked })
                }
                className="h-4 w-4 accent-red-600"
              />
            </label>

            <div>
              <label className="mb-1 block font-semibold text-neutral-700">
                Invoice Footer / Terms Text
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  disabled={!isAdmin}
                  value={footerDraft}
                  onChange={(e) => setFooterDraft(e.target.value)}
                  placeholder="Thank you for your business!"
                  className="flex-1 rounded-lg border border-red-200 px-3 py-1.5 outline-none focus:border-red-600 disabled:bg-neutral-50"
                />
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() =>
                      updatePrefMutation.mutate({ invoiceFooterNote: footerDraft })
                    }
                    className="inline-flex items-center gap-1 rounded-lg bg-red-600 px-3 py-1.5 font-bold text-white hover:bg-red-700"
                  >
                    <Save className="h-3.5 w-3.5" /> Save
                  </button>
                )}
              </div>
            </div>

            {!isAdmin && (
              <p className="text-[11px] font-medium text-red-700">
                Sign in as ADMIN to change saved invoice themes.
              </p>
            )}
          </div>
        </div>

        {/* Live Preview Pane */}
        <div className="xl:col-span-7 rounded-xl border border-red-200 bg-neutral-100 p-4 shadow-sm">
          <div className="mb-3 flex items-center justify-between text-xs no-print">
            <span className="font-bold text-neutral-700">
              Live Preview ({tab === 'A4' ? activeNormalTheme.replaceAll('_', ' ') : activeThermalTheme.replaceAll('_', ' ')})
            </span>
            <span className="text-neutral-500">
              {recentInvoices.length > 0
                ? `Using latest invoice ${sampleInvoice.invoiceNumber}`
                : 'Using sample invoice'}
            </span>
          </div>

          <div className="flex justify-center overflow-x-auto">
            <InvoicePrintDocument
              invoice={sampleInvoice}
              config={{
                format: tab,
                normalTheme: activeNormalTheme,
                thermalTheme: activeThermalTheme,
                invoiceColor: activeInvoiceColor,
                showLineGst: profile?.showLineGst ?? true,
                showQrOnPrint,
                showTermsOnPrint,
                invoiceFooterNote: footerDraft || profile?.invoiceFooterNote || '',
              }}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
