/**
 * Premium access (2.0 M11): the 1.x lifetime unlock (grandfathered) or an
 * active subscription. The store is the source of truth; a cached result
 * keeps the app usable offline for a while.
 */

/** How long a "subscription active" result is trusted without re-checking the store. */
export const OFFLINE_GRACE_MS = 7 * 24 * 3600 * 1000;

export interface SubscriptionCache {
  active: boolean;
  /** When the store last confirmed it (ms). */
  checkedAt: number;
}

export function isEntitled(lifetime: boolean, sub: SubscriptionCache | null, now: number): boolean {
  if (lifetime) {
    return true;
  }
  return !!sub && sub.active && now - sub.checkedAt < OFFLINE_GRACE_MS;
}

export function parseSubscriptionCache(raw: string | null): SubscriptionCache | null {
  try {
    const v = raw ? JSON.parse(raw) : null;
    return v && typeof v.active === 'boolean' && typeof v.checkedAt === 'number' ? v : null;
  } catch {
    return null;
  }
}

interface AndroidOfferDetails {
  basePlanId: string;
  offerId?: string | null;
  offerToken: string;
}

/**
 * Google Play needs an offer token for each subscription purchase. Use the
 * base plan's own token (no offerId), not a promotional offer's.
 */
export function baseOfferToken(details: AndroidOfferDetails[] | null | undefined): string | null {
  if (!details?.length) {
    return null;
  }
  return (details.find(d => !d.offerId) ?? details[0]).offerToken;
}

/** "Save 37%" for a yearly plan against 12 monthly payments; null if not a saving. */
export function yearlySavingPercent(monthly: number | null | undefined, yearly: number | null | undefined): number | null {
  if (!monthly || !yearly || monthly <= 0) {
    return null;
  }
  const pct = Math.round((1 - yearly / (monthly * 12)) * 100);
  return pct > 0 ? pct : null;
}
