export interface ScraperCounts {
  searched: number | null;
  enriched: number | null;
  passed: number | null;
  saved: number;
}

export interface ScraperSummary {
  query: string;
  fetchedAt: string | null;
  paramsLabel: string;
  counts: ScraperCounts;
  quotaUsed: number;
  filePath: string | null;
}

function numberOrNull(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function numberOrZero(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

function stringOrFallback(value: unknown, fallback: string): string {
  return typeof value === "string" && value.length > 0 ? value : fallback;
}

export function summarizeScraperPayload(
  payload: unknown,
  filePath?: string | null,
): ScraperSummary {
  const data = payload && typeof payload === "object" ? payload : {};
  const record = data as Record<string, unknown>;
  const params =
    record.params && typeof record.params === "object"
      ? (record.params as Record<string, unknown>)
      : {};
  const diagnostics =
    record.diagnostics && typeof record.diagnostics === "object"
      ? (record.diagnostics as Record<string, unknown>)
      : {};
  const candidates = Array.isArray(record.candidates) ? record.candidates : [];
  const regions = Array.isArray(params.regions)
    ? params.regions.filter((r): r is string => typeof r === "string")
    : [];

  const days = numberOrZero(params.days) || 30;
  const videoType = stringOrFallback(params.type, "all");
  const top = numberOrZero(params.top) || candidates.length;
  const saved = numberOrNull(diagnostics.saved) ?? candidates.length;

  return {
    query: stringOrFallback(record.query, ""),
    fetchedAt: typeof record.fetched_at === "string" ? record.fetched_at : null,
    paramsLabel: `${days}d · ${videoType} · ${regions.join("+") || "all"} · top ${top}`,
    counts: {
      searched: numberOrNull(diagnostics.searched),
      enriched: numberOrNull(diagnostics.enriched),
      passed: numberOrNull(diagnostics.passed),
      saved,
    },
    quotaUsed: numberOrZero(record.quota_used),
    filePath: filePath ?? null,
  };
}
