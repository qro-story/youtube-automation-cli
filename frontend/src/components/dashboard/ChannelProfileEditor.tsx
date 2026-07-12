import { createEffect, createSignal, Show } from "solid-js";

import { api } from "@/api/commands";
import type { ChannelProfile } from "@/api/types";
import { FieldLabel } from "@/components/atoms/FieldLabel";
import { Input } from "@/components/atoms/Input";

interface Props {
  slug: string;
  onCancel: () => void;
  onSaved: (slug: string) => void | Promise<void>;
}

export function ChannelProfileEditor(props: Props) {
  const [loading, setLoading] = createSignal(true);
  const [saving, setSaving] = createSignal(false);
  const [error, setError] = createSignal<string | null>(null);
  const [displayName, setDisplayName] = createSignal("");
  const [platformChannelId, setPlatformChannelId] = createSignal("");
  const [audience, setAudience] = createSignal("");
  const [voiceTone, setVoiceTone] = createSignal("");
  const [voiceAvoid, setVoiceAvoid] = createSignal("");
  const [contentPillars, setContentPillars] = createSignal("");
  const [avoidPatterns, setAvoidPatterns] = createSignal("");
  const [titleRole, setTitleRole] = createSignal("");
  const [thumbnailRole, setThumbnailRole] = createSignal("");
  const [introPolicy, setIntroPolicy] = createSignal("");
  const [retentionGoal, setRetentionGoal] = createSignal("35");

  createEffect(() => {
    void load(props.slug);
  });

  function applyProfile(profile: ChannelProfile) {
    setDisplayName(profile.display_name);
    setPlatformChannelId(profile.platform_channel_id ?? "");
    setAudience(profile.audience.join("\n"));
    setVoiceTone(profile.voice_tone);
    setVoiceAvoid(profile.voice_avoid.join("\n"));
    setContentPillars(profile.content_pillars.join("\n"));
    setAvoidPatterns(profile.avoid_patterns.join("\n"));
    setTitleRole(profile.title_role);
    setThumbnailRole(profile.thumbnail_role);
    setIntroPolicy(profile.intro_policy);
    setRetentionGoal(String(profile.retention_goal_avg_percentage));
  }

  async function load(slug: string) {
    setLoading(true);
    setError(null);
    try {
      applyProfile(await api.getChannelProfile(slug));
    } catch (e) {
      setError(String(e));
    } finally {
      setLoading(false);
    }
  }

  function lines(value: string) {
    return value
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean);
  }

  async function save() {
    if (!displayName().trim()) {
      setError("channel name 을 입력해야 함");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const updated = await api.updateChannelProfile({
        slug: props.slug,
        display_name: displayName().trim(),
        platform_channel_id: platformChannelId().trim() || undefined,
        audience: lines(audience()),
        voice_tone: voiceTone().trim(),
        voice_avoid: lines(voiceAvoid()),
        content_pillars: lines(contentPillars()),
        avoid_patterns: lines(avoidPatterns()),
        title_role: titleRole().trim(),
        thumbnail_role: thumbnailRole().trim(),
        intro_policy: introPolicy().trim(),
        retention_goal_avg_percentage: Number(retentionGoal()) || 35,
      });
      await props.onSaved(updated.slug);
    } catch (e) {
      setError(String(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div class="channel-profile-editor">
      <Show
        when={!loading()}
        fallback={<div class="field-help">Loading channel profile…</div>}
      >
        <div class="channel-editor-grid">
          <div>
            <FieldLabel>Name</FieldLabel>
            <Input
              value={displayName()}
              placeholder="Channel name"
              onInput={setDisplayName}
            />
          </div>
          <div>
            <FieldLabel hint="optional">YouTube channel ID</FieldLabel>
            <Input
              value={platformChannelId()}
              placeholder="UC..."
              onInput={setPlatformChannelId}
            />
          </div>
        </div>

        <div>
          <FieldLabel hint="one per line">Audience</FieldLabel>
          <textarea
            class="input channel-editor-textarea"
            aria-label="Channel audience"
            value={audience()}
            onInput={(e) => setAudience(e.currentTarget.value)}
          />
        </div>

        <div>
          <FieldLabel>Voice tone</FieldLabel>
          <Input
            value={voiceTone()}
            placeholder="calm, direct, practical"
            onInput={setVoiceTone}
          />
        </div>

        <div class="channel-editor-grid">
          <div>
            <FieldLabel hint="one per line">Voice avoid</FieldLabel>
            <textarea
              class="input channel-editor-textarea"
              aria-label="Voice avoid"
              value={voiceAvoid()}
              onInput={(e) => setVoiceAvoid(e.currentTarget.value)}
            />
          </div>
          <div>
            <FieldLabel hint="one per line">Content pillars</FieldLabel>
            <textarea
              class="input channel-editor-textarea"
              aria-label="Profile content pillars"
              value={contentPillars()}
              onInput={(e) => setContentPillars(e.currentTarget.value)}
            />
          </div>
        </div>

        <div>
          <FieldLabel hint="one per line">Avoid patterns</FieldLabel>
          <textarea
            class="input channel-editor-textarea"
            aria-label="Avoid patterns"
            value={avoidPatterns()}
            onInput={(e) => setAvoidPatterns(e.currentTarget.value)}
          />
        </div>

        <div>
          <FieldLabel>Title role</FieldLabel>
          <Input value={titleRole()} onInput={setTitleRole} />
        </div>
        <div>
          <FieldLabel>Thumbnail role</FieldLabel>
          <Input value={thumbnailRole()} onInput={setThumbnailRole} />
        </div>
        <div>
          <FieldLabel>Intro policy</FieldLabel>
          <Input value={introPolicy()} onInput={setIntroPolicy} />
        </div>

        <div class="channel-editor-actions">
          <div style={{ width: "120px" }}>
            <FieldLabel hint="%">Retention</FieldLabel>
            <Input
              value={retentionGoal()}
              ariaLabel="Retention goal"
              onInput={setRetentionGoal}
            />
          </div>
          <div class="channel-editor-buttons">
            <button
              type="button"
              class="btn ghost sm"
              disabled={saving()}
              onClick={props.onCancel}
            >
              Cancel
            </button>
            <button
              type="button"
              class="btn primary sm"
              disabled={saving()}
              onClick={save}
            >
              {saving() ? "Saving…" : "Save profile"}
            </button>
          </div>
        </div>

        <Show when={error()}>
          <div class="field-help error-c">{error()}</div>
        </Show>
      </Show>
    </div>
  );
}
