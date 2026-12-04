import React, {useState} from 'react';
import {ActivityIndicator, Linking, Platform, StyleSheet, Text, TouchableOpacity, View} from 'react-native';
import {usePurchase} from '../providers/PurchaseProvider';
import {APPLE_EULA_URL, PlanId, PRIVACY_URL, TERMS_URL} from '../constants/purchases';
import {APP_NAME} from '../constants/brand';
import {borderRadius, colors, fontSizes, spacing} from '../constants/theme';

const BENEFITS = [
  'Unlimited barcode and label scanning',
  'Recall alerts and weekly ingredient-change checks for your lists',
  'Hazard lists, Medicine Check and plain-language explanations',
  'Store prices, sales and sending lists to your Kroger cart',
  'Shopping Advisor and the assistant',
];

const open = (url: string) => Linking.openURL(url).catch(() => {});

/**
 * Subscription plans (2.0 M11) with the disclosures the App Store and
 * Google Play require: price per period, auto-renewal, how to cancel, and
 * links to the Terms of Use and Privacy Policy.
 */
export function SubscriptionOffer() {
  const {plans, yearlySaving, subscribe, restore, error} = usePurchase();
  const [plan, setPlan] = useState<PlanId>('yearly');
  const [busy, setBusy] = useState<'buy' | 'restore' | null>(null);

  const run = async (kind: 'buy' | 'restore') => {
    setBusy(kind);
    await (kind === 'buy' ? subscribe(plan) : restore());
    setBusy(null);
  };

  const options: {id: PlanId; title: string; price: string; note?: string}[] = [
    {id: 'yearly', title: 'Yearly', price: `${plans.yearly.displayPrice} / year`, note: yearlySaving ? `Save ${yearlySaving}%` : undefined},
    {id: 'monthly', title: 'Monthly', price: `${plans.monthly.displayPrice} / month`},
  ];
  const chosen = options.find(o => o.id === plan)!;

  return (
    <View>
      {BENEFITS.map(b => (
        <View key={b} style={styles.benefit}>
          <Text style={styles.check}>✓</Text>
          <Text style={styles.benefitText}>{b}</Text>
        </View>
      ))}

      <View style={styles.plans}>
        {options.map(o => {
          const on = o.id === plan;
          return (
            <TouchableOpacity
              key={o.id}
              style={[styles.plan, on && styles.planOn]}
              onPress={() => setPlan(o.id)}
              accessibilityRole="radio"
              accessibilityState={{selected: on}}
              accessibilityLabel={`${o.title}, ${o.price}`}>
              <Text style={styles.planTitle}>{o.title}</Text>
              <Text style={styles.planPrice}>{o.price}</Text>
              {o.note ? <Text style={styles.planNote}>{o.note}</Text> : null}
            </TouchableOpacity>
          );
        })}
      </View>

      {error ? <Text style={styles.error}>{error}</Text> : null}

      <TouchableOpacity
        style={[styles.buy, busy === 'buy' && styles.disabled]}
        onPress={() => run('buy')}
        disabled={!!busy}
        accessibilityRole="button"
        accessibilityLabel={`Subscribe ${chosen.title.toLowerCase()}, ${chosen.price}`}>
        {busy === 'buy' ? <ActivityIndicator color={colors.white} /> : <Text style={styles.buyText}>Subscribe {chosen.title.toLowerCase()}</Text>}
      </TouchableOpacity>

      <TouchableOpacity style={styles.restore} onPress={() => run('restore')} disabled={!!busy} accessibilityRole="button">
        {busy === 'restore' ? <ActivityIndicator color={colors.primary} /> : <Text style={styles.restoreText}>Restore purchases</Text>}
      </TouchableOpacity>

      <Text style={styles.fine}>
        {chosen.price}, billed through your {Platform.OS === 'ios' ? 'Apple ID' : 'Google Play account'}. The subscription renews
        automatically unless you cancel at least 24 hours before the end of the current period. Manage or cancel anytime in your{' '}
        {Platform.OS === 'ios' ? 'App Store account settings' : 'Google Play subscriptions'}. Bought {APP_NAME} (AllergyBuster)
        lifetime access before? Tap Restore purchases; you keep it.
      </Text>
      <View style={styles.links}>
        <Text style={styles.link} accessibilityRole="link" onPress={() => open(Platform.OS === 'ios' ? APPLE_EULA_URL : TERMS_URL)}>
          Terms of Use
        </Text>
        <Text style={styles.dot}> · </Text>
        <Text style={styles.link} accessibilityRole="link" onPress={() => open(PRIVACY_URL)}>
          Privacy Policy
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  benefit: {flexDirection: 'row', alignItems: 'flex-start', marginBottom: spacing.xs},
  check: {color: colors.primary, fontWeight: '700', marginRight: spacing.sm, fontSize: fontSizes.md},
  benefitText: {flex: 1, fontSize: fontSizes.md, color: colors.textPrimary},
  plans: {flexDirection: 'row', marginTop: spacing.md},
  plan: {
    flex: 1,
    borderWidth: 2,
    borderColor: colors.border,
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    marginHorizontal: spacing.xs,
    alignItems: 'center',
    backgroundColor: colors.surface,
  },
  planOn: {borderColor: colors.primary},
  planTitle: {fontSize: fontSizes.md, fontWeight: '700', color: colors.textPrimary},
  planPrice: {fontSize: fontSizes.sm, color: colors.textPrimary, marginTop: 2},
  planNote: {fontSize: fontSizes.xs, color: colors.primary, fontWeight: '700', marginTop: 2},
  error: {color: colors.danger, textAlign: 'center', marginTop: spacing.sm},
  buy: {backgroundColor: colors.primary, borderRadius: borderRadius.lg, paddingVertical: spacing.md, alignItems: 'center', marginTop: spacing.md},
  buyText: {color: colors.white, fontSize: fontSizes.md, fontWeight: '700'},
  disabled: {opacity: 0.6},
  restore: {alignItems: 'center', padding: spacing.sm, marginTop: spacing.xs},
  restoreText: {color: colors.primary, fontWeight: '600', fontSize: fontSizes.md},
  fine: {fontSize: fontSizes.xs, color: colors.textSecondary, textAlign: 'center', lineHeight: 16, marginTop: spacing.xs},
  links: {flexDirection: 'row', justifyContent: 'center', marginTop: spacing.sm},
  link: {fontSize: fontSizes.xs, color: colors.primary, fontWeight: '600'},
  dot: {fontSize: fontSizes.xs, color: colors.textSecondary},
});
