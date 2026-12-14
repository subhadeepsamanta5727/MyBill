import { HelpCircle, Keyboard, Printer, ShoppingCart, Table } from 'lucide-react';

interface ShortcutEntry {
  keys: string[];
  action: string;
  description: string;
}

interface ShortcutGroup {
  title: string;
  subtitle: string;
  icon: typeof Keyboard;
  items: ShortcutEntry[];
}

const SHORTCUT_GROUPS: ShortcutGroup[] = [
  {
    title: 'Billing & Print Shortcuts',
    subtitle: 'Fast counter billing without touching the mouse',
    icon: Printer,
    items: [
      {
        keys: ['F2'],
        action: 'Print Bill',
        description: 'Prints the active invoice preview (or re-opens the last saved bill)',
      },
      {
        keys: ['Alt', 'N'],
        action: 'New Sale Bill',
        description: 'Resets active cart and opens New Sale / POS',
      },
      {
        keys: ['Alt', 'Q'],
        action: 'Quick Sale Calculator',
        description: 'Opens Walk-in calculator billing (prints Item 1, Item 2...)',
      },
      {
        keys: ['Alt', 'S'],
        action: 'Save Bill',
        description: 'Saves Sales Invoice, Estimate, Credit Note, or Purchase Bill',
      },
      {
        keys: ['/'],
        action: 'Search Product / Barcode',
        description: 'Jumps directly to the item search box in Billing Terminal',
      },
      {
        keys: ['Esc'],
        action: 'Close / Cancel',
        description: 'Closes open invoice preview, customer modal, or dropdown list',
      },
    ],
  },
  {
    title: 'Quick Navigation',
    subtitle: 'Switch modules instantly from any screen',
    icon: Keyboard,
    items: [
      {
        keys: ['Alt', 'P'],
        action: 'Purchases',
        description: 'Open Supplier Purchases & inward stock section',
      },
      {
        keys: ['Alt', 'E'],
        action: 'Expenses',
        description: 'Open Operating Expenses tracker',
      },
      {
        keys: ['Alt', 'I'],
        action: 'Items Sheet',
        description: 'Open Master Items catalog & MRP/margin spreadsheet',
      },
      {
        keys: ['Alt', 'C'],
        action: 'Parties Sheet',
        description: 'Open Customers, Suppliers & Ledger PDF statements',
      },
      {
        keys: ['F1'],
        action: 'Help & Shortcuts',
        description: 'Open this Keyboard Shortcuts & Quick Help guide',
      },
    ],
  },
  {
    title: 'Spreadsheet Grid (Items & Parties)',
    subtitle: 'Excel-style inline editing and bulk paste',
    icon: Table,
    items: [
      {
        keys: ['Arrow Keys'],
        action: 'Move Cell',
        description: 'Navigate Up / Down / Left / Right across table cells',
      },
      {
        keys: ['Tab', 'Shift + Tab'],
        action: 'Next / Previous Cell',
        description: 'Step smoothly across editable columns',
      },
      {
        keys: ['Enter'],
        action: 'Edit / Commit Cell',
        description: 'Open cell editor or save changes inline to MongoDB',
      },
      {
        keys: ['Ctrl', 'V'],
        action: 'Paste TSV Rows',
        description: 'Bulk import or update rows copied from Excel or Google Sheets',
      },
    ],
  },
  {
    title: 'Autocomplete Suggestions (Items & Customers)',
    subtitle: 'Inside Billing Terminal product and customer search boxes',
    icon: ShoppingCart,
    items: [
      {
        keys: ['↑', '↓'],
        action: 'Browse Matches',
        description: 'Move highlight up or down through suggested items or customers',
      },
      {
        keys: ['Enter'],
        action: 'Select Match',
        description: 'Pick the highlighted item/customer (or open Add New if none matched)',
      },
      {
        keys: ['Esc'],
        action: 'Close Dropdown',
        description: 'Dismiss suggestion popup without changing selection',
      },
    ],
  },
];

const QUICK_TIPS = [
  {
    title: 'Walk-in vs Balance Credit Guard',
    body: 'Cash/full-paid sales save immediately under Walk-in Customer. If a Sales Invoice has a Balance Due (> ₹0), MyBill prompts to add customer details and opens the New Customer form.',
  },
  {
    title: 'Items MRP & Bidirectional Discount %',
    body: 'Set M.R.P + Sell Discount % or Purchase Discount % to auto-compute Sale Price, Cost Price, and Margin — or enter Sale / Cost Price manually to reverse-calculate discount percentages.',
  },
  {
    title: 'Party Ledger Date-to-Date PDF',
    body: 'In Parties Sheet → Ledger, pick any From and To date to inspect Opening Balance, movements, and Closing Balance, then click Download PDF for a formatted A4 statement.',
  },
  {
    title: 'Normal (A4) & Thermal Printer Themes',
    body: 'Configure A4 or 80mm/58mm Thermal styles under Invoice Themes, upload Business Logo & Authorized Signature in Business Settings, and print directly with F2.',
  },
];

export function HelpPage() {
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-extrabold tracking-tight text-neutral-900">
            <HelpCircle className="h-5 w-5 text-red-600" />
            Help &amp; Keyboard Shortcuts
          </h1>
          <p className="text-xs text-neutral-500">
            Complete reference of keyboard shortcuts and POS workflow guides across MyBill
          </p>
        </div>

        <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50/70 px-3 py-2 text-xs font-semibold text-red-800">
          <span>Quick Print Bill:</span>
          <kbd className="rounded border border-red-300 bg-white px-2 py-0.5 font-mono font-extrabold text-red-700 shadow-sm">
            F2
          </kbd>
        </div>
      </div>

      {/* Shortcuts Grid */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {SHORTCUT_GROUPS.map((group) => {
          const Icon = group.icon;
          return (
            <section
              key={group.title}
              className="rounded-xl border border-red-200 bg-white shadow-sm overflow-hidden"
            >
              <div className="flex items-center gap-2.5 border-b border-red-100 bg-red-50/50 px-4 py-3">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-red-600 text-white">
                  <Icon className="h-4 w-4" />
                </div>
                <div>
                  <h2 className="text-sm font-extrabold text-neutral-900">{group.title}</h2>
                  <p className="text-[11px] text-neutral-500">{group.subtitle}</p>
                </div>
              </div>

              <div className="divide-y divide-red-50">
                {group.items.map((item) => (
                  <div
                    key={`${group.title}-${item.action}`}
                    className="flex items-center justify-between gap-4 px-4 py-3 text-xs hover:bg-red-50/20"
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-neutral-900">{item.action}</div>
                      <div className="text-[11px] text-neutral-500">{item.description}</div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      {item.keys.map((key, idx) => (
                        <span key={`${key}-${idx}`} className="inline-flex items-center gap-1">
                          {idx > 0 && <span className="text-[10px] text-neutral-400">+</span>}
                          <kbd className="rounded-md border border-red-200 bg-red-50/70 px-2 py-1 font-mono text-[11px] font-bold text-red-700 shadow-sm">
                            {key}
                          </kbd>
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          );
        })}
      </div>

      {/* Feature Tips */}
      <section className="rounded-xl border border-red-200 bg-white p-4 shadow-sm">
        <h2 className="text-sm font-extrabold text-neutral-900">Quick Usage Guide</h2>
        <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
          {QUICK_TIPS.map((tip) => (
            <div
              key={tip.title}
              className="rounded-lg border border-red-100 bg-red-50/30 p-3 text-xs"
            >
              <div className="font-bold text-red-800">{tip.title}</div>
              <p className="mt-1 text-neutral-600 leading-relaxed">{tip.body}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
