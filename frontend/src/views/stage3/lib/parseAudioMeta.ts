export interface AudioMeta {
  brief_id: string;
  voice: string;
  model: string;
  duration_s: number;
  cost_cents: number;
}

export interface Cue {
  index: number;
  start_s: number;
  end_s: number;
  text: string;
}

function parseTimestamp(value: string): number {
  const match = value.match(/(\d+):(\d+):(\d+),(\d+)/);
  if (!match) return 0;
  return (
    Number(match[1]) * 3600 +
    Number(match[2]) * 60 +
    Number(match[3]) +
    Number(match[4]) / 1000
  );
}

export function parseAudioMeta(raw: string): AudioMeta {
  const data = JSON.parse(raw) as Partial<AudioMeta> & {
    actual_duration_s?: number;
  };
  return {
    brief_id: String(data.brief_id ?? ""),
    voice: String(data.voice ?? "nova"),
    model: String(data.model ?? "tts-1"),
    duration_s: Number(data.duration_s ?? data.actual_duration_s ?? 0),
    cost_cents: Number(data.cost_cents ?? 0),
  };
}

export function parseSrt(raw: string): Cue[] {
  return raw
    .trim()
    .split(/\n\s*\n/)
    .filter(Boolean)
    .map((block) => {
      const lines = block.split("\n");
      const times = lines[1]?.split("-->").map((s) => s.trim()) ?? ["0", "0"];
      return {
        index: Number(lines[0] ?? 0),
        start_s: parseTimestamp(times[0]),
        end_s: parseTimestamp(times[1]),
        text: lines.slice(2).join(" ").trim(),
      };
    });
}

function formatTimestamp(seconds: number): string {
  const totalMs = Math.round(Math.max(0, seconds) * 1000);
  const h = Math.floor(totalMs / 3_600_000);
  const m = Math.floor(totalMs / 60_000) % 60;
  const s = Math.floor(totalMs / 1000) % 60;
  const ms = totalMs % 1000;
  return (
    `${String(h).padStart(2, "0")}:` +
    `${String(m).padStart(2, "0")}:` +
    `${String(s).padStart(2, "0")},` +
    `${String(ms).padStart(3, "0")}`
  );
}

// Backend Rust serialize_srt 와 동일 규약. Raw SRT 편집 모드의
// preview↔raw 자동 동기에서 cues → text 방향에 사용.
export function serializeSrt(cues: Cue[]): string {
  let out = "";
  cues.forEach((c, i) => {
    out += `${c.index}\n`;
    out += `${formatTimestamp(c.start_s)} --> ${formatTimestamp(c.end_s)}\n`;
    out += c.text;
    out += "\n";
    if (i + 1 < cues.length) out += "\n";
  });
  return out;
}
