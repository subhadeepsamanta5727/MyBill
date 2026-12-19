import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  businessProfileSchema,
  INDIAN_STATES,
  USER_ROLES,
  type BusinessProfileDto,
  type UserRole,
} from '@mybill/shared';
import { Save, Shield, UserPlus } from 'lucide-react';
import { apiFetch } from '../api/client';
import { SignaturePad } from '../components/common/SignaturePad';
import { useAuthStore } from '../store/authStore';
import { usePosStore } from '../store/posStore';

interface UserRecord {
  _id: string;
  name: string;
  email: string;
  role: UserRole;
  isActive: boolean;
}

export function SettingsPage() {
  const qc = useQueryClient();
  const currentUser = useAuthStore((s) => s.user);
  const isAdmin = currentUser?.role === 'ADMIN';
  const [statusMsg, setStatusMsg] = useState('');
  const [termsDraft, setTermsDraft] = useState('');
  const [newUser, setNewUser] = useState({
    name: '',
    email: '',
    password: '',
    role: 'CASHIER' as UserRole,
  });

  const { data: profile } = useQuery({
    queryKey: ['business-profile'],
    queryFn: () => apiFetch<BusinessProfileDto>('/api/business-profile'),
  });

  const { data: users = [] } = useQuery({
    queryKey: ['users'],
    enabled: isAdmin,
    queryFn: () => apiFetch<UserRecord[]>('/api/auth/users'),
  });

  const {
    register,
    handleSubmit,
    reset,
    watch,
    setValue,
    formState: { errors },
  } = useForm<BusinessProfileDto>({
    resolver: zodResolver(businessProfileSchema),
  });

  const logoDataUrl = watch('logoDataUrl') ?? '';
  const signatureDataUrl = watch('signatureDataUrl') ?? '';

  useEffect(() => {
    if (profile) {
      reset(profile);
      setTermsDraft(profile.invoiceFooterNote ?? '');
    }
  }, [profile, reset]);

  const saveProfileMutation = useMutation({
    mutationFn: (values: BusinessProfileDto) =>
      apiFetch<BusinessProfileDto>('/api/business-profile', {
        method: 'PUT',
        body: JSON.stringify(values),
      }),
    onSuccess: (saved) => {
      qc.invalidateQueries({ queryKey: ['business-profile'] });
      qc.invalidateQueries({ queryKey: ['parties'] });
      if (saved?.stateCode) {
        usePosStore.getState().setPlaceOfSupply(saved.stateCode);
      }
      setStatusMsg('Business & UPI settings saved!');
    },
    onError: (err: Error) => setStatusMsg(`Error: ${err.message}`),
  });

  const toggleSaleGstMutation = useMutation({
    mutationFn: (nextVal: boolean) =>
      apiFetch<BusinessProfileDto>('/api/business-profile/preferences', {
        method: 'PATCH',
        body: JSON.stringify({ enableGstOnSale: nextVal }),
      }),
    onSuccess: (updated) => {
      qc.setQueryData(['business-profile'], updated);
      setStatusMsg(
        updated.enableGstOnSale
          ? 'GST on New Sale Bill turned ON'
          : 'GST on New Sale Bill turned OFF (Non-GST Total-only bills)'
      );
    },
    onError: (err: Error) => setStatusMsg(`Error: ${err.message}`),
  });

  const toggleStockHandlingMutation = useMutation({
    mutationFn: (nextVal: boolean) =>
      apiFetch<BusinessProfileDto>('/api/business-profile/preferences', {
        method: 'PATCH',
        body: JSON.stringify({ enableStockHandling: nextVal }),
      }),
    onSuccess: (updated) => {
      qc.setQueryData(['business-profile'], updated);
      void qc.invalidateQueries({ queryKey: ['dashboard'] });
      setStatusMsg(
        updated.enableStockHandling
          ? 'Stock Handling turned ON (inventory updates on bills)'
          : 'Stock Handling turned OFF (inventory tracking paused)'
      );
    },
    onError: (err: Error) => setStatusMsg(`Error: ${err.message}`),
  });

  const toggleLineGstMutation = useMutation({
    mutationFn: (nextVal: boolean) =>
      apiFetch<BusinessProfileDto>('/api/business-profile/preferences', {
        method: 'PATCH',
        body: JSON.stringify({ showLineGst: nextVal }),
      }),
    onSuccess: (updated) => {
      qc.setQueryData(['business-profile'], updated);
      setStatusMsg(
        updated.showLineGst
          ? 'In-Line GST turned ON (shows on every line & summary)'
          : 'In-Line GST turned OFF (shows only after Subtotal)'
      );
    },
    onError: (err: Error) => setStatusMsg(`Error: ${err.message}`),
  });

  const toggleChallanNumberMutation = useMutation({
    mutationFn: (nextVal: boolean) =>
      apiFetch<BusinessProfileDto>('/api/business-profile/preferences', {
        method: 'PATCH',
        body: JSON.stringify({ showChallanNumber: nextVal }),
      }),
    onSuccess: (updated) => {
      qc.setQueryData(['business-profile'], updated);
      setStatusMsg(
        updated.showChallanNumber
          ? 'Challan Number field turned ON in Sales Invoice'
          : 'Challan Number field turned OFF in Sales Invoice'
      );
    },
    onError: (err: Error) => setStatusMsg(`Error: ${err.message}`),
  });

  const saveTermsMutation = useMutation({
    mutationFn: (payload: { invoiceFooterNote?: string; showTermsOnPrint?: boolean }) =>
      apiFetch<BusinessProfileDto>('/api/business-profile/preferences', {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }),
    onSuccess: (updated) => {
      qc.setQueryData(['business-profile'], updated);
      setTermsDraft(updated.invoiceFooterNote ?? '');
      setStatusMsg('Terms & Conditions note saved!');
    },
    onError: (err: Error) => setStatusMsg(`Error: ${err.message}`),
  });

  const createUserMutation = useMutation({
    mutationFn: () =>
      apiFetch('/api/auth/users', {
        method: 'POST',
        body: JSON.stringify(newUser),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['users'] });
      setNewUser({ name: '', email: '', password: '', role: 'CASHIER' });
      setStatusMsg('Staff account created');
    },
    onError: (err: Error) => setStatusMsg(`Error: ${err.message}`),
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold tracking-tight text-neutral-900">
            Business Profile, GST &amp; UPI QR Settings
          </h1>
          <p className="text-xs text-neutral-500">
            Configure legal identity, state code (CGST/SGST vs IGST), numbering (≤ 16 chars), and UPI VPA
          </p>
        </div>
        {statusMsg && (
          <span className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white">
            {statusMsg}
          </span>
        )}
      </div>

      {/* New Sale Bill GST On/Off Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-red-200 bg-white p-4 shadow-sm">
        <div>
          <div className="text-sm font-extrabold text-neutral-900">
            GST on New Sale Bill
          </div>
          <p className="mt-0.5 text-xs text-neutral-500">
            <span className="font-semibold text-red-700">ON:</span> Applies item GST and shows Taxable Subtotal with CGST/SGST/IGST.{' '}
            <span className="font-semibold text-neutral-700">OFF:</span> Bills without GST (0%) and hides Taxable Subtotal &amp; CGST/SGST/IGST—showing only Total.
          </p>
        </div>

        <button
          type="button"
          role="switch"
          aria-checked={profile?.enableGstOnSale ?? true}
          disabled={!isAdmin || toggleSaleGstMutation.isPending}
          onClick={() => toggleSaleGstMutation.mutate(!(profile?.enableGstOnSale ?? true))}
          className={`inline-flex items-center gap-2.5 rounded-full border px-3 py-1.5 text-xs font-extrabold transition disabled:opacity-60 ${
            (profile?.enableGstOnSale ?? true)
              ? 'border-red-600 bg-red-600 text-white shadow-sm'
              : 'border-neutral-300 bg-neutral-100 text-neutral-700'
          }`}
        >
          <span
            className={`relative inline-flex h-5 w-9 items-center rounded-full transition ${
              (profile?.enableGstOnSale ?? true) ? 'bg-red-800' : 'bg-neutral-300'
            }`}
          >
            <span
              className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition ${
                (profile?.enableGstOnSale ?? true) ? 'translate-x-4' : 'translate-x-1'
              }`}
            />
          </span>
          <span>{(profile?.enableGstOnSale ?? true) ? 'ON' : 'OFF'}</span>
        </button>
      </div>

      {/* Stock Handling On/Off Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-red-200 bg-white p-4 shadow-sm">
        <div>
          <div className="text-sm font-extrabold text-neutral-900">
            Stock Handling (Inventory Tracking)
          </div>
          <p className="mt-0.5 text-xs text-neutral-500">
            <span className="font-semibold text-red-700">ON:</span> Invoices adjust item stock &amp; StockLedger, and stock counts/alerts appear across the app.{' '}
            <span className="font-semibold text-neutral-700">OFF:</span> Bills do not alter stock, and stock counts, low-stock alerts &amp; stock valuation are hidden.
          </p>
        </div>

        <button
          type="button"
          role="switch"
          aria-checked={profile?.enableStockHandling ?? true}
          disabled={!isAdmin || toggleStockHandlingMutation.isPending}
          onClick={() =>
            toggleStockHandlingMutation.mutate(!(profile?.enableStockHandling ?? true))
          }
          className={`inline-flex items-center gap-2.5 rounded-full border px-3 py-1.5 text-xs font-extrabold transition disabled:opacity-60 ${
            (profile?.enableStockHandling ?? true)
              ? 'border-red-600 bg-red-600 text-white shadow-sm'
              : 'border-neutral-300 bg-neutral-100 text-neutral-700'
          }`}
        >
          <span
            className={`relative inline-flex h-5 w-9 items-center rounded-full transition ${
              (profile?.enableStockHandling ?? true) ? 'bg-red-800' : 'bg-neutral-300'
            }`}
          >
            <span
              className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition ${
                (profile?.enableStockHandling ?? true) ? 'translate-x-4' : 'translate-x-1'
              }`}
            />
          </span>
          <span>{(profile?.enableStockHandling ?? true) ? 'ON' : 'OFF'}</span>
        </button>
      </div>

      {/* Billing & Invoice GST Display Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-red-200 bg-white p-4 shadow-sm">
        <div>
          <div className="text-sm font-extrabold text-neutral-900">
            Show GST in Every Line Item (In-Line GST)
          </div>
          <p className="mt-0.5 text-xs text-neutral-500">
            <span className="font-semibold text-red-700">ON:</span> Shows GST column &amp; CGST/SGST/IGST breakdown on every item row.{' '}
            <span className="font-semibold text-neutral-700">OFF:</span> Hides per-line GST and displays GST only after Taxable Subtotal.
          </p>
        </div>

        <button
          type="button"
          role="switch"
          aria-checked={profile?.showLineGst ?? true}
          disabled={!isAdmin || toggleLineGstMutation.isPending}
          onClick={() => toggleLineGstMutation.mutate(!(profile?.showLineGst ?? true))}
          className={`inline-flex items-center gap-2.5 rounded-full border px-3 py-1.5 text-xs font-extrabold transition disabled:opacity-60 ${
            (profile?.showLineGst ?? true)
              ? 'border-red-600 bg-red-600 text-white shadow-sm'
              : 'border-neutral-300 bg-neutral-100 text-neutral-700'
          }`}
        >
          <span
            className={`relative inline-flex h-5 w-9 items-center rounded-full transition ${
              (profile?.showLineGst ?? true) ? 'bg-red-800' : 'bg-neutral-300'
            }`}
          >
            <span
              className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition ${
                (profile?.showLineGst ?? true) ? 'translate-x-4' : 'translate-x-1'
              }`}
            />
          </span>
          <span>{(profile?.showLineGst ?? true) ? 'ON' : 'OFF'}</span>
        </button>
      </div>

      {/* Sales Invoice Challan Number Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-red-200 bg-white p-4 shadow-sm">
        <div>
          <div className="text-sm font-extrabold text-neutral-900">
            Challan Number Field in Sales Invoice
          </div>
          <p className="mt-0.5 text-xs text-neutral-500">
            <span className="font-semibold text-red-700">ON:</span> Shows an optional Challan No. field (default blank) on Sales Invoice &amp; prints it when filled.{' '}
            <span className="font-semibold text-neutral-700">OFF:</span> Hides the Challan No. input from Sales Invoice.
          </p>
        </div>

        <button
          type="button"
          role="switch"
          aria-checked={profile?.showChallanNumber ?? true}
          disabled={!isAdmin || toggleChallanNumberMutation.isPending}
          onClick={() =>
            toggleChallanNumberMutation.mutate(!(profile?.showChallanNumber ?? true))
          }
          className={`inline-flex items-center gap-2.5 rounded-full border px-3 py-1.5 text-xs font-extrabold transition disabled:opacity-60 ${
            (profile?.showChallanNumber ?? true)
              ? 'border-red-600 bg-red-600 text-white shadow-sm'
              : 'border-neutral-300 bg-neutral-100 text-neutral-700'
          }`}
        >
          <span
            className={`relative inline-flex h-5 w-9 items-center rounded-full transition ${
              (profile?.showChallanNumber ?? true) ? 'bg-red-800' : 'bg-neutral-300'
            }`}
          >
            <span
              className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition ${
                (profile?.showChallanNumber ?? true) ? 'translate-x-4' : 'translate-x-1'
              }`}
            />
          </span>
          <span>{(profile?.showChallanNumber ?? true) ? 'ON' : 'OFF'}</span>
        </button>
      </div>

      {/* Terms & Conditions Note Settings Card */}
      <div className="space-y-3 rounded-xl border border-red-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-sm font-extrabold text-neutral-900">
              Terms &amp; Conditions Note (Invoice Footer)
            </div>
            <p className="mt-0.5 text-xs text-neutral-500">
              Printed at the bottom of Sales Invoices (A4, Thermal &amp; PDF) when enabled.
            </p>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={profile?.showTermsOnPrint ?? true}
            disabled={!isAdmin || saveTermsMutation.isPending}
            onClick={() =>
              saveTermsMutation.mutate({ showTermsOnPrint: !(profile?.showTermsOnPrint ?? true) })
            }
            className={`inline-flex items-center gap-2.5 rounded-full border px-3 py-1.5 text-xs font-extrabold transition disabled:opacity-60 ${
              (profile?.showTermsOnPrint ?? true)
                ? 'border-red-600 bg-red-600 text-white shadow-sm'
                : 'border-neutral-300 bg-neutral-100 text-neutral-700'
            }`}
          >
            <span
              className={`relative inline-flex h-5 w-9 items-center rounded-full transition ${
                (profile?.showTermsOnPrint ?? true) ? 'bg-red-800' : 'bg-neutral-300'
              }`}
            >
              <span
                className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition ${
                  (profile?.showTermsOnPrint ?? true) ? 'translate-x-4' : 'translate-x-1'
                }`}
              />
            </span>
            <span>{(profile?.showTermsOnPrint ?? true) ? 'ON' : 'OFF'}</span>
          </button>
        </div>

        <div className="space-y-2 text-xs">
          <textarea
            rows={3}
            maxLength={1000}
            disabled={!isAdmin}
            value={termsDraft}
            onChange={(e) => setTermsDraft(e.target.value)}
            placeholder="e.g. 1. Goods once sold will not be taken back. 2. Subject to local jurisdiction."
            aria-label="Terms and Conditions Note"
            className="w-full rounded-lg border border-red-200 px-3 py-2 outline-none focus:border-red-600 disabled:bg-neutral-50"
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] text-neutral-400 tabular-nums">
              {termsDraft.length} / 1000 characters
            </span>
            {isAdmin && (
              <button
                type="button"
                disabled={saveTermsMutation.isPending}
                onClick={() =>
                  saveTermsMutation.mutate({
                    invoiceFooterNote: termsDraft.trim(),
                  })
                }
                className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-red-700 disabled:opacity-50"
              >
                <Save className="h-3.5 w-3.5" />
                {saveTermsMutation.isPending ? 'Saving...' : 'Save Terms & Conditions'}
              </button>
            )}
          </div>
        </div>
      </div>

      <form
        onSubmit={handleSubmit((vals) => saveProfileMutation.mutate(vals))}
        className="rounded-xl border border-red-200 bg-white p-5 shadow-sm"
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 text-xs">
          <div>
            <label className="mb-1 block font-semibold">Legal Name *</label>
            <input
              {...register('legalName')}
              disabled={!isAdmin}
              className="w-full rounded-lg border border-red-200 px-3 py-2 outline-none focus:border-red-600 disabled:bg-neutral-50"
            />
            {errors.legalName && (
              <p className="mt-1 text-red-600">{errors.legalName.message}</p>
            )}
          </div>
          <div>
            <label className="mb-1 block font-semibold">Trade Name *</label>
            <input
              {...register('tradeName')}
              disabled={!isAdmin}
              className="w-full rounded-lg border border-red-200 px-3 py-2 outline-none focus:border-red-600 disabled:bg-neutral-50"
            />
          </div>
          <div>
            <label className="mb-1 block font-semibold">GSTIN (15 chars)</label>
            <input
              {...register('gstin')}
              disabled={!isAdmin}
              className="w-full rounded-lg border border-red-200 px-3 py-2 font-mono uppercase outline-none focus:border-red-600 disabled:bg-neutral-50"
            />
            {errors.gstin && <p className="mt-1 text-red-600">{errors.gstin.message}</p>}
          </div>
          <div>
            <label className="mb-1 block font-semibold">Seller State *</label>
            <select
              {...register('stateCode')}
              disabled={!isAdmin}
              className="w-full rounded-lg border border-red-200 px-3 py-2 outline-none focus:border-red-600 disabled:bg-neutral-50"
            >
              {INDIAN_STATES.map((s) => (
                <option key={s.code} value={s.code}>
                  {s.code} - {s.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block font-semibold">Merchant UPI ID (VPA) *</label>
            <input
              {...register('upiId')}
              disabled={!isAdmin}
              className="w-full rounded-lg border border-red-200 px-3 py-2 font-mono outline-none focus:border-red-600 disabled:bg-neutral-50"
            />
            {errors.upiId && <p className="mt-1 text-red-600">{errors.upiId.message}</p>}
          </div>
          <div>
            <label className="mb-1 block font-semibold">UPI Payee Name</label>
            <input
              {...register('upiPayeeName')}
              disabled={!isAdmin}
              className="w-full rounded-lg border border-red-200 px-3 py-2 outline-none focus:border-red-600 disabled:bg-neutral-50"
            />
          </div>
          <div>
            <label className="mb-1 block font-semibold">Phone</label>
            <input
              {...register('phone')}
              disabled={!isAdmin}
              className="w-full rounded-lg border border-red-200 px-3 py-2 outline-none focus:border-red-600 disabled:bg-neutral-50"
            />
          </div>
          <div>
            <label className="mb-1 block font-semibold">Email</label>
            <input
              {...register('email')}
              disabled={!isAdmin}
              className="w-full rounded-lg border border-red-200 px-3 py-2 outline-none focus:border-red-600 disabled:bg-neutral-50"
            />
          </div>
          <div>
            <label className="mb-1 block font-semibold">Address</label>
            <input
              {...register('address')}
              disabled={!isAdmin}
              className="w-full rounded-lg border border-red-200 px-3 py-2 outline-none focus:border-red-600 disabled:bg-neutral-50"
            />
          </div>
          <div>
            <label className="mb-1 block font-semibold">Sale Invoice Prefix</label>
            <input
              {...register('invoicePrefix')}
              disabled={!isAdmin}
              className="w-full rounded-lg border border-red-200 px-3 py-2 font-mono outline-none focus:border-red-600 disabled:bg-neutral-50"
            />
          </div>
          <div>
            <label className="mb-1 block font-semibold">Next Invoice Seq</label>
            <input
              type="number"
              {...register('nextInvoiceSeq', { valueAsNumber: true })}
              disabled={!isAdmin}
              className="w-full rounded-lg border border-red-200 px-3 py-2 font-mono outline-none focus:border-red-600 disabled:bg-neutral-50"
            />
          </div>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-4 border-t border-red-100 pt-4 sm:grid-cols-2">
          <div className="rounded-xl border border-red-100 bg-red-50/20 p-3">
            <SignaturePad
              label="Business Logo (A4 & Thermal Header)"
              value={logoDataUrl}
              disabled={!isAdmin}
              allowDraw={false}
              placeholder="Upload business logo (PNG / JPG / SVG)"
              onChange={(url) => setValue('logoDataUrl', url, { shouldDirty: true })}
            />
          </div>
          <div className="rounded-xl border border-red-100 bg-red-50/20 p-3">
            <SignaturePad
              label="Business Authorized Signature"
              value={signatureDataUrl}
              disabled={!isAdmin}
              allowDraw={true}
              placeholder="Draw or upload authorized signature"
              onChange={(url) => setValue('signatureDataUrl', url, { shouldDirty: true })}
            />
          </div>
        </div>

        <div className="mt-5 flex items-center justify-between border-t border-red-100 pt-4">
          {!isAdmin && (
            <span className="text-xs font-medium text-red-700">
              Read-only view. Sign in as ADMIN to update store profile.
            </span>
          )}
          {isAdmin && (
            <button
              type="submit"
              disabled={saveProfileMutation.isPending}
              className="ml-auto inline-flex items-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-xs font-bold text-white hover:bg-red-700"
            >
              <Save className="h-4 w-4" />
              Save Business Settings
            </button>
          )}
        </div>
      </form>

      {isAdmin && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              createUserMutation.mutate();
            }}
            className="lg:col-span-5 space-y-3 rounded-xl border border-red-200 bg-white p-4 shadow-sm text-xs"
          >
            <div className="flex items-center gap-2 text-sm font-bold text-neutral-900">
              <UserPlus className="h-4 w-4 text-red-600" />
              Add Staff Account
            </div>
            <div>
              <label className="mb-1 block font-semibold">Full Name</label>
              <input
                required
                value={newUser.name}
                onChange={(e) => setNewUser({ ...newUser, name: e.target.value })}
                className="w-full rounded-lg border border-red-200 px-3 py-2 outline-none focus:border-red-600"
              />
            </div>
            <div>
              <label className="mb-1 block font-semibold">Email</label>
              <input
                required
                type="email"
                value={newUser.email}
                onChange={(e) => setNewUser({ ...newUser, email: e.target.value })}
                className="w-full rounded-lg border border-red-200 px-3 py-2 outline-none focus:border-red-600"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block font-semibold">Password</label>
                <input
                  required
                  type="password"
                  minLength={6}
                  value={newUser.password}
                  onChange={(e) => setNewUser({ ...newUser, password: e.target.value })}
                  className="w-full rounded-lg border border-red-200 px-3 py-2 outline-none focus:border-red-600"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold">Role</label>
                <select
                  value={newUser.role}
                  onChange={(e) => setNewUser({ ...newUser, role: e.target.value as UserRole })}
                  className="w-full rounded-lg border border-red-200 px-3 py-2 outline-none focus:border-red-600"
                >
                  {USER_ROLES.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <button
              type="submit"
              className="w-full rounded-lg bg-red-600 py-2 font-bold text-white hover:bg-red-700"
            >
              Create Staff User
            </button>
          </form>

          <div className="lg:col-span-7 overflow-hidden rounded-xl border border-red-200 bg-white shadow-sm">
            <div className="flex items-center gap-2 border-b border-red-100 px-4 py-3 text-sm font-bold">
              <Shield className="h-4 w-4 text-red-600" />
              Active Role-Based Users
            </div>
            <table className="w-full text-xs">
              <thead className="bg-red-600 text-white">
                <tr>
                  <th className="px-3 py-2 text-left">Name</th>
                  <th className="px-3 py-2 text-left">Email</th>
                  <th className="px-3 py-2 text-center">Role</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200">
                {users.map((u) => (
                  <tr key={u._id}>
                    <td className="px-3 py-2 font-semibold">{u.name}</td>
                    <td className="px-3 py-2 font-mono text-neutral-600">{u.email}</td>
                    <td className="px-3 py-2 text-center">
                      <span className="rounded bg-red-50 px-2 py-0.5 font-bold text-red-700">
                        {u.role}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
