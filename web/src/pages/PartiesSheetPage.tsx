import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import { BookOpen, ClipboardPaste, Download, Plus, Search } from 'lucide-react';
import {
  formatINR,
  INDIAN_STATES,
  PARTY_TYPES,
  rupeesToPaise,
  type BusinessProfileDto,
  type PartyType,
} from '@mybill/shared';
import { apiFetch } from '../api/client';
import { Modal } from '../components/common/Modal';
import {
  SpreadsheetGrid,
  type SpreadsheetColumnMeta,
} from '../components/grid/SpreadsheetGrid';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import {
  getTodayLocalDate,
  type PartyRecord,
} from '../store/posStore';
import {
  downloadPartyLedgerPdf,
  type PartyLedgerEntryDto,
  type PartyLedgerSummaryDto,
} from '../utils/partyLedgerPdf';

function getMonthStartLocalDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}-01`;
}

export function PartiesSheetPage() {
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search, 300);
  const [typeFilter, setTypeFilter] = useState('CUSTOMER');
  const [toast, setToast] = useState('');
  const [showAdd, setShowAdd] = useState(false);
  const [ledgerParty, setLedgerParty] = useState<PartyRecord | null>(null);
  const [ledgerFrom, setLedgerFrom] = useState('');
  const [ledgerTo, setLedgerTo] = useState('');

  const [newParty, setNewParty] = useState({
    name: '',
    type: 'CUSTOMER' as PartyType,
    phone: '',
    email: '',
    address: '',
    gstin: '',
    stateCode: '27',
    openingBalanceRupees: '0',
  });

  const { data: profile } = useQuery({
    queryKey: ['business-profile'],
    queryFn: () => apiFetch<BusinessProfileDto>('/api/business-profile'),
  });

  const { data: parties = [], isLoading } = useQuery({
    queryKey: ['parties', debouncedSearch, typeFilter],
    queryFn: () =>
      apiFetch<PartyRecord[]>(
        `/api/parties?search=${encodeURIComponent(debouncedSearch)}&type=${encodeURIComponent(typeFilter)}`
      ),
  });

  const isInvalidLedgerRange = Boolean(ledgerFrom && ledgerTo && ledgerFrom > ledgerTo);

  const { data: ledgerData, isFetching: isLedgerFetching } = useQuery({
    queryKey: ['party-ledger', ledgerParty?._id, ledgerFrom, ledgerTo],
    enabled: Boolean(ledgerParty) && !isInvalidLedgerRange,
    queryFn: () => {
      const params = new URLSearchParams();
      if (ledgerFrom) params.set('from', ledgerFrom);
      if (ledgerTo) params.set('to', ledgerTo);
      params.set('tzOffset', String(new Date().getTimezoneOffset()));
      return apiFetch<{
        party: PartyRecord;
        ledger: PartyLedgerEntryDto[];
        summary: PartyLedgerSummaryDto;
      }>(`/api/parties/${ledgerParty!._id}/ledger?${params.toString()}`);
    },
  });

  const handleDownloadLedgerPdf = async () => {
    if (!ledgerData || isInvalidLedgerRange) return;
    const filename = await downloadPartyLedgerPdf({
      party: ledgerData.party,
      entries: ledgerData.ledger,
      summary: ledgerData.summary,
      profile,
      from: ledgerFrom || undefined,
      to: ledgerTo || undefined,
    });
    notify(`Downloaded ${filename}`);
  };

  const notify = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3500);
  };

  const patchMutation = useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: Partial<PartyRecord> }) =>
      apiFetch<PartyRecord>(`/api/parties/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['parties'] });
      notify('Party updated');
    },
    onError: (err: Error) => notify(`Error: ${err.message}`),
  });

  const createMutation = useMutation({
    mutationFn: () =>
      apiFetch<PartyRecord>('/api/parties', {
        method: 'POST',
        body: JSON.stringify({
          name: newParty.name,
          type: newParty.type,
          phone: newParty.phone,
          email: newParty.email,
          address: newParty.address,
          gstin: newParty.gstin,
          stateCode: newParty.stateCode,
          openingBalancePaise: rupeesToPaise(newParty.openingBalanceRupees),
        }),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['parties'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      setShowAdd(false);
      notify('Party created');
    },
    onError: (err: Error) => notify(`Error: ${err.message}`),
  });

  const bulkPasteMutation = useMutation({
    mutationFn: async (tsvRows: string[][]) => {
      // Columns: Name | Type | Phone | GSTIN | StateCode | Address | OpeningBalanceINR
      const rows = tsvRows
        .filter((r) => r[0] && r[0].toLowerCase() !== 'name')
        .map((r) => ({
          name: r[0],
          type: (PARTY_TYPES as readonly string[]).includes((r[1] || '').toUpperCase())
            ? ((r[1] || '').toUpperCase() as PartyType)
            : 'CUSTOMER',
          phone: r[2] ?? '',
          email: '',
          gstin: (r[3] ?? '').toUpperCase(),
          stateCode: /^\d{2}$/.test(r[4] ?? '') ? r[4] : '27',
          address: r[5] ?? '',
          openingBalancePaise: rupeesToPaise(r[6] || '0'),
        }));
      if (rows.length === 0) throw new Error('No valid party rows found in TSV');
      return apiFetch<{ created: number; updated: number }>('/api/parties/bulk', {
        method: 'POST',
        body: JSON.stringify({ rows }),
      });
    },
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['parties'] });
      notify(`Pasted: ${res.created} created, ${res.updated} updated`);
    },
    onError: (err: Error) => notify(`Paste Error: ${err.message}`),
  });

  const columns = useMemo<ColumnDef<PartyRecord, unknown>[]>(
    () => [
      {
        id: 'name',
        header: 'Party Name',
        accessorKey: 'name',
        meta: {
          editable: true,
          inputType: 'text',
          getEditValue: (r) => r.name,
          parseEditValue: (raw) => (raw.trim() ? { name: raw.trim() } : null),
        } satisfies SpreadsheetColumnMeta<PartyRecord>,
        cell: (ctx) => <span className="font-semibold text-neutral-900">{ctx.row.original.name}</span>,
      },
      {
        id: 'type',
        header: 'Type',
        accessorKey: 'type',
        meta: {
          align: 'center',
          editable: true,
          inputType: 'select',
          options: PARTY_TYPES.map((t) => ({ label: t, value: t })),
          getEditValue: (r) => r.type,
          parseEditValue: (raw) => ({ type: raw as PartyType }),
        } satisfies SpreadsheetColumnMeta<PartyRecord>,
        cell: (ctx) => (
          <span className="rounded border border-red-200 bg-red-50 px-1.5 py-0.5 text-[10px] font-bold text-red-700">
            {ctx.row.original.type}
          </span>
        ),
      },
      {
        id: 'phone',
        header: 'Phone',
        accessorKey: 'phone',
        meta: {
          editable: true,
          inputType: 'text',
          getEditValue: (r) => r.phone,
          parseEditValue: (raw) => ({ phone: raw.trim() }),
        } satisfies SpreadsheetColumnMeta<PartyRecord>,
        cell: (ctx) => <span className="font-mono">{ctx.row.original.phone || '—'}</span>,
      },
      {
        id: 'gstin',
        header: 'GSTIN',
        accessorKey: 'gstin',
        meta: {
          editable: true,
          inputType: 'text',
          getEditValue: (r) => r.gstin,
          parseEditValue: (raw) => ({ gstin: raw.trim().toUpperCase() }),
        } satisfies SpreadsheetColumnMeta<PartyRecord>,
        cell: (ctx) => <span className="font-mono">{ctx.row.original.gstin || 'UNREG'}</span>,
      },
      {
        id: 'stateCode',
        header: 'State',
        accessorKey: 'stateCode',
        meta: {
          align: 'center',
          editable: true,
          inputType: 'select',
          options: INDIAN_STATES.map((s) => ({
            label: `${s.code} - ${s.name}`,
            value: s.code,
          })),
          getEditValue: (r) => r.stateCode,
          parseEditValue: (raw) => ({ stateCode: raw }),
        } satisfies SpreadsheetColumnMeta<PartyRecord>,
      },
      {
        id: 'address',
        header: 'Address',
        accessorKey: 'address',
        meta: {
          editable: true,
          inputType: 'text',
          getEditValue: (r) => r.address,
          parseEditValue: (raw) => ({ address: raw.trim() }),
        } satisfies SpreadsheetColumnMeta<PartyRecord>,
        cell: (ctx) => (
          <span className="inline-block max-w-[240px] truncate text-neutral-600">
            {ctx.row.original.address || '—'}
          </span>
        ),
      },
      {
        id: 'currentBalancePaise',
        header: 'Balance (+Recv / -Pay)',
        accessorKey: 'currentBalancePaise',
        meta: { align: 'right', editable: false } satisfies SpreadsheetColumnMeta<PartyRecord>,
        cell: (ctx) => {
          const bal = ctx.row.original.currentBalancePaise;
          return (
            <span
              className={`font-bold ${
                bal > 0 ? 'text-emerald-700' : bal < 0 ? 'text-red-600' : 'text-neutral-500'
              }`}
            >
              {formatINR(bal, true)}
            </span>
          );
        },
      },
    ],
    []
  );

  const copyTsvTemplate = async () => {
    const sample =
      'Name\tType\tPhone\tGSTIN\tStateCode\tAddress\tOpeningBalanceINR\n' +
      'Apex Stationers\tCUSTOMER\t9811122233\t27AABCA1122F1Z9\t27\tMumbai\t0';
    await navigator.clipboard.writeText(sample);
    notify('Sample Parties TSV copied! Click the grid & press Ctrl+V.');
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold tracking-tight text-neutral-900">
            Parties Master Sheet
          </h1>
          <p className="text-xs text-neutral-500">
            Positive balance = Receivable from customer • Negative balance = Payable to supplier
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
              setNewParty((prev) => ({
                ...prev,
                stateCode: profile?.stateCode ?? prev.stateCode,
              }));
              setShowAdd(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3.5 py-2 text-xs font-bold text-white shadow-sm hover:bg-red-700"
          >
            <Plus className="h-4 w-4" />
            Add Party
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-100 bg-white p-3 shadow-sm">
        <div className="relative flex-1 min-w-[240px]">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-red-500" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by party name, phone, or GSTIN..."
            className="w-full rounded-lg border border-red-200 bg-red-50/20 py-1.5 pl-9 pr-3 text-xs outline-none focus:border-red-600 focus:bg-white"
          />
        </div>
        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
          className="rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-semibold outline-none focus:border-red-600"
        >
          <option value="">All Party Types</option>
          {PARTY_TYPES.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
        {toast && (
          <span className="rounded-lg bg-red-600 px-3 py-1 text-xs font-semibold text-white">
            {toast}
          </span>
        )}
      </div>

      {isLoading ? (
        <div className="rounded-xl border border-red-100 bg-white p-8 text-center text-sm text-neutral-500">
          Loading parties sheet...
        </div>
      ) : (
        <SpreadsheetGrid
          data={parties}
          columns={columns}
          onCommitCell={async (row, _colId, patch) => {
            await patchMutation.mutateAsync({ id: row._id, patch });
          }}
          onPasteTsv={async (rows) => {
            await bulkPasteMutation.mutateAsync(rows);
          }}
          renderRowActions={(party) => (
            <button
              type="button"
              onClick={() => setLedgerParty(party)}
              className="rounded border border-red-200 bg-white px-2.5 py-0.5 text-[11px] font-semibold text-red-700 hover:bg-red-600 hover:text-white"
            >
              <BookOpen className="inline h-3 w-3 mr-1" />
              Ledger
            </button>
          )}
        />
      )}

      {/* Add Party Modal */}
      <Modal
        open={showAdd}
        onClose={() => setShowAdd(false)}
        title="Add Customer / Supplier Party"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createMutation.mutate();
          }}
          className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs"
        >
          <div className="sm:col-span-2">
            <label className="mb-1 block font-semibold">Party Name *</label>
            <input
              required
              value={newParty.name}
              onChange={(e) => setNewParty({ ...newParty, name: e.target.value })}
              className="w-full rounded-lg border border-red-200 px-3 py-2 outline-none focus:border-red-600"
            />
          </div>
          <div>
            <label className="mb-1 block font-semibold">Type</label>
            <select
              value={newParty.type}
              onChange={(e) => setNewParty({ ...newParty, type: e.target.value as PartyType })}
              className="w-full rounded-lg border border-red-200 px-3 py-2 outline-none focus:border-red-600"
            >
              {PARTY_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block font-semibold">Phone</label>
            <input
              value={newParty.phone}
              onChange={(e) => setNewParty({ ...newParty, phone: e.target.value })}
              className="w-full rounded-lg border border-red-200 px-3 py-2 outline-none focus:border-red-600"
            />
          </div>
          <div>
            <label className="mb-1 block font-semibold">GSTIN (15 chars)</label>
            <input
              value={newParty.gstin}
              onChange={(e) => setNewParty({ ...newParty, gstin: e.target.value.toUpperCase() })}
              className="w-full rounded-lg border border-red-200 px-3 py-2 font-mono outline-none focus:border-red-600"
            />
          </div>
          <div>
            <label className="mb-1 block font-semibold">State</label>
            <select
              value={newParty.stateCode}
              onChange={(e) => setNewParty({ ...newParty, stateCode: e.target.value })}
              className="w-full rounded-lg border border-red-200 px-3 py-2 outline-none focus:border-red-600"
            >
              {INDIAN_STATES.map((s) => (
                <option key={s.code} value={s.code}>
                  {s.code} - {s.name}
                </option>
              ))}
            </select>
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1 block font-semibold">Address</label>
            <input
              value={newParty.address}
              onChange={(e) => setNewParty({ ...newParty, address: e.target.value })}
              className="w-full rounded-lg border border-red-200 px-3 py-2 outline-none focus:border-red-600"
            />
          </div>
          <div>
            <label className="mb-1 block font-semibold">
              Opening Balance ₹ (+Recv / -Pay)
            </label>
            <input
              type="number"
              step="0.01"
              value={newParty.openingBalanceRupees}
              onChange={(e) =>
                setNewParty({ ...newParty, openingBalanceRupees: e.target.value })
              }
              className="w-full rounded-lg border border-red-200 px-3 py-2 outline-none focus:border-red-600"
            />
          </div>
          <div className="sm:col-span-2 flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setShowAdd(false)}
              className="rounded-lg border border-neutral-300 px-4 py-2 font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={createMutation.isPending}
              className="rounded-lg bg-red-600 px-4 py-2 font-bold text-white hover:bg-red-700"
            >
              Create Party
            </button>
          </div>
        </form>
      </Modal>

      {/* PartyLedger Modal */}
      <Modal
        open={Boolean(ledgerParty)}
        onClose={() => {
          setLedgerParty(null);
          setLedgerFrom('');
          setLedgerTo('');
        }}
        title={`Immutable PartyLedger — ${ledgerParty?.name ?? ''}`}
        subtitle={`Current Balance: ${formatINR(ledgerData?.party.currentBalancePaise ?? ledgerParty?.currentBalancePaise ?? 0, true)}`}
        maxWidthClass="max-w-4xl"
      >
        <div className="space-y-3">
          {/* Date-to-Date Filter & PDF Download Toolbar */}
          <div className="flex flex-wrap items-end justify-between gap-3 rounded-xl border border-red-100 bg-red-50/40 p-3 text-xs">
            <div className="flex flex-wrap items-end gap-2">
              <div>
                <label className="mb-1 block text-[11px] font-bold text-neutral-600">
                  From Date
                </label>
                <input
                  type="date"
                  value={ledgerFrom}
                  onChange={(e) => setLedgerFrom(e.target.value)}
                  className="rounded-lg border border-red-200 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-red-600"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-bold text-neutral-600">
                  To Date
                </label>
                <input
                  type="date"
                  value={ledgerTo}
                  onChange={(e) => setLedgerTo(e.target.value)}
                  className="rounded-lg border border-red-200 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-red-600"
                />
              </div>
              <div className="flex items-center gap-1 pb-0.5">
                <button
                  type="button"
                  onClick={() => {
                    const today = getTodayLocalDate();
                    setLedgerFrom(today);
                    setLedgerTo(today);
                  }}
                  className="rounded-md border border-red-200 bg-white px-2 py-1.5 font-semibold text-red-700 hover:bg-red-50"
                >
                  Today
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setLedgerFrom(getMonthStartLocalDate());
                    setLedgerTo(getTodayLocalDate());
                  }}
                  className="rounded-md border border-red-200 bg-white px-2 py-1.5 font-semibold text-red-700 hover:bg-red-50"
                >
                  This Month
                </button>
                {(ledgerFrom || ledgerTo) && (
                  <button
                    type="button"
                    onClick={() => {
                      setLedgerFrom('');
                      setLedgerTo('');
                    }}
                    className="rounded-md border border-neutral-200 bg-white px-2 py-1.5 font-semibold text-neutral-600 hover:bg-neutral-100"
                  >
                    All Dates
                  </button>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={handleDownloadLedgerPdf}
              disabled={isLedgerFetching || isInvalidLedgerRange || !ledgerData}
              className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3.5 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5" />
              Download PDF
            </button>
          </div>

          {isInvalidLedgerRange && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
              From Date must be on or before To Date.
            </div>
          )}

          {ledgerData?.summary && !isInvalidLedgerRange && (
            <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
              <div className="rounded-lg border border-neutral-200 bg-white px-3 py-2">
                <div className="text-[11px] font-semibold text-neutral-500">Opening Balance</div>
                <div className="font-bold tabular-nums text-neutral-900">
                  {formatINR(ledgerData.summary.openingBalancePaise, true)}
                </div>
              </div>
              <div className="rounded-lg border border-neutral-200 bg-white px-3 py-2">
                <div className="text-[11px] font-semibold text-neutral-500">Period Debit (+)</div>
                <div className="font-bold tabular-nums text-red-700">
                  {formatINR(ledgerData.summary.totalDebitPaise)}
                </div>
              </div>
              <div className="rounded-lg border border-neutral-200 bg-white px-3 py-2">
                <div className="text-[11px] font-semibold text-neutral-500">Period Credit (-)</div>
                <div className="font-bold tabular-nums text-emerald-700">
                  {formatINR(ledgerData.summary.totalCreditPaise)}
                </div>
              </div>
              <div className="rounded-lg border border-red-200 bg-red-50/50 px-3 py-2">
                <div className="text-[11px] font-semibold text-red-700">Closing Balance</div>
                <div className="font-bold tabular-nums text-red-700">
                  {formatINR(ledgerData.summary.closingBalancePaise, true)}
                </div>
              </div>
            </div>
          )}

          <div className="max-h-[55vh] overflow-auto rounded-lg border border-neutral-200">
            <table className="w-full border-collapse text-xs">
              <thead className="sticky top-0 bg-red-600 text-white">
                <tr>
                  <th className="px-3 py-2 text-left">Date</th>
                  <th className="px-3 py-2 text-left">Type</th>
                  <th className="px-3 py-2 text-left">Ref #</th>
                  <th className="px-3 py-2 text-right">Debit (+)</th>
                  <th className="px-3 py-2 text-right">Credit (-)</th>
                  <th className="px-3 py-2 text-right">Balance</th>
                  <th className="px-3 py-2 text-left">Note</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200">
                {ledgerData?.summary && !isLedgerFetching && (
                  <tr className="bg-amber-50/60 font-semibold text-neutral-800">
                    <td className="px-3 py-2 text-neutral-600">
                      {ledgerFrom ? ledgerFrom : 'Start'}
                    </td>
                    <td className="px-3 py-2 font-bold text-neutral-800">OPENING B/F</td>
                    <td className="px-3 py-2 font-mono text-neutral-500">—</td>
                    <td className="px-3 py-2 text-right tabular-nums text-neutral-400">—</td>
                    <td className="px-3 py-2 text-right tabular-nums text-neutral-400">—</td>
                    <td className="px-3 py-2 text-right font-extrabold tabular-nums text-neutral-900">
                      {formatINR(ledgerData.summary.openingBalancePaise, true)}
                    </td>
                    <td className="px-3 py-2 text-neutral-600">Opening Balance</td>
                  </tr>
                )}
                {(ledgerData?.ledger ?? []).map((row) => (
                  <tr key={row._id}>
                    <td className="px-3 py-2 text-neutral-600">
                      {new Date(row.createdAt).toLocaleString('en-IN')}
                    </td>
                    <td className="px-3 py-2 font-semibold">{row.refType}</td>
                    <td className="px-3 py-2 font-mono text-red-700">{row.refNumber}</td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      {row.debitPaise > 0 ? formatINR(row.debitPaise) : '—'}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums text-emerald-700">
                      {row.creditPaise > 0 ? formatINR(row.creditPaise) : '—'}
                    </td>
                    <td className="px-3 py-2 text-right font-bold tabular-nums">
                      {formatINR(row.balanceAfterPaise, true)}
                    </td>
                    <td className="px-3 py-2 text-neutral-600">{row.note}</td>
                  </tr>
                ))}
                {(ledgerData?.ledger ?? []).length === 0 && !isLedgerFetching && (
                  <tr>
                    <td colSpan={7} className="py-6 text-center text-neutral-500">
                      {ledgerFrom || ledgerTo
                        ? 'No ledger movements in selected date range.'
                        : 'No ledger movements yet.'}
                    </td>
                  </tr>
                )}
              </tbody>
              {ledgerData?.summary && !isLedgerFetching && (
                <tfoot className="sticky bottom-0 border-t-2 border-red-200 bg-red-50 text-xs font-extrabold">
                  <tr>
                    <td colSpan={3} className="px-3 py-2.5 text-red-800">
                      Closing Balance / Period Totals ({(ledgerData.ledger ?? []).length} entries)
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums text-red-700">
                      {formatINR(ledgerData.summary.totalDebitPaise)}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums text-emerald-700">
                      {formatINR(ledgerData.summary.totalCreditPaise)}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums text-red-700">
                      {formatINR(ledgerData.summary.closingBalancePaise, true)}
                    </td>
                    <td className="px-3 py-2.5 text-[11px] font-semibold text-neutral-600">
                      {ledgerData.summary.closingBalancePaise > 0
                        ? 'Receivable'
                        : ledgerData.summary.closingBalancePaise < 0
                          ? 'Payable'
                          : 'Settled'}
                    </td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </div>
      </Modal>
    </div>
  );
}
