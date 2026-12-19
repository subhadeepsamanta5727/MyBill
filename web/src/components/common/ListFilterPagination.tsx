import { Calendar, ChevronLeft, ChevronRight } from 'lucide-react';
import { getTodayLocalDate } from '../../store/posStore';

export type DatePreset = 'TODAY' | 'THIS_WEEK' | 'THIS_MONTH' | 'THIS_YEAR' | 'ALL';

function formatLocalYmd(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function getMonthStartLocalDate(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
}

export function getWeekStartLocalDate(): string {
  const now = new Date();
  const day = now.getDay();
  const diffToMonday = day === 0 ? 6 : day - 1;
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - diffToMonday);
  return formatLocalYmd(start);
}

export function getYearStartLocalDate(): string {
  const now = new Date();
  return `${now.getFullYear()}-01-01`;
}

export function getDatePresetRange(preset: DatePreset): { from: string; to: string } {
  const today = getTodayLocalDate();
  switch (preset) {
    case 'TODAY':
      return { from: today, to: today };
    case 'THIS_WEEK':
      return { from: getWeekStartLocalDate(), to: today };
    case 'THIS_MONTH':
      return { from: getMonthStartLocalDate(), to: today };
    case 'THIS_YEAR':
      return { from: getYearStartLocalDate(), to: today };
    case 'ALL':
    default:
      return { from: '', to: '' };
  }
}

export function buildDatePresetQuery(preset: DatePreset): URLSearchParams {
  const params = new URLSearchParams();
  params.set('tzOffset', String(new Date().getTimezoneOffset()));
  const { from, to } = getDatePresetRange(preset);
  if (from) params.set('from', from);
  if (to) params.set('to', to);
  return params;
}

export function paginateSlice<T>(rows: T[], page: number, pageSize: number): {
  items: T[];
  safePage: number;
  totalPages: number;
} {
  const totalPages = Math.max(1, Math.ceil(rows.length / pageSize));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const start = (safePage - 1) * pageSize;
  return {
    items: rows.slice(start, start + pageSize),
    safePage,
    totalPages,
  };
}

interface DatePresetFilterBarProps {
  value: DatePreset;
  onChange: (preset: DatePreset) => void;
}

const PRESETS: { id: DatePreset; label: string }[] = [
  { id: 'ALL', label: 'All' },
  { id: 'TODAY', label: 'Today' },
  { id: 'THIS_WEEK', label: 'This Week' },
  { id: 'THIS_MONTH', label: 'This Month' },
  { id: 'THIS_YEAR', label: 'This Year' },
];

export function DatePresetFilterBar({ value, onChange }: DatePresetFilterBarProps) {
  return (
    <div className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50/40 px-2.5 py-1.5 text-xs focus-within:border-red-600">
      <Calendar className="h-3.5 w-3.5 text-red-600 shrink-0" />
      <select
        value={value}
        onChange={(e) => onChange(e.target.value as DatePreset)}
        aria-label="Date range filter"
        className="bg-transparent font-bold text-red-700 outline-none cursor-pointer"
      >
        {PRESETS.map((p) => (
          <option key={p.id} value={p.id} className="text-neutral-900">
            Filter: {p.label}
          </option>
        ))}
      </select>
    </div>
  );
}

interface PaginationBarProps {
  page: number;
  pageSize: number;
  totalItems: number;
  onPageChange: (nextPage: number) => void;
  onPageSizeChange: (nextSize: number) => void;
}

export function PaginationBar({
  page,
  pageSize,
  totalItems,
  onPageChange,
  onPageSizeChange,
}: PaginationBarProps) {
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const startIdx = totalItems === 0 ? 0 : (safePage - 1) * pageSize + 1;
  const endIdx = Math.min(totalItems, safePage * pageSize);

  const pageNumbers: (number | 'ellipsis')[] = [];
  for (let p = 1; p <= totalPages; p += 1) {
    if (p === 1 || p === totalPages || Math.abs(p - safePage) <= 1) {
      pageNumbers.push(p);
    } else if (pageNumbers[pageNumbers.length - 1] !== 'ellipsis') {
      pageNumbers.push('ellipsis');
    }
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-100 bg-white px-3.5 py-2.5 text-xs shadow-sm">
      <div className="flex items-center gap-3 text-neutral-600 tabular-nums">
        <span>
          Showing <strong className="text-neutral-900">{startIdx}</strong>–
          <strong className="text-neutral-900">{endIdx}</strong> of{' '}
          <strong className="text-neutral-900">{totalItems}</strong>
        </span>
        <select
          aria-label="Rows per page"
          value={pageSize}
          onChange={(e) => {
            onPageSizeChange(Number(e.target.value));
            onPageChange(1);
          }}
          className="rounded-md border border-red-200 bg-white px-2 py-1 text-xs font-semibold text-neutral-800 outline-none focus:border-red-600"
        >
          <option value={10}>10 / page</option>
          <option value={20}>20 / page</option>
          <option value={50}>50 / page</option>
          <option value={100}>100 / page</option>
        </select>
      </div>

      <div className="flex items-center gap-1">
        <button
          type="button"
          disabled={safePage <= 1}
          onClick={() => onPageChange(safePage - 1)}
          className="inline-flex items-center gap-1 rounded-md border border-red-200 bg-white px-2.5 py-1 font-semibold text-neutral-700 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <ChevronLeft className="h-3.5 w-3.5" />
          Prev
        </button>

        {pageNumbers.map((entry, idx) =>
          entry === 'ellipsis' ? (
            <span key={`e-${idx}`} className="px-1.5 text-neutral-400">
              ...
            </span>
          ) : (
            <button
              key={entry}
              type="button"
              onClick={() => onPageChange(entry)}
              className={`min-w-[28px] rounded-md px-2 py-1 font-bold tabular-nums transition ${
                entry === safePage
                  ? 'bg-red-600 text-white shadow-sm'
                  : 'border border-red-100 bg-white text-neutral-700 hover:bg-red-50'
              }`}
            >
              {entry}
            </button>
          )
        )}

        <button
          type="button"
          disabled={safePage >= totalPages}
          onClick={() => onPageChange(safePage + 1)}
          className="inline-flex items-center gap-1 rounded-md border border-red-200 bg-white px-2.5 py-1 font-semibold text-neutral-700 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-40"
        >
          Next
          <ChevronRight className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
