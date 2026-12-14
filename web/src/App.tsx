import type { ReactNode } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { QueryClientProvider } from '@tanstack/react-query';
import { queryClient } from './api/client';
import { AppShell } from './components/layout/AppShell';
import { DashboardPage } from './pages/DashboardPage';
import { ExpensesPage } from './pages/ExpensesPage';
import { HelpPage } from './pages/HelpPage';
import { InvoiceThemesPage } from './pages/InvoiceThemesPage';
import { InvoicesPage } from './pages/InvoicesPage';
import { ItemsSheetPage } from './pages/ItemsSheetPage';
import { LoginPage } from './pages/LoginPage';
import { PartiesSheetPage } from './pages/PartiesSheetPage';
import { PaymentsPage } from './pages/PaymentsPage';
import { PriceCheckPage } from './pages/PriceCheckPage';
import { PurchasesPage } from './pages/PurchasesPage';
import { QuickSalePage } from './pages/QuickSalePage';
import { ReportsPage } from './pages/ReportsPage';
import { SalesPage } from './pages/SalesPage';
import { SettingsPage } from './pages/SettingsPage';
import { useAuthStore } from './store/authStore';

function ProtectedLayout({ children }: { children: ReactNode }) {
  const token = useAuthStore((s) => s.token);
  if (!token) {
    return <Navigate to="/login" replace />;
  }
  return <AppShell>{children}</AppShell>;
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
