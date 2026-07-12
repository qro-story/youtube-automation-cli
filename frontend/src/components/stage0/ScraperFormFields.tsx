import { For, Show, createMemo, createSignal } from "solid-js";
import type { JSX } from "solid-js";

import { Input } from "@/components/atoms/Input";
import { Select } from "@/components/atoms/Select";
import { Chip } from "@/components/atoms/Chip";
import { Checkbox } from "@/components/atoms/Checkbox";
import { FieldLabel } from "@/components/atoms/FieldLabel";
import { Radio } from "@/components/atoms/Radio";
import type { CreateProjectScraperOptions } from "@/api/types";

export type ScraperVideoType = "long" | "short" | "all";
export type ScraperInputMode = "search" | "direct";

export const LOOKBACK_OPTS = [
  { value: "7", label: "7 days" },
  { value: "14", label: "14 days" },
  { value: "30", label: "30 days" },
  { value: "60", label: "60 days" },
  { value: "90", label: "3 months" },
  { value: "180", label: "6 months" },
  { value: "365", label: "1 year" },
  { value: "730", label: "2 years" },
];

export const TYPE_OPTS = [
  { value: "all", label: "Long + Short" },
  { value: "long", label: "Long only" },
  { value: "short", label: "Short only" },
];

export const REGION_OPTS = ["KR", "US", "JP", "GB", "CA", "AU"];
export const TOP_N_DEFAULT = 30;
export const TOP_N_MIN = 1;
export const TOP_N_MAX = 100;

export interface ScraperFormStateOptions {
  initialQuery?: string;
}

export function createScraperFormState(opts: ScraperFormStateOptions = {}) {
  const [inputMode, setInputMode] = createSignal<ScraperInputMode>("search");
  const [query, setQuery] = createSignal(opts.initialQuery ?? "");
  const [days, setDays] = createSignal("30");
  const [type, setTypeSignal] = createSignal<ScraperVideoType>("all");
  const [regions, setRegions] = createSignal<string[]>(["KR", "US"]);
  const [topNInput, setTopNInput] = createSignal(String(TOP_N_DEFAULT));
  const [manualUrls, setManualUrls] = createSignal("");
  const [advancedOpen, setAdvancedOpen] = createSignal(false);
  const [minViews, setMinViews] = createSignal("");
  const [minLikes, setMinLikes] = createSignal("");
  const [skipCache, setSkipCache] = createSignal(false);

  function setType(value: string) {
    if (value === "long" || value === "short" || value === "all") {
      setTypeSignal(value);
    }
  }

  function toggleRegion(r: string) {
    setRegions((rs) =>
      rs.includes(r) ? rs.filter((x) => x !== r) : [...rs, r],
    );
  }

  function addRegion() {
    const r = prompt("지역 코드 (예: JP, GB)");
    if (r) {
      const up = r.trim().toUpperCase();
      if (up.length === 2 && !regions().includes(up)) {
        setRegions((rs) => [...rs, up]);
      }
    }
  }

  function regionChoices() {
    const custom = regions().filter((r) => !REGION_OPTS.includes(r));
    return [...REGION_OPTS, ...custom];
  }

  function normalizedTopN() {
    const parsed = Number(topNInput());
    if (!Number.isInteger(parsed)) return TOP_N_DEFAULT;
    return Math.max(TOP_N_MIN, Math.min(TOP_N_MAX, parsed));
  }

  function commitTopN() {
    setTopNInput(String(normalizedTopN()));
  }

  function stepTopN(delta: number) {
    setTopNInput(
      String(
        Math.max(TOP_N_MIN, Math.min(TOP_N_MAX, normalizedTopN() + delta)),
      ),
    );
  }

  const manualUrlList = createMemo(() =>
    manualUrls()
      .split(/[\s,]+/)
      .map((url) => url.trim())
      .filter(Boolean),
  );

  const directOnly = createMemo(() => inputMode() === "direct");

  function queryForRun() {
    return directOnly() ? manualUrlList()[0] || "" : query().trim();
  }

  const valid = createMemo(
    () => queryForRun().length > 0 && regions().length > 0,
  );

  function optionalInteger(value: string, label: string) {
    const trimmed = value.trim();
    if (!trimmed) return undefined;
    const parsed = Number(trimmed);
    if (!Number.isInteger(parsed) || parsed < 0) {
      throw new Error(`${label}은 0 이상의 정수여야 함`);
    }
    return parsed;
  }

  function scraperOptions(): CreateProjectScraperOptions {
    const out: CreateProjectScraperOptions = {
      days: parseInt(days(), 10),
      video_type: type(),
      regions: regions(),
      top: normalizedTopN(),
    };
    const v = optionalInteger(minViews(), "최소 조회수");
    const l = optionalInteger(minLikes(), "최소 좋아요");
    if (v !== undefined) out.min_views = v;
    if (l !== undefined) out.min_likes = l;
    if (skipCache()) out.no_cache = true;
    const manual = manualUrlList();
    if (manual.length > 0) out.manual_urls = manual;
    return out;
  }

  function cliArgs() {
    const manual = manualUrlList();
    const manualArgs = directOnly() ? manual.slice(1) : manual;
    const args: string[] = [
      queryForRun(),
      "--days",
      days(),
      "--type",
      type(),
      "--region",
      regions().join(","),
      "--top",
      String(normalizedTopN()),
    ];
    if (skipCache()) args.push("--no-cache");
    if (minViews()) args.push("--min-views", minViews());
    if (minLikes()) args.push("--min-likes", minLikes());
    for (const url of manualArgs) args.push("--include-url", url);
    return args;
  }

  function estimatedQuota() {
    const searchEstimate = directOnly()
      ? 0
      : normalizedTopN() * 16 + regions().length * 8;
    return searchEstimate + manualUrlList().length * 4;
  }

  function reset() {
    setInputMode("search");
    setQuery(opts.initialQuery ?? "");
    setDays("30");
    setTypeSignal("all");
    setRegions(["KR", "US"]);
    setTopNInput(String(TOP_N_DEFAULT));
    setManualUrls("");
    setAdvancedOpen(false);
    setMinViews("");
    setMinLikes("");
    setSkipCache(false);
  }

  return {
    inputMode,
    setInputMode,
    query,
    setQuery,
    days,
    setDays,
    type,
    setType,
    regions,
    toggleRegion,
    addRegion,
    regionChoices,
    topNInput,
    setTopNInput,
    normalizedTopN,
    commitTopN,
    stepTopN,
    manualUrls,
    setManualUrls,
    manualUrlList,
    directOnly,
    queryForRun,
    advancedOpen,
    setAdvancedOpen,
    minViews,
    setMinViews,
    minLikes,
    setMinLikes,
    skipCache,
    setSkipCache,
    valid,
    scraperOptions,
    cliArgs,
    estimatedQuota,
    reset,
  };
}

export type ScraperFormState = ReturnType<typeof createScraperFormState>;

interface FieldsProps {
  state: ScraperFormState;
  keywordAutofocus?: boolean;
  keywordWarning?: boolean;
  onKeywordKeyDown?: (e: KeyboardEvent) => void;
}

export function ScraperFormFields(props: FieldsProps): JSX.Element {
  const s = props.state;
  return (
    <>
      <div>
        <FieldLabel>Source</FieldLabel>
        <div style={{ display: "flex", gap: "14px", "flex-wrap": "wrap" }}>
          <Radio
            checked={s.inputMode() === "search"}
            onSelect={() => s.setInputMode("search")}
          >
            Search + links
          </Radio>
          <Radio
            checked={s.inputMode() === "direct"}
            onSelect={() => s.setInputMode("direct")}
          >
            Direct links only
          </Radio>
        </div>
      </div>

      <Show when={s.inputMode() === "search"}>
        <div>
          <FieldLabel hint="검색 기준">Keyword</FieldLabel>
          <Input
            value={s.query()}
            onInput={s.setQuery}
            placeholder="검색어 한 개 (예: AI 뉴스)"
            autofocus={props.keywordAutofocus}
            warning={
              props.keywordWarning !== undefined
                ? props.keywordWarning
                : !s.queryForRun()
            }
            onKeyDown={props.onKeywordKeyDown}
          />
        </div>
      </Show>

      <div>
        <FieldLabel
          hint={s.directOnly() ? "검색 없이 가져오기" : "검색 결과에 추가"}
        >
          {s.directOnly() ? "YouTube links" : "Optional links"}
        </FieldLabel>
        <textarea
          class="input"
          value={s.manualUrls()}
          placeholder="https://www.youtube.com/watch?v=0xAH1onGyi8"
          onInput={(e) => s.setManualUrls(e.currentTarget.value)}
          rows={3}
          style={{
            width: "100%",
            resize: "vertical",
            "min-height": "72px",
            "line-height": 1.45,
            padding: "9px 10px",
          }}
        />
        <div class="field-help">
          {s.directOnly()
            ? "여러 개는 줄바꿈으로 입력. 키워드 검색은 실행하지 않음."
            : "여러 개는 줄바꿈으로 입력. 검색 후보에 함께 유지됨."}
        </div>
      </div>

      <div
        style={{
          display: "grid",
          "grid-template-columns": "1fr 1fr",
          gap: "12px",
        }}
      >
        <div>
          <FieldLabel hint="최근 기간">Lookback</FieldLabel>
          <Select
            value={s.days()}
            onChange={s.setDays}
            options={LOOKBACK_OPTS}
          />
        </div>
        <div>
          <FieldLabel hint="영상 길이">Type</FieldLabel>
          <Select value={s.type()} onChange={s.setType} options={TYPE_OPTS} />
        </div>
      </div>

      <div
        style={{
          display: "grid",
          "grid-template-columns": "1fr 1fr",
          gap: "12px",
        }}
      >
        <div>
          <FieldLabel hint="검색 국가">Regions</FieldLabel>
          <div
            style={{
              display: "flex",
              gap: "6px",
              "align-items": "center",
              height: "32px",
              overflow: "auto",
              padding: "0 8px",
              background: "var(--bg-elevated)",
              border: "1px solid var(--border-hairline)",
              "border-radius": "var(--r-sm)",
            }}
          >
            <For each={s.regionChoices()}>
              {(r) => (
                <Chip
                  on={s.regions().includes(r)}
                  onClick={() => s.toggleRegion(r)}
                >
                  {r}
                </Chip>
              )}
            </For>
            <Chip add onClick={s.addRegion}>
              +
            </Chip>
          </div>
        </div>
        <div>
          <FieldLabel hint="최대 후보 수">Top N</FieldLabel>
          <div
            style={{
              display: "flex",
              height: "32px",
              background: "var(--bg-elevated)",
              border: "1px solid var(--border-hairline)",
              "border-radius": "var(--r-sm)",
            }}
          >
            <input
              class="mono tabnum"
              type="number"
              min={String(TOP_N_MIN)}
              max={String(TOP_N_MAX)}
              value={s.topNInput()}
              onInput={(e) => s.setTopNInput(e.currentTarget.value)}
              onBlur={s.commitTopN}
              style={{
                flex: 1,
                background: "transparent",
                border: 0,
                padding: "0 10px",
                color: "var(--text-primary)",
                "font-size": "14px",
              }}
            />
            <button
              class="btn icon"
              style={{
                height: "30px",
                width: "22px",
                color: "var(--text-muted)",
              }}
              onClick={() => s.stepTopN(-1)}
            >
              ◄
            </button>
            <button
              class="btn icon"
              style={{
                height: "30px",
                width: "22px",
                color: "var(--text-muted)",
              }}
              onClick={() => s.stepTopN(1)}
            >
              ►
            </button>
          </div>
        </div>
      </div>

      <details
        open={s.advancedOpen()}
        onToggle={(e) => s.setAdvancedOpen(e.currentTarget.open)}
      >
        <summary
          style={{
            cursor: "default",
            "font-size": "12px",
            color: "var(--text-secondary)",
            "user-select": "none",
            "list-style": "none",
            display: "flex",
            "align-items": "center",
            gap: "6px",
          }}
        >
          <span style={{ "font-size": "9px", color: "var(--text-muted)" }}>
            {s.advancedOpen() ? "▾" : "▸"}
          </span>
          Advanced
          <span class="muted" style={{ "font-size": "10px" }}>
            조회수 기준 · 좋아요 기준 · 캐시 무시
          </span>
        </summary>
        <div
          style={{
            "margin-top": "10px",
            display: "flex",
            "flex-direction": "column",
            gap: "10px",
          }}
        >
          <div
            style={{
              display: "grid",
              "grid-template-columns": "1fr 1fr",
              gap: "12px",
            }}
          >
            <div>
              <FieldLabel hint="조회수 하한">Min views</FieldLabel>
              <Input
                value={s.minViews()}
                onInput={s.setMinViews}
                placeholder="자동"
              />
            </div>
            <div>
              <FieldLabel hint="좋아요 하한">Min likes</FieldLabel>
              <Input
                value={s.minLikes()}
                onInput={s.setMinLikes}
                placeholder="자동"
              />
            </div>
          </div>
          <Checkbox checked={s.skipCache()} onChange={s.setSkipCache}>
            캐시 무시{" "}
            <span class="muted" style={{ "font-size": "10px" }}>
              새 데이터로 검색
            </span>
          </Checkbox>
        </div>
      </details>
    </>
  );
}

interface QuotaFooterProps {
  estimated: number;
  quotaUsed: number;
  quotaPercent: number;
  quotaCap?: number;
  error?: string | null;
}

export function QuotaFooter(props: QuotaFooterProps): JSX.Element {
  const cap = props.quotaCap ?? 10000;
  const warn = props.quotaPercent >= 80;
  return (
    <>
      {props.error ? (
        <span class="error-c">{props.error}</span>
      ) : (
        <span>Estimated quota: ~{props.estimated} units · ~$0.00</span>
      )}
      <span class="row gap-3">
        <span>Today used</span>
        <span
          style={{
            color: warn ? "var(--status-warning)" : "var(--text-secondary)",
          }}
        >
          {props.quotaUsed.toLocaleString()} / {cap.toLocaleString()}
        </span>
        <span
          style={{
            width: "60px",
            height: "3px",
            background: "var(--bg-base)",
            "border-radius": "1.5px",
            overflow: "hidden",
          }}
        >
          <span
            style={{
              display: "block",
              width: `${props.quotaPercent}%`,
              height: "100%",
              background: warn
                ? "var(--status-warning)"
                : "var(--accent-amber)",
            }}
          />
        </span>
      </span>
    </>
  );
}
