import React, {useState} from 'react';
import {ActivityIndicator, Alert, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View} from 'react-native';
import {borderRadius, colors, fontSizes, spacing} from '../constants/theme';
import {findKrogerStores, KrogerLocation, storeAddress, storeDisplayName} from '../services/krogerStores';
import {useStoreActions, useStores} from '../hooks/useStores';
import {LoyaltyCard} from '../components/LoyaltyCard';
import {KrogerAccountCard} from '../components/KrogerAccountCard';

/**
 * My Stores (2.0 M15): find Kroger stores by ZIP code and save the ones you
 * shop at. A list can then be set to a store to see prices, sales, aisles
 * and stock. No Kroger account needed; saved on this device.
 */
export function MyStoresScreen() {
  const {data: stores = []} = useStores();
  const {save, remove} = useStoreActions();
  const [zip, setZip] = useState('');
  const [results, setResults] = useState<KrogerLocation[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const search = async () => {
    if (!/^\d{5}$/.test(zip)) {
      setError('Enter a 5-digit ZIP code.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      setResults(await findKrogerStores(zip));
    } catch {
      setError("Couldn't reach Kroger right now. Try again in a moment.");
    } finally {
      setBusy(false);
    }
  };

  const confirmRemove = (id: string, name: string) =>
    Alert.alert(`Remove ${name}?`, 'Lists set to this store keep their items.', [
      {text: 'Cancel', style: 'cancel'},
      {text: 'Remove', style: 'destructive', onPress: () => remove.mutate(id)},
    ]);

  const saved = new Set(stores.map(s => s.locationId));

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      // Keep the loyalty number field above the keyboard.
      automaticallyAdjustKeyboardInsets
      keyboardDismissMode="interactive">
      <Text style={styles.heading}>Your stores</Text>
      {stores.length === 0 ? <Text style={styles.empty}>No stores saved yet. Find one below.</Text> : null}
      {stores.map(s => (
        <View key={s.id} style={styles.card}>
          <View style={styles.cardBody}>
            <Text style={styles.name}>{s.name}</Text>
            <Text style={styles.address}>{s.address}</Text>
          </View>
          <TouchableOpacity onPress={() => confirmRemove(s.id, s.name)} accessibilityRole="button" accessibilityLabel={`Remove ${s.name}`}>
            <Text style={styles.remove}>Remove</Text>
          </TouchableOpacity>
        </View>
      ))}

      <Text style={[styles.heading, styles.gap]}>Find a Kroger store</Text>
      <Text style={styles.hint}>
        Kroger family stores (Kroger, Ralphs, Fred Meyer, King Soopers, Harris Teeter and more). More retailers over time.
      </Text>
      <View style={styles.searchRow}>
        <TextInput
          style={styles.input}
          value={zip}
          onChangeText={t => setZip(t.replace(/\D/g, '').slice(0, 5))}
          onSubmitEditing={search}
          placeholder="ZIP code"
          keyboardType="number-pad"
          returnKeyType="search"
          maxLength={5}
          accessibilityLabel="ZIP code"
        />
        <TouchableOpacity style={styles.searchBtn} onPress={search} accessibilityRole="button">
          <Text style={styles.searchText}>Search</Text>
        </TouchableOpacity>
      </View>
      {busy ? <ActivityIndicator style={styles.gap} color={colors.primary} /> : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {results && !busy && results.length === 0 ? <Text style={styles.empty}>No Kroger family stores within 15 miles.</Text> : null}
      {(results ?? []).map(l => (
        <View key={l.locationId} style={styles.card}>
          <View style={styles.cardBody}>
            <Text style={styles.name}>{storeDisplayName(l)}</Text>
            <Text style={styles.address}>{storeAddress(l)}</Text>
          </View>
          {saved.has(l.locationId) ? (
            <Text style={styles.savedText}>✓ Saved</Text>
          ) : (
            <TouchableOpacity
              style={styles.saveBtn}
              onPress={() => save.mutate(l)}
              accessibilityRole="button"
              accessibilityLabel={`Save ${storeDisplayName(l)}`}>
              <Text style={styles.saveText}>Save</Text>
            </TouchableOpacity>
          )}
        </View>
      ))}
      <LoyaltyCard />
      <KrogerAccountCard />

      <Text style={styles.note}>Store prices, sales and stock come from Kroger and can change. Saved on this device only.</Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: {flex: 1, backgroundColor: colors.background},
  content: {padding: spacing.md, paddingBottom: spacing.xl},
  heading: {fontSize: fontSizes.lg, fontWeight: '700', color: colors.textPrimary, marginBottom: spacing.sm},
  gap: {marginTop: spacing.lg},
  hint: {fontSize: fontSizes.sm, color: colors.textSecondary, marginBottom: spacing.sm},
  empty: {fontSize: fontSizes.sm, color: colors.textSecondary, marginBottom: spacing.sm},
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: borderRadius.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.sm,
    marginBottom: spacing.xs,
  },
  cardBody: {flex: 1, marginRight: spacing.sm},
  name: {fontSize: fontSizes.md, fontWeight: '700', color: colors.textPrimary},
  address: {fontSize: fontSizes.sm, color: colors.textSecondary},
  remove: {color: colors.danger, fontWeight: '600'},
  searchRow: {flexDirection: 'row'},
  input: {
    flex: 1,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: borderRadius.md,
    paddingHorizontal: spacing.sm,
    fontSize: fontSizes.md,
    color: colors.textPrimary,
    backgroundColor: colors.surface,
  },
  searchBtn: {
    backgroundColor: colors.primary,
    borderRadius: borderRadius.md,
    paddingHorizontal: spacing.lg,
    justifyContent: 'center',
    marginLeft: spacing.sm,
  },
  searchText: {color: colors.white, fontWeight: '700'},
  error: {color: colors.danger, marginTop: spacing.sm},
  saveBtn: {borderWidth: 1, borderColor: colors.primary, borderRadius: borderRadius.md, paddingVertical: spacing.xs, paddingHorizontal: spacing.md},
  saveText: {color: colors.primary, fontWeight: '700'},
  savedText: {color: colors.primary, fontWeight: '600'},
  note: {fontSize: fontSizes.xs, color: colors.textSecondary, fontStyle: 'italic', marginTop: spacing.lg, textAlign: 'center'},
});
