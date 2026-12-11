// Pure scheduling helpers, shared by the cron worker and manual-sync route.
const DAY = 24 * 60 * 60 * 1000;
export const SCAN_VERSION = 10;
export const BATCH_SIZE = 40;
export const REQUEST_SPACING_MS = 750;
export const BATCH_BUDGET_MS = 90_000;
export function bounded(value, fallback, min, max) {
  const n = Number(value);
  return Math.max(min, Math.min(max, Number.isFinite(n) && n > 0 ? Math.floor(n) : fallback));
}
export function createScan(account, now, lookbackDays, rescan = false) {
  const start = +now - lookbackDays * DAY;
  const previous = +new Date(account.lastSynced || 0);
  const incremental = !rescan && account.renewalScanVersion === SCAN_VERSION && previous > 0;
  return {
    version: SCAN_VERSION,
    after: Math.floor(Math.max(start, incremental ? previous - DAY : 0) / 1000),
    before: Math.ceil(+now / 1000),
    full: !incremental,
    pageToken: null,
    ids: [],
    loaded: false,
  };
}
export function nextRetryAt(now, retryCount, serverDelay = 0) {
  // Respect Google's requested delay, otherwise use a 15m -> 6h exponential cooldown.
  const exponential = Math.min(6 * 60 * 60_000, 15 * 60_000 * 2 ** Math.min(Math.max(retryCount - 1, 0), 5));
  return new Date(+now + Math.max(exponential, serverDelay));
}
export function manualDueAt(account, now) {
  // A manual click cannot bypass a provider-imposed cooldown.
  return account.retryCount > 0 && +new Date(account.nextSyncAt) > +now
    ? new Date(account.nextSyncAt) : now;
}
