import { createRoot } from "solid-js";
import { describe, expect, it } from "vitest";

import { createScriptStore } from "./script";

describe("createScriptStore", () => {
  it("keeps parsed script metadata in sync with edited content", () => {
    createRoot((dispose) => {
      const store = createScriptStore();

      store.updateContent(`# First

## Scene 1 — Hook
hello`);
      expect(store.doc()?.title).toBe("First");
      expect(store.doc()?.scenes).toHaveLength(1);

      store.updateContent(`# Second

## Scene 1 — Hook
hello

## Scene 2 — Body
world`);
      expect(store.doc()?.title).toBe("Second");
      expect(store.doc()?.scenes).toHaveLength(2);

      dispose();
    });
  });
});
