export interface DayCount {
  date: string; // "YYYY-MM-DD"
  count: number;
}

/**
 * Expand sparse per-day rows into exactly `days` consecutive UTC buckets
 * ending on `today`, oldest first, zero-filling gaps. Rows outside the
 * window are ignored; a row's `date` must be "YYYY-MM-DD".
 *
 * Keys are UTC calendar dates (`toISOString().slice(0, 10)`), matching the
 * SQL `to_char(created_at, 'YYYY-MM-DD')` produced from the container's UTC
 * clock — `created_at` is a plain (non-tz) timestamp stored at the
 * container's UTC wall clock, so no timezone conversion is needed here.
 */
export function buildDailyCounts(
  rows: readonly DayCount[],
  today: Date,
  days = 30,
): DayCount[] {
  const countsByDate = new Map(rows.map((row) => [row.date, row.count]));

  // Anchor on today's UTC calendar date (midnight UTC) so day-stepping via
  // setUTCDate never drifts across a DST-like offset (UTC has none, but this
  // keeps the arithmetic exact regardless of the input Date's time-of-day).
  const todayUtc = new Date(
    Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()),
  );

  const result: DayCount[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const bucket = new Date(todayUtc);
    bucket.setUTCDate(bucket.getUTCDate() - i);
    const date = bucket.toISOString().slice(0, 10);
    result.push({ date, count: countsByDate.get(date) ?? 0 });
  }
  return result;
}
