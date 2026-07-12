import { createEffect, createSignal, onCleanup, Show } from "solid-js";
import { convertFileSrc } from "@tauri-apps/api/core";

interface Props {
  path: string;
  alt: string;
  fallback: string;
  class?: string;
  readFile?: (path: string) => Promise<number[]>;
}

export function AsyncImagePreview(props: Props) {
  const [src, setSrc] = createSignal<string | null>(null);
  const [failed, setFailed] = createSignal(false);
  let objectUrl: string | null = null;
  let loadId = 0;
  let usingAssetUrl = false;

  function revokeObjectUrl() {
    if (!objectUrl) return;
    URL.revokeObjectURL(objectUrl);
    objectUrl = null;
  }

  onCleanup(revokeObjectUrl);

  function assetUrl(path: string): string | null {
    const internals = (
      globalThis as typeof globalThis & {
        __TAURI_INTERNALS__?: { convertFileSrc?: unknown };
      }
    ).__TAURI_INTERNALS__;
    if (typeof internals?.convertFileSrc !== "function") return null;
    try {
      return convertFileSrc(path);
    } catch {
      return null;
    }
  }

  function loadFromBytes(path: string, currentLoad: number) {
    usingAssetUrl = false;
    if (!props.readFile) {
      setFailed(true);
      return;
    }

    void props
      .readFile(path)
      .then((bytes) => {
        if (currentLoad !== loadId) return;
        const url = URL.createObjectURL(
          new Blob([new Uint8Array(bytes)], { type: "image/png" }),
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
  }

  createEffect(() => {
    const path = props.path;
    const currentLoad = ++loadId;
    revokeObjectUrl();
    setSrc(null);
    setFailed(false);
    usingAssetUrl = false;
    if (!path) return;

    const directUrl = assetUrl(path);
    if (directUrl) {
      usingAssetUrl = true;
      setSrc(directUrl);
      return;
    }
    loadFromBytes(path, currentLoad);
  });

  return (
    <div class={props.class}>
      <Show
        when={src()}
        fallback={
          <span class="mono">{failed() ? "Unavailable" : props.fallback}</span>
        }
      >
        {(url) => (
          <img
            src={url()}
            alt={props.alt}
            onError={() => {
              if (src() === url()) {
                setSrc(null);
                if (usingAssetUrl) {
                  loadFromBytes(props.path, loadId);
                } else {
                  setFailed(true);
                }
              }
            }}
          />
        )}
      </Show>
    </div>
  );
}
