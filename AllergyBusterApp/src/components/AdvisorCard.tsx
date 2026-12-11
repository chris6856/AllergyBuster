import React from 'react';
import {StyleSheet, Text, TouchableOpacity, View} from 'react-native';
import {borderRadius, colors, fontSizes, spacing} from '../constants/theme';
import {useAdvisorActions, useAdvisorSettings, useRestockSuggestions} from '../hooks/useAdvisor';
import {useListActions} from '../hooks/usePantry';

/**
 * Shopping Advisor suggestions (2.0 M16) on the shopping list: items that
 * are nearly due by the user's own buying rhythm. One-tap Add, or Not now
 * (the advisor waits longer for that item next time).
 */
export function AdvisorCard({listId}: {listId: string}) {
  const {data: settings} = useAdvisorSettings();
  const {data: suggestions = []} = useRestockSuggestions();
  const {notNow} = useAdvisorActions();
  const {addFreeText, addProduct} = useListActions();

  if (!suggestions.length || !settings?.enabled) {
    return null;
  }
  return (
    <View style={styles.card} accessibilityLabel={`${settings.name} suggestions`}>
      <Text style={styles.title}>🧺 {settings.name} suggests</Text>
      {suggestions.map(s => (
        <View key={s.itemKey} style={styles.row}>
          <View style={styles.text}>
            <Text style={styles.label} numberOfLines={2}>{s.label}</Text>
            <Text style={styles.reason}>{s.reason}</Text>
          </View>
          <TouchableOpacity
            style={styles.add}
            onPress={() => (s.gtin ? addProduct.mutate([listId, s.gtin, s.label]) : addFreeText.mutate([listId, s.label]))}
            accessibilityRole="button"
            accessibilityLabel={`Add ${s.label}`}>
            <Text style={styles.addText}>Add</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.later} onPress={() => notNow.mutate(s)} accessibilityRole="button" accessibilityLabel={`Not now: ${s.label}`}>
            <Text style={styles.laterText}>Not now</Text>
          </TouchableOpacity>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {backgroundColor: colors.surface, borderRadius: borderRadius.md, padding: spacing.sm, marginBottom: spacing.sm, borderLeftWidth: 4, borderLeftColor: colors.primary},
  title: {fontSize: fontSizes.md, fontWeight: '700', color: colors.textPrimary, marginBottom: spacing.xs},
  row: {flexDirection: 'row', alignItems: 'center', paddingVertical: spacing.xs},
  text: {flex: 1, marginRight: spacing.sm},
  label: {fontSize: fontSizes.md, color: colors.textPrimary},
  reason: {fontSize: fontSizes.xs, color: colors.textSecondary},
  add: {backgroundColor: colors.primary, borderRadius: borderRadius.sm, paddingVertical: spacing.xs, paddingHorizontal: spacing.md, marginRight: spacing.xs},
  addText: {color: colors.white, fontWeight: '600', fontSize: fontSizes.sm},
  later: {paddingVertical: spacing.xs, paddingHorizontal: spacing.xs},
  laterText: {color: colors.textSecondary, fontSize: fontSizes.sm},
});
