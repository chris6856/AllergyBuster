import React, {createContext, useCallback, useContext, useEffect, useMemo, useState} from 'react';
import {Platform} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {useIAP} from 'react-native-iap';
import {ALL_SUBSCRIPTION_SKUS, FALLBACK_PRICES, LIFETIME_UNLOCK_SKU, PlanId, SUBSCRIPTION_SKUS} from '../constants/purchases';
import {baseOfferToken, isEntitled, parseSubscriptionCache, SubscriptionCache, yearlySavingPercent} from '../utils/entitlement';

const LIFETIME_KEY = 'isPurchased'; // 1.x key: true = lifetime unlock owned
const SUBSCRIPTION_KEY = 'subscriptionStatus';

export interface PlanInfo {
  id: PlanId;
  sku: string;
  displayPrice: string;
  price: number | null;
}

interface PurchaseContextValue {
  /** Premium access: lifetime unlock (grandfathered) or an active subscription. */
  isPurchased: boolean;
  hasLifetime: boolean;
  subscriptionActive: boolean;
  isLoading: boolean;
  plans: Record<PlanId, PlanInfo>;
  /** Yearly vs 12 × monthly, e.g. 37. */
  yearlySaving: number | null;
  subscribe: (plan: PlanId) => Promise<void>;
  restore: () => Promise<void>;
  error: string | null;
}

const PurchaseContext = createContext<PurchaseContextValue | null>(null);

/**
 * Purchases (2.0 M11): monthly and yearly subscriptions; the 1.x lifetime
 * unlock is no longer sold but its owners keep premium and can restore it.
 */
export function PurchaseProvider({children}: {children: React.ReactNode}) {
  const [lifetime, setLifetime] = useState<boolean | null>(null); // null = loading
  const [sub, setSub] = useState<SubscriptionCache | null>(null);
  const [error, setError] = useState<string | null>(null);

  const markLifetime = useCallback(async () => {
    await AsyncStorage.setItem(LIFETIME_KEY, 'true');
    setLifetime(true);
  }, []);

  const saveSub = useCallback(async (active: boolean) => {
    const value = {active, checkedAt: Date.now()};
    await AsyncStorage.setItem(SUBSCRIPTION_KEY, JSON.stringify(value));
    setSub(value);
  }, []);

  const {
    connected,
    subscriptions,
    fetchProducts,
    requestPurchase,
    finishTransaction,
    availablePurchases,
    getAvailablePurchases,
    getActiveSubscriptions,
    restorePurchases,
  } = useIAP({
    onPurchaseSuccess: async purchase => {
      // Android deferred payments arrive as 'pending' first: grant only when purchased.
      if (purchase.purchaseState !== 'purchased') {
        return;
      }
      if (purchase.productId === LIFETIME_UNLOCK_SKU) {
        await markLifetime();
      } else if (ALL_SUBSCRIPTION_SKUS.includes(purchase.productId)) {
        await saveSub(true);
      }
      try {
        await finishTransaction({purchase, isConsumable: false});
      } catch {
        // Non-critical: iOS replays unfinished transactions; Android acknowledges on the next query.
      }
    },
    onPurchaseError: purchaseError => {
      setError(purchaseError.message || 'Purchase failed. Please try again.');
    },
  });

  // Local cache first, so gated screens render immediately.
  useEffect(() => {
    Promise.all([AsyncStorage.getItem(LIFETIME_KEY), AsyncStorage.getItem(SUBSCRIPTION_KEY)]).then(([l, s]) => {
      setSub(parseSubscriptionCache(s));
      setLifetime(l === 'true');
    });
  }, []);

  // Then the store: prices, lifetime ownership and whether a subscription is active.
  const checkStore = useCallback(async () => {
    try {
      const active = await getActiveSubscriptions(ALL_SUBSCRIPTION_SKUS);
      await saveSub(active.some(a => a.isActive && ALL_SUBSCRIPTION_SKUS.includes(a.productId)));
    } catch {
      // Offline or store error: keep the cached status (trusted for a limited time).
    }
  }, [getActiveSubscriptions, saveSub]);

  useEffect(() => {
    if (connected) {
      fetchProducts({skus: ALL_SUBSCRIPTION_SKUS, type: 'subs'});
      getAvailablePurchases();
      checkStore();
    }
  }, [connected, fetchProducts, getAvailablePurchases, checkStore]);

  // Reinstalls / new devices: the store remembers the 1.x lifetime unlock.
  useEffect(() => {
    if (availablePurchases.some(p => p.productId === LIFETIME_UNLOCK_SKU)) {
      markLifetime();
    }
  }, [availablePurchases, markLifetime]);

  const plans = useMemo(() => {
    const info = (id: PlanId): PlanInfo => {
      const p = subscriptions.find(s => s.id === SUBSCRIPTION_SKUS[id]);
      return {id, sku: SUBSCRIPTION_SKUS[id], displayPrice: p?.displayPrice ?? FALLBACK_PRICES[id], price: p?.price ?? null};
    };
    return {monthly: info('monthly'), yearly: info('yearly')};
  }, [subscriptions]);

  const subscribe = useCallback(
    async (plan: PlanId) => {
      setError(null);
      const sku = SUBSCRIPTION_SKUS[plan];
      try {
        if (Platform.OS === 'android') {
          const product = subscriptions.find(s => s.id === sku) as {subscriptionOfferDetailsAndroid?: any[]} | undefined;
          const offerToken = baseOfferToken(product?.subscriptionOfferDetailsAndroid);
          if (!offerToken) {
            setError('This plan is not available right now. Please try again later.');
            return;
          }
          await requestPurchase({request: {google: {skus: [sku], subscriptionOffers: [{sku, offerToken}]}}, type: 'subs'});
        } else {
          await requestPurchase({request: {apple: {sku}}, type: 'subs'});
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Purchase failed. Please try again.');
      }
    },
    [requestPurchase, subscriptions],
  );

  const restore = useCallback(async () => {
    setError(null);
    try {
      // restorePurchases syncs with Apple first on iOS, then refreshes availablePurchases.
      await restorePurchases();
      await checkStore();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not restore purchases.');
    }
  }, [restorePurchases, checkStore]);

  const value: PurchaseContextValue = {
    isPurchased: isEntitled(lifetime === true, sub, Date.now()),
    hasLifetime: lifetime === true,
    subscriptionActive: isEntitled(false, sub, Date.now()),
    isLoading: lifetime === null,
    plans,
    yearlySaving: yearlySavingPercent(plans.monthly.price, plans.yearly.price) ?? yearlySavingPercent(1.99, 14.99),
    subscribe,
    restore,
    error,
  };

  return <PurchaseContext.Provider value={value}>{children}</PurchaseContext.Provider>;
}

export function usePurchase() {
  const ctx = useContext(PurchaseContext);
  if (!ctx) {
    throw new Error('usePurchase must be used within a PurchaseProvider');
  }
  return ctx;
}
