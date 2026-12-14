import { lazy, Suspense, type ComponentType, type ReactNode } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { QueryClientProvider } from '@tanstack/react-query';
import { queryClient } from './api/client';
import { AppShell } from './components/layout/AppShell';
import { LoginPage } from './pages/LoginPage';
import { useAuthStore } from './store/authStore';

function lazyPage<T extends Record<string, ComponentType<any>>>(
  loader: () => Promise<T>,
  exportName: keyof T
) {
  return lazy(() => loader().then((mod) => ({ default: mod[exportName] })));
}

const DashboardPage = lazyPage(() => import('./pages/DashboardPage'), 'DashboardPage');
const ExpensesPage = lazyPage(() => import('./pages/ExpensesPage'), 'ExpensesPage');
const HelpPage = lazyPage(() => import('./pages/HelpPage'), 'HelpPage');
const InvoiceThemesPage = lazyPage(() => import('./pages/InvoiceThemesPage'), 'InvoiceThemesPage');
const InvoicesPage = lazyPage(() => import('./pages/InvoicesPage'), 'InvoicesPage');
const ItemsSheetPage = lazyPage(() => import('./pages/ItemsSheetPage'), 'ItemsSheetPage');
const PartiesSheetPage = lazyPage(() => import('./pages/PartiesSheetPage'), 'PartiesSheetPage');
const PaymentsPage = lazyPage(() => import('./pages/PaymentsPage'), 'PaymentsPage');
const PriceCheckPage = lazyPage(() => import('./pages/PriceCheckPage'), 'PriceCheckPage');
const PurchasesPage = lazyPage(() => import('./pages/PurchasesPage'), 'PurchasesPage');
const QuickSalePage = lazyPage(() => import('./pages/QuickSalePage'), 'QuickSalePage');
const ReportsPage = lazyPage(() => import('./pages/ReportsPage'), 'ReportsPage');
const SalesPage = lazyPage(() => import('./pages/SalesPage'), 'SalesPage');
const SettingsPage = lazyPage(() => import('./pages/SettingsPage'), 'SettingsPage');

function PageFallback() {
  return (
    <div className="flex min-h-[240px] items-center justify-center text-sm font-medium text-slate-400">
      Loading page...
    </div>
  );
}

function ProtectedLayout({ children }: { children: ReactNode }) {
  const token = useAuthStore((s) => s.token);
  if (!token) {
    return <Navigate to="/login" replace />;
  }
  return (
    <AppShell>
      <Suspense fallback={<PageFallback />}>{children}</Suspense>
    </AppShell>
  );
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route
            path="/"
            element={
              <ProtectedLayout>
                <DashboardPage />
              </ProtectedLayout>
            }
          />
          <Route
            path="/sales"
            element={
              <ProtectedLayout>
                <SalesPage defaultView="HISTORY" />
              </ProtectedLayout>
            }
          />
          <Route
            path="/sales/new"
            element={
              <ProtectedLayout>
                <SalesPage defaultView="NEW" />
              </ProtectedLayout>
            }
          />
          <Route
            path="/quick-sale"
            element={
              <ProtectedLayout>
                <QuickSalePage />
              </ProtectedLayout>
            }
          />
          <Route
            path="/price-check"
            element={
              <ProtectedLayout>
                <PriceCheckPage />
              </ProtectedLayout>
            }
          />
          <Route
            path="/purchases"
            element={
              <ProtectedLayout>
                <PurchasesPage />
              </ProtectedLayout>
            }
          />
          <Route
            path="/expenses"
            element={
              <ProtectedLayout>
                <ExpensesPage />
              </ProtectedLayout>
            }
          />
          <Route path="/pos" element={<Navigate to="/sales/new" replace />} />
          <Route
            path="/items"
            element={
              <ProtectedLayout>
                <ItemsSheetPage />
              </ProtectedLayout>
            }
          />
          <Route
            path="/parties"
            element={
              <ProtectedLayout>
                <PartiesSheetPage />
              </ProtectedLayout>
            }
          />
          <Route
            path="/invoices"
            element={
              <ProtectedLayout>
                <InvoicesPage />
              </ProtectedLayout>
            }
          />
          <Route
            path="/payments"
            element={
              <ProtectedLayout>
                <PaymentsPage />
              </ProtectedLayout>
            }
          />
          <Route
            path="/reports"
            element={
              <ProtectedLayout>
                <ReportsPage />
              </ProtectedLayout>
            }
          />
          <Route
            path="/invoice-themes"
            element={
              <ProtectedLayout>
                <InvoiceThemesPage />
              </ProtectedLayout>
            }
          />
          <Route
            path="/settings"
            element={
              <ProtectedLayout>
                <SettingsPage />
              </ProtectedLayout>
            }
          />
          <Route
            path="/help"
            element={
              <ProtectedLayout>
                <HelpPage />
              </ProtectedLayout>
            }
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </QueryClientProvider>
  );
}

export default App;
