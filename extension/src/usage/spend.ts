import { argoFetch } from "../lib/argo";
import { TimeseriesResponse } from "./types";

export { aggregateSpend, spendSince, topLanesWithOther } from "./aggregate";

// The 30-day series is ~360 KB (every lane argo has ever seen, per day) —
// 7–15 s over the mobile router.
export function getTimeseries(): Promise<TimeseriesResponse> {
  return argoFetch<TimeseriesResponse>(
    `/usage/timeseries?range=30d&grain=day&metric=cost&groupBy=sub_tool`,
  );
}
