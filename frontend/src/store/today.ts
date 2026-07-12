import { createSignal } from "solid-js";

import { api } from "@/api/commands";

const DAILY_CAP_USD = 20;
const QUOTA_DAILY_CAP = 10000; // YouTube data API 자유티어 v3

export function createTodayStore() {
  const [burnCents, setBurnCents] = createSignal<number>(0);
  // 현재는 stage_outputs 의 quota_used 를 합산. live API 호출 X.
  const [quotaUsed, setQuotaUsed] = createSignal<number>(0);

  async function refresh() {
    setBurnCents(await api.todayBurn());
    // quota 는 일단 placeholder 0. 다음 plan 에서 stage_outputs.original_data_json
    // 의 quota_used 합산으로 채움.
    setQuotaUsed(0);
  }

  function burnUSD() {
    return burnCents() / 100;
  }
  function burnPercent() {
    return Math.min(100, (burnUSD() / DAILY_CAP_USD) * 100);
  }
  function quotaPercent() {
    return Math.min(100, (quotaUsed() / QUOTA_DAILY_CAP) * 100);
  }

  return {
    burnCents,
    quotaUsed,
    burnUSD,
    burnPercent,
    quotaPercent,
    DAILY_CAP_USD,
    QUOTA_DAILY_CAP,
    refresh,
  };
}

export type TodayStore = ReturnType<typeof createTodayStore>;
