import { createSignal, onMount } from "solid-js";

import { BottomStatusBar } from "@/components/shell/BottomStatusBar";
import { FilterRow } from "./FilterRow";
import { HeroHeader } from "./HeroHeader";
import { ProjectTable } from "./ProjectTable";
import { useApp } from "@/router";
import { bindKeys } from "@/store/keyboard";
import { stageIndexFromSlug } from "@/views/common/stageUtils";

interface Props {
  onNewProject: () => void;
  onOpenCommandPalette: () => void;
}

export function Dashboard(props: Props) {
  const { projects, today, runs, goStage } = useApp();

  const [refreshedAt, setRefreshedAt] = createSignal(Date.now());

  async function refreshAll() {
    await Promise.all([projects.refresh(), today.refresh(), runs.refresh()]);
    setRefreshedAt(Date.now());
  }

  onMount(async () => {
    await refreshAll();
    await runs.attach();
    // 30s interval auto-refresh — listen 으로 충분하지 않은 derived field (timeAgo, total cost) 보정
    setInterval(refreshAll, 30_000);
  });

  // 키보드: j / k / ↓ / ↑ / Enter / / / ⌘N / ⌘K / ⌘1~6
  bindKeys([
    { key: "j", handler: () => projects.focusNext() },
    { key: "ArrowDown", handler: () => projects.focusNext() },
    { key: "k", handler: () => projects.focusPrev() },
    { key: "ArrowUp", handler: () => projects.focusPrev() },
    {
      key: "Enter",
      handler: () => {
        const focused = projects.filtered()[projects.focusIndex()];
        if (focused) {
          goStage(focused.id, stageIndexFromSlug(focused.current_stage));
        }
      },
    },
    { key: "n", meta: true, handler: () => props.onNewProject() },
    { key: "k", meta: true, handler: () => props.onOpenCommandPalette() },
    {
      key: "/",
      handler: () => {
        const inp = document.querySelector(
          ".bottombar input, .filterrow input",
        ) as HTMLInputElement | null;
        inp?.focus();
      },
    },
    { key: "1", meta: true, handler: () => projects.setFilter("all") },
    { key: "2", meta: true, handler: () => projects.setFilter("running") },
    { key: "3", meta: true, handler: () => projects.setFilter("review") },
    { key: "4", meta: true, handler: () => projects.setFilter("error") },
    { key: "5", meta: true, handler: () => projects.setFilter("published") },
    { key: "6", meta: true, handler: () => projects.setFilter("archived") },
  ]);

  function freshness() {
    const sec = Math.floor((Date.now() - refreshedAt()) / 1000);
    return `${projects.filtered().length} of ${projects.projects().length} · live · refreshed ${sec}s ago`;
  }

  return (
    <main
      class="col dashboard-main"
      style={{ flex: 1, "min-width": 0, background: "var(--bg-base)" }}
    >
      <HeroHeader onNewProject={props.onNewProject} onRefresh={refreshAll} />
      <FilterRow />
      <ProjectTable
        onOpen={(id) => {
          const p = projects.projects().find((x) => x.id === id);
          if (!p) return;
          goStage(id, stageIndexFromSlug(p.current_stage));
        }}
        onNewProject={props.onNewProject}
      />
      <BottomStatusBar
        freshness={freshness()}
        hints={[
          { keys: ["↑↓"], label: "navigate" },
          { keys: ["↵"], label: "open" },
          { keys: ["⌘K"], label: "commands" },
        ]}
      />
    </main>
  );
}
