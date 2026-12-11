import React, {useEffect, useMemo, useRef, useState} from 'react';
import {useNavigation} from '@react-navigation/native';
import {MainTabNavigationProp} from '../navigation/navigationTypes';
import {StyleSheet, Text, TouchableOpacity, View} from 'react-native';
import {ProductRecord, ProductCategory, SOURCE_LABELS} from '../types/product';
import {analyzeProduct} from '../analysis';
import {analyzeMedicines, labelTextFromDrugFactsPhoto, labelTextFromDrugLabel} from '../analysis/medicines';
import {useMedicines} from '../hooks/useMedicines';
import {useDrugLabel} from '../hooks/useDrugLabel';
import {useAllergyProfile} from '../providers/AllergyProfileProvider';
import {usePreferences} from '../providers/PreferencesProvider';
import {usePantryActions, useSavedProduct} from '../hooks/usePantry';
import {hasIngredientData} from '../services/productService';
import {borderRadius, colors, fontSizes, spacing} from '../constants/theme';
import {ProductHeader} from './ProductHeader';
import {displayProductName} from '../utils/productRecord';
import {InsightSectionCard} from './InsightSectionCard';
import {AllergenList} from './AllergenList';
import {DecisionBar} from './DecisionBar';
import {GlanceBar} from './GlanceBar';
import {AlternativesCard} from './AlternativesCard';
import {computeGlance} from '../analysis/glance';
import {useQuery} from '@tanstack/react-query';
import {recallsForGtin} from '../storage/recallStore';

const CATEGORY_LABELS: Record<ProductCategory, string> = {
  food: 'Food & beverage',
  personal_care: 'Personal care',
  household: 'Household',
  other: 'Other product',
};

/**
 * Product Insights: header → analysis sections → ingredient list → decision.
 * Used for scan results and for saved products.
 *
 * `refreshSaved`: when this record comes from a fresh lookup and the
 * product is already in My Products, store the new data so a changed
 * formula shows "Recheck needed".
 */
export function ProductInsights({record, refreshSaved = false}: {record: ProductRecord; refreshSaved?: boolean}) {
  const navigation = useNavigation<MainTabNavigationProp>();
  const {profile} = useAllergyProfile();
  const {preferences} = usePreferences();
  const {data: saved} = useSavedProduct(record.gtin);
  const {refresh} = usePantryActions();
  const [showIngredients, setShowIngredients] = useState(false);

  const refreshedRef = useRef(false);
  useEffect(() => {
    if (refreshSaved && saved && !refreshedRef.current) {
      refreshedRef.current = true;
      refresh.mutate([record]);
    }
  }, [refreshSaved, saved, record, refresh]);

  const hasData = hasIngredientData(record);
  const {data: medicines = []} = useMedicines();
  const {data: drugLabel} = useDrugLabel(record.gtin, medicines.length > 0);

  const analysis = useMemo(() => {
    const base = analyzeProduct(record, profile.allergens, preferences, {labelText: record.labelText});
    // Medicine Check (2.0 M19): FDA label for the barcode, or a photographed
    // Drug Facts panel. Shown right after the first section.
    const label = drugLabel
      ? labelTextFromDrugLabel(drugLabel)
      : record.labelText
        ? labelTextFromDrugFactsPhoto(record.labelText)
        : null;
    const med = analyzeMedicines(label, medicines);
    if (!med) {
      return base;
    }
    const [first, ...rest] = base.sections;
    return {sections: [first, med, ...rest]};
  }, [record, profile.allergens, preferences, drugLabel, medicines]);

  // FDA recalls naming this exact barcode (downloaded daily; on the device).
  const {data: recalls = []} = useQuery({
    queryKey: ['lists', 'recallsFor', record.gtin],
    queryFn: () => recallsForGtin(record.gtin!),
    enabled: !!record.gtin,
  });
  const glance = useMemo(() => computeGlance(record, analysis.sections, {recalls}), [record, analysis, recalls]);
  const showAlternatives = record.category === 'food' && hasData && (glance.level === 'red' || glance.level === 'amber');

  return (
    <View>
      <ProductHeader name={displayProductName(record.name, record.brand)} brand={record.brand} imageUrl={record.imageUrl} source={record.source} />
      <View style={styles.metaRow}>
        <Text style={styles.category}>{CATEGORY_LABELS[record.category]}</Text>
        {record.category === 'household' ? <Text style={styles.beta}>Beta</Text> : null}
      </View>

      <GlanceBar glance={glance} />

      {record.ingredientsSource === 'label_photo' ? (
        <View style={styles.photoNote}>
          <Text style={styles.photoNoteText}>
            📸 Ingredients from your label photo. Text recognition can misread small print, so
            compare with the package if something looks off.
          </Text>
        </View>
      ) : null}

      {/* Recognised, but no ingredient data in any database we search. */}
      {!hasData ? (
        <View style={styles.labelPrompt}>
          <Text style={styles.labelPromptTitle}>✓ Product found</Text>
          <Text style={styles.labelPromptText}>
            We recognized this product, but its ingredient details haven't been added to the
            product databases we search yet. Scan the ingredient label to check it for
            allergens{record.category === 'household' ? ' and label warnings' : ''}.
          </Text>
          <TouchableOpacity
            style={styles.labelPromptButton}
            onPress={() => navigation.navigate('ScanTab', {screen: 'PhotoCapture', params: {forProduct: record}})}
            accessibilityRole="button"
            accessibilityLabel="Scan the ingredient label">
            <Text style={styles.labelPromptButtonText}>📸  Scan the Label</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      <View style={styles.sections}>
        {analysis.sections.map((s, i) => (
          <InsightSectionCard key={s.id} section={s} initiallyOpen={i === 0 && hasData}>
            {s.id === 'allergy' ? (
              <AllergenList allergens={record.allergens} hasIngredientData={hasData} />
            ) : undefined}
          </InsightSectionCard>
        ))}
      </View>

      {record.ingredientsText ? (
        <TouchableOpacity
          style={styles.ingredients}
          onPress={() => setShowIngredients(v => !v)}
          accessibilityRole="button"
          accessibilityState={{expanded: showIngredients}}>
          <Text style={styles.ingredientsTitle}>Ingredients {showIngredients ? '▴' : '▾'}</Text>
          {showIngredients ? (
            <Text style={styles.ingredientsText} selectable>
              {record.ingredientsText}
            </Text>
          ) : null}
        </TouchableOpacity>
      ) : null}

      {showAlternatives ? <AlternativesCard record={record} profileKeys={profile.allergens} /> : null}

      <DecisionBar record={record} />

      <Text style={styles.footer}>
        Information from {SOURCE_LABELS[record.source]}, a community or third-party database that
        can be incomplete or out of date. YourHealthIQ explains the available evidence; it
        doesn't certify products as safe. Always read the package label.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  metaRow: {flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.md, paddingBottom: spacing.sm, backgroundColor: colors.surface},
  category: {fontSize: fontSizes.xs, fontWeight: '700', color: colors.textSecondary, textTransform: 'uppercase', letterSpacing: 0.5},
  beta: {
    marginLeft: spacing.sm,
    fontSize: fontSizes.xs,
    fontWeight: '700',
    color: colors.warning,
    borderWidth: 1,
    borderColor: colors.warning,
    borderRadius: borderRadius.full,
    paddingHorizontal: spacing.xs,
  },
  sections: {paddingTop: spacing.md},
  photoNote: {backgroundColor: '#E8F5E9', marginHorizontal: spacing.md, marginTop: spacing.md, borderRadius: borderRadius.md, padding: spacing.sm},
  photoNoteText: {fontSize: fontSizes.sm, color: colors.textPrimary, lineHeight: 18},
  labelPrompt: {backgroundColor: '#E8F5E9', borderWidth: 1, borderColor: colors.primary, marginHorizontal: spacing.md, marginTop: spacing.md, borderRadius: borderRadius.lg, padding: spacing.md},
  labelPromptTitle: {fontSize: fontSizes.lg, fontWeight: '800', color: colors.primary},
  labelPromptText: {fontSize: fontSizes.sm, color: colors.textPrimary, lineHeight: 18, marginTop: spacing.xs},
  labelPromptButton: {marginTop: spacing.sm, backgroundColor: colors.primary, borderRadius: borderRadius.lg, paddingVertical: spacing.sm, alignItems: 'center'},
  labelPromptButtonText: {color: colors.white, fontWeight: '700', fontSize: fontSizes.md},
  ingredients: {backgroundColor: colors.surface, marginHorizontal: spacing.md, borderRadius: borderRadius.lg, padding: spacing.md, marginBottom: spacing.sm},
  ingredientsTitle: {fontSize: fontSizes.md, fontWeight: '800', color: colors.textPrimary},
  ingredientsText: {fontSize: fontSizes.sm, color: colors.textSecondary, lineHeight: 20, marginTop: spacing.sm},
  footer: {fontSize: fontSizes.xs, color: colors.textDisabled, fontStyle: 'italic', lineHeight: 16, padding: spacing.md, textAlign: 'center'},
});
