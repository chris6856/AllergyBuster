import React, {useState} from 'react';
import {StyleSheet, Text, TouchableOpacity, View} from 'react-native';
import {borderRadius, colors, fontSizes, spacing} from '../constants/theme';

interface Props {
  text?: string;
  isLoading?: boolean;
}

/** Tip of the day: compact (two lines); tap to read it all. */
export function TipCard({text, isLoading}: Props) {
  const [open, setOpen] = useState(false);
  return (
    <TouchableOpacity
      style={styles.container}
      onPress={() => setOpen(o => !o)}
      disabled={isLoading || !text}
      activeOpacity={0.8}
      accessibilityRole="button"
      accessibilityState={{expanded: open}}
      accessibilityLabel={text ? `Tip of the day: ${text}` : 'Tip of the day loading'}>
      <Text style={styles.icon}>💡</Text>
      <View style={styles.body}>
        <Text style={styles.heading}>Tip of the day</Text>
        {isLoading ? (
          <View style={styles.skeletonLine} />
        ) : (
          <Text style={styles.tipText} numberOfLines={open ? undefined : 2}>
            {text}
          </Text>
        )}
      </View>
      {text && !isLoading ? <Text style={styles.more}>{open ? 'Less' : 'More'}</Text> : null}
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: colors.surface,
    borderRadius: borderRadius.lg,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderLeftWidth: 4,
    borderLeftColor: colors.primary,
  },
  icon: {fontSize: 16, marginRight: spacing.sm, marginTop: 1},
  body: {flex: 1},
  heading: {fontSize: fontSizes.xs, fontWeight: '700', color: colors.primary, textTransform: 'uppercase', letterSpacing: 0.5},
  tipText: {fontSize: fontSizes.sm, color: colors.textPrimary, lineHeight: 19, marginTop: 2},
  more: {fontSize: fontSizes.xs, color: colors.primary, fontWeight: '700', marginLeft: spacing.sm, marginTop: 1},
  skeletonLine: {height: 12, width: '85%', borderRadius: borderRadius.sm, backgroundColor: colors.border, marginTop: spacing.xs},
});
