import { useState, type ReactNode } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import {
  BarChart3,
  Calculator,
  FileText,
  HelpCircle,
  IndianRupee,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  PackagePlus,
  Palette,
  Plus,
  Receipt,
  SearchCheck,
  Settings,
  ShoppingCart,
  Users,
  X,
} from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '../../api/client';
import { useGlobalShortcuts } from '../../hooks/useGlobalShortcuts';
import { useAuthStore } from '../../store/authStore';
import { usePosStore } from '../../store/posStore';
import type { BusinessProfileDto } from '@mybill/shared';

interface AppShellProps {
  children: ReactNode;
}

const NAV_GROUPS = [
  {
    title: 'Overview',
    items: [{ to: '/', label: 'Dashboard', icon: LayoutDashboard, shortcut: '' }],
  },
  {
    title: 'Billing Sections',
    items: [
      { to: '/sales', label: 'Sales', icon: ShoppingCart, shortcut: '' },
      { to: '/purchases', label: 'Purchases', icon: PackagePlus, shortcut: 'Alt+P' },
      { to: '/expenses', label: 'Expenses', icon: Receipt, shortcut: 'Alt+E' },
      { to: '/price-check', label: 'Price Check', icon: SearchCheck, shortcut: '' },
    ],
  },
  {
    title: 'Masters & Ledgers',
    items: [
      { to: '/items', label: 'Items Sheet', icon: Package, shortcut: 'Alt+I' },
      { to: '/parties', label: 'Parties Sheet', icon: Users, shortcut: 'Alt+C' },
      { to: '/invoices', label: 'All Bills Register', icon: FileText, shortcut: '' },
      { to: '/payments', label: 'Payments In / Out', icon: IndianRupee, shortcut: '' },
      { to: '/reports', label: 'Reports & GST', icon: BarChart3, shortcut: '' },
      { to: '/invoice-themes', label: 'Invoice Themes', icon: Palette, shortcut: '' },
      { to: '/settings', label: 'Business Settings', icon: Settings, shortcut: '' },
      { to: '/help', label: 'Help & Shortcuts', icon: HelpCircle, shortcut: 'F1' },
    ],
  },
];

export function AppShell({ children }: AppShellProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const navigate = useNavigate();
  const { user, logout } = useAuthStore();
  const resetCart = usePosStore((s) => s.resetCart);

  const { data: profile } = useQuery({
    queryKey: ['business-profile'],
    queryFn: () => apiFetch<BusinessProfileDto>('/api/business-profile'),
  });

  useGlobalShortcuts({
    onNewSale: () => {
      resetCart();
      navigate('/sales/new');
    },
    onOpenQuickSale: () => {
      navigate('/quick-sale');
      setMobileOpen(false);
    },
    onOpenPurchases: () => {
      resetCart();
      navigate('/purchases');
    },
    onOpenExpenses: () => navigate('/expenses'),
    onOpenItems: () => navigate('/items'),
    onOpenParties: () => navigate('/parties'),
    onOpenHelp: () => navigate('/help'),
  });

  const handleNewBill = () => {
    resetCart();
    navigate('/sales/new');
  };

  return (
    <div className="flex min-h-screen bg-[#fdfbfb] text-neutral-900">
      {/* Mobile Drawer Backdrop */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/40 lg:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Left Sidebar (White with Crimson Red Accents) */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 flex w-64 flex-col border-r border-red-100 bg-white transition-transform lg:static lg:translate-x-0 no-print ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-red-100 px-4">
          <div className="flex items-center gap-2.5">
            <img
              src="/favicon.svg"
              alt=""
              className="h-9 w-9 shrink-0 rounded-lg shadow-sm shadow-red-600/30"
            />
            <div>
              <div className="text-sm font-extrabold tracking-tight text-neutral-900">
                My<span className="text-red-600">Bill</span>
              </div>
              <div className="text-[11px] font-medium text-neutral-500 truncate max-w-[140px]">
                {profile?.tradeName ?? 'Cloud GST POS'}
              </div>
            </div>
          </div>
          <button
            type="button"
            className="rounded-md p-1 text-neutral-500 hover:bg-red-50 hover:text-red-600 lg:hidden"
            onClick={() => setMobileOpen(false)}
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-2 p-3">
          <button
            type="button"
            onClick={handleNewBill}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-red-600 px-3 py-2.5 text-sm font-semibold text-white shadow-sm shadow-red-600/20 transition hover:bg-red-700"
          >
            <Plus className="h-4 w-4" />
            New Sale Bill
            <kbd className="ml-auto rounded bg-red-700/80 px-1.5 py-0.5 text-[10px] font-mono text-red-50">
              Alt+N
            </kbd>
          </button>
          <NavLink
            to="/quick-sale"
            onClick={() => setMobileOpen(false)}
            className={({ isActive }) =>
              `flex w-full items-center gap-2 rounded-lg border px-3 py-2 text-sm font-semibold transition ${
                isActive
                  ? 'border-red-600 bg-red-50 text-red-700'
                  : 'border-red-200 bg-white text-red-700 hover:bg-red-50'
              }`
            }
          >
            <Calculator className="h-4 w-4" />
            Quick Sale
            <kbd className="ml-auto rounded border border-red-200 bg-red-50 px-1.5 py-0.5 text-[10px] font-mono text-red-600">
              Alt+Q
            </kbd>
          </NavLink>
        </div>

        <nav className="flex-1 space-y-4 overflow-y-auto px-3 py-1">
          {NAV_GROUPS.map((group) => (
            <div key={group.title} className="space-y-1">
              <div className="px-3 text-[10px] font-extrabold uppercase tracking-wider text-red-500">
                {group.title}
              </div>
              {group.items.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.to === '/'}
                    onClick={() => setMobileOpen(false)}
                    className={({ isActive }) =>
                      `flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition ${
                        isActive
                          ? 'bg-red-50 text-red-700 font-semibold border-l-4 border-red-600'
                          : 'text-neutral-700 hover:bg-red-50/60 hover:text-red-700'
                      }`
                    }
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span className="flex-1 truncate">{item.label}</span>
                    {item.shortcut && (
                      <kbd className="rounded border border-red-200 bg-white px-1.5 py-0.5 text-[10px] font-mono text-red-600">
                        {item.shortcut}
                      </kbd>
                    )}
                  </NavLink>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="border-t border-red-100 p-3">
          <div className="rounded-lg border border-red-100 bg-red-50/50 p-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-neutral-900">{user?.name}</p>
                <p className="truncate text-[11px] text-neutral-500">{user?.email}</p>
              </div>
              <span className="shrink-0 rounded bg-red-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                {user?.role}
              </span>
            </div>
            <button
              type="button"
              onClick={logout}
              className="mt-2.5 flex w-full items-center justify-center gap-1.5 rounded-md border border-red-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-red-700 transition hover:bg-red-600 hover:text-white"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign Out
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-red-100 bg-white/95 px-4 backdrop-blur no-print">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="rounded-lg p-1.5 text-neutral-600 hover:bg-red-50 hover:text-red-600 lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="hidden items-center gap-2 text-xs text-neutral-600 sm:flex">
              <span className="font-semibold text-red-700">
                {profile?.tradeName ?? 'RedLine Mart'}
              </span>
              {profile?.gstin && (
                <>
                  <span className="text-neutral-300">•</span>
                  <span className="font-mono text-[11px] text-neutral-600">
                    GSTIN: {profile.gstin}
                  </span>
                </>
              )}
              {profile?.upiId && (
                <>
                  <span className="text-neutral-300">•</span>
                  <span className="rounded-full border border-red-200 bg-red-50 px-2 py-0.5 text-[11px] font-medium text-red-700">
                    UPI: {profile.upiId}
                  </span>
                </>
              )}
            </div>
          </div>

          {/* Shortcut Strip & Help */}
          <div className="flex items-center gap-3">
            <div className="hidden items-center gap-2 text-[11px] text-neutral-500 xl:flex">
              <span className="flex items-center gap-1">
                <kbd className="rounded border border-red-200 bg-red-50 px-1.5 py-0.5 font-mono font-semibold text-red-700">
                  /
                </kbd>
                Search
              </span>
              <span className="flex items-center gap-1">
                <kbd className="rounded border border-red-200 bg-red-50 px-1.5 py-0.5 font-mono font-semibold text-red-700">
                  Alt+S
                </kbd>
                Save Bill
              </span>
              <span className="flex items-center gap-1">
                <kbd className="rounded border border-red-200 bg-red-50 px-1.5 py-0.5 font-mono font-semibold text-red-700">
                  F2
                </kbd>
                Print Bill
              </span>
              <span className="flex items-center gap-1">
                <kbd className="rounded border border-red-200 bg-red-50 px-1.5 py-0.5 font-mono font-semibold text-red-700">
                  Alt+I
                </kbd>
                Items
              </span>
              <span className="flex items-center gap-1">
                <kbd className="rounded border border-red-200 bg-red-50 px-1.5 py-0.5 font-mono font-semibold text-red-700">
                  Alt+C
                </kbd>
                Parties
              </span>
            </div>
            <button
              type="button"
              onClick={() => navigate('/price-check')}
              className="flex items-center gap-1 rounded-md border border-red-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-red-700 transition hover:bg-red-600 hover:text-white"
              title="Open Price Check"
            >
              <SearchCheck className="h-3.5 w-3.5" />
              Price Check
            </button>
            <button
              type="button"
              onClick={() => navigate('/help')}
              className="flex items-center gap-1 rounded-md border border-red-200 bg-red-50/70 px-2.5 py-1 text-[11px] font-semibold text-red-700 transition hover:bg-red-600 hover:text-white"
              title="Open Help & All Shortcuts (F1)"
            >
              <HelpCircle className="h-3.5 w-3.5" />
              Help
              <kbd className="font-mono text-[10px] opacity-80">F1</kbd>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 md:p-6">{children}</main>
      </div>
    </div>
  );
}
