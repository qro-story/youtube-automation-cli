import "@testing-library/jest-dom/vitest";

// Tauri invoke / listen 을 jsdom 환경에서 mock — 각 test 가 직접 override 해도 됨.
import { vi } from "vitest";

(globalThis as any).__TAURI_INTERNALS__ = {
  invoke: vi.fn(async () => undefined),
  metadata: { plugins: {}, currentWindow: { label: "main" } },
};

Object.defineProperty(window, "scrollTo", {
  value: vi.fn(),
  writable: true,
});

vi.mock("@tauri-apps/api/event", () => ({
  listen: vi.fn(async () => () => {}),
  emit: vi.fn(async () => {}),
}));
