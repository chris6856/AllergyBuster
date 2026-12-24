import React, {useEffect, useMemo, useRef, useState} from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import {useNavigation} from '@react-navigation/native';
import {AllergenList} from '../../components/AllergenList';
import {NoResultsBanner} from '../../components/NoResultsBanner';
import {borderRadius, colors, fontSizes, spacing} from '../../constants/theme';
import {PhotoStackScreenProps} from '../../navigation/navigationTypes';
import {MainTabNavigationProp} from '../../navigation/navigationTypes';
import {extractAllergensFromOcr} from '../../utils/ocrAllergenExtractor';
import {useScanCount} from '../../providers/ScanCountProvider';
import {ProductInsights} from '../../components/ProductInsights';
import {mergeLabelIntoRecord, recordFromLabelPhoto} from '../../utils/labelIngredients';
import {InsightSectionCard} from '../../components/InsightSectionCard';
import {analyzeGmo} from '../../analysis/gmo';
import {analyzeLabGrown} from '../../analysis/labGrown';
import {usePreferences} from '../../providers/PreferencesProvider';

type Props = PhotoStackScreenProps<'PhotoResult'>;

export function PhotoResultScreen({route}: Props) {
  const {rawOcrText, forProduct} = route.params;
  const navigation = useNavigation<MainTabNavigationProp>();
  const parentNav = useNavigation<Props['navigation']>();
  const [showRawText, setShowRawText] = useState(false);

  const {detected, traces, facilityWarnings, rawText} = extractAllergensFromOcr(rawOcrText);
  // Photo taken for a recognised product (2.0 M9): merge the label into it.
  const merged = useMemo(
    () => (forProduct && rawText.trim() ? mergeLabelIntoRecord(forProduct, rawText) : null),
    [forProduct, rawText],
  );

  // Photo without a barcode: also run the label-only checks the user has on.
  const {preferences} = usePreferences();
  const labelSections = useMemo(() => {
    if (forProduct || !rawText.trim()) {
      return [];
    }
    const record = recordFromLabelPhoto(rawText);
    return [preferences.labGrown && analyzeLabGrown(record), preferences.gmo && analyzeGmo(record)].filter(
      (s): s is ReturnType<typeof analyzeLabGrown> => !!s && s.findings.length > 0,
    );
  }, [forProduct, rawText, preferences.labGrown, preferences.gmo]);

  const {increment} = useScanCount();
  const incrementedRef = useRef(false);
  useEffect(() => {
    if (rawText.trim() && !incrementedRef.current) {
      incrementedRef.current = true;
      increment();
    }
  }, [rawText, increment]);

  // No usable text detected at all
  if (!rawText.trim()) {
    return (
      <ScrollView>
        <NoResultsBanner
          message="We couldn't read any text from the label. Try again in better lighting, holding the camera flat over the ingredient list."
          ctaLabel="Search Instead"
          onCta={() =>
            navigation.navigate('ScanTab', {
              screen: 'TextSearch',
              params: {initialMode: 'products'},
            })
          }
        />
      </ScrollView>
    );
  }

  if (merged) {
    if (merged.ingredientsSource !== 'label_photo') {
      return (
        <ScrollView>
          <NoResultsBanner
            message="We read the label but couldn't find its ingredient list. Try again with the ingredients panel filling the frame, in good light."
            ctaLabel="Retake Photo"
            onCta={() => parentNav.goBack()}
          />
        </ScrollView>
      );
    }
    return (
      <ScrollView style={styles.container} showsVerticalScrollIndicator={false}>
        <ProductInsights record={merged} />
      </ScrollView>
    );
  }

  const allergens = {declared: detected, traces};

  return (
    <ScrollView style={styles.container} showsVerticalScrollIndicator={false}>
      {/* Allergen results panel */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Detected Allergens</Text>
        <AllergenList allergens={allergens} />
      </View>

      {/* Verbatim facility/cross-contamination warnings */}
      {facilityWarnings.length > 0 && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Label Statements</Text>
          {facilityWarnings.map((warning, idx) => (
            <View key={idx} style={styles.warningRow}>
              <Text style={styles.warningIcon}>⚠️</Text>
              <Text style={styles.warningText}>{warning}</Text>
            </View>
          ))}
        </View>
      )}

      {labelSections.length ? (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Also on this label</Text>
          {labelSections.map(s => (
            <InsightSectionCard key={s.id} section={s} initiallyOpen />
          ))}
        </View>
      ) : null}

      {/* Collapsible raw text — hidden by default */}
      <TouchableOpacity
        style={styles.toggleRow}
        onPress={() => setShowRawText(v => !v)}
        accessibilityRole="button"
        accessibilityLabel="Toggle recognised label text">
        <Text style={styles.toggleLabel}>
          {showRawText ? '▲  Hide label text' : '▼  Show recognised label text'}
        </Text>
      </TouchableOpacity>

      {showRawText && (
        <View style={styles.section}>
          <Text style={styles.caveat}>
            Verify this matches the label — OCR may miss text on curved or
            glossy packaging.
          </Text>
          <View style={styles.rawTextBox}>
            <Text style={styles.rawText} selectable>
              {rawText}
            </Text>
          </View>
        </View>
      )}

      {/* Actions */}
      <View style={styles.actions}>
        <TouchableOpacity
          style={[styles.actionButton, styles.secondaryButton]}
          onPress={() => parentNav.goBack()}
          accessibilityRole="button"
          accessibilityLabel="Capture again">
          <Text style={styles.secondaryButtonText}>📷  Scan Again</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.actionButton, styles.primaryButton]}
          onPress={() =>
            navigation.navigate('ScanTab', {
              screen: 'TextSearch',
              params: {initialMode: 'products'},
            })
          }
          accessibilityRole="button"
          accessibilityLabel="Search by name">
          <Text style={styles.primaryButtonText}>🔍  Search by Name</Text>
        </TouchableOpacity>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  section: {
    backgroundColor: colors.surface,
    marginTop: spacing.sm,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.md,
  },
  sectionTitle: {
    fontSize: fontSizes.md,
    fontWeight: '700',
    color: colors.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: spacing.md,
  },
  warningRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: spacing.sm,
    gap: spacing.sm,
  },
  warningIcon: {
    fontSize: 16,
    lineHeight: 22,
  },
  warningText: {
    flex: 1,
    fontSize: fontSizes.sm,
    color: colors.textPrimary,
    lineHeight: 22,
    fontStyle: 'italic',
  },
  toggleRow: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    alignItems: 'center',
  },
  toggleLabel: {
    fontSize: fontSizes.sm,
    color: colors.textSecondary,
    fontStyle: 'italic',
  },
  caveat: {
    fontSize: fontSizes.xs,
    color: colors.textDisabled,
    fontStyle: 'italic',
    marginBottom: spacing.sm,
  },
  rawTextBox: {
    backgroundColor: colors.background,
    borderRadius: borderRadius.md,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  rawText: {
    fontSize: fontSizes.sm,
    color: colors.textPrimary,
    lineHeight: 20,
  },
  actions: {
    flexDirection: 'row',
    padding: spacing.md,
    gap: spacing.sm,
    marginTop: spacing.sm,
    marginBottom: spacing.xl,
  },
  actionButton: {
    flex: 1,
    borderRadius: borderRadius.md,
    paddingVertical: spacing.md,
    alignItems: 'center',
  },
  primaryButton: {
    backgroundColor: colors.primary,
  },
  primaryButtonText: {
    color: colors.white,
    fontSize: fontSizes.sm,
    fontWeight: '600',
  },
  secondaryButton: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  secondaryButtonText: {
    color: colors.textPrimary,
    fontSize: fontSizes.sm,
    fontWeight: '600',
  },
});
