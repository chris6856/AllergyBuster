import {Platform} from 'react-native';

/** 1.x one-time unlock. No longer sold (2.0, decided 2026-11-20); kept so buyers keep access and can restore. */
export const LIFETIME_UNLOCK_SKU = 'lifetime_unlock';

/**
 * 2.0 subscriptions (M11): $1.99/month or $14.99/year. Create these product
 * IDs in App Store Connect (one subscription group) and Play Console (one
 * subscription each, with one auto-renewing base plan).
 */
export const SUBSCRIPTION_SKUS = {monthly: 'premium_monthly', yearly: 'premium_yearly'} as const;
export type PlanId = keyof typeof SUBSCRIPTION_SKUS;
export const ALL_SUBSCRIPTION_SKUS: string[] = Object.values(SUBSCRIPTION_SKUS);

/** Shown until the store returns localized prices. */
export const FALLBACK_PRICES: Record<PlanId, string> = {monthly: '$1.99', yearly: '$14.99'};

export const FREE_SCANS = 5;
export const SCANS_BEFORE_RATING = 3;

export const SUPPORT_EMAIL = 'david.christie@att.net';

/** Legal pages (required on the subscription paywall). Move to yourhealthiq.health at launch. */
export const PRIVACY_URL = 'https://allergybusted.com/privacy.html';
export const TERMS_URL = 'https://allergybusted.com/terms.html';
/** Apple's standard EULA, which App Store subscriptions may use as their Terms of Use. */
export const APPLE_EULA_URL = 'https://www.apple.com/legal/internet-services/itunes/dev/stdeula/';

export function manageSubscriptionsUrl(): string {
  return Platform.OS === 'ios'
    ? 'https://apps.apple.com/account/subscriptions'
    : 'https://play.google.com/store/account/subscriptions?package=com.allergybusterapp';
}
