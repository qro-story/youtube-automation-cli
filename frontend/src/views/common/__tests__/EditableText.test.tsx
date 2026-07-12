import { fireEvent, render, screen } from "@solidjs/testing-library";
import { describe, expect, it, vi } from "vitest";

import { EditableText } from "../EditableText";

describe("EditableText", () => {
  it("renders the value as plain text initially", () => {
    render(() => <EditableText value="hello" onSave={() => {}} />);
    expect(screen.getByText("hello")).toBeInTheDocument();
  });

  it("switches to input on click", () => {
    render(() => <EditableText value="hello" onSave={() => {}} />);
    fireEvent.click(screen.getByText("hello"));
    expect(screen.getByRole("textbox")).toHaveValue("hello");
  });

  it("calls onSave on blur if changed", () => {
    const onSave = vi.fn();
    render(() => <EditableText value="hello" onSave={onSave} />);
    fireEvent.click(screen.getByText("hello"));
    const input = screen.getByRole("textbox") as HTMLInputElement;
    fireEvent.input(input, { target: { value: "world" } });
    fireEvent.blur(input);
    expect(onSave).toHaveBeenCalledWith("world");
  });

  it("does not call onSave on blur if unchanged", () => {
    const onSave = vi.fn();
    render(() => <EditableText value="hello" onSave={onSave} />);
    fireEvent.click(screen.getByText("hello"));
    fireEvent.blur(screen.getByRole("textbox"));
    expect(onSave).not.toHaveBeenCalled();
  });

  it("Esc reverts and exits without onSave", () => {
    const onSave = vi.fn();
    render(() => <EditableText value="hello" onSave={onSave} />);
    fireEvent.click(screen.getByText("hello"));
    const input = screen.getByRole("textbox") as HTMLInputElement;
    fireEvent.input(input, { target: { value: "world" } });
    fireEvent.keyDown(input, { key: "Escape" });
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByText("hello")).toBeInTheDocument();
  });

  it("Cmd+Enter saves immediately (single-line)", () => {
    const onSave = vi.fn();
    render(() => <EditableText value="hello" onSave={onSave} />);
    fireEvent.click(screen.getByText("hello"));
    const input = screen.getByRole("textbox") as HTMLInputElement;
    fireEvent.input(input, { target: { value: "world" } });
    fireEvent.keyDown(input, { key: "Enter", metaKey: true });
    expect(onSave).toHaveBeenCalledWith("world");
  });

  it("multiline=true uses textarea and preserves Enter for newline", () => {
    const onSave = vi.fn();
    render(() => <EditableText value="line1" onSave={onSave} multiline />);
    fireEvent.click(screen.getByText("line1"));
    const textarea = screen.getByRole("textbox") as HTMLTextAreaElement;
    fireEvent.input(textarea, { target: { value: "line1\nline2" } });
    fireEvent.keyDown(textarea, { key: "Enter" });
    expect(onSave).not.toHaveBeenCalled();
    fireEvent.keyDown(textarea, { key: "Enter", metaKey: true });
    expect(onSave).toHaveBeenCalledWith("line1\nline2");
  });
});
