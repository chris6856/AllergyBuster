import React, {useState} from 'react';
import {ActivityIndicator, Image, StyleSheet, Text, TouchableOpacity, View} from 'react-native';
import {StackActions, useNavigation, useRoute} from '@react-navigation/native';
import {useQuery} from '@tanstack/react-query';
import {borderRadius, colors, fontSizes, spacing} from '../constants/theme';
import {ProductRecord} from '../types/product';
import {findAlternatives} from '../services/alternativesService';
import {usePantryActions, useSavedProducts} from '../hooks/usePantry';
import {displayProductName} from '../utils/productRecord';
import {MainTabNavigationProp} from '../navigation/navigationTypes';

/**
 * Simpler alternatives (2.0): same-category products with none of the
 * user's allergens and fewer additives or less processing. Each says
 * exactly why it's listed. Opening one doesn't use a free scan.
 */
export function AlternativesCard({record, profileKeys}: {record: ProductRecord; profileKeys: string[]}) {
  const navigation = useNavigation<MainTabNavigationProp>();
  const route = useRoute();
  const {data: approved = []} = useSavedProducts({status: 'approved'});
  const {addToList} = usePantryActions();
  const [added, setAdded] = useState<Set<string>>(new Set());

  const {data, isLoading, isError} = useQuery({
    queryKey: ['alternatives', record.gtin, [...profileKeys].sort().join(','), approved.length],
    queryFn: () => findAlternatives(record, profileKeys, approved.map(a => a.latest)),
    staleTime: 6 * 3600 * 1000,
    retry: 1,
  });

  const open = (gtin: string) => {
    const params = {barcode: gtin, fromAlternative: true};
    if (route.name === 'ScanResult') {
      navigation.dispatch(StackActions.push('ScanResult', params));
    } else {
      navigation.navigate('ScanTab', {screen: 'ScanResult', params});
    }
  };

  if (!isLoading && (isError || !data?.length)) {
    return null; // nothing better found (or offline): say nothing rather than guess
  }
  return (
    <View style={styles.card}>
      <Text style={styles.title}>Simpler alternatives</Text>
      <Text style={styles.sub}>Same kind of product, none of your allergens, fewer additives or less processed.</Text>
      {isLoading ? <ActivityIndicator color={colors.primary} style={styles.loading} /> : null}
      {(data ?? []).map(a => {
        const g = a.record.gtin!;
        return (
          <TouchableOpacity key={g} style={styles.row} onPress={() => open(g)} accessibilityRole="button" accessibilityHint="Opens this product's insights">
            {a.record.imageUrl ? <Image source={{uri: a.record.imageUrl}} style={styles.image} resizeMode="contain" /> : <View style={styles.image} />}
            <View style={styles.body}>
              <Text style={styles.name} numberOfLines={2}>
                {displayProductName(a.record.name, a.record.brand)}
              </Text>
              {a.yours ? <Text style={styles.yours}>★ Your approved product</Text> : null}
              {a.reasons.map(r => (
                <Text key={r} style={styles.reason}>✓ {r}</Text>
              ))}
            </View>
            <TouchableOpacity
              style={styles.add}
              disabled={added.has(g)}
              onPress={() => {
                addToList.mutate([a.record]);
                setAdded(s => new Set(s).add(g));
              }}
              accessibilityRole="button"
              accessibilityLabel={`Add ${a.record.name} to your shopping list`}>
              <Text style={styles.addText}>{added.has(g) ? '✓' : '+ List'}</Text>
            </TouchableOpacity>
          </TouchableOpacity>
        );
      })}
      <Text style={styles.note}>From Open Food Facts. Check each product's own insights and label.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {backgroundColor: colors.surface, marginHorizontal: spacing.md, borderRadius: borderRadius.lg, padding: spacing.md, marginBottom: spacing.sm},
  title: {fontSize: fontSizes.md, fontWeight: '800', color: colors.textPrimary},
  sub: {fontSize: fontSizes.xs, color: colors.textSecondary, marginTop: 2, marginBottom: spacing.sm},
  loading: {marginVertical: spacing.sm},
  row: {flexDirection: 'row', alignItems: 'center', paddingVertical: spacing.sm, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border},
  image: {width: 48, height: 48, borderRadius: borderRadius.sm, backgroundColor: colors.background, marginRight: spacing.sm},
  body: {flex: 1},
  name: {fontSize: fontSizes.sm, fontWeight: '700', color: colors.textPrimary},
  yours: {fontSize: fontSizes.xs, color: colors.primary, fontWeight: '700'},
  reason: {fontSize: fontSizes.xs, color: colors.primary, marginTop: 1},
  add: {borderWidth: 1, borderColor: colors.primary, borderRadius: borderRadius.md, paddingVertical: spacing.xs, paddingHorizontal: spacing.sm, marginLeft: spacing.sm},
  addText: {color: colors.primary, fontWeight: '700', fontSize: fontSizes.xs},
  note: {fontSize: fontSizes.xs, color: colors.textSecondary, fontStyle: 'italic', marginTop: spacing.xs},
});
