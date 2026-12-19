import { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import {
  AlertTriangle,
  ClipboardPaste,
  Download,
  FileSpreadsheet,
  FolderPlus,
  History,
  Plus,
  Search,
  SlidersHorizontal,
  Tag,
  Upload,
  X,
} from 'lucide-react';
import {
  BASE_UNITS,
  calcDiscountPercentFromMrpAndPrice,
  calcPriceFromMrpAndDiscount,
  clampDiscountPercent,
  formatINR,
  GST_RATES,
  paiseToRupeesInput,
  rupeesToPaise,
  SECONDARY_UNITS,
  type BusinessProfileDto,
  type GstRate,
} from '@mybill/shared';
import { apiFetch } from '../api/client';
import { paginateSlice, PaginationBar } from '../components/common/ListFilterPagination';
import { Modal } from '../components/common/Modal';
import {
  SpreadsheetGrid,
  type SpreadsheetColumnMeta,
} from '../components/grid/SpreadsheetGrid';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import type { CategoryRecord, ItemRecord } from '../store/posStore';
import {
  downloadSampleItemsCsv,
  downloadSampleItemsExcel,
  mapTabularRowsToItems,
  parseItemsUploadFileDetailed,
  type BulkImportParseResult,
  type ParsedBulkItemPayload,
} from '../utils/itemsBulkImport';

const UPLOAD_BATCH_SIZE = 50;

interface UploadProgressState {
  phase: 'PARSING' | 'UPLOADING' | 'DONE';
  processed: number;
  total: number;
  created: number;
  updated: number;
  batch: number;
  totalBatches: number;
}

interface StockLedgerRow {
  _id: string;
  refType: string;
  refNumber: string;
  baseQtyDelta: number;
  balanceAfterBase: number;
  unitCostPaise: number;
  note: string;
  createdAt: string;
}

const INITIAL_NEW_FORM = {
  name: '',
  category: '',
  sku: '',
  barcode: '',
  hsnCode: '',
  gstRate: 18 as GstRate,
  taxInclusive: false,
  baseUnit: 'PCS',
  secondaryUnit: '',
  conversionFactor: '1',
  mrpRupees: '0',
  saleDiscountPercent: '0',
  salePriceRupees: '0',
  purchaseDiscountPercent: '0',
  purchasePriceRupees: '0',
  currentStockBase: '0',
  lowStockThresholdBase: '5',
};

function getEffectiveDiscount(row: ItemRecord, kind: 'sale' | 'purchase'): number {
  const stored = kind === 'sale' ? row.saleDiscountPercent : row.purchaseDiscountPercent;
  if (stored !== undefined) return stored;
  const price = kind === 'sale' ? row.salePricePaise : row.purchasePricePaise;
  return row.mrpPaise > 0 ? calcDiscountPercentFromMrpAndPrice(row.mrpPaise, price) : 0;
}

function resolveChannelOnMrpChange(
  prevMrpPaise: number,
  nextMrpPaise: number,
  curPricePaise: number,
  curDiscountPct: number
): { pricePaise: number; discountPercent: number } {
  if (nextMrpPaise <= 0) {
    return { pricePaise: curPricePaise, discountPercent: 0 };
  }
  if (prevMrpPaise > 0 || curDiscountPct > 0 || curPricePaise === 0) {
    return {
      pricePaise: calcPriceFromMrpAndDiscount(nextMrpPaise, curDiscountPct),
      discountPercent: curDiscountPct,
    };
  }
  return {
    pricePaise: curPricePaise,
    discountPercent: calcDiscountPercentFromMrpAndPrice(nextMrpPaise, curPricePaise),
  };
}

function formatPct(pct: number): string {
  const rounded = clampDiscountPercent(pct);
  return `${Number.isInteger(rounded) ? rounded : rounded.toFixed(2)}%`;
}

export function ItemsSheetPage() {
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search, 300);
  const [categoryFilter, setCategoryFilter] = useState('');
  const [onlyLowStock, setOnlyLowStock] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(100);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [modalQuickCategory, setModalQuickCategory] = useState('');
  const [showModalNewCategory, setShowModalNewCategory] = useState(false);
  const [toast, setToast] = useState('');
  const [showAddModal, setShowAddModal] = useState(false);
  const [showCategoryModal, setShowCategoryModal] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);
  const [importFilename, setImportFilename] = useState('');
  const [importRows, setImportRows] = useState<ParsedBulkItemPayload[]>([]);
  const [importStats, setImportStats] = useState<Omit<BulkImportParseResult, 'items'> | null>(null);
  const [importError, setImportError] = useState('');
  const [uploadProgress, setUploadProgress] = useState<UploadProgressState | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [adjustItem, setAdjustItem] = useState<ItemRecord | null>(null);
  const [ledgerItem, setLedgerItem] = useState<ItemRecord | null>(null);

  // Add Item Form State
  const [newForm, setNewForm] = useState(INITIAL_NEW_FORM);

  const handleModalMrpChange = (rawMrp: string) => {
    setNewForm((prev) => {
      const prevMrpPaise = rupeesToPaise(prev.mrpRupees);
      const nextMrpPaise = Math.max(0, rupeesToPaise(rawMrp));
      const sale = resolveChannelOnMrpChange(
        prevMrpPaise,
        nextMrpPaise,
        rupeesToPaise(prev.salePriceRupees),
        clampDiscountPercent(Number(prev.saleDiscountPercent) || 0)
      );
      const pur = resolveChannelOnMrpChange(
        prevMrpPaise,
        nextMrpPaise,
        rupeesToPaise(prev.purchasePriceRupees),
        clampDiscountPercent(Number(prev.purchaseDiscountPercent) || 0)
      );
      return {
        ...prev,
        mrpRupees: rawMrp,
        saleDiscountPercent: String(sale.discountPercent),
        salePriceRupees: paiseToRupeesInput(sale.pricePaise),
        purchaseDiscountPercent: String(pur.discountPercent),
        purchasePriceRupees: paiseToRupeesInput(pur.pricePaise),
      };
    });
  };

  const handleModalDiscountChange = (channel: 'sale' | 'purchase', rawPct: string) => {
    setNewForm((prev) => {
      const mrpPaise = rupeesToPaise(prev.mrpRupees);
      const parsed = Number(rawPct);
      const next: typeof prev = {
        ...prev,
        ...(channel === 'sale'
          ? { saleDiscountPercent: rawPct }
          : { purchaseDiscountPercent: rawPct }),
      };
      if (mrpPaise > 0 && rawPct.trim() !== '' && Number.isFinite(parsed)) {
        const priceStr = paiseToRupeesInput(
          calcPriceFromMrpAndDiscount(mrpPaise, clampDiscountPercent(parsed))
        );
        if (channel === 'sale') next.salePriceRupees = priceStr;
        else next.purchasePriceRupees = priceStr;
      }
      return next;
    });
  };

  const handleModalPriceChange = (channel: 'sale' | 'purchase', rawPrice: string) => {
    setNewForm((prev) => {
      const mrpPaise = rupeesToPaise(prev.mrpRupees);
      const parsed = Number.parseFloat(rawPrice);
      const next: typeof prev = {
        ...prev,
        ...(channel === 'sale'
          ? { salePriceRupees: rawPrice }
          : { purchasePriceRupees: rawPrice }),
      };
      if (mrpPaise > 0 && rawPrice.trim() !== '' && Number.isFinite(parsed) && parsed >= 0) {
        const pctStr = String(calcDiscountPercentFromMrpAndPrice(mrpPaise, rupeesToPaise(parsed)));
        if (channel === 'sale') next.saleDiscountPercent = pctStr;
        else next.purchaseDiscountPercent = pctStr;
      }
      return next;
    });
  };

  const [adjDelta, setAdjDelta] = useState('0');
  const [adjNote, setAdjNote] = useState('');

  const { data: profile } = useQuery({
    queryKey: ['business-profile'],
    queryFn: () => apiFetch<BusinessProfileDto>('/api/business-profile'),
  });
  const stockEnabled = profile?.enableStockHandling ?? true;

  useEffect(() => {
    setPage(1);
  }, [debouncedSearch, categoryFilter, onlyLowStock]);

  const { data: items = [], isLoading } = useQuery({
    queryKey: ['items', debouncedSearch, stockEnabled ? onlyLowStock : false],
    queryFn: () =>
      apiFetch<ItemRecord[]>(
        `/api/items?search=${encodeURIComponent(debouncedSearch)}&lowStock=${stockEnabled ? onlyLowStock : false}`
      ),
  });

  const { data: categoryDocs = [] } = useQuery({
    queryKey: ['categories'],
    queryFn: () => apiFetch<CategoryRecord[]>('/api/categories'),
  });

  const { data: ledgerRows = [] } = useQuery({
    queryKey: ['item-ledger', ledgerItem?._id],
    enabled: Boolean(ledgerItem),
    queryFn: () => apiFetch<StockLedgerRow[]>(`/api/items/${ledgerItem!._id}/ledger`),
  });

  const notify = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3500);
  };

  const patchMutation = useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: Partial<ItemRecord> }) =>
      apiFetch<ItemRecord>(`/api/items/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['items'] });
      qc.invalidateQueries({ queryKey: ['categories'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      notify('Cell updated');
    },
    onError: (err: Error) => notify(`Error: ${err.message}`),
  });
  const patchMutateRef = useRef(patchMutation.mutate);
  patchMutateRef.current = patchMutation.mutate;

  const bulkPatchMutation = useMutation({
    mutationFn: (updates: Array<{ id: string; patch: Partial<ItemRecord> }>) =>
      apiFetch<{ updated: number }>('/api/items/bulk-fields', {
        method: 'PATCH',
        body: JSON.stringify({ updates }),
      }),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['items'] });
      qc.invalidateQueries({ queryKey: ['categories'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      notify(`Updated ${res.updated} item(s)`);
    },
    onError: (err: Error) => notify(`Bulk Update Error: ${err.message}`),
  });

  const createCategoryMutation = useMutation({
    mutationFn: (name: string) =>
      apiFetch<CategoryRecord>('/api/categories', {
        method: 'POST',
        body: JSON.stringify({ name }),
      }),
    onSuccess: (created) => {
      qc.invalidateQueries({ queryKey: ['categories'] });
      setNewCategoryName('');
      if (showModalNewCategory) {
        setNewForm((prev) => ({ ...prev, category: created.name }));
        setModalQuickCategory('');
        setShowModalNewCategory(false);
      }
      notify(`Category "${created.name}" added`);
    },
    onError: (err: Error) => notify(`Error: ${err.message}`),
  });

  const deleteCategoryMutation = useMutation({
    mutationFn: (id: string) =>
      apiFetch<{ deletedId: string; name: string }>(`/api/categories/${id}`, {
        method: 'DELETE',
      }),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['categories'] });
      qc.invalidateQueries({ queryKey: ['items'] });
      if (categoryFilter.toLowerCase() === res.name.toLowerCase()) {
        setCategoryFilter('');
      }
      notify(`Category "${res.name}" removed`);
    },
    onError: (err: Error) => notify(`Error: ${err.message}`),
  });

  const createMutation = useMutation({
    mutationFn: () =>
      apiFetch<ItemRecord>('/api/items', {
        method: 'POST',
        body: JSON.stringify({
          name: newForm.name,
          category: newForm.category,
          sku: newForm.sku,
          barcode: newForm.barcode,
          hsnCode: newForm.hsnCode,
          gstRate: newForm.gstRate,
          taxInclusive: newForm.taxInclusive,
          baseUnit: newForm.baseUnit,
          secondaryUnit: newForm.secondaryUnit,
          conversionFactor: Number(newForm.conversionFactor) || 1,
          mrpPaise: Math.max(0, rupeesToPaise(newForm.mrpRupees)),
          saleDiscountPercent: clampDiscountPercent(Number(newForm.saleDiscountPercent) || 0),
          salePricePaise: Math.max(0, rupeesToPaise(newForm.salePriceRupees)),
          purchaseDiscountPercent: clampDiscountPercent(
            Number(newForm.purchaseDiscountPercent) || 0
          ),
          purchasePricePaise: Math.max(0, rupeesToPaise(newForm.purchasePriceRupees)),
          currentStockBase: Number(newForm.currentStockBase) || 0,
          lowStockThresholdBase: Number(newForm.lowStockThresholdBase) || 5,
        }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['items'] });
      qc.invalidateQueries({ queryKey: ['categories'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      setShowAddModal(false);
      setNewForm(INITIAL_NEW_FORM);
      notify('Item added to catalog');
    },
    onError: (err: Error) => notify(`Error: ${err.message}`),
  });

  const adjustMutation = useMutation({
    mutationFn: () =>
      apiFetch('/api/items/adjust-stock', {
        method: 'POST',
        body: JSON.stringify({
          itemId: adjustItem!._id,
          baseQtyDelta: Number(adjDelta),
          note: adjNote,
        }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['items'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      setAdjustItem(null);
      setAdjDelta('0');
      setAdjNote('');
      notify('Stock adjustment recorded to StockLedger');
    },
    onError: (err: Error) => notify(`Error: ${err.message}`),
  });

  const bulkPasteMutation = useMutation({
    mutationFn: async (tsvRows: string[][]) => {
      const rows = mapTabularRowsToItems(tsvRows);
      if (rows.length === 0) throw new Error('No valid item rows found in pasted TSV');
      return apiFetch<{ created: number; updated: number }>('/api/items/bulk', {
        method: 'POST',
        body: JSON.stringify({ rows }),
      });
    },
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['items'] });
      qc.invalidateQueries({ queryKey: ['categories'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      notify(`Pasted: ${res.created} created, ${res.updated} updated`);
    },
    onError: (err: Error) => notify(`Paste Error: ${err.message}`),
  });

  const isImportBusy =
    uploadProgress?.phase === 'PARSING' || uploadProgress?.phase === 'UPLOADING';

  const resetImportModalState = () => {
    setImportRows([]);
    setImportStats(null);
    setImportFilename('');
    setImportError('');
    setUploadProgress(null);
  };

  const handleChunkedUpload = async (rows: ParsedBulkItemPayload[]) => {
    if (rows.length === 0 || isImportBusy) return;
    setImportError('');
    const total = rows.length;
    const totalBatches = Math.ceil(total / UPLOAD_BATCH_SIZE);
    let processed = 0;
    let totalCreated = 0;
    let totalUpdated = 0;

    setUploadProgress({
      phase: 'UPLOADING',
      processed: 0,
      total,
      created: 0,
      updated: 0,
      batch: 1,
      totalBatches,
    });

    try {
      for (let b = 0; b < totalBatches; b += 1) {
        const start = b * UPLOAD_BATCH_SIZE;
        const chunk = rows.slice(start, start + UPLOAD_BATCH_SIZE);
        setUploadProgress({
          phase: 'UPLOADING',
          processed,
          total,
          created: totalCreated,
          updated: totalUpdated,
          batch: b + 1,
          totalBatches,
        });

        const res = await apiFetch<{ created: number; updated: number }>('/api/items/bulk', {
          method: 'POST',
          body: JSON.stringify({ rows: chunk }),
        });

        processed += chunk.length;
        totalCreated += res.created;
        totalUpdated += res.updated;

        setUploadProgress({
          phase: 'UPLOADING',
          processed,
          total,
          created: totalCreated,
          updated: totalUpdated,
          batch: b + 1,
          totalBatches,
        });
      }

      setUploadProgress({
        phase: 'DONE',
        processed: total,
        total,
        created: totalCreated,
        updated: totalUpdated,
        batch: totalBatches,
        totalBatches,
      });

      await Promise.all([
        qc.invalidateQueries({ queryKey: ['items'] }),
        qc.invalidateQueries({ queryKey: ['categories'] }),
        qc.invalidateQueries({ queryKey: ['dashboard'] }),
      ]);

      setTimeout(() => {
        setShowImportModal(false);
        resetImportModalState();
        notify(`Uploaded: ${totalCreated} created, ${totalUpdated} updated`);
      }, 500);
    } catch (err) {
      if (processed > 0) {
        void qc.invalidateQueries({ queryKey: ['items'] });
        void qc.invalidateQueries({ queryKey: ['categories'] });
        void qc.invalidateQueries({ queryKey: ['dashboard'] });
      }
      setUploadProgress(null);
      const msg = err instanceof Error ? err.message : 'Bulk upload failed';
      setImportError(
        processed > 0
          ? `Uploaded ${processed}/${total} items, then stopped: ${msg}`
          : msg
      );
    }
  };

  const handleUploadFileSelected = async (file?: File) => {
    if (!file || isImportBusy) return;
    setImportError('');
    setImportStats(null);
    setImportFilename(file.name);
    setUploadProgress({
      phase: 'PARSING',
      processed: 0,
      total: 0,
      created: 0,
      updated: 0,
      batch: 0,
      totalBatches: 0,
    });
    try {
      const parsed = await parseItemsUploadFileDetailed(file);
      setUploadProgress(null);
      if (parsed.items.length === 0) {
        setImportRows([]);
        setImportStats(null);
        setImportError(
          'No valid item rows found. Ensure your sheet has a Name column (and optionally SKU, SalePrice, MRP, Stock, GST).'
        );
        return;
      }
      setImportRows(parsed.items);
      setImportStats({
        skippedRows: parsed.skippedRows,
        autoSkuCount: parsed.autoSkuCount,
        duplicateSkuCount: parsed.duplicateSkuCount,
      });
    } catch (err) {
      setUploadProgress(null);
      setImportRows([]);
      setImportStats(null);
      setImportError(err instanceof Error ? err.message : 'Failed to read file');
    }
  };

  const { availableCategories, categoryItemCounts } = useMemo(() => {
    const counts = new Map<string, number>();
    const byLower = new Map<string, string>();
    categoryDocs.forEach((c) => {
      const trimmed = c.name.trim();
      if (trimmed) byLower.set(trimmed.toLowerCase(), trimmed);
    });
    items.forEach((it) => {
      const cat = (it.category ?? '').trim();
      if (!cat) return;
      const canonical = byLower.get(cat.toLowerCase()) ?? cat;
      if (!byLower.has(cat.toLowerCase())) {
        byLower.set(cat.toLowerCase(), canonical);
      }
      counts.set(canonical, (counts.get(canonical) ?? 0) + 1);
    });
    return {
      availableCategories: Array.from(byLower.values()).sort((a, b) => a.localeCompare(b)),
      categoryItemCounts: counts,
    };
  }, [categoryDocs, items]);

  const filteredItems = useMemo(() => {
    if (!categoryFilter) return items;
    return items.filter(
      (it) => (it.category ?? '').trim().toLowerCase() === categoryFilter.toLowerCase()
    );
  }, [items, categoryFilter]);

  const { items: pagedItems, safePage } = useMemo(
    () => paginateSlice(filteredItems, page, pageSize),
    [filteredItems, page, pageSize]
  );

  const columns = useMemo<ColumnDef<ItemRecord, unknown>[]>(
    () => [
      {
        id: 'name',
        header: 'Item Name',
        accessorKey: 'name',
        meta: {
          editable: true,
          inputType: 'text',
          getEditValue: (r) => r.name,
          parseEditValue: (raw) => (raw.trim() ? { name: raw.trim() } : null),
        } satisfies SpreadsheetColumnMeta<ItemRecord>,
        cell: (ctx) => <span className="font-semibold text-neutral-900">{ctx.row.original.name}</span>,
      },
      {
        id: 'category',
        header: 'Category',
        accessorKey: 'category',
        meta: {
          editable: false,
        } satisfies SpreadsheetColumnMeta<ItemRecord>,
        cell: (ctx) => {
          const item = ctx.row.original;
          const currentCat = (item.category ?? '').trim();
          return (
            <select
              value={currentCat}
              aria-label={`Category for ${item.name}`}
              onClick={(e) => e.stopPropagation()}
              onDoubleClick={(e) => e.stopPropagation()}
              onChange={(e) =>
                patchMutateRef.current({ id: item._id, patch: { category: e.target.value } })
              }
              className="w-full min-w-[120px] rounded border border-red-200 bg-white px-2 py-0.5 text-xs font-medium text-neutral-800 outline-none focus:border-red-600"
            >
              <option value="">— Select —</option>
              {availableCategories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          );
        },
      },
      {
        id: 'sku',
        header: 'SKU',
        accessorKey: 'sku',
        meta: {
          editable: true,
          inputType: 'text',
          getEditValue: (r) => r.sku,
          parseEditValue: (raw) => (raw.trim() ? { sku: raw.trim().toUpperCase() } : null),
        } satisfies SpreadsheetColumnMeta<ItemRecord>,
        cell: (ctx) => <span className="font-mono text-neutral-700">{ctx.row.original.sku}</span>,
      },
      {
        id: 'barcode',
        header: 'Barcode',
        accessorKey: 'barcode',
        meta: {
          editable: true,
          inputType: 'text',
          getEditValue: (r) => r.barcode,
          parseEditValue: (raw) => ({ barcode: raw.trim() }),
        } satisfies SpreadsheetColumnMeta<ItemRecord>,
        cell: (ctx) => (
          <span className="font-mono text-neutral-500">{ctx.row.original.barcode || '—'}</span>
        ),
      },
      {
        id: 'hsnCode',
        header: 'HSN',
        accessorKey: 'hsnCode',
        meta: {
          editable: true,
          inputType: 'text',
          getEditValue: (r) => r.hsnCode,
          parseEditValue: (raw) => ({ hsnCode: raw.trim() }),
        } satisfies SpreadsheetColumnMeta<ItemRecord>,
        cell: (ctx) => <span className="font-mono">{ctx.row.original.hsnCode || '—'}</span>,
      },
      {
        id: 'gstRate',
        header: 'GST %',
        accessorKey: 'gstRate',
        meta: {
          align: 'right',
          editable: true,
          allowBulkEdit: true,
          inputType: 'select',
          options: GST_RATES.map((g) => ({ label: `${g}%`, value: String(g) })),
          getEditValue: (r) => String(r.gstRate),
          parseEditValue: (raw) => ({ gstRate: Number(raw) as GstRate }),
        } satisfies SpreadsheetColumnMeta<ItemRecord>,
        cell: (ctx) => (
          <span className="rounded bg-red-50 px-1.5 py-0.5 font-bold text-red-700">
            {ctx.row.original.gstRate}%
          </span>
        ),
      },
      {
        id: 'taxInclusive',
        header: 'Tax Mode',
        accessorKey: 'taxInclusive',
        meta: {
          align: 'center',
          editable: true,
          inputType: 'boolean',
          getEditValue: (r) => String(r.taxInclusive),
          parseEditValue: (raw) => ({ taxInclusive: raw === 'true' }),
        } satisfies SpreadsheetColumnMeta<ItemRecord>,
        cell: (ctx) => (
          <span
            className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
              ctx.row.original.taxInclusive
                ? 'bg-neutral-900 text-white'
                : 'border border-neutral-300 text-neutral-700'
            }`}
          >
            {ctx.row.original.taxInclusive ? 'INCL' : 'EXCL'}
          </span>
        ),
      },
      {
        id: 'baseUnit',
        header: 'Base Unit',
        accessorKey: 'baseUnit',
        meta: {
          align: 'center',
          editable: true,
          inputType: 'text',
          getEditValue: (r) => r.baseUnit,
          parseEditValue: (raw) => (raw.trim() ? { baseUnit: raw.trim().toUpperCase() } : null),
        } satisfies SpreadsheetColumnMeta<ItemRecord>,
      },
      {
        id: 'secondaryUnit',
        header: 'Sec. Unit',
        accessorKey: 'secondaryUnit',
        meta: {
          align: 'center',
          editable: true,
          inputType: 'text',
          getEditValue: (r) => r.secondaryUnit,
          parseEditValue: (raw) => ({ secondaryUnit: raw.trim().toUpperCase() }),
        } satisfies SpreadsheetColumnMeta<ItemRecord>,
        cell: (ctx) => ctx.row.original.secondaryUnit || '—',
      },
      {
        id: 'conversionFactor',
        header: 'Conv.',
        accessorKey: 'conversionFactor',
        meta: {
          align: 'right',
          editable: true,
          inputType: 'number',
          getEditValue: (r) => String(r.conversionFactor),
          parseEditValue: (raw) => {
            const v = Number(raw);
            return v > 0 ? { conversionFactor: v } : null;
          },
        } satisfies SpreadsheetColumnMeta<ItemRecord>,
      },
      {
        id: 'mrpPaise',
        header: 'M.R.P',
        accessorKey: 'mrpPaise',
        meta: {
          align: 'right',
          editable: true,
          inputType: 'number',
          getEditValue: (r) => paiseToRupeesInput(r.mrpPaise),
          parseEditValue: (raw, row) => {
            const parsed = Number.parseFloat(raw);
            if (!Number.isFinite(parsed) || parsed < 0) return null;
            const nextMrp = rupeesToPaise(parsed);
            const sale = resolveChannelOnMrpChange(
              row.mrpPaise,
              nextMrp,
              row.salePricePaise,
              getEffectiveDiscount(row, 'sale')
            );
            const pur = resolveChannelOnMrpChange(
              row.mrpPaise,
              nextMrp,
              row.purchasePricePaise,
              getEffectiveDiscount(row, 'purchase')
            );
            return {
              mrpPaise: nextMrp,
              saleDiscountPercent: sale.discountPercent,
              salePricePaise: sale.pricePaise,
              purchaseDiscountPercent: pur.discountPercent,
              purchasePricePaise: pur.pricePaise,
            };
          },
        } satisfies SpreadsheetColumnMeta<ItemRecord>,
        cell: (ctx) => (
          <span className="tabular-nums text-neutral-700">
            {ctx.row.original.mrpPaise > 0 ? formatINR(ctx.row.original.mrpPaise) : '—'}
          </span>
        ),
      },
      {
        id: 'saleDiscountPercent',
        header: 'Sell Disc %',
        accessorKey: 'saleDiscountPercent',
        meta: {
          align: 'right',
          editable: true,
          allowBulkEdit: true,
          inputType: 'number',
          getEditValue: (r) => String(getEffectiveDiscount(r, 'sale')),
          parseEditValue: (raw, row) => {
            const parsed = Number(raw);
            if (!Number.isFinite(parsed) || parsed < 0) return null;
            const pct = clampDiscountPercent(parsed);
            return row.mrpPaise > 0
              ? {
                  saleDiscountPercent: pct,
                  salePricePaise: calcPriceFromMrpAndDiscount(row.mrpPaise, pct),
                }
              : { saleDiscountPercent: pct };
          },
        } satisfies SpreadsheetColumnMeta<ItemRecord>,
        cell: (ctx) => (
          <span className="tabular-nums text-red-700 font-semibold">
            {formatPct(getEffectiveDiscount(ctx.row.original, 'sale'))}
          </span>
        ),
      },
      {
        id: 'salePricePaise',
        header: 'Sale Price',
        accessorKey: 'salePricePaise',
        meta: {
          align: 'right',
          editable: true,
          inputType: 'number',
          getEditValue: (r) => paiseToRupeesInput(r.salePricePaise),
          parseEditValue: (raw, row) => {
            const parsed = Number.parseFloat(raw);
            if (!Number.isFinite(parsed) || parsed < 0) return null;
            const price = rupeesToPaise(parsed);
            return {
              salePricePaise: price,
              saleDiscountPercent:
                row.mrpPaise > 0 ? calcDiscountPercentFromMrpAndPrice(row.mrpPaise, price) : 0,
            };
          },
        } satisfies SpreadsheetColumnMeta<ItemRecord>,
        cell: (ctx) => (
          <span className="font-bold tabular-nums text-neutral-900">
            {formatINR(ctx.row.original.salePricePaise)}
          </span>
        ),
      },
      {
        id: 'purchaseDiscountPercent',
        header: 'Pur Disc %',
        accessorKey: 'purchaseDiscountPercent',
        meta: {
          align: 'right',
          editable: true,
          allowBulkEdit: true,
          inputType: 'number',
          getEditValue: (r) => String(getEffectiveDiscount(r, 'purchase')),
          parseEditValue: (raw, row) => {
            const parsed = Number(raw);
            if (!Number.isFinite(parsed) || parsed < 0) return null;
            const pct = clampDiscountPercent(parsed);
            return row.mrpPaise > 0
              ? {
                  purchaseDiscountPercent: pct,
                  purchasePricePaise: calcPriceFromMrpAndDiscount(row.mrpPaise, pct),
                }
              : { purchaseDiscountPercent: pct };
          },
        } satisfies SpreadsheetColumnMeta<ItemRecord>,
        cell: (ctx) => (
          <span className="tabular-nums text-neutral-700 font-semibold">
            {formatPct(getEffectiveDiscount(ctx.row.original, 'purchase'))}
          </span>
        ),
      },
      {
        id: 'purchasePricePaise',
        header: 'Cost Price',
        accessorKey: 'purchasePricePaise',
        meta: {
          align: 'right',
          editable: true,
          inputType: 'number',
          getEditValue: (r) => paiseToRupeesInput(r.purchasePricePaise),
          parseEditValue: (raw, row) => {
            const parsed = Number.parseFloat(raw);
            if (!Number.isFinite(parsed) || parsed < 0) return null;
            const price = rupeesToPaise(parsed);
            return {
              purchasePricePaise: price,
              purchaseDiscountPercent:
                row.mrpPaise > 0 ? calcDiscountPercentFromMrpAndPrice(row.mrpPaise, price) : 0,
            };
          },
        } satisfies SpreadsheetColumnMeta<ItemRecord>,
        cell: (ctx) => (
          <span className="tabular-nums">{formatINR(ctx.row.original.purchasePricePaise)}</span>
        ),
      },
      {
        id: 'marginPaise',
        header: 'Margin',
        meta: {
          align: 'right',
          editable: false,
        } satisfies SpreadsheetColumnMeta<ItemRecord>,
        cell: (ctx) => {
          const margin = ctx.row.original.salePricePaise - ctx.row.original.purchasePricePaise;
          return (
            <span
              className={`font-bold tabular-nums ${
                margin > 0 ? 'text-emerald-700' : margin < 0 ? 'text-red-600' : 'text-neutral-600'
              }`}
            >
              {formatINR(margin)}
            </span>
          );
        },
      },
      ...(stockEnabled
        ? [
            {
              id: 'currentStockBase',
              header: 'Stock (Base)',
              accessorKey: 'currentStockBase',
              meta: {
                align: 'right',
                editable: true,
                inputType: 'number',
                getEditValue: (r) => String(r.currentStockBase),
                parseEditValue: (raw) => {
                  const n = Number(raw);
                  return Number.isFinite(n) ? { currentStockBase: n } : null;
                },
              } satisfies SpreadsheetColumnMeta<ItemRecord>,
              cell: (ctx) => {
                const item = ctx.row.original;
                const isLow = item.currentStockBase <= item.lowStockThresholdBase;
                return (
                  <span
                    className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-bold ${
                      isLow ? 'bg-red-100 text-red-700' : 'text-neutral-900'
                    }`}
                  >
                    {isLow && <AlertTriangle className="h-3 w-3" />}
                    {item.currentStockBase} {item.baseUnit}
                  </span>
                );
              },
            } satisfies ColumnDef<ItemRecord, unknown>,
          ]
        : []),
    ],
    [availableCategories, stockEnabled]
  );

  const copyTsvTemplate = async () => {
    const sample =
      'Name\tCategory\tSKU\tBarcode\tHSN\tGST\tBaseUnit\tSecUnit\tConv\tMRPINR\tSaleINR\tPurINR\tStock\n' +
      'Gel Pen Black\tStationery\tPEN-BLK-01\t890111222333\t9608\t18\tPCS\tBOX\t12\t10.00\t8.00\t5.00\t120';
    await navigator.clipboard.writeText(sample);
    notify('Sample TSV copied! Click the grid & press Ctrl+V to paste rows.');
  };

  const liveModalMarginPaise =
    rupeesToPaise(newForm.salePriceRupees) - rupeesToPaise(newForm.purchasePriceRupees);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold tracking-tight text-neutral-900">
            Items Master Sheet
          </h1>
          <p className="text-xs text-neutral-500">
            Arrow/Tab navigate • Enter inline edit • Drag corner handle to fill down • Click "All" in Sell/Pur Disc % header or Shift+Click to bulk edit • Ctrl+V paste TSV
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={copyTsvTemplate}
            className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-50"
          >
            <ClipboardPaste className="h-3.5 w-3.5" />
            Copy TSV Template
          </button>
          <button
            type="button"
            onClick={() => {
              resetImportModalState();
              setShowImportModal(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50/70 px-3 py-2 text-xs font-bold text-red-700 hover:bg-red-100"
          >
            <Upload className="h-3.5 w-3.5" />
            Upload Excel / CSV
          </button>
          <button
            type="button"
            onClick={() => {
              setNewCategoryName('');
              setShowCategoryModal(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 py-2 text-xs font-bold text-red-700 hover:bg-red-50"
          >
            <FolderPlus className="h-3.5 w-3.5" />
            Add Category
            <span className="rounded-full bg-red-100 px-1.5 py-0.5 text-[10px] font-extrabold text-red-700">
              {categoryDocs.length}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setShowAddModal(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3.5 py-2 text-xs font-bold text-white shadow-sm hover:bg-red-700"
          >
            <Plus className="h-4 w-4" />
            Add Item
          </button>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-100 bg-white p-3 shadow-sm">
        <div className="relative flex-1 min-w-[240px]">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-red-500" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by item name, category, SKU, barcode, or HSN..."
            className="w-full rounded-lg border border-red-200 bg-red-50/20 py-1.5 pl-9 pr-3 text-xs outline-none focus:border-red-600 focus:bg-white"
          />
        </div>
        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          aria-label="Filter by category"
          className="rounded-lg border border-red-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-neutral-700 outline-none focus:border-red-600"
        >
          <option value="">All Categories</option>
          {availableCategories.map((cat) => (
            <option key={cat} value={cat}>
              {cat}
            </option>
          ))}
        </select>
        {stockEnabled && (
          <label className="flex items-center gap-2 text-xs font-semibold text-red-700 cursor-pointer">
            <input
              type="checkbox"
              checked={onlyLowStock}
              onChange={(e) => setOnlyLowStock(e.target.checked)}
              className="accent-red-600"
            />
            Low Stock Only
          </label>
        )}
        {toast && (
          <span className="rounded-lg bg-red-600 px-3 py-1 text-xs font-semibold text-white">
            {toast}
          </span>
        )}
      </div>

      {isLoading ? (
        <div className="rounded-xl border border-red-100 bg-white p-8 text-center text-sm text-neutral-500">
          Loading items sheet...
        </div>
      ) : (
        <div className="space-y-3">
          <SpreadsheetGrid
            data={pagedItems}
            columns={columns}
          rowClassName={(item) =>
            stockEnabled && item.currentStockBase <= item.lowStockThresholdBase
              ? 'bg-red-50/35'
              : ''
          }
          onCommitCell={async (row, _colId, patch) => {
            await patchMutation.mutateAsync({ id: row._id, patch });
          }}
          onCommitBatch={async (updates) => {
            await bulkPatchMutation.mutateAsync(
              updates.map((u) => ({ id: u.row._id, patch: u.patch }))
            );
          }}
          onPasteTsv={async (rows) => {
            await bulkPasteMutation.mutateAsync(rows);
          }}
          renderRowActions={
            stockEnabled
              ? (item) => (
                  <div className="flex items-center justify-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setAdjustItem(item);
                        setAdjDelta('0');
                        setAdjNote('');
                      }}
                      className="rounded border border-red-200 bg-white px-2 py-0.5 text-[11px] font-semibold text-red-700 hover:bg-red-600 hover:text-white"
                      title="Adjust Stock"
                    >
                      <SlidersHorizontal className="inline h-3 w-3 mr-1" />
                      Adj
                    </button>
                    <button
                      type="button"
                      onClick={() => setLedgerItem(item)}
                      className="rounded border border-neutral-200 bg-white px-2 py-0.5 text-[11px] font-semibold text-neutral-700 hover:bg-neutral-100"
                      title="Stock Ledger"
                    >
                      <History className="inline h-3 w-3 mr-1" />
                      Log
                    </button>
                  </div>
                )
              : undefined
          }
          />
          {filteredItems.length > 0 && (
            <PaginationBar
              page={safePage}
              pageSize={pageSize}
              totalItems={filteredItems.length}
              onPageChange={setPage}
              onPageSizeChange={setPageSize}
            />
          )}
        </div>
      )}

      {/* Add Item Modal */}
      <Modal
        open={showAddModal}
        onClose={() => setShowAddModal(false)}
        title="Add New Catalog Item"
        subtitle="Supports dual units, HSN, and GST slabs (0%, 5%, 18%, 40%)"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createMutation.mutate();
          }}
          className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs"
        >
          <div className="sm:col-span-2 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-semibold">Item Name *</label>
              <input
                required
                value={newForm.name}
                onChange={(e) => setNewForm({ ...newForm, name: e.target.value })}
                className="w-full rounded-lg border border-red-200 px-3 py-2 outline-none focus:border-red-600"
              />
            </div>
            <div>
              <div className="mb-1 flex items-center justify-between">
                <label className="font-semibold">Category</label>
                <button
                  type="button"
                  onClick={() => setShowModalNewCategory((v) => !v)}
                  className="text-[11px] font-bold text-red-600 hover:underline"
                >
                  {showModalNewCategory ? 'Select existing' : '+ New Category'}
                </button>
              </div>
              {showModalNewCategory ? (
                <div className="flex items-center gap-1.5">
                  <input
                    value={modalQuickCategory}
                    onChange={(e) => setModalQuickCategory(e.target.value)}
                    placeholder="New category name..."
                    className="w-full rounded-lg border border-red-200 px-3 py-2 outline-none focus:border-red-600"
                  />
                  <button
                    type="button"
                    disabled={!modalQuickCategory.trim() || createCategoryMutation.isPending}
                    onClick={() => createCategoryMutation.mutate(modalQuickCategory.trim())}
                    className="shrink-0 rounded-lg bg-red-600 px-3 py-2 font-bold text-white hover:bg-red-700 disabled:opacity-50"
                  >
                    Add
                  </button>
                </div>
              ) : (
                <select
                  value={newForm.category}
                  onChange={(e) => setNewForm({ ...newForm, category: e.target.value })}
                  className="w-full rounded-lg border border-red-200 bg-white px-3 py-2 outline-none focus:border-red-600"
                >
                  <option value="">— Select Category —</option>
                  {availableCategories.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              )}
            </div>
          </div>
          <div>
            <label className="mb-1 block font-semibold">SKU *</label>
            <input
              required
              value={newForm.sku}
              onChange={(e) => setNewForm({ ...newForm, sku: e.target.value.toUpperCase() })}
              className="w-full rounded-lg border border-red-200 px-3 py-2 font-mono outline-none focus:border-red-600"
            />
          </div>
          <div>
            <label className="mb-1 block font-semibold">Barcode</label>
            <input
              value={newForm.barcode}
              onChange={(e) => setNewForm({ ...newForm, barcode: e.target.value })}
              className="w-full rounded-lg border border-red-200 px-3 py-2 font-mono outline-none focus:border-red-600"
            />
          </div>
          <div>
            <label className="mb-1 block font-semibold">HSN Code</label>
            <input
              value={newForm.hsnCode}
              onChange={(e) => setNewForm({ ...newForm, hsnCode: e.target.value })}
              className="w-full rounded-lg border border-red-200 px-3 py-2 font-mono outline-none focus:border-red-600"
            />
          </div>
          <div>
            <label className="mb-1 block font-semibold">GST Rate</label>
            <select
              value={newForm.gstRate}
              onChange={(e) =>
                setNewForm({ ...newForm, gstRate: Number(e.target.value) as GstRate })
              }
              className="w-full rounded-lg border border-red-200 px-3 py-2 outline-none focus:border-red-600"
            >
              {GST_RATES.map((g) => (
                <option key={g} value={g}>
                  {g}% GST
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block font-semibold">Base Unit</label>
            <select
              value={newForm.baseUnit}
              onChange={(e) => setNewForm({ ...newForm, baseUnit: e.target.value })}
              className="w-full rounded-lg border border-red-200 px-3 py-2 outline-none focus:border-red-600"
            >
              {BASE_UNITS.map((u) => (
                <option key={u} value={u}>
                  {u}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block font-semibold">Secondary Unit (Optional)</label>
            <select
              value={newForm.secondaryUnit}
              onChange={(e) => setNewForm({ ...newForm, secondaryUnit: e.target.value })}
              className="w-full rounded-lg border border-red-200 px-3 py-2 outline-none focus:border-red-600"
            >
              {SECONDARY_UNITS.map((u) => (
                <option key={u} value={u}>
                  {u || '(None)'}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block font-semibold">Conversion Factor (Base per Sec)</label>
            <input
              type="number"
              min={1}
              step="any"
              value={newForm.conversionFactor}
              onChange={(e) => setNewForm({ ...newForm, conversionFactor: e.target.value })}
              className="w-full rounded-lg border border-red-200 px-3 py-2 outline-none focus:border-red-600"
            />
          </div>
          <div className="sm:col-span-2 rounded-lg border border-red-100 bg-red-50/40 p-3 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-red-700">
                MRP & Discount Auto-Pricing
              </span>
              <span
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold tabular-nums ${
                  liveModalMarginPaise > 0
                    ? 'bg-emerald-100 text-emerald-800'
                    : liveModalMarginPaise < 0
                      ? 'bg-red-100 text-red-700'
                      : 'bg-neutral-100 text-neutral-700'
                }`}
              >
                Margin: {formatINR(liveModalMarginPaise)}
              </span>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 block font-semibold">M.R.P / Base Unit (₹)</label>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={newForm.mrpRupees}
                  onChange={(e) => handleModalMrpChange(e.target.value)}
                  className="w-full rounded-lg border border-red-200 bg-white px-3 py-2 tabular-nums outline-none focus:border-red-600"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold">Sell Discount (%)</label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  step="0.01"
                  value={newForm.saleDiscountPercent}
                  onChange={(e) => handleModalDiscountChange('sale', e.target.value)}
                  className="w-full rounded-lg border border-red-200 bg-white px-3 py-2 tabular-nums outline-none focus:border-red-600"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold">Sale Price / Base Unit (₹)</label>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={newForm.salePriceRupees}
                  onChange={(e) => handleModalPriceChange('sale', e.target.value)}
                  className="w-full rounded-lg border border-red-200 bg-white px-3 py-2 font-bold tabular-nums outline-none focus:border-red-600"
                />
              </div>
              <div className="sm:col-start-2">
                <label className="mb-1 block font-semibold">Purchase Discount (%)</label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  step="0.01"
                  value={newForm.purchaseDiscountPercent}
                  onChange={(e) => handleModalDiscountChange('purchase', e.target.value)}
                  className="w-full rounded-lg border border-red-200 bg-white px-3 py-2 tabular-nums outline-none focus:border-red-600"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold">Cost Price / Base Unit (₹)</label>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={newForm.purchasePriceRupees}
                  onChange={(e) => handleModalPriceChange('purchase', e.target.value)}
                  className="w-full rounded-lg border border-red-200 bg-white px-3 py-2 tabular-nums outline-none focus:border-red-600"
                />
              </div>
            </div>
          </div>
          {stockEnabled && (
            <>
              <div>
                <label className="mb-1 block font-semibold">Opening Stock (Base Unit)</label>
                <input
                  type="number"
                  step="any"
                  value={newForm.currentStockBase}
                  onChange={(e) => setNewForm({ ...newForm, currentStockBase: e.target.value })}
                  className="w-full rounded-lg border border-red-200 px-3 py-2 outline-none focus:border-red-600"
                />
              </div>
              <div>
                <label className="mb-1 block font-semibold">Low Stock Alert Threshold</label>
                <input
                  type="number"
                  min={0}
                  step="any"
                  value={newForm.lowStockThresholdBase}
                  onChange={(e) =>
                    setNewForm({ ...newForm, lowStockThresholdBase: e.target.value })
                  }
                  className="w-full rounded-lg border border-red-200 px-3 py-2 outline-none focus:border-red-600"
                />
              </div>
            </>
          )}
          <label className="sm:col-span-2 flex items-center gap-2 font-semibold">
            <input
              type="checkbox"
              checked={newForm.taxInclusive}
              onChange={(e) => setNewForm({ ...newForm, taxInclusive: e.target.checked })}
              className="accent-red-600"
            />
            Prices are GST-Inclusive (MRP style)
          </label>
          <div className="sm:col-span-2 flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setShowAddModal(false)}
              className="rounded-lg border border-neutral-300 px-4 py-2 font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={createMutation.isPending}
              className="rounded-lg bg-red-600 px-4 py-2 font-bold text-white hover:bg-red-700"
            >
              {createMutation.isPending ? 'Saving...' : 'Create Item'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Stock Adjustment Modal */}
      <Modal
        open={Boolean(adjustItem)}
        onClose={() => setAdjustItem(null)}
        title={`Stock Adjustment — ${adjustItem?.name ?? ''}`}
        subtitle={`Current Stock: ${adjustItem?.currentStockBase ?? 0} ${adjustItem?.baseUnit ?? ''}`}
        maxWidthClass="max-w-md"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            adjustMutation.mutate();
          }}
          className="space-y-3 text-xs"
        >
          <div>
            <label className="mb-1 block font-semibold">
              Quantity Delta in {adjustItem?.baseUnit} (positive to add, negative to deduct)
            </label>
            <input
              type="number"
              step="any"
              required
              value={adjDelta}
              onChange={(e) => setAdjDelta(e.target.value)}
              className="w-full rounded-lg border border-red-200 px-3 py-2 font-bold outline-none focus:border-red-600"
            />
          </div>
          <div>
            <label className="mb-1 block font-semibold">Audit Reason *</label>
            <input
              required
              value={adjNote}
              onChange={(e) => setAdjNote(e.target.value)}
              placeholder="e.g. Physical count correction / Damaged stock"
              className="w-full rounded-lg border border-red-200 px-3 py-2 outline-none focus:border-red-600"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setAdjustItem(null)}
              className="rounded-lg border border-neutral-300 px-4 py-2 font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={adjustMutation.isPending}
              className="rounded-lg bg-red-600 px-4 py-2 font-bold text-white hover:bg-red-700"
            >
              Record Adjustment
            </button>
          </div>
        </form>
      </Modal>

      {/* Immutable StockLedger Modal */}
      <Modal
        open={Boolean(ledgerItem)}
        onClose={() => setLedgerItem(null)}
        title={`Immutable StockLedger — ${ledgerItem?.name ?? ''}`}
        subtitle={`SKU: ${ledgerItem?.sku ?? ''} • Current: ${ledgerItem?.currentStockBase ?? 0} ${ledgerItem?.baseUnit ?? ''}`}
      >
        <div className="max-h-[60vh] overflow-auto">
          <table className="w-full border-collapse text-xs">
            <thead className="bg-red-600 text-white">
              <tr>
                <th className="px-3 py-2 text-left">Date</th>
                <th className="px-3 py-2 text-left">Ref Type</th>
                <th className="px-3 py-2 text-left">Ref #</th>
                <th className="px-3 py-2 text-right">Delta</th>
                <th className="px-3 py-2 text-right">Balance</th>
                <th className="px-3 py-2 text-left">Note</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-200">
              {ledgerRows.map((row) => (
                <tr key={row._id}>
                  <td className="px-3 py-2 text-neutral-600">
                    {new Date(row.createdAt).toLocaleString('en-IN')}
                  </td>
                  <td className="px-3 py-2 font-semibold">{row.refType}</td>
                  <td className="px-3 py-2 font-mono text-red-700">{row.refNumber}</td>
                  <td
                    className={`px-3 py-2 text-right font-bold tabular-nums ${
                      row.baseQtyDelta >= 0 ? 'text-emerald-700' : 'text-red-600'
                    }`}
                  >
                    {row.baseQtyDelta > 0 ? `+${row.baseQtyDelta}` : row.baseQtyDelta}
                  </td>
                  <td className="px-3 py-2 text-right font-bold tabular-nums">
                    {row.balanceAfterBase}
                  </td>
                  <td className="px-3 py-2 text-neutral-600">{row.note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Modal>
      {/* Bulk Excel / CSV Import Modal */}
      <Modal
        open={showImportModal}
        onClose={() => {
          if (isImportBusy) return;
          setShowImportModal(false);
          resetImportModalState();
        }}
        title="Bulk Upload Items (Excel / CSV)"
        subtitle="Upload an .xlsx or .csv sheet to create new items or update existing SKUs atomically"
        maxWidthClass="max-w-4xl"
      >
        <div className="space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-100 bg-red-50/40 p-3">
            <div className="text-neutral-700">
              Need a ready template? Includes <strong>M.R.P</strong>, <strong>Sell Disc %</strong>,{' '}
              <strong>Sale Price</strong>, <strong>Pur Disc %</strong>,{' '}
              <strong>Cost Price</strong> &amp; <strong>Stock</strong> columns.
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void downloadSampleItemsExcel()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 py-1.5 font-semibold text-red-700 hover:bg-red-50"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
                Sample Excel (.xlsx)
              </button>
              <button
                type="button"
                onClick={downloadSampleItemsCsv}
                className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 py-1.5 font-semibold text-red-700 hover:bg-red-50"
              >
                <Download className="h-3.5 w-3.5" />
                Sample CSV (.csv)
              </button>
            </div>
          </div>

          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              void handleUploadFileSelected(e.dataTransfer.files[0]);
            }}
            onClick={() => {
              if (!isImportBusy) fileInputRef.current?.click();
            }}
            className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-red-200 bg-red-50/20 px-4 py-7 text-center transition ${
              isImportBusy ? 'cursor-not-allowed opacity-60' : 'hover:border-red-500 hover:bg-red-50/50'
            }`}
          >
            <Upload className="mb-2 h-7 w-7 text-red-600" />
            <div className="text-sm font-bold text-neutral-900">
              {importFilename ? importFilename : 'Click to choose or drop .xlsx / .csv file here'}
            </div>
            <div className="mt-1 text-[11px] text-neutral-500">
              Supports header columns (Name, Category, SKU, Barcode, HSN, GST, BaseUnit, SecUnit, Conv, MRP,
              SellDiscPct, SalePrice, PurDiscPct, CostPrice, Stock)
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              disabled={isImportBusy}
              className="hidden"
              onChange={(e) => {
                void handleUploadFileSelected(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
          </div>

          {importError && (
            <div className="rounded-lg border border-red-200 bg-red-100 px-3 py-2 font-semibold text-red-800">
              {importError}
            </div>
          )}

          {importStats &&
            (importStats.autoSkuCount > 0 ||
              importStats.duplicateSkuCount > 0 ||
              importStats.skippedRows > 0) && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] font-semibold text-amber-900">
                {[
                  importStats.autoSkuCount > 0
                    ? `Auto-generated SKUs for ${importStats.autoSkuCount} row(s)`
                    : '',
                  importStats.duplicateSkuCount > 0
                    ? `Merged ${importStats.duplicateSkuCount} duplicate SKU row(s)`
                    : '',
                  importStats.skippedRows > 0
                    ? `Skipped ${importStats.skippedRows} row(s) missing Item Name`
                    : '',
                ]
                  .filter(Boolean)
                  .join(' • ')}
              </div>
            )}

          {uploadProgress && (
            <div className="space-y-1.5 rounded-xl border border-red-200 bg-red-50/40 p-3">
              <div className="flex items-center justify-between text-xs font-bold text-neutral-800">
                <span>
                  {uploadProgress.phase === 'PARSING'
                    ? 'Reading & validating spreadsheet...'
                    : uploadProgress.phase === 'DONE'
                      ? `Upload complete — ${uploadProgress.created} created, ${uploadProgress.updated} updated`
                      : `Uploading ${uploadProgress.processed} / ${uploadProgress.total} item(s) • Batch ${uploadProgress.batch} of ${uploadProgress.totalBatches}`}
                </span>
                <span className="tabular-nums text-red-700">
                  {uploadProgress.phase === 'PARSING'
                    ? '...'
                    : uploadProgress.total > 0
                      ? `${Math.round((uploadProgress.processed / uploadProgress.total) * 100)}%`
                      : '0%'}
                </span>
              </div>
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-red-100">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${
                    uploadProgress.phase === 'DONE'
                      ? 'bg-emerald-600'
                      : uploadProgress.phase === 'PARSING'
                        ? 'w-1/3 animate-pulse bg-red-500'
                        : 'bg-red-600'
                  }`}
                  style={
                    uploadProgress.phase === 'PARSING'
                      ? undefined
                      : {
                          width: `${
                            uploadProgress.total > 0
                              ? Math.min(100, Math.round((uploadProgress.processed / uploadProgress.total) * 100))
                              : 0
                          }%`,
                        }
                  }
                />
              </div>
              {uploadProgress.phase !== 'PARSING' && (
                <div className="flex items-center justify-between text-[11px] font-medium text-neutral-600 tabular-nums">
                  <span>
                    Created: <strong className="text-emerald-700">{uploadProgress.created}</strong> • Updated:{' '}
                    <strong className="text-neutral-900">{uploadProgress.updated}</strong>
                  </span>
                  <span>
                    {uploadProgress.processed} / {uploadProgress.total} rows
                  </span>
                </div>
              )}
            </div>
          )}

          {importRows.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between font-bold text-neutral-800">
                <span>
                  Preview: {importRows.length} valid item(s) ready to upload
                  {importRows.length > 10 ? ' (showing first 10)' : ''}
                </span>
                <button
                  type="button"
                  disabled={isImportBusy}
                  onClick={resetImportModalState}
                  className="text-red-600 hover:underline disabled:opacity-40"
                >
                  Clear File
                </button>
              </div>
              <div className="max-h-56 overflow-auto rounded-lg border border-neutral-200">
                <table className="w-full border-collapse text-xs">
                  <thead className="sticky top-0 bg-red-600 text-white">
                    <tr>
                      <th className="px-2.5 py-1.5 text-left">Name</th>
                      <th className="px-2.5 py-1.5 text-left">Category</th>
                      <th className="px-2.5 py-1.5 text-left">SKU</th>
                      <th className="px-2.5 py-1.5 text-right">GST</th>
                      <th className="px-2.5 py-1.5 text-right">M.R.P</th>
                      <th className="px-2.5 py-1.5 text-right">Sell %</th>
                      <th className="px-2.5 py-1.5 text-right">Sale ₹</th>
                      <th className="px-2.5 py-1.5 text-right">Pur %</th>
                      <th className="px-2.5 py-1.5 text-right">Cost ₹</th>
                      <th className="px-2.5 py-1.5 text-right">Stock</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-200">
                    {importRows.slice(0, 10).map((row, idx) => (
                      <tr key={`${row.sku}-${idx}`}>
                        <td className="px-2.5 py-1.5 font-semibold">{row.name}</td>
                        <td className="px-2.5 py-1.5 text-neutral-600">{row.category || '—'}</td>
                        <td className="px-2.5 py-1.5 font-mono text-neutral-600">{row.sku}</td>
                        <td className="px-2.5 py-1.5 text-right tabular-nums">{row.gstRate}%</td>
                        <td className="px-2.5 py-1.5 text-right tabular-nums">
                          {formatINR(row.mrpPaise)}
                        </td>
                        <td className="px-2.5 py-1.5 text-right tabular-nums">
                          {row.saleDiscountPercent}%
                        </td>
                        <td className="px-2.5 py-1.5 text-right font-bold tabular-nums">
                          {formatINR(row.salePricePaise)}
                        </td>
                        <td className="px-2.5 py-1.5 text-right tabular-nums">
                          {row.purchaseDiscountPercent}%
                        </td>
                        <td className="px-2.5 py-1.5 text-right tabular-nums">
                          {formatINR(row.purchasePricePaise)}
                        </td>
                        <td className="px-2.5 py-1.5 text-right tabular-nums">
                          {row.currentStockBase} {row.baseUnit}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              disabled={isImportBusy}
              onClick={() => {
                setShowImportModal(false);
                resetImportModalState();
              }}
              className="rounded-lg border border-neutral-300 px-4 py-2 font-semibold text-neutral-700 hover:bg-neutral-50 disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={importRows.length === 0 || isImportBusy || uploadProgress?.phase === 'DONE'}
              onClick={() => void handleChunkedUpload(importRows)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-4 py-2 font-bold text-white hover:bg-red-700 disabled:opacity-50"
            >
              <Upload className="h-3.5 w-3.5" />
              {uploadProgress?.phase === 'UPLOADING'
                ? `Uploading (${uploadProgress.total > 0 ? Math.round((uploadProgress.processed / uploadProgress.total) * 100) : 0}%)...`
                : uploadProgress?.phase === 'DONE'
                  ? 'Uploaded (100%)'
                  : `Upload ${importRows.length || ''} Item(s)`}
            </button>
          </div>
        </div>
      </Modal>

      {/* Create / Manage Categories Popup Modal */}
      <Modal
        open={showCategoryModal}
        onClose={() => setShowCategoryModal(false)}
        title="Create & Manage Categories"
        subtitle="Add categories to select in the Item Sheet dropdown and New Bill filter"
        maxWidthClass="max-w-lg"
      >
        <div className="space-y-4 text-xs">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const trimmed = newCategoryName.trim();
              if (!trimmed || createCategoryMutation.isPending) return;
              createCategoryMutation.mutate(trimmed);
            }}
            className="flex items-center gap-2"
          >
            <div className="relative flex-1">
              <Tag className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-red-500" />
              <input
                autoFocus
                type="text"
                value={newCategoryName}
                onChange={(e) => setNewCategoryName(e.target.value)}
                placeholder="Enter category name (e.g. Electronics, Grocery)..."
                aria-label="New category name"
                className="w-full rounded-lg border border-red-200 bg-red-50/20 py-2 pl-8 pr-3 font-medium outline-none focus:border-red-600 focus:bg-white"
              />
            </div>
            <button
              type="submit"
              disabled={!newCategoryName.trim() || createCategoryMutation.isPending}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-red-600 px-3.5 py-2 font-bold text-white shadow-sm transition hover:bg-red-700 disabled:opacity-50"
            >
              <FolderPlus className="h-3.5 w-3.5" />
              {createCategoryMutation.isPending ? 'Adding...' : 'Add Category'}
            </button>
          </form>

          <div className="rounded-xl border border-red-100 bg-red-50/20 p-3">
            <div className="mb-2 flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-neutral-600">
              <span>Existing Categories ({categoryDocs.length})</span>
              {categoryFilter && (
                <button
                  type="button"
                  onClick={() => setCategoryFilter('')}
                  className="text-red-600 hover:underline"
                >
                  Clear Filter ({categoryFilter})
                </button>
              )}
            </div>

            {categoryDocs.length === 0 ? (
              <p className="py-4 text-center text-neutral-400">
                No categories created yet. Add your first category above!
              </p>
            ) : (
              <div className="flex max-h-56 flex-wrap gap-2 overflow-y-auto">
                {categoryDocs.map((cat) => {
                  const count = categoryItemCounts.get(cat.name) ?? 0;
                  const isSelected = categoryFilter.toLowerCase() === cat.name.toLowerCase();
                  return (
                    <div
                      key={cat._id}
                      className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs font-semibold transition ${
                        isSelected
                          ? 'border-red-600 bg-red-600 text-white'
                          : 'border-red-200 bg-white text-red-800 shadow-xs'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setCategoryFilter(isSelected ? '' : cat.name);
                          setShowCategoryModal(false);
                        }}
                        title={`Filter Items Sheet by ${cat.name}`}
                        className="hover:underline"
                      >
                        {cat.name} ({count})
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteCategoryMutation.mutate(cat._id)}
                        disabled={deleteCategoryMutation.isPending}
                        title={`Delete category ${cat.name}`}
                        className={`rounded-full p-0.5 transition ${
                          isSelected
                            ? 'hover:bg-red-700'
                            : 'text-red-500 hover:bg-red-100 hover:text-red-800'
                        }`}
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => setShowCategoryModal(false)}
              className="rounded-lg border border-neutral-300 px-4 py-2 font-semibold text-neutral-700 hover:bg-neutral-50"
            >
              Done
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
