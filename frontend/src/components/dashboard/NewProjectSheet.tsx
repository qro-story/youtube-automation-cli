import { Show, createSignal, onMount } from "solid-js";

import { Sheet } from "@/components/shell/Sheet";
import { ChannelProfileEditor } from "@/components/dashboard/ChannelProfileEditor";
import { Input } from "@/components/atoms/Input";
import { FieldLabel } from "@/components/atoms/FieldLabel";
import { Select } from "@/components/atoms/Select";
import {
  QuotaFooter,
  ScraperFormFields,
  createScraperFormState,
} from "@/components/stage0/ScraperFormFields";
import { api } from "@/api/commands";
import { useApp } from "@/router";
import type { Channel } from "@/api/types";

interface Props {
  open: boolean;
  onOpenChange: (v: boolean) => void;
}

export function NewProjectSheet(props: Props) {
  const { projects, goStage, today } = useApp();
  const state = createScraperFormState();

  const [title, setTitle] = createSignal("");
  const [channels, setChannels] = createSignal<Channel[]>([]);
  const [channelSlug, setChannelSlug] = createSignal("");
  const [editingChannelSlug, setEditingChannelSlug] = createSignal<
    string | null
  >(null);
  const [creatingChannel, setCreatingChannel] = createSignal(false);
  const [channelName, setChannelName] = createSignal("");
  const [newChannelSlug, setNewChannelSlug] = createSignal("");
  const [audience, setAudience] = createSignal("");
  const [voiceTone, setVoiceTone] = createSignal("");
  const [pillars, setPillars] = createSignal("");
  const [submitting, setSubmitting] = createSignal(false);
  const [error, setError] = createSignal<string | null>(null);

  onMount(loadChannels);

  async function loadChannels(preferredSlug?: string) {
    const next = await api.listChannels();
    setChannels(next);
    const preferred =
      (preferredSlug && next.find((c) => c.slug === preferredSlug)?.slug) ||
      channelSlug() ||
      next[0]?.slug ||
      "";
    setChannelSlug(preferred);
  }

  function reset() {
    setTitle("");
    setCreatingChannel(false);
    setEditingChannelSlug(null);
    setChannelName("");
    setNewChannelSlug("");
    setAudience("");
    setVoiceTone("");
    setPillars("");
    state.reset();
    setError(null);
  }

  function valid() {
    return title().trim().length > 0 && state.valid();
  }

  async function submit() {
    if (!valid()) {
      setError("title 과 검색어 또는 URL을 입력해야 함");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const out = await api.createProject({
        title: title().trim(),
        query: state.queryForRun(),
        channel_slug: channelSlug() || undefined,
        scraper_options: state.scraperOptions(),
      });
      await projects.refresh();
      await today.refresh();
      props.onOpenChange(false);
      reset();
      goStage(out.project_id, 0);
    } catch (e) {
      setError(String(e));
    } finally {
      setSubmitting(false);
    }
  }

  const quotaPct = () => today.quotaPercent();

  function slugFromName(value: string) {
    return value
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48);
  }

  function lines(value: string) {
    return value
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean);
  }

  async function createChannel() {
    const displayName = channelName().trim();
    const slug = newChannelSlug().trim() || slugFromName(displayName);
    if (!displayName || !slug) {
      setError("channel name 과 slug 를 입력해야 함");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const channel = await api.createChannel({
        slug,
        display_name: displayName,
        audience: audience().trim() || undefined,
        voice_tone: voiceTone().trim() || undefined,
        content_pillars: lines(pillars()),
      });
      await loadChannels(channel.slug);
      setCreatingChannel(false);
      setEditingChannelSlug(channel.slug);
      setChannelName("");
      setNewChannelSlug("");
      setAudience("");
      setVoiceTone("");
      setPillars("");
    } catch (e) {
      setError(String(e));
    } finally {
      setSubmitting(false);
    }
  }

  function selectChannel(slug: string) {
    setChannelSlug(slug);
    if (editingChannelSlug()) setEditingChannelSlug(slug);
  }

  async function onProfileSaved(slug: string) {
    await loadChannels(slug);
    setEditingChannelSlug(null);
  }

  return (
    <Sheet
      open={props.open}
      onOpenChange={(v) => {
        props.onOpenChange(v);
        if (!v) reset();
      }}
      title="New project"
      crumb="dashboard → Stage 0"
      primaryLabel={submitting() ? "Starting…" : "Run"}
      primaryDisabled={!valid() || submitting() || quotaPct() >= 95}
      onPrimary={submit}
      footer={
        <QuotaFooter
          estimated={state.estimatedQuota()}
          quotaUsed={today.quotaUsed()}
          quotaPercent={quotaPct()}
          error={error()}
        />
      }
      width={620}
    >
      <div>
        <FieldLabel hint="project strategy source">Channel</FieldLabel>
        <div style={{ display: "flex", gap: "8px", "align-items": "center" }}>
          <Select
            value={channelSlug()}
            onChange={selectChannel}
            ariaLabel="Project channel"
            options={channels().map((c) => ({
              value: c.slug,
              label: `${c.display_name} · ${c.slug}`,
            }))}
            class="channel-select"
          />
          <button
            type="button"
            class="btn ghost sm"
            disabled={!channelSlug()}
            onClick={() => {
              setCreatingChannel(false);
              setEditingChannelSlug((v) => (v ? null : channelSlug()));
            }}
          >
            {editingChannelSlug() ? "Close editor" : "Edit"}
          </button>
          <button
            type="button"
            class="btn ghost sm"
            onClick={() => {
              setEditingChannelSlug(null);
              setCreatingChannel((v) => !v);
            }}
          >
            {creatingChannel() ? "Close" : "New channel"}
          </button>
        </div>
        <div class="field-help">
          Stage 1, 2, 7 receive this channel context snapshot from the app.
        </div>
      </div>

      <Show when={editingChannelSlug()}>
        {(slug) => (
          <ChannelProfileEditor
            slug={slug()}
            onCancel={() => setEditingChannelSlug(null)}
            onSaved={onProfileSaved}
          />
        )}
      </Show>

      <Show when={creatingChannel()}>
        <div
          style={{
            display: "grid",
            gap: "10px",
            padding: "12px",
            border: "1px solid var(--border-hairline)",
            "border-radius": "var(--r-sm)",
            background: "var(--bg-surface)",
          }}
        >
          <div
            style={{
              display: "grid",
              "grid-template-columns": "1fr 1fr",
              gap: "10px",
            }}
          >
            <div>
              <FieldLabel>Name</FieldLabel>
              <Input
                value={channelName()}
                placeholder="English Side Channel"
                onInput={(value) => {
                  setChannelName(value);
                  if (!newChannelSlug()) setNewChannelSlug(slugFromName(value));
                }}
              />
            </div>
            <div>
              <FieldLabel>Slug</FieldLabel>
              <Input
                value={newChannelSlug()}
                placeholder="english-side"
                onInput={setNewChannelSlug}
              />
            </div>
          </div>
          <div>
            <FieldLabel>Audience</FieldLabel>
            <Input
              value={audience()}
              placeholder="Who this channel is for"
              onInput={setAudience}
            />
          </div>
          <div>
            <FieldLabel>Voice</FieldLabel>
            <Input
              value={voiceTone()}
              placeholder="direct, calm, fast-paced..."
              onInput={setVoiceTone}
            />
          </div>
          <div>
            <FieldLabel hint="one per line">Pillars</FieldLabel>
            <textarea
              class="input"
              aria-label="Content pillars"
              style={{
                height: "70px",
                resize: "vertical",
                padding: "8px 10px",
              }}
              value={pillars()}
              placeholder={"relationships\ncareer\nmoney"}
              onInput={(e) => setPillars(e.currentTarget.value)}
            />
          </div>
          <div
            style={{
              display: "flex",
              "justify-content": "space-between",
              gap: "10px",
            }}
          >
            <div class="field-help">
              A default active profile and empty learning state are created so
              downstream stages can run.
            </div>
            <button
              type="button"
              class="btn primary sm"
              disabled={submitting()}
              onClick={createChannel}
            >
              Create channel
            </button>
          </div>
        </div>
      </Show>

      <div>
        <FieldLabel>Title</FieldLabel>
        <Input
          value={title()}
          onInput={setTitle}
          placeholder="이 영상을 한 줄로"
          autofocus
        />
        <div class="field-help">
          대시보드 표시용. 슬러그는 query 로 자동 생성됨.
        </div>
      </div>

      <ScraperFormFields
        state={state}
        keywordWarning={
          state.inputMode() === "search" &&
          !state.query().trim() &&
          !!title().trim()
        }
        onKeywordKeyDown={(e) => {
          if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
            e.preventDefault();
            submit();
          }
        }}
      />

      <Show when={error()}>
        <div class="field-help error-c">{error()}</div>
      </Show>
    </Sheet>
  );
}
