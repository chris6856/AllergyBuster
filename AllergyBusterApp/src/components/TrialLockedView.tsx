import React from 'react';
import {ScrollView, StyleSheet, Text} from 'react-native';
import {FREE_SCANS} from '../constants/purchases';
import {borderRadius, colors, fontSizes, spacing} from '../constants/theme';
import {SubscriptionOffer} from './SubscriptionOffer';

/** Shown on gated screens after the free scans (2.0: subscription plans). */
export function TrialLockedView() {
  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.container}>
      <Text style={styles.icon}>🔒</Text>
      <Text style={styles.title}>You've used your free scans</Text>
      <Text style={styles.body}>
        You've completed {FREE_SCANS} free scans. Subscribe to keep scanning and get everything below.
      </Text>
      <SubscriptionOffer />
      <Text style={styles.reassure}>Your saved products, shopping lists and allergy profile are still available.</Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: {flex: 1, backgroundColor: colors.background},
  container: {padding: spacing.lg, paddingBottom: spacing.xl},
  icon: {fontSize: 48, textAlign: 'center', marginBottom: spacing.sm},
  title: {fontSize: fontSizes.xl, fontWeight: '700', color: colors.textPrimary, textAlign: 'center', marginBottom: spacing.xs},
  body: {fontSize: fontSizes.md, color: colors.textSecondary, textAlign: 'center', lineHeight: 22, marginBottom: spacing.md},
  reassure: {
    marginTop: spacing.lg,
    fontSize: fontSizes.sm,
    color: colors.textSecondary,
    textAlign: 'center',
    backgroundColor: colors.surface,
    borderRadius: borderRadius.md,
    padding: spacing.sm,
  },
});
