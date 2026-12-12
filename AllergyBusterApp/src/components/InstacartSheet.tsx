import React, {useEffect, useMemo, useState} from 'react';
import {Alert, Linking, Modal, Pressable, ScrollView, StyleSheet, Text, TouchableOpacity, View} from 'react-native';
import {borderRadius, colors, fontSizes, spacing} from '../constants/theme';
import {ShoppingListItem} from '../types/pantry';
import {createInstacartList} from '../services/instacart';
import {buildInstacartLines, InstacartLine} from '../utils/instacartList';

interface Props {
  visible: boolean;
  listName: string;
  items: ShoppingListItem[];
  onClose: () => void;
}

/**
 * Review before shopping a list with Instacart (2.1). Opens an Instacart
 * page with the chosen items; the user picks a store and checks out there.
 * Items with warnings start unticked.
 */
export function InstacartSheet({visible, listName, items, onClose}: Props) {
  const initial = useMemo(() => buildInstacartLines(items), [items]);
  const [lines, setLines] = useState<InstacartLine[]>(initial);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (visible) {
      setLines(initial);
    }
  }, [visible, initial]);

  const chosen = lines.filter(l => l.selected);
  const toggle = (id: string) => setLines(ls => ls.map(l => (l.itemId === id ? {...l, selected: !l.selected} : l)));

  const open = async () => {
    setSending(true);
    try {
      const url = await createInstacartList(listName, chosen);
      onClose();
      await Linking.openURL(url);
    } catch {
      Alert.alert("Couldn't reach Instacart", 'Please try again in a moment.');
    } finally {
      setSending(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close" />
      <View style={styles.sheet}>
        <Text style={styles.title}>Shop with Instacart</Text>
        <Text style={styles.sub}>Choose a store on Instacart, then check out there.</Text>

        <ScrollView style={styles.list}>
          {lines.length === 0 ? <Text style={styles.empty}>Nothing left to buy on this list.</Text> : null}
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
              </View>
            </TouchableOpacity>
          ))}
        </ScrollView>

        <Text style={styles.notice}>
          Instacart matches items by barcode or name, and stores may substitute. Check each product and its label before you
          buy. Prices, fees and availability are set by Instacart and the store.
        </Text>

        <View style={styles.buttons}>
          <TouchableOpacity onPress={onClose} style={styles.cancel} accessibilityRole="button">
            <Text style={styles.cancelText}>Cancel</Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={open}
            disabled={!chosen.length || sending}
            style={[styles.send, (!chosen.length || sending) && styles.disabled]}
            accessibilityRole="button">
            <Text style={styles.sendText}>{sending ? 'Opening…' : `Shop ${chosen.length} item${chosen.length === 1 ? '' : 's'}`}</Text>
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
  list: {maxHeight: 340},
  empty: {fontSize: fontSizes.sm, color: colors.textSecondary},
  row: {flexDirection: 'row', alignItems: 'flex-start', paddingVertical: spacing.xs},
  check: {fontSize: fontSizes.lg, color: colors.primary, marginRight: spacing.sm},
  rowBody: {flex: 1},
  label: {fontSize: fontSizes.md, color: colors.textPrimary},
  warning: {fontSize: fontSizes.xs, color: colors.danger, marginTop: 2},
  notice: {
    fontSize: fontSizes.xs,
    color: colors.textPrimary,
    backgroundColor: colors.warningLight,
    borderRadius: borderRadius.md,
    padding: spacing.sm,
    marginTop: spacing.sm,
  },
  buttons: {flexDirection: 'row', justifyContent: 'flex-end', marginTop: spacing.sm},
  cancel: {paddingVertical: spacing.sm, paddingHorizontal: spacing.md},
  cancelText: {color: colors.textSecondary, fontSize: fontSizes.md},
  send: {backgroundColor: colors.primary, borderRadius: borderRadius.md, paddingVertical: spacing.sm, paddingHorizontal: spacing.lg},
  sendText: {color: colors.white, fontWeight: '700', fontSize: fontSizes.md},
  disabled: {opacity: 0.5},
});
