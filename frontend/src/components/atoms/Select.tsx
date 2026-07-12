import { For, createEffect } from "solid-js";

interface Option {
  value: string;
  label: string;
}

interface Props {
  value: string;
  options: Option[];
  onChange?: (v: string) => void;
  class?: string;
  ariaLabel?: string;
}

export function Select(props: Props) {
  let ref: HTMLSelectElement | undefined;

  // SolidJS 의 native <select value> binding 이 Kobalte Dialog.Portal 같은
  // 일부 mount 시점에서 누락되는 경우가 있어, ref 로 직접 .value 를 sync
  // 하고 <option selected> 도 reactive 하게 명시한다. 둘 다 두면 어느 쪽이
  // 깨져도 selected option 이 props.value 와 항상 일치한다.
  createEffect(() => {
    if (ref && ref.value !== props.value) ref.value = props.value;
  });

  return (
    <select
      ref={ref}
      class={`select ${props.class ?? ""}`}
      aria-label={props.ariaLabel}
      onChange={(e) => props.onChange?.(e.currentTarget.value)}
      style={{
        appearance: "none",
        "background-image": "none",
        "padding-right": "28px",
      }}
    >
      <For each={props.options}>
        {(o) => (
          <option value={o.value} selected={o.value === props.value}>
            {o.label}
          </option>
        )}
      </For>
    </select>
  );
}
