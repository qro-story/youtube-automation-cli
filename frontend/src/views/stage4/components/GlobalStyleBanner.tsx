import { Button } from "@/components/atoms/Button";

interface Props {
  text: string;
}

export function GlobalStyleBanner(props: Props) {
  return (
    <div class="global-style-banner">
      <div>
        <div class="mono muted">Global style</div>
        <div class="mono">
          {props.text || "No global style in this storyboard."}
        </div>
      </div>
      <Button
        variant="ghost"
        size="sm"
        onClick={() => navigator.clipboard?.writeText(props.text)}
      >
        Copy
      </Button>
    </div>
  );
}
