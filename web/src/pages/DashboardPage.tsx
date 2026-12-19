import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  IndianRupee,
  Package,
  PackagePlus,
  Receipt,
  ShoppingCart,
  TrendingUp,
} from 'lucide-react';
import { formatINR, type BusinessProfileDto } from '@mybill/shared';
import { apiFetch } from '../api/client';
import type { InvoiceRecord } from '../components/pos/UpiQrModal';
import type { ItemRecord } from '../store/posStore';

interface DashboardData {
  todaySalesPaise: number;
  todayInvoiceCount: number;
  todayExpensesPaise: number;
  totalReceivablePaise: number;
  totalPayablePaise: number;
  lowStockCount: number;
  stockValuationPaise: number;
  recentInvoices: InvoiceRecord[];
  lowStockItems: ItemRecord[];
}

export function DashboardPage() {
  const { data, isLoading } = useQuery({
    queryKey: ['dashboard'],
    queryFn: () => apiFetch<DashboardData>('/api/reports/dashboard'),
  });
  const { data: profile } = useQuery({
    queryKey: ['business-profile'],
    queryFn: () => apiFetch<BusinessProfileDto>('/api/business-profile'),
  });
  const stockEnabled = profile?.enableStockHandling ?? true;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-neutral-900">
            Business Overview
          </h1>
          <p className="text-xs text-neutral-500">
            Live integer-paise sales, GST ledgers, receivables, and stock status
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            to="/sales/new"
            className="inline-flex items-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-xs font-bold text-white shadow-sm shadow-red-600/20 transition hover:bg-red-700"
          >
            <ShoppingCart className="h-4 w-4" />
            New Sale
          </Link>
          <Link
            to="/purchases"
            className="inline-flex items-center gap-2 rounded-lg border border-red-200 bg-white px-4 py-2 text-xs font-bold text-red-700 transition hover:bg-red-50"
          >
            <PackagePlus className="h-4 w-4" />
            New Purchase
          </Link>
          <Link
            to="/expenses"
            className="inline-flex items-center gap-2 rounded-lg border border-red-200 bg-white px-4 py-2 text-xs font-bold text-red-700 transition hover:bg-red-50"
          >
            <Receipt className="h-4 w-4" />
            Record Expense
          </Link>
          <Link
            to="/payments"
            className="inline-flex items-center gap-2 rounded-lg border border-neutral-200 bg-white px-4 py-2 text-xs font-bold text-neutral-700 transition hover:bg-neutral-50"
          >
            <IndianRupee className="h-4 w-4" />
            Payments
          </Link>
        </div>
      </div>

      {/* KPI Cards */}
      <div className={`grid grid-cols-1 gap-4 sm:grid-cols-2 ${stockEnabled ? 'xl:grid-cols-5' : 'xl:grid-cols-4'}`}>
        <div className="rounded-xl border border-red-200 bg-red-600 p-4 text-white shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-red-100">Today&apos;s Sales</span>
            <TrendingUp className="h-4 w-4 text-red-100" />
          </div>
          <div className="mt-2 text-2xl font-extrabold tabular-nums">
            {isLoading ? '—' : formatINR(data?.todaySalesPaise ?? 0)}
          </div>
          <div className="mt-1 text-[11px] text-red-100">
            {data?.todayInvoiceCount ?? 0} tax invoice(s) today
          </div>
        </div>

        <div className="rounded-xl border border-red-100 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-neutral-500">Today&apos;s Expenses</span>
            <span className="rounded-lg bg-red-50 p-1.5 text-red-600">
              <Receipt className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-2 text-2xl font-extrabold text-red-700 tabular-nums">
            {isLoading ? '—' : formatINR(data?.todayExpensesPaise ?? 0)}
          </div>
          <Link to="/expenses" className="mt-1 inline-block text-[11px] font-medium text-red-600 hover:underline">
            Open Expenses →
          </Link>
        </div>

        <div className="rounded-xl border border-red-100 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-neutral-500">To Receive (Customers)</span>
            <span className="rounded-lg bg-red-50 p-1.5 text-red-600">
              <ArrowDownLeft className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-2 text-2xl font-extrabold text-neutral-900 tabular-nums">
            {isLoading ? '—' : formatINR(data?.totalReceivablePaise ?? 0)}
          </div>
          <div className="mt-1 text-[11px] text-neutral-500">Positive party balances</div>
        </div>

        <div className="rounded-xl border border-red-100 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-neutral-500">To Pay (Suppliers)</span>
            <span className="rounded-lg bg-red-50 p-1.5 text-red-600">
              <ArrowUpRight className="h-4 w-4" />
            </span>
          </div>
          <div className="mt-2 text-2xl font-extrabold text-red-700 tabular-nums">
            {isLoading ? '—' : formatINR(data?.totalPayablePaise ?? 0)}
          </div>
          <div className="mt-1 text-[11px] text-neutral-500">Negative party balances</div>
        </div>

        {stockEnabled && (
          <div className="rounded-xl border border-red-100 bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-neutral-500">Stock Value (Cost)</span>
              <span className="rounded-lg bg-red-50 p-1.5 text-red-600">
                <Package className="h-4 w-4" />
              </span>
            </div>
            <div className="mt-2 text-2xl font-extrabold text-neutral-900 tabular-nums">
              {isLoading ? '—' : formatINR(data?.stockValuationPaise ?? 0)}
            </div>
            <div className="mt-1 text-[11px] font-medium text-red-600">
              {data?.lowStockCount ?? 0} low-stock alert(s)
            </div>
          </div>
        )}
      </div>

      {/* Two-Column Activity */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Recent Bills */}
        <div className={`${stockEnabled ? 'lg:col-span-7' : 'lg:col-span-12'} rounded-xl border border-red-100 bg-white shadow-sm overflow-hidden`}>
          <div className="flex items-center justify-between border-b border-red-100 px-4 py-3">
            <h2 className="text-sm font-bold text-neutral-900">Recent Transactions</h2>
            <Link to="/invoices" className="text-xs font-semibold text-red-600 hover:underline">
              View All
            </Link>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-red-50/60 text-red-900">
                <tr>
                  <th className="px-4 py-2.5 text-left font-semibold">Doc #</th>
                  <th className="px-4 py-2.5 text-left font-semibold">Type</th>
                  <th className="px-4 py-2.5 text-left font-semibold">Party</th>
                  <th className="px-4 py-2.5 text-right font-semibold">Amount</th>
                  <th className="px-4 py-2.5 text-center font-semibold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {(data?.recentInvoices ?? []).map((inv) => (
                  <tr key={inv._id} className="hover:bg-red-50/30">
                    <td className="px-4 py-2.5 font-mono font-semibold text-red-700">
                      {inv.invoiceNumber}
                    </td>
                    <td className="px-4 py-2.5">
                      <span className="rounded bg-neutral-100 px-1.5 py-0.5 text-[10px] font-bold text-neutral-700">
                        {inv.invoiceType}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 font-medium text-neutral-800">
                      {inv.customerSnapshot.name}
                    </td>
                    <td className="px-4 py-2.5 text-right font-bold tabular-nums">
                      {formatINR(inv.grandTotalPaise)}
                    </td>
                    <td className="px-4 py-2.5 text-center">
                      <span
                        className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          inv.paymentStatus === 'PAID'
                            ? 'bg-emerald-50 text-emerald-700'
                            : inv.paymentStatus === 'PARTIAL'
                              ? 'bg-amber-50 text-amber-700'
                              : inv.paymentStatus === 'CONVERTED'
                                ? 'bg-neutral-100 text-neutral-700'
                                : 'bg-red-50 text-red-700'
                        }`}
                      >
                        {inv.paymentStatus}
                      </span>
                    </td>
                  </tr>
                ))}
                {!isLoading && (data?.recentInvoices ?? []).length === 0 && (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-neutral-500">
                      No invoices recorded yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Low Stock Items */}
        {stockEnabled && (
          <div className="lg:col-span-5 rounded-xl border border-red-100 bg-white shadow-sm overflow-hidden">
          <div className="flex items-center justify-between border-b border-red-100 px-4 py-3">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-red-600" />
              <h2 className="text-sm font-bold text-neutral-900">Low Stock Highlights</h2>
            </div>
            <Link to="/items" className="text-xs font-semibold text-red-600 hover:underline">
              Items Sheet
            </Link>
          </div>
          <div className="divide-y divide-neutral-100">
            {(data?.lowStockItems ?? []).map((item) => (
              <div
                key={item._id}
                className="flex items-center justify-between px-4 py-2.5 hover:bg-red-50/30"
              >
                <div>
                  <div className="text-xs font-semibold text-neutral-900">{item.name}</div>
                  <div className="text-[11px] font-mono text-neutral-500">
                    SKU: {item.sku} • Threshold: {item.lowStockThresholdBase} {item.baseUnit}
                  </div>
                </div>
                <span className="rounded-lg border border-red-200 bg-red-50 px-2.5 py-1 text-xs font-extrabold text-red-700 tabular-nums">
                  {item.currentStockBase} {item.baseUnit}
                </span>
              </div>
            ))}
            {!isLoading && (data?.lowStockItems ?? []).length === 0 && (
              <div className="py-8 text-center text-xs text-neutral-500">
                All items are adequately stocked.
              </div>
            )}
          </div>
        </div>
        )}
      </div>
    </div>
  );
}
