import { createSignal } from "solid-js";

import { Sheet } from "@/components/shell/Sheet";
import {
  QuotaFooter,
  ScraperFormFields,
  createScraperFormState,
} from "./ScraperFormFields";
import { useApp } from "@/router";

interface Props {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  /** 새로 만든 project 의 id 가 있으면 prefill — Stage 0 rail 에서 직접 진입 시. */
  existingRunId?: number;
  initialQuery?: string;
}

export function NewSearchSheet(props: Props) {
  const { runs, today } = useApp();
  const state = createScraperFormState({ initialQuery: props.initialQuery });

  const [submitting, setSubmitting] = createSignal(false);
  const [error, setError] = createSignal<string | null>(null);

  async function submit() {
    if (!state.valid() || props.existingRunId == null) {
      setError(
        props.existingRunId == null
          ? "run_id 가 없음 — dashboard 의 +New project 로 진입해야 함"
          : "입력값을 확인",
      );
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await runs.spawnStageRun({
        run_id: props.existingRunId,
        stage: "scraper",
        args: state.cliArgs(),
      });
      props.onOpenChange(false);
    } catch (e) {
      setError(String(e));
    } finally {
      setSubmitting(false);
    }
  }

  const quotaPct = () => today.quotaPercent();

  return (
    <Sheet
      open={props.open}
      onOpenChange={props.onOpenChange}
      title="Add Search"
      crumb="Stage 0 · scraper"
      primaryLabel={submitting() ? "Starting…" : "Add"}
      primaryDisabled={!state.valid() || submitting() || quotaPct() >= 95}
      onPrimary={submit}
      footer={
        <QuotaFooter
          estimated={state.estimatedQuota()}
          quotaUsed={today.quotaUsed()}
          quotaPercent={quotaPct()}
          error={error()}
        />
      }
    >
      <ScraperFormFields state={state} keywordAutofocus />
    </Sheet>
  );
}
