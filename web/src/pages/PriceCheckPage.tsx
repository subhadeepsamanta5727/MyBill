import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  Barcode,
  CheckCircle2,
  ShoppingCart,
  Tag,
} from 'lucide-react';
import { formatINR, type BusinessProfileDto } from '@mybill/shared';
import { apiFetch } from '../api/client';
import {
  usePosStore,
  type CategoryRecord,
  type ItemRecord,
} from '../store/posStore';

export function PriceCheckPage() {
  const navigate = useNavigate();
  const addItemToBill = usePosStore((s) => s.addItem);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const [query, setQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [selectedItem, setSelectedItem] = useState<ItemRecord | null>(null);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [highlightIdx, setHighlightIdx] = useState(0);

  const { data: items = [] } = useQuery({
    queryKey: ['items'],
    queryFn: () => apiFetch<ItemRecord[]>('/api/items'),
  });

  const { data: profile } = useQuery({
    queryKey: ['business-profile'],
    queryFn: () => apiFetch<BusinessProfileDto>('/api/business-profile'),
  });
  const stockEnabled = profile?.enableStockHandling ?? true;

  const { data: categoryDocs = [] } = useQuery({
    queryKey: ['categories'],
    queryFn: () => apiFetch<CategoryRecord[]>('/api/categories'),
  });

  const availableCategories = useMemo(() => {
    const byLower = new Map<string, string>();
    categoryDocs.forEach((c) => {
      const t = c.name.trim();
      if (t) byLower.set(t.toLowerCase(), t);
    });
    items.forEach((it) => {
      const cat = (it.category ?? '').trim();
      if (cat && !byLower.has(cat.toLowerCase())) {
        byLower.set(cat.toLowerCase(), cat);
      }
    });
    return Array.from(byLower.values()).sort((a, b) => a.localeCompare(b));
  }, [categoryDocs, items]);

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((item) => {
      if (
        categoryFilter &&
        (item.category ?? '').trim().toLowerCase() !== categoryFilter.toLowerCase()
      ) {
        return false;
      }
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        (item.category ?? '').toLowerCase().includes(q) ||
        item.sku.toLowerCase().includes(q) ||
        item.barcode.toLowerCase().includes(q) ||
        item.hsnCode.toLowerCase().includes(q)
      );
    });
  }, [items, query, categoryFilter]);

  useEffect(() => {
    setHighlightIdx(0);
  }, [query, categoryFilter]);

  const dropdownMatches = useMemo(() => {
    const q = query.trim().toLowerCase();
    const effectiveQuery =
      selectedItem && q === selectedItem.name.toLowerCase() ? '' : q;
    return items
      .filter((item) => {
        if (
          categoryFilter &&
          (item.category ?? '').trim().toLowerCase() !== categoryFilter.toLowerCase()
        ) {
          return false;
        }
        if (!effectiveQuery) return true;
        return (
          item.name.toLowerCase().includes(effectiveQuery) ||
          (item.category ?? '').toLowerCase().includes(effectiveQuery) ||
          item.sku.toLowerCase().includes(effectiveQuery) ||
          item.barcode.toLowerCase().includes(effectiveQuery) ||
          item.hsnCode.toLowerCase().includes(effectiveQuery)
        );
      })
      .slice(0, 12);
  }, [items, query, categoryFilter, selectedItem]);

  const activeSpotlight =
    selectedItem ?? (query.trim().length > 0 && filteredItems.length > 0 ? filteredItems[0] : null);

  const pickItemFromDropdown = (item: ItemRecord) => {
    setSelectedItem(item);
    setQuery(item.name);
    setDropdownOpen(false);
  };

  const handleBarcodeOrEnter = () => {
    const q = query.trim().toLowerCase();
    if (!q && !dropdownOpen) return;
    const exactMatch = items.find(
      (i) => i.barcode.toLowerCase() === q || i.sku.toLowerCase() === q
    );
    const chosen = exactMatch ?? dropdownMatches[highlightIdx] ?? dropdownMatches[0] ?? filteredItems[0] ?? null;
    if (chosen) {
      pickItemFromDropdown(chosen);
      searchInputRef.current?.select();
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold tracking-tight text-neutral-900">
            Price Check &amp; Catalog Lookup
          </h1>
          <p className="text-xs text-neutral-500">
            Scan barcode or search item name / SKU / category to check sale price, MRP, GST &amp; available stock
          </p>
        </div>
      </div>

      {/* Highlighted Price Card */}
      {activeSpotlight && (
        <div className="rounded-2xl border-2 border-red-200 bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                {activeSpotlight.category && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2.5 py-0.5 text-[11px] font-bold text-red-700">
                    <Tag className="h-3 w-3" />
                    {activeSpotlight.category}
                  </span>
                )}
                <span className="rounded bg-neutral-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-neutral-700">
                  SKU: {activeSpotlight.sku}
                </span>
                {activeSpotlight.barcode && (
                  <span className="rounded bg-neutral-100 px-2 py-0.5 font-mono text-[11px] text-neutral-600">
                    Barcode: {activeSpotlight.barcode}
                  </span>
                )}
                {activeSpotlight.hsnCode && (
                  <span className="rounded bg-neutral-100 px-2 py-0.5 font-mono text-[11px] text-neutral-600">
                    HSN: {activeSpotlight.hsnCode}
                  </span>
                )}
              </div>

              <h2 className="text-2xl font-extrabold tracking-tight text-neutral-900">
                {activeSpotlight.name}
              </h2>

              <div className="flex flex-wrap items-center gap-3 text-xs text-neutral-600">
                <span>
                  GST:{' '}
                  <strong className="text-neutral-900">
                    {activeSpotlight.gstRate}%{' '}
                    {activeSpotlight.taxInclusive ? '(Inclusive)' : '(Exclusive)'}
                  </strong>
                </span>
                {stockEnabled && (
                  <>
                    <span className="text-neutral-300">•</span>
                    <span
                      className={`inline-flex items-center gap-1 font-bold ${
                        activeSpotlight.currentStockBase <= 0
                          ? 'text-red-700'
                          : activeSpotlight.currentStockBase <=
                              activeSpotlight.lowStockThresholdBase
                            ? 'text-amber-700'
                            : 'text-emerald-700'
                      }`}
                    >
                      {activeSpotlight.currentStockBase <=
                      activeSpotlight.lowStockThresholdBase ? (
                        <AlertTriangle className="h-3.5 w-3.5" />
                      ) : (
                        <CheckCircle2 className="h-3.5 w-3.5" />
                      )}
                      Stock: {activeSpotlight.currentStockBase} {activeSpotlight.baseUnit}
                    </span>
                  </>
                )}
              </div>

              <div className="mt-2 inline-flex flex-wrap items-center gap-3 rounded-lg border border-neutral-200 bg-neutral-50 px-3 py-1.5 text-xs tabular-nums">
                <span className="text-neutral-600">
                  Purchase Price:{' '}
                  <strong className="font-bold text-neutral-900">
                    {formatINR(activeSpotlight.purchasePricePaise)} / {activeSpotlight.baseUnit}
                  </strong>
                  {activeSpotlight.secondaryUnit && activeSpotlight.conversionFactor > 1 && (
                    <span className="ml-1.5 text-[11px] text-neutral-500">
                      ({formatINR(
                        Math.round(
                          activeSpotlight.purchasePricePaise * activeSpotlight.conversionFactor
                        )
                      )}{' '}
                      / {activeSpotlight.secondaryUnit})
                    </span>
                  )}
                </span>
                <span className="text-neutral-300">•</span>
                <span className="text-neutral-600">
                  Margin:{' '}
                  <strong
                    className={`font-bold ${
                      activeSpotlight.salePricePaise - activeSpotlight.purchasePricePaise >= 0
                        ? 'text-emerald-700'
                        : 'text-red-700'
                    }`}
                  >
                    {formatINR(
                      activeSpotlight.salePricePaise - activeSpotlight.purchasePricePaise,
                      true
                    )}
                  </strong>
                </span>
              </div>
            </div>

            <div className="flex flex-col items-end gap-2">
              <div className="text-right">
                <div className="text-[11px] font-bold uppercase tracking-wider text-neutral-500">
                  Sale Price ({activeSpotlight.baseUnit})
                </div>
                <div className="text-4xl font-black tracking-tight text-red-600 tabular-nums">
                  {formatINR(activeSpotlight.salePricePaise)}
                </div>
                {activeSpotlight.mrpPaise > activeSpotlight.salePricePaise && (
                  <div className="mt-0.5 flex items-center justify-end gap-2 text-xs tabular-nums">
                    <span className="text-neutral-400 line-through">
                      M.R.P. {formatINR(activeSpotlight.mrpPaise)}
                    </span>
                    <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800">
                      Save{' '}
                      {Math.round(
                        ((activeSpotlight.mrpPaise - activeSpotlight.salePricePaise) /
                          activeSpotlight.mrpPaise) *
                          100
                      )}
                      %
                    </span>
                  </div>
                )}
                {activeSpotlight.secondaryUnit && activeSpotlight.conversionFactor > 1 && (
                  <div className="mt-1 text-xs font-semibold text-neutral-700 tabular-nums">
                    1 {activeSpotlight.secondaryUnit} ({activeSpotlight.conversionFactor}{' '}
                    {activeSpotlight.baseUnit}):{' '}
                    <span className="text-red-700">
                      {formatINR(
                        Math.round(
                          activeSpotlight.salePricePaise * activeSpotlight.conversionFactor
                        )
                      )}
                    </span>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => {
                  addItemToBill(activeSpotlight);
                  navigate('/sales/new');
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-red-600 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-red-700"
              >
                <ShoppingCart className="h-3.5 w-3.5" />
                Add to Sale Bill
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Search & Category Bar */}
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-red-200 bg-white p-3.5 shadow-sm">
        <div className="relative flex-1 min-w-[240px]">
          <Barcode className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-red-600" />
          <input
            ref={searchInputRef}
            autoFocus
            type="text"
            value={query}
            onFocus={(e) => {
              setDropdownOpen(true);
              e.target.select();
            }}
            onBlur={() => {
              setTimeout(() => setDropdownOpen(false), 150);
            }}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelectedItem(null);
              setDropdownOpen(true);
            }}
            onKeyDown={(e) => {
              if (!dropdownOpen && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
                e.preventDefault();
                setDropdownOpen(true);
                return;
              }
              if (e.key === 'Escape') {
                setDropdownOpen(false);
                return;
              }
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                if (dropdownMatches.length > 0) {
                  setHighlightIdx((idx) => (idx + 1) % dropdownMatches.length);
                }
                return;
              }
              if (e.key === 'ArrowUp') {
                e.preventDefault();
                if (dropdownMatches.length > 0) {
                  setHighlightIdx(
                    (idx) => (idx - 1 + dropdownMatches.length) % dropdownMatches.length
                  );
                }
                return;
              }
              if (e.key === 'Enter') {
                e.preventDefault();
                handleBarcodeOrEnter();
              }
            }}
            placeholder="Scan barcode or type item name, SKU, category, HSN..."
            className="w-full rounded-lg border border-red-200 bg-red-50/20 py-2 pl-9 pr-3 text-sm font-medium outline-none focus:border-red-600 focus:bg-white focus:ring-2 focus:ring-red-100"
          />

          {dropdownOpen && (
            <div className="absolute left-0 right-0 top-full z-40 mt-1 max-h-72 overflow-y-auto rounded-xl border border-red-200 bg-white shadow-xl">
              {dropdownMatches.length === 0 ? (
                <div className="px-3 py-4 text-center text-xs text-neutral-500">
                  No matching items for &ldquo;{query}&rdquo;
                </div>
              ) : (
                dropdownMatches.map((item, idx) => {
                  const active = idx === highlightIdx;
                  const isLow = item.currentStockBase <= item.lowStockThresholdBase;
                  const marginPaise = item.salePricePaise - item.purchasePricePaise;
                  return (
                    <button
                      key={item._id}
                      type="button"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        pickItemFromDropdown(item);
                      }}
                      onMouseEnter={() => setHighlightIdx(idx)}
                      className={`flex w-full items-center justify-between gap-3 border-b border-red-50 px-3 py-2 text-left text-xs last:border-b-0 ${
                        active ? 'bg-red-50 text-red-900' : 'hover:bg-red-50/60'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="truncate font-bold text-neutral-900">{item.name}</div>
                        <div className="font-mono text-[10px] text-neutral-500">
                          {item.category ? `${item.category} • ` : ''}
                          {item.sku}
                          {item.barcode ? ` • ${item.barcode}` : ''} • HSN {item.hsnCode || '-'}
                        </div>
                      </div>
                      <div className="shrink-0 text-right tabular-nums">
                        <div className="flex items-center justify-end gap-2">
                          {item.mrpPaise > 0 && (
                            <span className="text-[11px] font-medium text-neutral-500">
                              MRP: {formatINR(item.mrpPaise)}
                            </span>
                          )}
                          <span className="font-extrabold text-red-700">
                            Sale: {formatINR(item.salePricePaise)}
                          </span>
                        </div>
                        <div className="text-[10px] text-neutral-600">
                          Pur: {formatINR(item.purchasePricePaise)} •{' '}
                          <span
                            className={`font-bold ${
                              marginPaise >= 0 ? 'text-emerald-700' : 'text-red-600'
                            }`}
                          >
                            Margin: {formatINR(marginPaise, true)}
                          </span>
                          {stockEnabled && (
                            <>
                              {' • '}
                              <span className={isLow ? 'font-bold text-red-600' : 'text-emerald-700'}>
                                Stock: {item.currentStockBase} {item.baseUnit}
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          )}
        </div>

        <select
          value={categoryFilter}
          onChange={(e) => {
            setCategoryFilter(e.target.value);
            setSelectedItem(null);
          }}
          aria-label="Filter by category"
          className="rounded-lg border border-red-200 bg-white px-3 py-2 text-xs font-semibold text-neutral-800 outline-none focus:border-red-600"
        >
          <option value="">All Categories</option>
          {availableCategories.map((cat) => (
            <option key={cat} value={cat}>
              {cat}
            </option>
          ))}
        </select>

        {(query || categoryFilter || selectedItem) && (
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setCategoryFilter('');
              setSelectedItem(null);
              searchInputRef.current?.focus();
            }}
            className="rounded-lg border border-red-200 bg-red-50/60 px-3 py-2 text-xs font-bold text-red-700 hover:bg-red-100"
          >
            Reset
          </button>
        )}
      </div>
    </div>
  );
}
