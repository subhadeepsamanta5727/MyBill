import { InvoiceListTable } from '../components/pos/InvoiceListTable';

export function InvoicesPage() {
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-extrabold tracking-tight text-neutral-900">
          All Bills Register (Sales, Purchases, Estimates &amp; Credit Notes)
        </h1>
        <p className="text-xs text-neutral-500">
          Unified register across all document types — use Sales or Purchases sections to create new bills
        </p>
      </div>
      <InvoiceListTable />
    </div>
  );
}
