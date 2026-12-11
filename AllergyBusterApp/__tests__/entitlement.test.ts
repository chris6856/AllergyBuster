import {baseOfferToken, isEntitled, OFFLINE_GRACE_MS, parseSubscriptionCache, yearlySavingPercent} from '../src/utils/entitlement';

const NOW = Date.parse('2026-12-03T12:00:00Z');

describe('premium entitlement', () => {
  it('grandfathers the 1.x lifetime unlock', () => {
    expect(isEntitled(true, null, NOW)).toBe(true);
    expect(isEntitled(true, {active: false, checkedAt: NOW}, NOW)).toBe(true);
  });

  it('accepts an active subscription the store confirmed recently', () => {
    expect(isEntitled(false, {active: true, checkedAt: NOW - 1000}, NOW)).toBe(true);
    expect(isEntitled(false, {active: false, checkedAt: NOW}, NOW)).toBe(false);
    expect(isEntitled(false, null, NOW)).toBe(false);
  });

  it('stops trusting an old "active" result after the offline grace period', () => {
    expect(isEntitled(false, {active: true, checkedAt: NOW - OFFLINE_GRACE_MS - 1}, NOW)).toBe(false);
  });

  it('reads the cached status safely', () => {
    expect(parseSubscriptionCache('{"active":true,"checkedAt":5}')).toEqual({active: true, checkedAt: 5});
    expect(parseSubscriptionCache('not json')).toBeNull();
    expect(parseSubscriptionCache('{"active":"yes"}')).toBeNull();
    expect(parseSubscriptionCache(null)).toBeNull();
  });
});

describe('Google Play offer token', () => {
  it('uses the base plan, not a promotional offer', () => {
    expect(
      baseOfferToken([
        {basePlanId: 'monthly', offerId: 'intro-50', offerToken: 'promo-token'},
        {basePlanId: 'monthly', offerId: null, offerToken: 'base-token'},
      ]),
    ).toBe('base-token');
    expect(baseOfferToken([{basePlanId: 'monthly', offerId: 'only', offerToken: 'x'}])).toBe('x');
    expect(baseOfferToken([])).toBeNull();
    expect(baseOfferToken(undefined)).toBeNull();
  });
});

describe('yearly saving', () => {
  it('compares the year with 12 monthly payments', () => {
    expect(yearlySavingPercent(1.99, 14.99)).toBe(37);
    expect(yearlySavingPercent(1.99, 30)).toBeNull();
    expect(yearlySavingPercent(null, 14.99)).toBeNull();
  });
});
