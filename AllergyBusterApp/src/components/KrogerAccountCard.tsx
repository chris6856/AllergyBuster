import React, {useEffect} from 'react';
import {ActivityIndicator, Alert, AppState, StyleSheet, Text, TouchableOpacity, View} from 'react-native';
import {useMutation, useQuery, useQueryClient} from '@tanstack/react-query';
import {borderRadius, colors, fontSizes, spacing} from '../constants/theme';
import {connectKroger, disconnectKroger, getKrogerAccountStatus} from '../services/krogerAccount';

const KEY = ['krogerAccount'] as const;

/**
 * Connect a Kroger account (2.0, plan 2.3a): only needed to send a list to
 * the Kroger cart. Sign-in happens on Kroger's own page in the browser;
 * AllergyBuster never sees the password.
 */
export function KrogerAccountCard() {
  const qc = useQueryClient();
  const {data, isLoading, refetch} = useQuery({queryKey: KEY, queryFn: getKrogerAccountStatus, retry: 1});
  const connect = useMutation({
    mutationFn: connectKroger,
    onError: () => Alert.alert('Kroger sign-in unavailable', 'Please try again in a moment.'),
  });
  const disconnect = useMutation({mutationFn: disconnectKroger, onSettled: () => qc.invalidateQueries({queryKey: KEY})});

  // Coming back from the browser after signing in: refresh the status.
  useEffect(() => {
    const sub = AppState.addEventListener('change', s => {
      if (s === 'active') {
        refetch();
      }
    });
    return () => sub.remove();
  }, [refetch]);

  const connected = !!data?.connected;
  return (
    <View style={styles.card}>
      <Text style={styles.title}>Kroger account</Text>
      {isLoading ? (
        <ActivityIndicator color={colors.primary} />
      ) : connected ? (
        <>
          <Text style={styles.status}>
            ✓ Connected{data?.connectedAt ? ` since ${new Date(data.connectedAt).toLocaleDateString()}` : ''}
          </Text>
          <Text style={styles.hint}>You can send your lists to your Kroger cart for pickup or delivery.</Text>
          <TouchableOpacity
            onPress={() =>
              Alert.alert('Disconnect Kroger account?', 'AllergyBuster will no longer be able to add items to your Kroger cart.', [
                {text: 'Cancel', style: 'cancel'},
                {text: 'Disconnect', style: 'destructive', onPress: () => disconnect.mutate()},
              ])
            }
            accessibilityRole="button"
            style={styles.secondary}>
            <Text style={styles.disconnect}>Disconnect</Text>
          </TouchableOpacity>
        </>
      ) : (
        <>
          <Text style={styles.hint}>
            Connect to send a shopping list to your Kroger cart. You sign in on Kroger's own page; AllergyBuster never sees your password.
            Store prices work without connecting.
          </Text>
          <TouchableOpacity style={styles.primary} onPress={() => connect.mutate()} disabled={connect.isPending} accessibilityRole="button">
            <Text style={styles.primaryText}>{connect.isPending ? 'Opening Kroger…' : 'Connect Kroger account'}</Text>
          </TouchableOpacity>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {backgroundColor: colors.surface, borderRadius: borderRadius.md, borderWidth: 1, borderColor: colors.border, padding: spacing.md, marginTop: spacing.lg},
  title: {fontSize: fontSizes.lg, fontWeight: '700', color: colors.textPrimary, marginBottom: spacing.xs},
  status: {fontSize: fontSizes.md, color: colors.primary, fontWeight: '700'},
  hint: {fontSize: fontSizes.sm, color: colors.textSecondary, marginVertical: spacing.xs},
  primary: {backgroundColor: colors.primary, borderRadius: borderRadius.md, paddingVertical: spacing.sm, alignItems: 'center', marginTop: spacing.xs},
  primaryText: {color: colors.white, fontWeight: '700'},
  secondary: {alignSelf: 'flex-start', paddingVertical: spacing.xs},
  disconnect: {color: colors.danger, fontWeight: '600'},
});
