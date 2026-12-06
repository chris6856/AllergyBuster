import React from 'react';
import {ScrollView, StyleSheet, Text} from 'react-native';
import {SubscriptionOffer} from '../components/SubscriptionOffer';
import {usePurchase} from '../providers/PurchaseProvider';
import {APP_NAME} from '../constants/brand';
import {colors, fontSizes, spacing} from '../constants/theme';

/** Stand-alone subscription screen (2.0 M11). */
export function PaywallScreen() {
  const {hasLifetime, subscriptionActive} = usePurchase();
  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Text style={styles.title}>{APP_NAME} Premium</Text>
      {hasLifetime || subscriptionActive ? (
        <Text style={styles.have}>
          {hasLifetime ? 'You have lifetime Premium access. Thank you!' : 'Your Premium subscription is active.'}
        </Text>
      ) : null}
      <SubscriptionOffer />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {flex: 1, backgroundColor: colors.background},
  content: {paddingHorizontal: spacing.md, paddingTop: spacing.xl, paddingBottom: spacing.xl},
  have: {fontSize: fontSizes.md, color: colors.primary, fontWeight: '700', textAlign: 'center', marginBottom: spacing.md},
  title: {fontSize: fontSizes.xxl, fontWeight: '800', color: colors.textPrimary, textAlign: 'center', marginBottom: spacing.md},
});
