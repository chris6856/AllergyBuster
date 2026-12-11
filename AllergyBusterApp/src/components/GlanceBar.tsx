import React from 'react';
import {StyleSheet, Text, View} from 'react-native';
import {borderRadius, colors, fontSizes, spacing} from '../constants/theme';
import {Glance, GlanceLevel} from '../analysis/glance';

const STYLE: Record<GlanceLevel, {bg: string; fg: string; icon: string}> = {
  red: {bg: '#FDECEA', fg: colors.danger, icon: '⛔'},
  amber: {bg: colors.warningLight, fg: '#8A5300', icon: '⚠'},
  green: {bg: '#E8F5E9', fg: colors.primary, icon: '✓'},
  grey: {bg: colors.background, fg: colors.textSecondary, icon: '?'},
};

/**
 * "At a glance" (2.0): one color for the product, based on the user's own
 * settings. Says so, and that it isn't a safety rating.
 */
export function GlanceBar({glance}: {glance: Glance}) {
  const s = STYLE[glance.level];
  return (
    <View
      style={[styles.bar, {backgroundColor: s.bg, borderColor: s.fg}]}
      accessibilityRole="summary"
      accessibilityLabel={`${glance.title}. ${glance.reasons.join('. ')}`}>
      <View style={styles.header}>
        <View style={[styles.dot, {backgroundColor: s.fg}]}>
          <Text style={styles.icon}>{s.icon}</Text>
        </View>
        <Text style={[styles.title, {color: s.fg}]}>{glance.title}</Text>
      </View>
      {glance.reasons.map(r => (
        <Text key={r} style={styles.reason} numberOfLines={2}>
          • {r}
        </Text>
      ))}
      <Text style={styles.note}>Based on your allergens and preferences. Not a safety rating.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {marginHorizontal: spacing.md, marginTop: spacing.md, borderRadius: borderRadius.lg, borderWidth: 1, padding: spacing.md},
  header: {flexDirection: 'row', alignItems: 'center', marginBottom: spacing.xs},
  dot: {width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center', marginRight: spacing.sm},
  icon: {color: colors.white, fontSize: fontSizes.sm, fontWeight: '800'},
  title: {fontSize: fontSizes.lg, fontWeight: '800'},
  reason: {fontSize: fontSizes.sm, color: colors.textPrimary, lineHeight: 19},
  note: {fontSize: fontSizes.xs, color: colors.textSecondary, fontStyle: 'italic', marginTop: spacing.xs},
});
