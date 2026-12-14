import { useNavigate } from 'react-router-dom';
import { FileText, ShoppingCart } from 'lucide-react';
import { BillingTerminal } from '../components/pos/BillingTerminal';
import { InvoiceListTable } from '../components/pos/InvoiceListTable';

interface SalesPageProps {
  defaultView?: 'NEW' | 'HISTORY';
}

export function SalesPage({ defaultView = 'HISTORY' }: SalesPageProps) {
  const navigate = useNavigate();
  const view = defaultView;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold tracking-tight text-neutral-900">
            Sales Billing Section
          </h1>
          <p className="text-xs text-neutral-500">
            Create GST Sales Invoices, Estimates &amp; Credit Notes with live Dynamic UPI QR
          </p>
        </div>

        <div className="flex rounded-xl border border-red-200 bg-white p-1 shadow-sm">
          <button
            type="button"
            onClick={() => navigate('/sales')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-bold transition ${
              view === 'HISTORY' ? 'bg-red-600 text-white' : 'text-red-700 hover:bg-red-50'
            }`}
          >
            <FileText className="h-3.5 w-3.5" />
            Sale Invoices &amp; Estimates
          </button>
          <button
            type="button"
            onClick={() => navigate('/sales/new')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-bold transition ${
              view === 'NEW' ? 'bg-red-600 text-white' : 'text-red-700 hover:bg-red-50'
            }`}
          >
            <ShoppingCart className="h-3.5 w-3.5" />
            New Sale / POS
          </button>
        </div>
      </div>

      {view === 'NEW' ? (
        <BillingTerminal section="SALE" />
      ) : (
        <InvoiceListTable allowedTypes={['SALE', 'ESTIMATE', 'CREDIT_NOTE']} />
      )}
    </div>
  );
}
