import { getDb, uploads } from "@repo/db";
import { sql } from "drizzle-orm";
import {
  AlertTriangle,
  BookOpen,
  Database,
  ExternalLink,
  Network,
  Wifi,
} from "lucide-react";

import { AutoRefresh } from "@/components/auto-refresh";
import { CopyButton } from "@/components/copy-button";
import { FilesPerDayChart } from "@/components/files-per-day-chart";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getOverview, getPinProgress, type PinProgress } from "@/lib/api";
import { buildDailyCounts, type DayCount } from "@/lib/daily-counts";

export const dynamic = "force-dynamic";

const GATEWAY_URL = process.env.IPFS_GATEWAY_URL ?? "http://localhost:8081";

// Browser-reachable API base. Empty (prod default until a domain is
// attached) hides the docs card — never render a broken link.
const API_PUBLIC_URL = (
  process.env.API_PUBLIC_URL ?? "http://localhost:8080"
).replace(/\/$/, "");
const API_DOCS_URL = API_PUBLIC_URL ? `${API_PUBLIC_URL}/docs` : null;

export default async function OverviewPage() {
  let overview: Awaited<ReturnType<typeof getOverview>> | null = null;
  let progress: PinProgress | null = null;
  let error: string | null = null;
  try {
    [overview, progress] = await Promise.all([getOverview(), getPinProgress()]);
  } catch (err) {
    error = err instanceof Error ? err.message : "Cluster unreachable";
  }

  // Reads Postgres directly (not the cluster API), so it gets its own
  // try/catch — a DB hiccup degrades only the chart, not the whole page.
  let dailyCounts: DayCount[] | null = null;
  let chartError: string | null = null;
  try {
    const db = getDb();
    // Read the clock once and derive the window start from it (as a UTC date),
    // so the SQL boundary and the JS bucketing agree on the same 30 UTC days —
    // no dependence on the DB session timezone (`current_date`) and no
    // midnight-rollover race between two separate clock reads.
    const now = new Date();
    const windowStart = new Date(now);
    windowStart.setUTCDate(windowStart.getUTCDate() - 29);
    const windowStartDate = windowStart.toISOString().slice(0, 10);
    const rows = await db
      .select({
        date: sql<string>`to_char(${uploads.createdAt}, 'YYYY-MM-DD')`.as(
          "date",
        ),
        count: sql<number>`count(*)::int`,
      })
      .from(uploads)
      .where(sql`${uploads.createdAt} >= ${windowStartDate}::date`)
      .groupBy(sql`date`);
    dailyCounts = buildDailyCounts(rows, now, 30);
  } catch (err) {
    chartError =
      err instanceof Error ? err.message : "Could not load chart data";
  }

  const inFlight = progress ? progress.pinning + progress.queued : 0;

  const stats = [
    { label: "Peers", value: overview?.peerCount ?? 0, icon: Network },
    { label: "Online", value: overview?.onlinePeers ?? 0, icon: Wifi },
    { label: "Pinned CIDs", value: overview?.totalPins ?? 0, icon: Database },
    {
      label: "Under-replicated",
      value: overview?.underReplicated ?? 0,
      icon: AlertTriangle,
    },
  ];

  return (
    <>
      <PageHeader
        title="Overview"
        description="Live state of the Econome collaborative cluster."
      />

      {/* Keep progress live while a migration/pin is in flight. */}
      {inFlight > 0 ? <AutoRefresh seconds={8} /> : null}

      {progress && progress.total > 0 ? (
        <Card className="mb-4">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">
              {inFlight > 0 ? "Pinning in progress" : "Pinset"}
            </CardTitle>
            <span className="text-sm text-muted-foreground tabular-nums">
              {progress.pinned.toLocaleString()} /{" "}
              {progress.total.toLocaleString()} pinned
            </span>
          </CardHeader>
          <CardContent className="space-y-2">
            <div className="h-2 w-full overflow-hidden bg-secondary">
              <div
                className="h-full bg-primary transition-all"
                style={{
                  width: `${
                    progress.total > 0
                      ? Math.round((progress.pinned / progress.total) * 100)
                      : 0
                  }%`,
                }}
              />
            </div>
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground tabular-nums">
              <span>✓ {progress.pinned.toLocaleString()} pinned</span>
              {progress.pinning > 0 ? (
                <span>⟳ {progress.pinning.toLocaleString()} pinning</span>
              ) : null}
              {progress.queued > 0 ? (
                <span>… {progress.queued.toLocaleString()} queued</span>
              ) : null}
              {progress.error > 0 ? (
                <span className="text-destructive">
                  ✕ {progress.error.toLocaleString()} error
                </span>
              ) : null}
              {inFlight > 0 ? (
                <span className="text-primary">live · updates every 8s</span>
              ) : null}
            </div>
          </CardContent>
        </Card>
      ) : null}

      {error ? (
        <Card className="border-destructive/50">
          <CardHeader>
            <CardTitle className="text-destructive">
              Could not reach the cluster API
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="font-mono text-sm text-muted-foreground">{error}</p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="grid grid-cols-2 gap-4">
            {stats.map((stat) => (
              <Card key={stat.label}>
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                  <CardTitle className="text-sm font-medium text-muted-foreground">
                    {stat.label}
                  </CardTitle>
                  <stat.icon className="size-4 text-muted-foreground" />
                </CardHeader>
                <CardContent>
                  <div className="text-3xl font-bold">{stat.value}</div>
                </CardContent>
              </Card>
            ))}
          </div>

          <Card className="flex h-full flex-col">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium">
                Files uploaded (last 30 days)
              </CardTitle>
            </CardHeader>
            <CardContent className="flex-1">
              {chartError ? (
                <p className="text-sm text-muted-foreground">
                  Could not load chart data.
                </p>
              ) : (
                <FilesPerDayChart data={dailyCounts ?? []} />
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* Aggregated Gateway + API Docs links. */}
      <Card className="mt-4">
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-medium">Links</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          <div className="flex items-center gap-2">
            <span className="w-16 shrink-0 text-xs text-muted-foreground">
              Gateway
            </span>
            <code className="min-w-0 flex-1 truncate font-mono text-sm">
              {GATEWAY_URL}
            </code>
            <CopyButton value={GATEWAY_URL} label="Gateway URL copied" />
            <Button
              variant="ghost"
              size="icon"
              className="size-7"
              aria-label="Open gateway"
              render={<a href={GATEWAY_URL} target="_blank" rel="noreferrer" />}
            >
              <ExternalLink className="size-3.5" />
            </Button>
          </div>

          {API_DOCS_URL ? (
            <div className="flex items-center gap-2">
              <span className="w-16 shrink-0 text-xs text-muted-foreground">
                API Docs
              </span>
              <code className="min-w-0 flex-1 truncate font-mono text-sm">
                {API_DOCS_URL}
              </code>
              <CopyButton value={API_DOCS_URL} label="Docs URL copied" />
              <Button
                variant="ghost"
                size="icon"
                className="size-7"
                aria-label="Open API docs"
                render={
                  <a href={API_DOCS_URL} target="_blank" rel="noreferrer" />
                }
              >
                <BookOpen className="size-3.5" />
              </Button>
            </div>
          ) : null}
        </CardContent>
      </Card>
    </>
  );
}
