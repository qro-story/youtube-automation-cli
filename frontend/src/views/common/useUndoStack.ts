export interface UndoStack<T> {
  push(entry: T): void;
  pop(): T | undefined;
  size(): number;
  clear(): void;
}

export interface UndoStackOptions {
  capacity?: number;
}

export function createUndoStack<T>(opts: UndoStackOptions = {}): UndoStack<T> {
  const capacity = opts.capacity ?? 5;
  if (capacity < 1) throw new Error("capacity must be >= 1");
  const buf: T[] = [];
  return {
    push(entry: T) {
      buf.push(entry);
      while (buf.length > capacity) buf.shift();
    },
    pop() {
      return buf.pop();
    },
    size() {
      return buf.length;
    },
    clear() {
      buf.length = 0;
    },
  };
}
