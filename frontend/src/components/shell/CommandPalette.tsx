import { Dialog } from "@kobalte/core/dialog";
import { For, Show, createMemo, createSignal } from "solid-js";

import { Kbd } from "@/components/atoms/Kbd";
import { useApp } from "@/router";
import { stageIndexFromSlug } from "@/views/common/stageUtils";

interface Command {
  id: string;
  group: "action" | "filter" | "project";
  label: string;
  hint?: string;
  run: () => void;
}

interface Props {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onNewProject: () => void;
}

export function CommandPalette(props: Props) {
  const { projects, goDashboard, goStage } = useApp();
  const [q, setQ] = createSignal("");
  const [active, setActive] = createSignal(0);

  const allCommands = createMemo<Command[]>(() => {
    const baseline: Command[] = [
      {
        id: "new-project",
        group: "action",
        label: "New project",
        hint: "⌘N",
        run: () => {
          props.onNewProject();
          props.onOpenChange(false);
        },
      },
      {
        id: "go-dashboard",
        group: "action",
        label: "Open dashboard",
        run: () => {
          goDashboard();
          props.onOpenChange(false);
        },
      },
      {
        id: "filter-running",
        group: "filter",
        label: "Show running",
        hint: "⌘2",
        run: () => {
          projects.setFilter("running");
          goDashboard();
          props.onOpenChange(false);
        },
      },
      {
        id: "filter-error",
        group: "filter",
        label: "Show errors",
        hint: "⌘4",
        run: () => {
          projects.setFilter("error");
          goDashboard();
          props.onOpenChange(false);
        },
      },
      {
        id: "filter-published",
        group: "filter",
        label: "Show published",
        hint: "⌘5",
        run: () => {
          projects.setFilter("published");
          goDashboard();
          props.onOpenChange(false);
        },
      },
      {
        id: "filter-archived",
        group: "filter",
        label: "Show archived",
        hint: "⌘6",
        run: () => {
          projects.setFilter("archived");
          goDashboard();
          props.onOpenChange(false);
        },
      },
    ];
    const projectJumps: Command[] = projects.projects().map((p) => ({
      id: `project-${p.id}`,
      group: "project",
      label: `${p.title} · ${p.slug}`,
      run: () => {
        goStage(p.id, stageIndexFromSlug(p.current_stage));
        props.onOpenChange(false);
      },
    }));
    return [...baseline, ...projectJumps];
  });

  const filtered = createMemo<Command[]>(() => {
    const term = q().trim().toLowerCase();
    if (!term) return allCommands();
    return allCommands().filter((c) => c.label.toLowerCase().includes(term));
  });

  function execActive() {
    const c = filtered()[active()];
    c?.run();
  }

  function onKey(e: KeyboardEvent) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((i) => Math.min(i + 1, filtered().length - 1));
    }
    if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => Math.max(i - 1, 0));
    }
    if (e.key === "Enter") {
      e.preventDefault();
      execActive();
    }
  }

  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange} modal>
      <Dialog.Portal>
        <Dialog.Overlay
          class="modal-overlay"
          style={{ "align-items": "flex-start", "padding-top": "100px" }}
        >
          <Dialog.Content class="cmd-palette">
            <div class="input-wrap">
              <span class="mono muted">›</span>
              <input
                autofocus
                placeholder="Run a command, jump to a project…"
                value={q()}
                onInput={(e) => {
                  setQ(e.currentTarget.value);
                  setActive(0);
                }}
                onKeyDown={onKey}
              />
              <Kbd>esc</Kbd>
            </div>
            <div class="results">
              <Show
                when={filtered().length > 0}
                fallback={
                  <div style={{ padding: "16px", color: "var(--text-muted)" }}>
                    No matches.
                  </div>
                }
              >
                <For each={filtered()}>
                  {(c, i) => (
                    <div
                      class={`result ${i() === active() ? "active" : ""}`}
                      onMouseEnter={() => setActive(i())}
                      onClick={() => c.run()}
                    >
                      <span class="group">{c.group}</span>
                      <span style={{ flex: 1, "font-size": "13px" }}>
                        {c.label}
                      </span>
                      {c.hint && (
                        <span
                          class="mono muted"
                          style={{ "font-size": "10px" }}
                        >
                          {c.hint}
                        </span>
                      )}
                    </div>
                  )}
                </For>
              </Show>
            </div>
          </Dialog.Content>
        </Dialog.Overlay>
      </Dialog.Portal>
    </Dialog>
  );
}
