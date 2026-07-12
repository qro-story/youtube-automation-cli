import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@solidjs/testing-library";

import { Button } from "../Button";
import { Checkbox } from "../Checkbox";
import { Chip } from "../Chip";
import { FieldLabel } from "../FieldLabel";
import { Input } from "../Input";
import { Radio } from "../Radio";

describe("form atoms", () => {
  it("Button respects disabled — onClick suppressed", () => {
    const onClick = vi.fn();
    render(() => (
      <Button variant="primary" disabled onClick={onClick}>
        Run
      </Button>
    ));
    fireEvent.click(screen.getByText("Run"));
    expect(onClick).not.toHaveBeenCalled();
  });

  it("Input warning class applied", () => {
    const { container } = render(() => <Input warning />);
    expect(container.querySelector(".input.warning")).toBeTruthy();
  });

  it("Checkbox toggles", () => {
    const onChange = vi.fn();
    render(() => (
      <Checkbox checked={false} onChange={onChange}>
        x
      </Checkbox>
    ));
    fireEvent.click(screen.getByText("x"));
    expect(onChange).toHaveBeenCalledWith(true);
  });

  it("Radio fires onSelect", () => {
    const onSelect = vi.fn();
    render(() => (
      <Radio checked={false} onSelect={onSelect}>
        r
      </Radio>
    ));
    fireEvent.click(screen.getByText("r"));
    expect(onSelect).toHaveBeenCalled();
  });

  it("Chip on/off classes", () => {
    const { container } = render(() => <Chip on>KR</Chip>);
    expect(container.querySelector(".chip.on")).toBeTruthy();
  });

  it("FieldLabel renders cli hint", () => {
    render(() => <FieldLabel cli="--days">Lookback</FieldLabel>);
    expect(screen.getByText("--days")).toBeInTheDocument();
  });

  it("FieldLabel renders user-facing hint instead of cli text", () => {
    render(() => <FieldLabel hint="최근 기간">Lookback</FieldLabel>);
    expect(screen.getByText("최근 기간")).toBeInTheDocument();
  });
});
