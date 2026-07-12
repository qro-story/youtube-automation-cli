import { describe, expect, it } from "vitest";
import { createUndoStack } from "../useUndoStack";

describe("createUndoStack", () => {
  it("push and pop in LIFO order", () => {
    const s = createUndoStack<number>({ capacity: 5 });
    s.push(1); s.push(2); s.push(3);
    expect(s.size()).toBe(3);
    expect(s.pop()).toBe(3);
    expect(s.pop()).toBe(2);
    expect(s.size()).toBe(1);
  });

  it("returns undefined when empty", () => {
    const s = createUndoStack<string>({ capacity: 3 });
    expect(s.pop()).toBeUndefined();
  });

  it("drops oldest beyond capacity", () => {
    const s = createUndoStack<number>({ capacity: 3 });
    s.push(1); s.push(2); s.push(3); s.push(4); s.push(5);
    expect(s.size()).toBe(3);
    expect(s.pop()).toBe(5);
    expect(s.pop()).toBe(4);
    expect(s.pop()).toBe(3);
    expect(s.pop()).toBeUndefined();
  });

  it("clear empties the stack", () => {
    const s = createUndoStack<number>({ capacity: 5 });
    s.push(1); s.push(2);
    s.clear();
    expect(s.size()).toBe(0);
    expect(s.pop()).toBeUndefined();
  });

  it("default capacity is 5", () => {
    const s = createUndoStack<number>();
    for (let i = 1; i <= 7; i++) s.push(i);
    expect(s.size()).toBe(5);
  });
});
