import { playRewards, type Payout } from './receipts';

type HistoryQuery = { account: string; region: string; veteran?: number };

export function loadPayouts(query: () => HistoryQuery | null) {
  let records = $state.raw<Payout[]>([]);
  let pending = $state(false);
  let failed = $state(false);
  let attempt = $state(0);
  $effect(() => {
    attempt;
    const params = query();
    records = [];
    failed = false;
    pending = params != null;
    if (!params) return;

    const controller = new AbortController();
    const signal = controller.signal;
    playRewards(params.account, params.region, signal, params.veteran)
      .then((data) => {
        if (!signal.aborted) records = data;
      })
      .catch(() => {
        if (!signal.aborted) failed = true;
      })
      .finally(() => {
        if (!signal.aborted) pending = false;
      });

    return () => controller.abort();
  });

  return {
    get records() {
      return records;
    },
    get pending() {
      return pending;
    },
    get failed() {
      return failed;
    },
    retry() {
      attempt++;
    }
  };
}
