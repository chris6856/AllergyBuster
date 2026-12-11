import React, {useState} from 'react';
import {Linking, Modal, Pressable, StyleSheet, Text, TextInput, TouchableOpacity, View} from 'react-native';
import {useMutation, useQuery, useQueryClient} from '@tanstack/react-query';
import {borderRadius, colors, fontSizes, spacing} from '../constants/theme';
import {cleanLoyaltyNumber, formatLoyaltyNumber, getLoyaltyNumbers, setLoyaltyNumber} from '../storage/loyaltyStore';

/** Kroger's own digital coupons page: the public API has no coupons (checked 2026-12-02). */
const KROGER_COUPONS_URL = 'https://www.kroger.com/savings/cl/coupons/';

/**
 * Kroger loyalty number (2.0 M18): saved on the device, shown large at
 * checkout for the cashier to key in. Plus a link to Kroger's digital
 * coupons (clipped coupons apply automatically with the same number).
 */
export function LoyaltyCard() {
  const qc = useQueryClient();
  const {data: numbers = {}} = useQuery({queryKey: ['loyalty'], queryFn: getLoyaltyNumbers});
  const save = useMutation({
    mutationFn: (n: string | null) => setLoyaltyNumber('kroger', n),
    onSettled: () => qc.invalidateQueries({queryKey: ['loyalty']}),
  });
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [showing, setShowing] = useState(false);
  const current = numbers.kroger ?? null;

  const submit = () => {
    const n = cleanLoyaltyNumber(text);
    if (!n) {
      setError('Enter your Plus Card number or Alt ID (usually your phone number).');
      return;
    }
    save.mutate(n);
    setEditing(false);
    setError(null);
  };

  return (
    <View style={styles.card}>
      <Text style={styles.title}>Kroger loyalty number</Text>
      <Text style={styles.hint}>Your Plus Card number or Alt ID (usually your phone number). Saved on this device only.</Text>
      {editing || !current ? (
        <>
          <TextInput
            style={styles.input}
            value={text}
            onChangeText={setText}
            onSubmitEditing={submit}
            placeholder="Plus Card number or Alt ID"
            keyboardType="number-pad"
            maxLength={24}
            accessibilityLabel="Kroger loyalty number"
          />
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <View style={styles.row}>
            {current ? (
              <TouchableOpacity onPress={() => setEditing(false)} style={styles.secondary} accessibilityRole="button">
                <Text style={styles.secondaryText}>Cancel</Text>
              </TouchableOpacity>
            ) : null}
            <TouchableOpacity onPress={submit} style={styles.primary} accessibilityRole="button">
              <Text style={styles.primaryText}>Save</Text>
            </TouchableOpacity>
          </View>
        </>
      ) : (
        <>
          <Text style={styles.number}>{formatLoyaltyNumber(current)}</Text>
          <View style={styles.row}>
            <TouchableOpacity onPress={() => save.mutate(null)} style={styles.secondary} accessibilityRole="button">
              <Text style={[styles.secondaryText, styles.danger]}>Remove</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => {
                setText(current);
                setEditing(true);
              }}
              style={styles.secondary}
              accessibilityRole="button">
              <Text style={styles.secondaryText}>Edit</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => setShowing(true)} style={styles.primary} accessibilityRole="button">
              <Text style={styles.primaryText}>Show at checkout</Text>
            </TouchableOpacity>
          </View>
        </>
      )}
      <Text
        style={styles.link}
        accessibilityRole="link"
        onPress={() => Linking.openURL(KROGER_COUPONS_URL).catch(() => {})}>
        Kroger digital coupons ↗
      </Text>

      <Modal visible={showing} transparent animationType="fade" onRequestClose={() => setShowing(false)}>
        <Pressable style={styles.overlay} onPress={() => setShowing(false)} accessibilityLabel="Close">
          <View style={styles.checkout}>
            <Text style={styles.checkoutLabel}>Kroger Plus / Alt ID</Text>
            <Text style={styles.checkoutNumber} adjustsFontSizeToFit numberOfLines={1}>
              {current ? formatLoyaltyNumber(current) : ''}
            </Text>
            <Text style={styles.checkoutHint}>Tap anywhere to close</Text>
          </View>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {backgroundColor: colors.surface, borderRadius: borderRadius.md, borderWidth: 1, borderColor: colors.border, padding: spacing.md, marginTop: spacing.lg},
  title: {fontSize: fontSizes.lg, fontWeight: '700', color: colors.textPrimary},
  hint: {fontSize: fontSizes.sm, color: colors.textSecondary, marginTop: 2, marginBottom: spacing.sm},
  input: {borderWidth: 1, borderColor: colors.border, borderRadius: borderRadius.md, paddingHorizontal: spacing.sm, paddingVertical: spacing.xs, fontSize: fontSizes.md, color: colors.textPrimary},
  error: {color: colors.danger, fontSize: fontSizes.sm, marginTop: spacing.xs},
  row: {flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', marginTop: spacing.sm},
  primary: {backgroundColor: colors.primary, borderRadius: borderRadius.md, paddingVertical: spacing.xs, paddingHorizontal: spacing.md, marginLeft: spacing.sm},
  primaryText: {color: colors.white, fontWeight: '700'},
  secondary: {paddingVertical: spacing.xs, paddingHorizontal: spacing.sm},
  secondaryText: {color: colors.primary, fontWeight: '600'},
  danger: {color: colors.danger},
  number: {fontSize: fontSizes.xl, fontWeight: '700', color: colors.textPrimary, letterSpacing: 1},
  link: {color: colors.primary, fontWeight: '600', marginTop: spacing.md},
  overlay: {flex: 1, backgroundColor: 'rgba(0,0,0,0.85)', justifyContent: 'center', padding: spacing.lg},
  checkout: {backgroundColor: colors.white, borderRadius: borderRadius.lg, padding: spacing.lg, alignItems: 'center'},
  checkoutLabel: {fontSize: fontSizes.md, color: colors.textSecondary},
  checkoutNumber: {fontSize: 44, fontWeight: '800', color: colors.black, letterSpacing: 2, marginVertical: spacing.md},
  checkoutHint: {fontSize: fontSizes.sm, color: colors.textSecondary},
});
