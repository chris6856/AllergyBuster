import React, {useState} from 'react';
import {ActivityIndicator, Alert, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View} from 'react-native';
import {borderRadius, colors, fontSizes, spacing} from '../constants/theme';
import {useMedicineActions, useMedicines} from '../hooks/useMedicines';
import {searchMedicines} from '../services/rxnav';
import {Medicine, MedicineCandidate} from '../types/medicine';

/**
 * My Medicines (2.0 M19). Medicines are matched to RxNorm so their active
 * ingredients and drug classes can be checked against product labels.
 * The user always confirms the match.
 */
export function MyMedicinesScreen() {
  const {data: medicines = []} = useMedicines();
  const {addConfirmed, addUnrecognised, remove} = useMedicineActions();
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState<MedicineCandidate[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const search = async () => {
    const q = query.trim();
    if (q.length < 2) {
      return;
    }
    setSearching(true);
    setError(null);
    try {
      setResults(await searchMedicines(q));
    } catch {
      setError("Couldn't search right now. Check your connection and try again.");
    } finally {
      setSearching(false);
    }
  };

  const reset = () => {
    setQuery('');
    setResults(null);
  };

  const pick = async (c: MedicineCandidate) => {
    try {
      await addConfirmed.mutateAsync({candidate: c, entered: query.trim()});
      reset();
    } catch {
      setError("Couldn't add that medicine. Try again.");
    }
  };

  const keepAsTyped = async () => {
    await addUnrecognised.mutateAsync(query.trim());
    reset();
  };

  const confirmRemove = (m: Medicine) =>
    Alert.alert(`Remove ${m.displayName}?`, undefined, [
      {text: 'Cancel', style: 'cancel'},
      {text: 'Remove', style: 'destructive', onPress: () => remove.mutate(m.id)},
    ]);

  const busy = addConfirmed.isPending || addUnrecognised.isPending;

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text style={styles.intro}>
          Add the medicines you take. When you scan a medicine or photograph a Drug Facts label,
          AllergyBuster checks its label for warnings about your medicines.
        </Text>
        <View style={styles.disclaimer}>
          <Text style={styles.disclaimerText}>
            This is not medical advice and can't catch every interaction. Always ask your
            pharmacist or doctor before combining medicines. Your list stays on this phone; only
            the name you search for is sent to the U.S. National Library of Medicine to find it.
          </Text>
        </View>

        <View style={styles.searchRow}>
          <TextInput
            value={query}
            onChangeText={t => {
              setQuery(t);
              setResults(null);
            }}
            onSubmitEditing={search}
            placeholder="Medicine name (e.g. sotalol, Zoloft)"
            style={styles.input}
            autoCapitalize="none"
            autoCorrect={false}
            returnKeyType="search"
            maxLength={60}
          />
          <TouchableOpacity style={styles.searchBtn} onPress={search} accessibilityRole="button" disabled={searching}>
            {searching ? <ActivityIndicator color={colors.white} /> : <Text style={styles.searchBtnText}>Find</Text>}
          </TouchableOpacity>
        </View>
        {error ? <Text style={styles.error}>{error}</Text> : null}

        {results ? (
          <View style={styles.results}>
            {results.length ? (
              <Text style={styles.resultsHint}>Tap the medicine you take:</Text>
            ) : (
              <Text style={styles.resultsHint}>No medicine found for "{query.trim()}".</Text>
            )}
            {results.map(c => (
              <TouchableOpacity
                key={c.rxcui}
                style={styles.result}
                onPress={() => pick(c)}
                disabled={busy}
                accessibilityRole="button">
                <Text style={styles.resultName}>{c.name}</Text>
                <Text style={styles.resultNote}>{c.match === 'suggested' ? 'Did you mean this?' : 'Exact match'}</Text>
              </TouchableOpacity>
            ))}
            <TouchableOpacity onPress={keepAsTyped} disabled={busy} accessibilityRole="button" style={styles.asTyped}>
              <Text style={styles.asTypedText}>
                None of these. Save "{query.trim()}" as typed (it can't be checked for interactions)
              </Text>
            </TouchableOpacity>
          </View>
        ) : null}
        {busy ? <ActivityIndicator style={styles.busy} color={colors.primary} /> : null}

        <Text style={styles.sectionLabel}>My medicines ({medicines.length})</Text>
        {medicines.length === 0 ? <Text style={styles.empty}>No medicines added yet.</Text> : null}
        {medicines.map(m => (
          <View key={m.id} style={styles.med}>
            <View style={styles.medBody}>
              <Text style={styles.medName}>{m.displayName}</Text>
              {m.rxcui ? (
                <>
                  {m.ingredients.length ? (
                    <Text style={styles.medDetail}>Active ingredient: {m.ingredients.join(', ')}</Text>
                  ) : null}
                  {m.classes.length ? <Text style={styles.medDetail}>Drug class: {m.classes.join(', ')}</Text> : null}
                </>
              ) : (
                <Text style={styles.medWarn}>Not recognised, so it can't be checked for interactions.</Text>
              )}
            </View>
            <TouchableOpacity onPress={() => confirmRemove(m)} accessibilityRole="button" accessibilityLabel={`Remove ${m.displayName}`}>
              <Text style={styles.remove}>Remove</Text>
            </TouchableOpacity>
          </View>
        ))}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: {flex: 1, backgroundColor: colors.background},
  content: {padding: spacing.md, paddingBottom: spacing.xl},
  intro: {fontSize: fontSizes.md, color: colors.textPrimary, lineHeight: 22, marginBottom: spacing.sm},
  disclaimer: {backgroundColor: colors.warningLight, borderRadius: borderRadius.md, padding: spacing.sm, marginBottom: spacing.md},
  disclaimerText: {fontSize: fontSizes.sm, color: colors.textPrimary, lineHeight: 18},
  searchRow: {flexDirection: 'row'},
  input: {flex: 1, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: borderRadius.lg, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, fontSize: fontSizes.md},
  searchBtn: {backgroundColor: colors.primary, borderRadius: borderRadius.lg, paddingHorizontal: spacing.lg, justifyContent: 'center', marginLeft: spacing.xs},
  searchBtnText: {color: colors.white, fontWeight: '700'},
  error: {color: colors.danger, marginTop: spacing.sm},
  results: {marginTop: spacing.sm},
  resultsHint: {fontSize: fontSizes.sm, color: colors.textSecondary, marginBottom: spacing.xs},
  result: {backgroundColor: colors.surface, borderRadius: borderRadius.md, borderWidth: 1, borderColor: colors.primary, padding: spacing.sm, marginBottom: spacing.xs},
  resultName: {fontSize: fontSizes.md, fontWeight: '700', color: colors.textPrimary},
  resultNote: {fontSize: fontSizes.xs, color: colors.textSecondary},
  asTyped: {paddingVertical: spacing.sm},
  asTypedText: {color: colors.primary, fontWeight: '600', fontSize: fontSizes.sm},
  busy: {marginTop: spacing.sm},
  sectionLabel: {fontSize: fontSizes.xs, fontWeight: '700', color: colors.textSecondary, textTransform: 'uppercase', marginTop: spacing.lg, marginBottom: spacing.xs},
  empty: {fontSize: fontSizes.sm, color: colors.textSecondary},
  med: {flexDirection: 'row', alignItems: 'center', backgroundColor: colors.surface, borderRadius: borderRadius.lg, padding: spacing.md, marginBottom: spacing.xs},
  medBody: {flex: 1, marginRight: spacing.sm},
  medName: {fontSize: fontSizes.md, fontWeight: '700', color: colors.textPrimary},
  medDetail: {fontSize: fontSizes.sm, color: colors.textSecondary, marginTop: 2},
  medWarn: {fontSize: fontSizes.sm, color: colors.warning, marginTop: 2, fontWeight: '600'},
  remove: {color: colors.danger, fontWeight: '600'},
});
