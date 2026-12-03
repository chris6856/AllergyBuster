import React, {useEffect, useMemo, useState} from 'react';
import {Alert, Linking, Modal, Pressable, ScrollView, StyleSheet, Text, TouchableOpacity, View} from 'react-native';
import {borderRadius, colors, fontSizes, spacing} from '../constants/theme';
import {Fulfilment, ShoppingListItem} from '../types/pantry';
import {StoreItemInfo} from '../services/krogerStores';
import {KrogerNotConnectedError, sendToKrogerCart} from '../services/krogerAccount';
import {buildCartPlan, CartLine, estimateTotal} from '../utils/krogerCart';

const KROGER_CART_URL = 'https://www.kroger.com/cart';
type Modality = 'PICKUP' | 'DELIVERY';

interface Props {
  visible: boolean;
  storeName: string;
  fulfilment: Fulfilment;
  items: ShoppingListItem[];
  info: Record<string, StoreItemInfo>;
  onNeedConnect: () => void;
  onClose: () => void;
}

/**
 * Review before sending a list to the Kroger cart (2.0, plan 2.5). Only fills
 * the cart: the user checks out with Kroger. Items with warnings start
 * unticked; Kroger may substitute items, which AllergyBuster can't check.
 */
export function SendToCartSheet({visible, storeName, fulfilment, items, info, onNeedConnect, onClose}: Props) {
  const plan = useMemo(() => buildCartPlan(items, info), [items, info]);
  const [lines, setLines] = useState<CartLine[]>(plan.lines);
  const [modality, setModality] = useState<Modality>(fulfilment === 'delivery' ? 'DELIVERY' : 'PICKUP');
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (visible) {
      setLines(plan.lines);
      setModality(fulfilment === 'delivery' ? 'DELIVERY' : 'PICKUP');
    }
  }, [visible, plan, fulfilment]);

  const chosen = lines.filter(l => l.selected);
  const {total, unpriced} = estimateTotal(lines);

  const toggle = (id: string) => setLines(ls => ls.map(l => (l.itemId === id ? {...l, selected: !l.selected} : l)));

  const send = async () => {
    setSending(true);
    try {
      const added = await sendToKrogerCart(
        chosen.map(l => ({upc: l.upc, quantity: l.quantity})),
        modality,
      );
      onClose();
      Alert.alert(
        'Added to your Kroger cart',
        `${added} item${added === 1 ? '' : 's'} added for ${modality === 'PICKUP' ? 'pickup' : 'delivery'}. Review the cart and check out with Kroger.`,
        [
          {text: 'Done', style: 'cancel'},
          {text: 'Open Kroger cart', onPress: () => Linking.openURL(KROGER_CART_URL).catch(() => {})},
        ],
      );
    } catch (err) {
      if (err instanceof KrogerNotConnectedError) {
        onClose();
        Alert.alert('Connect your Kroger account', 'Sign in to Kroger once to send lists to your cart.', [
          {text: 'Not now', style: 'cancel'},
          {text: 'Connect', onPress: onNeedConnect},
        ]);
      } else {
        Alert.alert("Couldn't reach Kroger", 'Nothing was added. Please try again in a moment.');
      }
    } finally {
      setSending(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close" />
      <View style={styles.sheet}>
        <Text style={styles.title}>Send to Kroger cart</Text>
        <Text style={styles.sub}>{storeName}</Text>

        <View style={styles.chips}>
          {(['PICKUP', 'DELIVERY'] as Modality[]).map(m => (
            <TouchableOpacity
              key={m}
              style={[styles.chip, modality === m && styles.chipOn]}
              onPress={() => setModality(m)}
              accessibilityRole="radio"
              accessibilityState={{selected: modality === m}}>
              <Text style={[styles.chipText, modality === m && styles.chipTextOn]}>{m === 'PICKUP' ? 'Pickup' : 'Delivery'}</Text>
            </TouchableOpacity>
          ))}
        </View>

        <ScrollView style={styles.list}>
          {lines.length === 0 ? <Text style={styles.empty}>None of this list's items were found at this store.</Text> : null}
          {lines.map(l => (
            <TouchableOpacity
              key={l.itemId}
              style={styles.row}
              onPress={() => toggle(l.itemId)}
              accessibilityRole="checkbox"
              accessibilityState={{checked: l.selected}}>
              <Text style={styles.check}>{l.selected ? '☑' : '☐'}</Text>
              <View style={styles.rowBody}>
                <Text style={styles.label} numberOfLines={2}>
                  {l.quantity > 1 ? `${l.quantity} × ` : ''}
                  {l.label}
                </Text>
                {l.warnings.map(w => (
                  <Text key={w} style={styles.warning} numberOfLines={2}>⚠ {w}</Text>
                ))}
                {l.outOfStock ? <Text style={styles.warning}>Out of stock at this store</Text> : null}
              </View>
              <Text style={styles.price}>{l.price != null ? `$${(l.price * l.quantity).toFixed(2)}` : ''}</Text>
            </TouchableOpacity>
          ))}
          {plan.notSent.length ? (
            <Text style={styles.notSent}>Not sent (not found at this store, or not a saved product): {plan.notSent.join(', ')}</Text>
          ) : null}
        </ScrollView>

        <Text style={styles.notice}>
          Kroger may substitute items that aren't on your approved list. Check substitutions before you accept them. Prices are
          Kroger's estimates.
        </Text>
        <Text style={styles.total}>
          {chosen.length} item{chosen.length === 1 ? '' : 's'} · about ${total.toFixed(2)}
          {unpriced ? ` + ${unpriced} without a price` : ''}
        </Text>

        <View style={styles.buttons}>
          <TouchableOpacity onPress={onClose} style={styles.cancel} accessibilityRole="button">
            <Text style={styles.cancelText}>Cancel</Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={send}
            disabled={!chosen.length || sending}
            style={[styles.send, (!chosen.length || sending) && styles.disabled]}
            accessibilityRole="button">
            <Text style={styles.sendText}>{sending ? 'Sending…' : `Add ${chosen.length} to cart`}</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {flex: 1, backgroundColor: 'rgba(0,0,0,0.4)'},
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: borderRadius.lg,
    borderTopRightRadius: borderRadius.lg,
    padding: spacing.md,
    maxHeight: '85%',
  },
  title: {fontSize: fontSizes.lg, fontWeight: '700', color: colors.textPrimary},
  sub: {fontSize: fontSizes.sm, color: colors.textSecondary, marginBottom: spacing.sm},
  chips: {flexDirection: 'row', marginBottom: spacing.sm},
  chip: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: borderRadius.full,
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.md,
    marginRight: spacing.xs,
  },
  chipOn: {backgroundColor: colors.primary, borderColor: colors.primary},
  chipText: {color: colors.textPrimary, fontWeight: '600'},
  chipTextOn: {color: colors.white},
  list: {maxHeight: 320},
  empty: {fontSize: fontSizes.sm, color: colors.textSecondary},
  row: {flexDirection: 'row', alignItems: 'flex-start', paddingVertical: spacing.xs},
  check: {fontSize: fontSizes.lg, color: colors.primary, marginRight: spacing.sm},
  rowBody: {flex: 1},
  label: {fontSize: fontSizes.md, color: colors.textPrimary},
  warning: {fontSize: fontSizes.xs, color: colors.danger, marginTop: 2},
  price: {fontSize: fontSizes.sm, color: colors.textPrimary, marginLeft: spacing.sm},
  notSent: {fontSize: fontSizes.xs, color: colors.textSecondary, marginTop: spacing.sm},
  notice: {
    fontSize: fontSizes.xs,
    color: colors.textPrimary,
    backgroundColor: colors.warningLight,
    borderRadius: borderRadius.md,
    padding: spacing.sm,
    marginTop: spacing.sm,
  },
  total: {fontSize: fontSizes.sm, fontWeight: '700', color: colors.textPrimary, marginTop: spacing.sm},
  buttons: {flexDirection: 'row', justifyContent: 'flex-end', marginTop: spacing.sm},
  cancel: {paddingVertical: spacing.sm, paddingHorizontal: spacing.md},
  cancelText: {color: colors.textSecondary, fontSize: fontSizes.md},
  send: {backgroundColor: colors.primary, borderRadius: borderRadius.md, paddingVertical: spacing.sm, paddingHorizontal: spacing.lg},
  sendText: {color: colors.white, fontWeight: '700', fontSize: fontSizes.md},
  disabled: {opacity: 0.5},
});
