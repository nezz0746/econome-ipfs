# Overview: Files-per-Day Chart + Compact Links

**Date:** 2026-07-21
**Status:** Approved

## Goal

Two changes to the dashboard Overview page (`/dashboard`):

1. Add a **bar chart of files uploaded per day over the last 30 days**.
2. **Aggregate** the two full-width link cards (IPFS Gateway, API Docs) into
   a single compact card and move it to the bottom — they currently dominate
   the top of the page.

## Decisions (locked)

| Question | Decision |
|---|---|
| Chart type | **Bar chart** (one bar per day) via the shadcn `ChartContainer` + recharts `BarChart`, matching the existing `contribution-chart.tsx` conventions. |
| Window | Last **30 days**, oldest→newest left→right, one bucket per day including today. |
| Zero-fill | Days with no uploads render as **empty bars (count 0)** — never dropped. A pure, unit-tested function guarantees exactly 30 buckets. |
| Placement (chart) | Beside the stats: on `lg`+ a 2-column grid with the four stat tiles (2×2) on the left and the chart card on the right; stacked (stats then chart) below `lg`. |
| Links | Gateway + API Docs merged into one compact card ("Links"), moved to the **bottom** of the page. API Docs row still hidden when `API_PUBLIC_URL` is empty. |
| Data source | Direct Postgres read in the server component (same pattern as the Files page's `getDb()` query), not the API BFF. |

## Architecture

### 1. Pure bucketing — `apps/web/lib/daily-counts.ts` (new)

```ts
export interface DayCount { date: string; count: number } // date = "YYYY-MM-DD"

/**
 * Expand sparse per-day rows into exactly `days` consecutive UTC buckets
 * ending on `today`, oldest first, zero-filling gaps. Rows outside the
 * window are ignored; a row's `date` must be "YYYY-MM-DD".
 */
export function buildDailyCounts(
  rows: readonly DayCount[],
  today: Date,
  days = 30,
): DayCount[];
```

- Keys are UTC calendar dates (`toISOString().slice(0, 10)`), matching the
  SQL `to_char(created_at, 'YYYY-MM-DD')` produced from the container's UTC
  clock. `today` is injected so the function is deterministic under test.
- `createdAt` is a plain `timestamp` (not `timestamptz`) stored at the
  container's UTC wall clock, so no timezone conversion is needed on either
  side — both use the naive UTC date.

### 2. Server query (in the Overview page)

Grouped in SQL so only non-empty days cross the wire:

```sql
SELECT to_char(created_at, 'YYYY-MM-DD') AS date, count(*)::int AS count
FROM uploads
WHERE created_at >= current_date - interval '29 days'
GROUP BY date
```

Expressed with Drizzle's `sql` helper + `getDb()`. Wrapped in its own
try/catch: a DB hiccup must degrade the chart to a friendly message, not blow
up the whole page (the existing cluster-error path is separate — the chart
reads Postgres, not the cluster API).

### 3. Chart component — `apps/web/components/files-per-day-chart.tsx` (new, client)

- `"use client"`; recharts `BarChart` inside `ChartContainer` with a
  `ChartConfig` (`count` → `var(--chart-1)`), mirroring `contribution-chart.tsx`.
- X axis: `date` formatted `"MMM d"` (`minTickGap` so 30 labels don't crowd).
- Y axis: integer counts (`allowDecimals={false}`), narrow width.
- Tooltip: full date + count via `ChartTooltipContent`.
- Props: `{ data: DayCount[] }`. If every bucket is 0, render a muted
  "No files uploaded in the last 30 days." message instead of an empty chart
  (mirrors the `contribution-chart.tsx` `< 2` guard style).

### 4. Aggregated Links card — in the Overview page

Replace the two separate `<Card className="mb-4">` blocks (Gateway, API Docs)
with a single compact card at the **bottom** of the page:

- Title "Links".
- One dense row per link: small label ("Gateway" / "API Docs"), truncated
  `code` URL, `CopyButton`, and an open-in-new-tab `Button` (existing
  `ExternalLink` / `BookOpen` icons).
- The API Docs row is conditional on `API_DOCS_URL` (unchanged logic).

### Resulting page order + layout

PageHeader → live pinning progress (if any) → **stats + chart row** →
**compact Links card**.

The stats + chart row (shown only when there is no cluster error — the error
card keeps its own full-width path):

```
<div className="grid gap-4 lg:grid-cols-2">
  <div className="grid grid-cols-2 gap-4"> … 4 stat tiles (2×2) … </div>
  <Card className="…"> … FilesPerDayChart … </Card>
</div>
```

- `lg`+: two columns — stats (2×2) left, chart right.
- below `lg`: single column — the stat block stacks above the chart.
- The chart card fills its column height (`h-full`, flex body) so it lines up
  with the 2×2 stats block on wide screens.
- The stat tiles keep their existing markup; only the surrounding grid
  changes (the old `sm:grid-cols-2 lg:grid-cols-4` full-width grid is
  replaced by the left column above).

## Testing

- `apps/web/lib/daily-counts.test.ts` (vitest picks up `lib/**/*.test.ts`):
  - exactly `days` buckets returned, oldest→newest;
  - a sparse input zero-fills the gaps;
  - a row on `today` and a row on the window's first day both land correctly;
  - a row older than the window is excluded;
  - empty input → all zeros;
  - deterministic given a fixed `today` (no reliance on the real clock).
- Page + chart verified by gates + `pnpm --filter web build`, and a live
  SQL-layer check of the grouping query against seeded rows (the dashboard
  needs a session, so verify the query at the DB layer as prior features did).

## Out of scope

- Per-tag / per-source breakdown, cumulative totals, selectable ranges.
- Bytes-per-day (this counts files, matching the request).
- Moving the pinning-progress card (only the link cards move).
