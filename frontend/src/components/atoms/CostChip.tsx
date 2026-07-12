interface CostChipProps {
  amount: string;
  label?: string;
}
export function CostChip(props: CostChipProps) {
  return (
    <span class="cost-chip">
      <span class="label">{props.label ?? "$"}</span>
      <span class="mono">{props.amount}</span>
    </span>
  );
}
