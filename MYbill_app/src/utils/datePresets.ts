export type DateFilterPreset = 'TODAY' | 'WEEK' | 'MONTH' | 'YEAR' | 'ALL';

function toLocalYmd(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getPresetDateRange(preset: DateFilterPreset): {
  from: string;
  to: string;
  tzOffset: number;
} {
  const now = new Date();
  const tzOffset = now.getTimezoneOffset();
  const today = toLocalYmd(now);

  if (preset === 'TODAY') {
    return { from: today, to: today, tzOffset };
  }
  if (preset === 'WEEK') {
    const start = new Date(now);
    const day = start.getDay();
    const diff = day === 0 ? -6 : 1 - day;
    start.setDate(start.getDate() + diff);
    return { from: toLocalYmd(start), to: today, tzOffset };
  }
  if (preset === 'MONTH') {
    const start = new Date(now.getFullYear(), now.getMonth(), 1);
    return { from: toLocalYmd(start), to: today, tzOffset };
  }
  if (preset === 'YEAR') {
    const start = new Date(now.getFullYear(), 0, 1);
    return { from: toLocalYmd(start), to: today, tzOffset };
  }
  return { from: '', to: '', tzOffset };
}

export function buildDateQueryString(preset: DateFilterPreset, extra: Record<string, string> = {}): string {
  const { from, to, tzOffset } = getPresetDateRange(preset);
  const parts: string[] = [];
  if (from) parts.push(`from=${encodeURIComponent(from)}`);
  if (to) parts.push(`to=${encodeURIComponent(to)}`);
  if (from || to) parts.push(`tzOffset=${encodeURIComponent(String(tzOffset))}`);
  for (const [k, v] of Object.entries(extra)) {
    if (v) parts.push(`${encodeURIComponent(k)}=${encodeURIComponent(v)}`);
  }
  return parts.length > 0 ? `?${parts.join('&')}` : '';
}

export function formatShortDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return iso;
  }
}
