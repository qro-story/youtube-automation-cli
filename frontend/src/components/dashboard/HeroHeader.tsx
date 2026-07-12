import { Show } from "solid-js";

import { Card } from "@/components/shell/Card";
import { Kbd } from "@/components/atoms/Kbd";
import { LED } from "@/components/atoms/LED";
import { Button } from "@/components/atoms/Button";
import { useApp } from "@/router";

interface Props {
  onNewProject: () => void;
  onRefresh: () => void;
}

export function HeroHeader(props: Props) {
  const { projects, today } = useApp();

  const totals = () => {
    const all = projects.projects();
    return {
      total: all.length,
      running: all.filter((p) => p.current_status === "running").length,
      published: all.filter(
        (p) =>
          p.current_status === "completed" && p.current_stage === "thumbnailer",
      ).length,
      errored: all.filter((p) => p.current_status === "failed").length,
      totalSpend: all.reduce((s, p) => s + p.total_cost_cents, 0) / 100,
      activeRunningStage:
        all.find((p) => p.current_status === "running")?.current_stage ?? null,
      activeRunningSlug:
        all.find((p) => p.current_status === "running")?.slug ?? null,
    };
  };

  const StatCard = (p: { label: string; children: any }) => (
    <Card style={{ padding: "14px" }}>
      <div
        class="mono"
        style={{
          "font-size": "10px",
          color: "var(--text-muted)",
          "text-transform": "uppercase",
          "letter-spacing": "0.08em",
        }}
      >
        {p.label}
      </div>
      {p.children}
    </Card>
  );

  return (
    <div
      style={{
        padding: "24px 28px 18px",
        "border-bottom": "1px solid var(--border-hairline)",
      }}
    >
      <div
        style={{
          display: "flex",
          "justify-content": "space-between",
          "align-items": "flex-start",
          gap: "18px",
        }}
      >
        <div>
          <div
            class="mono"
            style={{
              "font-size": "11px",
              color: "var(--text-muted)",
              "text-transform": "uppercase",
              "letter-spacing": "0.1em",
            }}
          >
            ~/projects
          </div>
          <h1
            class="display"
            style={{
              margin: "6px 0 0",
              "font-size": "26px",
              "letter-spacing": "-0.02em",
            }}
          >
            All projects
          </h1>
          <div
            style={{
              "margin-top": "6px",
              "font-size": "13px",
              color: "var(--text-secondary)",
            }}
          >
            {totals().total} projects ·{" "}
            <span class="mono">{totals().running} running</span> ·{" "}
            <span class="mono">{totals().published} published</span>
            <Show when={totals().errored > 0}>
              <>
                {" "}
                · <span class="mono error-c">{totals().errored} error</span>
              </>
            </Show>
          </div>
        </div>
        <div style={{ display: "flex", gap: "8px" }}>
          <Button variant="ghost" size="sm" onClick={props.onRefresh}>
            Refresh
          </Button>
          <Button variant="primary" onClick={props.onNewProject}>
            + New project <Kbd>⌘N</Kbd>
          </Button>
        </div>
      </div>

      <div
        style={{
          display: "grid",
          "grid-template-columns": "repeat(4, 1fr)",
          gap: "12px",
          "margin-top": "22px",
        }}
      >
        <StatCard label="Spend · today">
          <div
            class="display"
            style={{ "font-size": "24px", "margin-top": "6px" }}
          >
            ${today.burnUSD().toFixed(2)}
          </div>
          <div
            class="mono muted"
            style={{ "font-size": "10px", "margin-top": "4px" }}
          >
            {today.burnPercent().toFixed(0)}% of ${today.DAILY_CAP_USD} cap
          </div>
        </StatCard>

        <StatCard label="Spend · all-time">
          <div
            class="display"
            style={{ "font-size": "24px", "margin-top": "6px" }}
          >
            ${totals().totalSpend.toFixed(2)}
          </div>
          <div
            class="mono muted"
            style={{ "font-size": "10px", "margin-top": "4px" }}
          >
            across {totals().total} projects
          </div>
        </StatCard>

        <StatCard label="YouTube quota">
          <div
            class="display"
            style={{ "font-size": "24px", "margin-top": "6px" }}
          >
            {today.quotaUsed().toLocaleString()}
            <span
              class="mono"
              style={{ "font-size": "14px", color: "var(--text-muted)" }}
            >
              {" / 10k"}
            </span>
          </div>
          <div
            style={{
              "margin-top": "6px",
              height: "3px",
              background: "var(--bg-elevated)",
              "border-radius": "1.5px",
              overflow: "hidden",
            }}
          >
            <div
              style={{
                width: `${today.quotaPercent()}%`,
                height: "100%",
                background: "var(--accent-amber)",
              }}
            />
          </div>
        </StatCard>

        <StatCard label="Active runs">
          <div
            style={{
              display: "flex",
              "align-items": "baseline",
              gap: "8px",
              "margin-top": "6px",
            }}
          >
            <span class="display" style={{ "font-size": "24px" }}>
              {totals().running}
            </span>
            <Show when={totals().running > 0}>
              <span style={{ "font-size": "11px", color: "var(--text-muted)" }}>
                active
              </span>
            </Show>
          </div>
          <Show when={totals().activeRunningSlug}>
            <div
              style={{
                display: "flex",
                gap: "4px",
                "margin-top": "8px",
                "align-items": "center",
              }}
            >
              <LED tone="amber" size="sm" />
              <span
                class="mono"
                style={{ "font-size": "10px", color: "var(--accent-amber)" }}
              >
                {totals().activeRunningStage} · {totals().activeRunningSlug}
              </span>
            </div>
          </Show>
        </StatCard>
      </div>
    </div>
  );
}
