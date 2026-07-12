import { fireEvent, render, screen, waitFor } from "@solidjs/testing-library";
import { afterEach, describe, expect, it, vi } from "vitest";

import { AsyncImagePreview } from "./AsyncImagePreview";

describe("AsyncImagePreview", () => {
  afterEach(() => {
    if ((globalThis as any).__TAURI_INTERNALS__) {
      delete (globalThis as any).__TAURI_INTERNALS__.convertFileSrc;
    }
    vi.restoreAllMocks();
  });

  it("uses the Tauri asset protocol before falling back to IPC bytes", async () => {
    const readFile = vi.fn(async () => [0, 1, 2]);
    (globalThis as any).__TAURI_INTERNALS__ =
      (globalThis as any).__TAURI_INTERNALS__ ?? {};
    (globalThis as any).__TAURI_INTERNALS__.convertFileSrc = vi.fn(
      (path: string) => `asset://localhost/${path}`,
    );

    render(() => (
      <AsyncImagePreview
        path="output/stage5/brief/scenes/scene_01.png"
        alt="scene"
        fallback="PNG"
        readFile={readFile}
      />
    ));

    const image = await screen.findByRole("img", { name: "scene" });
    expect(image).toHaveAttribute(
      "src",
      "asset://localhost/output/stage5/brief/scenes/scene_01.png",
    );
    expect(readFile).not.toHaveBeenCalled();
  });

  it("falls back to IPC bytes when the Tauri asset image cannot render", async () => {
    const createObjectURL = vi.fn(() => "blob:test-image");
    Object.defineProperty(URL, "createObjectURL", {
      configurable: true,
      value: createObjectURL,
    });
    Object.defineProperty(URL, "revokeObjectURL", {
      configurable: true,
      value: vi.fn(),
    });
    const readFile = vi.fn(async () => [137, 80, 78, 71]);
    (globalThis as any).__TAURI_INTERNALS__ =
      (globalThis as any).__TAURI_INTERNALS__ ?? {};
    (globalThis as any).__TAURI_INTERNALS__.convertFileSrc = vi.fn(
      (path: string) => `asset://localhost/${path}`,
    );

    render(() => (
      <AsyncImagePreview
        path="output/stage5/brief/scenes/scene_01.png"
        alt="scene"
        fallback="PNG"
        readFile={readFile}
      />
    ));

    fireEvent.error(await screen.findByRole("img", { name: "scene" }));

    await waitFor(() =>
      expect(readFile).toHaveBeenCalledWith(
        "output/stage5/brief/scenes/scene_01.png",
      ),
    );
    expect(await screen.findByRole("img", { name: "scene" })).toHaveAttribute(
      "src",
      "blob:test-image",
    );
  });

  it("falls back to IPC bytes outside Tauri asset support", async () => {
    const createObjectURL = vi.fn(() => "blob:test-image");
    const revokeObjectURL = vi.fn();
    Object.defineProperty(URL, "createObjectURL", {
      configurable: true,
      value: createObjectURL,
    });
    Object.defineProperty(URL, "revokeObjectURL", {
      configurable: true,
      value: revokeObjectURL,
    });
    const readFile = vi.fn(async () => [137, 80, 78, 71]);

    render(() => (
      <AsyncImagePreview
        path="output/stage5/brief/scenes/scene_01.png"
        alt="scene"
        fallback="PNG"
        readFile={readFile}
      />
    ));

    await waitFor(() =>
      expect(readFile).toHaveBeenCalledWith(
        "output/stage5/brief/scenes/scene_01.png",
      ),
    );
    expect(await screen.findByRole("img", { name: "scene" })).toHaveAttribute(
      "src",
      "blob:test-image",
    );
  });
});
