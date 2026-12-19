import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type RefObject,
} from 'react';
import { createPortal } from 'react-dom';
import { Search } from 'lucide-react';
import { formatINR } from '@mybill/shared';
import type { ItemRecord } from '../../store/posStore';

interface RowItemAutocompleteProps {
  items: ItemRecord[];
  selectedItem: ItemRecord | null;
  priceField: 'salePricePaise' | 'purchasePricePaise';
  onSelect: (item: ItemRecord) => void;
  inputRef?: RefObject<HTMLInputElement>;
  placeholder?: string;
  showGstBadge?: boolean;
  showStock?: boolean;
}

export function RowItemAutocomplete({
  items,
  selectedItem,
  priceField,
  onSelect,
  inputRef: externalRef,
  placeholder = 'Search product, SKU, or scan barcode...',
  showGstBadge = true,
  showStock = true,
}: RowItemAutocompleteProps) {
  const internalRef = useRef<HTMLInputElement>(null);
  const inputElRef = externalRef ?? internalRef;

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState(selectedItem?.name ?? '');
  const [highlightIdx, setHighlightIdx] = useState(0);
  const [dropdownRect, setDropdownRect] = useState<{
    top: number;
    left: number;
    width: number;
  } | null>(null);

  useEffect(() => {
    if (!open) {
      setQuery(selectedItem?.name ?? '');
    }
  }, [selectedItem, open]);

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    // If the input text exactly equals the currently selected item's name when opened, show full catalog
    const effectiveQuery =
      selectedItem && q === selectedItem.name.toLowerCase() ? '' : q;

    const list = !effectiveQuery
      ? items
      : items.filter(
          (i) =>
            i.name.toLowerCase().includes(effectiveQuery) ||
            (i.category ?? '').toLowerCase().includes(effectiveQuery) ||
            i.sku.toLowerCase().includes(effectiveQuery) ||
            i.barcode.toLowerCase().includes(effectiveQuery) ||
            i.hsnCode.toLowerCase().includes(effectiveQuery)
        );
    return list.slice(0, 12);
  }, [items, query, selectedItem]);

  useEffect(() => {
    setHighlightIdx(0);
  }, [matches.length, query]);

  const syncPosition = () => {
    const el = inputElRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    setDropdownRect({
      top: rect.bottom + 4,
      left: rect.left,
      width: Math.max(rect.width, 360),
    });
  };

  useEffect(() => {
    if (!open) return;
    syncPosition();
    const onScrollOrResize = () => syncPosition();
    window.addEventListener('scroll', onScrollOrResize, true);
    window.addEventListener('resize', onScrollOrResize);
    return () => {
      window.removeEventListener('scroll', onScrollOrResize, true);
      window.removeEventListener('resize', onScrollOrResize);
    };
  }, [open]);

  const pickItem = (item: ItemRecord) => {
    onSelect(item);
    setOpen(false);
    setQuery(selectedItem ? item.name : '');
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (!open && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      e.preventDefault();
      setOpen(true);
      return;
    }

    if (e.key === 'Escape') {
      setOpen(false);
      setQuery(selectedItem?.name ?? '');
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (matches.length > 0) {
        setHighlightIdx((idx) => (idx + 1) % matches.length);
      }
      return;
    }

    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (matches.length > 0) {
        setHighlightIdx((idx) => (idx - 1 + matches.length) % matches.length);
      }
      return;
    }

    if (e.key === 'Enter') {
      e.preventDefault();
      const q = query.trim().toLowerCase();
      if (!q && !open) return;
      const exact = items.find(
        (i) => i.barcode.toLowerCase() === q || i.sku.toLowerCase() === q
      );
      const chosen = exact ?? matches[highlightIdx] ?? matches[0];
      if (chosen) {
        pickItem(chosen);
      }
    }
  };

  return (
    <div className="relative min-w-[230px]">
      <div className="relative flex items-center">
        <Search className="pointer-events-none absolute left-2 h-3.5 w-3.5 text-red-500" />
        <input
          ref={inputElRef}
          type="text"
          value={query}
          placeholder={placeholder}
          onFocus={(e) => {
            setOpen(true);
            syncPosition();
            e.target.select();
          }}
          onBlur={() => {
            setTimeout(() => {
              setOpen(false);
              setQuery(selectedItem?.name ?? '');
            }, 150);
          }}
          onChange={(e) => {
            setQuery(e.target.value);
            if (!open) setOpen(true);
          }}
          onKeyDown={handleKeyDown}
          className={`w-full rounded-md border py-1.5 pl-7 pr-2 text-xs outline-none transition ${
            selectedItem
              ? 'border-transparent bg-transparent font-semibold text-neutral-900 hover:border-red-200 focus:border-red-600 focus:bg-white'
              : 'border-red-200 bg-red-50/40 font-medium text-neutral-900 placeholder:text-neutral-400 focus:border-red-600 focus:bg-white focus:ring-2 focus:ring-red-100'
          }`}
        />
      </div>

      {selectedItem && (
        <div className="mt-0.5 pl-2 text-[10px] text-neutral-500">
          {selectedItem.category ? `${selectedItem.category} • ` : ''}
          {selectedItem.sku} • HSN {selectedItem.hsnCode || '-'}
          {showGstBadge && (
            <>
              {' • '}
              <span className="font-semibold text-red-700">
                {selectedItem.gstRate}% {selectedItem.taxInclusive ? 'Incl' : 'Excl'}
              </span>
            </>
          )}
        </div>
      )}

      {open &&
        dropdownRect &&
        createPortal(
          <div
            style={{
              position: 'fixed',
              top: dropdownRect.top,
              left: dropdownRect.left,
              width: dropdownRect.width,
            }}
            className="z-[70] max-h-64 overflow-y-auto rounded-xl border border-red-200 bg-white shadow-xl"
          >
            {matches.length === 0 ? (
              <div className="px-3 py-4 text-center text-xs text-neutral-500">
                No matching item found for &ldquo;{query}&rdquo;
              </div>
            ) : (
              matches.map((item, idx) => {
                const isLow = item.currentStockBase <= item.lowStockThresholdBase;
                const active = idx === highlightIdx;
                return (
                  <button
                    key={item._id}
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      pickItem(item);
                    }}
                    onMouseEnter={() => setHighlightIdx(idx)}
                    className={`flex w-full items-center justify-between gap-2 border-b border-red-50 px-3 py-2 text-left text-xs last:border-b-0 ${
                      active ? 'bg-red-50 text-red-900' : 'hover:bg-red-50/60'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="truncate font-semibold text-neutral-900">{item.name}</div>
                      <div className="font-mono text-[10px] text-neutral-500">
                        {item.category ? `${item.category} • ` : ''}
                        {item.sku} {item.barcode ? `• ${item.barcode}` : ''} • HSN{' '}
                        {item.hsnCode || '-'} • {item.gstRate}% GST
                      </div>
                    </div>
                    <div className="shrink-0 text-right">
                      <div className="font-bold text-red-700 tabular-nums">
                        {formatINR(item[priceField])}
                      </div>
                      {showStock && (
                        <div
                          className={`text-[10px] font-semibold tabular-nums ${
                            isLow ? 'text-red-600' : 'text-neutral-500'
                          }`}
                        >
                          Stock: {item.currentStockBase} {item.baseUnit}
                        </div>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>,
          document.body
        )}
    </div>
  );
}
