import { createEffect, createSignal, onCleanup, Show } from "solid-js";
import type { JSX } from "solid-js";

interface Props {
  path: string;
  class?: string;
  style?: JSX.CSSProperties;
  readFile: (path: string) => Promise<number[]>;
}

export function AsyncVideoPreview(props: Props) {
  const [src, setSrc] = createSignal<string | null>(null);
  const [failed, setFailed] = createSignal(false);
  let objectUrl: string | null = null;
  let loadId = 0;

  function revokeObjectUrl() {
    if (!objectUrl) return;
    URL.revokeObjectURL(objectUrl);
    objectUrl = null;
  }

  onCleanup(revokeObjectUrl);

  createEffect(() => {
    const path = props.path;
    const currentLoad = ++loadId;
    revokeObjectUrl();
    setSrc(null);
    setFailed(false);
    if (!path) return;

    void props
      .readFile(path)
      .then((bytes) => {
        if (currentLoad !== loadId) return;
        const url = URL.createObjectURL(
          new Blob([new Uint8Array(bytes)], { type: "video/mp4" }),
        );
        if (currentLoad !== loadId) {
          URL.revokeObjectURL(url);
          return;
        }
        objectUrl = url;
        setSrc(url);
      })
      .catch(() => {
        if (currentLoad === loadId) setFailed(true);
      });
  });

  return (
    <div class={props.class} style={props.style}>
      <Show
        when={src()}
        fallback={
          <span class="mono">
            {failed() ? "Video unavailable" : "final.mp4"}
          </span>
        }
      >
        {(url) => <video src={url()} controls preload="metadata" />}
      </Show>
    </div>
  );
}
