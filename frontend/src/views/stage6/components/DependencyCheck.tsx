import { LED } from "@/components/atoms/LED";
import type { DependencyStatus } from "@/api/types";

interface Props {
  status: DependencyStatus | null;
}

export function DependencyCheck(props: Props) {
  const entries = () =>
    [
      ["node", props.status?.node ?? false],
      ["npx", props.status?.npx ?? false],
      ["ffprobe", props.status?.ffprobe ?? false],
    ] as const;
  return (
    <div class="dependency-check">
      {entries().map(([name, ok]) => (
        <span>
          <LED tone={ok ? "success" : "error"} size="sm" still /> {name}
        </span>
      ))}
    </div>
  );
}
