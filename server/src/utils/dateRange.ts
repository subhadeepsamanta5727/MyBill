import { AppError } from '../middleware/errorHandler.js';

/** Parses YYYY-MM-DD into a start/end-of-day Date honoring optional browser tzOffsetMinutes. */
export function parseLocalDateBoundary(
  dateStr: string | undefined,
  endOfDay: boolean,
  tzOffsetMinutes?: number
): Date | undefined {
  if (!dateStr) return undefined;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!match) {
    throw new AppError(400, 'Invalid date format (expected YYYY-MM-DD)');
  }
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const hrs = endOfDay ? 23 : 0;
  const mins = endOfDay ? 59 : 0;
  const secs = endOfDay ? 59 : 0;
  const ms = endOfDay ? 999 : 0;
  if (tzOffsetMinutes !== undefined && Number.isFinite(tzOffsetMinutes)) {
    return new Date(Date.UTC(year, month, day, hrs, mins, secs, ms) + tzOffsetMinutes * 60_000);
  }
  return new Date(year, month, day, hrs, mins, secs, ms);
}

/** Extracts and validates from/to Date boundaries from HTTP query parameters. */
export function parseDateRangeFromQuery(query: Record<string, unknown>): {
  fromStr?: string;
  toStr?: string;
  fromDate?: Date;
  toDate?: Date;
} {
  const fromStr =
    typeof query.from === 'string' && query.from.trim() ? query.from.trim() : undefined;
  const toStr =
    typeof query.to === 'string' && query.to.trim() ? query.to.trim() : undefined;
  const tzRaw = typeof query.tzOffset === 'string' ? Number(query.tzOffset) : undefined;
  const tzOffsetMinutes =
    tzRaw !== undefined && Number.isFinite(tzRaw) && Math.abs(tzRaw) <= 840 ? tzRaw : undefined;

  const fromDate = parseLocalDateBoundary(fromStr, false, tzOffsetMinutes);
  const toDate = parseLocalDateBoundary(toStr, true, tzOffsetMinutes);
  if (fromDate && toDate && fromDate > toDate) {
    throw new AppError(400, 'From date cannot be after To date');
  }
  return { fromStr, toStr, fromDate, toDate };
}
