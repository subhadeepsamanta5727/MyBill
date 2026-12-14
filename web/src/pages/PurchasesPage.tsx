import { useState } from 'react';
import { ClipboardList, PackagePlus, Zap } from 'lucide-react';
import { BillingTerminal } from '../components/pos/BillingTerminal';
import { InvoiceListTable } from '../components/pos/InvoiceListTable';
import { QuickPurchasePanel } from '../components/pos/QuickPurchasePanel';

export function PurchasesPage() {
  const [view, setView] = useState<'NEW' | 'QUICK' | 'HISTORY'>('NEW');

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold tracking-tight text-neutral-900">
            Purchases Section
          </h1>
          <p className="text-xs text-neutral-500">
            Record supplier purchase bills to add inward stock (StockLedger) &amp; track ITC / payables
          </p>
        </div>

        <div className="flex flex-wrap rounded-xl border border-red-200 bg-white p-1 shadow-sm">
          <button
            type="button"
            onClick={() => setView('NEW')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-bold transition ${
              view === 'NEW' ? 'bg-red-600 text-white' : 'text-red-700 hover:bg-red-50'
            }`}
          >
            <PackagePlus className="h-3.5 w-3.5" />
            New Purchase Bill
          </button>
          <button
            type="button"
            onClick={() => setView('QUICK')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-bold transition ${
              view === 'QUICK' ? 'bg-red-600 text-white' : 'text-red-700 hover:bg-red-50'
            }`}
          >
            <Zap className="h-3.5 w-3.5" />
            Quick Purchase
          </button>
          <button
            type="button"
            onClick={() => setView('HISTORY')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-bold transition ${
              view === 'HISTORY' ? 'bg-red-600 text-white' : 'text-red-700 hover:bg-red-50'
            }`}
          >
            <ClipboardList className="h-3.5 w-3.5" />
            Purchase History
          </button>
        </div>
      </div>

      {view === 'NEW' ? (
        <BillingTerminal section="PURCHASE" />
      ) : view === 'QUICK' ? (
        <QuickPurchasePanel />
      ) : (
        <InvoiceListTable allowedTypes={['PURCHASE']} showTypeFilters={false} />
      )}
    </div>
  );
}
