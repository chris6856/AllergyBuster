import React from 'react';
import {ScrollView, StyleSheet, Text} from 'react-native';
import {SubscriptionOffer} from '../components/SubscriptionOffer';
import {APP_NAME} from '../constants/brand';
import {colors, fontSizes, spacing} from '../constants/theme';

/** Stand-alone subscription screen (2.0 M11). */
export function PaywallScreen() {
  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Text style={styles.title}>{APP_NAME} Premium</Text>
      <SubscriptionOffer />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {flex: 1, backgroundColor: colors.background},
  content: {paddingHorizontal: spacing.md, paddingTop: spacing.xl, paddingBottom: spacing.xl},
  title: {fontSize: fontSizes.xxl, fontWeight: '800', color: colors.textPrimary, textAlign: 'center', marginBottom: spacing.md},
});
