/**
 * Shopping Advisor (2.0 M16): restock suggestions from purchase history,
 * computed on the device. Each item's "turn" is the typical number of days
 * between purchases (median of the gaps). An item is suggested once it's
 * nearly due and isn't already on a list. "Not now" snoozes it and makes
 * the advisor more patient with that item until it's bought again.
 */

export interface PurchaseLike {
  itemKey: string;
  gtin: string | null;
  label: string;
  purchasedAt: string; // ISO
}

export interface SnoozeRecord {
  /** Don't suggest before this time (ISO). */
  until: string;
  /** "Not now" taps since the item was last bought. */
  dismissals: number;
  /** When the last "Not now" was tapped (ISO). */
  at: string;
}

export interface RestockSuggestion {
  itemKey: string;
  gtin: string | null;
  label: string;
  /** Typical days between purchases (after "Not now" adjustments). */
  turnDays: number;
  daysSinceLast: number;
  lastBought: string;
  /** Short reason, e.g. "You usually buy it every 6 days; last bought 7 days ago." */
  reason: string;
}

const DAY = 86400000;
/** Suggest a little early so it's on the list before the trip. */
const DUE_AT = 0.85;
/** Each "Not now" stretches the item's turn by this much (capped). */
const PATIENCE_STEP = 0.25;
const MAX_PATIENCE = 2;
/** Ignore items not bought for this many turns: probably no longer wanted. */
const STALE_TURNS = 4;

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

const days = (ms: number) => Math.round(ms / DAY);
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;

function every(turn: number): string {
  if (turn === 1) {
    return 'every day';
  }
  if (turn % 7 === 0) {
    return turn === 7 ? 'every week' : `every ${turn / 7} weeks`;
  }
  return `every ${turn} days`;
}

/**
 * @param history purchase events (any order)
 * @param onList item keys already on a list (unticked)
 * @param snoozes "Not now" records by item key
 */
export function restockSuggestions(
  history: PurchaseLike[],
  onList: Set<string>,
  snoozes: Record<string, SnoozeRecord>,
  now: Date,
  limit = 5,
): RestockSuggestion[] {
  const byItem = new Map<string, PurchaseLike[]>();
  for (const e of history) {
    const list = byItem.get(e.itemKey) ?? [];
    list.push(e);
    byItem.set(e.itemKey, list);
  }

  const out: (RestockSuggestion & {ratio: number})[] = [];
  for (const [key, events] of byItem) {
    if (onList.has(key)) {
      continue;
    }
    // One purchase per calendar day: several ticks in one trip aren't several turns.
    const dayStarts = [...new Set(events.map(e => Math.floor(Date.parse(e.purchasedAt) / DAY)))].sort((a, b) => a - b);
    if (dayStarts.length < 2) {
      continue; // need at least one gap to learn a turn
    }
    const gaps = dayStarts.slice(1).map((d, i) => d - dayStarts[i]);
    const latest = events.reduce((a, b) => (Date.parse(b.purchasedAt) > Date.parse(a.purchasedAt) ? b : a));
    const lastMs = Date.parse(latest.purchasedAt);

    // "Not now" counts only until the item is bought again.
    const sn = snoozes[key];
    const active = sn && Date.parse(sn.at) > lastMs ? sn : null;
    if (active && Date.parse(active.until) > now.getTime()) {
      continue;
    }
    const patience = 1 + Math.min(MAX_PATIENCE, (active?.dismissals ?? 0) * PATIENCE_STEP);
    const turn = Math.max(1, Math.round(median(gaps) * patience));
    const since = days(now.getTime() - lastMs);
    const ratio = since / turn;
    if (ratio < DUE_AT || ratio > STALE_TURNS) {
      continue;
    }
    out.push({
      itemKey: key,
      gtin: latest.gtin,
      label: latest.label,
      turnDays: turn,
      daysSinceLast: since,
      lastBought: latest.purchasedAt,
      reason: `You usually buy it ${every(turn)}; last bought ${since === 0 ? 'today' : `${plural(since, 'day')} ago`}.`,
      ratio,
    });
  }
  return out
    .sort((a, b) => b.ratio - a.ratio)
    .slice(0, limit)
    .map(({ratio: _r, ...s}) => s);
}

/** "Not now": snooze for half a turn (at least 2 days) and count the dismissal. */
export function snoozeRecord(prev: SnoozeRecord | undefined, s: RestockSuggestion, now: Date): SnoozeRecord {
  const stillCounting = prev && Date.parse(prev.at) > Date.parse(s.lastBought);
  return {
    until: new Date(now.getTime() + Math.max(2, Math.round(s.turnDays / 2)) * DAY).toISOString(),
    dismissals: (stillCounting ? prev!.dismissals : 0) + 1,
    at: now.toISOString(),
  };
}
